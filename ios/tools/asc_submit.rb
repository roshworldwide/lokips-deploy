# Submit an App Store version for review, after `bundle exec fastlane beta`
# has uploaded the build: wait for processing, ensure the version, set
# What's New on every localization, attach the build, create + submit the
# review submission, and read the state back (WAITING_FOR_REVIEW is the
# only proof). Credentials come from ~/.appstoreconnect (key id in the .p8
# filename, issuer id in a file) — nothing is passed on the command line.
#
# Usage (from ios/):
#   bundle exec ruby tools/asc_submit.rb <version> <build_number> <whats_new.txt>
require "spaceship"
version_string, build_number = ARGV[0], ARGV[1]
abort "usage: asc_submit.rb <version> <build>" unless version_string && build_number

Spaceship::ConnectAPI.token = Spaceship::ConnectAPI::Token.create(
  key_id: "992GDCWUQN",
  issuer_id: File.read(File.expand_path("~/.appstoreconnect/issuer_id")).strip,
  filepath: File.expand_path("~/.appstoreconnect/AuthKey_992GDCWUQN.p8"))
IOS = Spaceship::ConnectAPI::Platform::IOS
app = Spaceship::ConnectAPI::App.find("com.lokips.ios")

# 1. Wait for the build to finish processing (fastlane skipped the wait).
build = nil
60.times do
  build = Spaceship::ConnectAPI::Build.all(app_id: app.id, version: version_string, build_number: build_number, platform: IOS).first
  state = build && build.processing_state
  puts "build #{build_number} (#{version_string}): #{state || 'not visible yet'}"
  break if state == "VALID"
  abort "build processing ended in #{state}" if %w[FAILED INVALID].include?(state)
  sleep 30
end
abort "build #{build_number} never became VALID" unless build && build.processing_state == "VALID"

# 2. The version.
created = app.ensure_version!(version_string, platform: IOS)   # boolean, not the version
puts "ensure_version!(#{version_string}) -> #{created ? 'created/renamed' : 'already the edit version'}"
v = app.get_app_store_versions(filter: { versionString: version_string, platform: IOS }).first
abort "version #{version_string} not found after ensure_version!" unless v
puts "version #{v.version_string} id=#{v.id} state=#{v.app_store_state}"
abort "version is #{v.app_store_state}, not editable" unless %w[PREPARE_FOR_SUBMISSION DEVELOPER_REJECTED REJECTED METADATA_REJECTED WAITING_FOR_REVIEW].include?(v.app_store_state)

if v.app_store_state == "WAITING_FOR_REVIEW"
  puts "already waiting for review — nothing to do"
  exit 0
end

# 3. What's New on every localization (Apple refuses a submission without it).
notes = File.read(ARGV[2] || "/dev/null").strip
abort "release notes file is empty" if notes.empty?
locs = v.get_app_store_version_localizations
abort "no localizations on version #{version_string}" if locs.empty?
locs.each do |loc|
  loc.update(attributes: { whats_new: notes })
  puts "whatsNew set for #{loc.locale}"
end

# 4. Attach the build.
v.select_build(build_id: build.id)
puts "selected build #{build.version} (#{build.id})"

# 5. Review submission: reuse an open one, else create.
open_sub = app.get_review_submissions(filter: { state: "READY_FOR_REVIEW" }).first
sub = open_sub || Spaceship::ConnectAPI.post_review_submission(app_id: app.id, platform: IOS).to_models.first
puts "review submission #{sub.id} state=#{sub.state}"
items = Spaceship::ConnectAPI.get_review_submission_items(review_submission_id: sub.id).to_models
if items.empty?
  Spaceship::ConnectAPI.post_review_submission_item(review_submission_id: sub.id, app_store_version_id: v.id)
  puts "added version #{version_string} to the submission"
else
  puts "submission already has #{items.size} item(s)"
end
Spaceship::ConnectAPI.patch_review_submission(review_submission_id: sub.id, attributes: { submitted: true })
puts "submitted"

# 6. Read back — the only thing that counts.
sleep 5
v2 = app.get_app_store_versions(filter: { versionString: version_string, platform: IOS }, includes: "build").first
puts "READBACK: version #{v2.version_string} state=#{v2.app_store_state} build=#{v2.build && v2.build.version}"
sub2 = Spaceship::ConnectAPI.get_review_submission(review_submission_id: sub.id).to_models.first
puts "READBACK: submission #{sub2.id} state=#{sub2.state} submitted=#{sub2.submitted_date}"
