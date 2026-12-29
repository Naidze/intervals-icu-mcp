#!/bin/bash
# Builds the iPhone app and sends it to TestFlight, from a Mac whose Xcode is signed in to the paid Apple account:
#   TEAM=<team id> app/tools/testflight.sh          TEAM=… app/tools/testflight.sh build   (everything but the sending)
# The app has to exist in App Store Connect first. Each build gets the time as its number, so a later one is always higher.
# What's new in it goes along from "Next" in app/CHANGELOG.md, if this Mac has an App Store Connect key (testnotes.mjs).
set -euo pipefail
: "${TEAM:?the Apple team id}"
cd "$(dirname "$0")/.."
OUT=${OUT:-/tmp/watts-next-testflight}
[ "${1:-}" = build ] || node tools/testnotes.mjs check
rm -rf "$OUT" && mkdir -p "$OUT"
npm ci
npx expo prebuild --platform ios --clean
BUILD=$(date -u +%Y%m%d%H%M)
/usr/libexec/PlistBuddy -c "Set :CFBundleVersion $BUILD" ios/WattsNext/Info.plist
xcodebuild archive -workspace ios/WattsNext.xcworkspace -scheme WattsNext -configuration Release -destination 'generic/platform=iOS' \
  -archivePath "$OUT/WattsNext.xcarchive" -allowProvisioningUpdates DEVELOPMENT_TEAM="$TEAM" CODE_SIGN_STYLE=Automatic > "$OUT/build.log" 2>&1 \
  || { grep -E "error:|FAILED" "$OUT/build.log" || tail -60 "$OUT/build.log"; exit 1; }
WHERE=upload; [ "${1:-}" = build ] && WHERE=export
cat > "$OUT/how.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>$WHERE</string>
  <key>signingStyle</key><string>automatic</string>
  <key>teamID</key><string>$TEAM</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
xcodebuild -exportArchive -archivePath "$OUT/WattsNext.xcarchive" -exportOptionsPlist "$OUT/how.plist" -exportPath "$OUT/app" -allowProvisioningUpdates
[ $WHERE = export ] || node tools/testnotes.mjs "$BUILD" || echo "The build is sent, but without its notes."
