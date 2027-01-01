// Bake the repeating turf tile from modelled blades: node tools/bake-ground.mjs
// Needs Chromium (CHROME_PATH). Output: assets/terrain/ground_turf_{diff,nor}.jpg
import {chromium} from 'playwright-core';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage();
page.on('pageerror',e=>{console.error(e);process.exitCode=1;});
await page.route('http://bake.test/**',route=>{
  const name=new URL(route.request().url()).pathname.slice(1),file=resolve(root,name);
  if(!name)return route.fulfill({contentType:'text/html',body:'<script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.min.js"}}</script>'});
  return existsSync(file)?route.fulfill({body:readFileSync(file),contentType:'text/javascript'}):route.fulfill({status:404});
});
await page.goto('http://bake.test/');
const images=await page.evaluate(async()=>{
  const THREE=await import('three');
  const {rng}=await import('/src/airfields/SagotRiLayout.js');
  const {TURF_M:M}=await import('/src/environment/GroundDetail.js');
  const out=1024,ss=2,r=rng(90211);
  const renderer=new THREE.WebGLRenderer({preserveDrawingBuffer:true});
  renderer.setSize(out*ss,out*ss,false);
  // Periodic value noise in metres; n must divide the tile evenly.
  const lattice=n=>{const v=Float32Array.from({length:n*n},()=>r());return(x,z)=>{
    const a=(x/M+1)%1*n,b=(z/M+1)%1*n,i=Math.floor(a),j=Math.floor(b),s=t=>t*t*(3-2*t),f=s(a-i),g=s(b-j);
    const at=(p,q)=>v[(q%n)*n+p%n];
    return (at(i,j)*(1-f)+at(i+1,j)*f)*(1-g)+(at(i,j+1)*(1-f)+at(i+1,j+1)*f)*g;};};
  const clump=lattice(7),tone=lattice(5),fine=lattice(23);
  const pos=[],col=[],idx=[],c=new THREE.Color(),straw=new THREE.Color();
  const greens=[0x5d7030,0x6c7c38,0x4f6429,0x7c8442,0x667338],dries=[0xb09a62,0x9a824c,0xc2ad78,0x8c7444];
  function blade(x,z,len,width,angle,bend,height,color,flat){
    const k=pos.length/3,n=5;
    for(let i=0;i<=n;i++){
      const t=i/n,a=angle+bend*t,px=x+Math.cos(a)*len*t,pz=z+Math.sin(a)*len*t;
      const w=width*(1-t**2.2)*.5+.0002,y=height*(flat?.25+.1*t:Math.sin(Math.min(1,t*1.15)*Math.PI*.62));
      // Roots sit in the shade of the sward.
      const ao=.16+.84*Math.min(1,y/.085),mid=.86+.28*t;
      for(const side of [-1,1]){
        pos.push(px-Math.sin(a)*w*side,y+side*w*.5,pz+Math.cos(a)*w*side);
        const l=ao*mid*(side<0?.9:1.08);col.push(color.r*l,color.g*l,color.b*l);
      }
      if(i<n){const q=k+2*i;idx.push(q,q+1,q+2,q+1,q+3,q+2);}
    }
  }
  const wrap=(x,z,draw)=>{for(const dx of [-M,0,M])for(const dz of [-M,0,M]){
    const a=x+dx,b=z+dz;if(a>-.3&&a<M+.3&&b>-.3&&b<M+.3)draw(a,b);}};
  for(let i=0;i<52000;i++){
    const x=r()*M,z=r()*M,cover=clump(x,z)*.7+fine(x,z)*.3;
    if(r()>.18+1.25*cover)continue;
    const dry=r()<.13+.45*(1-tone(x,z))**2,len=(.035+.085*r())*(.6+.8*cover);
    c.setHex((dry?dries:greens)[Math.floor(r()*(dry?4:5))]).multiplyScalar(.72+.5*r());
    const args=[len,.0022+.0034*r(),r()*6.283,(r()-.5)*1.6,.018+.085*r()*cover+.02,c.clone(),false];
    wrap(x,z,(a,b)=>blade(a,b,...args));
  }
  // Loose straw lies on top in the thin places.
  for(let i=0;i<2600;i++){
    const x=r()*M,z=r()*M;if(clump(x,z)>.62&&r()<.7)continue;
    straw.setHex(dries[Math.floor(r()*4)]).multiplyScalar(.7+.45*r());
    const args=[.04+.13*r(),.0018+.002*r(),r()*6.283,(r()-.5)*.7,.07,straw.clone(),true];
    wrap(x,z,(a,b)=>blade(a,b,...args));
  }
  // Broad leaves of plantain and clover.
  for(let i=0;i<210;i++){
    const x=r()*M,z=r()*M,n=3+Math.floor(r()*4),a0=r()*6.283;
    c.setHex([0x5c7a35,0x4d6b2c,0x6a8040][Math.floor(r()*3)]).multiplyScalar(.8+.35*r());
    for(let j=0;j<n;j++){const args=[.022+.03*r(),.012+.012*r(),a0+j*6.283/n,(r()-.5)*.5,.06+.03*r(),c.clone(),false];
      wrap(x,z,(a,b)=>blade(a,b,...args));}
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  g.setIndex(idx);g.computeVertexNormals();
  // Crumbly soil below, displaced so that it also has a normal.
  const N=420,soil=new THREE.PlaneGeometry(M,M,N,N);soil.rotateX(-Math.PI/2);soil.translate(M/2,0,M/2);
  const sp=soil.attributes.position,sc=[],grit=lattice(210),crumb=lattice(70);
  for(let i=0;i<sp.count;i++){
    const x=sp.getX(i)%M,z=sp.getZ(i)%M,h=grit(x,z)*.5+crumb(x,z)*.5;
    sp.setY(i,h*.011-.006);
    c.setHex(0x5f4c33).lerp(straw.setHex(0x8d7650),fine(x,z)).multiplyScalar(.30+.62*h);sc.push(c.r,c.g,c.b);
  }
  soil.setAttribute('color',new THREE.Float32BufferAttribute(sc,3));soil.computeVertexNormals();
  const scene=new THREE.Scene(),cam=new THREE.OrthographicCamera(-M/2,M/2,M/2,-M/2,.1,4);
  cam.position.set(M/2,2,M/2);cam.up.set(0,0,-1);cam.lookAt(M/2,0,M/2);
  const meshes=[g,soil].map(x=>{const m=new THREE.Mesh(x);m.frustumCulled=false;scene.add(m);return m;});
  const shot=(material,quality)=>{
    for(const m of meshes)m.material=material;
    renderer.render(scene,cam);
    const small=document.createElement('canvas');small.width=small.height=out;
    const ctx=small.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(renderer.domElement,0,0,out,out);
    return small.toDataURL('image/jpeg',quality);
  };
  const diff=shot(new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}),.86);
  renderer.outputColorSpace=THREE.LinearSRGBColorSpace;
  // View space of a top-down camera equals tangent space of the tile.
  const nor=shot(new THREE.MeshNormalMaterial({side:THREE.DoubleSide}),.86);
  return {diff,nor};
});
for(const [name,url] of Object.entries(images)){
  const data=Buffer.from(url.split(',')[1],'base64');
  writeFileSync(resolve(root,'assets/terrain/ground_turf_'+name+'.jpg'),data);console.log(name,data.length);
}
await browser.close();
