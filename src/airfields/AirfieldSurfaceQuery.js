import * as THREE from 'three';
import {DropGrid} from './DropGrid.js';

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
    this.dropped={y:0,normal:null};
    this.large=[];
    this.kerbs=[];
    this.local=new THREE.Vector3();this.before=new THREE.Vector3();

    this.refresh();
  }

  index(box,object,proxy,grid=null,turned=null) {
    const entry={box,object,proxy,grid,turned};
    // Bound memory if a coarse background DEM spans many kilometres.
    if((box.max.x-box.min.x)*(box.max.z-box.min.z)>4000000) {
      this.large.push(entry);
      return;
    }
    for(let i=cell(box.min.x);i<=cell(box.max.x);i++)
      for(let j=cell(box.min.z);j<=cell(box.max.z);j++) {
        const id=key(i,j);
        if(!this.cells.has(id)) this.cells.set(id,[]);
        const list=this.cells.get(id);
        list.push(entry);list.top=Math.max(list.top??-Infinity,box.max.y);
      }
  }

  refresh() {
    this.cells.clear();
    this.large.length=0;
    this.surfaces.length=0;
    this.kerbs.length=0;
    this.terrain=null;this.windsock=null;
    this.scene.updateMatrixWorld(true);
    this.scene.traverse(object=>{
      // Boxes that stand at an angle to the world axes, in metres in the frame
      // of the object, which may only be turned about the vertical.
      for(const solid of object.userData.solids??[]){
        const local=new THREE.Box3(new THREE.Vector3(...solid.min),new THREE.Vector3(...solid.max));
        this.index(local.clone().applyMatrix4(object.matrixWorld),object,true,null,
          {box:local,matrix:object.matrixWorld.clone(),inverse:object.matrixWorld.clone().invert()});
      }
      if(object.userData.sampleTerrain)this.terrain=object;
      if(object.userData.windsockBody){
        const foot=object.userData.windsockBody.place(new THREE.Vector3());
        this.windsock={...object.userData.windsockBody,foot};
      }
      if(!object.isMesh) return;
      if(object.userData.airfieldSurface) {
        this.surfaces.push(object);
        if(object.userData.kerb){
          object.geometry.computeBoundingBox();
          this.kerbs.push({object,box:object.geometry.boundingBox,inverse:object.matrixWorld.clone().invert()});
        }
        this.index(new THREE.Box3().setFromObject(object),object,false,DropGrid.fits(object)?new DropGrid(object):null);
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
    let nearest=null, height=startHeight-maxDepth, normal=null;
    const field=this.terrain?.userData.sampleTerrain(x,z);
    if(field&&field.height<=startHeight&&field.height>height){
      height=field.height;nearest=this.terrain;
    }
    const entries=this.cells.get(key(cell(x),cell(z)));
    for(const entry of this.large.length ? this.large.concat(entries ?? []) : entries ?? []) {
      const {box,object,proxy}=entry;
      if(groundOnly&&(proxy||object.userData.kerb||object.userData.airfieldSurface==='obstacle'))continue;
      if(box.max.y<height || box.min.y>startHeight || x<box.min.x || x>box.max.x ||
         z<box.min.z || z>box.max.z) continue;
      if(proxy) {
        if(entry.turned){
          const p=this.local.set(x,box.max.y,z).applyMatrix4(entry.turned.inverse),{min,max}=entry.turned.box;
          if(p.x<min.x||p.x>max.x||p.z<min.z||p.z>max.z)continue;
        }
        if(box.max.y<=startHeight) {
          nearest=object;
          height=box.max.y;normal=null;
        }
      } else if(entry.grid) {
        const hit=entry.grid.drop(x,z,startHeight,this.dropped);
        if(hit&&hit.y>=height){nearest=object;height=hit.y;normal=hit.normal;}
      } else {
        object.raycast(raycaster,hits);
      }
    }
    for(const hit of hits) {
      if(hit.point.y>=height) {
        nearest=hit.object;
        normal=hit.face?hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)):null;
        height=hit.point.y;
      }
    }
    if(!nearest) return {hit:false,surface:'unknown',height:null,point:null};
    return {
      hit:true,
      surface:nearest===this.terrain?field.surface:nearest.userData.airfieldSurface ?? 'obstacle',
      height,
      point:new THREE.Vector3(x,height,z),
      normal:nearest===this.terrain?field.normal:normal ? normal.clone()
                    : new THREE.Vector3(0,1,0),
      object:nearest
    };
  }

  sampleGround(x,z){return this.sample(x,z,250,600,true);}
  sampleWindTerrain(x,z){
    return this.terrain?.userData.sampleTerrain(x,z)??this.sampleGround(x,z);
  }
  // Every solid whose box a sphere of this radius may touch between two places.
  obstacles(start,end,radius){
    const found=new Set(),x0=Math.min(start.x,end.x)-radius,x1=Math.max(start.x,end.x)+radius,z0=Math.min(start.z,end.z)-radius,z1=Math.max(start.z,end.z)+radius,
      low=Math.min(start.y,end.y)-radius,high=Math.max(start.y,end.y)+radius;
    const take=e=>{
      const {min,max}=e.box;
      if((e.proxy||e.object.userData.airfieldSurface==='obstacle'&&!e.object.userData.windsockPole)&&max.y>=low&&min.y<=high&&max.x>=x0&&min.x<=x1&&max.z>=z0&&min.z<=z1)found.add(e);
    };
    this.large.forEach(take);
    for(let i=cell(x0);i<=cell(x1);i++)for(let j=cell(z0);j<=cell(z1);j++){
      // Most of a flight is above every tree and roof of the cell.
      const list=this.cells.get(key(i,j));
      if(list&&list.top>=low)list.forEach(take);
    }
    return found;
  }
  // Swept point against indexed, expanded solid envelopes. Terrain/decks use
  // suspension/airframe contact instead. This detects side strikes at 240 Hz.
  sweepObstacle(start,end,radius=.02,found=this.obstacles(start,end,radius)){
    const sweep=end.clone().sub(start),from=new THREE.Vector3(),delta=new THREE.Vector3();
    let best=null;
    for(const {box:bounds,object,turned} of found){
      const box=turned?.box??bounds;from.copy(start);delta.copy(sweep);
      if(turned){from.applyMatrix4(turned.inverse);delta.copy(end).applyMatrix4(turned.inverse).sub(from);}
      let enter=0,exit=1,axis=null,sign=0;
      for(const k of ['x','y','z']){
        const a=box.min[k]-radius,b=box.max[k]+radius,o=from[k],d=delta[k];
        if(Math.abs(d)<1e-12){if(o<a||o>b){enter=2;break;}continue;}
        const lo=Math.min((a-o)/d,(b-o)/d),hi=Math.max((a-o)/d,(b-o)/d);
        if(lo>enter){enter=lo;axis=k;sign=d>0?-1:1;}
        exit=Math.min(exit,hi);
      }
      if(enter>exit||enter>1||exit<0||best&&enter>=best.t)continue;
      if(!axis){
        let distance=Infinity;
        for(const k of ['x','y','z'])for(const [face,s] of [[box.min[k]-radius,-1],[box.max[k]+radius,1]]){
          const d=Math.abs(from[k]-face);if(d<distance){distance=d;axis=k;sign=s;}
        }
      }
      const normal=new THREE.Vector3();normal[axis]=sign;
      if(delta.dot(normal)>=0)continue;
      if(turned)normal.transformDirection(turned.matrix);
      best={t:enter,normal,point:start.clone().addScaledVector(sweep,enter),object};
    }
    return best;
  }

  nearWindsock(centre,radius){
    const w=this.windsock;
    return !!w&&Math.hypot(centre.x-w.foot.x,centre.z-w.foot.z)<radius+2.1&&centre.y<w.foot.y+w.pole.height+radius;
  }
  // A point on its way from start to end against the round, tapered pole. Skin
  // points are up to 13 cm apart, so the pole is taken a little thicker.
  poleContact(start,end,radius=.05){
    const w=this.windsock;if(!w)return null;
    const {foot,pole}=w,up=end.y-foot.y;
    if(up<-.1||up>pole.height)return null;
    const reach=radius+pole.bottom+(pole.top-pole.bottom)*Math.max(0,up/pole.height);
    const ax=start.x-foot.x,az=start.z-foot.z,dx=end.x-start.x,dz=end.z-start.z,length=dx*dx+dz*dz;
    const t=length>1e-12?Math.max(0,Math.min(1,-(ax*dx+az*dz)/length)):0;
    if(Math.hypot(ax+dx*t,az+dz*t)>=reach)return null;
    // The side it came from, also when this step went right through the middle.
    const from=Math.hypot(ax,az),normal=new THREE.Vector3(from>1e-6?ax/from:1,0,from>1e-6?az/from:0);
    return {normal,depth:Math.max(0,reach-Math.max(from,0)),point:new THREE.Vector3(foot.x+normal.x*reach,end.y,foot.z+normal.z*reach)};
  }
  // The cloth as it hangs right now, as a tapered tube.
  clothShape(){
    const w=this.windsock;
    return w&&[0,1/3,2/3,1].map(t=>({at:w.middle(t,new THREE.Vector3()),radius:w.radius(t)}));
  }
  nearKerb(centre,radius){
    return this.kerbs.some(({box,inverse})=>box.distanceToPoint(this.local.copy(centre).applyMatrix4(inverse))<=radius);
  }
  // Sphere against the raised kerb blocks, in the kerb's own frame because the
  // runway is not aligned with the world axes. `from` is the sphere centre one
  // step earlier; it decides the face that was struck when the centre is inside.
  // Ground samples leave kerbs out, so a wheel meets the face, not a jump in height.
  kerbContact(centre,from,radius){
    for(const {object,box,inverse} of this.kerbs){
      const p=this.local.copy(centre).applyMatrix4(inverse);
      if(p.x<box.min.x-radius||p.x>box.max.x+radius||p.y>box.max.y+radius||
        p.z<box.min.z-radius||p.z>box.max.z+radius||p.y<box.min.y)continue;
      const near=new THREE.Vector3().copy(p).clamp(box.min,box.max),normal=p.clone().sub(near);
      let depth=radius-normal.length();
      if(depth<=0)continue;
      if(normal.lengthSq()<1e-10){
        const q=this.before.copy(from).applyMatrix4(inverse),outside=normal.copy(q).clamp(box.min,box.max).sub(q).negate();
        if(outside.lengthSq()<1e-10)outside.set(0,1,0);
        // Strike the face that was furthest away from the previous centre.
        const axis=['x','y','z'].reduce((a,b)=>Math.abs(outside[b])>Math.abs(outside[a])?b:a),sign=Math.sign(outside[axis]);
        normal.set(0,0,0);normal[axis]=sign;
        near.copy(p);near[axis]=sign>0?box.max[axis]:box.min[axis];
        depth=radius+Math.abs(near[axis]-p[axis]);
      }
      return {normal:normal.normalize().transformDirection(object.matrixWorld),depth,point:near.applyMatrix4(object.matrixWorld),object};
    }
    return null;
  }

  isWater(x,z,startHeight=250) {
    return this.sample(x,z,startHeight).surface==='water';
  }
}
