#!/usr/bin/env bash
# Roda no emulador do GitHub Actions: testes do app e uma abertura do APK final com o site publicado.
set -uo pipefail
cd "$(dirname "$0")"
node test-server.cjs & server=$!
adb reverse tcp:3000 tcp:3000
adb logcat -c
timeout 900 ./gradlew --no-daemon installDebug installDebugAndroidTest
adb shell am instrument -w app.teleios.android.debug.test/androidx.test.runner.AndroidJUnitRunner | tee out/testes.txt
adb pull /sdcard/Android/data/app.teleios.android.debug/files/shots out/ || true
adb install -r out/teleios-teste.apk
adb shell am start -W -n app.teleios.android/.MainActivity
sleep 12
adb exec-out screencap -p > out/shots/site-publicado.png
adb logcat -d > out/logcat.txt
adb logcat -d -b crash > out/crash.txt
kill $server
grep -q "^OK (" out/testes.txt
