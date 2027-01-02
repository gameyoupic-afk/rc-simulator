import * as THREE from 'three';

// Coffee, skewer and sleeve are built here; only the hands come from a file.
// Lengths in metres, y along the cup or the stick, +z towards the forearm.
const paint=(w,h,draw)=>{const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);return c;};
function texture(canvas,colour=true){
  const t=new THREE.CanvasTexture(canvas);t.anisotropy=8;if(colour)t.colorSpace=THREE.SRGBColorSpace;return t;
}
export function random(seed){return ()=>{seed=seed*16807%2147483647;return seed/2147483647;};}

export const CUP={height:.094,rim:.0438,foot:.0309,surface:.037};
export function cup(){
  const group=new THREE.Group(),h=CUP.height,print=paint(1024,512,(g,w,hh)=>{
    g.fillStyle='#f4f1ea';g.fillRect(0,0,w,hh);
    g.fillStyle='#234a86';g.fillRect(0,hh*.86,w,hh*.055);g.fillStyle='#6baadd';g.fillRect(0,hh*.925,w,hh*.02);
    for(const x of [.25,.75]){
      g.save();g.translate(w*x,hh*.215);g.textAlign='center';
      g.fillStyle='#152945';g.font='800 50px "Arial Rounded MT Bold",Arial,sans-serif';g.fillText('Bluesky RC',0,0);
      ['#91cef3','#6baadd','#4869b2','#152945'].forEach((c,i)=>{g.fillStyle=c;g.fillRect(-112+i*58,20,48,24);});
      g.restore();
    }
    // The glued seam of a paper cup.
    g.fillStyle='#0000000d';g.fillRect(w*.985,0,5,hh);
  });
  const paper=new THREE.MeshStandardMaterial({map:texture(print),roughness:.62,side:THREE.DoubleSide});
  const side=new THREE.CylinderGeometry(CUP.rim,CUP.foot,h,72,1,true),wall=new THREE.Mesh(side,paper);
  wall.rotation.y=1.16;
  const white=new THREE.MeshStandardMaterial({color:0xf4f1ea,roughness:.55,side:THREE.BackSide});
  const lining=new THREE.Mesh(new THREE.CylinderGeometry(CUP.rim-.0008,CUP.foot,h,72,1,true),white);
  const rim=new THREE.Mesh(new THREE.TorusGeometry(CUP.rim,.0016,10,80),new THREE.MeshStandardMaterial({color:0xf7f4ee,roughness:.5}));
  rim.rotation.x=Math.PI/2;rim.position.y=h/2;
  const foot=new THREE.Mesh(new THREE.CircleGeometry(CUP.foot,48),new THREE.MeshStandardMaterial({color:0xe4e0d8,roughness:.8}));
  foot.rotation.x=Math.PI/2;foot.position.y=-h/2+.003;
  // Milk coffee: paler at the edge, with a few swirls of foam and tiny bubbles.
  const drink=paint(512,512,(g,w)=>{
    const r=random(7),c=w/2,fill=g.createRadialGradient(c,c,0,c,c,c);
    fill.addColorStop(0,'#4f2c15');fill.addColorStop(.72,'#5c361c');fill.addColorStop(.93,'#80532f');fill.addColorStop(1,'#b08252');
    g.fillStyle=fill;g.fillRect(0,0,w,w);g.lineCap='round';
    for(let i=0;i<46;i++){
      const a=r()*7,d=c*(.12+.75*r());g.strokeStyle=`rgba(206,158,106,${.02+.05*r()})`;g.lineWidth=14+34*r();
      g.beginPath();g.arc(c+14*(r()-.5),c+14*(r()-.5),d,a,a+.5+1.6*r());g.stroke();
    }
    for(let i=0;i<150;i++){
      const a=r()*7,d=c*(.86+.11*r()),s=1.2+3.4*r()**2;g.strokeStyle=`rgba(240,214,176,${.35+.4*r()})`;g.lineWidth=1.1;
      g.beginPath();g.arc(c+d*Math.cos(a),c+d*Math.sin(a),s,0,7);g.stroke();
    }
  });
  const level=new THREE.Mesh(new THREE.CircleGeometry(CUP.rim-.0022,64),new THREE.MeshStandardMaterial({map:texture(drink),roughness:.16,envMapIntensity:1.5}));
  level.rotation.x=-Math.PI/2;level.position.y=CUP.surface;
  group.add(wall,lining,rim,foot,level);
  group.userData={level,source:new THREE.Vector3(0,CUP.surface,0),spread:.03};
  return group;
}

// Fish cake: one flat sheet folded to and fro on the stick.
export const ODEN={from:.055,folds:6,pitch:.0168,reach:.0165,width:.036,thick:.0074};
export function sheetPath(t,{from,pitch,reach}=ODEN){
  const a=t*2*Math.PI;
  return [reach*Math.sin(a)*(1+.07*Math.sin(3.1*t)),from+pitch*t-.0027*Math.sin(2*a)];
}
// Bites come off the top: `folds` of the sheet are left.
export function fishCake(folds){
  const steps=Math.max(6,Math.round(folds*40)),ring=20,position=[],colour=[],index=[],normal=new THREE.Vector2();
  const pale=new THREE.Color(0xe6b670),brown=new THREE.Color(0x9a5a22),inside=new THREE.Color(0xf3dfb9),c=new THREE.Color();
  for(let i=0;i<=steps;i++){
    const t=folds*i/steps,[x,y]=sheetPath(t),[x2,y2]=sheetPath(t+.002);
    normal.set(y-y2,x2-x).normalize();
    const edge=Math.min(1,Math.min(i,steps-i)/3),round=Math.sqrt(1-(1-edge)**2*.75);
    for(let k=0;k<ring;k++){
      const a=k/ring*2*Math.PI,sx=Math.sign(Math.cos(a))*Math.abs(Math.cos(a))**.5,sy=Math.sign(Math.sin(a))*Math.abs(Math.sin(a))**.6;
      const wave=1+.06*Math.sin(t*9+2)+.035*Math.sin(t*23),w=ODEN.width/2*wave*sx*(.9+.1*round),h=ODEN.thick/2*sy*round*(1+.16*Math.sin(t*17+6*sx));
      position.push(x+normal.x*h,y+normal.y*h+.0012*Math.sin(t*6+sx*3),w);
      // Fried skin is darkest on the outside of the folds.
      const fold=Math.abs(x)/ODEN.reach,blotch=.5+.25*Math.sin(t*31+sx*7)+.25*Math.sin(t*13-sx*11);
      c.copy(pale).lerp(brown,Math.min(1,.16+.42*fold**4+.3*blotch*Math.abs(sy)));
      if(Math.abs(sy)<.35)c.lerp(inside,.45);
      colour.push(c.r,c.g,c.b);
      if(i<steps){const p=i*ring+k,q=i*ring+(k+1)%ring;index.push(p,p+ring,q,q,p+ring,q+ring);}
    }
  }
  for(const [at,flip] of [[0,false],[steps*ring,true]]){
    const centre=position.length/3;let x=0,y=0,z=0;
    for(let k=0;k<ring;k++){x+=position[3*(at+k)]/ring;y+=position[3*(at+k)+1]/ring;z+=position[3*(at+k)+2]/ring;}
    position.push(x,y,z);colour.push(inside.r,inside.g,inside.b);
    for(let k=0;k<ring;k++){const p=at+k,q=at+(k+1)%ring;index.push(...(flip?[centre,q,p]:[centre,p,q]));}
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colour,3));
  g.setIndex(index);g.computeVertexNormals();return g;
}
export function skewer(){
  const group=new THREE.Group(),top=ODEN.from+ODEN.folds*ODEN.pitch+.012,length=top+.115;
  const grain=paint(64,512,(g,w,h)=>{
    const r=random(3);g.fillStyle='#d9b87f';g.fillRect(0,0,w,h);
    for(let i=0;i<70;i++){g.fillStyle=`rgba(${r()>.5?'120,80,35':'255,236,190'},${.06+.12*r()})`;g.fillRect(r()*w,0,1+2*r(),h);}
  });
  const stick=new THREE.Mesh(new THREE.CylinderGeometry(.0012,.0024,length,12),new THREE.MeshStandardMaterial({map:texture(grain),roughness:.7}));
  stick.position.y=top-length/2;
  // Fresh out of the broth: wet and shiny.
  const skin=new THREE.MeshPhysicalMaterial({vertexColors:true,roughness:.5,clearcoat:.75,clearcoatRoughness:.22,side:THREE.DoubleSide});
  const cakes=[6,4.4,2.8,1.3].map(n=>fishCake(n)),cake=new THREE.Mesh(cakes[0],skin);
  // Turned so that the folds show from where it is held.
  cake.rotation.y=-.95;
  group.add(stick,cake);
  group.userData={cake,cakes,source:new THREE.Vector3(0,ODEN.from+.04,0),spread:.02};
  return group;
}

// Knit V stitches as a height field; the same picture tints the yarn.
export function knit(){
  const size=128,c=paint(size,size,(g,w,h)=>{
    g.fillStyle='#1c1c1c';g.fillRect(0,0,w,h);g.lineCap='round';
    const cell=w/4;
    for(let y=-1;y<5;y++)for(let x=0;x<4;x++)for(const s of [-1,1])for(const [width,grey] of [[13,90],[9,160],[4.5,225]]){
      g.strokeStyle=`rgb(${grey},${grey},${grey})`;g.lineWidth=width;
      g.beginPath();g.moveTo((x+.5)*cell+s*cell*.36,y*cell);g.lineTo((x+.5)*cell+s*cell*.1,y*cell+cell*.86);g.stroke();
    }
  });
  const t=texture(c,false);t.wrapS=t.wrapT=THREE.RepeatWrapping;return t;
}
// Glove wool. The pattern sits on the relaxed hand, so it bends with the fingers.
export function wool(stitches){
  const m=new THREE.MeshStandardMaterial({color:0x454d57,roughness:.95});
  m.onBeforeCompile=shader=>{
    shader.uniforms.stitches={value:stitches};
    shader.vertexShader='attribute vec3 _rest;varying vec3 vRest;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRest=_rest;');
    shader.fragmentShader=`uniform sampler2D stitches;varying vec3 vRest;
float yarn(vec3 p,vec3 w){p*=62.;return texture2D(stitches,p.zy).r*w.x+texture2D(stitches,p.xy).r*w.z;}
`+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
  vec3 restNormal=abs(normalize(cross(dFdx(vRest),dFdy(vRest))));
  vec2 share=pow(restNormal.xz+.02,vec2(5.));vec3 side=vec3(share.x,0.,share.y)/(share.x+share.y);
  float yarnHere=yarn(vRest,side);
  vec3 alongX=dFdx(-vViewPosition),alongY=dFdy(-vViewPosition);
  vec3 r1=cross(alongY,normal),r2=cross(normal,alongX);float area=dot(alongX,r1);
  float hx=yarn(vRest+dFdx(vRest),side)-yarnHere,hy=yarn(vRest+dFdy(vRest),side)-yarnHere;
  normal=normalize(abs(area)*normal-sign(area)*.0011*(hx*r1+hy*r2));
  diffuseColor.rgb*=.5+.85*yarnHere;`);
  };
  return m;
}
// Padded jacket sleeve with its knitted cuff, from the wrist towards the viewer.
export function sleeve(wrist){
  const group=new THREE.Group();
  const tube=(from,to,rows,radius,colours,material)=>{
    const around=192,position=[],uv=[],index=[];
    for(let i=0;i<=rows;i++)for(let k=0;k<=around;k++){
      const s=i/rows,a=k/around*2*Math.PI,r=radius(s,a);
      position.push(.92*r*Math.cos(a),r*1.08*Math.sin(a),from+(to-from)*s);uv.push(k/around*colours[0],s*colours[1]);
      if(i<rows&&k<around){const p=i*(around+1)+k;index.push(p,p+1,p+around+1,p+1,p+around+2,p+around+1);}
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(index);g.computeVertexNormals();
    return new THREE.Mesh(g,material);
  };
  const ribs=tube(-.02,.02,12,(s,a)=>.0315+.0012*Math.cos(a*32)+.0016*Math.sin(Math.PI*s)-.004*Math.max(0,1-s*5)**2,[36,1],
    new THREE.MeshStandardMaterial({color:0x4a525c,roughness:.95,side:THREE.DoubleSide}));
  const weave=paint(256,256,(g,w)=>{const r=random(11);g.fillStyle='#808080';g.fillRect(0,0,w,w);
    for(let i=0;i<9000;i++){const v=90+r()*90|0;g.fillStyle=`rgba(${v},${v},${v},.5)`;g.fillRect(r()*w,r()*w,1+r()*3,1);}});
  const grain=texture(weave,false);grain.wrapS=grain.wrapT=THREE.RepeatWrapping;
  const cloth=new THREE.MeshStandardMaterial({color:0x4b4d3a,roughness:.72,bumpMap:grain,bumpScale:.6,side:THREE.DoubleSide});
  const puff=s=>Math.abs(Math.sin(Math.PI*(s*5.2+.02)))**.55;
  const arm=tube(-.004,.34,110,(s,a)=>{
    const crease=.0011*Math.sin(a*9+s*40)+.0013*Math.sin(a*5-s*71)+.0008*Math.sin(a*17+s*23);
    return .0335+.02*s+.0065*puff(s)+crease*(1.6-puff(s))-(s<.02?.004*(1-s/.02):0);
  },[5,7],cloth);
  group.add(ribs,arm);group.position.copy(wrist);return group;
}
