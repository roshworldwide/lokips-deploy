# Stop. Do not redesign this.

The Swift in `LokipsDrops/` is the finished Lokips Drops interface. It already matches the product.

Your only job is to fill in `LokipsDropsAPI.swift` so the methods call the existing Lokips server. Map the JSON into the types in `Models.swift`. Do not change a view, a colour, a label, a size, or a timing.

Do not:
- invent a new layout
- add sample users, events, photos, or likes
- change "1 results" to "1 result"
- ~~change photo lengths from 15, 30, 45, 60~~ — **overridden on
  2026-10-25 at the app owner's request, for the viewer only.** A photo is
  on screen for 5 seconds (`DropViewerMetrics.photoSeconds`): using the
  composer's window as the time on screen is what made a drop look frozen.
  The composer still offers those four and the server still stores them;
  they no longer decide how long a photo is *shown*. See
  `docs/drops-viewer-runtime.md`.
- add a bottom tab bar
- show an event the user created both in the top row and under Event drops
- ~~remove the access card~~ — removed on 2026-10-25 at the app owner's
  request: its buttons never opened a photo library. Adding media opens
  Apple's picker instead, and no permission sheet of ours goes back in front
  of it. See `README.md`.
- send the media cross back to Drops while that card is open (moot since
  2026-10-25: there is no card, so the cross goes back to Drops)

- ~~change a view~~ for mentions, reshares and the profile ring — asked for
  by the app owner on 2026-10-25 in `Lokips_Mentions_Previews_Ring_iOS.md`,
  which changes the composer (the Mention tool now works, and stickers sit on
  the preview), the viewer (mention stickers, tap targets and the profile
  chip) and adds a reshare composer. Everything else in the views is
  untouched, and all three are behind flags that ship off. See
  `docs/drops-mentions-ios.md`.

- ~~change a view~~ for the viewer's runtime, its reply flow and your own
  drop's activity — asked for by the app owner on 2026-10-25. The progress
  bar now runs and hands on to the next drop and the next person, a reply
  reads "Reply to @handle", sending one shows a pill and also lands in the
  uploader's DM thread, and your own drop gets an eye and a heart over a
  viewers/likes sheet. Everything else in the views is untouched. See
  `docs/drops-viewer-runtime.md`.

If the running app does not look like these SwiftUI views, you changed too much. Put the views back.
