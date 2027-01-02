import {Vector3} from 'three';
import {COLORS} from './Protocol.js';

const NS='http://www.w3.org/2000/svg',H=24,TAIL=7,LONGEST=14,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// Square box with its corner at (x,y) and a short tail towards the origin, where the
// aircraft is. It only falls short of it when the box had to make room.
export function outline(w,x,y,flip=false){
  const right=x+w,low=y+H,reach=Math.min(1,LONGEST/Math.max(1,-low)),foot=clamp(flip?0:-8,x+3,right-11);
  return `M${x} ${y}H${right}V${low}H${foot+8}L${Math.round((foot+4)*(1-reach))} ${Math.round(low*(1-reach))}L${foot} ${low}H${x}Z`;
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
  constructor(layer){this.layer=layer;this.items=new Map();}
  set(slot,name){
    const old=this.items.get(slot);
    if(old?.name===name)return old;
    this.remove(slot);
    const make=(tag,attributes,parent)=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attributes))n.setAttribute(k,v);parent?.append(n);return n;};
    const svg=make('svg',{class:'name-bubble',width:1,height:1}),path=make('path',{fill:COLORS[slot],stroke:'#14181D','stroke-width':1.5,'stroke-miterlimit':3},svg);
    const words=make('g',{},svg),text=make('text',{x:9,y:16.6},words);text.textContent=name;
    this.layer.append(svg);
    const length=text.getComputedTextLength()||name.length*8,item={name,slot,svg,path,words,w:Math.round(length+18)};
    svg.style.display='none';this.items.set(slot,item);return item;
  }
  remove(slot){this.items.get(slot)?.svg.remove();this.items.delete(slot);}
  clear(){for(const slot of [...this.items.keys()])this.remove(slot);}
  // spots: slot -> {position,height,faint}. own: the aircraft being flown, which
  // no name may hide: one in front of it turns almost clear.
  update(spots,camera,width,height,own){
    const list=[];let ownX=-1e4,ownY=-1e4;
    if(own){point.copy(own).project(camera);if(point.z<1){ownX=(point.x+1)/2*width;ownY=(1-point.y)/2*height;}}
    for(const item of this.items.values()){
      const spot=spots.get(item.slot);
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
      const covers=ownX>b.left-22&&ownX<b.left+b.w+22&&ownY>b.top-22&&ownY<b.top+H+22;
      if(b.covers!==covers){b.covers=covers;b.svg.classList.toggle('covers',covers);}
      b.svg.style.transform=`translate(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px)`;
      const x=Math.round(b.left-b.x),y=Math.round(b.top-b.y),shape=x+'/'+y+'/'+b.flip;
      if(b.shape===shape)continue;
      b.shape=shape;b.path.setAttribute('d',outline(b.w,x,y,b.flip));b.words.setAttribute('transform',`translate(${x} ${y})`);
    }
  }
}
