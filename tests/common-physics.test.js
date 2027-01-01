import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Vector3,Quaternion,Scene,Mesh,BoxGeometry,MeshBasicMaterial,BufferGeometry,BufferAttribute} from 'three';
import {ConfiguredFlight} from '../src/core/ConfiguredFlight.js';
import {FLIGHT_STEP as dt} from '../src/core/PhysicsClock.js';
import {normalizeGround,solveWheel,wheelState,inverseEffectiveMass} from '../src/physics/GroundContact.js';
import {WindField,perlin3} from '../src/environment/WindField.js';
import {AirfieldSurfaceQuery} from '../src/airfields/AirfieldSurfaceQuery.js';
import {losFrame} from '../src/Views.js';
import {partitionPropeller} from '../src/aircraft/ConfiguredModel.js';
const config=n=>JSON.parse(fs.readFileSync(new URL('../data/aircrafts/'+n+'.json',import.meta.url)));
const names=['angel_f3a','fms_voodoo_1100mm','freewing_vulcan_70mm','fms_f4u_corsair_1400mm'];
const ground=surface=>({sample:()=>({height:0,hit:true,surface,normal:new Vector3(0,1,0)})});
const run=(f,n,cmd={},wind={})=>{for(let i=0;i<n;i++)f.step(dt,cmd,wind);};
const near=(a,b,tol=1e-8)=>assert(Math.abs(a-b)<tol,[a,b]);
test('every aircraft uses common force/torque physics, data-driven wheels, and can take off',()=>{
  for(const n of names){
    const f=new ConfiguredFlight(config(n));
    assert.equal(f.strips.length,12);assert.equal(f.wheels.length,3);
    assert.throws(()=>f.step(1/60),RangeError);
    run(f,480,{throttle:1,gyro:0});run(f,312,{throttle:1,pitch:.4,gyro:0});
    assert(!f.crashed&&f.position.y>1&&!f.grounded,n+' '+f.position.y);
    near(f.quaternion.length(),1);
    f.reset();assert(!f.crashed&&f.events.length===0&&f.battery===1);
  }
});
test('zero free-stream speed and motor off: control input cannot rotate body, gravity is 9.81',()=>{
  for(const n of names){
    const f=new ConfiguredFlight(config(n));f.position.set(0,50,0);f.quaternion.identity();
    f.step(dt,{roll:1,pitch:1,yaw:1,gyro:0,highRate:true,throttle:0});
    near(f.velocity.y,-9.81*dt);near(f.angularVelocity.length(),0);near(f.quaternion.angleTo(new Quaternion()),0);
  }
});
test('OFF has local aerodynamic roll damping rather than artificial zero rates',()=>{
  const f=new ConfiguredFlight(config(names[2]));f.position.y=70;f.quaternion.identity();
  f.velocity.set(0,0,-22);f.angularVelocity.z=1;
  f.step(dt,{gyro:0});
  assert(f.torque.z<0&&f.angularVelocity.z>0&&f.angularVelocity.z<1);
});
test('legacy ground defaults and all specified type-based tuning values',()=>{
  const expected=[[.48,.52,1.4],[.38,.45,1.1],[.42,.50,1.3],[.38,.45,1.1]];
  names.forEach((n,i)=>{
    const g=normalizeGround(config(n).aircraft_physics.ground_and_damage);
    assert.deepEqual([g.tire_restitution,g.bottom_out_restitution,g.bounce_sink_rate_threshold_m_s],expected[i]);
    near(g.strut_damper_bump_c,g.strut_damper_c*.65);near(g.strut_damper_rebound_c,g.strut_damper_c*.3);
    for(const k of ['tire_restitution','bottom_out_restitution','bottom_out_stiffness_multiplier','bounce_sink_rate_threshold_m_s','strut_damper_bump_c','strut_damper_rebound_c','surface_restitution_multiplier'])delete g[k];
    const d=normalizeGround(g);
    assert.equal(d.tire_restitution,.40);assert.equal(d.bottom_out_restitution,.48);assert.equal(d.bottom_out_stiffness_multiplier,8);
    assert.equal(d.bounce_sink_rate_threshold_m_s,1.2);assert.equal(d.surface_restitution_multiplier.grass,.45);
  });
});
test('all three bounce more strongly on asphalt than grass without snap-to-ground',()=>{
  for(const n of names){
    const sample=surface=>{
      const f=new ConfiguredFlight(config(n),ground(surface));f.position.y+=.09;f.velocity.y=-2.5;
      let peak=0;for(let i=0;i<80;i++){f.step(dt);peak=Math.max(peak,f.velocity.y);}
      assert(!f.crashed&&f.events.some(e=>e.type==='bounce'));
      assert(f.events.some(e=>e.point instanceof Vector3));
      return peak;
    };
    const paved=sample('runway'),grass=sample('grass');
    assert(paved>grass&&paved>.15,n+' '+[paved,grass]);
  }
});
test('bump/rebound asymmetry; bottom-out impulse only once and break before bounce above threshold',()=>{
  const g=normalizeGround(config(names[2]).aircraft_physics.ground_and_damage),w=wheelState({}),c={surface:{surface:'runway'},gap:-.01,invMass:1,sink:.4};
  const bump=solveWheel(g,w,c,dt,0).reaction;
  const rebound=solveWheel(g,w,{...c,sink:-.4},dt,0).reaction;
  assert(bump>rebound);
  const a=solveWheel(g,w,{...c,gap:-g.strut_travel_m-.02,sink:2},dt,0);
  assert(a.bottom&&a.pulse>0);
  const b=solveWheel(g,w,{...c,gap:-g.strut_travel_m-.024,sink:2},dt,0);
  assert.equal(b.pulse,0);
  const damage=solveWheel(g,wheelState({}),{...c,sink:50},dt,0);
  assert(damage.breakImpulse>=g.gear_break_impulse_ns);
  const rm=new Vector3(0,0,-.3),normal=new Vector3(0,1,0);
  assert(inverseEffectiveMass(2,new Vector3(.1,.2,.3),rm,normal)>.5);
});
test('Perlin wind is deterministic, spatially distinct, has shear, terrain effects and zero calm',()=>{
  near(perlin3(1.25,2.36,3.25),perlin3(1.25,2.36,3.25));
  const p=new Vector3(2,5,3),w=new WindField().update({speedMps:5,directionDeg:0,pattern:'gust'},2,p);
  const low=w.at(new Vector3(2,.25,3)),high=w.at(new Vector3(2,10,3));assert(high.length()>low.length()*2);
  const left=w.at(p.clone().add(new Vector3(-.5,0,0))),right=w.at(p.clone().add(new Vector3(.5,0,0)));
  assert(left.distanceTo(right)>.001);assert(w.at(p).distanceTo(left)>.001);
  const slope=new WindField({sampleWindTerrain:()=>({height:0,normal:new Vector3(0,.88,-.47).normalize()})})
    .update({speedMps:5,directionDeg:0,pattern:'steady'},2,p);
  assert(slope.at(p).y>0);
  w.update({speedMps:0},2,p);near(w.at(p).length(),0);
});
test('swept obstacle side contact works independently from terrain height',()=>{
  const scene=new Scene(),m=new Mesh(new BoxGeometry(2,4,2),new MeshBasicMaterial());
  m.position.set(0,2,0);m.userData.airfieldSurface='obstacle';scene.add(m);
  const floor=new Mesh(new BoxGeometry(20,.2,20),new MeshBasicMaterial());floor.position.y=-.1;floor.userData.airfieldSurface='grass';scene.add(floor);
  const q=new AirfieldSurfaceQuery(scene);
  near(q.sample(0,0).height,4);near(q.sampleGround(0,0).height,0,1e-7);
  const hit=q.sweepObstacle(new Vector3(-1.3,1,0),new Vector3(-.8,1,0));
  assert(hit);assert.equal(hit.normal.x,-1);assert(hit.t>0&&hit.t<1);
  assert.equal(q.sweepObstacle(new Vector3(-1.3,5,0),new Vector3(-.8,5,0)),null);
});
test('LOS camera keeps low horizon in bottom 27.5% and transitions 50° to 18°',()=>{
  near(losFrame(13,0).fov,50,.5);near(losFrame(200,0).fov,18);
  // Before takeoff the airplane sits just below the centre of a tighter picture.
  near(losFrame(5,-.3).fov,34);near(losFrame(5,-.3).pitch,-.23);
  const frame=losFrame(50,.09),half=frame.fov*Math.PI/360;
  near((1-Math.tan(frame.pitch)/Math.tan(half))/2,.275);
  const high=losFrame(200,1.2);
  assert(Math.abs(1.2-high.pitch)<high.fov*Math.PI/360);
});
test('merged Voodoo original GLB blade envelope preserves all source triangles',()=>{
  const bytes=fs.readFileSync(new URL('../assets/models/voodoo_optimized.glb',import.meta.url)),len=bytes.readUInt32LE(12),
    j=JSON.parse(bytes.toString('utf8',20,20+len)),base=28+len;
  const read=(i,Type,n)=>{const a=j.accessors[i],b=j.bufferViews[a.bufferView];return new Type(bytes.buffer,bytes.byteOffset+base+(a.byteOffset??0)+(b.byteOffset??0),a.count*n);};
  const primitive=j.meshes[0].primitives[0],geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(read(primitive.attributes.POSITION,Float32Array,3),3));
  const indexType=j.accessors[primitive.indices].componentType===5125?Uint32Array:Uint16Array;
  geometry.setIndex(new BufferAttribute(read(primitive.indices,indexType,1),1));
  const parts=partitionPropeller(geometry,config(names[1]).model_asset.visual_propeller);
  assert(parts&&parts.blades.length>1500);assert.equal(parts.body.length+parts.blades.length,geometry.index.count);
});
