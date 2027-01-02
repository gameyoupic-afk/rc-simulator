import {Vector3} from 'three';
import {COLORS} from './Protocol.js';

const NS='http://www.w3.org/2000/svg',H=32,TAIL=19,R=9,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// Box with its corner at (x,y) and a slanted tail that ends at the origin.
export function outline(w,x,y,flip=false){
  const right=x+w,low=y+H,foot=clamp(flip?.14*w-13:-.14*w,x+R+2,right-R-15);
  return `M${x+R} ${y}H${right-R}Q${right} ${y} ${right} ${y+R}V${low-R}Q${right} ${low} ${right-R} ${low}H${foot+13}L0 0L${foot} ${low}H${x+R}Q${x} ${low} ${x} ${low-R}V${y+R}Q${x} ${y} ${x+R} ${y}Z`;
}
// Places boxes near their aircraft and moves overlapping ones up or aside.
// items: {x,y,w} with the tail point; fills left, top and flip.
export function arrange(items,width){
  for(const b of items){
    b.flip=b.x+.2*b.w>width-8;
    b.left=clamp(b.x-(b.flip?.9:.8)*b.w,6,Math.max(6,width-b.w-6));
    b.flip=b.left+b.w/2>b.x;b.top=b.y-TAIL-H;
  }
  // The lowest stays; whoever is above it makes room upwards.
  const order=[...items].sort((a,b)=>b.y-a.y||a.x-b.x);
  order.forEach((b,i)=>{
    for(let pass=0;pass<i;pass++)for(const a of order.slice(0,i))
      if(b.left<a.left+a.w+4&&a.left<b.left+b.w+4&&b.top<a.top+H+4&&a.top<b.top+H+4)b.top=a.top-H-5;
  });
  for(const b of items)b.top=Math.max(4,b.top);
  return items;
}
const point=new Vector3();
// The text is laid out once. In flight only the position changes.
export class Bubbles {
  constructor(layer){this.layer=layer;this.items=new Map();this.on=true;}
  set(slot,name,mine=false){
    const key=name+'/'+mine,old=this.items.get(slot);
    if(old?.key===key)return old;
    this.remove(slot);
    const make=(tag,attributes,parent)=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attributes))n.setAttribute(k,v);parent?.append(n);return n;};
    const svg=make('svg',{class:'name-bubble',width:1,height:1}),path=make('path',{fill:COLORS[slot],stroke:'#14181D','stroke-width':2.2,'stroke-linejoin':'round'},svg);
    const words=make('g',{},svg),text=make('text',{x:13,y:21.8},words);text.textContent=name;
    this.layer.append(svg);
    const length=text.getComputedTextLength()||name.length*9,item={key,slot,svg,path,words,w:Math.round(length+26+(mine?30:0))};
    if(mine){
      make('rect',{x:length+21,y:7,width:22,height:18,rx:5,fill:'#14181D'},words);
      make('text',{x:length+32,y:20.6,'text-anchor':'middle',class:'mine'},words).textContent='나';
    }
    svg.style.display='none';this.items.set(slot,item);return item;
  }
  remove(slot){this.items.get(slot)?.svg.remove();this.items.delete(slot);}
  clear(){for(const slot of [...this.items.keys()])this.remove(slot);}
  // spots: slot -> {position,height,faint}
  update(spots,camera,width,height){
    const list=[];
    for(const item of this.items.values()){
      const spot=this.on&&spots.get(item.slot);
      let seen=false;
      if(spot){
        point.copy(spot.position);point.y+=spot.height;point.project(camera);
        seen=point.z<1&&Math.abs(point.x)<1.05&&Math.abs(point.y)<1.1;
      }
      if(item.seen!==seen){item.seen=seen;item.svg.style.display=seen?'':'none';}
      if(!seen)continue;
      item.x=(point.x+1)/2*width;item.y=(1-point.y)/2*height-7;
      if(item.faint!==!!spot.faint){item.faint=!!spot.faint;item.svg.classList.toggle('faint',item.faint);}
      list.push(item);
    }
    for(const b of arrange(list,width)){
      b.svg.style.transform=`translate(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px)`;
      const x=Math.round(b.left-b.x),y=Math.round(b.top-b.y),shape=x+'/'+y+'/'+b.flip;
      if(b.shape===shape)continue;
      b.shape=shape;b.path.setAttribute('d',outline(b.w,x,y,b.flip));b.words.setAttribute('transform',`translate(${x} ${y})`);
    }
  }
}
