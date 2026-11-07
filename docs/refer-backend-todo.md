# Refer & User Fest: what's left

For the backend and web teams, and whoever hands out the gifts. Built on 7 Nov 2026 on top of `f72c62b` and `9c01f6c`; details are in `context/backend.md`.

## Done

- Diwali runs 3 to 12 November IST (migration 072).
- Gifts are delivered: plans turn on and end after 30 days, Developer Help emails a booking link, code gifts wait for the team.
- One account per phone counts, on both platforms, and one phone can claim each campaign once. The owner's own like doesn't count.
- The draw uses `crypto.randomInt` and is logged in `refer_draws`. Claims that look arranged wait for a person.
- `/invite/{code}` has a page, and `lokips.com` serves Apple's links file.
- `refer_*` analytics are catalogued, and pushes go out (C10).

## Handing out gifts

A code gift, or a claim held for review, emails `REFER_TEAM_EMAIL` (default `support@lokips.com`). Then, on the server:

```bash
cd ~/lokips
RUN="docker compose -f deploy/ec2/docker-compose.prod.yml --env-file deploy/ec2/.env.production exec -T backend node dist/refer/cli.js"
$RUN list
$RUN send <claimId> <code> [redeem-by]    # emails the code; only its last 4 characters are kept
$RUN approve <claimId>                    # a held claim is real: delivers it
$RUN cancel <claimId>                     # it isn't
```

## Decisions and purchases, not code

1. **Someone has to buy the codes.** Netflix, Prime, Grok, Claude Max and SuperGrok are promised by email within 7 days.
2. **Stock is the pack's suggestion and needs confirming:** Netflix 50, Prime 75, Grok 50, Claude 2, SuperGrok 2, in total. The pack's per-day cap isn't built.
3. **Logos need each brand's permission** (C5). Until then gifts show their first letter. Setting `refer_gifts.image_url` turns one on, with no release.

## Still to build

4. **Real device verification.** Today's phone id comes from the app, so someone who alters the app can fake it. iOS needs a DeviceCheck key (Apple Developer account, Keys, DeviceCheck) and server code to verify it; Android needs `PLAY_INTEGRITY_SA_JSON` set.
5. **The admin portal's "Gift codes to send" list** (C9). `dist/refer/cli.js` does this until then.
6. **Android App Links.** `android/deploy/assetlinks.json` names `com.lokips.android`, but the app's id is `com.lokips.app`, so it needs correcting (and Google Play's signing fingerprint) before it's published to `web/public/.well-known/`.
7. **Tapping a `refer_*` push on Android** doesn't open the Refer screens yet: nothing in the app reads the push's `route`.
