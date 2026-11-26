#!/usr/bin/env bash
set -euo pipefail

if [[ "$(uname -s)" != Darwin ]]; then
  echo "An Apple Xcode toolchain on macOS is required to build the iOS binary." >&2
  exit 2
fi
command -v xcodebuild >/dev/null

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
destination="${1:-$root/.local/ios-release}"
mkdir -p "$destination"
out="$(cd "$destination" && pwd)"
work="$(mktemp -d "${TMPDIR:-/tmp}/gravityhub-ipa.XXXXXXXX")"
trap 'rm -rf "$work"' EXIT

xcodebuild -project "$root/ios/GravityHub.xcodeproj" \
  -scheme GravityHub -configuration Release -destination 'generic/platform=iOS' \
  -derivedDataPath "$work/derived" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build

app="$work/derived/Build/Products/Release-iphoneos/GravityHub.app"
plist="$app/Info.plist"
plist_value() { /usr/libexec/PlistBuddy -c "Print $1" "$plist"; }
[[ "$(plist_value :CFBundleIdentifier)" == local.gravityhub.remote ]]
[[ "$(plist_value :CFBundleDisplayName)" == GravityHub ]]
[[ "$(plist_value :CFBundleSupportedPlatforms:0)" == iPhoneOS ]]
executable="$(plist_value :CFBundleExecutable)"
version="$(plist_value :CFBundleShortVersionString)"
build="$(plist_value :CFBundleVersion)"
[[ "$executable" == GravityHub ]]
xcrun lipo -verify_arch arm64 "$app/$executable"

mkdir -p "$work/package/Payload"
ditto "$app" "$work/package/Payload/GravityHub.app"
plutil -convert xml1 "$work/package/Payload/GravityHub.app/Info.plist"
(cd "$work/package" && zip -q -r -X "$work/GravityHub.ipa" Payload)
unzip -tq "$work/GravityHub.ipa"
(cd "$work" && shasum -a 256 GravityHub.ipa > GravityHub.ipa.sha256)
{
  printf 'display_name=GravityHub\nbundle_id=local.gravityhub.remote\nversion=%s\nbuild=%s\nsigning=unsigned\n' "$version" "$build"
  printf 'commit=%s\n' "$(git -C "$root" rev-parse HEAD 2>/dev/null || printf 'local-workspace')"
  xcodebuild -version
} > "$work/build-info.txt"
cp "$work/GravityHub.ipa" "$work/GravityHub.ipa.sha256" "$work/build-info.txt" "$out/"
printf 'Unsigned IPA ready: %s/GravityHub.ipa\n' "$out"
