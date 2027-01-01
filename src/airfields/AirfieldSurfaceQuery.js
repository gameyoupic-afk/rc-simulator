import * as THREE from 'three';

// Static world bounds and proxies are rebuilt on refresh(). Instanced vegetation
// and buildings use coarse envelopes. Wheels should never raycast alpha cards,
// window trim or each instance of the same mesh.
const cell = value => Math.floor(value/24);
const key = (x,z) => x + ':' + z;

export class AirfieldSurfaceQuery {
  constructor(scene) {
    this.scene=scene;
    this.raycaster=new THREE.Raycaster();
    this.raycaster.ray.direction.set(0,-1,0);
    this.surfaces=[];
    this.cells=new Map();
    this.hits=[];
    this.large=[];

    this.refresh();
  }

  index(box,object,proxy) {
    const entry={box,object,proxy};
    // Bound memory if a coarse background DEM spans many kilometres.
    if((box.max.x-box.min.x)*(box.max.z-box.min.z)>4000000) {
      this.large.push(entry);
      return;
    }
    for(let i=cell(box.min.x);i<=cell(box.max.x);i++)
      for(let j=cell(box.min.z);j<=cell(box.max.z);j++) {
        const id=key(i,j);
        if(!this.cells.has(id)) this.cells.set(id,[]);
        this.cells.get(id).push(entry);
      }
  }

  refresh() {
    this.cells.clear();
    this.large.length=0;
    this.surfaces.length=0;
    this.terrain=null;
    this.scene.updateMatrixWorld(true);
    this.scene.traverse(object=>{
      if(object.userData.sampleTerrain)this.terrain=object;
      if(!object.isMesh) return;
      if(object.userData.airfieldSurface) {
        this.surfaces.push(object);
        this.index(new THREE.Box3().setFromObject(object),object,false);
      }
      for(const [x,z,w,d,top] of object.userData.collisionBoxes ?? []) {
        const box=new THREE.Box3(new THREE.Vector3(x-w/2,-1,z-d/2),new THREE.Vector3(x+w/2,top,z+d/2));
        this.index(box.applyMatrix4(object.matrixWorld),object,true);
      }
    });
  }

  sample(x,z,startHeight=250,maxDepth=600,groundOnly=false) {
    const {raycaster,hits}=this;
    raycaster.ray.origin.set(x,startHeight,z);
    raycaster.far=maxDepth;
    hits.length=0;
    let nearest=null, height=startHeight-maxDepth;
    const field=this.terrain?.userData.sampleTerrain(x,z);
    if(field&&field.height<=startHeight&&field.height>height){
      height=field.height;nearest=this.terrain;
    }
    const entries=this.cells.get(key(cell(x),cell(z)));
    for(const entry of this.large.length ? this.large.concat(entries ?? []) : entries ?? []) {
      const {box,object,proxy}=entry;
      if(groundOnly&&(proxy||object.userData.airfieldSurface==='obstacle'))continue;
      if(box.max.y<height || box.min.y>startHeight || x<box.min.x || x>box.max.x ||
         z<box.min.z || z>box.max.z) continue;
      if(proxy) {
        if(box.max.y<=startHeight) {
          nearest=object;
          height=box.max.y;
        }
      } else {
        object.raycast(raycaster,hits);
      }
    }
    let normal=null;
    for(const hit of hits) {
      if(hit.point.y>=height) {
        nearest=hit.object;
        normal=hit.face?.normal;
        height=hit.point.y;
      }
    }
    if(!nearest) return {hit:false,surface:'unknown',height:null,point:null};
    return {
      hit:true,
      surface:nearest===this.terrain?field.surface:nearest.userData.airfieldSurface ?? 'obstacle',
      height,
      point:new THREE.Vector3(x,height,z),
      normal:nearest===this.terrain?field.normal:normal ? normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(nearest.matrixWorld))
                    : new THREE.Vector3(0,1,0),
      object:nearest
    };
  }

  sampleGround(x,z){return this.sample(x,z,250,600,true);}
  sampleWindTerrain(x,z){
    return this.terrain?.userData.sampleTerrain(x,z)??this.sampleGround(x,z);
  }
  // Swept point against indexed, expanded solid envelopes. Terrain/decks use
  // suspension/airframe contact instead. This detects side strikes at 240 Hz.
  sweepObstacle(start,end,radius=.02){
    const found=new Set(this.large),delta=end.clone().sub(start);
    for(let i=cell(Math.min(start.x,end.x)-radius);i<=cell(Math.max(start.x,end.x)+radius);i++)
      for(let j=cell(Math.min(start.z,end.z)-radius);j<=cell(Math.max(start.z,end.z)+radius);j++)
        for(const e of this.cells.get(key(i,j))??[])found.add(e);
    let best=null;
    for(const {box,object,proxy} of found){
      if(!proxy&&object.userData.airfieldSurface!=='obstacle')continue;
      let enter=0,exit=1,axis=null,sign=0;
      for(const k of ['x','y','z']){
        const a=box.min[k]-radius,b=box.max[k]+radius,o=start[k],d=delta[k];
        if(Math.abs(d)<1e-12){if(o<a||o>b){enter=2;break;}continue;}
        const lo=Math.min((a-o)/d,(b-o)/d),hi=Math.max((a-o)/d,(b-o)/d);
        if(lo>enter){enter=lo;axis=k;sign=d>0?-1:1;}
        exit=Math.min(exit,hi);
      }
      if(enter>exit||enter>1||exit<0||best&&enter>=best.t)continue;
      if(!axis){
        let distance=Infinity;
        for(const k of ['x','y','z'])for(const [face,s] of [[box.min[k]-radius,-1],[box.max[k]+radius,1]]){
          const d=Math.abs(start[k]-face);if(d<distance){distance=d;axis=k;sign=s;}
        }
      }
      const normal=new THREE.Vector3();normal[axis]=sign;
      if(delta.dot(normal)>=0)continue;
      best={t:enter,normal,point:start.clone().addScaledVector(delta,enter),object};
    }
    return best;
  }

  isWater(x,z,startHeight=250) {
    return this.sample(x,z,startHeight).surface==='water';
  }
}
