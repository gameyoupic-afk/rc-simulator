import {Vector3} from 'three';
import {instantiateAircraft} from '../aircraft/Registry.js';
import {releaseAircraft} from '../aircraft/Release.js';
import {replayFlight} from '../replay/FlightRecording.js';
import {PeerTrack} from './PeerTrack.js';
import {WRECKED,FLAT_BATTERY} from './Protocol.js';

const base=new URL('../../',import.meta.url);
// The aircraft of the other pilots. They are drawn from light models and carry no
// physics. Everything slow about a newcomer is spread over several frames.
export class Fleet {
  constructor({scene,renderer,camera,catalog,surface}){
    Object.assign(this,{scene,renderer,camera,catalog,surface,peers:new Map(),work:[]});
  }
  add(slot,craft){
    const old=this.peers.get(slot);
    if(old?.craft===craft)return old;
    this.remove(slot);
    const peer={slot,craft,track:new PeerTrack(),ready:false,shown:false,height:.3};
    this.peers.set(slot,peer);
    const entry=this.catalog.find(e=>e.aircraft_id===craft&&e.ready);
    if(!entry)return peer; // A newer aircraft than this page knows: name only.
    const {aircraft,flight,audioType}=instantiateAircraft({...entry,modelUrl:new URL('assets/peers/'+craft+'.glb',base).href},this.surface);
    Object.assign(peer,{aircraft,audioType,flight:replayFlight(flight)});
    peer.height=entry.config.aircraft_physics.geometry.wingspan_m*.16;
    aircraft.visible=false;this.scene.add(aircraft);
    this.work.push(this.prepare(peer));
    return peer;
  }
  remove(slot){
    const peer=this.peers.get(slot);if(!peer)return;
    this.peers.delete(slot);
    if(!peer.aircraft)return;
    this.scene.remove(peer.aircraft);peer.gone=true;
    // While it is still loading there is nothing to free yet; prepare() does it.
    if(peer.aircraft.userData.loaded){peer.aircraft.userData.damageRig.release();releaseAircraft(peer.aircraft);}
  }
  clear(){for(const slot of [...this.peers.keys()])this.remove(slot);}
  // One step per frame.
  *prepare(peer){
    const {aircraft}=peer,data=aircraft.userData,{renderer:r}=this;
    while(!data.loaded&&!data.failed)yield;
    if(peer.gone){data.damageRig.release();releaseAircraft(aircraft);return;}
    const textures=new Set();
    aircraft.traverse(o=>{for(const m of [o.material??[]].flat())for(const value of Object.values(m))if(value?.isTexture)textures.add(value);});
    for(const texture of textures){if(peer.gone)return;r.initTexture(texture);yield;}
    data.update?.(0,0,peer.flight.servos,peer.flight);yield;
    if(peer.gone)return;
    data.damageRig.prepare();yield;
    if(peer.gone)return;
    aircraft.visible=true;
    const materials=[...r.compile(aircraft,this.camera,this.scene)];
    aircraft.visible=false;
    const end=performance.now()+20000;
    while(!peer.gone&&performance.now()<end&&materials.some(m=>r.properties.get(m).currentProgram?.isReady()===false))yield;
    peer.ready=!peer.gone;
  }
  // now: field time in ms. show: false on the preparation screen and in replays.
  update(now,dt,show){
    const job=this.work[0];
    if(job){if(job.next().done)this.work.shift();else if(this.work.length>1)this.work.push(this.work.shift());}
    for(const peer of this.peers.values()){
      const {track,aircraft,flight:f}=peer;
      peer.shown=show&&!peer.parked&&track.sample(now,dt);
      peer.silent=track.silent(now);
      if(peer.silent&&track.last&&now-track.last.time>8000)peer.shown=false;
      if(!aircraft)continue;
      aircraft.visible=peer.shown&&peer.ready;
      if(!aircraft.visible)continue;
      const s=track.last;
      aircraft.position.copy(track.position);aircraft.quaternion.copy(track.quaternion);
      f.position.copy(track.position);f.quaternion.copy(track.quaternion);f.velocity.fromArray(s.v);
      Object.assign(f.servos,s.servos);f.rpm=f.power.rpm=s.rpm;f.power.throttle=s.servos.throttle;
      f.power.phase=((f.power.phase??0)+dt*s.rpm*Math.PI/30)%(2*Math.PI);
      f.gearExtension=aircraft.userData.gearExtension=s.gear;f.battery=s.flags&FLAT_BATTERY?0:1;f.crashed=!!(s.flags&WRECKED);
      if(peer.mask!==s.damage){peer.mask=s.damage;f.damage.load(s.damage);}
      aircraft.userData.update?.(dt,s.rpm,f.servos,f);
    }
  }
  // Where the tail of the name bubble points: just above the aircraft.
  static top(position,height,target=new Vector3()){target.copy(position);target.y+=height;return target;}
}
