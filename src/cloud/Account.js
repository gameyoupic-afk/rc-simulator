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
  const addressButton=el('cloud-address');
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
    const controls=[submit,google,logout,addressButton,email,code];
    if(submit.disabled)return;
    for(const b of controls)b.disabled=true;
    try{await fn();}catch(error){
      if(error.status===429)show('인증 요청이 너무 많습니다. 잠시 후 다시 시도하세요.');
      else if(error.code==='otp_expired')show('인증번호가 잘못되었거나 만료됐습니다. 번호를 확인하거나 이메일을 다시 입력하세요.');
      else if(error.code==='email_address_not_authorized')show('현재 Supabase 프로젝트 팀원 이메일로만 인증할 수 있습니다.');
      else show('요청에 실패했습니다. 인증 정보와 연결 상태를 확인해 주세요.');
    }finally{
      for(const b of controls)b.disabled=false;
      if(!code.hidden&&dialog.open)code.focus();
    }
  };
  try{
    const url=new URL(location.href);
    const authCode=config.google&&url.searchParams.get('code');
    // Keep the SDK and network requests off the guest's launch path.
    const getClient=async()=>client??=await connect(config);
    const returning=!!authCode||!!sessionStorage.getItem('bluesky-auth-v1');
    if(returning)await getClient();
    if(authCode){
      url.searchParams.delete('code');
      history.replaceState(null,'',url);
      const {error}=await client.auth.exchangeCodeForSession(authCode);
      if(error)throw error;
    }
    const session=returning?(await client.auth.getSession()).data.session:null;
    if(!session){
      login.hidden=!config.emailCode;
      google.hidden=!config.google;
      const intro=config.teamEmailOnly
        ?'현재 이메일 로그인은 Supabase 프로젝트 팀원 전용입니다. 누구나 창을 닫고 게스트로 비행할 수 있습니다.'
        :'로그인하면 다른 기기에서도 내 설정을 불러올 수 있습니다. 창을 닫으면 게스트로 계속합니다.';
      show(intro);
      addressButton.onclick=()=>{
        code.value='';
        code.required=false;
        code.hidden=addressButton.hidden=true;
        email.readOnly=false;
        submit.textContent='이메일 인증번호 받기';
        show(intro);
        email.focus();
      };
      google.onclick=()=>action(async()=>{
        await getClient();
        const redirectTo=location.origin+location.pathname;
        const {error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo}});
        if(error)throw error;
      });
      login.onsubmit=e=>{
        e.preventDefault();
        action(async()=>{
          const address=email.value.trim();
          show(code.hidden?'인증번호를 요청하고 있습니다.':'인증번호를 확인하고 있습니다.');
          await getClient();
          if(code.hidden){
            const {error}=await client.auth.signInWithOtp({email:address});
            if(error)throw error;
            email.readOnly=true;
            code.hidden=addressButton.hidden=false;
            code.required=true;
            submit.textContent='인증하고 로그인';
            show('메일로 받은 인증번호를 입력하세요. 로그인하면 게임이 다시 열립니다.');
          }else{
            const {error}=await client.auth.verifyOtp({email:address,token:code.value.trim(),type:'email'});
            if(error)throw error;
            code.value='';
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
