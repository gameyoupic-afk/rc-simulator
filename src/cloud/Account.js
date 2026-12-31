import {preferences} from './Preferences.js';
import {Profile} from './Profile.js';

import {pilotAlias,pilotName,registrationReady} from './PilotId.js';

const el=id=>document.getElementById(id);
const messages={
  first:'아직 저장된 설정이 없습니다. 현재 설정을 저장해 주세요.',
  restored:'내 설정을 불러왔습니다. 변경하면 자동으로 저장합니다.',
  dirty:'변경된 설정을 저장할 예정입니다.',
  saving:'설정을 저장하고 있습니다.',
  saved:'서버에 저장했습니다.',
  error:'저장하지 못했습니다. 인터넷 연결을 확인하고 다시 저장하세요.',
  conflict:'다른 창에서 먼저 저장했습니다. 새로고침하면 서버의 설정을 불러옵니다. 이 창의 변경은 저장되지 않습니다.'
};

async function connect(config){
  await new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js';
    script.integrity='sha384-8iyj9fdzaHyaEbnrpV+/XO7DfQDpyCLUCXjvf8ZUSCdo2V6Tl2aFEkgp+PKsaN+p';
    script.crossOrigin='anonymous';
    const timer=setTimeout(()=>reject(Error('timeout')),6000);
    script.onload=()=>{clearTimeout(timer);resolve();};
    script.onerror=()=>{clearTimeout(timer);reject(Error('network'));};
    document.head.append(script);
  });
  return window.supabase.createClient(config.url,config.publishableKey,{
    auth:{storage:sessionStorage,storageKey:'bluesky-auth-v1',flowType:'pkce',detectSessionInUrl:false},
    global:{fetch:(url,init={})=>{
      const timeout=AbortSignal.timeout(10000);
      return fetch(url,{...init,signal:init.signal?AbortSignal.any([init.signal,timeout]):timeout});
    }}
  });
}

export async function mountAccount(config){
  const dialog=el('cloud-dialog'),form=el('cloud-login'),confirm=el('cloud-confirm');
  const name=el('cloud-id'),password=el('cloud-password'),submit=el('cloud-submit');
  const toggle=el('cloud-switch'),logout=el('cloud-logout'),close=el('cloud-close');
  const note=text=>{el('cloud-note').textContent=text;};
  let profile,client,mode,busy=false,blocked=false;
  const getClient=async()=>client??=await connect(config);

  function status(kind){
    el('storage-note').textContent=messages[kind];
    if(dialog.open&&mode==='save')note(messages[kind]);
    if(profile)confirm.disabled=busy||kind==='saving'||(mode==='save'&&!!profile.conflict);
  }

  function show(action){
    if(busy)return;
    mode=action;
    const saving=mode==='save';
    const title=saving?'설정 저장':'설정 불러오기';
    el('cloud-heading').textContent=title;
    form.hidden=!!profile||blocked;
    confirm.hidden=logout.hidden=!profile;
    el('cloud-retry').hidden=!blocked;
    if(blocked){
      note('서버 설정을 확인할 수 없습니다. 현재는 게스트 설정을 사용합니다.');
    }else if(profile){
      confirm.textContent=title;
      confirm.disabled=!!profile.writing||(saving&&!!profile.conflict);
      note(saving?(profile.conflict?messages.conflict:'현재 설정과 송신기 보정값, 비행 배지를 내 계정에 저장합니다.')
        :'서버 설정을 적용하고 준비 화면으로 돌아갑니다. 저장하지 않은 변경은 사라질 수 있습니다.');
    }else{
      password.value='';
      password.autocomplete=saving?'new-password':'current-password';
      submit.textContent=title;
      toggle.textContent=saving?'이미 아이디가 있나요?　설정 불러오기':'처음인가요?　설정 저장';
      el('cloud-warning').hidden=!saving;
      note(saving?'새 아이디를 만들고 현재 설정과 비행 배지를 저장합니다. 이후 변경 사항은 자동 저장됩니다.'
        :'저장할 때 사용한 아이디로 로그인합니다. 설정을 불러오면 준비 화면으로 돌아갑니다.');
    }
    if(!dialog.open)dialog.showModal();
    if(!form.hidden)(name.value?password:name).focus();
  }

  function activate(active,user){
    profile=active;
    form.reset();
    form.hidden=true;
    logout.hidden=confirm.hidden=false;
    const pilot=user.user_metadata?.pilot_name;
    el('cloud-user').textContent=typeof pilot==='string'&&pilotName(pilot)||'로그인됨';
    profile.start();
    addEventListener('online',()=>{if(profile.pending&&profile.revision)profile.save();});
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden&&profile.revision&&profile.pending)profile.save();
    });
    window.addEventListener('beforeunload',event=>{
      if(profile.revision&&profile.pending&&!profile.closed){
        event.preventDefault();
        event.returnValue=true;
      }
    });
  }

  const perform=async fn=>{
    if(busy)return;
    busy=true;
    const buttons=[submit,confirm,toggle,logout,close,name,password];
    for(const control of buttons)control.disabled=true;
    try{await fn();}catch(error){
      if(error.status===429)note('요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
      else if(['user_already_exists','email_exists'].includes(error.code))note('이미 사용 중인 아이디입니다. 기존 계정은 설정 불러오기를 이용하세요.');
      else if(error.code==='invalid_credentials')note('아이디 또는 비밀번호를 확인하세요.');
      else if(error.code==='weak_password')note('더 긴 비밀번호를 사용해 주세요.');
      else note('연결하지 못했습니다. 잠시 후 다시 시도하세요.');
    }finally{
      password.value='';
      busy=false;
      for(const control of buttons)control.disabled=false;
      if(profile?.conflict&&mode==='save')confirm.disabled=true;
    }
  };

  for(const group of document.querySelectorAll('.cloud-actions')){
    group.hidden=false;
    for(const button of group.querySelectorAll('[data-cloud]'))button.onclick=()=>show(button.dataset.cloud);
  }
  close.onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(busy)e.preventDefault();};
  dialog.onclose=()=>{password.value='';};
  dialog.onkeydown=e=>e.stopPropagation();
  toggle.onclick=()=>show(mode==='save'?'load':'save');
  el('cloud-retry').onclick=()=>location.reload();
  form.onsubmit=e=>{
    e.preventDefault();
    const id=pilotName(name.value);
    if(!id){note('아이디는 한글, 영문, 숫자, - 또는 _ 로 2~16자를 입력하세요.');name.focus();return;}
    if(password.value.length<8||new TextEncoder().encode(password.value).length>72){
      note('비밀번호는 8자 이상, 72바이트 이내로 입력하세요.');password.focus();return;
    }
    perform(async()=>{
      const saving=mode==='save';
      note(saving?'저장 준비 중…':'설정 확인 중…');
      if(saving&&!await registrationReady(config)){
        note('새 아이디 등록을 준비 중입니다. 지금은 게스트 설정이 이 브라우저에 유지됩니다.');
        return;
      }
      const auth=(await getClient()).auth;
      const credentials={email:await pilotAlias(id),password:password.value};
      const {data,error}=saving
        ?await auth.signUp({...credentials,options:{data:{pilot_name:id}}})
        :await auth.signInWithPassword(credentials);
      if(error)throw error;
      if(!data.session||!data.user){
        note('계정 등록을 확인하지 못했습니다. 기존 아이디는 설정 불러오기를 이용하세요.');
        return;
      }
      if(!saving){location.reload();return;}
      // Create only. A duplicate ID or concurrent save never replaces an existing row.
      const active=new Profile(client,data.user.id,preferences,status);
      preferences.connect(null,localStorage);
      activate(active,data.user);
      confirm.textContent='다시 저장';
      if(await active.save())confirm.textContent='설정 저장';
    });
  };
  confirm.onclick=()=>{
    if(mode==='load'){
      profile.close();
      location.reload();
    }else perform(()=>profile.save());
  };
  logout.onclick=()=>perform(async()=>{
    if(profile.pending&&profile.revision&&!await profile.save()){
      if(!window.confirm('저장하지 못한 변경이 있습니다. 로그아웃할까요?'))return;
    }
    const {error}=await client.auth.signOut({scope:'local'});
    if(error)throw error;
    profile.close();
    location.reload();
  });
  try{
    if(!sessionStorage.getItem('bluesky-auth-v1'))return;
    const auth=(await getClient()).auth;
    const {data:{session},error}=await auth.getSession();
    if(error)throw error;
    if(!session)return;
    const {data:{user},error:authError}=await auth.getUser();
    if(authError||!user||user.id!==session.user.id)throw Error('session');
    const active=new Profile(client,user.id,preferences,status);
    await active.load(localStorage);
    return ()=>activate(active,user);
  }catch{
    blocked=true;
    el('storage-note').textContent='서버 연결 실패 · 게스트 모드';
  }
}
