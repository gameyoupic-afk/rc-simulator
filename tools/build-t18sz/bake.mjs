import {chromium} from 'playwright-core';import {fileURLToPath} from 'node:url';import {readFileSync,writeFileSync} from 'node:fs';
// Step 3a: colour, normals and depth of the cleaned model, seen straight from the front and the back.
const root=fileURLToPath(new URL('../../node_modules/three/',import.meta.url));
const b=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await b.newPage();p.on('pageerror',e=>console.log(e.message));
await p.route('http://x/**',r=>{const u=new URL(r.request().url()).pathname;if(u==='/')return r.fulfill({contentType:'text/html',body:`<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>`});
 return r.fulfill({contentType:u.endsWith('js')?'text/javascript':'application/octet-stream',body:readFileSync(u==='/m.glb'?'bake.glb':root+u.slice(7))});});
await p.goto('http://x/');
const out=await p.evaluate(async()=>{const T=await import('three'),{GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
 const g=(await new GLTFLoader().loadAsync('/m.glb')).scene,s=new T.Scene();s.add(g);let m;g.traverse(o=>{if(o.isMesh)m=o;});const map=m.material.map;map.anisotropy=8;
 const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});r.setSize(1824,2620);const out={};
 for(const [n,d] of [['front',1],['back',-1]]){const c=new T.OrthographicCamera(-.38,.38,1.0876,-.004,-2,2);c.position.set(0,0,0);if(d<0)c.rotation.y=Math.PI;
  for(const [k,mat] of [['color',new T.MeshBasicMaterial({map})],['normal',new T.MeshNormalMaterial()],['depth',new T.ShaderMaterial({vertexShader:'varying float z;void main(){z=position.z;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying float z;void main(){gl_FragColor=vec4(vec3((z+.3)/.6),1.);}'})]]){m.material=mat;r.render(s,c);out[n+'_'+k]=r.domElement.toDataURL('image/png').split(',')[1];}}
 return out;});
for(const [k,v] of Object.entries(out))writeFileSync(k+'.png',Buffer.from(v,'base64'));
await b.close();
