import {loadRadioModel} from './RadioModel.js';

// The home screen in the manner of the real one: black, grey fields, blue bar.
function paint(ctx,input,mode,power) {
  ctx.fillStyle='#050608';ctx.fillRect(0,0,512,288);
  ctx.textAlign='left';ctx.fillStyle=input==='USB HOLD'?'#ffc562':'#fff';
  ctx.font='bold 42px Arial';ctx.fillText(input,16,54,250);
  ctx.textAlign='right';ctx.fillStyle='#ff7b2e';ctx.fillText('MODE '+mode,496,54);
  ctx.fillStyle='#6d7074';ctx.fillRect(14,80,484,128);
  ctx.fillStyle='#fff';ctx.textAlign='left';ctx.font='bold 54px Arial';ctx.fillText('THR',32,164);
  ctx.textAlign='right';ctx.font='bold 112px Arial';ctx.fillText(power+'%',484,184);
  ctx.fillStyle='#dfe9ea';ctx.fillRect(14,226,484,42);
  ctx.fillStyle='#1477c4';ctx.fillRect(18,230,476*power/100,34);
}

export const loadT18sz=()=>loadRadioModel({
  url:new URL('../../assets/radio/t18sz_web.glb',import.meta.url),
  size:[192,277],bottom:-.0015,paint
});
