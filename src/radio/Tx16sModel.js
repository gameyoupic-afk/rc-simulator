import {loadRadioModel} from './RadioModel.js';

function paint(ctx,input,mode,power) {
  const sky=ctx.createLinearGradient(0,80,0,288);
  sky.addColorStop(0,'#1264a6');sky.addColorStop(1,'#56c3ed');
  ctx.fillStyle=sky;ctx.fillRect(0,0,512,288);
  ctx.fillStyle='#051d34';ctx.fillRect(0,0,512,86);
  ctx.fillStyle=input==='USB HOLD'?'#ffc562':'#fff';
  ctx.textAlign='left';ctx.font='bold 44px Arial';ctx.fillText(input,18,60,250);
  ctx.fillStyle='#cdf4ff';ctx.textAlign='right';ctx.fillText('MODE '+mode,493,60);
  ctx.textAlign='left';ctx.fillStyle='#fff';ctx.font='bold 56px Arial';ctx.fillText('THR',18,190);
  ctx.textAlign='right';ctx.font='bold 108px Arial';ctx.fillText(power+'%',496,204);
  ctx.fillStyle='#092844';ctx.fillRect(18,230,476,38);
  ctx.fillStyle='#ceff70';ctx.fillRect(23,235,466*power/100,28);
}

export const loadTx16s=()=>loadRadioModel({
  url:new URL('../../assets/radio/tx16s_web.glb',import.meta.url),
  size:[192,220],bottom:-.099,paint
});
