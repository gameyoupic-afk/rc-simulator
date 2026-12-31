import {preferences} from './Preferences.js';
import {Profile} from './Profile.js';

const el=id=>document.getElementById(id);
const messages={
  first:'첫 저장 시 이 브라우저의 설정, 송신기별 보정값과 비행 배지를 내 계정에 복사합니다. 이후 변경 사항은 자동 저장됩니다.',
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
  const dialog=el('cloud-dialog'),open=el('cloud-open'),save=el('cloud-save');
  const note=el('cloud-note'),footer=el('storage-note'),logout=el('cloud-logout');
  const login=el('cloud-login'),code=el('cloud-code'),email=el('cloud-email');
  const google=el('cloud-google'),submit=el('cloud-submit');
  let profile,client;
  const show=text=>{note.textContent=text;};
  const status=kind=>{
    show(messages[kind]);
    const locked=['saving','conflict'].includes(kind);
    save.disabled=el('cloud-quick').disabled=locked;
    logout.disabled=kind==='saving';
    open.textContent=({saving:'저장 중',saved:'저장됨',first:'첫 저장',error:'저장 실패',conflict:'저장 충돌',dirty:'저장 대기'})[kind]||'내 설정';
    footer.textContent=kind==='first'?'첫 저장을 눌러 동기화하세요.':messages[kind];
    el('cloud-quick').textContent=['error','conflict','saving'].includes(kind)?open.textContent:'저장';
    if(kind==='conflict')el('cloud-quick').disabled=false;
  };
  open.hidden=false;
  open.onclick=()=>dialog.showModal();
  el('cloud-close').onclick=()=>dialog.close();
  dialog.onkeydown=e=>e.stopPropagation();
  const action=async(fn)=>{
    for(const b of [submit,google,logout])b.disabled=true;
    try{await fn();}catch{show('요청에 실패했습니다. 인증 정보와 연결 상태를 확인해 주세요.');}
    finally{for(const b of [submit,google,logout])b.disabled=false;}
  };
  try{
    client=await connect(config);
    const url=new URL(location.href);
    const authCode=url.searchParams.get('code');
    if(authCode){
      url.searchParams.delete('code');
      history.replaceState(null,'',url);
      const {error}=await client.auth.exchangeCodeForSession(authCode);
      if(error)throw error;
    }
    const {data:{session},error}=await client.auth.getSession();
    if(error)throw error;
    if(!session){
      login.hidden=!config.emailCode;
      google.hidden=!config.google;
      show('로그인하면 다른 기기에서도 내 설정을 불러올 수 있습니다. 창을 닫으면 게스트로 계속합니다.');
      google.onclick=()=>action(async()=>{
        const redirectTo=location.origin+location.pathname;
        const {error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo}});
        if(error)throw error;
      });
      login.onsubmit=e=>{
        e.preventDefault();
        action(async()=>{
          const address=email.value.trim();
          if(code.hidden){
            const {error}=await client.auth.signInWithOtp({email:address});
            if(error)throw error;
            email.readOnly=true;
            code.hidden=false;
            code.required=true;
            submit.textContent='인증하고 로그인';
            show('메일로 받은 인증번호를 입력하세요. 로그인하면 게임이 다시 열립니다.');
            code.focus();
          }else{
            const {error}=await client.auth.verifyOtp({email:address,token:code.value.trim(),type:'email'});
            if(error)throw error;
            location.reload();
          }
        });
      };
      return;
    }
    const {data:{user},error:authError}=await client.auth.getUser();
    if(authError||!user||user.id!==session.user.id)throw Error('session');
    const active=new Profile(client,user.id,preferences,status);
    await active.load(localStorage);
    profile=active;
    el('cloud-user').textContent=user.email||'로그인됨';
    save.hidden=logout.hidden=el('cloud-quick').hidden=false;
    save.onclick=()=>profile.save();
    el('cloud-quick').onclick=()=>{
      if(!profile.revision||profile.conflict)dialog.showModal();
      else profile.save();
    };
    logout.onclick=()=>action(async()=>{
      if(profile.revision&&profile.pending&&!await profile.save()){
        if(!confirm('이 창에서 저장하지 못한 변경을 버리고 로그아웃할까요?'))return;
      }
      const {error}=await client.auth.signOut({scope:'local'});
      if(error)throw error;
      profile.close();
      location.reload();
    });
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
    // The initial controls write their defaults while mounting. Start listening
    // after that to avoid an automatic write merely from opening the game.
    return ()=>profile.start();
  }catch{
    open.textContent='연결 확인';
    show('클라우드에 연결하지 못했습니다. 현재 게스트 설정만 사용합니다. 새로고침해 다시 연결하세요.');
    el('cloud-retry').hidden=false;
    el('cloud-retry').onclick=()=>location.reload();
  }
}
