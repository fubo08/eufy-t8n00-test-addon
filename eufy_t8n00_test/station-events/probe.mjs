// My opt-in, read-only T8N00 table qualification. Created with Codex
import fs from 'node:fs';
import {EufyMega, LoginStatus, MemorySessionStore} from '@mega-yfue/eufy-sdk';
import {summarize} from './summary.mjs';
const log = record => process.stdout.write('[station-events] '+JSON.stringify(record)+'\n');
const noop=()=>{};
console.log=console.info=console.warn=console.error=console.debug=noop;
const fail=()=>{log({status:'failed'});process.exit(1)};
process.on('uncaughtException',fail);
process.on('unhandledRejection',fail);
setTimeout(()=>{log({status:'deadline'});process.exit(1)},125000).unref();
const options=JSON.parse(fs.readFileSync('/data/options.json','utf8'));
const focus=String(options.qualify_profile_target??'').split(',').filter(s=>/^\d\d:\d\d$/.test(s));
const sdk=JSON.parse(fs.readFileSync(new URL('./node_modules/@mega-yfue/eufy-sdk/package.json',import.meta.url))).version;
log({sdk,probe:'0.3.88'});
const client=new EufyMega({email:options.email,password:options.password,countryCode:options.country,store:new MemorySessionStore(),
  autoRealtime:false,pollMs:0,storedSnapshotCache:false,logger:{debug:noop,info:noop,warn:noop,error:noop}});
let step='login';
try {
  const login=await client.login();
  if(login.status!==LoginStatus.Ok) throw Error();
  step='inventory';
  const devices=await client.getDevices();
  const hubs=devices.filter(d=>d.model==='T8N00');
  if(hubs.length!==1)throw Error();
  const station=hubs[0].sn;
  const cameras=devices.filter(d=>d.stationSn===station && ['T8P00','T8E00'].includes(d.model)).map(d=>d.sn).sort();
  log({cameras:cameras.length});
  const data={};
  for (const table of ['person_basic_info','history_record_info','record_crop_picture_info']) {
    step=table;
    const start=Date.now();
    try {
      data[table]=await client.readStationTable(station,table,{timeoutMs:20000});
      log({table,rows:data[table].length,ms:Date.now()-start});
    } catch(e) {
      const msg=String(e?.message);
      log({table,ms:Date.now()-start,reason:/timed out|timeout/i.test(msg)?'timeout':/refused/i.test(msg)?'refused':/unreachable/i.test(msg)?'unreachable':'error',
        code:msg.match(/\((-?\d{1,6})\)$/)?.[1]});
    }
  }
  step='summary';
  if (data.history_record_info?.length && !data.record_crop_picture_info?.length) {
    step='page';
    const date=String(data.history_record_info[0]?.start_time??data.history_record_info[0]?.payload?.start_time??'').replace(/-/g,'').slice(0,8);
    if (/^\d{8}$/.test(date)) {
      const {route}=await client.stationReadTarget('stationEvents',station);
      if (!route) throw Error();
      const transaction=String(Date.now()+1);
      const request={cmd:10017,table:'history_record_info',transaction,payload:{
        count:100,start_date:date,end_date:date,start_time:'0',event_type:0,ai_type:0,
        device_info:cameras.map(device_sn=>({device_sn})),storage_cloud:-1,trigger_type:0,detection_type:0,flag:0,res_unzip:1}};
      try {
        const reply=await client.rtc.readJson(route,1306,request,{timeoutMs:20000},body=>
          String(body.transaction)===transaction?body:undefined);
        const groups=Array.isArray(reply.data)?reply.data:[];
        log({page:groups.length,code:Number.isInteger(reply.mIntRet)?reply.mIntRet:null});
        for(const table of ['history_record_info','record_crop_picture_info']){
          const rows=groups.filter(g=>g.table_name===table).flatMap(g=>Array.isArray(g.payload)?g.payload:[]);
          if(rows.length)data[table]=rows;
        }
      } catch { log({page:'failed'}); }
    }
  }
  step='summary';
  const report=summarize(data,cameras,focus);
  for(const [table,stats] of Object.entries(report.stats))log({table,...stats});
  log({...report,stats:undefined,status:'done'});
} catch {log({status:'failed',step})}
finally { await client.disconnect().catch(noop); }
process.exit(0);
