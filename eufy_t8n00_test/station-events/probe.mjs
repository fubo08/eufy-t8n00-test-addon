// My opt-in, read-only T8N00 table qualification. Created with Codex
import fs from 'node:fs';
import {EufyMega, LoginStatus, MemorySessionStore} from '@mega-yfue/eufy-sdk';
import {personHistory} from './nvr-person-history.mjs';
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
log({sdk,probe:'0.3.89'});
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
  const groups=new Map();
  const ctx={eufy:client,cfg:{nvrPersonHistory:true},withDbLock:fn=>fn()};
  for (const [index,sn] of cameras.entries()){
    step='read';
    try{
      const start=Date.now();
      const records=await personHistory(ctx,sn);
      const selected=records.filter(r=>focus.some(m=>String(r.startTime).includes(m)));
      log({index,count:records.length,named:records.filter(r=>r.personName).length,ms:Date.now()-start,
        focus:selected.map(r=>{
          if(!r.personName)return 0;
          if(!groups.has(r.personName))groups.set(r.personName,groups.size+1);
          return groups.get(r.personName);
        }).slice(0,20)});
    }catch{log({index,status:'read-failed'});}
  }
  log({status:'done'});
} catch {log({status:'failed',step})}
finally { await client.disconnect().catch(noop); }
process.exit(0);
