import {Vector3} from 'three';
import { ConfiguredFlight } from '../core/ConfiguredFlight.js';
import { createAngel } from './Angel.js';
import { createConfiguredModel } from './ConfiguredModel.js';
import {WheelRig} from './WheelRig.js';
import {DamageRig} from './DamageRig.js';
import {resolveConfig} from './AircraftConfig.js';

const base=new URL('../../',import.meta.url);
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
        const config=await resolveConfig(await read(entry.config_path),file=>read('data/aircrafts/'+file));
        if(config.aircraft_id!==entry.aircraft_id||config.aircraft_physics.propulsion.type!==entry.propulsion_type||!entry.model_path.endsWith('/'+config.model_asset.file))
          throw Error('Aircraft/propulsion mismatch');
        const cs=config.coordinate_system;
        if(cs.forward!=='-Z'||cs.right!=='+X'||cs.up!=='+Y'||cs.engine!=='Three.js'||cs.handedness!=='right-handed'||!cs.units.startsWith('SI'))
          throw Error('Unsupported coordinate system');
        return {...entry,config,ready:true,modelUrl:new URL(entry.model_path,base).href};
      }catch(error){return {...entry,ready:false,error:String(error)};}
    }));
    return aircrafts;
  }catch(error){console.warn('Aircraft catalogue unavailable:',error);return [];}
}
export function instantiateAircraft(entry,surface) {
  if(!entry.ready)throw Error('Aircraft not available');
  const aircraft=entry.visual_rig==="angel"?createAngel(entry.modelUrl):createConfiguredModel(entry);
  if(entry.visual_rig==="angel"){
    aircraft.userData.config=entry.config;
    aircraft.userData.tyres=Object.values(entry.config.aircraft_physics.local_offsets_threejs.gear_contact_xyz).map(x=>new Vector3(...x));
  }
  const flight=new ConfiguredFlight(entry.config,surface),regions=entry.config.model_asset.wheel_regions_m;
  if(regions){
    const wheels=new WheelRig(aircraft,flight,regions),update=aircraft.userData.update;
    aircraft.userData.update=(...args)=>{wheels.prepare();update?.(...args);wheels.update(args[3]);};
  }
  const damage=aircraft.userData.damageRig=new DamageRig(aircraft,flight),pose=aircraft.userData.update;
  // A replay shows the recorded damage but must not drop new fragments.
  aircraft.userData.update=(...args)=>{pose?.(...args);damage.update(args[3]??flight,!args[3]?.scratch);};
  return {aircraft,flight,
    audioType:entry.propulsion_type==='EDF'?'edf':'prop'};
}
