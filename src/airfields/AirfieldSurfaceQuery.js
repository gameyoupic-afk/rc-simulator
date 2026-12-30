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

  sample(x,z,startHeight=250,maxDepth=600) {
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

  isWater(x,z,startHeight=250) {
    return this.sample(x,z,startHeight).surface==='water';
  }
}
