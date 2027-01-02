import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Group,Vector3} from 'three';
import {bindGimbals} from '../src/radio/RadioModel.js';
import {sticks} from '../src/radio/RadioMonitor.js';

// Rebuild the supplied GLB transform hierarchy without decoding browser textures.
function rig(){
  const data=readFileSync(new URL('../assets/radio/tx16s_web.glb',import.meta.url));
  assert.equal(data.toString('ascii',0,4),'glTF');
  assert.equal(data.readUInt32LE(8),data.length);
  const gltf=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)));
  const parts=gltf.nodes.map(node=>{
    const part=new Group();
    part.name=node.name;
    if(node.translation)part.position.fromArray(node.translation);
    if(node.rotation)part.quaternion.fromArray(node.rotation);
    return part;
  });
  gltf.nodes.forEach((n,i)=>n.children?.forEach(id=>parts[i].add(parts[id])));
  const root=parts[gltf.scenes[gltf.scene].nodes[0]];
  assert.ok(root.getObjectByName('LCD'));
  return root;
}

test('GLB gimbals drive both physical sticks relative to fixed pivots',()=>{
  const root=rig(),move=bindGimbals(root);
  const tip=side=>{
    const stick=root.getObjectByName('stick_'+side);
    return stick.localToWorld(new Vector3(0,0,.0338)).sub(stick.parent.getWorldPosition(new Vector3()));
  };
  for(const mode of [1,2]){
    const idle=sticks({throttle:0},mode),power=mode===1?'R':'L',pitch=mode===1?'L':'R';
    assert.ok(move(idle));
    assert.ok(!move(idle));
    assert.ok(tip(power).y<-.015);
    assert.equal(tip(pitch).y,0);
    move(sticks({throttle:1,pitch:.5,roll:1,yaw:-1},mode));
    assert.ok(tip(power).y>.01&&tip(pitch).y<0);
    assert.ok(tip('L').x<0&&tip('R').x>0);
    assert.ok(Math.abs(tip('L').length()-.0338)<1e-8);
  }
});
