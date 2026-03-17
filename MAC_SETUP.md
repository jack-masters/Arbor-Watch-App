# Setup Instructions for Mac

After cloning the repository on Mac, follow these steps:

## 1. Install Dependencies

```bash
npm install
```

This will automatically run `npx cap sync ios` as a post-install hook, which generates:
- `ios/App/App/capacitor.config.json`
- `ios/App/App/config.xml`
- `ios/App/App/public/` (web assets)

These files are generated from the Capacitor config and source code, so they're not committed to git.

## 2. Open in Xcode

```bash
open ios/App/App.xcodeproj
```

Xcode will automatically resolve Swift Package Manager dependencies (Capacitor, capacitor-watch).

## 3. Build and Run

- Select the iPhone 15 simulator (or your connected device)
- Press Cmd+R to build and run

## Watch Target

The project includes a Watch target for the paired Apple Watch. After building the iPhone app:

1. In Xcode, select the Watch target from the scheme dropdown
2. Select a Watch simulator (e.g., "Apple Watch Series 9 45mm")
3. Build and run the watch app

## Troubleshooting

- **"CapApp-SPM not found"** or **SPM errors**: Make sure the capacitor-watch package is fetched by Swift Package Manager. If stuck, try:
  - `Cmd+Shift+K` to clean build folder
  - Product → Update Package Dependencies (if available)
  - Close Xcode and reopen the project
- **"Missing public folder"**: Run `npm run sync:ios` to manually re-sync Capacitor assets
- **"Build failed"**: Clean build folder (Cmd+Shift+K) and try again

## With iOS Device + Watch

To test on real devices:
1. Connect iPhone and paired Watch via USB (or wireless after initial pairing)
2. Select the iPhone as build target
3. Build and run
4. Then switch to Watch target and build
5. When the iPhone app runs, it will send assignments to the Watch via WCSession

The Watch receives data even when offline—check `UserDefaults` to see persisted assignments.
