import test from 'node:test';
import assert from 'node:assert/strict';
import {guessSticks,inputName,movedInputs,parseAssignment,validPlaces,validSwitches} from '../src/input/InputPlaces.js';
import {Preferences} from '../src/cloud/Preferences.js';
import {AircraftSwitches} from '../src/input/AircraftSwitches.js';
import {readFileSync} from 'node:fs';
import {Quaternion,Vector3} from 'three';
import {RateSettings,flapLimits} from '../src/input/RateSettings.js';
import {FlightControls} from '../src/physics/FlightControls.js';
import {Transmitter} from '../src/input/Transmitter.js';

const storage=t=>{
  const values=new Map();
  globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  t.after(()=>{delete globalThis.localStorage;});
  return values;
};
const device=(id='A')=>({id,index:0,connected:true,axes:[0,0,0,0,-1,-1],buttons:Array.from({length:4},()=>({pressed:false,value:0}))});
const make=(pad,names={})=>{
  const s=new AircraftSwitches({currentPad:()=>pad,placeName:i=>names[i]??'',settings:{axis:{roll:0,pitch:1,yaw:3,throttle:2}}},()=>true,new EventTarget());
  s.reset({default_tx_profile:{},aircraft_physics:{ground_and_damage:{retractable:true},control_dynamics:{max_throw_deg:{flap_landing:30}}}});
  s.read({});
  return s;
};

test('sticks follow the layout in use for either mode',()=>{
  const axis={roll:0,pitch:1,yaw:3,throttle:2};
  assert.deepEqual(guessSticks({axis,mode:1}),{'axis:3':'LX','axis:1':'LY','axis:0':'RX','axis:2':'RY'});
  assert.deepEqual(guessSticks({axis,mode:2}),{'axis:3':'LX','axis:2':'LY','axis:0':'RX','axis:1':'RY'});
  assert.equal(inputName('button:1'),'버튼 2');
});

test('movement and stored values are checked',()=>{
  assert.deepEqual(movedInputs({axes:[0,-1],buttons:[false]},{axes:[.1,0],buttons:[true]}).map(m=>m.key),['button:0','axis:1']);
  const store=new Preferences(),key='sagot.tx.places.v1.TX16S';
  store.connect({version:1,values:{[key]:{'button:1':'SA'},'sagot.tx.switches.v1.TX16S':{gear:'button:1,on,s210',flap:'axis:4'}}});
  assert.deepEqual(store.snapshot().values[key],{'button:1':'SA'});
  for(const bad of [null,[],{'button:x':'SA'},{'button:1':'<b>'}])assert.ok(!validPlaces(bad));
  for(const bad of [null,{gear:'button:1,x'},{boom:'axis:1'}])assert.ok(!validSwitches(bad));
  assert.deepEqual(parseAssignment('button:1'),{input:'button:1',latched:false,stages:[0,1,2]});
});

test('two switches with swapped names trade places on every aircraft',t=>{
  const values=storage(t);
  Object.defineProperty(localStorage,'length',{get:()=>values.size});localStorage.key=i=>[...values.keys()][i];
  values.set('sagot.tx.craftswitches.v1.other/A',JSON.stringify({gear:'axis:4,s210',rate:'button:1'}));
  values.set('sagot.tx.craftswitches.v1.other/B',JSON.stringify({gear:'axis:4'}));
  const pad=device(),s=new AircraftSwitches({aircraft:'mine',currentPad:()=>pad,placeName:()=>'',settings:{axis:{roll:0,pitch:1,yaw:3,throttle:2}}},()=>true,new EventTarget());
  s.load(pad);s.assign('gear','axis:4');s.assign('flap','axis:5');
  s.exchange(['axis:4'],['axis:5','button:2']);
  assert.deepEqual([s.mapping.gear,s.mapping.flap],['axis:5','axis:4']);
  assert.deepEqual(s.modes.gear.stages,[2,1,0]);
  const read=k=>JSON.parse(values.get('sagot.tx.craftswitches.v1.'+k));
  assert.deepEqual(read('mine/A'),{gear:'axis:5,s210',flap:'axis:4'});
  assert.deepEqual(read('other/A'),{gear:'axis:5,s210',rate:'button:1'});
  assert.deepEqual(read('other/B'),{gear:'axis:4'});
});

test('one switch never works two functions, also in settings saved earlier',t=>{
  const values=storage(t);
  values.set('sagot.tx.switches.v1.A',JSON.stringify({flap:'button:1',gear:'button:1',rate:'axis:2',gyro:'axis:5'}));
  const s=make(device(),{'axis:5':'SB','button:3':'SB'});
  assert.deepEqual(s.mapping,{gear:'button:1',flap:'',gyro:'axis:5',rate:'',brake:'',reverse:''}); // axis 3 is a stick
  assert.equal(s.assign('flap','button:1'),'gear');
  assert.equal(s.assign('flap','button:3'),'gyro'); // same physical switch
  assert.equal(s.mapping.flap,'');
  assert.equal(s.assign('flap','axis:4'),null);
  assert.equal(JSON.parse(values.get('sagot.tx.switches.v1.A')).flap,'axis:4');
});

test('a three-position switch sets three flap stages, a lever moves the gear both ways',t=>{
  storage(t);
  const pad=device(),s=make(pad);
  s.assign('flap','axis:4');s.assign('gear','button:1',{latched:true});
  const flaps=v=>{pad.axes[4]=v;return s.read({}).flap;};
  assert.deepEqual([-1,0,1].map(flaps),[0,1,2]);
  s.tune('flap',{stages:[2,1,0]});
  assert.deepEqual([-1,0,1].map(flaps),[2,1,0]);
  const gear=on=>{pad.buttons[1].pressed=on;return s.read({}).gearDown;};
  assert.deepEqual([true,false,false,true].map(gear),[true,false,false,true]);
  const again=make(pad);
  assert.deepEqual([again.modes.gear.latched,again.modes.flap.stages],[true,[2,1,0]]);
});

test('gear on SC: up raises, middle does nothing, down lowers; any start position is safe',t=>{
  const values=storage(t);
  for(const start of [-1,0,1]){
    const pad=device(),s=make(pad);
    pad.axes[5]=start;s.assign('gear','axis:5');
    const down=v=>{pad.axes[5]=v;return s.read({}).gearDown;};
    assert.deepEqual([start,start].map(down),[true,true]);
    assert.deepEqual([0,-1,0,1,0,-1].map(down),[true,false,false,true,true,false]);
  }
  // Settings saved before keep their direction.
  values.set('sagot.tx.switches.v1.A','{"gear":"axis:5"}');
  assert.deepEqual(make(device()).modes.gear.stages,[0,1,2]);
});

test('a momentary switch steps on',t=>{
  storage(t);
  const pad=device(),s=make(pad);
  s.assign('flap','button:0',{latched:false});s.read({});
  const press=()=>{pad.buttons[0].pressed=true;s.read({});pad.buttons[0].pressed=false;return s.read({}).flap;};
  assert.deepEqual([press(),press(),press()],[1,2,0]);
});

test('a brake dial stays proportional and can be turned round',t=>{
  storage(t);
  const pad=device(),s=make(pad);s.assign('brake','axis:4');
  const brake=v=>{pad.axes[4]=v;return s.read({}).brake;};
  assert.deepEqual([-1,-.5,0,1].map(brake),[0,.25,.5,1]);
  s.tune('brake',{stages:[2,1,0]});
  assert.deepEqual([-1,0,1].map(brake),[1,.5,0]);
});

test('flap angles and travel stay within the aircraft and its defaults stay exact',t=>{
  storage(t);
  for(const file of ['fms_voodoo_1100mm','freewing_vulcan_70mm']){
    const config=JSON.parse(readFileSync(new URL('../data/aircrafts/'+file+'.json',import.meta.url)));
    const limit=flapLimits(config),rates=new RateSettings(config),still=new Quaternion(),zero=new Vector3();
    const run=(flap,seconds)=>{
      const c=new FlightControls(config);rates.apply(c);
      for(let i=0;i<seconds*240;i++)c.update({flap,gyro:0},0,still,zero,1/240);
      return c.actual.flap*180/Math.PI;
    };
    assert.ok(!rates.changed);
    assert.ok(Math.abs(run(1,8)-limit.mid)<.01&&Math.abs(run(2,8)-limit.max)<.01);
    assert.equal(rates.setFlap('full',80),limit.max);
    // One stage takes half a second, up or down, however large it is.
    assert.equal(limit.seconds,.5);
    assert.ok(Math.abs(run(1,.25)-limit.mid/2)<.2&&Math.abs(run(1,.5)-limit.mid)<.2);
    assert.ok(Math.abs(run(2,.75)-(limit.mid+limit.max)/2)<.2&&run(2,.97)<limit.max&&Math.abs(run(2,1.01)-limit.max)<.01);
    assert.equal(rates.setFlap('seconds',0),limit.quickest);
    assert.equal(rates.setFlap('mid',99),limit.max);
    rates.setFlap('mid',10);rates.setFlap('full',30);rates.setFlap('seconds',2);
    assert.ok(Math.abs(run(1,8)-10)<.01&&Math.abs(run(2,8)-30)<.01);
    assert.ok(Math.abs(run(2,2)-10)<.3&&Math.abs(run(2,3)-20)<.3);
    assert.equal(new RateSettings(config).values.flap.mid,10);
    rates.restoreFlap();assert.ok(!rates.changed);
  }
});

test('trying switches in a paused flight leaves that flight alone',t=>{
  storage(t);
  const pad=device(),s=make(pad);
  s.assign('gear','axis:5');s.assign('flap','axis:4');
  pad.axes[5]=1;pad.axes[4]=-1;s.read({});
  const tried=(gear,flap)=>{pad.axes[5]=gear;pad.axes[4]=flap;const c=s.preview({});return [c.gearDown,c.flap];};
  assert.deepEqual(tried(-1,1),[false,2]);
  assert.deepEqual(tried(0,0),[false,1]);
  assert.deepEqual([s.gearDown,s.flap],[true,0]);
  s.trial=null;
  assert.deepEqual([s.gearDown,s.flap],[true,0]);
});

test('every aircraft keeps its own switches, channels, directions and trims',t=>{
  const values=storage(t),pad=device(),tx=new Transmitter(null,new EventTarget(),()=>[pad]);
  // Settings from before belonged to all aircraft; each one starts from them.
  tx.selectDevice(pad);tx.settings.reverse.throttle=true;tx.settings.calibration[2]={min:-.9,max:.9,center:0};tx.save();
  values.set('sagot.tx.switches.v1.A','{"gear":"axis:5,s210","flap":"axis:4"}');
  const s=new AircraftSwitches(tx,()=>true,new EventTarget());
  const on=id=>{tx.useAircraft(id);s.load(pad);return tx.settings;};
  on('one');assert.equal(s.mapping.gear,'axis:5');assert.equal(tx.settings.reverse.throttle,true);
  s.assign('gear','button:1');s.tune('flap',{stages:[2,1,0]});
  tx.settings.trim.roll=5;tx.settings.reverse.throttle=false;tx.save();
  on('two');
  assert.deepEqual([s.mapping.gear,s.modes.flap.stages,tx.settings.trim.roll,tx.settings.reverse.throttle],['axis:5',[0,1,2],0,true]);
  tx.restoreChannels();s.clear();
  assert.deepEqual([s.mapping.gear,!!tx.settings.reverse.throttle],['',false]);
  on('one');
  assert.deepEqual([s.mapping.gear,s.modes.flap.stages,tx.settings.trim.roll],['button:1',[2,1,0],5]);
  on('three');
  assert.deepEqual([s.mapping.gear,tx.settings.reverse.throttle],['axis:5',true]);
  // Calibration describes the sticks themselves.
  tx.settings.calibration[2]={min:-.8,max:.8,center:0};tx.save();
  assert.equal(on('one').calibration[2].max,.8);
  on('two');assert.equal(s.mapping.gear,''); // a cleared aircraft stays cleared
  const store=new Preferences();store.connect(null,{length:values.size,key:i=>[...values.keys()][i],getItem:k=>values.get(k)});
  assert.equal(Object.keys(store.snapshot().values).length,values.size);
});

test('a radio used before is selected again, but not over keyboard flight',t=>{
  const values=storage(t),pad=device(),target=new EventTarget();
  const tx=new Transmitter(null,target,()=>[pad]);
  tx.reconnect();assert.equal(tx.device,null);
  values.set('sagot.tx.v1.A','{}');
  tx.throttle=.5;tx.reconnect();assert.equal(tx.device,null);
  tx.throttle=0;tx.reconnect();assert.equal(tx.device.id,'A');
});

test('a login with the radio connected takes over its calibration and switches for the aircraft',t=>{
  const values=storage(t),pad=device('Radio');
  const tx=new Transmitter(null,new EventTarget(),()=>[pad]);
  t.after(()=>tx.dispose());
  tx.useAircraft('angel');tx.reconnect();
  assert.equal(tx.device,null);
  const own={mode:2,rate:90,expo:25,axis:{roll:3,pitch:1,yaw:0,throttle:2},trim:{roll:4,pitch:0,yaw:0,throttle:0},reverse:{yaw:true},
    calibration:{3:{min:-.8,max:.9,center:.02}}};
  values.set('sagot.stickMode','2');
  values.set('sagot.tx.v1.Radio',JSON.stringify(own));
  values.set('sagot.tx.craft.v1.angel/Radio',JSON.stringify({...own,trim:{...own.trim,roll:7}}));
  values.set('sagot.tx.craftswitches.v1.angel/Radio','{"rate":"axis:5"}');
  const s=new AircraftSwitches(tx,()=>true,new EventTarget());
  tx.placeName=()=>'';
  s.store=null;
  tx.reload();s.load(tx.currentPad());
  assert.equal(tx.device.id,'Radio');
  assert.equal(tx.settings.trim.roll,7);
  assert.equal(tx.settings.calibration[3].max,.9);
  assert.equal(s.mapping.rate,'axis:5');
  // Logged out again: nothing of it stays behind.
  values.clear();s.store=null;
  tx.reload();s.load(tx.currentPad());
  assert.deepEqual([tx.settings.mode,tx.settings.trim.roll,tx.settings.calibration,s.mapping.rate],[1,0,{},'']);
});
