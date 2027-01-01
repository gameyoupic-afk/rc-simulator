// Loading screen. Pictures are rendered ahead of time by tools/bake-loading.mjs
// and everything that moves is a CSS transform or opacity, so the animation
// keeps running on the compositor while the airfield is being built.
const TIP_SECONDS=7;
// Facts about this simulator and habits worth practising in it.
export const TIPS=[
  ['이륙','출력은 천천히 올리세요. 급하게 올리면 프로펠러 토크로 기수가 옆으로 쏠립니다. 러더로 중심선을 지키며 가속하세요.'],
  ['착륙 접근','활주로 바로 앞보다 멀리서 속도를 먼저 정리하세요. 강하율은 출력으로, 접근 속도는 엘리베이터로 맞추면 안정됩니다.'],
  ['측풍 착륙','바람 쪽 날개를 살짝 낮추고 반대 러더로 기수를 활주로에 맞추세요. 바람 쪽 바퀴가 먼저 닿으면 잘한 착륙입니다.'],
  ['실속 회복','날개가 떨어지면 에일러론으로 세우지 마세요. 엘리베이터를 풀어 속도를 얻은 뒤 날개를 수평으로 돌리세요.'],
  ['나이프 에지','러더로 높이를, 엘리베이터로 방향을 잡습니다. 러더를 쓸 때 따라오는 롤과 피치는 반대로 조금씩 눌러 주세요.'],
  ['4포인트 롤','정지하는 순간마다 기수 높이를 확인하세요. 뒤집힌 구간에서는 엘리베이터를 살짝 밀어야 고도가 유지됩니다.'],
  ['루프','바람이 있으면 원이 찌그러집니다. 꼭대기에서는 출력을 줄이고 당기는 힘을 풀어야 둥글게 이어집니다.'],
  ['조종자 시점','기체가 나를 향해 날아올 때는 내려간 날개 쪽으로 스틱을 밀어 받친다고 생각하면 헷갈리지 않습니다.'],
  ['바람 읽기','이륙 전에 활주로 옆 윈드삭을 보세요. 준비 화면에서 풍향과 돌풍을 바꿔 가며 같은 착륙을 반복하면 실력이 빨리 늡니다.'],
  ['다시보기','착륙이 아쉬웠다면 V를 누르세요. 방금 비행을 한 장면씩 돌려 보며 접근 각도와 조작 시점을 확인할 수 있습니다.'],
  ['레이트','R로 타각을 바꿀 수 있습니다. 이착륙은 작은 타각으로 부드럽게, 곡예는 큰 타각으로 연습해 보세요.'],
  ['오뎅 타임','주전자가 비면 비행 준비 끝입니다. 오뎅은 비행 후에, 나사와 혼 점검은 비행 전에 챙기세요.'],
  ['국물 주의','조종기 옆에 오뎅 국물을 두지 마세요. 송신기 수리비가 오뎅값보다 훨씬 비쌉니다.'],
  ['배터리와 국물','국물은 식기 전에 드시고, 배터리는 식은 뒤에 충전하세요. 비행 직후의 뜨거운 배터리는 바로 충전하면 안 됩니다.'],
  ['플랩','L로 플랩을 내리면 더 느린 속도로 접근할 수 있습니다. 기수가 변하니 낮은 고도에서 갑자기 바꾸지 마세요.']
];

// Last stretch of the bar: the aircraft file by bytes received, the distant
// terrain as one step.
export const finalStage=(aircraft=0,terrain=false)=>60+30*Math.min(1,Math.max(0,aircraft||0))+(terrain?8:0);

// The kettle starts with ten skewers of oden, the club's usual snack. One goes
// at every step; the last one when everything has arrived.
export const ODEN=10;
export const odenEaten=value=>Math.min(ODEN,Math.floor(value/9.5+1e-6));
const ODEN_GAP=.32;

export class LoadingScreen {
  constructor(root){
    this.root=root;this.value=0;
    const find=s=>root.querySelector(s);
    this.label=find('#stage');this.number=find('#percent');this.bar=find('#ready');this.tip=find('.load-tip');
    this.pot=[...root.querySelectorAll('.oden-pot i')].reverse();this.pulls=[...root.querySelectorAll('.oden-pull')];
    this.left=find('#oden-left');this.eaten=0;this.nextBite=0;
    this.turn=Math.floor(Math.random()*TIPS.length);
    this.showTip();
    this.timer=setInterval(()=>this.showTip(),TIP_SECONDS*1000);
  }
  showTip(){
    const [title,text]=TIPS[this.turn++%TIPS.length],next=this.tip.cloneNode(true);
    next.querySelector('b').textContent=title;next.querySelector('p').textContent=text;
    // A fresh node restarts the fade.
    this.tip.replaceWith(next);this.tip=next;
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
      for(const e of [this.pot[this.eaten],this.pulls[this.eaten]]){e.style.setProperty('--wait',wait);e.classList.add('eaten');}
      this.eaten++;
    }
    this.left.textContent=count<ODEN?'남은 오뎅 '+(ODEN-count)+'개':'오뎅 완판! 국물만 남았습니다';
  }
  // Lets the browser show the new stage before the next long block of work.
  // The timer covers hidden tabs, where no animation frame arrives.
  paint(){
    return new Promise(done=>{const late=setTimeout(done,60);requestAnimationFrame(()=>setTimeout(()=>{clearTimeout(late);done();}));});
  }
  fail(text){
    clearInterval(this.timer);
    this.root.classList.add('failed');this.label.textContent=text;
  }
  finish(){
    clearInterval(this.timer);
    this.root.hidden=true;
    // Hidden at once for the game, faded out by CSS, then its layers are freed.
    setTimeout(()=>this.root.replaceChildren(),1200);
  }
}
