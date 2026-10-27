# Stop. Do not redesign this.

The Swift in `LokipsDrops/` is the finished Lokips Drops interface. It already matches the product.

Your only job is to fill in `LokipsDropsAPI.swift` so the methods call the existing Lokips server. Map the JSON into the types in `Models.swift`. Do not change a view, a colour, a label, a size, or a timing.

Do not:
- invent a new layout
- add sample users, events, photos, or likes
- change "1 results" to "1 result"
- change photo lengths from 15, 30, 45, 60
- add a bottom tab bar
- show an event the user created both in the top row and under Event drops
- remove the access card
- send the media cross back to Drops while that card is open

If the running app does not look like these SwiftUI views, you changed too much. Put the views back.
