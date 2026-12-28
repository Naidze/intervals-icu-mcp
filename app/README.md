# Watts Next for iPhone and Android

One React Native + Expo app for both phones. So far: signing in, Today, the plan with its days and the season simulator, the coach
chat, and every exercise shown by the 3D athlete. Each screen has the sections and sizes of its page on the website; what only the website has (changing settings,
making a plan, the workout library, sharing) opens there (`open` in the answers, `lib/go.ts`).

The server decides what each screen says and what a tap does (`src/watts/api.ts` and its `todaydata`, `plandata`, `daydata`, `seasondata`, `settingsdata`, `gymdata` and `chatdata`);
the app draws it and sends a tap's `send` back as it came. Both use the
types in `src/watts/apptypes.ts`. Installed apps can be old, so only add to the answers under `/api/v1`, never rename or remove.

- `app/` the screens, `ui/` what they are made of, `lib/` signing in and talking to the server, `figure/` the athlete.
- Signing in opens Intervals.icu in the phone's browser and comes back with a code only this app can use (`src/watts/appcode.ts`).
  The session is kept in the phone's keychain.
- "See a sample day" shows `sample.json`, `sample-plan.json`, `sample-coach.json` and `sample-more.json`, made from the website's demo rider: `npx tsx app/tools/sample.mjs` from the repository's root.

The athlete is the website's: the same files (`public/watts-next/athlete/`) and the same code (`src/watts/figure/`). Only what the
graphics chip needs differs: the website draws with WebGL (`src/watts/figure/real/web.js`), the app with WebGPU (`figure/gpu.js`).

## Try it

- iPhone, from a Mac with Xcode and an Apple ID added in Xcode's settings (a free one works, the app then opens for 7 days):

      npm ci
      npx expo prebuild --platform ios
      open ios/WattsNext.xcworkspace

  Pick your team under Signing & Capabilities. With a free Apple ID, also change the bundle identifier to one of your own.
  Choose the Release scheme and your iPhone, then press Run.
- Android: take `watts-next.apk` from the newest full run of the "app" workflow on GitHub.

`react-native-reanimated`, `-worklets` and `-gesture-handler` aren't used by the app's own code. expo-router brings them along, and they are
listed in `package.json` to hold them at the versions this Expo SDK is made for: newer ones don't build on Android.

`ios/` and `android/` are made by `expo prebuild` and not kept in the repository.

## Check a change

- `npm run typecheck`, and `npm run versions` after adding or updating a package
- `node app/tools/compare.mjs out.png goblet` (from the repository's root) puts the website's athlete and the app's side by side.
- The "app" workflow checks the types and the bundle on every push. After a merge, or when started by hand, it also builds both apps,
  opens them on a pretend phone and photographs them (about 15 minutes).
- Open a screen directly: `wattsnext://sample?moment=morning` (or `before`, `after`), `wattsnext://sample?to=coach`, `wattsnext://exercise/pullup?who=woman&look=muscles`.
