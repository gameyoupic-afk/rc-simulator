import {solvedAngles,surfaceAngles} from './aircraft/ControlSurfaces.js';

const DEG=180/Math.PI,REACH=17;
const bar=(key,x,y,w)=>'<rect data-bar="'+key+'" data-y="'+y+'" x="'+x+'" y="'+y+'" width="'+w+'" height="0"/>';
// Aircraft seen from behind. Bars show the travel of each trailing edge, as a
// share of its full throw; the numbers are the solved angles in degrees.
export class SurfaceMonitor {
  constructor(root){
    this.root=root;
    root.innerHTML='<svg viewBox="0 0 240 104" aria-hidden="true"><path class="frame" d="M12 62H228M84 30H156M120 8V50"/><circle class="frame" cx="120" cy="62" r="11"/>'+
      '<g data-gear><path data-leg="-1" d="M88 64V88M84 84v8"/><path data-leg="1" d="M152 64V88M156 84v8"/></g>'+
      bar('aileronLeft',16,62,42)+bar('flapLeft',62,62,40)+bar('flapRight',138,62,40)+bar('aileronRight',182,62,42)+
      bar('elevatorLeft',86,30,29)+bar('elevatorRight',125,30,29)+'<rect data-rudder x="120" y="9" width="0" height="18"/></svg><dl>'+
      [['aileronLeft','에일러론 좌'],['aileronRight','에일러론 우'],['elevator','엘리베이터'],['rudder','러더'],['flap','플랩'],['gear','기어']]
        .map(([k,name])=>'<div data-row="'+k+'"><dt>'+name+'</dt><dd>0.0°</dd></div>').join('')+'</dl>';
    const all=(selector,key)=>Object.fromEntries([...root.querySelectorAll(selector)].map(n=>[n.dataset[key],n]));
    this.bars=all('[data-bar]','bar');this.rows=all('[data-row]','row');this.legs=Object.values(all('[data-leg]','leg'));
    this.rudder=root.querySelector('[data-rudder]');this.gear=root.querySelector('[data-gear]');
  }
  // Highlights the readouts of the part in view.
  mark(focus){
    if(this.focus===focus)return;this.focus=focus;
    const rows={roll:['aileronLeft','aileronRight'],pitch:['elevator'],yaw:['rudder'],brake:['gear']}[focus]??[focus];
    for(const [key,row] of Object.entries(this.rows))row.classList.toggle('looking',rows.includes(key));
  }
  update(flight){
    const t=flight.p.control_dynamics.max_throw_deg,raw=solvedAngles(flight),a=surfaceAngles(raw,flight.p.control_dynamics.aileron_differential_ratio);
    const gear=flight.gearExtension,retracts=flight.gear.retractable;
    const key=[...Object.values(a).map(x=>(x*DEG).toFixed(1)),gear.toFixed(3),flight.config.aircraft_id].join();
    if(key===this.key)return;this.key=key;
    const draw=(name,angle,max)=>{
      const node=this.bars[name],y=+node.dataset.y,h=max?Math.max(-1,Math.min(1,angle*DEG/max))*REACH:0;
      node.setAttribute('y',h<0?y+h:y);node.setAttribute('height',Math.abs(h));
    };
    draw('aileronLeft',a.aileronLeft,t.aileron);draw('aileronRight',a.aileronRight,t.aileron);
    draw('flapLeft',a.flap,t.flap_landing);draw('flapRight',a.flap,t.flap_landing);
    draw('elevatorLeft',a.elevator,t.elevator);draw('elevatorRight',a.elevator,t.elevator);
    const r=Math.max(-1,Math.min(1,a.rudder*DEG/t.rudder))*REACH;
    this.rudder.setAttribute('x',120+Math.min(0,r));this.rudder.setAttribute('width',Math.abs(r));
    for(const leg of this.legs){
      const side=+leg.dataset.leg;leg.setAttribute('transform','rotate('+side*(1-gear)*90+' '+(120+side*32)+' 64)');
    }
    this.gear.setAttribute('class',gear>.999?'down':gear<.001?'up':'moving');
    const text=(row,value)=>{const dd=this.rows[row].lastChild;if(dd.textContent!==value)dd.textContent=value;};
    const mark=(x,plus,minus)=>{const d=x*DEG;return (Math.abs(d)<.05?'':d>0?plus+' ':minus+' ')+Math.abs(d).toFixed(1)+'°';};
    text('aileronLeft',mark(a.aileronLeft,'▼','▲'));text('aileronRight',mark(a.aileronRight,'▼','▲'));
    text('elevator',mark(a.elevator,'▼','▲'));text('rudder',mark(a.rudder,'▶','◀'));
    text('flap',t.flap_landing?(a.flap*DEG<.05?'올림':mark(a.flap,'▼','▲')):'없음');
    text('gear',!retracts?'고정':gear>.999?'내림':gear<.001?'올림':Math.round(gear*100)+'%');
  }
}
