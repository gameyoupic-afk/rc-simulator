import test from 'node:test';
import assert from 'node:assert/strict';
import { StickCalibration } from '../src/input/StickCalibration.js';
import { Transmitter } from '../src/input/Transmitter.js';

function draft(reverse = false) {
  return new StickCalibration({axis:{yaw:0,pitch:1,roll:2,throttle:3}, reverse:{throttle:reverse}});
}

test('all assigned channels need travel, finite samples and a believable neutral', () => {
  const c = draft();
  c.sample([-.8,-.9,-.7,-.6]);
  assert.equal(c.advance([.9,.8,-.5,.8]), false);
  assert.equal(c.advance([.9,.8,.7,.8]), true);
  assert.equal(c.advance([0,.65,0,.8]), false);
  assert.equal(c.advance([0,0,NaN,.8]), false);
  assert.equal(c.advance([0,0,0,0]), false);
  assert.equal(c.advance([0,-.05,.1,.8]), true);
  assert.deepEqual(c.ranges[2], {min:-.7, max:.7, center:.1});
  assert.equal(c.advance([0,0,0,-.6]), false);
  assert.equal(c.advance([0,0,0,.8]), true);
});

test('reversed throttle requires its opposite endpoint twice', () => {
  const c = draft(true);
  c.sample([-1,-1,-1,-1]);
  c.advance([1,1,1,1]);
  for (let i = 0; i < 2; i++) {
    assert.equal(c.advance([0,0,0,1]), false);
    assert.equal(c.advance([0,0,0,-1]), true);
  }
});

test('an unfinished draft never drives a plane or overwrites the profile', () => {
  const pad = {id:'virtual',index:0,axes:[.9,0,0,1]};
  const tx = new Transmitter(null, new EventTarget(), () => [pad]);
  tx.selectDevice(pad);
  tx.settings.calibration[1] = {min:-.8,max:.8,center:.1};
  const previous = JSON.stringify(tx.settings);
  tx.sweep = new StickCalibration(tx.settings);
  tx.sweep.sample(pad.axes);
  assert.deepEqual(tx.read(.01), {roll:0,pitch:0,yaw:0,throttle:0});
  tx.cancelCalibration();
  assert.equal(JSON.stringify(tx.settings),previous);
  assert.equal(tx.armed,false);
  tx.dispose();
});
