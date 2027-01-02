import * as THREE from 'three';

// Shared switches of every plant batch. `range` shrinks all detail distances on
// slow graphics hardware. `shadow` is set while the sun map is drawn: shadows of
// single leaves are far finer than its texels, so a light mesh casts them.
export const plantDetail={range:1,shadow:false};

const eye=new THREE.Vector3(),centre=new THREE.Vector3();

// One cell of plants. Cells are tens of metres wide, so choosing one mesh for a
// whole cell drew a thousand distant plants in close-up detail as soon as the
// camera stood inside it. Within `reach` metres of the camera each plant now
// gets the detailed mesh on its own; the others in the same cell get the next.
export class PlantLod extends THREE.LOD {
  constructor(reach){super();this.reach=reach;this.sorted=new THREE.Vector3(Infinity,0,0);this.sortedReach=0;}
  show(level){
    this.levels.forEach((l,i)=>{l.object.visible=i===level;});
    if(this.parts)for(const part of this.parts)part.visible=false;
    this._currentLevel=level;
  }
  update(camera){
    const {levels}=this,last=levels.length-1;
    if(plantDetail.shadow){this.show(Math.min(1,last));return;}
    eye.setFromMatrixPosition(camera.matrixWorld);centre.setFromMatrixPosition(this.matrixWorld);
    const distance=centre.distanceTo(eye),reach=this.reach*plantDetail.range;
    const radius=levels[0].object.boundingSphere?.radius??0;
    if(distance-radius<reach){this.split(reach);return;}
    let level=Math.min(1,last);
    for(let i=2;i<=last;i++){
      const edge=levels[i].distance*plantDetail.range;
      if(distance>=(this._currentLevel>=i?edge*(1-levels[i].hysteresis):edge))level=i;
    }
    this.show(level);
  }
  split(reach){
    const near=this.levels[0].object,next=this.levels[Math.min(1,this.levels.length-1)].object;
    this.parts??=[near,next].map(source=>{
      const mesh=new THREE.InstancedMesh(source.geometry,source.material,near.instanceMatrix.count);
      mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(mesh.count*3),3);
      for(const a of [mesh.instanceMatrix,mesh.instanceColor])a.setUsage(THREE.DynamicDrawUsage);
      mesh.name=source.name;mesh.position.copy(source.position);mesh.receiveShadow=source.receiveShadow;
      mesh.boundingSphere=near.boundingSphere;mesh.userData.plantPart=true;
      this.add(mesh);mesh.updateMatrixWorld(true);
      return mesh;
    });
    if(this.sorted.distanceToSquared(eye)>Math.max(1,reach*.06)**2||this.sortedReach!==reach){
      this.sorted.copy(eye);this.sortedReach=reach;
      const from=near.instanceMatrix.array,tint=near.instanceColor.array,[a,b]=this.parts,limit=reach*reach;
      let m=0,n=0;
      for(let i=0;i<near.instanceMatrix.count;i++){
        const k=i*16,x=from[k+12]-eye.x,y=from[k+13]-eye.y,z=from[k+14]-eye.z;
        const part=x*x+y*y+z*z<limit?a:b,at=part===a?m++:n++;
        const matrix=part.instanceMatrix.array,color=part.instanceColor.array;
        for(let j=0;j<16;j++)matrix[at*16+j]=from[k+j];
        for(let j=0;j<3;j++)color[at*3+j]=tint[i*3+j];
      }
      a.count=m;b.count=n;
      for(const part of this.parts)for(const [attribute,size] of [[part.instanceMatrix,16],[part.instanceColor,3]]){
        attribute.clearUpdateRanges();attribute.addUpdateRange(0,part.count*size);
        attribute.needsUpdate=true;
      }
    }
    for(const {object} of this.levels)object.visible=false;
    for(const part of this.parts)part.visible=part.count>0;
    this._currentLevel=0;
  }
}
