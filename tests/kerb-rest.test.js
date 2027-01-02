import test from 'node:test';
import assert from 'node:assert/strict';
import {strike} from '../tools/kerb-rest.mjs';

// The visible skin decides: six marker points once let a kerb sink 18 cm into
// the wing and fuselage while every physics point was clear of it.
for(const name of ['angel_f3a','fms_voodoo_1100mm','fms_dago_red_1100mm','freewing_vulcan_70mm','fms_f4u_corsair_1400mm'])
  test('a kerb strike leaves the visible aircraft on the kerb, not inside it: '+name,()=>{
    for(const side of [-1,1])for(const [speed,angle,throttle] of [[9,40,0],[12,20,0],[6,35,1],[10,20,1]]){
      const r=strike(name,speed,angle,throttle,side),label=[name,side,speed,angle,throttle].join(' ');
      assert(r.deepest<.05,label+' deepest '+r.deepest);assert(r.rest.depth<.045,label+' rest '+r.rest.depth+' '+r.rest.where);
      if(!r.f.crashed&&r.f.velocity.length()<.05)assert(r.drift<.05&&r.spin<.2,label+' twitching '+r.drift);
    }
  });
