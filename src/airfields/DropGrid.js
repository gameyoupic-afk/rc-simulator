import {DoubleSide,BackSide,Vector3} from 'three';

// Answers "what lies straight below this point" for one static mesh. A general
// raycast tests every triangle, which is far too slow for a hundred contact
// points of an aircraft 240 times a second.
export class DropGrid {
  static fits(mesh){
    const g=mesh.geometry,range=g.drawRange;
    return !mesh.isInstancedMesh&&!mesh.isSkinnedMesh&&!Array.isArray(mesh.material)&&!g.morphAttributes.position&&
      range.start===0&&range.count===Infinity&&!Object.hasOwn(mesh,'raycast');
  }
  constructor(mesh){
    const {geometry,matrixWorld,material}=mesh,position=geometry.attributes.position,index=geometry.index?.array,count=index?.length??position.count;
    const a=new Vector3(),b=new Vector3(),c=new Vector3(),n=new Vector3(),faces=[];
    const flip=matrixWorld.determinant()<0?-1:1;
    for(let i=0;i<count;i+=3){
      const at=(v,k)=>v.fromBufferAttribute(position,index?index[i+k]:i+k).applyMatrix4(matrixWorld);
      at(a,0);at(b,1);at(c,2);
      n.crossVectors(b.clone().sub(a),c.clone().sub(a));
      // Seen from above, like a ray that points down.
      const up=n.y*flip;
      if(Math.abs(n.y)<1e-12||material.side!==DoubleSide&&(material.side===BackSide?up>0:up<0))continue;
      // Like the face normal of a raycast, which also follows the winding.
      const normal=n.clone().multiplyScalar(flip).normalize();
      faces.push({ax:a.x,ay:a.y,az:a.z,bx:b.x,bz:b.z,cx:c.x,cz:c.z,gx:-n.x/n.y,gz:-n.z/n.y,area:(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x),normal});
    }
    this.minX=this.minZ=Infinity;let maxX=-Infinity,maxZ=-Infinity;
    for(const f of faces){
      this.minX=Math.min(this.minX,f.ax,f.bx,f.cx);maxX=Math.max(maxX,f.ax,f.bx,f.cx);
      this.minZ=Math.min(this.minZ,f.az,f.bz,f.cz);maxZ=Math.max(maxZ,f.az,f.bz,f.cz);
    }
    this.side=Math.max(1,Math.min(64,Math.ceil(Math.sqrt(faces.length))));
    this.dx=Math.max(1e-6,(maxX-this.minX)/this.side);this.dz=Math.max(1e-6,(maxZ-this.minZ)/this.side);
    this.cells=Array.from({length:this.side**2},()=>[]);
    const column=(v,min,d)=>Math.max(0,Math.min(this.side-1,Math.floor((v-min)/d)));
    for(const f of faces){
      const x1=column(Math.max(f.ax,f.bx,f.cx)+1e-6,this.minX,this.dx),z1=column(Math.max(f.az,f.bz,f.cz)+1e-6,this.minZ,this.dz);
      for(let x=column(Math.min(f.ax,f.bx,f.cx)-1e-6,this.minX,this.dx);x<=x1;x++)
        for(let z=column(Math.min(f.az,f.bz,f.cz)-1e-6,this.minZ,this.dz);z<=z1;z++)this.cells[z*this.side+x].push(f);
    }
  }
  // Highest face under the point and not above `top`; null when there is none.
  drop(x,z,top,hit){
    const i=Math.min(this.side-1,Math.floor((x-this.minX)/this.dx)),j=Math.min(this.side-1,Math.floor((z-this.minZ)/this.dz));
    if(!(i>=0&&j>=0))return null;
    let found=null;
    for(const f of this.cells[j*this.side+i]){
      const u=((x-f.ax)*(f.cz-f.az)-(z-f.az)*(f.cx-f.ax))/f.area,v=((f.bx-f.ax)*(z-f.az)-(f.bz-f.az)*(x-f.ax))/f.area;
      if(u<-1e-9||v<-1e-9||u+v>1+1e-9)continue;
      const y=f.ay+(x-f.ax)*f.gx+(z-f.az)*f.gz;
      if(y<=top&&(!found||y>hit.y)){hit.y=y;hit.normal=f.normal;found=hit;}
    }
    return found;
  }
}
