// Builds the *_rigged.glb files from the untouched supplied models.
//   node tools/rig-aircraft.mjs [angel|voodoo|dago|vulcan|corsair]
// The supplied skins are single merged meshes. Cut them along the hinge lines,
// end gaps and gear legs that are visible in the scans, close every cut and give
// each moving piece its own node. At rest the picture is the same as before.
// Hinge positions are read from the scans (about +/-2 mm), not from drawings.
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {readMesh,writeGlb,openBorders} from './seal-voodoo.mjs';

const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const mad=(a,b,t)=>a.map((x,i)=>x+b[i]*t),len=a=>Math.hypot(...a),unit=a=>{const l=len(a)||1;return a.map(x=>x/l);};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
// Kept side is where n.p>=d.
const over=(axis,value,sign=1)=>{const n=[0,0,0];n[axis]=sign;return {n,d:sign*value};};
// Plane through the plan-view line a-b (x,z), kept on the side of `inside`.
function planLine(a,b,inside){
  let n=unit([b[1]-a[1],0,a[0]-b[0]]),d=n[0]*a[0]+n[2]*a[1];
  if(n[0]*inside[0]+n[2]*inside[1]<d){n=n.map(x=>-x);d=-d;}
  return {n,d};
}
// Same for the side view (y,z).
function sideLine(a,b,inside){
  let n=unit([0,b[1]-a[1],a[0]-b[0]]),d=n[1]*a[0]+n[2]*a[1];
  if(n[1]*inside[0]+n[2]*inside[1]<d){n=n.map(x=>-x);d=-d;}
  return {n,d};
}
const mirror=plane=>({...plane,n:[-plane.n[0],plane.n[1],plane.n[2]]}),mirrored=(s,plane)=>s<0?mirror(plane):plane;

// Wing or tail surface. hinge: two plan points, ends: [inner,outer] planes.
function surface(name,control,{hinge,aft,ends,y},right=1){
  const [a,b]=hinge,mid=[(a[0]+b[0])/2,(a[1]+b[1])/2+aft*.01];
  return {name,control,right,y,thickness:1,along:unit([b[0]-a[0],0,b[1]-a[1]]),hinge:planLine(a,b,mid),
    ends:ends.map(e=>typeof e==='number'?over(0,e,Math.sign(mid[0]-e)):planLine(...e,mid))};
}
const flip=p=>[-p[0],p[1]];
const pair=(name,control,spec)=>[
  surface(name+'_R',control,spec),
  surface(name+'_L',control,{...spec,hinge:spec.hinge.map(flip),ends:spec.ends.map(e=>typeof e==='number'?-e:e.map(flip))})];

// The Corsair scan is longer and wider in chord, for its span, than the FMS 1700 mm
// model (1.700 m span, 1.360 m long, .542 m2). All its cuts are measured at 1.4 m span.
// Spanwise and up everything grows by one factor; along the fuselage the wing gets
// its published area and the rest the published length, with a smooth change between.
export const corsairSize=(()=>{
  const up=1.7/1.4,wing=.954*up,ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
  const share=z=>ease((z+.29)/.06)*ease((.21-z)/.06),hub=-.427,tip=-.4742,tail=.7755,N=4000,lo=-.6,step=1.5/N;
  const table=[0];for(let i=0;i<N;i++)table.push(table[i]+share(lo+(i+.5)*step)*step);
  const inWing=z=>{const t=Math.max(0,Math.min(N-1,(z-lo)/step)),i=Math.floor(t);return table[i]+(table[i+1]-table[i])*(t-i);};
  const span=inWing(tail)-inWing(hub),rest=(1.36-(hub-tip)*up-wing*span)/(tail-hub-span);
  const along=z=>rest*(z-inWing(z)+inWing(0))+wing*(inWing(z)-inWing(0));
  return {up,point:([x,y,z])=>[x*up,y*up,along(z)],normal:([x,y,z],p)=>{const s=share(p[2]);return unit([x/up,y/up,z/(rest+(wing-rest)*s)]);}};
})();

const aircraft={
  // Source nose points to +Z, so the right wing of the aircraft is at -X here.
  angel:{source:'aircraft/angel-web.glb',out:'aircraft/angel_rigged.glb',right:-1,parts:[
    surface('Aileron_L','aileron',{hinge:[[.177,.0225],[.5775,.005]],aft:-1,y:[.09,.3],ends:[[[.160,-.037],[.177,.0235]]]}),
    surface('Aileron_R','aileron',{hinge:[[-.1925,.0245],[-.5885,.005]],aft:-1,y:[.09,.3],ends:[[[-.1775,-.037],[-.1925,.0265]]]}),
    surface('Elevator_L','elevator',{hinge:[[.008,-.4945],[.2145,-.4945]],aft:-1,y:[.124,.162],ends:[.0085]}),
    surface('Elevator_R','elevator',{hinge:[[-.0195,-.4945],[-.2255,-.4945]],aft:-1,y:[.124,.162],ends:[-.02]}),
    {name:'Rudder',control:'rudder',thickness:0,along:[0,1,0],y:[.1,1],hinge:sideLine([.12,-.5235],[.291,-.5356],[.2,-.58]),ends:[over(1,.1073)]}
  ],
    steer:[{name:'Tail_Wheel',planes:[over(0,-.022),over(0,.012,-1),over(2,-.518),over(2,-.496,-1),over(1,.0908,-1)],pivot:[-.0052,.0908,-.507],turn:1}]},
  voodoo:{source:'models/voodoo_sealed.glb',out:'models/voodoo_rigged.glb',right:1,parts:[
    ...pair('Flap','flap',{hinge:[[.0667,-.04],[.3,-.0727]],aft:1,y:[.09,.2],ends:[.0628,.3033]}),
    ...pair('Aileron','aileron',{hinge:[[.3033,-.0675],[.52,-.0985]],aft:1,y:[.11,.2],ends:[.3033,.5015]}),
    ...pair('Elevator','elevator',{hinge:[[.0135,.407],[.172,.407]],aft:1,y:[.143,.18],ends:[.0135,.1725]}),
    {name:'Rudder',control:'rudder',thickness:0,along:[0,1,0],y:[.1,1],hinge:sideLine([.1345,.4425],[.31,.4517],[.2,.48]),ends:[]}
  ],gear:[-1,1].map(s=>({name:s<0?'Gear_L':'Gear_R',shells:{lo:[.15,-1,-.272],hi:[.2,.143,-.172]},side:s,
    // The door is a loose shell; strut and wheel are joined to the wing skin just below it.
    planes:[over(0,s*.15,s),over(0,s*.2,-s),over(2,-.272),over(2,-.1795,-1),over(1,.1165,-1)],
    pivot:[s*.18,.128,-.19],wheel:[s*.172,.033,-.235],stow:[-s,0,-.19],lift:.006})),
    // FMS fixes this tail wheel and glues its doors open; only the steering moves.
    steer:[{name:'Tail_Wheel',planes:[over(0,-.012),over(0,.012,-1),over(2,.294),over(2,.326,-1),over(1,.1005,-1)],pivot:[0,.1005,.304],turn:1}]},
  // The same FMS airframe; flap, aileron and elevator gaps are where its own scan has them.
  dago:{source:'models/dago_red_sealed.glb',out:'models/dago_red_rigged.glb',right:1,parts:[
    ...pair('Flap','flap',{hinge:[[.088,-.0465],[.3216,-.0795]],aft:1,y:[.09,.2],ends:[.0879,.3216]}),
    ...pair('Aileron','aileron',{hinge:[[.3216,-.0675],[.5119,-.083]],aft:1,y:[.11,.2],ends:[.3216,.5119]}),
    ...pair('Elevator','elevator',{hinge:[[.0115,.40825],[.187,.4065]],aft:1,y:[.14,.18],ends:[.0115]}),
    {name:'Rudder',control:'rudder',thickness:0,along:[0,1,0],y:[.1,1],hinge:sideLine([.11,.4368],[.305,.4535],[.2,.48]),ends:[]}
  ],gear:[-1,1].map(s=>({name:s<0?'Gear_L':'Gear_R',side:s,
    planes:[over(0,s*.15,s),over(0,s*.2,-s),over(2,-.272),over(2,-.162,-1),over(1,.1165,-1)],
    pivot:[s*.18,.128,-.19],wheel:[s*.1703,.0285,-.235],stow:[-s,0,.02],lift:.006})),
    steer:[{name:'Tail_Wheel',planes:[over(0,-.0185),over(0,.0185,-1),over(2,.286),over(2,.32,-1),over(1,.1024,-1)],pivot:[0,.1024,.2945],turn:1}]},
  vulcan:{source:'models/vulcan_70mm_optimized.glb',out:'models/vulcan_rigged.glb',right:1,
    // The scan carries the stowed wheels 29 mm below their wells. Seat them flush.
    seat:[-1,1].map(s=>({name:s<0?'Stowed_Wheel_L':'Stowed_Wheel_R',hub:[s*.0715,.0898],lift:.029,planes:[over(0,s*.0445,s),over(0,s*.0985,-s),over(2,.063),over(2,.1165,-1),over(1,.0905,-1)]})),
    parts:[
    ...pair('Flap','flap',{hinge:[[.0815,.1826],[.314,.21]],aft:1,y:[.07,.2],ends:[[[.0816,.1817],[.0788,.207]],.3157]}),
    ...pair('Aileron','aileron',{hinge:[[.3365,.2155],[.4866,.2271]],aft:1,y:[.07,.2],ends:[.3365,.4866]}),
    ...pair('Elevator','elevator',{hinge:[[.0519,.539],[.2199,.5816]],aft:1,y:[.14,.1868],ends:[.0497]}),
    {name:'Rudder',control:'rudder',thickness:0,along:[0,1,0],y:[.18,1],hinge:sideLine([.196,.5273],[.39,.5318],[.3,.56]),ends:[over(1,.1868)]}
  ],gear:[
    ...[-1,1].map(s=>({name:s<0?'Gear_L':'Gear_R',side:s,planes:[over(0,s*.161,s),over(0,s*.2,-s),over(2,.044),over(2,.135,-1),over(1,.0965,-1)],
      pivot:[s*.181,.098,.06],wheel:[s*.183,.027,.09],stow:[-s,0,0],lift:.015,hide:true})),
    {name:'Gear_Nose',side:0,planes:[over(0,-.032),over(0,.032,-1),over(2,-.47),over(2,-.38,-1),over(1,.0885,-1)],
      pivot:[0,.095,-.44],wheel:[0,.027,-.412],stow:[0,0,1],lift:.034,hide:true}
  ],
    steer:[{name:'Nose_Wheel',parent:'Gear_Nose',planes:[over(1,.064,-1)],pivot:[0,.064,-.44],turn:-1}],
    // The scan shows the main gear doors open: plates hanging ahead of the strut bay.
    doors:[-1,1].map(s=>({name:s<0?'Gear_Door_L':'Gear_Door_R',from:[s*.1775,.0985,.0725],to:[s*.0845,.0925,.0535],half:.0032,bottom:.074,angle:-88}))},
  // Gull wing: three flap panels a side, each with its own straight hinge.
  corsair:{source:'models/f4u_corsair_sealed.glb',out:'models/f4u_corsair_rigged.glb',right:1,size:corsairSize,hub:[0,.2575,-.427],parts:[
    ...pair('Flap_Root','flap',{hinge:[[.0745,.0818],[.1875,.0828]],aft:1,y:[.15,.235],ends:[.0745,.1877]}),
    ...pair('Flap_Mid','flap',{hinge:[[.188,.0815],[.241,.0760]],aft:1,y:[.144,.205],ends:[.1879,.2421]}),
    // The rockets hang just below the outer panel and stay with the wing.
    ...pair('Flap','flap',{hinge:[[.2435,.0740],[.41,.0408]],aft:1,y:[.148,.235],ends:[.2423,[[.4075,.04],[.413,.095]]]})
      .map(p=>({...p,skip:q=>q[2]<.0625&&q[1]<.150+(Math.abs(q[0])-.25)*.145})),
    ...pair('Aileron','aileron',{hinge:[[.4125,.0400],[.651,.0042]],aft:1,y:[.165,.27],ends:[[[.4077,.04],[.4132,.095]],.6515]}),
    ...pair('Elevator','elevator',{hinge:[[.031,.67],[.24,.67]],aft:1,y:[.272,.325],ends:[[[.0325,.66],[.0185,.742]]]}),
    {name:'Rudder',control:'rudder',thickness:0,along:[0,1,0],y:[.305,1],chord:.14,hinge:sideLine([.325,.5985],[.453,.6065],[.4,.68]),ends:[sideLine([.3262,.6005],[.3352,.715],[.4,.66])]}
  ],gear:[
    // F4U legs swing aft while the wheel turns flat, on top of the leg.
    ...[-1,1].map(s=>({name:s<0?'Gear_L':'Gear_R',side:s,planes:[over(0,s*.185,s),over(0,s*.262,-s),over(2,-.24),sideLine([0,-.124],[.146,-.153],[.05,-.18]),over(1,.1415,-1)],
      pivot:[s*.2155,.1415,-.163],wheel:[s*.2155,.0428,-.1785],stow:[0,0,1],face:1,lift:.0095,hide:true})),
    // The tail leg swings aft into the open bay of the scan (the user's real aircraft
    // retracts it too). Its drag link turns about the rear cross bar and follows.
    {name:'Gear_Tail_Link',side:0,shaped:true,planes:[over(2,.573),over(2,.6505,-1),over(0,-.0058),over(0,.0058,-1),sideLine([.2105,.573],[.2521,.6505],[.28,.6]),sideLine([.2195,.573],[.2611,.6505],[.2,.6])],
      pivot:[0,.2545,.654],wheel:[0,.2145,.572],stow:[0,-.005,-1],lift:0},
    {name:'Gear_Tail',side:0,planes:[over(2,.5391),over(2,.62,-1),over(0,-.0118),over(0,.0118,-1),sideLine([.257,.5495],[.18,.6085],[.2,.55]),over(1,.2575,-1)],
      pivot:[0,.252,.545],wheel:[0,.172,.5935],stow:[0,0,1],lift:0}
  ],
    steer:[{name:'Tail_Wheel',parent:'Gear_Tail',planes:[over(0,-.0135),over(0,.0135,-1),over(2,.555),over(2,.625,-1),over(1,.192,-1)],pivot:[0,.192,.5785],turn:1}],
    doors:[-1,1].flatMap(s=>[['Inner',.140,.1655,.1535,1],['Outer',.2435,.2675,.2555,-1]].map(([n,a,b,x,turn])=>({name:'Gear_Door_'+n+(s<0?'_L':'_R'),
      planes:[over(0,s*a,s),over(0,s*b,-s),over(2,-.0865),over(2,.0575,-1),sideLine([.1405,-.067],[.1475,.055],[0,0])],
      slot:[s*a,s*b,-.0865,.0575],pivot:[s*x,.1478+(turn<0?.0009:0),-.005],axis:unit([0,.085,1]),angle:s*turn*90}))).concat([-1,1].flatMap(s=>{
      // Tail doors and the rods behind them turn as one. Deeper than half the bay:
      // drawn narrower as they close, so that they meet in the middle.
      const hang={pivot:[s*.0166,.2282,.55],axis:unit([-s*.036,.164,1]),angle:-s*90,fit:.8},top=sideLine([.225,.54],[.2455,.6845],[.2,.6]);
      return [{name:'Gear_Door_Tail'+(s<0?'_L':'_R'),planes:[over(2,.4967),over(2,.598,-1),mirrored(s,planLine([.004,.498],[.0098,.56],[.02,.55])),over(0,s*.0235,-s),over(1,.18),top],slot:[s*.0126,s*.0212,.53,.598],...hang},
        {name:'Gear_Door_Tail_Rod'+(s<0?'_L':'_R'),planes:[over(2,.5955),over(2,.6845,-1),mirrored(s,planLine([.009,.598],[.0055,.69],[.02,.65])),over(0,s*.0235,-s),over(1,.195),top],slot:[s*.0122,s*.0178,.598,.616],...hang}];
    }))}
};

// Growable copy of the mesh. New corners keep interpolated paint and normals.
class Skin {
  constructor(mesh){
    this.p=[];this.n=[];this.uv=[];
    for(let i=0;i<mesh.position.length/3;i++)this.add([...mesh.position.subarray(i*3,i*3+3)],[...mesh.normal.subarray(i*3,i*3+3)],[...mesh.uv.subarray(i*2,i*2+2)]);
    this.faces=[...mesh.index];
  }
  add(p,n,uv){this.p.push(p);this.n.push(n);this.uv.push(uv);return this.p.length-1;}
  // Splits faces by one plane. Cut edges run in face order of the kept side.
  split(faces,{n,d}){
    const inside=[],outside=[],edges=[],made=new Map(),h=i=>dot(n,this.p[i])-d,EPS=1e-7;
    const corner=(a,b)=>{
      const [i,j]=a<b?[a,b]:[b,a],k=i+'_'+j;
      if(made.has(k))return made.get(k);
      const t=h(i)/(h(i)-h(j)),mix=q=>q[i].map((x,c)=>x+(q[j][c]-x)*t),v=this.add(mix(this.p),unit(mix(this.n)),mix(this.uv));
      made.set(k,v);return v;
    };
    for(let f=0;f<faces.length;f+=3){
      const t=[faces[f],faces[f+1],faces[f+2]],s=t.map(h).map(x=>x>=-EPS);
      if(s.every(Boolean)){inside.push(...t);continue;}
      if(!s.some(Boolean)){outside.push(...t);continue;}
      const one=s.filter(Boolean).length===1,k=s.indexOf(one),[a,b,c]=[t[k],t[(k+1)%3],t[(k+2)%3]],ab=corner(a,b),ca=corner(a,c);
      (one?inside:outside).push(a,ab,ca);(one?outside:inside).push(ab,b,c,ab,c,ca);
      edges.push(one?[ab,ca]:[ca,ab]);
    }
    return {inside,outside,edges};
  }
  // Keeps the part inside all planes; everything else goes back to the rest.
  take(faces,planes){
    let rest=[],kept=faces;const cuts=[];
    for(const plane of planes){const s=this.split(kept,plane);kept=s.inside;rest=rest.concat(s.outside);cuts.push(s.edges);}
    // Later planes trim the piece again, so drop cut edges that are no longer on it.
    return {kept,rest,cuts:cuts.map((edges,i)=>this.trim(edges,planes.slice(i+1)))};
  }
  trim(edges,planes){
    let list=edges;
    for(const {n,d} of planes){
      const next=[];
      for(const [a,b] of list){
        const ha=dot(n,this.p[a])-d,hb=dot(n,this.p[b])-d;
        if(ha<-1e-7&&hb<-1e-7)continue;
        if(ha>=-1e-7&&hb>=-1e-7){next.push([a,b]);continue;}
        const t=ha/(ha-hb),mix=q=>q[a].map((x,c)=>x+(q[b][c]-x)*t),v=this.add(mix(this.p),unit(mix(this.n)),mix(this.uv));
        next.push(ha<0?[v,b]:[a,v]);
      }
      list=next;
    }
    return list;
  }
  quad(out,a,b,pa,pb,na,nb,outward){ // strip from edge points to offset points
    const v=[this.add(pa[0],na[0],this.uv[a]),this.add(pb[0],nb[0],this.uv[b]),this.add(pb[1],nb[1],this.uv[b]),this.add(pa[1],na[1],this.uv[a])];
    for(const t of [[0,1,2],[0,2,3]]){
      const [x,y,z]=t.map(i=>this.p[v[i]]),c=cross(sub(y,x),sub(z,x));
      if(len(c)<1e-13)continue;
      const turned=dot(c,outward)<0;out.push(v[t[0]],v[t[turned?2:1]],v[t[turned?1:2]]);
    }
  }
}
// Half-way line between the two skins along a cut, robust to horns and holes.
function midline(skin,edges,u,thickness,bins=28){
  const pts=edges.flat().map(i=>[dot(u,skin.p[i]),skin.p[i][thickness]]),lo=Math.min(...pts.map(p=>p[0])),hi=Math.max(...pts.map(p=>p[0]));
  const step=(hi-lo)/bins||1,box=Array.from({length:bins},()=>[Infinity,-Infinity]);
  for(const [a,b] of edges){
    const pa=[dot(u,skin.p[a]),skin.p[a][thickness]],pb=[dot(u,skin.p[b]),skin.p[b][thickness]];
    for(let k=0;k<=8;k++){const t=k/8,x=pa[0]+(pb[0]-pa[0])*t,y=pa[1]+(pb[1]-pa[1])*t,i=Math.max(0,Math.min(bins-1,Math.floor((x-lo)/step)));
      box[i][0]=Math.min(box[i][0],y);box[i][1]=Math.max(box[i][1],y);}
  }
  const full=box.map((b,i)=>({x:lo+(i+.5)*step,m:(b[0]+b[1])/2,h:(b[1]-b[0])/2})).filter(b=>b.h>2e-4);
  const median=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
  const line=full.map((b,i)=>{const near=full.slice(Math.max(0,i-3),i+4);return {x:b.x,m:median(near.map(q=>q.m)),h:median(near.map(q=>q.h))};});
  return x=>{
    if(!line.length)return {m:pts[0]?.[1]??0,h:0};
    let i=line.findIndex(q=>q.x>=x);if(i<=0)return line[i<0?line.length-1:0];
    const a=line[i-1],b=line[i],t=(x-a.x)/(b.x-a.x);return {m:a.m+(b.m-a.m)*t,h:a.h+(b.h-a.h)*t};
  };
}
const moved=(p,axis,value)=>p.map((x,i)=>i===axis?value:x);
// Flat wall from both skins to the half-way line.
function wall(skin,edges,out,line,u,thickness,outward){
  for(const [a,b] of edges){
    const to=i=>moved(skin.p[i],thickness,line(dot(u,skin.p[i])).m);
    skin.quad(out,a,b,[skin.p[a],to(a)],[skin.p[b],to(b)],[outward,outward],[outward,outward],outward);
  }
}
// Round leading edge about the hinge axis, so a deflected surface opens no slot.
function nose(skin,edges,out,line,u,thickness,forward){
  const ring=i=>{
    const p=skin.p[i],q=line(dot(u,p)),c=moved(p,thickness,q.m),r=p[thickness]-q.m,radius=Math.min(Math.abs(r),q.h*1.25);
    return [0,30,60,90].map(deg=>{
      const a=deg*Math.PI/180,normal=mad(moved([0,0,0],thickness,Math.sign(r)*Math.cos(a)),forward,Math.sin(a));
      return {p:deg?mad(moved(c,thickness,q.m+Math.cos(a)*Math.sign(r)*radius),forward,Math.sin(a)*radius):p,n:normal};
    });
  };
  for(const [a,b] of edges){
    const ra=ring(a),rb=ring(b);
    for(let k=0;k<3;k++)skin.quad(out,a,b,[ra[k].p,ra[k+1].p],[rb[k].p,rb[k+1].p],[ra[k].n,ra[k+1].n],[rb[k].n,rb[k+1].n],
      mad(mad(ra[k].n,rb[k].n,1),ra[k+1].n,1));
  }
}
// Separate loops (strut, door) are each closed about their own centre.
function plugs(skin,edges,out,outward){
  const key=i=>skin.p[i].map(x=>Math.round(x*1e5)).join(),parent=new Map(),find=k=>{while(parent.get(k)!==k)k=parent.get(k);return k;};
  for(const e of edges)for(const i of e)if(!parent.has(key(i)))parent.set(key(i),key(i));
  for(const [a,b] of edges)parent.set(find(key(a)),find(key(b)));
  const loops=new Map();
  for(const e of edges){const k=find(key(e[0]));(loops.get(k)??loops.set(k,[]).get(k)).push(e);}
  for(const loop of loops.values()){
    const centre=loop.reduce((s,[a,b])=>mad(mad(s,skin.p[a],.5/loop.length),skin.p[b],.5/loop.length),[0,0,0]);
    for(const [a,b] of loop)skin.quad(out,a,b,[skin.p[a],centre],[skin.p[b],centre],[outward,outward],[outward,outward],outward);
  }
}
function inBand(skin,faces,test){
  const yes=[],no=[];
  for(let i=0;i<faces.length;i+=3){const t=faces.slice(i,i+3);(t.every(k=>test(skin.p[k]))?yes:no).push(...t);}
  return [yes,no];
}
function shells(skin,mesh,box,side){
  const {id}=openBorders(mesh.position,mesh.index),parent=new Map(),find=a=>{
    let r=a;while(parent.has(r)&&parent.get(r)!==r)r=parent.get(r);
    while(parent.has(a)&&a!==r){const next=parent.get(a);parent.set(a,r);a=next;}
    return r;
  };
  for(let i=0;i<mesh.index.length;i+=3)for(const k of [1,2]){const a=find(id[mesh.index[i]]),b=find(id[mesh.index[i+k]]);if(a!==b)parent.set(b,a);}
  const ok=new Map();
  for(const i of mesh.index){const r=find(id[i]),p=skin.p[i],q=[p[0]*side,p[1],p[2]];ok.set(r,(ok.get(r)??true)&&q.every((x,k)=>x>=box.lo[k]&&x<=box.hi[k]));}
  return face=>ok.get(find(id[face]))===true;
}
// Rotation taking the leg to its stowed direction with the wheel lying flat.
function fold({pivot,wheel,stow,side,face=-1}){
  const leg=unit(sub(wheel,pivot)),out=side?[side,0,0]:[1,0,0],a1=unit(mad(out,leg,-dot(out,leg))),b1=side?[0,face,0]:[1,0,0];
  const A=[leg,a1,cross(leg,a1)],B=[unit(stow),b1,cross(unit(stow),b1)];
  const R=[0,1,2].map(r=>[0,1,2].map(c=>A.reduce((s,_,k)=>s+B[k][r]*A[k][c],0)));
  const angle=Math.acos(Math.max(-1,Math.min(1,(R[0][0]+R[1][1]+R[2][2]-1)/2)));
  return {axis:unit([R[2][1]-R[1][2],R[0][2]-R[2][0],R[1][0]-R[0][1]]),angle};
}
export function build(spec,source){
  const mesh=readMesh(source),skin=new Skin(mesh),pieces=[];let body=skin.faces;
  for(const door of spec.doors??[]){
    if(door.planes){
      const s=skin.take(body,door.planes),top=s.cuts.at(-1);body=s.rest;
      plugs(skin,top,s.kept,[0,1,0]);
      // A plain strip closes the slot that the door root leaves in the wing.
      if(door.slot){
        const [xa,xb,za,zb]=door.slot,{n,d}=door.planes.at(-1),on=(x,z)=>[x,(d-n[0]*x-n[2]*z)/n[1]+.0004,z],mid=on((xa+xb)/2,(za+zb)/2),far=i=>len(sub(skin.p[i],mid)),v=top.flat().reduce((a,b)=>far(b)<far(a)?b:a),down=[0,-1,0];
        skin.quad(body,v,v,[on(xa,za),on(xa,zb)],[on(xb,za),on(xb,zb)],[down,down],[down,down],down);
      }
      pieces.push({name:door.name,faces:s.kept,origin:door.pivot,extras:{door:{axis:door.axis,angle:door.angle*Math.PI/180,...(door.fit?{fit:door.fit}:{})}}});
      continue;
    }
    const line=sub(door.to,door.from),across=unit([line[2],0,-line[0]]),along=unit([line[0],0,line[2]]),mid=dot(across,door.from);
    // Top plane holds the hinge line and the chord direction, kept side below it.
    let up=unit(cross(line,across));if(up[1]<0)up=up.map(x=>-x);
    const down=up.map(x=>-x);
    const s=skin.take(body,[{n:across,d:mid-door.half},{n:across.map(x=>-x),d:-mid-door.half},{n:along,d:dot(along,door.from)},
      {n:along.map(x=>-x),d:-dot(along,door.to)},over(1,door.bottom),{n:down,d:dot(down,door.from)}]);
    body=s.rest;plugs(skin,s.cuts[5],s.kept,up);plugs(skin,s.cuts[5],body,down);
    let axis=unit(line);if(axis[0]<0)axis=axis.map(x=>-x);
    pieces.push({name:door.name,faces:s.kept,origin:door.from,extras:{door:{axis,angle:door.angle*Math.PI/180}}});
  }
  for(const gear of spec.gear??[]){
    let kept=[];
    if(gear.shells){
      const member=shells(skin,mesh,gear.shells,gear.side),rest=[];
      for(let i=0;i<body.length;i+=3)(body[i]<mesh.position.length/3&&member(body[i])?kept:rest).push(...body.slice(i,i+3));
      body=rest;
    }
    const s=skin.take(body,gear.planes),top=s.cuts.at(-1);body=s.rest;
    plugs(skin,top,s.kept,[0,1,0]);plugs(skin,top,body,[0,-1,0]);kept=kept.concat(s.kept);
    // The leg keeps its shape when the aircraft is brought to size.
    const {axis,angle}=fold(gear);
    pieces.push({name:gear.name,faces:kept,origin:gear.pivot,extras:{gear:{axis,angle,lift:gear.lift,hide:!!gear.hide}},shaped:gear.shaped});
  }
  for(const seat of spec.seat??[]){
    const s=skin.take(body,seat.planes),map=new Map();
    // Leftover hub rim inside the wheel outline.
    body=inBand(skin,s.rest,p=>Math.hypot(p[0]-seat.hub[0],p[2]-seat.hub[1])<.013&&p[1]<.11)[1];
    const kept=s.kept.map(i=>{if(!map.has(i))map.set(i,skin.add(mad(skin.p[i],[0,1,0],seat.lift),skin.n[i],skin.uv[i]));return map.get(i);});
    // The stowed wheel belongs to the retracted gear only. With the leg down its
    // shape, a little deeper and in the black of the tyre tread, reads as the well.
    const tread=pieces.find(p=>p.name==='Gear_R').faces.reduce((a,b)=>skin.p[b][1]<skin.p[a][1]?b:a),dark=new Map();
    body=body.concat(kept.map(i=>{if(!dark.has(i))dark.set(i,skin.add(mad(skin.p[i],[0,1,0],.0006),skin.n[i],skin.uv[tread]));return dark.get(i);}));
    pieces.push({name:seat.name,faces:kept,origin:[0,0,0],extras:{stowed:true}});
  }
  for(const wheel of spec.steer??[]){
    const owner=pieces.find(p=>p.name===wheel.parent),s=skin.take(owner?.faces??body,wheel.planes),top=s.cuts.at(-1);
    plugs(skin,top,s.kept,[0,1,0]);plugs(skin,top,s.rest,[0,-1,0]);
    if(owner)owner.faces=s.rest;else body=s.rest;
    pieces.push({name:wheel.name,faces:s.kept,origin:wheel.pivot,parent:wheel.parent,extras:{steer:wheel.turn}});
  }
  for(const part of spec.parts){
    const [near,far]=inBand(skin,body,p=>p[1]>=part.y[0]&&p[1]<=part.y[1]&&!part.skip?.(p));
    // The last plane only keeps surfaces farther aft out of the cut.
    const chord={n:part.hinge.n.map(x=>-x),d:-(part.hinge.d+(part.chord??.085))};
    const s=skin.take(near,[part.hinge,...part.ends,chord]),faces=s.kept.slice();body=[...far,...s.rest];
    const u=part.along,line=midline(skin,s.cuts[0],u,part.thickness),forward=part.hinge.n.map(x=>-x);
    nose(skin,s.cuts[0],faces,line,u,part.thickness,forward);wall(skin,s.cuts[0],body,line,u,part.thickness,part.hinge.n);
    part.ends.forEach((end,i)=>{
      const edges=s.cuts[i+1];if(!edges.length)return;
      const v=unit(cross(end.n,part.thickness?[0,1,0]:[1,0,0])),mid=midline(skin,edges,v,part.thickness,12);
      wall(skin,edges,faces,mid,v,part.thickness,end.n.map(x=>-x));wall(skin,edges,body,mid,v,part.thickness,end.n);
    });
    // Straight hinge axis through the half-way line near both ends.
    // Where the scan already has an open slot, use the front edge of the piece.
    let rim=s.cuts[0].flat();
    if(rim.length<40)rim=[...new Set(s.kept)].filter(i=>dot(part.hinge.n,skin.p[i])-part.hinge.d<.006);
    
    const height=s.cuts[0].length<20?()=>rim.reduce((t,i)=>t+skin.p[i][part.thickness],0)/rim.length:x=>line(x).m;
    const list=rim.sort((a,b)=>dot(u,skin.p[a])-dot(u,skin.p[b])),pick=f=>{const p=skin.p[list[Math.floor((list.length-1)*f)]];return moved(p,part.thickness,height(dot(u,p)));};
    const a=pick(.06),b=pick(.94);let axis=unit(sub(b,a));
    // Rudder axis points up; others point to the right wing of the aircraft.
    if(part.control==='rudder'?axis[1]<0:axis[0]*spec.right<0)axis=axis.map(x=>-x);
    const side=part.name.endsWith('_R')?1:part.name.endsWith('_L')?-1:0;
    pieces.push({name:part.name,faces,origin:a,extras:{control:part.control,side,axis}});
  }
  const pack=(name,faces,origin=[0,0,0])=>{
    const used=[...new Set(faces)].sort((a,b)=>a-b),map=new Map(used.map((v,i)=>[v,i]));
    const pos=new Float32Array(used.length*3),nor=new Float32Array(used.length*3),uv=new Float32Array(used.length*2);
    used.forEach((v,i)=>{pos.set(sub(skin.p[v],origin),i*3);nor.set(skin.n[v],i*3);uv.set(skin.uv[v],i*2);});
    return {name,pos,nor,uv,index:new Uint32Array(faces.map(v=>map.get(v)))};
  };
  const {json}=mesh,rootName=json.nodes.find(n=>n.mesh===0).name,others=json.nodes.filter(n=>n.mesh>0);
  // Wheels, legs and rotor only grow, so that they stay round; the skin also changes proportion.
  const resize=(s,origin,rigid)=>{
    const {size}=spec;if(!size)return s;
    const at=rigid?null:size.point(origin);
    for(let i=0;i<s.pos.length;i+=3){
      const p=[...s.pos.subarray(i,i+3)],full=mad(p,origin,1);
      s.pos.set(rigid?p.map(v=>v*size.up):sub(size.point(full),at),i);
      if(!rigid)s.nor.set(size.normal([...s.nor.subarray(i,i+3)],full),i);
    }
    return s;
  };
  const skins=[resize(pack(rootName,body),[0,0,0]),...pieces.map(p=>resize(pack(p.name,p.faces,p.origin),p.origin,!p.shaped&&!!(p.extras.gear||p.extras.steer))),...others.map(n=>{
    const m=readMesh(source,n.mesh),s={name:n.name,pos:Float32Array.from(m.position),nor:m.normal,uv:m.uv,index:Uint32Array.from(m.index)};
    if(!spec.size)return s;
    const to=spec.size.point(spec.hub);
    for(let i=0;i<s.pos.length;i++)s.pos[i]=(s.pos[i]-spec.hub[i%3])*spec.size.up+to[i%3];
    return s;})];
  if(spec.size)for(const p of pieces){
    const turned=p.extras.control?p.extras:p.extras.door;
    if(turned)turned.axis=unit(sub(spec.size.point(mad(p.origin,turned.axis,.05)),spec.size.point(p.origin)));
    p.sized=spec.size.point(p.origin);
  }
  // A part that hangs on a leg keeps its place on it.
  if(spec.size)for(const p of pieces.filter(p=>p.parent)){
    const leg=pieces.find(q=>q.name===p.parent);p.sized=sub(p.origin,leg.origin).map((v,i)=>v*spec.size.up+leg.sized[i]);
  }
  if(spec.size)for(const p of pieces)p.origin=p.sized;
  const held=p=>pieces.find(q=>q.name===p.parent),own=p=>pieces.flatMap((q,i)=>q.parent===p.name?[i+1]:[]);
  const nodes=[{name:rootName,mesh:0,children:skins.slice(1).map((_,i)=>i+1).filter(i=>!pieces[i-1]?.parent)},
    ...pieces.map((p,i)=>({name:p.name,mesh:i+1,translation:held(p)?sub(p.origin,held(p).origin):p.origin,extras:p.extras,
      ...(own(p).length?{children:own(p)}:{})})),
    ...others.map((n,i)=>({name:n.name,mesh:pieces.length+1+i}))];
  for(const s of skins)console.log(s.name,s.index.length/3);
  return writeGlb(mesh,skins,nodes,'tools/rig-aircraft.mjs');
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const at=p=>new URL('../assets/'+p,import.meta.url);
  const only=process.argv.slice(2);
  for(const [id,spec] of Object.entries(aircraft))if(!only.length||only.includes(id))writeFileSync(at(spec.out),build(spec,readFileSync(at(spec.source))));
}
