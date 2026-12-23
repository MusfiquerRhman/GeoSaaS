#!/bin/sh
set -eu
: "${EXPO_PUBLIC_API_URL:?Set the API origin for the Android build}"
if [ ! -f android/gradlew ]; then
  ./node_modules/.bin/expo prebuild --platform android --no-install
fi
cd android
sh ./gradlew --no-daemon --max-workers=2 :app:assembleDebug \
  "-PreactNativeArchitectures=${ANDROID_ABIS:-arm64-v8a,x86_64}"
mkdir -p /artifacts
cp app/build/outputs/apk/debug/app-debug.apk /artifacts/app-debug.apk
echo "Created /artifacts/app-debug.apk"
