import {BufferAttribute,BufferGeometry,Matrix4,Vector3} from 'three';

// Parts cut out of an aircraft mesh. They are all made before the flight, so
// that the frame of an impact only has to move them into the scene.
export const directions=[];
for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)if(x||y||z)directions.push(new Vector3(x,y,z));

// The modelled pose: gear down and controls centred. Returns the way back.
export function restPose(aircraft){
  const posed=[];
  aircraft.levels[0].object.traverse(node=>{
    const {rest}=node.userData;if(!rest)return;
    posed.push([node,node.position.clone(),node.quaternion.clone()]);
    node.position.copy(rest.position);node.quaternion.copy(rest.quaternion);
  });
  aircraft.updateWorldMatrix(true,true);
  return ()=>{
    for(const [node,position,quaternion] of posed){node.position.copy(position);node.quaternion.copy(quaternion);}
    aircraft.updateWorldMatrix(true,true);
  };
}
export const toBody=(aircraft,mesh)=>new Matrix4().copy(aircraft.matrixWorld).invert().multiply(mesh.matrixWorld);

// Triangles grouped by what `name` calls the place of their centre in the body.
export function sortTriangles(geometry,matrix,name){
  const position=geometry.attributes.position,source=geometry.index?.array,e=matrix.elements;
  const count=source?.length??position.count,body=new Float32Array(position.count*3),parts=new Map(),v=new Vector3();
  for(let i=0;i<position.count;i++)v.fromBufferAttribute(position,i).applyMatrix4(matrix).toArray(body,i*3);
  for(let i=0;i<count;i+=3){
    const a=source?source[i]:i,b=source?source[i+1]:i+1,c=source?source[i+2]:i+2;
    const id=name((body[a*3]+body[b*3]+body[c*3])/3,(body[a*3+1]+body[b*3+1]+body[c*3+1])/3,(body[a*3+2]+body[b*3+2]+body[c*3+2])/3);
    let faces=parts.get(id);if(!faces)parts.set(id,faces=[]);
    faces.push(a,b,c);
  }
  const Type=source?.constructor??Uint32Array;
  for(const [id,faces] of parts)parts.set(id,Type.from(faces));
  return parts;
}
// A geometry over some triangles that shares every vertex buffer. Its
// outermost vertices, in mesh space, serve as contact points.
export function cut(geometry,faces){
  const piece=new BufferGeometry(),position=geometry.attributes.position;
  for(const [name,attribute] of Object.entries(geometry.attributes))piece.setAttribute(name,attribute);
  piece.setIndex(new BufferAttribute(faces.slice(),1));
  const best=new Float64Array(directions.length).fill(-Infinity),at=new Uint32Array(directions.length),v=new Vector3();
  const used=[...new Set(faces)];
  for(const index of used){
    v.fromBufferAttribute(position,index);
    for(let k=0;k<directions.length;k++){const dot=v.dot(directions[k]);if(dot>best[k]){best[k]=dot;at[k]=index;}}
  }
  piece.userData.samples=Array.from(at,i=>new Vector3().fromBufferAttribute(position,i));
  // Otherwise three.js measures all vertices of the aircraft on the first draw.
  const sphere=piece.boundingSphere=geometry.boundingSphere?.clone()??(geometry.computeBoundingSphere(),geometry.boundingSphere.clone());
  sphere.center.set(0,0,0);for(const s of piece.userData.samples)sphere.center.addScaledVector(s,1/directions.length);
  sphere.radius=0;for(const index of used)sphere.radius=Math.max(sphere.radius,v.fromBufferAttribute(position,index).distanceTo(sphere.center));
  return piece;
}
// Only the index belongs to the piece; the vertices are the aircraft's.
export function discard(piece){piece.attributes={};piece.dispose();}
