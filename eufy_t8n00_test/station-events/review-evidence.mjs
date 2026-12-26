// Observe the production table reader. Only schema flags and read counts are logged.
import { EufyMega } from "@mega-yfue/eufy-sdk";

const tables = new Map([
  ["history_record_info", row => row.trigger_type === 4 && /^[+-]\d{4}$/.test(row.time_zone)],
  ["record_crop_picture_info", row => row.detection_type === 2 && Number(row.person_id) > 0],
  ["person_basic_info", row => Number(row.person_id) > 0 && typeof row.name === "string" && row.name.trim().length > 0],
]);
const read = EufyMega.prototype.readStationTable;
const counts = new Map();
EufyMega.prototype.readStationTable = async function (station, table, ...args) {
  const rows = await read.call(this, station, table, ...args);
  const matches = tables.get(table);
  if (matches) {
    counts.set(table, (counts.get(table) ?? 0) + 1);
    console.info("[person-history-review]", JSON.stringify({
      table, reads: counts.get(table), matchingRowPresent: rows.some(row => matches({ ...row, ...row?.payload })),
    }));
  }
  return rows;
};
