#!/bin/bash
# Seeds a LOCAL backend (NODE_ENV=development, a throwaway database — never
# production) for LokipsiOSUITests/ShareInboxTour: the Send video / Send post
# screen, the inbox share labels and cards, and the chat photo viewer
# (Blank 67). Run after seed_navbar_tour.sh, against the same database.
#
# MEDIA_BASE must serve clip1.mp4 … clip40.mp4 plus the media named below
# (photo-portrait.jpg 900×1200, photo-landscape.jpg 1600×900, photo-square.png
# 800×800, chat-photo.jpg 1080×1350, wide-clip.mp4 640×360, avatar-priya.png)
# with Range support — tools/make_share_media.sh builds that directory:
#   tools/make_share_media.sh <clips-dir> <dir>
#   python3 tools/serve_clips.py <dir> 8766
# Adds:
# - photo, clip, legacy (type-less) clip, landscape photo, wide clip and
#   text-only posts by Priya and Arjun, whom navtester follows, so they lead
#   navtester's Social feed; the first two carry mediaMeta, the landscape ones
#   don't (the app measures them on load);
# - one account per message setting (S14–S16), so "Search people" has rows
#   that must and must not appear for navtester:
#     kavyarao     public, everyone          listed (the S17 tour flips it)
#     rohandas     public, everyone          listed
#     meeraiyer    public, people she follows, follows navtester   listed
#     vikramsingh  public, people he follows, doesn't              hidden
#     ananyagupta  public, followers, navtester follows her        listed
#     devpatel     public, followers, navtester doesn't follow     hidden
#     ishakapoor   private, mutual follow with navtester           listed
#     nehajoshi    private, navtester follows her, not back        hidden by a
#                  backend with Blank 67's mutual-follow rule (P-a); listed by
#                  one without it
#     sanjaynair   blocked navtester                               hidden
#     taramenon    messages off                                    hidden
# - in Priya's chat with navtester, the share cards the app can't make itself
#   (a legacy type-less clip, a 16:9 clip and photo without sizes, a text-only
#   post, a post deleted after sharing), then a photo (B8).
# Usage: API=http://localhost:4101/api/v1 MEDIA_BASE=http://localhost:8766 DB=lokips_b67_share ios/tools/seed_share_tour.sh
set -e
API=${API:-http://localhost:4000/api/v1}
MEDIA_BASE=${MEDIA_BASE:-http://localhost:8766}
PW='NavTest#2026x'
J='Content-Type: application/json'
json() { python3 -c "import json,sys;print(json.load(sys.stdin)$1)"; }
login() { curl -sf -X POST $API/auth/login -H "$J" -d "{\"identifier\":\"$1\",\"password\":\"$PW\"}" | json '["token"]'; }
me() { curl -sf $API/auth/me -H "Authorization: Bearer $1" | json '["user"]["id"]'; }
signup() { # name username email → token
  curl -sf -X POST $API/auth/signup -H "$J" -d "{\"name\":\"$1\",\"username\":\"$2\",\"email\":\"$3\",\"password\":\"$PW\"}" >/dev/null
  local r
  r=$(curl -sf -X POST $API/auth/email-verify/confirm -H "$J" -d "{\"email\":\"$3\",\"code\":\"000000\"}")
  local t
  t=$(echo "$r" | json '["token"]')
  curl -sf -X POST $API/auth/onboarding -H "$J" -H "Authorization: Bearer $t" \
    -d '{"interests":["technology","startups","cricket"],"follow":[]}' >/dev/null
  echo "$t"
}
patch_me() { curl -sf -X PATCH $API/users/me -H "$J" -H "Authorization: Bearer $1" -d "$2" >/dev/null; }
follow() { curl -sf -X POST $API/follows/$2 -H "Authorization: Bearer $1" >/dev/null; }
post() { # token body-json → post id
  curl -sf -X POST $API/posts -H "$J" -H "Authorization: Bearer $1" -d "$2" | json '["post"]["id"]'
}
share() { # token conversation post-id [note]
  curl -sf -X POST $API/conversations/$2/messages -H "$J" -H "Authorization: Bearer $1" \
    -d "{\"body\":\"${4:-}\",\"sharedPostId\":\"$3\"}" >/dev/null
}

TN=$(login navtester); TP=$(login priyasharma); TA=$(login arjunmehta)
UN=$(me $TN)

patch_me $TP "{\"avatar\":\"$MEDIA_BASE/avatar-priya.png\"}"

TK=$(signup "Kavya Rao" kavyarao kavya@example.test)
TR=$(signup "Rohan Das" rohandas rohan@example.test)
TM=$(signup "Meera Iyer" meeraiyer meera@example.test)
TV=$(signup "Vikram Singh" vikramsingh vikram@example.test)
TAN=$(signup "Ananya Gupta" ananyagupta ananya@example.test)
TD=$(signup "Dev Patel" devpatel dev@example.test)
TI=$(signup "Isha Kapoor" ishakapoor isha@example.test)
TJ=$(signup "Neha Joshi" nehajoshi neha@example.test)
TS=$(signup "Sanjay Nair" sanjaynair sanjay@example.test)
TT=$(signup "Tara Menon" taramenon tara@example.test)
UAN=$(me $TAN); UI=$(me $TI); UJ=$(me $TJ)

patch_me $TM '{"whoCanMessage":"following"}'; follow $TM $UN
patch_me $TV '{"whoCanMessage":"following"}'
patch_me $TAN '{"whoCanMessage":"followers"}'; follow $TN $UAN
patch_me $TD '{"whoCanMessage":"followers"}'
# Follows first, then private: following a private account only requests.
follow $TN $UI; follow $TI $UN; patch_me $TI '{"isPrivate":true}'
follow $TN $UJ; patch_me $TJ '{"isPrivate":true}'
curl -sf -X POST $API/blocks/$UN -H "Authorization: Bearer $TS" >/dev/null
patch_me $TT '{"allowMessages":false}'

# Oldest first: the feed puts followed accounts' newest posts first.
P_TEXT=$(post $TA '{"content":"Share tour: a text-only post from Arjun #startups"}')
P_LEGACY=$(post $TP "{\"content\":\"Share tour: legacy clip with no media type #cricket\",\"media\":[\"$MEDIA_BASE/clip5.mp4\"]}")
P_WIDE=$(post $TA "{\"content\":\"Share tour: wide clip, measured on load #cricket\",\"media\":[\"$MEDIA_BASE/wide-clip.mp4\"],\"mediaType\":\"video\"}")
P_LAND=$(post $TP "{\"content\":\"Share tour: landscape photo, measured on load #travel\",\"media\":[\"$MEDIA_BASE/photo-landscape.jpg\"],\"mediaType\":\"image\"}")
post $TA "{\"content\":\"Share tour: clip from Arjun #cricket\",\"media\":[\"$MEDIA_BASE/clip3.mp4\"],\"mediaType\":\"video\",\"mediaMeta\":[{\"width\":270,\"height\":480,\"duration\":3}]}" >/dev/null
post $TP "{\"content\":\"Share tour: portrait photo from Priya #travel\",\"media\":[\"$MEDIA_BASE/photo-portrait.jpg\"],\"mediaType\":\"image\",\"mediaMeta\":[{\"width\":900,\"height\":1200}]}" >/dev/null
P_GONE=$(post $TP "{\"content\":\"Share tour: a photo Priya deletes after sharing\",\"media\":[\"$MEDIA_BASE/photo-square.png\"],\"mediaType\":\"image\"}")

# Priya's chat with navtester: one card of each kind the tour can't make from
# the app (Share on a text-only post is the system sheet), oldest first, then
# a photo (B8). ShareInboxTour.test_8 reads them in this order.
C=$(curl -sf -X POST $API/conversations -H "$J" -H "Authorization: Bearer $TP" -d "{\"targetUserId\":\"$UN\"}" | json '["conversationId"]')
share $TP $C $P_LEGACY                        # a clip from before mediaType: 9:16, measured
share $TP $C $P_WIDE                          # 16:9 clip, measured on load
share $TP $C $P_LAND "This view though"       # 16:9 photo, measured, with a note
share $TP $C $P_TEXT                          # text-only: the compact text card
share $TP $C $P_GONE                          # deleted below: "no longer available"
curl -sf -X DELETE $API/posts/$P_GONE -H "Authorization: Bearer $TP" >/dev/null
curl -sf -X POST $API/conversations/$C/messages -H "$J" -H "Authorization: Bearer $TP" \
  -d "{\"body\":\"\",\"mediaUrl\":\"$MEDIA_BASE/chat-photo.jpg\"}" >/dev/null
echo "seeded the share tour"
