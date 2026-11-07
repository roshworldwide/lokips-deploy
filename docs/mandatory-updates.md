# Mandatory app updates

Every iOS update is mandatory: a copy older than the version live on the App
Store gets no access until it's updated. From 2026-10-29.

## How it works

**The App Store decides what "latest" is.** Nothing needs bumping on a
release: once Apple has a version live, every older copy stops.

| Where | What it does |
|---|---|
| iOS app, 1.0.21 and later (`App/AppUpdateGate.swift`) | Asks Apple's public lookup (`itunes.apple.com/lookup?bundleId=com.lokips.ios`) at launch and whenever the app comes back (at most every 10 minutes). If this copy is older, the app shows only Apple's standard alert ("Update Required") over the splash page, from 1.0.22 on; 1.0.21 shows its own "Update Lokips" page instead. The alert's one button opens the App Store, it can't be dismissed, and it's back on return if the update didn't happen. A `426 UpdateRequired` from the server does the same. iOS has no system prompt that forces an update, so the app has to ask. |
| Server (`backend/src/lib/appUpdate.ts`, hook in `server.ts`) | Reads the same lookup every 10 minutes. Any API call from an older iOS app gets `426 UpdateRequired` with "This version of Lokips is no longer supported. Update the app from the App Store to keep using it." That is what reaches 1.0.20 and earlier, which have no Update screen; they show the message where they show errors (feed, sign-in). |

- **Which version is asking:** 1.0.21+ sends `X-App-Version`, `X-App-Platform: ios`
  and `X-OS-Version`. Older builds are known by the system User-Agent
  (`Lokips/<build> CFNetwork/…`): builds up to 45 count as 1.0.19, 46–66 as
  1.0.20 (`LEGACY_BUILDS`). A newer build without the header is let through.
- **Never a lock-out by accident:**
  - If the App Store can't be reached, or hasn't answered yet, nobody is refused.
  - If a new version needs a newer iOS than a device has, that device isn't told
    to update.
  - Web, Android, the push extension and scripts are never refused.
  - A build in App Review or on TestFlight is newer than the live one, so it
    passes.

## Turning it off

Set `APP_UPDATE_ENFORCE=off` in `deploy/ec2/.env.production` and redeploy the
backend. Use it if Apple's lookup ever reports a version people can't download
yet. The app's own check stays on; it only acts on what Apple says.

## Not covered yet

- **Android:** the app sends nothing that identifies its version, so the server
  can't tell old copies apart, and there is no update screen. It needs an
  Android release that sends `X-App-Version` and `X-App-Platform: android`,
  plus a source for "latest" (Play Store, or a server setting).
- **A release goes out to everyone at once.** The moment Apple shows the new
  version, older copies must update. Apple's lookup usually lags the store
  slightly, not leads it.

## Android (2026-11-01)

Google Play has no public "latest version" lookup, so the floor is ours:
`ANDROID_MIN_VERSION_CODE` (default `0` = nobody is refused). The app sends
`X-App-Platform: android` and `X-App-Build: <versionCode>` on every call; a build
below the floor gets the same `426 UpdateRequired` (message points to Google Play).
The app then shows an undismissable Update dialog (`ForcedUpdate`,
`core/update/AppUpdatePrompt.kt`) that opens the Play listing. Raise the number in
`deploy/ec2/.env.production` after a release is live on Play. `APP_UPDATE_ENFORCE=off`
switches this off too.
