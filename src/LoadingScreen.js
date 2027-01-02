// Loading screen. Pictures are rendered ahead of time by tools/bake-oden
// and everything that moves is a CSS transform or opacity, so the animation
// keeps running on the compositor while the airfield is being built.

// Last stretch of the bar: the aircraft file by bytes received, the distant
// terrain as one step.
export const finalStage=(aircraft=0,terrain=false)=>60+30*Math.min(1,Math.max(0,aircraft||0))+(terrain?8:0);

// The kettle starts with ten skewers of oden, the club's usual snack. One goes
// at every step; the last one when everything has arrived.
export const ODEN=10;
export const odenEaten=value=>Math.min(ODEN,Math.floor(value/9.5+1e-6));
// Seconds between two skewers; each takes a few seconds to fade (loading.css).
const ODEN_GAP=.7;

export class LoadingScreen {
  constructor(root){
    this.root=root;this.value=0;
    const find=s=>root.querySelector(s);
    this.label=find('#stage');this.number=find('#percent');this.bar=find('#ready');
    this.pot=[...root.querySelectorAll('.oden-pot i')].reverse();
    this.eaten=0;this.nextBite=0;
  }
  // Never runs backwards, whatever order the downloads finish in.
  stage(value,label=this.label.textContent){
    this.value=Math.max(this.value,Math.min(100,value));
    this.bar.setAttribute('aria-valuenow',Math.round(this.value));
    this.bar.style.setProperty('--done',this.value/100);
    this.number.textContent=Math.round(this.value);
    this.eat(odenEaten(this.value));
    if(this.label.textContent!==label)this.label.textContent=label;
  }
  // Queues the animations with CSS delays, so skewers keep disappearing one by
  // one even while the main thread is blocked.
  eat(count){
    if(count<=this.eaten)return;
    const now=performance.now()/1000;
    while(this.eaten<count){
      const at=Math.max(now,this.nextBite),wait=(at-now).toFixed(2)+'s';this.nextBite=at+ODEN_GAP;
      const skewer=this.pot[this.eaten++];
      skewer.style.setProperty('--wait',wait);skewer.classList.add('eaten');
    }
  }
  // Lets the browser show the new stage before the next long block of work.
  // The timer covers hidden tabs, where no animation frame arrives.
  paint(){
    return new Promise(done=>{const late=setTimeout(done,60);requestAnimationFrame(()=>setTimeout(()=>{clearTimeout(late);done();}));});
  }
  fail(text){
    this.root.classList.add('failed');this.label.textContent=text;
  }
  finish(){
    this.root.hidden=true;
    // Hidden at once for the game, faded out by CSS, then its layers are freed.
    setTimeout(()=>this.root.replaceChildren(),1200);
  }
}
