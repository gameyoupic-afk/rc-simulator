// Editable approximations for the ANGEL reference configuration.
// None of these coefficients have been identified from wind-tunnel or flight data.
export const angelTuning = {
  status: 'estimated',
  density: 1.225,                    // kg/m³
  inertia: { x: 0.112, y: 0.153, z: 0.055 }, // pitch, yaw, roll, kg m²
  cgMac: 0.29,
  neutralPointMac: 0.415,
  trimAlpha: 0.051,                // radians
  liftSlope: 4.7,                  // per radian
  stallAlpha: 0.255,
  stallBlendWidth: 0.19,
  zeroLiftDrag: 0.037,
  inducedDrag: 0.081,
  crossflowDrag: 1.16,
  sideForceSlope: 0.69,
  pitchControl: 0.23,
  yawControl: 0.059,
  rollControl: 0.082,
  pitchDamping: 7.2,
  yawDamping: 0.28,
  rollDamping: 0.45,
  yawStability: 0.128,
  servoRate: 5.6,                  // full deflections per second
  propInertia: 0.000065,           // kg m²
  residualTorque: 0.022,            // residual Nm at 10000 rpm after trim
  pFactorArm: 0.026,               // m per unit sin(alpha)
  slipstreamGain: 0.13,
  staticFriction: 0.11,
  gearHeight: 0.17,                // m at rest
  gearStiffness: 1800,             // N/m, total
  gearDamping: 76,                 // N s/m, total
  halfTrack: 0.157,
  mainAhead: 0.065,
  tailBehind: 0.47,
  noseArm: 0.35,                  // m from model origin to spinner
  tailArm: 0.70,                  // m to rear fuselage
  maxGearTravel: 0.12,            // m, provisional damage limit
  maxLandingSink: 4.2,             // m/s
  maxSteering: 0.48,               // radians
};
