fastlane documentation
----

# Installation

Make sure you have the latest version of the Xcode command line tools installed:

```sh
xcode-select --install
```

For _fastlane_ installation instructions, see [Installing _fastlane_](https://docs.fastlane.tools/#installing-fastlane)

# Available Actions

## iOS

### ios test

```sh
[bundle exec] fastlane ios test
```

Type-check + build for simulator (used by CI).

### ios build

```sh
[bundle exec] fastlane ios build
```

Build a Release IPA locally (no upload).

### ios beta

```sh
[bundle exec] fastlane ios beta
```

Bump build number, archive, upload to TestFlight.

### ios screenshots

```sh
[bundle exec] fastlane ios screenshots
```

Capture screenshots for the App Store via Snapshot.

----

This README.md is auto-generated and will be re-generated every time [_fastlane_](https://fastlane.tools) is run.

More information about _fastlane_ can be found on [fastlane.tools](https://fastlane.tools).

The documentation of _fastlane_ can be found on [docs.fastlane.tools](https://docs.fastlane.tools).
