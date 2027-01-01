import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry,Group,LOD,Mesh,MeshBasicMaterial,Quaternion,Scene,Vector3} from 'three';
import {Breakup} from '../src/aircraft/Breakup.js';

// Shrub tops as the full query reports them; the bare ground lies at zero.
const shrubs={sampleGround:()=>({hit:true,surface:'grass',height:0,normal:new Vector3(0,1,0)}),
  sample:(x,z)=>({hit:true,surface:'obstacle',height:(Math.floor(x*2)+Math.floor(z*2))%2?1.4:0,normal:new Vector3(0,1,0)})};
const flat={sample:()=>({hit:true,surface:'grass',height:0,normal:new Vector3(0,1,0)})};
function aircraft(){
  const lod=new LOD(),near=new Group();lod.addLevel(near,0);
  const box=(w,h,l,x,y,z)=>{const m=new Mesh(new BoxGeometry(w,h,l,24,1,24),new MeshBasicMaterial());m.position.set(x,y,z);near.add(m);};
  box(1.2,.02,.2,0,0,0);box(.12,.12,1.1,0,0,.15);box(.3,.01,.1,0,-.16,-.12);
  lod.position.set(0,.12,0);return lod;
}
test('wreckage never gains height again and comes to rest instead of bouncing on',()=>{
  for(const field of [flat,shrubs])for(const [speed,sink] of [[8,3],[20,9],[35,16]])for(const roll of [0,.9,2.4]){
    const a=aircraft(),b=new Breakup(new Scene(),field);
    a.quaternion.copy(new Quaternion().setFromAxisAngle(new Vector3(0,0,1),roll));
    b.start(a,{part:'nose',normal:new Vector3(0,1,0),sink,impulse:9,velocity:new Vector3(0,-sink,-speed),spin:new Vector3(4,2,6)});
    let late=0,prev=new Map();
    for(let i=0;i<8*120;i++){
      b.update(1/120);
      if(i>2.5*120)for(const p of b.pieces)late=Math.max(late,Math.abs(p.velocity.y));
    }
    const top=Math.max(...b.pieces.map(p=>p.node.position.y));
    assert(late<.6,`speed ${speed} sink ${sink} roll ${roll}: still hopping at ${late.toFixed(2)} m/s`);
    assert(b.settled&&top<.7,[b.settled,top].join());
  }
});
