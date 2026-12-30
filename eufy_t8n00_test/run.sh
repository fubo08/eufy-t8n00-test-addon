#!/bin/sh
set -eu
profile="$(jq -r '.qualification_profile // "combined78"' /data/options.json)"
if [ "$profile" = dev ] || [ "$profile" = personHistory ] || [ "$profile" = personHistoryReview ]; then
  cd "/profiles/$profile"
  export PATH="$PWD:$PATH" BRIDGE_APP_DIR="$PWD" EUFY_NVR_PERSON_HISTORY=1
  export EUFY_EMAIL="$(jq -r '.email' /data/options.json)"
  export EUFY_PASSWORD="$(jq -r '.password' /data/options.json)"
  export EUFY_COUNTRY="$(jq -r '.country' /data/options.json)"
  export EUFY_SESSION=/data/.eufy-session.json GO2RTC_CONFIG=/data/go2rtc.yaml
  export BRIDGE_HOST=0.0.0.0 BRIDGE_PORT=3000
  if [ "$(jq -r '.debug_p2p // false' /data/options.json)" = true ]; then export BRIDGE_DEBUG_P2P=1; fi
  if [ "$profile" = personHistoryReview ]; then
    echo 'Bridge 87ce5aba33e49b6a294ef8d3a6a4e60a7eead0e3 SDK 0.7.0'
    exec node --import ./review-evidence.mjs server.mjs
  fi
  if [ "$profile" = dev ]; then
    if [ "$(jq -r '.nvr_own_client // false' /data/options.json)" = true ]; then export NVR_OWN_CLIENT=1; fi
    echo "Bridge 09478873152ed3709dc4a28af526f20125e6379f SDK 0.9.0-beta.41 + PR 962 + client per view (5cb3b723) + silence on every view, own client per NVR camera: ${NVR_OWN_CLIENT:-0}"
    if [ "$(jq -r '.debug_live_stats // false' /data/options.json)" = true ]; then export EUFY_LIVE_STATS=1; fi
    export EUFY_PERSON_TRACE="$(jq -r '.debug_person_cameras // ""' /data/options.json)"
    exec node server.mjs
  fi
  echo 'Bridge c409c99bdb041586934ba82032aee9d4efe0057b SDK 0.8.0'
  exec node server.mjs
fi
if [ "$profile" = stationEvents ]; then
  exec node /qualification/events/probe.mjs
fi
case "$profile" in sdkAudioFormat) exec node /qualification/native-rtc-probe.mjs candidate audioFormat ;; sdkSoloTalkback) exec node /qualification/native-rtc-probe.mjs candidate soloTalkback ;; esac
case "$profile" in
  sdkPairE40First) exec node /qualification/native-rtc-probe.mjs candidate pairE40First ;;
  sdkPairS4First) exec node /qualification/native-rtc-probe.mjs candidate pairS4First ;;
esac
case "$profile" in combined78|fullhd05|fullhd78|registry05|sdkBaseline|sdk685|sdkWarm|sdkCold|sdkPersistCold|sdkPersistRestored|sdkPersistPair|sdkPersistS4) ;; *) echo 'Unsupported audio qualification profile' >&2; exit 1 ;; esac
case "$profile" in sdkBaseline) exec node /qualification/native-rtc-probe.mjs baseline ;; sdk685) exec node /qualification/native-rtc-probe.mjs candidate ;; sdkWarm) exec node /qualification/native-rtc-probe.mjs candidate warm ;; sdkCold) exec node /qualification/native-rtc-probe.mjs candidate cold ;; sdkPersistCold) exec node /qualification/native-rtc-probe.mjs candidate persistCold ;; sdkPersistRestored) exec node /qualification/native-rtc-probe.mjs candidate persistRestored ;; sdkPersistPair) exec node /qualification/native-rtc-probe.mjs candidate persistPair ;; sdkPersistS4) exec node /qualification/native-rtc-probe.mjs candidate persistS4 ;; esac
cd "/profiles/$profile"
node -e 'console.log("Qualification profile",process.argv[1],"SDK",require("./node_modules/@mega-yfue/eufy-sdk/package.json").version,"datachannel",require("./node_modules/node-datachannel/package.json").version)' "$profile"
export EUFY_EMAIL="$(jq -r '.email' /data/options.json)"
export EUFY_PASSWORD="$(jq -r '.password' /data/options.json)"
export EUFY_COUNTRY="$(jq -r '.country' /data/options.json)"
export EUFY_SESSION=/data/.eufy-session.json
export GO2RTC_CONFIG=/data/go2rtc.yaml
export BRIDGE_APP_DIR="/profiles/$profile"
case "$profile" in pacing78|combinedPacing78) export BRIDGE_AUDIO_BUFFER_MS="$(jq -r '.audio_buffer_ms // 384' /data/options.json)" ;; *) export BRIDGE_AUDIO_BUFFER_MS=0 ;; esac
exec node server.mjs
