// Lightweight, deterministic flight model scaffold.
// Replace placeholder coefficients with measured aircraft data before tuning.
export class FlightDynamics {
  constructor({ massKg = 5, maxThrustN = 35, dragCoefficient = 0.035, liftCoefficient = 0.8 } = {}) {
    this.massKg = massKg;
    this.maxThrustN = maxThrustN;
    this.dragCoefficient = dragCoefficient;
    this.liftCoefficient = liftCoefficient;
    this.reset();
  }

  reset() {
    this.position = { x: 0, y: 2, z: 0 };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.pitch = 0;
    this.roll = 0;
    this.yaw = 0;
    this.angularVelocity = { pitch: 0, roll: 0, yaw: 0 };
  }

  step(input, dt, wind = { x: 0, y: 0, z: 0 }) {
    const h = Math.min(Math.max(dt, 0), 1 / 30);
    const throttle = clamp(input.throttle ?? 0, 0, 1);
    const speed = magnitude(this.velocity);
    const airspeed = magnitude({
      x: this.velocity.x - wind.x,
      y: this.velocity.y - wind.y,
      z: this.velocity.z - wind.z
    });
    const forward = {
      x: Math.sin(this.yaw) * Math.cos(this.pitch),
      y: Math.sin(this.pitch),
      z: Math.cos(this.yaw) * Math.cos(this.pitch)
    };
    const thrust = this.maxThrustN * throttle;
    const drag = this.dragCoefficient * airspeed * airspeed;
    const lift = this.liftCoefficient * airspeed * airspeed * Math.cos(this.roll);
    const ax = (forward.x * (thrust - drag)) / this.massKg;
    const ay = (lift - this.massKg * 9.81) / this.massKg;
    const az = (forward.z * (thrust - drag)) / this.massKg;

    this.velocity.x += ax * h;
    this.velocity.y += ay * h;
    this.velocity.z += az * h;
    this.position.x += this.velocity.x * h;
    this.position.y = Math.max(0.05, this.position.y + this.velocity.y * h);
    this.position.z += this.velocity.z * h;

    this.angularVelocity.roll += ((input.aileron ?? 0) * 1.8 - this.angularVelocity.roll * 2.2) * h;
    this.angularVelocity.pitch += ((input.elevator ?? 0) * 1.3 - this.angularVelocity.pitch * 2.0) * h;
    this.angularVelocity.yaw += ((input.rudder ?? 0) * 0.8 - this.angularVelocity.yaw * 2.0) * h;
    this.roll += this.angularVelocity.roll * h;
    this.pitch = clamp(this.pitch + this.angularVelocity.pitch * h, -1.2, 1.2);
    this.yaw += this.angularVelocity.yaw * h;

    return { position: { ...this.position }, velocity: { ...this.velocity }, speed, airspeed, pitch: this.pitch, roll: this.roll, yaw: this.yaw };
  }
}

function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
function magnitude(v) { return Math.hypot(v.x, v.y, v.z); }
