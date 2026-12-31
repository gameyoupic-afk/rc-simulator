// Stable internal identifiers for Supabase password auth. Never send mail to
// these aliases or use them as proof of ownership. Access is by auth.uid().
export function pilotName(value){
  const name=value.trim().normalize('NFKC').toLowerCase();
  return /^[가-힣a-z0-9_-]{2,16}$/.test(name)?name:null;
}

export async function pilotAlias(name){
  const normalized=pilotName(name);
  if(!normalized)throw Error('Invalid pilot ID');
  const bytes=new TextEncoder().encode(normalized);
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  const id=Array.from(hash.slice(0,24),n=>n.toString(16).padStart(2,'0')).join('');
  return 'pilot-'+id+'@pilots.gameyoupic-afk.github.io';
}

export async function registrationReady(config){
  const response=await fetch(config.url+'/auth/v1/settings',{
    headers:{apikey:config.publishableKey},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)
  });
  if(!response.ok)throw Error('Auth settings unavailable');
  const settings=await response.json();
  return settings.external?.email===true&&settings.disable_signup===false&&settings.mailer_autoconfirm===true;
}
