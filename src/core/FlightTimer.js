// Countdown of one flight. The powertrain keeps the time itself, because the
// battery depends on it; this only reads it and says what is due.
export const timerLimits={min:60,max:1200,first:300};
// Time as the pilot reads it: whole seconds left, then counted on with a minus.
export function timerText(left){
  const over=left<=0,s=over?Math.floor(-left):Math.ceil(left);
  return (over?'-':'')+Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
}
// The call that belongs to a moment passed between two readings, if any.
export function callBetween(before,after){
  if(!(after<before))return null;
  if(before>0&&after<=0)return 'over';
  const second=Math.ceil(after);
  if(second<=10)return second>=1&&before>second?'c'+second:null;
  const minute=Math.ceil(after/60);
  return before>minute*60?'m'+minute:null;
}
export class FlightTimer {
  constructor(root,voice){
    this.root=root;this.voice=voice;
    root.innerHTML='<small></small><b role="timer"></b>';
    [this.label,this.time]=root.children;
  }
  reset(){this.length=null;this.voice.stop();}
  // length: set time in seconds, 0 without a timer. motor: where the time runs.
  update(length,motor,{running,hidden},radio){
    this.root.hidden=hidden||!length;
    if(!length){this.length=null;return;}
    const left=length-motor.flown;
    if(this.length!==length){this.length=length;this.left=left;this.text=null;}
    if(running){const call=callBetween(this.left,left);if(call)this.voice.say(call);}
    else this.voice.stop();
    this.left=left;
    const text=timerText(left),shown=this.root.hidden;
    // The picture can load, move or be switched off meanwhile.
    if(!shown&&(this.turn=(this.turn??0)+1)%20===0)this.place(radio);
    if(text===this.text&&shown===this.wasHidden)return;
    this.text=text;this.wasHidden=shown;this.time.textContent=text;
    const over=left<=0;
    this.root.classList.toggle('over',over);this.root.classList.toggle('waiting',motor.flown===0);
    this.label.textContent=!over?'비행 타이머':motor.spent?'배터리 소진':'배터리 약해짐 · 착륙하세요';
    if(!shown)this.place(radio);
  }
  // Right above the picture of the transmitter, wherever its settings put it.
  place(radio){
    const box=radio.hidden||!this.root.parentElement.contains(radio)?null:radio.getBoundingClientRect(),s=this.root.style;
    if(!box?.width){s.left=s.top=s.width='';return;}
    const width=Math.max(box.width,150),height=this.root.offsetHeight;
    s.width=width+'px';
    s.left=Math.min(innerWidth-width-4,Math.max(4,box.left+(box.width-width)/2))+'px';
    // At the top of a small screen there is only room below.
    s.top=(box.top-height>70?box.top-height-4:box.bottom+4)+'px';
  }
}
