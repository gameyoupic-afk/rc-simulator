import {PROTOCOL} from './Protocol.js';
import {FieldClock} from './FieldClock.js';

// The connection to the field server. Losing it never stops a flight: the
// others disappear, and it keeps trying to get back to the same seat.
const waits=[1,2,4,8,15,30];
export class FieldLink {
  constructor({url,map,identity,onChange,onState}){
    Object.assign(this,{url,map,identity,onChange,onState,clock:new FieldClock()});
    this.key=crypto.randomUUID();this.roster=new Map();this.crowd=[];this.watch=false;this.state='off';this.tries=0;this.mine={craft:'',status:'ready'};
    this.invited=+new URLSearchParams(location.search).get('field')||0;
  }
  async open(){
    if(this.socket||this.wanted)return;
    const turn=this.turn=(this.turn??0)+1;
    this.wanted=true;this.change('connecting');
    const who=await this.identity().catch(()=>({}));
    if(!this.wanted||turn!==this.turn)return; // closed, or opened again, meanwhile
    const at=new URL('join',this.url);
    at.search=new URLSearchParams({v:PROTOCOL,map:this.map,field:this.field??this.invited,want:this.seat??-1,...(this.watch?{watch:1}:{})});
    const socket=this.socket=new WebSocket(at);socket.binaryType='arraybuffer';
    const late=setTimeout(()=>socket.close(),12000);
    socket.onopen=()=>{clearTimeout(late);this.say({t:'hello',key:this.key,token:who.token||undefined,...this.mine});};
    socket.onmessage=({data})=>{if(this.socket===socket)this.receive(data);};
    socket.onclose=event=>{clearTimeout(late);if(this.socket===socket)this.dropped(event.code);};
  }
  say(message){if(this.socket?.readyState===1)this.socket.send(JSON.stringify(message));}
  send(buffer){if(this.socket?.readyState===1&&this.socket.bufferedAmount<4096)this.socket.send(buffer);}
  set(part){
    if(Object.entries(part).every(([k,v])=>this.mine[k]===v))return;
    Object.assign(this.mine,part);this.say({t:'set',...part});
    const own=this.roster.get(this.slot);
    if(own){Object.assign(own,part);this.change(this.state,{t:'own'});}
  }
  receive(data){
    if(typeof data!=='string'){this.onState(data);return;}
    if(data==='q')return;
    let m;try{m=JSON.parse(data);}catch{return;}
    if(m.t==='pong')this.clock.answer(m.c,m.s);
    else if(m.t==='welcome'){
      this.slot=m.slot;if(m.slot>=0)this.seat=m.slot;this.field=m.field;this.crowd=m.crowd??[];this.env=m.env;this.tries=0;
      this.roster=new Map(m.roster.map(p=>[p.slot,p]));
      this.clock.reset();this.clock.answer(performance.now(),m.now);
      for(const wait of [0,300,900,2000])setTimeout(()=>this.measure(),wait);
      clearInterval(this.beat);let n=0;
      this.beat=setInterval(()=>{if(++n%3)this.socket?.readyState===1&&this.socket.send('p');else this.measure();},20000);
      this.change('on');
    }
    else if(m.t==='join'||m.t==='set'){this.roster.set(m.p.slot,m.p);this.change(this.state,m);}
    else if(m.t==='crowd'){this.crowd=m.names;this.change(this.state,m);}
    else if(m.t==='left'){const p=this.roster.get(m.slot);this.roster.delete(m.slot);this.change(this.state,{...m,p});}
  }
  measure(){this.say({t:'ping',c:performance.now()});}
  dropped(code){
    clearInterval(this.beat);this.socket=null;this.wanted=false;this.roster=new Map();this.crowd=[];
    // 4001: the same pilot has come in from another window.
    if(code===4001){this.change('elsewhere');return;}
    const wait=waits[Math.min(this.tries++,waits.length-1)]*(1+.3*Math.random());
    this.timer=setTimeout(()=>this.open(),wait*1000);
    this.change('lost');
  }
  close(reason='off'){
    clearTimeout(this.timer);clearInterval(this.beat);
    const socket=this.socket;this.socket=null;this.wanted=false;this.tries=0;this.roster=new Map();this.crowd=[];
    socket?.close(1000);this.change(reason);
  }
  change(state,event){this.state=state;this.onChange(state,event);}
}
