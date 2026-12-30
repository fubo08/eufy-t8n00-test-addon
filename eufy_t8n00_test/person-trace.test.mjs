import { test } from "node:test";
import assert from "node:assert/strict";
import { createPersonTrace } from "./person-trace.mjs";

const DOOR = "T8P00EXAMPLE0001";
const CARPORT = "T8E00EXAMPLE0002";
const NVR = "T8N00EXAMPLE0000";
function setup() {
  const lines = [];
  let t = 1e12;
  const trace = createPersonTrace({ state: { faceNames: new Map([[7, { name: "Alex", familiar: true }]]) } }, {
    cameras: [DOOR, CARPORT], log: (l) => lines.push(l), now: () => t,
  });
  return { trace, lines, tick: (ms) => (t += ms) };
}

test("a push shows every field name and the person, and masks links, tokens, serials and accounts", () => {
  const { trace, lines } = setup();
  const objects = JSON.stringify({ names: ["Alex"], pic_url: "https://x.example/a?sig=1" });
  trace.push({ sent: "1700000000000", payload: { device_sn: DOOR, title: `Door ${DOOR}`, content: "Alex wurde erkannt https://x.example/b", payload: {
    a: 3111, objects, person_id: 7, user_id: "SECRETUSER", push_token: "SECRETTOKEN", pic_url: "https://x.example/SECRETPIC",
    file_path: "/zx/SECRETPATH/1.zxvideo", extra: Buffer.from(JSON.stringify({ familiars: [{ nick_name: "Alex" }] })).toString("base64"), create_time: 1700000000000 } } });
  assert.equal(lines.length, 1);
  const out = JSON.parse(lines[0].replace("[person-trace] push ", ""));
  assert.equal(out.camera, 1);
  assert.deepEqual(out.names, ["Alex"]);
  assert.deepEqual(out.values["payload.person_id"], [7]);
  assert.deepEqual(out.values["payload.objects.names[]"], ["Alex"]);
  assert.deepEqual(out.values["payload.extra.familiars[].nick_name"], ["Alex"]);
  assert.deepEqual(out.values["payload.create_time"], [1700000000000]);
  for (const f of ["payload.push_token", "payload.pic_url", "payload.file_path", "device_sn"]) assert.ok(out.fields.includes(f), f);
  assert.doesNotMatch(lines[0], /SECRET|EXAMPLE0|x\.example/);
});

test("vehicle pushes and other cameras' pushes are left out, one naming only the NVR is kept", () => {
  const { trace, lines } = setup();
  trace.push({ payload: { device_sn: DOOR, payload: { event_type: 3107 } } });
  trace.push({ payload: { device_sn: "T8P00EXAMPLE0009", payload: { event_type: 3102 } } });
  assert.equal(lines.length, 0);
  trace.push({ payload: { station_sn: NVR, payload: { event_type: 3111 } } });
  assert.equal(lines.length, 1);
});

test("a station frame is logged once per kind, again when it names someone, and never a table answer", () => {
  const { trace, lines, tick } = setup();
  const frame = (json, commandId = 1351) => ({ stationSn: NVR, commandId, channel: 0, json });
  trace.station(frame({ cmd: 1306, data: [{ person_name: "Alex" }] }, 1306));
  trace.station(frame({ cmd: 1306, payload: { name: "Alex" } }));
  assert.equal(lines.length, 0);
  trace.station(frame({ cmd: 9, payload: { state: 1 } }));
  trace.station(frame({ cmd: 9, payload: { state: 2 } }));
  assert.equal(lines.length, 1);
  trace.station(frame({ cmd: 10, payload: { person_id: 7 } }));
  trace.station(frame({ cmd: 10, payload: { person_id: 7 } }));
  assert.equal(lines.length, 2);
  tick(11_000);
  trace.station(frame({ cmd: 10, payload: { person_id: 7 } }));
  assert.equal(lines.length, 3);
  trace.station({ stationSn: NVR, commandId: 5, channel: 0, data: Buffer.from("x Alex\0") });
  trace.station({ stationSn: NVR, commandId: 5, channel: 0, data: Buffer.from("x Alex\0") });
  assert.equal(lines.length, 5);
  trace.station({ stationSn: "T8030EXAMPLE0000", commandId: 6, json: { person_id: 7 } });
  assert.equal(lines.length, 5);
});

test("a recording is logged when it first shows and when it first has a name, not the ones from before", () => {
  const { trace, lines } = setup();
  const r = (recordId, personName) => ({ recordId, startTime: "2026-01-03 10:11:12", timeZone: "+0100", ...(personName && { personName }) });
  trace.read(new Map());
  trace.read(new Map([[DOOR, [r("1")]]]));
  trace.read(new Map([[DOOR, [r("1")]]]));
  trace.read(new Map([[DOOR, [r("1", "Alex")]]]));
  trace.read(new Map([[DOOR, [r("1", "Alex")]]]));
  assert.deepEqual(lines.map((l) => JSON.parse(l.slice(l.indexOf("{"))).name), [null, "Alex"]);
  const later = setup();
  later.trace.read(new Map([[DOOR, [r("1", "Alex")]]]));
  assert.equal(later.lines.length, 0);
});

test("a fault stays inside the trace", () => {
  const { trace, lines } = setup();
  const loop = {};
  loop.self = loop;
  trace.push(loop);
  assert.match(lines[0], /failed/);
});
