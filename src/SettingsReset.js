const el=id=>document.getElementById(id);
// A reset cannot be undone, so the button asks once more and then lets go.
export function confirmed(button,question,act){
  const label=button.textContent;let timer;
  const calm=()=>{clearTimeout(timer);timer=null;button.textContent=label;button.classList.remove('sure');};
  button.onclick=()=>{
    if(timer){calm();act();button.textContent='초기화했습니다';setTimeout(()=>{if(!timer)button.textContent=label;},1800);return;}
    button.textContent=question;button.classList.add('sure');timer=setTimeout(calm,5000);
  };
  button.addEventListener('blur',()=>{if(timer)calm();});
}
// Every control of the environment page goes back to what index.html says. The
// map is left out: changing it reloads the page.
export function toDefault(input){
  if(input.options)input.value=([...input.options].find(o=>o.defaultSelected)??input.options[0]).value;
  else if(input.type==='checkbox')input.checked=input.defaultChecked;
  else input.value=input.defaultValue;
}
export function restoreEnvironment(wind){
  for(const id of ['time','weather','quality','adaptive','metrics','brightness','dof']){
    const input=el(id);
    toDefault(input);
    input.dispatchEvent(new Event(id==='brightness'?'input':'change'));
  }
  wind.restore();
}
