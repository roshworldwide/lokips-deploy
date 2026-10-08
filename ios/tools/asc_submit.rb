# Usage: asc_submit.rb <version> <build> <whats_new.txt> [subtitle] [description.txt]
#
# `subtitle` is optional (App Store subtitle, <=30 chars, en-US only here).
# It lives on `appInfoLocalizations` (App Information), NOT on
# `appStoreVersionLocalizations` (What's New etc.) — the two are separate
# ASC resources with separate edit states. Sending `subtitle` to
# patch_app_store_version_localization gets a hard 409 from Apple's API:
# "'subtitle' is not an attribute on the resource
# 'appStoreVersionLocalizations'" (confirmed live, 2026-09-20). AppInfo's
# edit state tracks the app store version's, so fetch_edit_app_info only
# returns something once a version is in an editable state (which
# ensure_version! above just guaranteed).
#
# `description.txt` is optional (App Store description, <=4000 chars,
# en-US only here). Unlike subtitle, `description` IS in
# AppStoreVersionLocalization's attr_mapping, so it goes through the normal
# loc.update path alongside whatsNew — no workaround needed.
require "spaceship"
version_string, build_number = ARGV[0], ARGV[1]
subtitle = ARGV[3]
description_file = ARGV[4]
abort "usage: asc_submit.rb <version> <build> <whats_new.txt> [subtitle] [description.txt]" unless version_string && build_number

Spaceship::ConnectAPI.token = Spaceship::ConnectAPI::Token.create(
  key_id: "992GDCWUQN",
  issuer_id: File.read(File.expand_path("~/.appstoreconnect/issuer_id")).strip,
  filepath: File.expand_path("~/.appstoreconnect/AuthKey_992GDCWUQN.p8"))
IOS = Spaceship::ConnectAPI::Platform::IOS
app = Spaceship::ConnectAPI::App.find("com.lokips.ios")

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

created = app.ensure_version!(version_string, platform: IOS)
puts "ensure_version!(#{version_string}) -> #{created ? 'created/renamed' : 'already the edit version'}"
v = app.get_app_store_versions(filter: { versionString: version_string, platform: IOS }).first
abort "version #{version_string} not found after ensure_version!" unless v
puts "version #{v.version_string} id=#{v.id} state=#{v.app_store_state}"
abort "version is #{v.app_store_state}, not editable" unless %w[PREPARE_FOR_SUBMISSION DEVELOPER_REJECTED REJECTED METADATA_REJECTED WAITING_FOR_REVIEW].include?(v.app_store_state)

if v.app_store_state == "WAITING_FOR_REVIEW"
  puts "already waiting for review — nothing to do"
  exit 0
end

notes = File.read(ARGV[2] || "/dev/null").strip
abort "release notes file is empty" if notes.empty?
locs = v.get_app_store_version_localizations
abort "no localizations on version #{version_string}" if locs.empty?
locs.each do |loc|
  loc.update(attributes: { whats_new: notes })
  puts "whatsNew set for #{loc.locale}"
end

if description_file
  description = File.read(description_file).strip
  abort "description file is empty" if description.empty?
  abort "description is #{description.length} chars, Apple's limit is 4000" if description.length > 4000
  en_loc = locs.find { |l| l.locale == "en-US" } || locs.first
  en_loc.update(attributes: { description: description })
  puts "description set for #{en_loc.locale} (#{description.length} chars)"
end

if subtitle && !subtitle.empty?
  abort "subtitle is #{subtitle.length} chars, Apple's limit is 30" if subtitle.length > 30
  info = app.fetch_edit_app_info
  abort "no editable app info (App Information isn't editable right now)" unless info
  info_loc = info.get_app_info_localizations.find { |l| l.locale == "en-US" } || info.get_app_info_localizations.first
  info_loc.update(attributes: { subtitle: subtitle })
  puts "subtitle set for #{info_loc.locale}: #{subtitle.inspect}"
end

v.select_build(build_id: build.id)
puts "selected build #{build.version} (#{build.id})"

open_sub = app.get_review_submissions(filter: { state: "READY_FOR_REVIEW" }).first
sub = open_sub || Spaceship::ConnectAPI.post_review_submission(app_id: app.id, platform: IOS).to_models.first
puts "review submission #{sub.id} state=#{sub.state}"
items = Spaceship::ConnectAPI.get_review_submission_items(review_submission_id: sub.id).to_models
if items.empty?
  begin
    Spaceship::ConnectAPI.post_review_submission_item(review_submission_id: sub.id, app_store_version_id: v.id)
    puts "added version #{version_string} to the submission"
  rescue Spaceship::UnexpectedResponse => e
    # A fresh submission can list no items for a moment after ASC has already
    # put the version in it (1.0.17, 2026-10-06): it answers "already added".
    raise unless e.message.include?("already added")
    puts "version #{version_string} was already in the submission"
  end
else
  puts "submission already has #{items.size} item(s)"
end
Spaceship::ConnectAPI.patch_review_submission(review_submission_id: sub.id, attributes: { submitted: true })
puts "submitted"

sleep 5
v2 = app.get_app_store_versions(filter: { versionString: version_string, platform: IOS }, includes: "build").first
puts "READBACK: version #{v2.version_string} state=#{v2.app_store_state} build=#{v2.build && v2.build.version}"
sub2 = Spaceship::ConnectAPI.get_review_submission(review_submission_id: sub.id).to_models.first
puts "READBACK: submission #{sub2.id} state=#{sub2.state} submitted=#{sub2.submitted_date}"
