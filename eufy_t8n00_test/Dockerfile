# The pinned builds passed their full test suites when they were added. They are not run again here: a
# timing-dependent test on a busy Home Assistant host would fail the installation.
FROM node:24-bookworm-slim AS qualification
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
WORKDIR /qualification/fullhd05
RUN curl -fsSL https://codeload.github.com/fubo08/ha-eufy-sdk-bridge/tar.gz/a3459db2d271736b63acb674c9fd3d51872c4379 | tar -xz --strip-components=1
RUN npm ci --ignore-scripts
RUN cp -a /qualification/fullhd05 /qualification/fullhd78
WORKDIR /qualification/fullhd78
RUN npm install --ignore-scripts --no-save --package-lock=false @mega-yfue/eufy-sdk@0.6.0-beta.78 node-datachannel@0.33.6
RUN npm install --ignore-scripts --no-save --package-lock=false @mega-yfue/eufy-sdk@0.6.0-beta.84 node-datachannel@0.33.6
WORKDIR /qualification/registry05
RUN curl -fsSL https://codeload.github.com/Couponslegrand/ha-eufy-sdk-bridge/tar.gz/f00bcf74c0f3736e38841a69796afbe06f99688e | tar -xz --strip-components=1
RUN npm ci --ignore-scripts
RUN find /qualification -path '*/node_modules' -prune -o -name '*.mjs' -exec node --check {} \;
RUN rm -rf /qualification/fullhd05/node_modules /qualification/fullhd78/node_modules /qualification/registry05/node_modules

FROM node:24-bookworm-slim AS sdk
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
WORKDIR /sdks/baseline
RUN curl -fsSL https://codeload.github.com/mega-yfue/eufy-sdk/tar.gz/91be47bc68fbf424121629172676a2662a339f0d | tar -xz --strip-components=1
RUN npm ci --ignore-scripts && npm run build && npm prune --omit=dev --ignore-scripts
WORKDIR /sdks/candidate
RUN curl -fsSL https://codeload.github.com/mega-yfue/eufy-sdk/tar.gz/326ec9507d8e92638ffa3f528e65843206dc1152 | tar -xz --strip-components=1
RUN npm ci --ignore-scripts && npm run build && npm prune --omit=dev --ignore-scripts
# SDK beta-0.9.0 with PR 962 in its current form, built from our branch.
WORKDIR /sdks/pr962
RUN curl -fsSL https://codeload.github.com/fubo08/eufy-sdk/tar.gz/5cb3b723be7882f646d0932c828f2ce22e9adf62 | tar -xz --strip-components=1
RUN npm ci --ignore-scripts && npm run build && rm -rf node_modules

FROM ghcr.io/mega-yfue/ha-eufy-sdk-bridge:0.7.2
RUN apk add --no-cache jq
COPY --from=qualification /qualification /profiles
COPY --from=sdk /sdks /sdks
WORKDIR /profiles/combined78
RUN curl -fsSL https://codeload.github.com/fubo08/ha-eufy-sdk-bridge/tar.gz/a72e983ac429a7e1e8c4e22ed2a7648b0646d54e | tar -xz --strip-components=1
RUN npm install --omit=dev --no-save --package-lock=false --no-audit --no-fund @mega-yfue/eufy-sdk@0.6.0-beta.78 node-datachannel@0.33.6
WORKDIR /profiles/fullhd05
RUN npm ci --omit=dev --no-audit --no-fund
WORKDIR /profiles/fullhd78
RUN npm install --omit=dev --no-save --package-lock=false --no-audit --no-fund @mega-yfue/eufy-sdk@0.6.0-beta.78 node-datachannel@0.33.6
WORKDIR /profiles/registry05
RUN npm ci --omit=dev --no-audit --no-fund
RUN rm -rf /app && ln -s /profiles/combined78 /app
WORKDIR /app
COPY registry-recovery.mjs /qualification/registry-recovery.mjs
RUN node --check /qualification/registry-recovery.mjs
WORKDIR /sdks/baseline
RUN npm ci --omit=dev --ignore-scripts && node -e "require('node-datachannel')"
WORKDIR /app
COPY opus-ogg.mjs /qualification/opus-ogg.mjs
COPY rtc-audio-format.mjs /qualification/rtc-audio-format.mjs
COPY rtc-talkback-probe.mjs /qualification/rtc-talkback-probe.mjs
COPY native-rtc-probe.mjs /qualification/native-rtc-probe.mjs
RUN node --check /qualification/native-rtc-probe.mjs && node --check /qualification/rtc-audio-format.mjs
WORKDIR /qualification/events
RUN npm install --prefix /qualification/events --ignore-scripts --omit=dev --no-audit --no-fund @mega-yfue/eufy-sdk@0.7.0-beta.75
COPY station-events/ ./
RUN node --test probe.test.mjs && node --check probe.mjs && node --input-type=module -e "import { EufyMega, LoginStatus, MemorySessionStore } from '@mega-yfue/eufy-sdk'; if (!EufyMega.prototype.readStationTable || !LoginStatus || !MemorySessionStore) process.exit(1)"
# The previous build, kept to go back to.
WORKDIR /profiles/personHistoryReview
RUN curl -fsSL https://codeload.github.com/fubo08/ha-eufy-sdk-bridge/tar.gz/87ce5aba33e49b6a294ef8d3a6a4e60a7eead0e3 | tar -xz --strip-components=1 \
 && npm ci --omit=dev --no-audit --no-fund \
 && node --test test/nvr-person-history.test.mjs
ARG TARGETARCH
RUN curl -fsSL -o ./go2rtc "https://github.com/AlexxIT/go2rtc/releases/download/v1.11.0/go2rtc_linux_${TARGETARCH:-amd64}" && chmod +x ./go2rtc
COPY station-events/review-evidence.mjs ./
COPY sdk-080-live-patch.mjs sdk-090-dev-patch.mjs sdk-live-stats-patch.mjs bridge-live-stats-patch.mjs bridge-nvr-session.mjs bridge-person-trace-patch.mjs person-trace.mjs person-trace.test.mjs /qualification/
WORKDIR /profiles/personHistory
RUN curl -fsSL https://codeload.github.com/fubo08/ha-eufy-sdk-bridge/tar.gz/c409c99bdb041586934ba82032aee9d4efe0057b | tar -xz --strip-components=1 \
 && node /qualification/bridge-nvr-session.mjs src/routes/stream-clients.mjs \
 && node --check src/routes/stream-clients.mjs \
 && npm ci --omit=dev --no-audit --no-fund \
 && node /qualification/sdk-080-live-patch.mjs node_modules/@mega-yfue/eufy-sdk/dist/index.js \
 && node --check node_modules/@mega-yfue/eufy-sdk/dist/index.js \
 && node --test test/nvr-person-history.test.mjs \
 && cp /profiles/personHistoryReview/go2rtc ./go2rtc
# Bridge dev a973c63 with the combined view of both lenses (view "all", our branch) on SDK 0.9.0-beta.41, its
# bundle replaced by the one built above from SDK PR 962 (own client per camera).
# NVR_OWN_CLIENT=1 (option nvr_own_client) turns that change off, for comparison runs.
WORKDIR /profiles/dev
RUN curl -fsSL https://codeload.github.com/fubo08/ha-eufy-sdk-bridge/tar.gz/09478873152ed3709dc4a28af526f20125e6379f | tar -xz --strip-components=1 \
 && sed -i 's/String(stationSn).startsWith("T8N00")/(!process.env.NVR_OWN_CLIENT \&\& String(stationSn).startsWith("T8N00"))/' src/routes/stream-clients.mjs \
 && grep -q 'process.env.NVR_OWN_CLIENT' src/routes/stream-clients.mjs \
 && sed -i 's/kind === "audio" \&\& cfg.streamInstantStart \&\& view === 0 ?/kind === "audio" \&\& cfg.streamInstantStart ?/' src/routes/stream.mjs \
 && grep -q 'kind === "audio" && cfg.streamInstantStart ?' src/routes/stream.mjs \
 && node /qualification/bridge-live-stats-patch.mjs src/live-clock.mjs \
 && node --check src/live-clock.mjs \
 && node --test /qualification/person-trace.test.mjs \
 && node /qualification/bridge-person-trace-patch.mjs \
 && node --check server.mjs && node --check src/person-trace.mjs && node --check src/nvr-person-history.mjs \
 && node --check src/routes/stream-clients.mjs \
 && npm ci --omit=dev --no-audit --no-fund \
 && npm install --omit=dev --no-save --no-audit --no-fund @mega-yfue/eufy-sdk@0.9.0-beta.41 \
 && rm -rf node_modules/@mega-yfue/eufy-sdk/dist && cp -r /sdks/pr962/dist node_modules/@mega-yfue/eufy-sdk/dist \
 && node /qualification/sdk-live-stats-patch.mjs node_modules/@mega-yfue/eufy-sdk/dist/index.js \
 && node --check node_modules/@mega-yfue/eufy-sdk/dist/index.js \
 && node --test test/nvr-person-history.test.mjs test/optical-views.test.mjs \
 && cp /profiles/personHistoryReview/go2rtc ./go2rtc
WORKDIR /app
COPY run.sh /run.sh
RUN chmod +x /run.sh && sh -n /run.sh
CMD ["/run.sh"]
