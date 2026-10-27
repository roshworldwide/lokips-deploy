# iOS

Add every Swift file in `LokipsDrops` to the Lokips app target. iOS 17 or newer. SwiftUI. No extra packages.

Present `DropsFeatureView(store:)` from the existing Drops tab.

Implement `DropsRepository` with the Lokips API. The protocol’s default loads return nothing, so the screen is empty until real data arrives.

`DropViewerView` keeps the reply draft on the current segment only. Changing `index` clears it.

Event cover and drop media come from `PhotosPicker`, never from bundled sample images.

Read `../PRODUCT.md` before changing behaviour.
