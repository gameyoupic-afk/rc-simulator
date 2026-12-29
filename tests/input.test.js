import test from 'node:test';
import assert from 'node:assert/strict';
import { Transmitter } from '../src/input/Transmitter.js';

function setup() {
  const target = new EventTarget();
  const pads = [{ index: 0, id: 'Test USB', axes: [0, 0, 0, -1] }];
  const tx = new Transmitter(null, target, () => pads);
  const key = (code, down = true, repeat = false) => target.dispatchEvent(
    Object.assign(new Event(down ? 'keydown' : 'keyup'), { code, repeat }));
  return { tx, pads, target, key, sample: () => tx.read(1 / 60) };
}

test('keyboard ramps, short taps, emergency cut, blur and repeat interlock', () => {
  const { tx, target, key, sample } = setup();
  key('KeyW');
  for (let i = 0; i < 60; i++) sample();
  assert.equal(sample().throttle, 1);
  key('KeyW', false);
  key('ArrowDown');
  key('ArrowDown', false);
  assert.equal(sample().pitch, 0.52);
  assert.equal(sample().pitch, 0);
  key('KeyS');
  assert.ok(sample().throttle < 1);
  key('KeyX');
  assert.equal(sample().throttle, 0);
  key('KeyX', false);
  key('KeyW');
  assert.ok(sample().throttle > 0);
  target.dispatchEvent(new Event('blur'));
  key('KeyW', true, true);
  assert.equal(sample().throttle, 0);
  tx.dispose();
});

test('touch clamping and clearing never restore a previous keyboard throttle', () => {
  const { tx, key, sample } = setup();
  key('KeyW');
  sample();
  key('KeyW', false);
  tx.touch = { roll: 1.5, pitch: 0.4, yaw: -1.1, throttle: 0.7 };
  assert.deepEqual(sample(), { roll: 1, pitch: 0.4, yaw: -1, throttle: 0.7 });
  tx.touch = null;
  assert.equal(sample().throttle, 0);
  tx.dispose();
});

test('USB throttle needs low stick after selection, reset, cut and disconnect', () => {
  const { tx, pads, key, sample } = setup();
  const pad = pads[0];
  assert.equal(tx.settings.mode, 1);
  tx.selectDevice(pad);
  assert.deepEqual(tx.settings.axis, { yaw: 0, pitch: 1, roll: 2, throttle: 3 });
  assert.equal(sample().throttle, 0);
  pad.axes[3] = 1;
  sample();
  pad.axes[3] = -1;
  assert.equal(sample().throttle, 1);
  tx.reset();
  assert.equal(sample().throttle, 0);
  pad.axes[3] = 1;
  sample();
  key('KeyX');
  pad.axes[3] = -1;
  sample();
  key('KeyX', false);
  assert.equal(sample().throttle, 0);
  pads.pop();
  assert.equal(sample().throttle, 0);
  assert.equal(tx.label, '키보드');
  tx.dispose();
});

test('calibrated axes normalize asymmetry and apply expo, rate, reverse, trim', () => {
  const { tx, pads, sample } = setup();
  const pad = pads[0];
  tx.selectDevice(pad);
  tx.settings.calibration[2] = { min: -0.5, center: 0.15, max: 0.9 };
  pad.axes[2] = 0.15;
  assert.equal(sample().roll, 0);
  pad.axes[2] = 0.9;
  assert.equal(sample().roll, 0.9);
  tx.settings.reverse.roll = true;
  tx.settings.trim.roll = 10;
  assert.equal(sample().roll, -0.8);
  pad.axes[2] = 0.525;
  const expo = sample().roll;
  tx.settings.expo = 0;
  assert.ok(expo > sample().roll);
  tx.dispose();
});
