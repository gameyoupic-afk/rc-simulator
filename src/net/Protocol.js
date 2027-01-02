// What travels between pilots: JSON for who is here, 52 bytes for one pose.
// Only ever append, or raise PROTOCOL. Pilots with different numbers are put on
// different fields, so nobody has to understand an older or newer page.
export const PROTOCOL=1,SEATS=6,STATE_BYTES=52;
// One colour per seat, the same on every screen. Chosen to stay apart from each
// other, also for red-green colour blindness, and from sky, woods and night.
export const COLORS=['#FFD21F','#FF86C8','#FFFFFF','#FF7A2E','#7CF0A6','#B07CFF'];
export const ON_GROUND=1,WRECKED=2,FROZEN=4,FLAT_BATTERY=8;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),int=(v,scale,max)=>clamp(Math.round((v||0)*scale),-max,max);

export function packState(f,time,frozen=false){
  const d=new DataView(new ArrayBuffer(STATE_BYTES)),{position:p,quaternion:q,velocity:v,angularVelocity:w,servos:s}=f;
  d.setUint8(0,1);d.setUint16(2,f.damage?.mask??0,true);d.setUint32(4,Math.max(0,time)>>>0,true);
  [p.x,p.y,p.z].forEach((x,i)=>d.setFloat32(8+4*i,x,true));
  [q.x,q.y,q.z,q.w].forEach((x,i)=>d.setInt16(20+2*i,int(x,32767,32767),true));
  [v.x,v.y,v.z].forEach((x,i)=>d.setInt16(28+2*i,int(x,100,32767),true));
  [w.x,w.y,w.z].forEach((x,i)=>d.setInt16(34+2*i,int(x,1000,32767),true));
  [s.roll,s.pitch,s.yaw,s.flap].forEach((x,i)=>d.setInt8(40+i,int(x,127,127)));
  d.setUint8(44,int(Math.max(0,s.throttle||0),255,255));d.setUint8(45,int(Math.max(0,f.gearExtension??1),255,255));
  d.setUint16(46,clamp(Math.round(f.rpm||0),0,65535),true);
  d.setUint8(48,(f.grounded?ON_GROUND:0)|(f.crashed?WRECKED:0)|(frozen?FROZEN:0)|((f.battery??1)>0?0:FLAT_BATTERY));
  return d.buffer;
}
// Returns null for anything that is not a usable pose. It comes from a stranger.
export function readState(buffer){
  if(!(buffer instanceof ArrayBuffer)||buffer.byteLength!==STATE_BYTES)return null;
  const d=new DataView(buffer);
  if(d.getUint8(0)!==1||d.getUint8(1)>=SEATS)return null;
  const three=(at,scale)=>[0,2,4].map(i=>d.getInt16(at+i,true)/scale),p=[8,12,16].map(i=>d.getFloat32(i,true));
  const q=[20,22,24,26].map(i=>d.getInt16(i,true)/32767),n=Math.hypot(...q);
  if(!p.every(x=>Math.abs(x)<2000)||n<.5)return null;
  const [roll,pitch,yaw,flap]=[40,41,42,43].map(i=>d.getInt8(i)/127);
  return {slot:d.getUint8(1),damage:d.getUint16(2,true),time:d.getUint32(4,true),p,q:q.map(x=>x/n),v:three(28,100),w:three(34,1000),
    servos:{roll,pitch,yaw,flap,throttle:d.getUint8(44)/255},gear:d.getUint8(45)/255,rpm:d.getUint16(46,true),flags:d.getUint8(48)};
}
