// First-order electric powertrain model for the ANGEL F3A reference setup.
// This is an explicitly unvalidated approximation, not a motor/propeller test curve.
export class ElectricPowertrain {
  constructor({
    nominalVoltageV = 14.8,
    capacityAh = 2.2,
    motorKv = 860,
    motorResistanceOhm = 0.0258,
    motorNoLoadCurrentA = 1.3,
    escCurrentLimitA = 52,
    estimatedLoadedRpmAtFullThrottle = 10000,
    estimatedStaticThrustKgfAtReferenceRpm = 2.2,
    referenceRpm = 10000
  } = {}) {
    Object.assign(this, {
      nominalVoltageV, capacityAh, motorKv, motorResistanceOhm,
      motorNoLoadCurrentA, escCurrentLimitA,
      estimatedLoadedRpmAtFullThrottle,
      estimatedStaticThrustKgfAtReferenceRpm, referenceRpm
    });
    this.reset();
  }

  reset() {
    this.usedCapacityAh = 0;
    this.motorTemperatureC = 25;
  }

  update(throttleInput, dtSeconds, ambientTemperatureC = 20) {
    const dt = Math.max(0, Math.min(dtSeconds, 0.1));
    // Approximate open-circuit voltage and pack exhaustion. Neither curve is telemetry.
    const remaining = clamp(1 - this.usedCapacityAh / this.capacityAh, 0, 1);
    const throttle = remaining > 0 ? clamp(throttleInput, 0, 1) : 0;
    const openCircuitV = this.nominalVoltageV * (0.9 + 0.15 * remaining);
    // A simplified load curve. The 52 A ESC limit is enforced independently
    // of the motor's stated 65 A / 30 s capability.
    const requestedCurrentA = this.motorNoLoadCurrentA * throttle +
      (this.escCurrentLimitA - this.motorNoLoadCurrentA) * throttle * throttle;
    const currentA = Math.min(requestedCurrentA, this.escCurrentLimitA);
    const terminalVoltageV = Math.max(0, openCircuitV -
      currentA * 0.012); // provisional pack+supply sag resistance
    const rpm = this.estimatedLoadedRpmAtFullThrottle * throttle *
      (terminalVoltageV / this.nominalVoltageV);
    const thrustKgf = this.estimatedStaticThrustKgfAtReferenceRpm *
      Math.pow(rpm / this.referenceRpm, 2);
    const electricalPowerW = terminalVoltageV * currentA;

    this.usedCapacityAh = Math.min(this.capacityAh, this.usedCapacityAh + currentA * dt / 3600);
    const capacityUsed = clamp(this.usedCapacityAh / this.capacityAh, 0, 1);
    // Simple thermal state for UI feedback only; not a validated thermal network.
    this.motorTemperatureC += (currentA * currentA * this.motorResistanceOhm * 0.0008 -
      (this.motorTemperatureC - ambientTemperatureC) * 0.025) * dt;

    return {
      throttle,
      currentA,
      terminalVoltageV,
      rpm,
      thrustN: thrustKgf * 9.80665,
      thrustKgf,
      electricalPowerW,
      capacityUsed,
      motorTemperatureC: this.motorTemperatureC,
      escCurrentLimitA: this.escCurrentLimitA,
      status: "estimated-unvalidated"
    };
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
