// Bounded public SDK migration comparison; no device identifiers or encoded media are retained.
// Created with Codex.
import fs from 'node:fs';
import {spawn, spawnSync} from 'node:child_process';
import {opusOgg} from './opus-ogg.mjs';
import {inspectAacFraming} from './rtc-audio-format.mjs';
import {probeTalkback} from './rtc-talkback-probe.mjs';
const mode=process.argv[2];
const phase=process.argv[3]??'previous';
if(!['baseline','candidate'].includes(mode))throw Error('explicit qualification mode required');
const revisions={baseline:'91be47bc68fbf424121629172676a2662a339f0d',candidate:'326ec9507d8e92638ffa3f528e65843206dc1152'};
const pairDelayMs={persistPair:0,pairE40First:2000,pairS4First:2000};
const paired=Object.hasOwn(pairDelayMs,phase);
const persistedModels={persistCold:['T8P00'],persistRestored:['T8P00'],persistPair:['T8P00','T8E00'],persistS4:['T8E00'],pairE40First:['T8P00','T8E00'],pairS4First:['T8E00','T8P00']};
const persisted=Object.hasOwn(persistedModels,phase);
const fresh=mode==='candidate'&&(!persisted||phase==='persistCold');
const sessionDirectory='/data/rtc-326ec950';
const sessionFile=`${sessionDirectory}/session.json`;
const signals=[];
const report={phase,fresh,persisted,signals,audioDiagnostics:[],videoDiagnostics:[],mode,source:revisions[mode],started:new Date().toISOString(),runs:[],scope:'Default camera.live(), decoded audio and video, and SDK talkback queue; no audible playback, per-optic selection or sync verification'};
const output=`/data/native-rtc-${mode}-${phase}-diagnostic.json`;
let client;const held=new Set(),children=new Set();
const safeError=e=>String(e?.message??e).replace(/https?:\/\/\S+/g,'[endpoint]').replace(/\bT[A-Z0-9]{12,}\b/g,'[device]').replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g,'[address]').slice(0,350);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function save(){fs.writeFileSync(output,JSON.stringify(report,null,2),{mode:0o600});}
function decodeAudio(format,input){
  return spawnSync('ffmpeg',['-hide_banner','-nostdin','-loglevel','error','-f',format,'-i','pipe:0','-ac','1','-ar','48000','-f','s16le','pipe:1'],{input,timeout:10000,maxBuffer:24*1024*1024});
}
const decodeOpus=packets=>decodeAudio('ogg',opusOgg(packets));
const deadline=setTimeout(()=>{report.status='deadline';save();console.log('[native-rtc-qualification] '+JSON.stringify(report));for(const h of held)h.stop();for(const p of children)p.kill('SIGKILL');process.exit(1);},160000);
try{
  const sdk=await import(`/sdks/${mode}/dist/index.js`);
  const checkTalkback=mode==='candidate'&&['persistPair','persistRestored','persistS4','soloTalkback'].includes(phase);
  let talkbackChain=Promise.resolve();
  if(mode==='baseline'){
    const {createRequire}=await import('node:module');
    const require=createRequire('/sdks/baseline/package.json');
    try{require('node-datachannel');report.nativeDependencyLoaded=true;}catch(error){report.nativeDependencyLoaded=false;report.nativeDependencyError=safeError(error);}
  }
  const saved=fresh?null:JSON.parse(fs.readFileSync(persisted?sessionFile:'/data/.eufy-session.json','utf8'));
  report.cachedSessionAccepted=saved!==null&&sdk.isSessionValid(saved);
  report.cachedAccountIdPresent=typeof saved?.accountUserId==='string'&&saved.accountUserId.length>0;
  if(persisted)report.cachedRtcTokenCount=Object.keys(saved?.rtc??{}).length;
  if(!fresh&&!report.cachedSessionAccepted){report.status='fresh_login_required';save();}
  else{
    const options=JSON.parse(fs.readFileSync('/data/options.json','utf8'));
    if(phase==='persistCold')fs.mkdirSync(sessionDirectory,{mode:0o700});
    const store=persisted?new sdk.FileSessionStore(sessionFile):new sdk.MemorySessionStore();
    if(!fresh&&!persisted)store.save(structuredClone(saved));
    let signalChars=0;
    const logger={
      debug(message){
        if(mode!=='candidate'||typeof message!=='string')return;
        if(message.startsWith('[rtc-signal] ')&&signalChars<4200){
          const line=safeError(message);
          signalChars+=line.length;
          signals.push(line);
        }
        if(message.startsWith('[rtc-pm] video:')&&report.videoDiagnostics.length<12)report.videoDiagnostics.push(safeError(message));
        if(message.startsWith('[rtc-pm] audio ')&&report.audioDiagnostics.length<30){
          report.audioDiagnostics.push(message.replace(/\bhead=\S+/,'head=[omitted]').slice(0,200));
        }
      },info(){},warn(){},error(){},
    };
    client=new sdk.EufyMega({email:options.email,...(fresh?{password:options.password}:{}),countryCode:options.country,store,autoRealtime:false,...(paired||phase==='persistS4'?{sessionPerCamera:true}:{}),pollMs:0,storedSnapshotCache:false,logger});
    client.on('error',()=>{});
    const login=await client.login();
    report.loginStatus=login.status;
    report.loginRestored=login.session?.raw?.restored===true;
    if(login.status!==sdk.LoginStatus.Ok||report.loginRestored===fresh)throw Error(fresh?'fresh_login_failed':'cached_session_not_restored');
    const inventory=await client.getDevices();
    const hubs=inventory.filter(d=>d.model==='T8N00');
    if(hubs.length!==1)throw Error('expected_one_nvr');
    const attached=inventory.filter(d=>d.stationSn===hubs[0].sn).sort((a,b)=>a.sn.localeCompare(b.sn));
    const models=persistedModels[phase]??(
      phase==='warm'?['T8P00','T8P00']:
      ['cold','hostCold','audioFormat'].includes(phase)?['T8P00']:
      phase==='soloTalkback'?['T8P00','T8E00']:['T8E00','T8P00']
    );
    const targets=models.map(model=>attached.find(d=>d.model===model));
    if(targets.some(d=>!d))throw Error('camera_missing');
    const pairStart=performance.now();
    const measure=async target=>{
      const camera=(await client.getDevice(target.sn)).camera();
      const run={attempt:report.runs.length+1,signalIndex:signals.length,model:target.model,viewsMethod:typeof camera?.views==='function',outputResolutionsMethod:typeof camera?.outputResolutions==='function',views:camera?.views?.(),outputs:camera?.outputResolutions?.(),videoPackets:0,audioPackets:0,audioCodecs:[],decodedVideoFrames:0,decodedGeometry:[],firstVideoMs:null,firstAudioMs:null};
      report.runs.push(run);save();
      run.started=new Date().toISOString();
      const start=performance.now();let decoder,log='',finished=false,lastAudio,lastVideo;
      if(paired)run.pairStartOffsetMs=Math.round(start-pairStart);
      run.maxVideoArrivalGapMs=0;
      const gaps=[], opus=[], aac=[];let resolveReady;
      const ready=new Promise(r=>{resolveReady=r;});
      let h;
      try{h=await camera.live();}catch(error){
        run.openError=safeError(error);run.completed=new Date().toISOString();save();
        if(phase==='warm'&&run.attempt===1){
          const limit=Date.now()+35000;
          while(!signals.some(line=>line.includes('heard REG 200'))&&Date.now()<limit)await pause(500);
        }
        if(phase==='persistCold'){
          // Preserve the caller's observed timeout but give background registration
          // a chance to persist the RTC token before the restored-process trial.
          const limit=Date.now()+55000;
          while(!signals.some(line=>line.includes('heard REG 200'))&&Date.now()<limit)await pause(500);
        }
        return;
      }
      held.add(h);
      const onError=error=>{run.streamError=true;run.streamErrorMessage=safeError(error);resolveReady(false);};h.on('error',onError);
      h.on('video',frame=>{
        const now=performance.now();
        run.videoPackets++;run.firstVideoMs??=Math.round(now-start);run.lastVideoMs=Math.round(now-start);resolveReady(true);
        if(lastVideo!==undefined)run.maxVideoArrivalGapMs=Math.max(run.maxVideoArrivalGapMs,Math.round(now-lastVideo));
        lastVideo=now;
        if(!decoder&&['h264','h265'].includes(frame.codec)){
          decoder=spawn('ffmpeg',['-hide_banner','-nostdin','-f',frame.codec==='h265'?'hevc':'h264','-i','pipe:0','-vf','showinfo','-f','null','-'],{stdio:['pipe','ignore','pipe']});
          children.add(decoder);decoder.stdin.on('error',()=>{});
          decoder.stderr.on('data',data=>{log+=data;});
          decoder.on('error',()=>{run.decoderStartFailed=true;});
        }
        if(decoder?.stdin.writable&&!finished)decoder.stdin.write(frame.data);
      });
      h.on('audio',frame=>{
        const now=performance.now();run.audioPackets++;run.firstAudioMs??=Math.round(now-start);
        if(!run.audioCodecs.includes(frame.codec))run.audioCodecs.push(frame.codec);
        if((frame.codec==='opus'||phase==='audioFormat')&&frame.data.length>0&&frame.data.length<8192&&opus.length<3000)opus.push(Buffer.from(frame.data));
        if(frame.codec==='aac-lc'&&frame.data.length>0&&frame.data.length<8192&&aac.length<3000)aac.push(Buffer.from(frame.data));
        if(lastAudio!==undefined)gaps.push(now-lastAudio);lastAudio=now;
      });
      const first=setTimeout(()=>resolveReady(false),30000);
      try{
        const arrived=await ready;
        clearTimeout(first);
        if(arrived){
          const observation=pause(phase==='audioFormat'?4500:15000);
          if(checkTalkback){
            talkbackChain=talkbackChain.then(async()=>{
              run.talkback=await probeTalkback(camera,safeError);
            });
            await Promise.all([observation,talkbackChain]);
          }else await observation;
        }else run.firstVideoTimeout=true;
      }
      finally{
        clearTimeout(first);finished=true;
        run.observedMs=Math.round(performance.now()-start);
        h.stop();held.delete(h);
        if(decoder){
          const closed=new Promise(r=>decoder.once('close',code=>{run.videoDecoderExit=code;r();}));
          decoder.stdin.end();await Promise.race([closed,pause(5000)]);if(decoder.exitCode===null){decoder.kill('SIGKILL');await closed;}children.delete(decoder);
          const frames=[...log.matchAll(/Parsed_showinfo[^\n]*\bn:\s*\d+[^\n]*\bs:(\d+x\d+)/g)];
          run.decodedVideoFrames=frames.length;run.decodedGeometry=[...new Set(frames.map(m=>m[1]))];
        }
        if(aac.length){
          run.aacFraming=inspectAacFraming(aac);
          const pcm=decodeAudio('aac',Buffer.concat(aac));
          run.aacDecode={exit:pcm.status,samples:(pcm.stdout?.length??0)/2,errors:Boolean(pcm.stderr?.length||pcm.error)};
        }
        if(opus.length){
          if(phase==='audioFormat'){
            run.aacFraming=inspectAacFraming(opus);
            const input=Buffer.concat(opus);
            run.aacDecoderChecks=['aac','loas'].map(format=>{
              const pcm=decodeAudio(format,input);
              return {format,exit:pcm.status,samples:(pcm.stdout?.length??0)/2,errors:Boolean(pcm.stderr?.length||pcm.error)};
            });
          }
          const pcm=decodeOpus(opus);
          run.audioDecoderExit=pcm.status;
          run.decodedAudioSamples=(pcm.stdout?.length??0)/2;
          run.audioDecoderReportedErrors=Boolean(pcm.stderr?.length||pcm.error);
          if(run.audioDecoderReportedErrors){
            const log=pcm.stderr?.toString()??'';
            run.opusDecoderErrors=log.split('\n').filter(line=>/invalid|error|failed/i.test(line)).length;
            run.opusDecoderInvalidPacket=/invalid.*(?:packet|frame)|(?:packet|frame).*invalid|error decoding/i.test(log);
            const silence=Buffer.from([0xf8,0xff,0xfe]);
            const control=decodeOpus([silence,silence,silence]);
            run.audioDecoderControlSamples=(control.stdout?.length??0)/2;
            run.audioDecoderControlExit=control.status;
          }
        }
        run.maxAudioArrivalGapMs=Math.round(Math.max(0,...gaps));run.completed=new Date().toISOString();save();
      }
    };
    if(paired)await Promise.all(targets.map(async (target,index)=>{
      if(index&&pairDelayMs[phase])await pause(pairDelayMs[phase]);
      await measure(target);
    }));
    else for(const [index,target] of targets.entries()){if(index)await pause(10000);await measure(target);}
    report.status=report.runs.every(r=>r.decodedVideoFrames>0)?'video_observed':'media_failed';
  }
}catch(error){
  report.status='failed';
  report.errorType=error?.constructor?.name??'Error';
  report.errorMessage=safeError(error);
  const safe=['cached_session_not_restored','expected_one_nvr','expected_s4_and_e40'];
  if(safe.includes(error.message))report.reason=error.message;
}finally{
  clearTimeout(deadline);for(const h of held)h.stop();for(const p of children)p.kill('SIGKILL');
  if(client)await client.disconnect().catch(()=>{});
  report.sessionFileExists=persisted&&fs.existsSync(sessionFile);
  if(report.sessionFileExists){
    try{report.savedRtcTokenCount=Object.keys(JSON.parse(fs.readFileSync(sessionFile,'utf8')).rtc??{}).length;}catch{}
  }
  report.finished=new Date().toISOString();save();console.log('[native-rtc-qualification] '+JSON.stringify(report));
}
process.exit(0);
