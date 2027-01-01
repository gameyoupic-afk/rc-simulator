import { FlightDynamics } from '../core/FlightDynamics.js';
import { ConfiguredFlight } from '../core/ConfiguredFlight.js';
import { createAngel } from './Angel.js';
import { createConfiguredModel } from './ConfiguredModel.js';

const base=new URL('../../',import.meta.url);
const angel={aircraft_id:'angel-f3a',display_name:'ANGEL F3A',category:'F3A',propulsion_type:'PROPELLER',
  legacy:true,ready:true,details:'날개폭 1,219 mm · 1.21 kg · 4S'};
export async function loadAircraftCatalog(fetcher=fetch) {
  const read=async path=>{
    const result=await fetcher(new URL(path,base));
    if(!result.ok)throw Error(path+' HTTP '+result.status);
    return result.json();
  };
  try{
    const manifest=await read('data/aircrafts/manifest.json');
    if(manifest.schema_version!=='1.0.0'||!Array.isArray(manifest.aircrafts))throw Error('Unsupported manifest');
    const aircrafts=await Promise.all(manifest.aircrafts.map(async entry=>{
      try {
        const config=await read(entry.config_path);
        if(config.aircraft_id!==entry.aircraft_id||config.aircraft_physics.propulsion.type!==entry.propulsion_type||!entry.model_path.endsWith('/'+config.model_asset.file))
          throw Error('Aircraft/propulsion mismatch');
        const cs=config.coordinate_system;
        if(cs.forward!=='-Z'||cs.right!=='+X'||cs.up!=='+Y'||cs.engine!=='Three.js'||cs.handedness!=='right-handed'||!cs.units.startsWith('SI'))
          throw Error('Unsupported coordinate system');
        return {...entry,config,ready:true,modelUrl:new URL(entry.model_path,base).href};
      }catch(error){return {...entry,ready:false,error:String(error)};}
    }));
    return [angel,...aircrafts];
  }catch(error){console.warn('Aircraft catalogue unavailable:',error);return [angel];}
}
export function instantiateAircraft(entry,surface) {
  if(entry.legacy)return {aircraft:createAngel(),flight:new FlightDynamics(surface),audioType:'prop'};
  if(!entry.ready)throw Error('Aircraft not available');
  return {aircraft:createConfiguredModel(entry),flight:new ConfiguredFlight(entry.config,surface),
    audioType:entry.propulsion_type==='EDF'?'edf':'prop'};
}
