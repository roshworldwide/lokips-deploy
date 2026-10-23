# Lokips Drops — Swift

Add the `LokipsDrops` folder to the Lokips iOS target. iOS 17 or newer. SwiftUI. No extra packages.

Also add `Fonts/Caveat-Bold.ttf` to the target, and add it under "Fonts provided by application" (`UIAppFonts`).

Present this from the existing Drops tab:

```swift
DropsFeature(api: LokipsDropsAPI(baseURL: server, token: { accessToken }), meId: currentUserId) { userId in
    // open that Lokips profile
}
```

`LokipsDropsAPI.swift` is the only file the server team edits. The screens are finished. Read `CLAUDE.md` before changing anything.

## Changed in the Lokips app (2026-10-23)

The folder went in as delivered ("Drops Swift" handoff). Since then:

- `LokipsDropsAPI.swift` calls the real `/drops` routes (see its header). Its `token` closure is async.
- `DropsFeature.swift`: `public` dropped from the struct. Public over internal types doesn't compile.
- Bug fixes the user asked for, none changing the look:
  - `ViewerView.swift`: the tap area (back, forward, swipe down) sits under the controls, not over them. Over them, the heart, the reply field, "by @handle", ••• and Drop in never got a tap.
  - `ViewerView.swift`: videos play their window and then move on, instead of stopping on the first frame.
  - `ViewerView.swift` and `ComposerView.swift`: a photo is drawn inside the screen. Filled to the screen's height, it had pushed the controls off the edges.
  - `ComposerView.swift`: picking a video works. Its first frame is the preview.
