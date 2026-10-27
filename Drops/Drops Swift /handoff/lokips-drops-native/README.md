# Lokips Drops — native handoff

Give the `ios` folder to the iOS team and the `android` folder to the Android team.
`PRODUCT.md` is the behaviour contract. Both modules follow it.

There is no mock feed. People, events, and your drops start empty and come from Lokips.

## Drop in

iOS: add the `ios/LokipsDrops` Swift files to the Lokips app target. Present `DropsFeatureView` from the existing Drops tab. Implement `DropsRepository` against the Lokips API and pass it in.

Android: copy `android/src/main/kotlin/com/lokips/drops` into the app. Add the Compose dependencies if they are not already there. Call `DropsFeature(repository)` from the existing Drops destination. Implement `DropsRepository`.

Do not add a second bottom navigation. Lokips already has one. This module is only the Drops screen.

## What the teams wire

`DropsRepository` is the only network boundary. The screens never invent users, likes, or events.
Photo and video bytes go up through `postDrop`. Event covers go up through `createEvent`.
Seen rings, replies, and deletes call the matching methods.

## Rules that must not change

- A reply belongs to one drop. Moving to the next drop clears the draft and closes the keyboard.
- While the keyboard is open the drop is paused. It continues when the keyboard closes.
- The reply bar rises with the drop and sits on the keyboard.
- Event rings match ordinary drops: blue until watched, grey after, blue again when a new drop is added.
- Opening an event from search opens that event’s drops. Drop in from inside the event opens the composer for that event.
- The owner of a drop does not see like or reply on it. They can delete it from the menu.
- An event the user created can be deleted from the menu. Everyone else sees Drop in.
- An empty event shows a blue plus: “No drops for {name}. Be the first to drop.”
- A drop posted into an event also appears under Your drops, tagged Event drop, and opens that event.
- Stickers are pinched to resize. Delete by dragging onto the cross at the bottom right. No resize handles. No emoji button. No private drop.
