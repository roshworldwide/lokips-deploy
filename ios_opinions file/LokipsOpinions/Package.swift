// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "LokipsOpinions",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "LokipsOpinions", targets: ["LokipsOpinions"])
    ],
    targets: [
        .target(name: "LokipsOpinions")
    ]
)
