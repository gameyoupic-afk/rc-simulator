import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Visual travel estimate. The GLB's gimbal pivots are at the shaft bases.
// Local +Z points toward the pilot. Input Y is positive down.
const limit = Math.PI / 6;
export function bindGimbals(root) {
  const arms=['L','R'].map(side=>{
    const gimbal=root.getObjectByName('gimbal_'+side);
    const stick=root.getObjectByName('stick_'+side);
    if(!gimbal||!stick||stick.parent!==gimbal)throw Error('Missing TX16S pivot '+side);
    return {gimbal,stick};
  });
  return values=>{
    let moved=false;
    arms.forEach(({gimbal,stick},i)=>{
      const x=values[i*2]*limit, y=values[i*2+1]*limit;
      if(stick.rotation.y===x&&gimbal.rotation.x===y)return;
      stick.rotation.y=x;
      gimbal.rotation.x=y;
      moved=true;
    });
    return moved;
  };
}

function display(lcd) {
  const screen=document.createElement('canvas');
  screen.width=512;screen.height=288;
  const ctx=screen.getContext('2d');
  const map=new THREE.CanvasTexture(screen);
  map.flipY=false;
  map.colorSpace=THREE.SRGBColorSpace;
  const original=lcd.material;
  lcd.material=new THREE.MeshBasicMaterial({map,toneMapped:false});
  original.emissiveMap?.dispose();
  original.dispose();
  let previous='';
  return (input,mode,power)=>{
    const status=input+' / MODE '+mode+' / THR '+power+'%';
    if(previous===status)return false;
    previous=status;
    const sky=ctx.createLinearGradient(0,80,0,288);
    sky.addColorStop(0,'#1264a6');sky.addColorStop(1,'#56c3ed');
    ctx.fillStyle=sky;ctx.fillRect(0,0,512,288);
    ctx.fillStyle='#051d34';ctx.fillRect(0,0,512,86);
    ctx.fillStyle=input==='USB HOLD'?'#ffc562':'#fff';
    ctx.textAlign='left';ctx.font='bold 44px Arial';ctx.fillText(input,18,60,250);
    ctx.fillStyle='#cdf4ff';ctx.textAlign='right';ctx.fillText('MODE '+mode,493,60);
    ctx.textAlign='left';ctx.fillStyle='#fff';ctx.font='bold 56px Arial';ctx.fillText('THR',18,190);
    ctx.textAlign='right';ctx.font='bold 108px Arial';ctx.fillText(power+'%',496,204);
    ctx.fillStyle='#092844';ctx.fillRect(18,230,476,38);
    ctx.fillStyle='#ceff70';ctx.fillRect(23,235,466*power/100,28);
    map.needsUpdate=true;
    return status;
  };
}

export async function loadTx16s() {
  const url=new URL('../../assets/radio/tx16s_web.glb',import.meta.url);
  const {scene:root}=await new GLTFLoader().loadAsync(url.href);
  const move=bindGimbals(root);
  const draw=display(root.getObjectByName('LCD'));
  // Each switch gets its own material so that one can be lit red.
  const switches=new Map();
  root.traverse(node=>{
    if(!node.name.startsWith('sw_'))return;
    node.material=node.material.clone();
    node.material.emissiveIntensity=0;
    switches.set(node.name.slice(3),node);
  });
  const scene=new THREE.Scene();
  const camera=new THREE.OrthographicCamera(-.096,.096,.121,-.099,.01,1);
  camera.position.z=.4;
  scene.add(root,new THREE.HemisphereLight(0xf4f8ff,0xc1b9ad,1.4));
  const light=(color,strength,x,y,z)=>{
    const lamp=new THREE.DirectionalLight(color,strength);
    lamp.position.set(x,y,z);
    scene.add(lamp);
  };
  light(0xfff4df,2.5,-.6,1,.9);
  light(0xc2ddff,1.8,1,.4,.55);
  light(0xffffff,2.1,-.4,.7,-.6);

  // Keep the HUD independent of scene fog, exposure and dynamic resolution.
  // Only an input change redraws this small, transparent, antialiased canvas.
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true});
  const canvas=renderer.domElement;
  const scale=matchMedia('(max-width: 760px)').matches?2:3;
  renderer.setSize(192*scale,220*scale,false);
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.1;
  let dirty=true;
  canvas.addEventListener('webglcontextrestored',()=>{dirty=true;});
  return {
    canvas,root,
    // Lever positions (-1 up, 0 middle, 1 down) by switch name, and the lit one.
    // The swing is drawn for reading, not measured.
    switches(positions,lit){
      for(const [id,node] of switches){
        const x=(positions[id]??0)*.5,glow=id===lit?1:0;
        if(node.rotation.x===x&&node.material.emissiveIntensity===glow)continue;
        node.rotation.x=x;
        node.material.emissive.set(glow?0xff1408:0);node.material.emissiveIntensity=glow;
        dirty=true;
      }
    },
    update(values,input,mode,power) {
      const moved=move(values);
      const changed=draw(input,mode,power);
      if(changed)canvas.setAttribute('aria-label',changed);
      if(moved||changed||dirty){
        renderer.render(scene,camera);
        dirty=false;
      }
    },
    dispose(){
      root.traverse(node=>{
        if(!node.isMesh)return;
        node.geometry.dispose();
        const material=node.material;
        for(const texture of Object.values(material))if(texture?.isTexture)texture.dispose();
        material.dispose();
      });
      renderer.dispose();
    }
  };
}
