# Lokips Opinions — SwiftUI

One package for the iOS team. Same screens as the web Opinions section. No backend in this package. Replace `OpinionsStore` and `SampleOpinions` with the Lokips API.

## Drop in

1. Add the `LokipsOpinions` folder as a local Swift package.
2. `import LokipsOpinions`
3. Show `OpinionsRootView()` from the Opinions tab.

iOS 17+.

## What the API should replace

- List of L.Topics and opinions (`SampleOpinions`)
- Logged-in viewer: opinion ID and handle (`viewer`)
- Create topic, post opinion, vote, view count, save flag

Opinions stay anonymous. The topic creator is public as `by (@handle)`.

Vote is one direction at a time. Rank is upvotes minus downvotes. A view counts once, then waits 60 minutes. Topic names keep the typed case. A second topic with the same letters in another case is rejected.

Saved items belong in the existing Lokips save section. This package only keeps the save flag.
