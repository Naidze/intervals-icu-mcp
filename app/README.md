# Watts Next for iPhone and Android

One React Native + Expo app for both phones. For now it shows the 3D athlete doing every exercise; the training plan comes next.

The athlete is the website's: the same files (`public/watts-next/athlete/`) and the same code (`src/watts/figure/`). Only what the
graphics chip needs differs: the website draws with WebGL (`src/watts/figure/real/web.js`), the app with WebGPU (`figure/gpu.js`).

## Try it

- iPhone, from a Mac with Xcode and an Apple ID added in Xcode's settings (a free one works, the app then opens for 7 days):

      npm ci
      npx expo prebuild --platform ios
      open ios/WattsNext.xcworkspace

  Pick your team under Signing & Capabilities. With a free Apple ID, also change the bundle identifier to one of your own.
  Choose the Release scheme and your iPhone, then press Run.
- Android: take `watts-next.apk` from the newest run of the "app" workflow on GitHub.

`ios/` and `android/` are made by `expo prebuild` and not kept in the repository.

## Check a change

- `npm run typecheck`
- `node app/tools/compare.mjs out.png goblet` (from the repository's root) puts the website's athlete and the app's side by side.
- The "app" workflow builds both apps, opens them on a pretend phone and photographs them.
- Open an exercise directly: `wattsnext://exercise/pullup?who=woman&look=muscles`.
