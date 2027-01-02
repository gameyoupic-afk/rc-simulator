import {preferences} from './Preferences.js';
import {Profile} from './Profile.js';
import {setPilot} from './Pilot.js';
import {pilotAlias,pilotName,registrationReady} from './PilotId.js';

const el=id=>document.getElementById(id);
// The login stays on this computer until the pilot logs out.
const sessionKey='bluesky-auth-v1';
// For this tab only: flying without a login, and changes not saved yet while the
// game reloads for another map.
const guestKey='bluesky-guest-v1',draftKey='bluesky-draft-v1';
const messages={
  first:'이 아이디에 저장된 설정이 없습니다. 지금 설정을 쓰려면 설정 저장을 누르세요.',
  dirty:'저장하지 않은 변경이 있습니다. 설정 저장을 눌러야 다음에도 남습니다.',
  saving:'설정을 저장하고 있습니다.',
  saved:'설정이 모두 저장되어 있습니다. 다음에 접속하면 자동으로 불러옵니다.',
  error:'저장하지 못했습니다. 인터넷 연결을 확인하고 다시 저장하세요.',
  conflict:'다른 창이나 다른 PC에서 먼저 저장했습니다. 저장된 설정을 불러오면 이 창의 변경은 사라집니다.'
};
const offlineNote='서버에 연결하지 못했습니다. 다시 연결하거나 손님으로 시작하세요.';
// Server trouble, unlike a login that is no longer valid.
const unreachable=error=>!error.status||error.status===429||error.status>=500;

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
    auth:{storage:localStorage,storageKey:sessionKey,flowType:'pkce',detectSessionInUrl:false},
    global:{fetch:(url,init={})=>{
      const timeout=AbortSignal.timeout(10000);
      return fetch(url,{...init,signal:init.signal?AbortSignal.any([init.signal,timeout]):timeout});
    }}
  });
}

export async function mountAccount(config){
  const dialog=el('cloud-dialog'),form=el('cloud-login');
  const name=el('cloud-id'),password=el('cloud-password'),submit=el('cloud-submit');
  const toggle=el('cloud-switch'),logout=el('cloud-logout'),close=el('cloud-close');
  const guest=el('cloud-guest'),retry=el('cloud-retry'),save=el('cloud-save'),revert=el('cloud-revert');
  const note=text=>{el('cloud-note').textContent=text;};
  let profile,client,mode,state,apply,title='',busy=false,blocked=false,expired=false,leaving=false;
  const getClient=async()=>client??=await connect(config);

  // Buttons and notes outside and inside the dialog, from the state of the save.
  function status(kind){
    state=kind;
    el('storage-note').textContent=profile?messages[kind]:'손님 설정은 이 브라우저에만 남습니다. 로그인하면 다른 PC에서도 이어집니다.';
    const open=['first','dirty','error'].includes(kind);
    for(const button of document.querySelectorAll('[data-cloud=save]')){
      button.hidden=!profile;
      button.disabled=!open&&kind!=='conflict';
      button.classList.toggle('unsaved',!button.disabled);
      button.textContent=kind==='saving'?'저장 중…':button.disabled?'저장됨 ✓':'설정 저장';
    }
    for(const label of document.querySelectorAll('[data-pilot]'))label.textContent=profile?title:'로그인';
    save.hidden=!profile||!open;
    revert.hidden=!profile?.revision||!open&&kind!=='conflict';
    revert.textContent=kind==='conflict'?'저장된 설정 불러오기':'마지막 저장으로 되돌리기';
    if(profile&&dialog.open){note(messages[kind]);logout.textContent='로그아웃';delete logout.dataset.sure;}
  }

  function show(action,text){
    if(busy)return;
    mode=profile?'account':action;
    const joining=mode==='join';
    el('cloud-heading').textContent=profile?title:joining?'새 아이디 만들기':'로그인';
    form.hidden=!!profile||blocked;
    guest.hidden=!!profile;
    retry.hidden=!blocked;
    logout.hidden=!profile;
    el('cloud-hint').hidden=!profile;
    if(!dialog.open)dialog.showModal();
    status(state);
    if(!profile){
      password.value='';
      password.autocomplete=joining?'new-password':'current-password';
      submit.textContent=joining?'아이디 만들고 시작':'로그인';
      toggle.textContent=joining?'이미 아이디가 있어요 · 로그인':'처음이세요?　새 아이디 만들기';
      el('cloud-warning').hidden=!joining;
      note(text??(blocked?offlineNote:joining?'지금 설정과 비행 배지를 새 아이디에 저장합니다.'
        :'저장해 둔 설정과 조종기를 바로 불러옵니다. 이 PC에서는 다음부터 자동으로 로그인됩니다.'));
    }else if(text)note(text);
    // Typing comes next on a PC. On a touch screen it would raise the keyboard.
    if(!form.hidden&&!matchMedia('(pointer:coarse)').matches)(name.value?password:name).focus();
    else el('cloud-heading').focus();
  }

  // Logs the pilot in once the settings have been read.
  function activate(active,user){
    profile=active;blocked=expired=false;
    form.reset();
    const pilot=user.user_metadata?.pilot_name;
    title=typeof pilot==='string'&&pilotName(pilot)||'내 아이디';
    profile.start();
    try{sessionStorage.removeItem(guestKey);}catch{}
    setPilot(title,async()=>(await client.auth.getSession()).data.session?.access_token??null);
  }

  // The login kept on this computer, if it is still good.
  async function resume(){
    // Logins used to end with the tab.
    const old=sessionStorage.getItem(sessionKey);
    if(old){if(!localStorage.getItem(sessionKey))localStorage.setItem(sessionKey,old);sessionStorage.removeItem(sessionKey);}
    const draft=JSON.parse(sessionStorage.getItem(draftKey));
    sessionStorage.removeItem(draftKey);
    if(!localStorage.getItem(sessionKey))return null;
    const auth=(await getClient()).auth;
    const {data:{session},error}=await auth.getSession();
    if(error&&unreachable(error))throw error;
    if(!session){expired=true;return null;}
    const {data:{user},error:refused}=await auth.getUser();
    if(refused&&unreachable(refused))throw refused;
    if(refused||user?.id!==session.user.id){
      expired=true;
      await auth.signOut({scope:'local'}).catch(()=>{});
      return null;
    }
    const active=new Profile(client,user.id,preferences,status);
    await active.load(localStorage,draft);
    return [active,user];
  }

  const perform=async fn=>{
    if(busy)return;
    busy=true;
    const buttons=[submit,toggle,guest,retry,save,revert,logout,close,name,password];
    for(const control of buttons)control.disabled=true;
    try{await fn();}catch(error){
      if(error.status===429)note('요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
      else if(['user_already_exists','email_exists'].includes(error.code))note('이미 사용 중인 아이디입니다. 내 아이디라면 로그인을 이용하세요.');
      else if(error.code==='invalid_credentials')note('아이디 또는 비밀번호를 확인하세요.');
      else if(error.code==='weak_password')note('더 긴 비밀번호를 사용해 주세요.');
      else note('연결하지 못했습니다. 잠시 후 다시 시도하세요.');
    }finally{
      password.value='';
      busy=false;
      for(const control of buttons)control.disabled=false;
    }
  };

  async function store(){
    if(!await profile.save())show('account');
  }

  for(const group of document.querySelectorAll('.cloud-actions')){
    group.hidden=false;
    group.querySelector('[data-cloud=save]').onclick=()=>{if(state==='conflict')show('account');else store();};
    group.querySelector('[data-cloud=pilot]').onclick=()=>show('login');
  }
  close.onclick=guest.onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(busy)e.preventDefault();};
  dialog.onclose=()=>{
    password.value='';
    if(!profile)try{sessionStorage.setItem(guestKey,'1');}catch{}
  };
  dialog.onkeydown=e=>e.stopPropagation();
  toggle.onclick=()=>show(mode==='join'?'login':'join');
  retry.onclick=()=>perform(async()=>{
    note('다시 연결하고 있습니다…');
    const found=await resume();
    blocked=false;
    if(found){apply();activate(...found);dialog.close();}
    // Once the buttons work again.
    else setTimeout(()=>show('login',expiredNote()));
  });
  const expiredNote=()=>expired?'로그인 기간이 끝났습니다. 다시 로그인해 주세요.':undefined;
  form.onsubmit=e=>{
    e.preventDefault();
    const id=pilotName(name.value);
    if(!id){note('아이디는 한글, 영문, 숫자, - 또는 _ 로 2~16자를 입력하세요.');name.focus();return;}
    if(password.value.length<8||new TextEncoder().encode(password.value).length>72){
      note('비밀번호는 8자 이상, 72바이트 이내로 입력하세요.');password.focus();return;
    }
    perform(async()=>{
      const joining=mode==='join';
      note(joining?'아이디를 만들고 있습니다…':'로그인하고 있습니다…');
      if(joining&&!await registrationReady(config)){
        note('새 아이디 등록을 준비 중입니다. 지금은 손님으로 시작하면 설정이 이 브라우저에 남습니다.');
        return;
      }
      const auth=(await getClient()).auth;
      const credentials={email:await pilotAlias(id),password:password.value};
      const {data,error}=joining
        ?await auth.signUp({...credentials,options:{data:{pilot_name:id}}})
        :await auth.signInWithPassword(credentials);
      if(error)throw error;
      if(!data.session||!data.user){
        note('아이디를 만들었는지 확인하지 못했습니다. 로그인을 시도해 보세요.');
        return;
      }
      const active=new Profile(client,data.user.id,preferences,status);
      if(joining){
        // Create only. A duplicate ID or concurrent save never replaces an existing row.
        preferences.connect(null,localStorage);
        apply();
        activate(active,data.user);
        if(!await active.save()){setTimeout(()=>show('account'));return;}
      }else{
        try{await active.load(localStorage);}
        catch(problem){
          // Without its settings a login would overwrite them with the next save.
          await auth.signOut({scope:'local'}).catch(()=>{});
          throw problem;
        }
        apply();
        activate(active,data.user);
      }
      dialog.close();
    });
  };
  save.onclick=()=>perform(()=>profile.save());
  revert.onclick=()=>perform(async()=>{
    note('저장된 설정을 불러오고 있습니다…');
    preferences.onChange=null;
    try{await profile.load(localStorage);apply();profile.start();}catch(error){profile.watch();throw error;}
  });
  logout.onclick=()=>{
    if(state!=='saved'&&!logout.dataset.sure){
      note('저장하지 않은 변경이 있습니다. 로그아웃하면 사라집니다.');
      logout.dataset.sure=1;logout.textContent='저장하지 않고 로그아웃';
      return;
    }
    perform(async()=>{
      const {error}=await client.auth.signOut({scope:'local'});
      if(error)throw error;
      profile.close();
      profile=null;
      preferences.disconnect();
      setPilot(null);
      apply();
      status('guest');
      setTimeout(()=>show('login','로그아웃했습니다.'));
    });
  };
  addEventListener('beforeunload',event=>{
    if(!profile?.dirty||leaving)return;
    event.preventDefault();
    event.returnValue=true;
  });

  let found=null;
  try{found=await resume();}catch{preferences.disconnect();blocked=true;}
  return {
    // `use` makes the game read all settings again.
    start(use){
      apply=use;
      if(found)activate(...found);else status('guest');
    },
    // Right after loading: nothing to do for a pilot who is logged in, or who
    // chose to fly as a guest in this tab. Automated browsers start as guests.
    welcome(){
      if(!profile&&!navigator.webdriver&&!sessionStorage.getItem(guestKey))show('login',expiredNote());
    },
    // Before the game reloads itself.
    keep(){
      if(!profile?.dirty||profile.conflict)return;
      try{sessionStorage.setItem(draftKey,JSON.stringify(profile.draft()));leaving=true;}catch{}
    }
  };
}
