// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "GravityHubCore",
    platforms: [.iOS(.v17), .macOS(.v13)],
    products: [.library(name: "GravityHubCore", targets: ["GravityHubCore"])],
    targets: [
        .target(name: "GravityHubCore"),
        .testTarget(name: "GravityHubCoreTests", dependencies: ["GravityHubCore"]),
    ]
)
