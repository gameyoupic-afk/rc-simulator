// An aircraft file can name another one in `based_on` and list only what differs.
// Everything else, above all the flight values, is the other aircraft's own number,
// so tuning that one tunes both. Objects merge key by key; lists and numbers replace.
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export function withBase(base,own){
  const out={...base};
  for(const [key,value] of Object.entries(own))out[key]=plain(value)&&plain(base?.[key])?withBase(base[key],value):value;
  return out;
}
// `read` returns the parsed file for a file name next to this one.
export async function resolveConfig(own,read){
  if(!own.based_on)return own;
  const base=await read(own.based_on);
  if(base.based_on)throw Error('Aircraft base is itself derived');
  return {...withBase(base,own),based_on_id:base.aircraft_id};
}
