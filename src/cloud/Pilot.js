// Who is logged in, for other parts of the game. `token` resolves to the current
// Supabase access token; send it only to a server that checks it, never to logs.
// 'bluesky-pilot' is dispatched on window after every change.
export const pilot={name:null,token:async()=>null};
export function setPilot(name,token=async()=>null){
  Object.assign(pilot,{name,token});
  dispatchEvent(new Event('bluesky-pilot'));
}
