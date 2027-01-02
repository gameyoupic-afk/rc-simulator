import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {SunCascade,installCascade} from '../src/environment/SunCascade.js';
import {DynamicEnvironment} from '../src/environment/DynamicEnvironment.js';
import {coarseTuft,tuft} from '../src/airfields/SurveyVerge.js';

function field(){
  const scene=new THREE.Scene(),root=new THREE.Group(),aircraft=new THREE.Group(),sun=new THREE.DirectionalLight();
  const grass=new THREE.Mesh();grass.castShadow=true;grass.userData.windShadow=true;root.add(grass);
  scene.add(sun,root,aircraft);
  const draws=[];
  const renderer={shadowMap:{autoUpdate:false},getRenderTarget:()=>null,setRenderTarget(){},
    render(){draws.push({aircraft:aircraft.visible,field:root.visible,grass:grass.castShadow,sun:sun.shadow.autoUpdate,auto:renderer.shadowMap.autoUpdate});}};
  const cascade=new SunCascade(renderer,scene,root);cascade.quality('High');
  return {scene,root,aircraft,sun,grass,draws,renderer,cascade};
}
test('the field shadow map is drawn once, without moving objects, until the sun moves',()=>{
  const f=field(),direction=new THREE.Vector3(.4,.7,.2).normalize();
  assert(f.cascade.update(direction));
  assert.deepEqual(f.draws,[{aircraft:false,field:true,grass:false,sun:false,auto:true}]);
  assert(f.aircraft.visible&&f.grass.castShadow&&f.sun.shadow.autoUpdate&&!f.renderer.shadowMap.autoUpdate);
  for(let i=0;i<100;i++)assert(!f.cascade.update(direction));
  const axis=new THREE.Vector3(0,1,0);
  assert(!f.cascade.update(direction.clone().applyAxisAngle(axis,.004)));
  assert(f.cascade.update(direction.clone().applyAxisAngle(axis,.04)));
  f.cascade.quality('Ultra');
  assert(f.cascade.update(direction));
  f.cascade.quality('Low');
  assert(!f.cascade.light.castShadow&&!f.cascade.update(direction));
});
test('only the field renderer uses the two-map lighting path',()=>{
  installCascade();installCascade();
  const chunk=THREE.ShaderChunk;
  assert.equal(chunk.shadowmap_pars_fragment.split('float sunCascade()').length,2);
  assert(chunk.lights_fragment_begin.includes('!( defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2 )'));
});
test('ground light falls smoothly through dusk and is not black at sunset',()=>{
  const sun=new THREE.DirectionalLight(),hemi=new THREE.HemisphereLight();
  const env=new DynamicEnvironment({latitude:37.15,longitude:126.74,sunLight:sun,hemisphereLight:hemi});
  let last=Infinity,atSunset;
  for(let m=13*60;m<20*60;m+=5){
    const {solarAltitudeDeg}=env.update(new Date(Date.UTC(2027,0,1,0,m)));
    const total=sun.intensity+hemi.intensity;
    assert(Number.isFinite(total)&&total<=last+1e-9);
    assert(last===Infinity||last-total<.7,[m,last,total]);last=total;
    if(atSunset===undefined&&solarAltitudeDeg<0)atSunset=hemi.intensity;
  }
  assert(atSunset>.7&&hemi.intensity<.5);
});
test('distant grass keeps the height of the close model with far fewer triangles',()=>{
  const near=tuft(),far=coarseTuft();near.computeBoundingBox();far.computeBoundingBox();
  assert(far.index.count*5<near.index.count);
  assert(Math.abs(far.boundingBox.max.y-near.boundingBox.max.y)<.35);
});
