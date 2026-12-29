# Watts Next for iPhone and Android

One React Native + Expo app for both phones. So far: signing in, Today (with a plan or on daily suggestions), making and changing a plan, its days and the season simulator, the coach
chat, the coach's notifications, readiness, progress and the athlete profile, the workout library, strength and mobility sessions followed set by set, every exercise shown by the 3D athlete, sharing, the year as a story, sessions of their own, the setup guide and the lessons. Each screen has the sections and sizes of its page on the website; what only the website has (the owner's pages, the consent page) opens there (`open` in the answers, `lib/go.ts`).

The server decides what each screen says and what a tap does (`src/watts/api.ts` and its `todaydata`, `plandata`, `daydata`, `seasondata`, `formdata`, `suggestdata`, `apple`, `settingsapp`, `gymdata`, `librarydata`, `numbersdata` and `chatdata`);
the app draws it and sends a tap's `send` back as it came. Both use the
types in `src/watts/apptypes.ts`. Readiness, Progress and the athlete profile come as a list of parts (`Block`: a graph, a number that opens, a card), drawn by
`ui/blocks.tsx` and `ui/chart.tsx`, so the server can add to them without a new version of the app. A row of Settings is a list of parts too (`Setting`: a choice, a form, a button), drawn by `ui/setting.tsx`. The forms about the plan (`FormPage`: a new plan, the usual week, this week, strength, daily suggestions) are parts as well, some with `when` they show, drawn by `ui/form.tsx`; `test-app.mjs` checks that they say and ask what the website's page does. Connecting Garmin opens Garmin's page in the phone's browser (`/garmin/app`), which comes back with a sealed code that only the app that started it can use. Installed apps can be old, so only add to the answers under `/api/v1`, never rename or remove.

- The share card and the year's story are drawn by the website's own code: `lib/drawn.js` is made from it by `npx tsx app/tools/drawn.mjs`, and `lib/pen.ts` carries its canvas orders out with Skia. Cards on Today and the steps of the setup guide are read off the website's components (`src/watts/appjsx.ts`).
- Apple Health (iPhone): `modules/apple-health` is a small native part of our own that only reads, `lib/nights.ts` makes nights of it, and `lib/health.ts` sends them before Today is asked for. It needs the HealthKit capability on the app id, which Xcode adds when it signs the app.
- `app/` the screens, `ui/` what they are made of, `lib/` signing in and talking to the server, `figure/` the athlete.
- Signing in opens Intervals.icu in the phone's browser and comes back with a code only this app can use (`src/watts/appcode.ts`).
  The session is kept in the phone's keychain.
- "See a sample day" shows `sample.json`, `sample-plan.json`, `sample-coach.json`, `sample-library.json`, `sample-pages.json`, `sample-forms.json`, `sample-share.json`, `sample-learn.json` and `sample-more.json`, made from the website's demo rider: `npx tsx app/tools/sample.mjs` from the repository's root.

The athlete is the website's: the same files (`public/watts-next/athlete/`) and the same code (`src/watts/figure/`). Only what the
graphics chip needs differs: the website draws with WebGL (`src/watts/figure/real/web.js`), the app with WebGPU (`figure/gpu.js`).

## Following a session

`lib/follow.ts` knows what comes after what (`test-follow.mjs` checks it), `app/follow/[id].tsx` draws it. The words are the website's
(`src/watts/gymfollow.tsx`). It keeps the screen on, beeps over music, and holds on to the sets until the server has saved them.

## Notifications

The server sends them straight to Apple (`src/watts/apns.ts`), with a key made in the Apple developer account (Keys, Apple Push Notifications
service, team scoped, sandbox and production). It needs three Cloudflare secrets: `APNS_KEY` (the text of the .p8 file), `APNS_KEY_ID` and
`APNS_TEAM_ID`. They only reach an app signed by that team with the identifier `cc.wattsnext.app`; a free Apple ID can't sign it any more, because of
the notifications.

On Android they go through Google's Firebase (`src/watts/fcm.ts`), with one Cloudflare secret, `FCM_KEY`: the text of the service account's key file
(Firebase console, Settings, Service accounts). The app finds the project by `google-services.json` (Firebase console, the Android app `cc.wattsnext.app`):
put it in `app/` and name it in `app.json` as `android.googleServicesFile`. Without it the app builds, but can't turn notifications on. Nothing in that file is secret.

## Try it

- iPhone, from a Mac with Xcode and an Apple ID added in Xcode's settings that is in the paid Apple Developer Program:

      npm ci
      npx expo prebuild --platform ios
      open ios/WattsNext.xcworkspace

  Pick your team under Signing & Capabilities.
  Choose the Release scheme and your iPhone, then press Run.
- TestFlight, so the iPhone needs no cable: `TEAM=<team id> app/tools/testflight.sh` on that Mac sends a build. It shows in the TestFlight app
  some minutes later and works for 90 days. The app says it has no encryption of its own (`ITSAppUsesNonExemptEncryption`): it only uses https.
  Write what's new under "Next" in `app/CHANGELOG.md` first: it goes along as TestFlight's "What to Test". That needs an App Store Connect API key on
  the Mac: App Store Connect, Users and Access, Integrations, Team Keys, access App Manager. The downloaded file goes in
  `~/.appstoreconnect/private_keys`, with the Issuer ID from that page in a file named `issuer` beside it.
- Android: run the "app" workflow on GitHub with "release" ticked. Half an hour later `WattsNext.apk` is at
  https://github.com/Naidze/watts-next/releases/download/android/WattsNext.apk, always the newest one, and installs over the one before.
  It's signed with the key every React Native project starts with, so a version from Google Play would have to be installed anew.

`react-native-reanimated`, `-worklets` and `-gesture-handler` aren't used by the app's own code. expo-router brings them along, and they are
listed in `package.json` to hold them at the versions this Expo SDK is made for: newer ones don't build on Android.

`ios/` and `android/` are made by `expo prebuild` and not kept in the repository.

## Check a change

- `npm run typecheck`, and `npm run versions` after adding or updating a package
- `node app/tools/compare.mjs out.png goblet` (from the repository's root) puts the website's athlete and the app's side by side.
- The "app" workflow checks the types and the bundle on every push. After a merge, or when started by hand, it also builds both apps,
  opens them on a pretend phone and photographs them (about 15 minutes).
- Open a screen directly: `wattsnext://sample?moment=morning` (or `before`, `after`), `wattsnext://sample?to=coach`, `wattsnext://exercise/pullup?who=woman&look=muscles`.
