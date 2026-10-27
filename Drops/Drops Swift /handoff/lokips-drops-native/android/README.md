# Android

Copy `src/main/kotlin/com/lokips/drops/Drops.kt` into the Lokips Android app.

Build the Drops screen with Jetpack Compose from `DropsStore`. Do not ship a second bottom bar.

`DropsRepository` is the Lokips API. Default loads are empty. There are no sample users, events, or photos.

Match `../PRODUCT.md`. In particular:

- Your drop, New event, and Drop in stay on the home row even when the user has not posted yet.
- The photo picker uses the device library only.
- A reply draft is cleared when the viewer moves to another drop.
- Event rings are blue until watched, then silver, then blue again after a new drop.
