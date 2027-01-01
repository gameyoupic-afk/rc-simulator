import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {AircraftShadow} from '../src/aircraft/AircraftShadow.js';
import {pavement} from '../src/airfields/SagotRiPavement.js';
import {SAGOT_AIRFIELD} from '../src/airfields/SagotRiAirfield.js';

const sun=new THREE.Vector3(-.34,.44,.83).normalize();
function fixture(){
  const air=new THREE.LOD(), near=new THREE.Group(),model=new THREE.Group();
  air.addLevel(near,0);
  near.add(model);
  air.userData.loaded=true;
  const wing=new THREE.Mesh(new THREE.BoxGeometry(1.2,.03,.22),new THREE.MeshStandardMaterial());
  wing.castShadow=wing.receiveShadow=true;
  wing.morphTargetInfluences=[0,.7,0];
  model.add(wing);
  const ground=new THREE.Mesh(new THREE.BoxGeometry(),pavement('runway',0x505152,SAGOT_AIRFIELD.runway,true));
  ground.receiveShadow=true;
  const pass=new AircraftShadow(new THREE.Group(),ground);
  pass.quality('High');
  const renderer={
    draws:0,target:'previous',getRenderTarget(){return this.target;},
    setRenderTarget(target){this.target=target;},render(){this.draws++;},clear(){(this.cleared??=[]).push(this.target);}
  };
  const draw=(dir=sun,broken=false)=>pass.update(renderer,air,dir,broken);
  return {air,model,wing,ground,pass,renderer,draw,u:pass.uniforms};
}

test('ANGEL sun rays project to the same UV on a distant receiver through rolls and translation',()=>{
  const {air,draw,u}=fixture();
  for(const dir of [sun,new THREE.Vector3(.94,.13,-.31).normalize()]){
    for(const roll of [0,.9,Math.PI]){
      air.position.set(607,8,-412);
      air.rotation.set(.17,-.82,roll);
      draw(dir);
      const p=air.localToWorld(new THREE.Vector3(.61,0,.06));
      const q=p.clone().addScaledVector(dir,-p.y/dir.y);
      p.applyMatrix4(u.airProjection.value);
      q.applyMatrix4(u.airProjection.value);
      assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1);
      assert.ok(Math.hypot(q.x-p.x,q.y-p.y)<1e-9&&q.z>1);
    }
  }
});

test('visual tyre contacts match the resting runway and separate under roll',()=>{
  const {air,draw,u}=fixture();
  air.position.set(-42,.135+.17-.086*.15,48);
  air.rotation.y=-47*Math.PI/180;
  air.rotateX(.086);
  draw();
  const [left,right,tail]=u.airTyres.value;
  for(const wheel of [left,right,tail])assert.ok(Math.abs(wheel.y-.135)<.0002);
  air.rotateZ(.3);
  draw();
  assert.ok(right.y-left.y>.08);
});

test('shared geometry keeps controls and FPV shadow active, no stale pass at night or breakup',()=>{
  const {wing,pass,air,draw,u,renderer}=fixture();
  air.visible=false;
  draw();
  const proxy=pass.mask.children[0];
  assert.equal(proxy.geometry,wing.geometry);
  assert.equal(proxy.morphTargetInfluences,wing.morphTargetInfluences);
  assert.equal(wing.castShadow,false);
  assert.ok(proxy.visible&&u.airSun.value===1);
  assert.equal(renderer.target,'previous');
  draw(new THREE.Vector3(0,-1,0));
  assert.equal(u.airSun.value,0);
  draw(sun,true);
  assert.equal(u.airContact.value,0);
  assert.equal(u.airSun.value,0);
  assert.equal(renderer.draws,1);
  draw();
  assert.equal(renderer.draws,2);
});

test('a shadow map first needed at night is still created on the GPU',()=>{
  const {pass,draw,renderer}=fixture(),night=new THREE.Vector3(0,-1,0);
  draw(night);draw(night);
  assert.deepEqual(renderer.cleared,[pass.target]);
  assert.equal(renderer.target,'previous');
  pass.quality('Low');draw(night);
  assert.equal(renderer.cleared.length,2);
  assert.equal(renderer.draws,0);
});

test('pavement keeps its shader hooks when the aircraft map changes quality',()=>{
  const {ground,pass,u}=fixture();
  const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,
    fragmentShader:THREE.ShaderLib.standard.fragmentShader};
  ground.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader,/vPaving=/);
  assert.match(shader.fragmentShader,/indirectDiffuse\*=contactAO/);
  assert.match(shader.fragmentShader,/directDiffuse\*=sunshine/);
  for(const quality of ['Low','Medium','Ultra','High']){
    pass.quality(quality);
    assert.equal(shader.uniforms.airDepth.value,pass.target.depthTexture);
    assert.equal(shader.uniforms.airCoverage.value,pass.target.texture);
    assert.equal(u.airTexel.value,1/pass.target.width);
  }
});
