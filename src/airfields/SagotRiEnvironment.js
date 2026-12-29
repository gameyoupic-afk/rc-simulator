import * as THREE from 'three';

// Sagot-ri local scene layers. Map anchors are digitized from the supplied annotated
// orthophoto; dimensions come from the 2026-12-29 survey report. Zone extents are
// photo interpretations, not survey-grade polygons.
export const SAGOT_MAP_CALIBRATION = Object.freeze({ originX: 595, originY: 571, metresPerDisplayPixel: 0.75 });
const MAP = SAGOT_MAP_CALIBRATION;
const p = (x, y) => ({ x: (x - MAP.originX) * MAP.metresPerDisplayPixel, z: (MAP.originY - y) * MAP.metresPerDisplayPixel });
const zoneAnchors = {
  1:[518,569],2:[568,516],3:[622,454],4:[466,604],5:[537,678],6:[635,600],7:[663,648],8:[760,461],9:[900,340],10:[779,620],11:[836,710],12:[524,932],13:[490,887],14:[1016,603],15:[447,496],16:[432,434],17:[281,295],18:[276,562],19:[94,635],20:[283,620],21:[205,669],22:[345,663],23:[303,780],24:[434,835],25:[200,899],26:[667,330],27:[588,344],28:[766,142],29:[927,168],30:[1017,257],31:[497,387],32:[497,218],33:[552,34],34:[1045,883],35:[800,1022],36:[1105,635],37:[865,264]
};
const mat=(color,roughness=1)=>new THREE.MeshStandardMaterial({color,roughness});
const reedMaterial=mat(0x8b8750);
reedMaterial.onBeforeCompile=(shader)=>{
 shader.uniforms.uReedTime={value:0};shader.uniforms.uReedWind={value:new THREE.Vector2(1,0)};shader.uniforms.uReedStrength={value:.025};
 shader.vertexShader='uniform float uReedTime; uniform vec2 uReedWind; uniform float uReedStrength;\n'+shader.vertexShader;
 shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n transformed.x += uReedWind.x * sin(uReedTime + position.x * 1.7 + position.z) * uReedStrength * max(transformed.y, 0.0);\n transformed.z += uReedWind.y * sin(uReedTime + position.x * 1.7 + position.z) * uReedStrength * max(transformed.y, 0.0);');
 reedMaterial.userData.reedShader=shader;
};
reedMaterial.customProgramCacheKey=()=> 'sagot-reed-wind-v1';
const M={grass:mat(0x687b4d),wet:mat(0x536d4b),reed:reedMaterial,soil:mat(0x9b805c),fill:mat(0xb5a17b),road:mat(0x4a4e4d),concrete:mat(0x92938a),water:new THREE.MeshStandardMaterial({color:0x587d78,roughness:0.28}),field:mat(0x87915a),rice:mat(0x82945a),forest:mat(0x284a32),tree:mat(0x466b43),trunk:mat(0x594a36),building:mat(0xb6b2a1),white:mat(0xe2e0d5),blue:mat(0x477e91)};
function flat(parent,pts,material,y=-0.09,name='land patch'){
 const s=new THREE.Shape();pts.forEach((v,i)=>{const q=p(v[0],v[1]);if(!i)s.moveTo(q.x,q.z);else s.lineTo(q.x,q.z)});s.closePath();
 const m=new THREE.Mesh(new THREE.ShapeGeometry(s),material);m.rotation.x=-Math.PI/2;m.position.y=y;m.name=name;m.userData.airfieldSurface=material===M.water?'water':'wetland';m.receiveShadow=true;parent.add(m);return m;
}
function rect(parent,cx,cy,w,d,material,y=-0.07,name='zone'){
 const q=p(cx,cy),m=new THREE.Mesh(new THREE.PlaneGeometry(w,d),material);m.rotation.x=-Math.PI/2;m.position.set(q.x,y,-q.z);m.name=name;m.userData.airfieldSurface=material===M.water?'water':material===M.road?'road':material===M.concrete?'concrete':'ground';m.receiveShadow=true;parent.add(m);return m;
}
function ribbon(parent,pixels,width,material,y=0.015,name='road'){
 const pts=pixels.map(v=>p(v[0],v[1])),v=[],idx=[];
 for(let i=0;i<pts.length;i++){const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)],dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz)||1,ox=-dz/l*width/2,oz=dx/l*width/2;v.push(pts[i].x+ox,y,-(pts[i].z+oz),pts[i].x-ox,y,-(pts[i].z-oz));if(i<pts.length-1){const k=i*2;idx.push(k,k+1,k+2,k+1,k+3,k+2)}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setIndex(idx);g.computeVertexNormals();const m=new THREE.Mesh(g,material);m.name=name;m.userData.airfieldSurface=material===M.water?'water':material===M.road?'road':'ground';m.receiveShadow=true;parent.add(m);return m;
}
function rng(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296}}
function reeds(parent){
 // Reported zone 4 is a narrow riverside shrub strip; zone 7 is the long low reed/grass strip.
 const beds=[[466,604,38,140,420],[663,648,55,350,760],[760,461,250,100,420]];
 const geo=new THREE.CylinderGeometry(.018,.028,2,5),dummy=new THREE.Object3D();
 beds.forEach((b,j)=>{const q=p(b[0],b[1]),rand=rng(100+j),mesh=new THREE.InstancedMesh(geo,M.reed,b[4]);for(let i=0;i<b[4];i++){const h=.75+rand()*.65;dummy.position.set(q.x+(rand()-.5)*b[2],h/2-.08,-q.z+(rand()-.5)*b[3]);dummy.rotation.set((rand()-.5)*.08,rand()*Math.PI*2,(rand()-.5)*.08);dummy.scale.set(.7+rand()*.6,h/2,.7+rand()*.6);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix)}mesh.instanceMatrix.needsUpdate=true;mesh.castShadow=true;parent.add(mesh)});
}
function smallTrees(parent){
 const groups=[[520,650,18,24,8],[555,700,20,28,10],[605,575,24,22,10],[650,625,22,26,10],[675,760,24,30,12],[735,420,26,22,10],[820,480,22,20,8],[875,315,22,18,8]],rand=rng(515),d=new THREE.Object3D(),tg=new THREE.CylinderGeometry(.08,.12,1,5),cg=new THREE.IcosahedronGeometry(.55,0);
 for(const g of groups){const q=p(g[0],g[1]),tr=new THREE.InstancedMesh(tg,M.trunk,g[4]),cr=new THREE.InstancedMesh(cg,M.tree,g[4]);for(let i=0;i<g[4];i++){const x=q.x+(rand()-.5)*g[2],z=-q.z+(rand()-.5)*g[3],h=.7+rand()*.55;d.position.set(x,h/2,z);d.scale.set(.7,h,.7);d.updateMatrix();tr.setMatrixAt(i,d.matrix);d.position.set(x,h+.25,z);d.scale.set(.55+rand()*.25,.55+rand()*.3,.55+rand()*.25);d.updateMatrix();cr.setMatrixAt(i,d.matrix)}tr.instanceMatrix.needsUpdate=true;cr.instanceMatrix.needsUpdate=true;parent.add(tr,cr)}
}
function hillHeightAt(x,z){
 const center=p(281,295),dx=(x-center.x)/350,dz=(z+center.z)/300,r=Math.hypot(dx,dz);
 if(r>=1)return 0;
 return 25*(1+Math.cos(Math.PI*r));
}
function riverbankTrees(parent){
 const groups=[[779,620,90,70,70],[490,887,85,65,65],[1016,603,55,45,42]],rand=rng(1414),d=new THREE.Object3D();
 const trunkGeo=new THREE.CylinderGeometry(.08,.14,4,6),crownGeo=new THREE.IcosahedronGeometry(1.1,1);
 for(const g of groups){
  const q=p(g[0],g[1]),tr=new THREE.InstancedMesh(trunkGeo,M.trunk,g[4]),cr=new THREE.InstancedMesh(crownGeo,M.tree,g[4]);
  for(let i=0;i<g[4];i++){
   const x=q.x+(rand()-.5)*g[2],z=-q.z+(rand()-.5)*g[3],h=3+rand()*2;
   d.position.set(x,h/2,z);d.scale.set(.65,h/4,.65);d.rotation.y=rand()*Math.PI*2;d.updateMatrix();tr.setMatrixAt(i,d.matrix);
   d.position.set(x,h+.1,z);d.scale.set(1.1+rand()*.6,1.1+rand()*.5,1.1+rand()*.6);d.updateMatrix();cr.setMatrixAt(i,d.matrix);
  }
  tr.instanceMatrix.needsUpdate=true;cr.instanceMatrix.needsUpdate=true;tr.castShadow=true;cr.castShadow=true;parent.add(tr,cr);
 }
}
function forest(parent){
 const q=p(281,295),n=1250,rand=rng(17017),tg=new THREE.CylinderGeometry(.12,.2,12,6),cg=new THREE.ConeGeometry(3.2,8,7),tr=new THREE.InstancedMesh(tg,M.trunk,n),cr=new THREE.InstancedMesh(cg,M.forest,n),o=new THREE.Object3D();
 for(let i=0;i<n;i++){const x=q.x+(rand()-.5)*700,z=-q.z+(rand()-.5)*600,h=9+rand()*6,base=hillHeightAt(x,z);o.position.set(x,base+h/2,z);o.scale.setScalar(.7+rand()*.65);o.scale.y=h/12;o.updateMatrix();tr.setMatrixAt(i,o.matrix);o.position.set(x,base+h+2,z);o.scale.set(.8+rand()*.5,.9+rand()*.5,.8+rand()*.5);o.rotation.y=rand()*Math.PI*2;o.updateMatrix();cr.setMatrixAt(i,o.matrix)}
 tr.instanceMatrix.needsUpdate=true;cr.instanceMatrix.needsUpdate=true;parent.add(tr,cr);
}
function buildings(parent){
 const add=(cx,cy,w,d,h,color=0xb6b2a1)=>{const q=p(cx,cy),body=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(color));body.position.set(q.x,h/2-.05,-q.z);body.castShadow=true;parent.add(body);const roof=new THREE.Mesh(new THREE.BoxGeometry(w+.5,.35,d+.5),M.white);roof.position.set(q.x,h+.1,-q.z);parent.add(roof)};
 // Approximate residential footprints, retaining the surveyed cluster locations.
 [[18,8,5,190,150],[19,9,4,180,140],[31,5,5,95,80]].forEach(([z,count,h,areaW,areaD])=>{const [cx,cy]=zoneAnchors[z];for(let i=0;i<count;i++){const col=i%3,row=Math.floor(i/3),cols=3,rows=Math.ceil(count/3);add(cx+(col-(cols-1)/2)*areaW/cols,cy+(row-(rows-1)/2)*areaD/rows,6+(i%2),7,h)}});
 add(865,264,110,45,13,0xd8cfb5);add(845,292,45,30,7,0xe6e4da);
 const q=p(890,240);for(let i=0;i<3;i++){const t=new THREE.Mesh(new THREE.CylinderGeometry(7.5,7.5,10,20),M.white);t.position.set(q.x+i*18,5,-q.z-10);parent.add(t)}
 const pipe=new THREE.Mesh(new THREE.BoxGeometry(70,1.1,3),M.blue);pipe.position.set(q.x+12,2,-q.z+18);parent.add(pipe);
 const c=p(552,34);for(let i=0;i<30;i++){const van=new THREE.Mesh(new THREE.BoxGeometry(3,2.7,8),M.white);van.position.set(c.x+(i%10-4.5)*9,1.35,-c.z+(Math.floor(i/10)-1)*11);parent.add(van)}
 add(530,20,22,11,4);add(575,20,19,9,4);
}
function fields(parent){
 // Dimensions and surface classes below follow the numbered-zone survey report.
 // Zone 1 was explicitly identified as exposed soil in the source imagery.
 [[518,569,110,85,M.soil],[568,516,85,80,M.wet],[622,454,130,120,M.field],[447,496,240,68,M.rice],[432,434,45,50,M.soil],[537,678,40,60,M.water],[635,600,300,100,M.water],[663,648,55,350,M.wet],[760,461,250,100,M.wet],[900,340,110,75,M.water],[283,620,50,30,M.water],[345,663,200,150,M.field],[303,780,95,80,M.field],[434,835,95,80,M.field],[200,899,95,80,M.field],[667,330,250,280,M.fill],[766,142,250,220,M.wet],[1017,257,200,120,M.soil],[1045,883,350,300,M.field],[800,1022,400,300,M.wet]].forEach(a=>rect(parent,a[0],a[1],a[2],a[3],a[4],-.045,'mapped land-use zone'));
 // Zone 8 has two exposed sand bars; zone 9 has a small central island.
 rect(parent,720,442,38,12,M.fill,-.018,'zone 8 sandbar');rect(parent,795,480,32,10,M.fill,-.018,'zone 8 sandbar');
 rect(parent,900,340,50,25,M.field,-.012,'zone 9 central island');
 const c=p(360,815);for(let i=0;i<4;i++)for(let j=0;j<3;j++){const m=new THREE.Mesh(new THREE.PlaneGeometry(95,80),i%2?M.field:M.soil);m.rotation.x=-Math.PI/2;m.position.set(c.x+(i-1.5)*104,-.035,-c.z+(j-1)*88);parent.add(m)}
 ribbon(parent,[[235,735],[330,805],[435,885]],8,M.fill,.01,'field dirt lane');
 const fish=p(1105,635);for(let i=0;i<3;i++){const m=new THREE.Mesh(new THREE.PlaneGeometry(50,15),M.water);m.rotation.x=-Math.PI/2;m.position.set(fish.x+(i-1)*18,-.035,-fish.z);parent.add(m)}
}
function waterRoads(parent){
 flat(parent,[[770,520],[830,530],[885,590],[900,675],[850,770],[780,860],[700,960],[625,1040],[535,1080],[470,1050],[520,970],[590,890],[655,810],[710,730],[740,640]],M.water,-.12,'main river channel');
 flat(parent,[[710,505],[765,515],[740,650],[680,760],[590,900],[520,970],[480,950],[560,840],[635,730],[680,620]],M.wet,-.08,'north riverbank wetland');
 flat(parent,[[900,560],[950,590],[920,720],[850,850],[760,980],[700,1020],[675,990],[770,870],[840,740]],M.wet,-.08,'south riverbank wetland');
 ribbon(parent,[[571,913],[754,742],[937,571]],1.5,M.water,-.11,'small drainage ditch 15m south-east of runway');
 ribbon(parent,[[72,1379],[300,1182],[527,986],[754,742],[981,545],[1208,348],[1436,105]],21,M.concrete,.015,'parallel south-east arterial embankment road');
 ribbon(parent,[[100,714],[268,568],[436,400],[604,254],[772,86]],9.5,M.road,.02,'north-west village-side road');
 ribbon(parent,[[94,635],[180,660],[280,680],[428,726],[540,835],[650,950]],9,M.road,.02,'south-west crossing road and village connection');
 ribbon(parent,[[700,300],[735,260],[770,215],[800,170]],8,M.road,.02,'north access road');
 // Bridge dimensions are report-derived, while this centre point remains an
 // approximate placement from the annotated aerial image (not a surveyed endpoint).
 // The report distinguishes 325 m overall length, 240 m deck and about 150 m
 // over water. The remaining deck and approaches are shown as land-side spans.
 const mid=p(640,820), bridge=new THREE.Group();
 bridge.name='Namyang river bridge (approximate placement)';
 bridge.position.set(mid.x,0,-mid.z);
 bridge.rotation.y=THREE.MathUtils.degToRad(44.8); // 88.2° to runway axis
 bridge.userData={source:'survey report dimensions; aerial-photo placement estimate',overallLengthM:325,deckLengthM:240,waterSpanM:150,widthM:9.75,runwayCrossingAngleDeg:88.2,positionConfidence:'approximate'};
 const makeSpan=(length,localZ,name,height=4.8)=>{
   const span=new THREE.Mesh(new THREE.BoxGeometry(9.75,.9,length),M.concrete);
   span.position.set(0,height,localZ);span.name=name;span.castShadow=true;span.receiveShadow=true;bridge.add(span);
 };
 // 240 m deck: 45 m land-side deck + 150 m reported water span + 45 m deck.
 makeSpan(45,-97.5,'bridge deck approach span');
 makeSpan(150,0,'bridge deck over-water span');
 makeSpan(45,97.5,'bridge deck approach span');
 // The report's 325 m overall length leaves 42.5 m of approach at each end.
 makeSpan(42.5,-141.25,'bridge land approach');
 makeSpan(42.5,141.25,'bridge land approach');
 for(const side of [-1,1]){
   const rail=new THREE.Mesh(new THREE.BoxGeometry(.22,.8,240),M.white);
   rail.position.set(side*4.75,5.5,0);rail.name='bridge deck guardrail';bridge.add(rail);
 }
 parent.add(bridge);
}
function terrain(parent){
 const ground=new THREE.Mesh(new THREE.CircleGeometry(800,128),M.grass);ground.rotation.x=-Math.PI/2;ground.position.y=-.16;ground.receiveShadow=true;ground.name='800m radius base terrain';ground.userData.airfieldSurface='grass';parent.add(ground);
 // Survey report gives a 700 x 600 m wooded hill, about 50 m above the plain.
 // A cosine falloff is only a provisional shape interpolation until DEM data is imported.
 const center=p(281,295),segments=72,positions=[],indices=[];
 for(let j=0;j<=segments;j++)for(let i=0;i<=segments;i++){
   const x=(i/segments-.5)*700,z=(j/segments-.5)*600,wx=center.x+x,wz=-center.z+z;
   positions.push(wx,hillHeightAt(wx,wz),wz);
   if(i<segments&&j<segments){const a=j*(segments+1)+i,b=a+1,d=a+segments+1,e=d+1;indices.push(a,d,b,b,d,e)}
 }
 const hg=new THREE.BufferGeometry();hg.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));hg.setIndex(indices);hg.computeVertexNormals();
 const hill=new THREE.Mesh(hg,M.forest);hill.name='Zone 17 provisional 50m hill relief';hill.userData.airfieldSurface='grass';hill.receiveShadow=true;parent.add(hill);
 ribbon(parent,[[430,920],[540,810],[650,700],[760,590],[870,470]],5,M.wet,.2,'levee berm');
}
export function createSagotRiEnvironment(scene){
 const root=new THREE.Group();root.name='Sagot-ri environment layers';scene.add(root);
 terrain(root);waterRoads(root);fields(root);reeds(root);smallTrees(root);riverbankTrees(root);forest(root);buildings(root);
 return root;
}
export const SAGOT_ZONE_ANCHORS=zoneAnchors;

// Update the shared reed shader once per frame; no per-instance matrix uploads.
export function updateSagotVegetationWind(timeSeconds, wind = {}) {
 const shader=M.reed.userData.reedShader;
 if(!shader)return;
 const direction=THREE.MathUtils.degToRad(Number.isFinite(wind.directionDeg)?wind.directionDeg:235);
 const speed=THREE.MathUtils.clamp(Number.isFinite(wind.speedMps)?wind.speedMps:2.5,0,8);
 shader.uniforms.uReedTime.value=timeSeconds*1.7;
 shader.uniforms.uReedWind.value.set(Math.sin(direction),Math.cos(direction));
 shader.uniforms.uReedStrength.value=.008+speed*.004;
}
