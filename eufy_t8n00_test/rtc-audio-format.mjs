// Inspect complete AAC packet framing without storing or logging audio bytes.
// Created with Codex.
const ADTS_RATES=[96000,88200,64000,48000,44100,32000,24000,22050,16000,12000,11025,8000,7350];

function adtsHeader(packet,offset){
  if(packet.length-offset<7||packet[offset]!==0xff||(packet[offset+1]&0xf6)!==0xf0)return;
  const rate=ADTS_RATES[(packet[offset+2]>>2)&15];
  const profile=(packet[offset+2]>>6)+1;
  const channels=((packet[offset+2]&1)<<2)|(packet[offset+3]>>6);
  const size=((packet[offset+3]&3)<<11)|(packet[offset+4]<<3)|(packet[offset+5]>>5);
  const headerSize=(packet[offset+1]&1)?7:9;
  if(!rate||size<=headerSize)return;
  return {size,rate,profile,channels};
}

function loasHeader(packet,offset){
  if(packet.length-offset<3||packet[offset]!==0x56||(packet[offset+1]&0xe0)!==0xe0)return;
  const size=(((packet[offset+1]&31)<<8)|packet[offset+2])+3;
  if(size>3)return {size};
}

function parsePacket(packet,readHeader){
  const frames=[];
  let offset=0;
  while(offset<packet.length){
    const header=readHeader(packet,offset);
    if(!header||offset+header.size>packet.length)return [];
    frames.push(header);
    offset+=header.size;
  }
  return frames;
}

export function inspectAacFraming(packets){
  const adts=packets.map(p=>parsePacket(p,adtsHeader)).filter(f=>f.length);
  const loas=packets.map(p=>parsePacket(p,loasHeader)).filter(f=>f.length);
  const adtsFormats=new Map();
  for(const {rate,profile,channels} of adts.flat()){
    adtsFormats.set(`${rate}/${profile}/${channels}`,{rate,profile,channels});
  }
  return {packets:packets.length,adtsPackets:adts.length,loasPackets:loas.length,adtsFormats:[...adtsFormats.values()]};
}
