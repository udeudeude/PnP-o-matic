// swift-tools-version: 5.9

import PackageDescription

let package = Package(
    name: "PnPOMatic",
    platforms: [.macOS(.v11)],
    products: [
        .library(name: "PnPCore", targets: ["PnPCore"]),
        .executable(name: "PnPOMaticApp", targets: ["PnPOMaticApp"]),
        .executable(name: "PnPUnifiedMacHost", targets: ["PnPUnifiedMacHost"]),
    ],
    targets: [
        .target(name: "PnPCore"),
        .executableTarget(
            name: "PnPOMaticApp",
            dependencies: ["PnPCore"]
        ),
        .executableTarget(name: "PnPUnifiedMacHost"),
        .testTarget(
            name: "PnPCoreTests",
            dependencies: ["PnPCore"]
        ),
    ]
)
