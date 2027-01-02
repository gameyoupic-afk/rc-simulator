// Turns raw bench numbers into rows a pilot can read. Expectations marked
// "추정" come from public papers or JSON estimates, not from flight logs.
const number=(v,digits=0)=>v===null||v===undefined||!Number.isFinite(v)?'–':v.toFixed(digits);
const near=(v,target,tolerance)=>Number.isFinite(v)?Math.abs(v/target-1)<=tolerance:false;
const kinds={spin:'스핀',spiral:'나선 강하',unsteady:'불안정',none:'회전 없음'};

export function rows(result,config){
  const r=result,ref=config.performance_reference,p=config.aircraft_physics,prop=p.propulsion.type==='PROPELLER';
  const list=[
    ['level','최고 수평 속도',r.level.speed,number(r.level.speed,1)+' m/s',ref.max_level_speed_m_s+' m/s ±5%',near(r.level.speed,ref.max_level_speed_m_s,.05)],
    ['stall','실속 속도',r.stall,number(r.stall,1)+' m/s',ref.stall_speed_clean_m_s+' m/s ±5%',near(r.stall,ref.stall_speed_clean_m_s,.05)],
    ['roll','롤 속도',r.roll.right,number(r.roll.right)+' °/s (좌 '+number(r.roll.left)+')','실기 측정 필요',null],
    ['loop','루프',r.loop.time,r.loop.complete?number(r.loop.time,1)+'초, 높이 '+number(r.loop.height)+' m, 롤 흐름 '+number(r.loop.rollDrift)+'°':'완성 못 함','한 바퀴 완성',r.loop.complete],
    ...[['spinLeft','왼쪽 스핀'],['spinRight','오른쪽 스핀']].map(([key,name])=>{
      const s=r[key];
      return [key,name,s.speedEnd,kinds[s.kind]+', 받음각 '+number(s.alpha)+'°, '+number(s.speedStart)+' → '+number(s.speedEnd)+' m/s, 회복 '+(s.recovery===null?'못 함':number(s.recovery,1)+'초'),
        '스핀 유지, 속도 안정, 4초 안에 회복 (추정)',s.kind==='spin'&&s.recovery!==null];
    }),
    ['snap','스냅롤',r.snap.sustained,'평균 '+number(r.snap.sustained)+' °/s, 최고 '+number(r.snap.peak),'에일러론 롤의 1.5배 이상 (추정)',r.snap.sustained>=1.5*r.roll.right]
  ];
  if(prop&&r.hover.possible)list.push(
    ['torque','호버링 회전 반력',r.hover.torqueShare,'모터 토크의 '+number(r.hover.torqueShare*100)+'%',p.propulsion_advanced.swirl_survival?'25~80% (추정)':'40~80% (추정)',r.hover.torqueShare>=(p.propulsion_advanced.swirl_survival?.25:.4)&&r.hover.torqueShare<=.8],
    ['hover','호버링 조종력',r.hover.elevator,'엘리베이터 '+number(r.hover.elevator)+', 러더 '+number(r.hover.rudder)+', 에일러론 '+number(r.hover.aileron)+' °/s²','실기 측정 필요',null]);
  else list.push(['hover','호버링',0,'해당 없음','',null]);
  list.push(
    ['slip','15° 옆미끄럼',r.slip.support,'무게의 '+number(r.slip.support*100)+'% 지지, 롤 연동 '+number(r.slip.rollCoupling)+', 피치 연동 '+number(r.slip.pitchCoupling)+' °/s²','실기 측정 필요',null],
    ['tailslide','테일슬라이드',r.tailslide.flip,'뒤로 '+number(r.tailslide.backward,1)+' m/s, '+(r.tailslide.flip===null?'뒤집힘 없음':number(r.tailslide.flip,1)+'초에 기수 낙하'),'뒤로 미끄러진 뒤 기수 낙하',r.tailslide.flip!==null&&r.tailslide.backward>1],
    ['glide','최대 활공비',r.glide.ratio,number(r.glide.ratio,1)+' ('+number(r.glide.speed,1)+' m/s)','실기 측정 필요',null]);
  return list.map(([key,name,value,current,expected,pass])=>({key,name,value,current,expected,pass}));
}
const mark=pass=>pass===null?'참고':pass?'통과':'미달';
export function markdown(results,previous=[]){
  const parts=[];
  for(const {name,id,rows} of results){
    const before=previous.find(p=>p.id===id)?.rows??[];
    parts.push('## '+name,'','| 시험 | 현재 | 기준 | 판정 | 이전 대비 |','| --- | --- | --- | --- | --- |');
    for(const r of rows){
      const old=before.find(b=>b.key===r.key);
      const moved=!old?'신규':old.pass!==r.pass?mark(old.pass)+' → '+mark(r.pass):
        old.current===r.current?'같음':'이전: '+old.current;
      parts.push('| '+[r.name,r.current,r.expected,mark(r.pass),moved].join(' | ')+' |');
    }
    const judged=rows.filter(r=>r.pass!==null);
    parts.push('','통과 '+judged.filter(r=>r.pass).length+' / '+judged.length,'');
  }
  return parts.join('\n');
}
