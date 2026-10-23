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
