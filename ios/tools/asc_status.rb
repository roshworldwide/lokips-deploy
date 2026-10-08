# Read-only: the App Store versions (state, release type, build), the latest
# builds and review submissions — what's live and what's in review, before a
# release. Usage (from ios/): bundle exec ruby tools/asc_status.rb
require "spaceship"
Spaceship::ConnectAPI.token = Spaceship::ConnectAPI::Token.create(
  key_id: "992GDCWUQN",
  issuer_id: File.read(File.expand_path("~/.appstoreconnect/issuer_id")).strip,
  filepath: File.expand_path("~/.appstoreconnect/AuthKey_992GDCWUQN.p8"))
app = Spaceship::ConnectAPI::App.find("com.lokips.ios")
app.get_app_store_versions(includes: "build", limit: 4).first(4).each do |v|
  puts "version #{v.version_string} state=#{v.app_store_state} release=#{v.release_type} build=#{v.build && v.build.version}"
end
Spaceship::ConnectAPI::Build.all(app_id: app.id, sort: "-uploadedDate", limit: 3).first(3).each do |b|
  puts "build #{b.app_version} (#{b.version}) #{b.processing_state} uploaded=#{b.uploaded_date}"
end
app.get_review_submissions.first(3).each { |s| puts "submission #{s.id} state=#{s.state} submitted=#{s.submitted_date}" }
