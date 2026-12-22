// I report schema and counts only. No raw records, face IDs or URLs leave memory.
// Created with Codex
export function unwrap(row) {
  return row?.payload && typeof row.payload === 'object' ? row.payload : row ?? {};
}
const schema = rows => [...new Set(rows.flatMap(r => Object.keys(r)))].filter(k => /^[a-z][a-z_]{0,40}$/.test(k)).sort().slice(0,100);
const key = v => typeof v === 'string' || Number.isSafeInteger(v) ? String(v).trim() : '';
const valid = v => /^[1-9]\d*$/.test(key(v));
function minute(v) {
  const s = key(v);
  if (/^\d{10}(?:\d{3})?$/.test(s)) return new Date(Number(s)*(s.length===10?1000:1)).toISOString().slice(11,16);
  const m = s.match(/^\d{4}-?\d\d-?\d\d[ T]?([01]\d|2[0-3]):?([0-5]\d)/);
  return m ? m[1]+':'+m[2] : null;
}
export function summarize(data, cameras, focus) {
  const history = (data.history_record_info ?? []).map(unwrap);
  const people = (data.person_basic_info ?? []).map(unwrap);
  const links = (data.record_crop_picture_info ?? data.event_person_list ?? []).map(unwrap);
  const named = new Set(people.filter(p=>valid(p.person_id) && typeof p.name==='string' && p.name.trim() && !/^stranger\d*$/i.test(p.name)).map(p=>key(p.person_id)));
  const cam = r => cameras.indexOf(r.device_sn);
  const when = r => minute(r.trigger_time) ?? minute(r.start_time) ?? minute(r.create_time);
  const selected = history.filter(r=>when(r) && focus.includes(when(r)));
  const stats = {};
  for (const [table,raw] of Object.entries(data)) {
    const rows = raw.map(unwrap);
    stats[table] = {rows:raw.length,fields:schema(rows),withPerson:rows.filter(r=>valid(r.person_id)).length,
      namedIdMatches:rows.filter(r=>named.has(key(r.person_id))).length};
  }
  const joins=[];
  for(const a of ['record_id','id','event_id','unique_id','alarm_id']) {
    const counts=new Map();
    for(const row of history) if(key(row[a]) && key(row[a])!=='0') counts.set(key(row[a]),(counts.get(key(row[a]))??0)+1);
    for(const b of ['record_id','event_id','unique_id','alarm_id','history_id']) {
      const match=links.filter(row=>counts.get(key(row[b]))===1);
      if(match.length) joins.push({a,b,count:match.length,named:match.filter(r=>named.has(key(r.person_id))).length,
        focus: selected.filter(r=>match.some(l=>key(l[b])===key(r[a]) && named.has(key(l.person_id)))).map(cam).slice(0,20)});
    }
  }
  const seen=new Map();
  const evidence=selected.map(r=>{
    const same=links.filter(l=>valid(r.record_id)&&key(l.record_id)===key(r.record_id));
    const exact=same.filter(l=>!l.device_sn||l.device_sn===r.device_sn);
    const labels=exact.filter(l=>named.has(key(l.person_id))).map(l=>{
      if(!seen.has(key(l.person_id)))seen.set(key(l.person_id),seen.size+1);
      return seen.get(key(l.person_id));
    });
    return {camera:cam(r),minute:when(r),links:same.length,conflicts:same.length-exact.length,
      duplicate:history.filter(h=>key(h.record_id)===key(r.record_id)).length!==1,
      types:[...new Set(exact.map(l=>l.detection_type).filter(n=>Number.isInteger(n)&&Math.abs(n)<1000))],
      groups:[...new Set(labels)]};
  });
  return {stats,joins,evidence:evidence.slice(0,15),perCamera:cameras.map((_,i)=>history.filter(r=>cam(r)===i).length),
    timed:history.filter(when).length,focus:selected.slice(0,24).map(r=>({camera:cam(r),minute:when(r),
      trigger:Number.isInteger(r.trigger_type)&&Math.abs(r.trigger_type)<10000?r.trigger_type:null,named:named.has(key(r.person_id))}))};
}
