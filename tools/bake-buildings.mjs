// Generate neutral, repeating wall and roof pictures: node tools/bake-buildings.mjs
// Replace any of them with a site photograph in assets/buildings/materials.json.
import {chromium} from 'playwright-core';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']});
const page=await browser.newPage();
const images=await page.evaluate(()=>{
  const n=1024;let seed=8191;
  const r=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const ease=t=>t*t*(3-2*t);
  const noise=(a,b)=>{const v=Float32Array.from({length:a*b},r);return (x,y)=>{
    const u=x/n*a,w=y/n*b,i=Math.floor(u)%a,j=Math.floor(w)%b,f=ease(u%1),g=ease(w%1),I=(i+1)%a,J=(j+1)%b;
    return (v[j*a+i]*(1-f)+v[j*a+I]*f)*(1-g)+(v[J*a+i]*(1-f)+v[J*a+I]*f)*g;};};
  const blotch=noise(6,6),mid=noise(31,31),fine=noise(256,256),grit=noise(512,512),streak=noise(150,3),stain=noise(40,2);
  const out={};
  function picture(name,shade,height,depth){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=n;const ctx=canvas.getContext('2d');
    const img=ctx.createImageData(n,n),h=height&&new Float32Array(n*n);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const c=shade(x,y),k=(y*n+x)*4,warm=blotch(x,y)-.5;
      img.data[k]=255*c*(1+.025*warm);img.data[k+1]=255*c;img.data[k+2]=255*c*(1-.045*warm);img.data[k+3]=255;
      if(h)h[y*n+x]=height(x,y);
    }
    ctx.putImageData(img,0,0);out[name+'_diff']=canvas.toDataURL('image/jpeg',.86);
    if(!h)return;
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const dx=(h[y*n+(x+1)%n]-h[y*n+(x+n-1)%n])*depth,dy=(h[(y+1)%n*n+x]-h[(y+n-1)%n*n+x])*depth;
      const l=Math.hypot(dx,dy,1),k=(y*n+x)*4;
      img.data[k]=127.5-127.5*dx/l;img.data[k+1]=127.5+127.5*dy/l;img.data[k+2]=127.5+127.5/l;
    }
    ctx.putImageData(img,0,0);out[name+'_nor']=canvas.toDataURL('image/jpeg',.88);
  }
  const grime=(x,y)=>.10*Math.max(0,streak(x,y)-.45)+.13*Math.max(0,stain(x,y)-.55);
  picture('plaster',(x,y)=>.84+.07*(blotch(x,y)-.5)+.07*(mid(x,y)-.5)+.08*(grit(x,y)-.5)-1.1*grime(x,y));
  picture('concrete',(x,y)=>.72+.20*(blotch(x,y)-.5)+.17*(mid(x,y)-.5)+.14*(grit(x,y)-.5)+.08*(fine(x,y)-.5)-.5*grime(x,y));
  // Pressed metal tile: rounded courses every 30 cm, pans every 20 cm.
  const row=n/10,pan=n/15;
  const tileHeight=(x,y)=>{const v=(y%row)/row,u=(x%pan)/pan;return .55*v+.45*Math.pow(Math.abs(Math.sin(Math.PI*u)),.7);};
  picture('tile',(x,y)=>{const v=(y%row)/row,u=(x%pan)/pan;
    return (.86+.09*(blotch(x,y)-.5)+.09*(mid(x,y)-.5)+.06*(grit(x,y)-.5))*(1-.42*Math.exp(-v*11))*(.80+.20*Math.pow(Math.sin(Math.PI*u),.5))-.5*grime(x,y);},tileHeight,26);
  // Trapezoidal sheet, 25 cm pitch, one lap joint in each repeat.
  const pitch=n/16,rib=(x)=>{const u=(x%pitch)/pitch;return Math.min(1,Math.max(0,Math.min(u,.42-u)/.09));};
  picture('cladding',(x,y)=>.86+.05*(blotch(x,y)-.5)+.04*(mid(x,y)-.5)+.03*(grit(x,y)-.5)-.07*(1-rib(x))-.9*grime(x,y)-(y<5?.22:0),(x,y)=>rib(x),7);
  return out;
});
for(const [name,url] of Object.entries(images)){
  const data=Buffer.from(url.split(',')[1],'base64');
  writeFileSync(resolve(import.meta.dirname,'../assets/buildings',name+'.jpg'),data);console.log(name,data.length);
}
await browser.close();
