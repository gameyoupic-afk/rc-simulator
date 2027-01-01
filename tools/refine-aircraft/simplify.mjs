// node simplify.mjs in.bin out.bin target error : attribute-aware reduction that keeps UV seams closed
import {readFileSync,writeFileSync} from 'node:fs';import {MeshoptSimplifier as S} from 'meshoptimizer';await S.ready;S.useExperimentalFeatures=true;
const [a,b,target,error]=process.argv.slice(2),f=readFileSync(a),buf=f.buffer.slice(f.byteOffset,f.byteOffset+f.length),[nv,ni]=new Uint32Array(buf,0,2);
const pos=new Float32Array(buf,8,nv*3),att=new Float32Array(buf,8+nv*12,nv*5),idx=new Uint32Array(buf,8+nv*32,ni);
const [out,e]=S.simplifyWithAttributes(idx,pos,3,att,5,[.25,.25,.25,.6,.6],null,+target*3,+error,[]);
console.log('triangles',ni/3,'to',out.length/3,'error mm',e*S.getScale(pos,3)*1000);writeFileSync(b,out);
