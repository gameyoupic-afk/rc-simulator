import {DurableObject} from 'cloudflare:workers';
import {PROTOCOL,SEATS,STATE_BYTES,readState} from '../../src/net/Protocol.js';
import {pilotAlias,pilotName} from '../../src/cloud/PilotId.js';

const MAPS=['survey','classic'],FIELDS=20,WATCHERS=12,CHECK=60000,SILENT=75000;
const allowed=(env,origin)=>env.ORIGINS==='*'||env.ORIGINS.split(',').includes(origin);

export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname!=='/join')return new Response('Bluesky RC field server\n');
    if(request.headers.get('Upgrade')!=='websocket')return new Response('WebSocket only',{status:426});
    if(!allowed(env,request.headers.get('Origin')))return new Response('Unknown page',{status:403});
    const q=url.searchParams,v=q.get('v'),map=q.get('map'),invited=Math.trunc(+q.get('field'))||0;
    if(!/^\d{1,3}$/.test(v??'')||!MAPS.includes(map))return new Response('Bad request',{status:400});
    // Fill the first field before opening the next, so that pilots meet.
    const order=Array.from({length:FIELDS},(_,i)=>i+1);
    if(invited>0&&invited<=FIELDS)order.sort((a,b)=>(b===invited)-(a===invited)||a-b);
    for(const n of order){
      const id=env.FIELD.idFromName(v+'/'+map+'/'+n),inner=new URL(url);inner.searchParams.set('n',n);
      const answer=await env.FIELD.get(id,{locationHint:'apac-ne'}).fetch(new Request(inner,request));
      if(answer.status!==409)return answer;
    }
    return new Response('All fields are full',{status:503});
  }
};

// One airfield. Who sits where is kept with each connection, so the object can
// sleep while nobody talks and costs nothing then.
export class Field extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);
    this.seats=new Map();this.rate=new Map();
    for(const ws of ctx.getWebSockets()){const seat=ws.deserializeAttachment();if(seat&&ws.readyState===1)this.seats.set(ws,seat);}
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p','q'));
    ctx.blockConcurrencyWhile(async()=>{this.day=await ctx.storage.get('day');});
  }
  // Spectators have slot -1 and places of their own: they never take a pilot's seat.
  count(watch){let n=0;for(const s of this.seats.values())if(!!s.watch===watch)n++;return n;}
  async fetch(request){
    const q=new URL(request.url).searchParams,watch=q.get('watch')==='1',full=()=>this.count(watch)>=(watch?WATCHERS:SEATS);
    if(full())return new Response('full',{status:409});
    const taken=new Set([...this.seats.values()].map(s=>s.slot)),want=Math.trunc(+q.get('want'));
    let slot=q.has('want')&&want>=0&&want<SEATS&&!taken.has(want)?want:0;
    while(taken.has(slot))slot++;
    if(!this.seats.size||!this.day){
      // A new day on an empty field: its clock and gusts start afresh.
      this.day={epoch:Date.now(),seed:crypto.getRandomValues(new Uint32Array(1))[0]};
      await Promise.all([this.ctx.storage.put('day',this.day),this.ctx.storage.setAlarm(Date.now()+CHECK)]);
      if(full())return new Response('full',{status:409});
      const now=new Set([...this.seats.values()].map(s=>s.slot));
      while(now.has(slot))slot=(slot+1)%SEATS;
    }
    const [client,server]=Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    this.keep(server,{slot:watch?-1:slot,watch,field:+q.get('n'),since:Date.now(),in:false,name:'',craft:'',status:watch?'watching':'ready'});
    return new Response(null,{status:101,webSocket:client});
  }
  keep(ws,seat){this.seats.set(ws,seat);ws.serializeAttachment(seat);}
  card({slot,name,craft,status}){return {slot,name,craft,status};}
  tell(message,except){
    const text=JSON.stringify(message);
    for(const [ws,seat] of this.seats)if(ws!==except&&seat.in)try{ws.send(text);}catch{}
  }
  crowd(){return [...this.seats.values()].filter(s=>s.in&&s.watch).map(s=>s.name);}
  async webSocketMessage(ws,data){
    const seat=this.seats.get(ws);if(!seat)return;
    if(!this.allow(ws)){ws.close(4008,'too many messages');this.leave(ws);return;}
    if(typeof data!=='string'){
      if(!seat.in||seat.watch||data.byteLength!==STATE_BYTES)return;
      new DataView(data).setUint8(1,seat.slot);
      if(!readState(data))return;
      for(const [other,to] of this.seats)if(other!==ws&&to.in&&to.status!=='ready')try{other.send(data);}catch{}
      return;
    }
    let m;if(data.length>6000)return;try{m=JSON.parse(data);}catch{return;}
    if(m?.t==='ping')ws.send(JSON.stringify({t:'pong',c:Number(m.c)||0,s:Date.now()-this.day.epoch}));
    else if(m?.t==='hello'&&!seat.in&&!seat.asked){
      seat.asked=true;
      const user=await this.pilot(m.token);
      if(!this.seats.has(ws))return;
      // One pilot, one seat. The newer window wins.
      if(user||m.key)for(const [other,s] of [...this.seats])if(other!==ws&&(user&&s.user===user.id||m.key&&s.key===m.key)){other.close(4001,'moved');this.leave(other);}
      Object.assign(seat,seat.watch?{}:this.clean(m),{in:true,user:user?.id,key:typeof m.key==='string'?m.key.slice(0,40):undefined,name:user?.name??this.guest()});
      this.keep(ws,seat);
      ws.send(JSON.stringify({t:'welcome',slot:seat.slot,field:seat.field,now:Date.now()-this.day.epoch,
        env:{seed:this.day.seed,hour:14,weather:'clear',wind:{from:47,speed:2.2,pattern:'gust'}},
        roster:[...this.seats.values()].filter(s=>s.in&&!s.watch).map(this.card),crowd:this.crowd()}));
      this.tell(seat.watch?{t:'crowd',names:this.crowd(),came:seat.name}:{t:'join',p:this.card(seat)},ws);
    }
    else if(m?.t==='set'&&seat.in&&!seat.watch){
      this.keep(ws,Object.assign(seat,this.clean(m)));
      this.tell({t:'set',p:this.card(seat)},ws);
    }
  }
  clean({craft,status}){
    return {...(typeof craft==='string'&&/^[a-z0-9_-]{1,64}$/i.test(craft)?{craft}:{}),...(['ready','flying','paused'].includes(status)?{status}:{})};
  }
  guest(){
    const used=new Set([...this.seats.values()].map(s=>s.name));
    for(;;){const name='손님 '+(1+Math.floor(Math.random()*99));if(!used.has(name))return name;}
  }
  // The name comes from the login server, never from the page. The address of an
  // account is made from its name, so a changed name alone does not pass.
  async pilot(token){
    if(typeof token!=='string'||token.length>5000)return null;
    try{
      const r=await fetch(this.env.SUPABASE_URL+'/auth/v1/user',{headers:{apikey:this.env.SUPABASE_KEY,Authorization:'Bearer '+token},signal:AbortSignal.timeout(5000)});
      if(!r.ok)return null;
      const {id,email,user_metadata}=await r.json(),name=pilotName(String(user_metadata?.pilot_name??''));
      return id&&name&&email===await pilotAlias(name)?{id,name}:null;
    }catch{return null;}
  }
  // 30 messages a second, with some room for a line that stalls and catches up.
  allow(ws){
    const now=Date.now(),r=this.rate.get(ws)??{left:120,at:now};
    r.left=Math.min(120,r.left+(now-r.at)*.03)-1;r.at=now;this.rate.set(ws,r);
    return r.left>0;
  }
  leave(ws){
    const seat=this.seats.get(ws);if(!seat)return;
    this.seats.delete(ws);this.rate.delete(ws);
    if(seat.in)this.tell(seat.watch?{t:'crowd',names:this.crowd()}:{t:'left',slot:seat.slot});
  }
  webSocketClose(ws){this.leave(ws);try{ws.close(1000);}catch{}}
  webSocketError(ws){this.leave(ws);}
  // Lines that broke without saying so, and visitors that never introduced themselves.
  async alarm(){
    const now=Date.now();
    for(const [ws,seat] of [...this.seats]){
      const heard=Math.max(seat.since,+(this.ctx.getWebSocketAutoResponseTimestamp(ws)??0),this.rate.get(ws)?.at??0);
      if(now-heard>SILENT||!seat.in&&now-seat.since>15000){try{ws.close(4000,'silent');}catch{}this.leave(ws);}
    }
    if(this.seats.size)await this.ctx.storage.setAlarm(now+CHECK);
  }
}
