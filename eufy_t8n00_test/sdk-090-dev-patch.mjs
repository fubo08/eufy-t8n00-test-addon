// Corrections to the installed eufy SDK 0.9.0-beta.34 for the T8N00, applied while the add-on is built.
//
// Each camera's live view runs on a client of its own (login, app id and data channel) that closes with the view, and a
// push is handed on once: https://github.com/mega-yfue/eufy-sdk/pull/962 (open). The edits are the difference between
// the SDK's bundle with and without that change.
//
// Each text must occur exactly once: with another SDK version the build stops instead of half patching it.
import fs from "node:fs";

const file = process.argv[2];
const edits = [
  [
`import { createECDH as createECDH4, randomInt as randomInt7 } from "node:crypto";
`,
`import { createECDH as createECDH4, createHash as createHashLane, randomInt as randomInt7 } from "node:crypto";
`,
  ],
  [
`  mediaProviderFor(route) {
`,
`  mediaProviderFor(camera) {
    const own = this.deps.sessionPerCamera && camera.attached && camera.stationSn.startsWith("T8N00");
    const lane = own ? \`\${camera.stationSn}/\${camera.cameraSn}\` : void 0;
    const route = { ...camera, lane };
`,
  ],
  [
`        const st = this.stations.get(sn);
`,
`        const st = this.stations.get(route.lane ?? sn);
`,
  ],
  [
`    for (const sn of [...this.stations.keys()])
      this.drop(sn);
`,
`    for (const key of [...this.stations.keys()])
      this.drop(key);
`,
  ],
  [
`  /** The station's client, created and started on first use; a route missing its did, license or host throws. */
  station(route) {
    const sn = route.stationSn;
    const known = this.stations.get(sn);
`,
`  /**
   * The station's client, or the one of the route's lane, created and started on first use; a route missing its did,
   * license or host throws. A lane logs in on its own and calls under an app id of its own.
   */
  station(route) {
    const sn = route.stationSn;
    const key = route.lane ?? sn;
    const known = this.stations.get(key);
`,
  ],
  [
`      appId: this.deps.appId,
      token: this.deps.tokens?.get(sn),
      logger: this.deps.logger
    });
    signal.on("token", (t) => this.deps.tokens?.set(sn, t));
`,
`      appId: route.lane ? createHashLane("md5").update(\`\${this.deps.appId}:\${key}\`).digest("hex").slice(0, 16) : this.deps.appId,
      token: this.deps.tokens?.get(key),
      logger: this.deps.logger
    });
    signal.on("token", (t) => this.deps.tokens?.set(key, t));
`,
  ],
  [
`        if (this.stations.get(sn) === st)
          this.stations.delete(sn);
`,
`        if (this.stations.get(key) === st)
          this.stations.delete(key);
`,
  ],
  [
`      logins: 0
    };
    this.stations.set(sn, st);
`,
`      logins: 0,
      lane: route.lane,
      holds: 0
    };
    this.stations.set(key, st);
`,
  ],
  [
`        placed.on("notify", (_cmd, body, head) => this.deps.onFrame?.(sn, decodeFrame(sn, parseDataFrameHeader(head), body, body, P2PDataType.DATA)));
`,
`        placed.on("notify", (_cmd, body, head) => {
          if (this.reporter(sn) === placed)
            this.deps.onFrame?.(sn, decodeFrame(sn, parseDataFrameHeader(head), body, body, P2PDataType.DATA));
        });
`,
  ],
  [
`    await this.loggedIn(sn, st, AbortSignal.any([AbortSignal.timeout(CONNECT_TIMEOUT_MS2), ...opts.signal ? [opts.signal] : []]), opts.signal);
    this.refuseIfWatched(route);
    const current = this.lives.get(key);
    if (current && current.cameraSn !== route.cameraSn) {
      this.lives.delete(key);
      current.source.dispose();
    }
    let entry = this.lives.get(key);
    if (!entry) {
      const source = new SharedLiveSource({
        makeStream: () => entry.stream = this.pmStream(route, st, live, opts.entryType ?? 0, opts.view),
        label: \`\${sn}#\${route.channel}\`,
        logger: this.deps.logger,
        powered: opts.powered,
        batteryBudgetMs: opts.batteryBudgetMs,
        budgetGraceMs: opts.budgetGraceMs,
        preBufferSeconds: opts.preBufferSeconds,
        onStopped: () => {
          if (this.lives.get(key)?.source === source)
            this.lives.delete(key);
        }
      });
      entry = { cameraSn: route.cameraSn, source };
      this.lives.set(key, entry);
    }
    return await use(entry.source);
`,
`    const release = this.hold(st);
    try {
      await this.loggedIn(sn, st, AbortSignal.any([AbortSignal.timeout(CONNECT_TIMEOUT_MS2), ...opts.signal ? [opts.signal] : []]), opts.signal);
      this.refuseIfWatched(route);
      const current = this.lives.get(key);
      if (current && current.cameraSn !== route.cameraSn) {
        this.lives.delete(key);
        current.source.dispose();
      }
      let entry = this.lives.get(key);
      if (!entry) {
        const source = new SharedLiveSource({
          makeStream: () => entry.stream = this.pmStream(route, this.station(route), live, opts.entryType ?? 0, opts.view),
          label: \`\${sn}#\${route.channel}\`,
          logger: this.deps.logger,
          powered: opts.powered,
          batteryBudgetMs: opts.batteryBudgetMs,
          budgetGraceMs: opts.budgetGraceMs,
          preBufferSeconds: opts.preBufferSeconds,
          onStopped: () => {
            if (this.lives.get(key)?.source === source)
              this.lives.delete(key);
          }
        });
        entry = { cameraSn: route.cameraSn, source };
        this.lives.set(key, entry);
      }
      return await use(entry.source);
    } finally {
      release();
    }
`,
  ],
  [
`    const release = this.holdDataChannel(route, st);
`,
`    const closeData = this.holdDataChannel(route, st);
    const release = this.hold(st);
`,
  ],
  [
`      st.signal.hangup(placed.call.uuid);
`,
`      st.signal.hangup(placed.call.uuid);
      closeData();
`,
  ],
  [
`      st.kept = true;
`,
`      st.kept = true;
      const release = this.hold(st);
`,
  ],
  [
`        this.deps.logger?.warn(\`[rtc] \${sn} live \${cmd} over the data channel: \${String(e)}\`);
        return false;
      }
`,
`        this.deps.logger?.warn(\`[rtc] \${sn} live \${cmd} over the data channel: \${String(e)}\`);
        return false;
      } finally {
        release();
      }
`,
  ],
  [
`  drop(sn) {
    const st = this.stations.get(sn);
    this.stations.delete(sn);
`,
`  /** The one channel whose notifies are handed on: the station's shared one when connected, else a lane's. */
  reporter(sn) {
    const lanes = [...this.stations].filter(([key]) => key.startsWith(\`\${sn}/\`)).map(([, st]) => st);
    return [this.stations.get(sn), ...lanes].find((st) => st?.data?.connected)?.data;
  }
  /** Keep a client in use until the returned function is called; a lane's client closes with its last use. */
  hold(st) {
    st.holds++;
    let held = true;
    return () => {
      if (!held)
        return;
      held = false;
      if (!--st.holds && st.lane && this.stations.get(st.lane) === st)
        this.drop(st.lane);
    };
  }
  drop(key) {
    const st = this.stations.get(key);
    this.stations.delete(key);
`,
  ],
];
let text = fs.readFileSync(file, "utf8");
for (const [from, to] of edits) {
  const found = text.split(from).length - 1;
  if (found !== 1) throw new Error(`expected this text once, found it ${found} times: ${from}`);
  text = text.replace(from, () => to);
}
fs.writeFileSync(file, text);
console.log(`patched ${edits.length} places in ${file}`);
