// Send a bounded, quiet synthetic tone over the SDK talkback API.
// Created with Codex.
import {spawnSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {inspectAacFraming} from './rtc-audio-format.mjs';

export async function probeTalkback(camera,safeError){
  if(typeof camera.talkback!=='function')return {status:'not_exposed'};
  const clip=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','sine=frequency=880:sample_rate=16000:duration=0.64','-af','volume=0.12','-ac','1','-c:a','aac','-b:a','20k','-f','adts','pipe:1'],{timeout:5000,maxBuffer:65536});
  if(clip.status!==0||inspectAacFraming([clip.stdout]).adtsPackets!==1)return {status:'fixture_generation_failed'};
  const errors=[];
  let talk,expired=false,openTimer,drainTimer;
  const result={status:'failed',errors};
  try{
    const opening=camera.talkback().then(async handle=>{
      if(expired){await handle.stop();return;}
      return handle;
    });
    talk=await Promise.race([opening,new Promise(resolve=>{openTimer=setTimeout(()=>{expired=true;resolve();},4500);})]);
    if(!talk){result.status='open_timeout';return result;}
    result.codec=talk.codec;
    talk.on('error',error=>errors.push(safeError(error)));
    if(talk.codec!=='aac-lc'){result.status='fixture_codec_mismatch';return result;}
    await delay(10500);
    if(errors.length){result.status='start_error';return result;}
    const done=new Promise(resolve=>{
      talk.on('finished',()=>resolve(true));
      drainTimer=setTimeout(()=>resolve(false),2200);
    });
    talk.write(clip.stdout);
    result.queued=talk.pending;
    talk.end();
    result.drained=await done;
    result.status=result.drained?'queue_drained':'drain_timeout';
  }catch(error){errors.push(safeError(error));}
  finally{
    clearTimeout(openTimer);clearTimeout(drainTimer);
    if(talk)try{await talk.stop();}catch(error){errors.push(safeError(error));}
  }
  return result;
}
