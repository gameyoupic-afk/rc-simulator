// Draft only. Neither the device profile nor its stored copy is changed until save.
export class StickCalibration {
  constructor({ axis, reverse }) {
    this.axis = { ...axis };
    this.reverseThrottle = !!reverse.throttle;
    this.step = 0;
    this.ranges = {};
  }

  sample(axes) {
    const ready = {};
    for (const [key, index] of Object.entries(this.axis)) {
      const value = axes[index];
      ready[key] = false;
      if (!Number.isFinite(value)) continue;
      const r = this.ranges[index] ??= { min: value, max: value };
      if (this.step === 0) {
        r.min = Math.min(r.min, value);
        r.max = Math.max(r.max, value);
      }
      const span = r.max - r.min;
      if (span <= 0.45) continue;
      const fraction = (value - r.min) / span;
      if (this.step === 0) ready[key] = true;
      else if (key === 'throttle') ready[key] = (this.reverseThrottle ? fraction : 1 - fraction) <= 0.035;
      else ready[key] = this.step === 2 || Math.abs(fraction - 0.5) <= 0.15;
    }
    return ready;
  }

  advance(axes) {
    if (!Object.values(this.sample(axes)).every(Boolean)) return false;
    if (this.step === 1) {
      for (const [key, index] of Object.entries(this.axis)) {
        const r = this.ranges[index];
        r.center = key === 'throttle' ? (r.min + r.max) / 2 : axes[index];
      }
    }
    this.step++;
    return true;
  }
}
