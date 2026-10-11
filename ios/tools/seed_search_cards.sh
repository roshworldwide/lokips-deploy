#!/bin/bash
# Search admin cards (NavBarVerifyTour.test_searchAdminCards), on top of
# seed_navbar_tour.sh: the FrostGlass mock's own content — hashtag posts for
# "Rising in India" (in the mock's order, spread over the last 7 days so the
# sparklines have a shape) and the six cards, published through the admin API.
# LOCAL backend and a throwaway database only, the backend started with
# ADMIN_TOKENS="<token>:local-admin@lokips.test" (any 32+ char token) — never
# production. Restart the backend afterwards (or wait 10 min) so the
# categorizer labels the new tags.
# Usage: DB=lokips_navtest ADMIN_TOKEN=<token> ios/tools/seed_search_cards.sh
set -e
API=${API:-http://localhost:4000/api/v1}
DB=${DB:-lokips_navtest}
PW='NavTest#2026x'
J='Content-Type: application/json'
: "${ADMIN_TOKEN:?set ADMIN_TOKEN to the token in ADMIN_TOKENS of the local backend}"
login() { curl -sf -X POST $API/auth/login -H "$J" -d "{\"identifier\":\"$1\",\"password\":\"$PW\"}" | python3 -c 'import json,sys;print(json.load(sys.stdin)["token"])'; }
post() { curl -sf -X POST $API/posts -H "$J" -H "Authorization: Bearer $1" -d "{\"content\":\"$2\"}" >/dev/null; }
times() { for n in $(seq 1 $1); do post $T "$2 ($n)"; done; }
for T in $(login priyasharma) $(login arjunmehta) $(login navtester); do
  times 8 "Students outside CBSE HQ demanding a re-exam, protest grows #PaperLeak2026"
  times 6 "Kohli on 90 at the MCG, Bumrah with four already #INDvsAUS"
  times 5 "OpenAI's new model tops every benchmark, ChatGPT gets it next #GPT6"
  times 4 "Zepto files its DRHP, IPO expected next quarter #ZeptoIPO"
  times 3 "Lakshmi puja plans for the festival weekend #Diwali2026"
  post $T "Rains across Mumbai this morning, local trains running late #news"
done
# A lowercase #delhi post: the hero's "#Delhi" must find it (tags ignore case).
post $(login priyasharma) "Police barricades near Jantar Mantar #delhi"
# Spread those posts over the last 7 days, more of them recent (local DB only).
psql -U postgres -h localhost "$DB" -qc "
  UPDATE posts SET created_at = created_at - (floor(power(random(), 1.6) * 7) * 86400000)::bigint
   WHERE content ~ '#(PaperLeak2026|INDvsAUS|GPT6|ZeptoIPO|Diwali2026)'"

card() { curl -sf -X POST $API/admin/hero-cards -H "$J" -H "Authorization: Bearer $ADMIN_TOKEN" -d "$1" >/dev/null; }
card '{"slot":"trending_hero","kind":"topic_broadcast","badge_label":"Live · Delhi","badge_color":"blue","headline":"Paper leak protest turns violent outside CBSE HQ. Police lathi-charge, 19 detained.","hashtag":"#PaperLeak2026 #Delhi","chips":["#PaperLeak","#Delhi","Politics"],"post_count":19200,"cta_label":"View →"}'
card '{"slot":"news_hero_1","kind":"topic_broadcast","badge_label":"Breaking","badge_color":"blue","headline":"CBSE cancels Class 12 physics exam nationwide after paper leak claims.","hashtag":"#PaperLeak2026","chips":["Education","Reuters"],"post_count":42,"cta_label":"Read Now →"}'
card '{"slot":"news_hero_2","kind":"external_article","badge_label":"Markets","badge_color":"dark","headline":"Nifty ends 220 pts down; Infosys & TCS lead the selloff in IT basket.","article_url":"https://www.livemint.com/market","article_source":"Mint","chips":["Finance","Mint"],"post_count":87,"cta_label":"Read Now →"}'
card '{"slot":"news_feature_1","kind":"external_article","badge_label":"The Hindu · 3h","headline":"India–Myanmar defence dialogue in Guwahati.","article_url":"https://www.thehindu.com/","article_source":"The Hindu","post_count":28,"cta_label":"Read →"}'
card '{"slot":"news_feature_2","kind":"external_article","badge_label":"YourStory · 4h","headline":"Karnataka to fund 100 startups ₹25 lakh each.","article_url":"https://yourstory.com/","article_source":"YourStory","post_count":96,"cta_label":"Read →"}'
card '{"slot":"news_feature_3","kind":"external_article","badge_label":"Skymet · 4h","headline":"Monsoon ends with 12% rainfall deficit.","article_url":"https://www.skymetweather.com/","article_source":"Skymet","post_count":18,"cta_label":"Read →"}'
echo "seeded search cards"
