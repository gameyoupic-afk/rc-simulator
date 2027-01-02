import {Vector4} from 'three';

// The first draw of every material builds its shader and the first draw of every
// mesh uploads its data. Left to chance, both happen in flight, at the moment
// something new comes into view, and the picture stops. Do it all beforehand.
export class WarmUp {
  constructor(renderer,scene,camera){Object.assign(this,{renderer,scene,camera,wanted:0,done:0,busy:false});}
  request(){this.wanted++;}
  get ready(){return this.done===this.wanted&&!this.busy;}
  // Starts when something has been requested. The draws follow in `finish`.
  async run(finish){
    if(this.busy||this.done===this.wanted)return;
    this.busy=true;const goal=this.wanted;
    try{
      await this.compile();
      this.draw(finish);
    }catch(error){console.warn('Warm-up skipped',error);}
    finally{this.done=goal;this.busy=false;}
  }
  // Like renderer.compileAsync, which throws in a timer and never resolves when
  // a material is disposed while its shader is still being built.
  async compile(limit=20000){
    const {renderer:r}=this,materials=[...r.compile(this.scene,this.camera)],end=performance.now()+limit;
    while(performance.now()<end&&materials.some(m=>r.properties.get(m).currentProgram?.isReady()===false))await new Promise(done=>setTimeout(done,10));
  }
  // One plant of each batch is enough: buffers are uploaded whole.
  draw(shadows){
    const {renderer:r,scene,camera}=this,undo=[];
    const set=(o,key,value)=>{if(o[key]!==value){const old=o[key];undo.push(()=>{o[key]=old;});o[key]=value;}};
    scene.traverse(o=>{
      if(o.isLOD)set(o,'autoUpdate',false);
      if(o.isMesh||o.isLine||o.isSprite||o.isLOD||o.isGroup)set(o,'visible',true);
      if(!o.isMesh)return;
      set(o,'frustumCulled',false);
      if(o.isInstancedMesh&&o.count>1)set(o,'count',1);
    });
    const test=r.getScissorTest(),box=r.getScissor(new Vector4());
    try{
      shadows?.();
      r.setScissorTest(true);r.setScissor(0,0,2,2);
      r.render(scene,camera);
    }finally{
      r.setScissorTest(test);r.setScissor(box);
      for(const f of undo.reverse())f();
    }
  }
}
