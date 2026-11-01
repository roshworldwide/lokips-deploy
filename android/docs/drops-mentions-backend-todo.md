# Backend todos — handoff item 3 (drops mentions, reshare, profile ring)

30 Oct 2026. Written while building item 3 on Android. Everything the item needs is **already
live** (`drops.routes.ts`, "Drops v2 (iOS builds 51+)"); these are the gaps the client worked
around, not blockers.

## 1. `color` and `posterUrl` on a drop segment

C1 lists both as optional on every segment:

```json
"color": "#6B4A2E",
"posterUrl": "https://..."
```

Neither is sent. Consequences on Android:

- **`color`** — A2.4's reshare background is "the drop's dominant colour to the same colour 35 %
  darker". Without it the client averages the thumbnail on the device
  (`DropReshareRender.averageColor`), which costs a decode of an image it has already loaded and
  can differ from whatever the media pipeline would compute. If the pipeline can emit a dominant
  colour, the client will prefer it and the fallback stays as insurance.
- **`posterUrl`** — a video segment's frame at `startSec`. Without it a reshare of a video drop
  falls back to the segment's `mediaUrl`, i.e. the video itself, and the client has to pull a frame
  out of it. A2.4 says "a video drop is reshared as a still"; a poster URL makes that one fetch
  instead of a decode.

## 2. Drop segments carry no follow state

Already noted for item 9 and still true: nothing on a segment says whether the viewer follows its
author, so the viewer's options sheet reads the session's following list. A private account's
*pending* request therefore shows as "Follow" until tapped, at which point the server answers
`pending` and the row corrects itself. One `followState` field on the segment (or on its person)
would remove the wrong first frame.

## 3. `/drops/mention-suggestions` has no paging

It answers at most 20 after filtering (`mentionAllowed` + `hiddenUserIds`), with no cursor. That is
exactly A2.1's "up to 20", so nothing is broken — but a viewer who follows thousands of people can
only reach the 20 most recently followed without typing. A cursor would let the sheet scroll.

## 4. The mention-card daily cap is invisible to the client

C1 caps a drop at "20 mention cards a day per author to people who don't follow them"; past that,
mentions are kept but send no notification and no card. The client cannot tell this happened — the
post succeeds and the author sees the mention on their own drop, so they reasonably assume it
landed. If the response said how many cards were actually sent, the composer could say so.

## 5. Not a request: things the client deliberately does on its own

Recorded so nobody builds them twice.

- **The mention pill's look** is drawn client-side from `mentions` (handle, position, scale,
  rotation). It is deliberately not an image, so it stays tappable and works on video.
- **Mention stickers are no longer sent in `stickers`.** Android used to send a mention both as a
  sticker and (now) as `meta.mentions`, which would draw it twice. Only `meta.mentions` goes up.
  Drops posted by older Android builds still have mention stickers in `stickers`; they render but
  are not tappable, and no migration is wanted.
- **`canReshare` is re-checked** with `GET /drops/:id` immediately before a reshare uploads, per
  A2.4's last bullet, so a drop that expired while the composer was open fails politely rather
  than 403-ing the upload.
