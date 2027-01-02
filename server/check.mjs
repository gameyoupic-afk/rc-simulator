// Exercises a running server: node check.mjs [ws://localhost:8788/] (npm run dev first).
import assert from 'node:assert/strict';
import {packState,readState} from '../src/net/Protocol.js';
// Against the public server, name the page it accepts: ORIGIN=https://... node check.mjs wss://.../
const options=process.env.ORIGIN?{headers:{Origin:process.env.ORIGIN}}:undefined;
const url=process.argv[2]??'ws://localhost:8788/',wait=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(f,what)=>{for(let i=0;i<100;i++){if(f())return;await wait(50);}throw Error('Timed out: '+what);};
// A protocol number of its own keeps the check away from real pilots.
const V=900+Math.floor(Math.random()*99);
function join(extra={},query=''){
  const ws=new WebSocket(url+'join?v='+V+'&map=survey'+query,options),me={ws,got:[],states:[],closed:0};
  ws.binaryType='arraybuffer';
  ws.onopen=()=>ws.send(JSON.stringify({t:'hello',key:crypto.randomUUID(),craft:'angel-f3a',status:'ready',...extra}));
  ws.onmessage=({data})=>typeof data==='string'?me.got.push(data==='q'?{t:'q'}:JSON.parse(data)):me.states.push(readState(data));
  ws.onclose=e=>{me.closed=e.code||1;};
  me.find=t=>me.got.find(m=>m.t===t);me.say=m=>ws.send(JSON.stringify(m));
  return me;
}
const V3=(x,y,z)=>({x,y,z}),pose=(x,time)=>packState({position:V3(x,20,-5),quaternion:{x:0,y:0,z:0,w:1},velocity:V3(20,0,0),angularVelocity:V3(0,0,1),servos:{roll:.5,pitch:0,yaw:0,flap:0,throttle:.6},rpm:8000,gearExtension:0,grounded:false},time);
const all=[];
for(let i=0;i<7;i++){const p=join({status:i<3?'flying':'ready'});all.push(p);await until(()=>p.find('welcome'),'welcome '+i);}
const w=all.map(p=>p.find('welcome'));
assert.deepEqual(w.map(x=>x.slot),[0,1,2,3,4,5,0]);assert.deepEqual(w.map(x=>x.field),[1,1,1,1,1,1,2]);
assert.equal(w[5].roster.length,6);assert.equal(new Set(w[5].roster.map(p=>p.name)).size,6);assert.match(w[0].roster[0].name,/^손님 \d+$/);
assert.equal(w[0].env.seed,w[5].env.seed);console.log('ok  six share a field, the seventh opens the next');
all[0].ws.send(pose(12,1000));await until(()=>all[1].states.length&&all[2].states.length,'state');
await wait(150);assert.equal(all[1].states[0].slot,0);assert.equal(all[1].states[0].p[0],12);assert.equal(all[0].states.length,0);assert.equal(all[3].states.length,0);assert.equal(all[6].states.length,0);
console.log('ok  poses reach the pilots who fly, nobody else');
all[0].ws.send(new ArrayBuffer(9));const bad=new DataView(pose(0,1100));bad.setFloat32(8,NaN,true);all[0].ws.send(bad.buffer);await wait(200);assert.equal(all[1].states.length,1);console.log('ok  broken poses are dropped');
all[3].say({t:'set',status:'flying',craft:'<b>'});await until(()=>all[0].got.some(m=>m.t==='set'),'set');
assert.deepEqual([all[0].find('set').p.status,all[0].find('set').p.craft],['flying','angel-f3a']);
all[4].say({t:'set',status:'paused'});await until(()=>all[0].got.some(m=>m.p?.status==='paused'),'paused');assert.equal(all[0].got.find(m=>m.p?.status==='paused').p.craft,'angel-f3a');
all[0].say({t:'ping',c:5});await until(()=>all[0].find('pong'),'pong');assert(all[0].find('pong').s>0);all[0].ws.send('p');await until(()=>all[0].find('q'),'beat');
// Five pilots fly or wait on field 1 plus one: the field is full, and still has room to watch.
const fan=join({},'&watch=1&field=1');await until(()=>fan.find('welcome')&&all[0].find('crowd'),'spectator');
assert.deepEqual([fan.find('welcome').slot,fan.find('welcome').field,fan.find('welcome').roster.length],[-1,1,6]);
assert.deepEqual(all[0].find('crowd').names,[all[0].find('crowd').came]);
all[0].ws.send(pose(40,1500));await until(()=>fan.states.length,'pose for the spectator');
const heard=all[1].states.length;fan.ws.send(pose(77,1600));fan.say({t:'set',status:'flying'});await wait(200);assert.equal(all[1].states.length,heard);assert(!all[0].got.some(m=>m.p?.slot===-1));
fan.ws.close();await until(()=>all[0].got.filter(m=>m.t==='crowd').at(-1).names.length===0,'spectator leaves');
console.log('ok  spectators see the pilots, take no seat and cannot send poses');
all[2].ws.close();await until(()=>all[0].find('left'),'left');assert.equal(all[0].find('left').slot,2);
const back=join({},'&want=2&field=1');await until(()=>back.find('welcome'),'return');assert.deepEqual([back.find('welcome').slot,back.find('welcome').field],[2,1]);
console.log('ok  a returning pilot gets the same seat and colour');
const same=join({key:'x'});await until(()=>same.find('welcome'),'x');const again=join({key:'x'});await until(()=>again.find('welcome')&&same.closed,'moved');assert.equal(same.closed,4001);console.log('ok  one pilot, one seat');
const fake=join({token:'nonsense',name:'동렬'});await until(()=>fake.find('welcome'),'fake');const f=fake.find('welcome');assert.match(f.roster.find(p=>p.slot===f.slot).name,/^손님/);console.log('ok  a name cannot be claimed without a login');
for(let i=0;i<400;i++)all[1].ws.send(pose(i,2000+i));await until(()=>all[1].closed,'flood');assert.equal(all[1].closed,4008);console.log('ok  floods are cut off');
for(const p of [...all,back,again,fake])p.ws.close();await wait(200);process.exit(0);
