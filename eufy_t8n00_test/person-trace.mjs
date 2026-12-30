// Measuring aid, off unless EUFY_PERSON_TRACE names cameras (serials, comma separated): does the NVR tell who was
// recognised before its recording tables do? One `[person-trace]` line in the add-on's own log per
//   push    a push for one of these cameras, or for none that is named: every field name, and the values that point to
//           a person or a time,
//   station a frame the NVR sent that is no table answer: once per kind, and always when it points to a person,
//   record  a recording of these cameras, when the normal 30 s read first shows it and when it first has a name.
// Links, tokens, serials and account ids are masked. Lines can hold names, so they must not leave the add-on's log.

const PERSON = /person|face|familiar|stranger|people|profile|identity|relation|nick|name|object|title|content|detect|ai_/i;
const TIME = /time$|^sent$/i;
const KIND = /^(a|cmd|type|event_type|msg_type|alarm_type|trigger_type|notification_style|record_id|channel)$/i;
const SECRET = /token|key|url|path|(^|_)sn$|session|account|email|cipher|user_?id|sender|phone|address|(^|_)ip$/i;
const NO_PERSON = new Set([3106, 3107]); // pet, vehicle
const TABLE_ANSWERS = new Set([1306, 1308]);
const DEPTH = 7;

/** A text with links, serials, mail addresses and long opaque runs masked, cut to 200 characters. */
export function scrub(text) {
  return String(text)
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, "<link>")
    .replace(/\S+@\S+\.\S+/g, "<mail>")
    .replace(/\S*\/\S*\/\S*/g, "<path>")
    .replace(/\bT[0-9A-Z]{4}[0-9A-Z]{8,}\b/gi, "<sn>")
    .replace(/[A-Za-z0-9+/=_-]{24,}/g, (s) => `<${s.length} chars>`)
    .slice(0, 200);
}

/** A value, or the object a string holds as JSON, plain or base64. */
function open(value) {
  if (typeof value !== "string") return value;
  for (const text of [value, /^[A-Za-z0-9+/=\s]{8,}$/.test(value) ? Buffer.from(value, "base64").toString() : ""]) {
    const t = text.replace(/\0+$/, "").trim();
    if (!/^[[{]/.test(t)) continue;
    try {
      return JSON.parse(t);
    } catch {
      /* not JSON */
    }
  }
  return value;
}

/** Every field path of a value (`fields`), and the values worth showing (`values`), masked. */
export function describe(value) {
  const fields = new Set();
  const values = {};
  const walk = (raw, path, inPerson, depth, secret) => {
    const v = open(raw);
    if (depth > DEPTH) return;
    if (Array.isArray(v)) return v.slice(0, 20).forEach((x) => walk(x, `${path}[]`, inPerson, depth + 1, secret));
    if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        const name = k.replace(/\bT[0-9A-Z]{4}[0-9A-Z]{8,}\b/gi, "<sn>").slice(0, 60);
        const p = path ? `${path}.${name}` : name;
        fields.add(p);
        walk(x, p, inPerson || PERSON.test(k), depth + 1, secret || SECRET.test(k));
      }
      return;
    }
    const key = path.split(".").at(-1).replaceAll("[]", "");
    if (secret) return;
    if (inPerson || TIME.test(key) || KIND.test(key)) (values[path] ??= []).push(typeof v === "string" ? scrub(v) : v);
  };
  walk(value, "", false, 0, false);
  return { fields: [...fields].sort().slice(0, 150), values: Object.fromEntries(Object.entries(values).slice(0, 60)) };
}

/** Whether any person field holds something other than a blank, a zero or -1. */
const pointsToPerson = (values) =>
  Object.entries(values).some(
    ([path, list]) =>
      /person|face|familiar|stranger|people|profile|nick/i.test(path) &&
      list.some((v) => v !== null && !["", "0", "-1", "false"].includes(String(v))),
  );

export function createPersonTrace(ctx, { cameras, log = console.log, now = Date.now }) {
  const names = new Set();
  const seenKinds = new Set();
  const lastOf = new Map(); // station frame kind -> time of its last line
  let started = false; // the recordings of the first read are old
  const records = new Map(); // record id -> whether its name was logged
  const cameraOf = (text) => cameras.findIndex((sn) => text.includes(sn));
  const line = (kind, data) => log(`[person-trace] ${kind} ${JSON.stringify({ at: new Date(now()).toISOString(), ...data })}`);
  const known = () => [...names, ...[...(ctx.state?.faceNames?.values() ?? [])].filter((p) => p.familiar).map((p) => p.name)];
  /** The known names a value's text holds, also inside JSON or base64 values. */
  const named = (value, values) => {
    const text = `${typeof value === "string" ? value : JSON.stringify(value)} ${JSON.stringify(values)}`.toLowerCase();
    return known().filter((n) => n && text.includes(n.toLowerCase()));
  };

  function push(raw) {
    const text = JSON.stringify(raw ?? {});
    const camera = cameraOf(text);
    const other = (text.match(/\bT[0-9A-Z]{4}[0-9A-Z]{8,}\b/g) ?? []).some((sn) => !sn.startsWith("T8N00"));
    if (camera < 0 && other) return;
    const { fields, values } = describe(raw?.payload);
    const kinds = Object.entries(values).filter(([p]) => /(^|\.)(event_type|a)$/.test(p)).flatMap(([, v]) => v);
    if (kinds.some((k) => NO_PERSON.has(Number(k)))) return;
    line("push", { camera: camera + 1 || null, sent: raw?.sent, names: named(raw?.payload, values), values, fields });
  }

  function station(frame) {
    if (!String(frame?.stationSn ?? "").startsWith("T8N00")) return;
    const body = frame.json ?? (Buffer.isBuffer(frame.data) ? frame.data.toString("utf8").replace(/\0.*$/s, "") : undefined);
    const value = open(body);
    const cmd = frame.commandId;
    if (TABLE_ANSWERS.has(cmd) || TABLE_ANSWERS.has(Number(value?.cmd))) return;
    const { fields, values } = describe(value);
    const who = named(value ?? "", values);
    const person = who.length > 0 || pointsToPerson(values);
    const kind = `${cmd}/${value?.cmd ?? ""}/${fields.join()}`;
    const first = !seenKinds.has(kind) && seenKinds.size < 200;
    if (!first && (!person || (!who.length && now() - (lastOf.get(kind) ?? 0) < 10_000))) return;
    seenKinds.add(kind);
    lastOf.set(kind, now());
    line("station", { cmd, inner: value?.cmd, channel: frame.channel, first, names: who, values, fields });
  }

  /** The station's records, by camera, as the normal read just answered them. */
  function read(byCamera) {
    cameras.forEach((sn, i) => {
      for (const r of byCamera.get(sn) ?? []) {
        if (r.personName) names.add(r.personName);
        if (records.has(r.recordId) && (records.get(r.recordId) || !r.personName)) continue;
        records.set(r.recordId, Boolean(r.personName));
        if (started) line("record", { camera: i + 1, record: r.recordId, start: r.startTime, zone: r.timeZone, name: r.personName ?? null });
      }
    });
    started = true;
  }

  // A fault here must never reach the push socket or the station channel.
  const safe = (fn) => (arg) => {
    try {
      fn(arg);
    } catch (e) {
      log(`[person-trace] failed: ${scrub(e?.message ?? e)}`);
    }
  };
  return { push: safe(push), station: safe(station), read: safe(read) };
}

/** Start the trace when EUFY_PERSON_TRACE names cameras. */
export function startPersonTrace(ctx, env = process.env) {
  const cameras = (env.EUFY_PERSON_TRACE ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!cameras.length) return;
  const trace = createPersonTrace(ctx, { cameras });
  ctx.eufy.on("pushRaw", trace.push);
  ctx.eufy.on("p2p", trace.station);
  ctx.personTrace = trace;
  console.log(`[person-trace] on for ${cameras.length} camera(s)`);
}
