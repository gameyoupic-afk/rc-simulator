import { Quaternion, Vector3 } from 'three';
import { aircraftRegistry, defaultAircraftId } from '../config/aircraft.js';
import { angelTuning } from '../config/angelTuning.js';
import { ElectricPowertrain } from '../physics/ElectricPowertrain.js';

import { FLIGHT_STEP } from "./PhysicsClock.js";
export { FLIGHT_STEP };
const G = 9.80665;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const UP = new Vector3(0, 1, 0);
const paved = new Set(['runway', 'bridge', 'road', 'concrete']);

// Body +X right, +Y up, -Z nose. Rates and moments are in body axes.
// Positive input = nose up, bank right, yaw right. Wind bearings are FROM.
export class FlightDynamics {
  constructor(surfaceQuery, tuning = {}, aircraft = aircraftRegistry[defaultAircraftId]) {
    this.surfaceQuery = surfaceQuery;
    this.tuning = { ...angelTuning, ...tuning };
    this.massKg = aircraft.mass.allUpKg;
    this.geometry = aircraft.geometry;
    const { battery, propeller, motor, esc } = aircraft.propulsion;
    this.pitchM = propeller.pitchIn * 0.0254;
    this.diskArea = Math.PI * (propeller.diameterIn * 0.0127) ** 2;
    this.motor = new ElectricPowertrain({
      nominalVoltageV: battery.nominalVoltageV,
      capacityAh: battery.capacityMahMin / 1000,
      motorKv: motor.kvRpmPerVolt,
      motorNoLoadCurrentA: motor.noLoadCurrentA,
      motorResistanceOhm: motor.windingResistanceOhm,
      escCurrentLimitA: esc.currentLimitA
    });
    this.position = new Vector3();
    this.velocity = new Vector3();
    this.quaternion = new Quaternion();
    this.angularVelocity = new Vector3();
    this.air = new Vector3();
    this.force = new Vector3();
    this.torque = new Vector3();
    this.inverse = new Quaternion();
    this.rotationStep = new Quaternion();
    this.axis = new Vector3();
    this.localUp = new Vector3();
    this.localVelocity = new Vector3();
    this.load = new Vector3();
    this.contactVelocity = new Vector3();
    this.moment = new Vector3();
    const { gearHeight, gearStiffness, halfTrack, mainAhead, tailBehind } = this.tuning;
    this.gearHeight = gearHeight;
    const y = -gearHeight - this.massKg * G / gearStiffness;
    const tailFraction = mainAhead / (mainAhead + tailBehind);
    this.wheels = [
      { arm: new Vector3(-halfTrack, y, -mainAhead), share: (1 - tailFraction) / 2 },
      { arm: new Vector3(halfTrack, y, -mainAhead), share: (1 - tailFraction) / 2 },
      { arm: new Vector3(0, y, tailBehind), share: tailFraction, steers: true }
    ];
    this.reset();
  }

  reset(position = new Vector3(), headingDeg = 0) {
    this.position.copy(position);
    this.position.y += this.gearHeight;
    this.velocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0, 0);
    this.quaternion.setFromAxisAngle(UP, -headingDeg * Math.PI / 180);
    this.servos = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
    this.motor.reset();
    this.power = this.motor.update(0, 0);
    this.battery = 1;
    this.rpm = this.airspeed = this.alpha = this.time = 0;
    this.grounded = true;
    this.crashed = false;
    this.crashReason = '';
    this.impact = null;
    this.wasFlying = false;
    this.touchdownTime = 0;
    this.landedUntil = 0;
    this.agl = this.gearHeight;
    this.surface = null;
    this.surfaceX = this.surfaceZ = Infinity;
    return this;
  }

  // Reuse a local tangent plane between nearby samples. Near the ground,
  // refresh within 8 cm. A surface outside the modeled area is not a runway.
  heightAboveGround() {
    const { x, y, z } = this.position;
    const radius = this.agl > 2 ? 0.45 : 0.08;
    if ((x - this.surfaceX) ** 2 + (z - this.surfaceZ) ** 2 > radius ** 2) {
      this.surface = this.surfaceQuery?.sample(x, z) ?? { hit: true, surface: 'runway', height: 0 };
      this.surfaceX = x;
      this.surfaceZ = z;
    }
    const normal = this.surface.normal;
    const slope = normal && normal.y > 0.3
      ? ((x - this.surfaceX) * normal.x + (z - this.surfaceZ) * normal.z) / normal.y : 0;
    this.agl = y - (this.surface.height ?? 0) + slope;
    return this.agl;
  }

  step(dt, inputs = {}, wind = {}) {
    if (this.crashed || !(dt > 0)) return this;
    // The normal caller supplies one FLIGHT_STEP. Keep larger advances stable.
    if (dt > FLIGHT_STEP + 1e-10) {
      const n = Math.ceil(Math.min(dt, 0.25) / FLIGHT_STEP);
      for (let i = 0; i < n; i++) this.step(Math.min(dt, 0.25) / n, inputs, wind);
      return this;
    }
    this.time += dt;
    const { servos, tuning, inverse, localVelocity, velocity, quaternion, air } = this;
    for (const key of ['pitch', 'yaw', 'roll', 'throttle']) {
      const limit = (key === 'throttle' ? 3.5 : tuning.servoRate) * dt;
      const demand = clamp(inputs[key] ?? 0, key === 'throttle' ? 0 : -1, 1);
      servos[key] += clamp(demand - servos[key], -limit, limit);
    }
    this.power = this.motor.update(servos.throttle, dt);
    this.rpm = this.power.rpm;
    this.battery = 1 - this.power.capacityUsed;
    const height = this.heightAboveGround();
    const bearing = (wind.directionDeg ?? 0) * Math.PI / 180;
    const gust = wind.gustMps ?? 0;
    const speed = Math.max(0, (wind.speedMps ?? 0) + gust);
    const turbulence = 0.18 * gust * Math.sin(4 * this.time) * clamp(height, 0, 1);
    inverse.copy(quaternion).conjugate();
    localVelocity.copy(velocity).applyQuaternion(inverse);
    air.set(Math.sin(bearing) * speed, -turbulence, -Math.cos(bearing) * speed)
      .add(velocity).applyQuaternion(inverse);
    this.airspeed = air.length();
    this.aerodynamics(height);
    // Static tire friction at rest prevents wind-induced creep on level pavement.
    if (!this.wasFlying && this.grounded && Math.abs(height - this.gearHeight) < 0.002 &&
        this.surface.hit && this.surface.surface !== 'water' && this.surface.surface !== 'obstacle' &&
        (this.surface.normal?.y ?? 1) > 0.9999 && this.velocity.lengthSq() < 0.0025 &&
        this.angularVelocity.lengthSq() < 0.01 && this.quaternion.x ** 2 + this.quaternion.z ** 2 < 0.0001 &&
        this.force.length() < tuning.staticFriction * this.massKg * G) {
      this.angularVelocity.set(0, 0, 0);
      this.velocity.set(0, 0, 0);
      return this;
    }
    this.grounded = false;
    if (height < 0.8) this.contact(height);
    if (this.crashed) return this;
    // Wait through the initial gear rebound before announcing a landing.
    if (height > this.gearHeight + 0.25) {
      this.wasFlying = true;
      this.landedUntil = 0;
    }
    this.touchdownTime = this.grounded ? this.touchdownTime + dt : 0;
    if (this.wasFlying && this.touchdownTime >= 0.2) {
      this.landedUntil = this.time + 1.6;
      this.wasFlying = false;
    }
    this.integrate(dt);
    return this;
  }

  aerodynamics(height) {
    const { tuning: t, servos: s, air, angularVelocity: w, airspeed: v } = this;
    const { wingAreaM2: area, wingspanM: span, meanGeometricChordM: chord } = this.geometry;
    const forward = -air.z;
    const planeSpeed = Math.hypot(forward, air.y);
    this.alpha = planeSpeed > 0.01 ? Math.atan2(-air.y, forward) : 0;
    const betaSin = air.x / Math.max(0.01, v);
    const qS = 0.5 * t.density * area * v * v;
    const qWing = 0.5 * t.density * area * planeSpeed ** 2;
    const pitchSpeed = this.pitchM * this.rpm / 60;
    this.thrustN = this.power.thrustN * clamp(1 - (Math.max(0, forward) /
      Math.max(0.01, pitchSpeed)) ** 1.65, 0, 1);
    const wash = t.slipstreamGain * this.thrustN * area / this.diskArea;
    const tailQ = qS + wash;
    // Blend the symmetric attached-flow polar into flat-plate crossflow.
    const a = this.alpha;
    const k = clamp((Math.abs(a) - t.stallAlpha) / t.stallBlendWidth, 0, 1);
    const separated = k * k * (3 - 2 * k);
    const cl = t.liftSlope * a * (1 - separated) + 0.86 * Math.sin(2 * a) * separated;
    const ground = clamp(1 - height / span, 0, 1) ** 2;
    const lift = qWing * cl * (1 + 0.09 * ground);
    const drag = qS * (t.zeroLiftDrag + t.inducedDrag * cl ** 2 * (1 - 0.56 * ground)
      + t.crossflowDrag * Math.sin(a) ** 2 * separated + 0.35 * betaSin ** 2);
    const liftScale = lift / Math.max(planeSpeed, 0.01);
    this.force.copy(air).multiplyScalar(-drag / Math.max(0.01, v));
    this.force.x -= qS * t.sideForceSlope * betaSin + tailQ * 0.105 * s.yaw;
    this.force.y += forward * liftScale;
    this.force.z += air.y * liftScale - this.thrustN;

    const reducedRate = 0.5 / Math.max(v, 4);
    const trim = t.liftSlope * t.trimAlpha;
    const stability = (t.neutralPointMac - t.cgMac) * (trim - cl);
    const gyro = t.propInertia * this.rpm * Math.PI / 30;
    this.torque.set(
      chord * (qWing * stability + tailQ * t.pitchControl * s.pitch
        - tailQ * t.pitchDamping * w.x * chord * reducedRate) + gyro * w.y,
      -span * (qS * t.yawStability * betaSin + tailQ * t.yawControl * s.yaw
        + tailQ * t.yawDamping * w.y * span * reducedRate)
        + t.pFactorArm * this.thrustN * Math.sin(a) - gyro * w.x,
      -span * ((qS + 0.15 * wash) * t.rollControl * s.roll
        + (qS + wash) * t.rollDamping * w.z * span * reducedRate)
        + t.residualTorque * (this.rpm / 10000) ** 2
    );
  }

  contact(height) {
    const { surface, localUp: up, localVelocity, tuning: t, contactVelocity, load } = this;
    up.copy(surface.normal ?? UP).applyQuaternion(this.inverse);
    const normalDistance = height * (surface.normal?.y ?? 1);
    const wingClearance = normalDistance - Math.abs(up.x) * this.geometry.wingspanM / 2;
    const noseClearance = normalDistance - up.z * t.noseArm;
    const tailClearance = normalDistance + up.z * t.tailArm;
    const part = wingClearance < 0.015 ? (up.x > 0 ? 'left' : 'right')
      : noseClearance < 0.05 ? 'nose' : tailClearance < 0.045 ? 'tail'
      : up.y < 0 && normalDistance < 0.14 ? 'canopy' : null;
    if (part || this.wheels.some(({arm}) => normalDistance + arm.dot(up) < 0)) {
      if (!surface.hit) return this.crash('boundary');
      if (surface.surface === 'water') return this.crash('water');
      if (surface.surface === 'obstacle') return this.crash('obstacle', part);
      if (part) return this.crash('airframe', part);
    }
    const rolling = paved.has(surface.surface) ? 0.025 : 0.13;
    for (const { arm, share, steers } of this.wheels) {
      const compression = -(normalDistance + arm.dot(up));
      if (compression <= 0) continue;
      contactVelocity.crossVectors(this.angularVelocity, arm).add(localVelocity);
      const sink = -contactVelocity.dot(up);
      if (sink > t.maxLandingSink || compression > t.maxGearTravel) return this.crash('impact', 'gear', sink);
      const reaction = Math.max(0, t.gearStiffness * compression + t.gearDamping * sink) * share;
      if (reaction <= 0) continue;
      this.grounded = true;
      const steer = steers ? t.maxSteering * this.servos.yaw : 0;
      const sideSlip = contactVelocity.x * Math.cos(steer) - contactVelocity.z * Math.sin(steer);
      const friction = -0.78 * reaction * Math.tanh(3.5 * sideSlip);
      load.copy(up).multiplyScalar(reaction);
      load.x += friction * Math.cos(steer);
      load.z -= friction * Math.sin(steer) + rolling * reaction * Math.tanh(5 * contactVelocity.z);
      this.force.add(load);
      this.torque.add(this.moment.crossVectors(arm, load));
    }
  }

  integrate(dt) {
    const { velocity, angularVelocity: w, quaternion, torque, axis } = this;
    velocity.addScaledVector(this.force.applyQuaternion(quaternion), dt / this.massKg);
    velocity.y -= G * dt;
    this.position.addScaledVector(velocity, dt);
    // Euler's rigid body equations in the principal frame.
    const { x, y, z } = this.tuning.inertia;
    const dx = (torque.x + (y - z) * w.y * w.z) / x;
    const dy = (torque.y + (z - x) * w.x * w.z) / y;
    const dz = (torque.z + (x - y) * w.x * w.y) / z;
    w.set(w.x + dt * dx, w.y + dt * dy, w.z + dt * dz);
    const rate = w.length();
    if (rate > 1e-9) {
      axis.copy(w).divideScalar(rate);
      quaternion.multiply(this.rotationStep.setFromAxisAngle(axis, rate * dt)).normalize();
    }
  }

  crash(reason, part, sink) {
    if (this.crashed) return;
    // Capture motion before the flight solver stops. Only solid impacts
    // create debris. Water and leaving the field are separate end states.
    if (reason === 'impact' || reason === 'airframe' || reason === 'obstacle') {
      const normal = (this.surface?.normal ?? UP).clone().normalize();
      this.impact = {
        part: part ?? 'body', normal, sink: Math.max(0, sink ?? -this.velocity.dot(normal)),
        velocity: this.velocity.clone(),
        spin: this.angularVelocity.clone().applyQuaternion(this.quaternion)
      };
    }
    this.grounded = false;
    this.airspeed = 0;
    this.crashed = true;
    this.crashReason = reason;
    this.rpm = 0;
    this.velocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0, 0);
  }
}
