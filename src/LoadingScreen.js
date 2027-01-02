// Loading screen. The steam over the kettle and the progress bar are
// all that moves, as CSS transform or opacity, so they keep running on the
// compositor while the airfield is being built.

// Last stretch of the bar: the aircraft file by bytes received, the distant
// terrain as one step.
export const finalStage=(aircraft=0,terrain=false)=>60+30*Math.min(1,Math.max(0,aircraft||0))+(terrain?8:0);

export class LoadingScreen {
  constructor(root){
    this.root=root;this.value=0;
    const find=s=>root.querySelector(s);
    this.label=find('#stage');this.number=find('#percent');this.bar=find('#ready');
  }
  // Never runs backwards, whatever order the downloads finish in.
  stage(value,label=this.label.textContent){
    this.value=Math.max(this.value,Math.min(100,value));
    this.bar.setAttribute('aria-valuenow',Math.round(this.value));
    this.bar.style.setProperty('--done',this.value/100);
    this.number.textContent=Math.round(this.value);
    if(this.label.textContent!==label)this.label.textContent=label;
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
