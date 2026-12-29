# ANGEL F3A dynamics

The flight model uses the reference geometry and 1.210 kg configuration in
`src/config/aircraft.js`. Aerodynamic coefficients, trim, principal moments,
landing gear and propeller effects in `src/config/angelTuning.js` are editable
simulation estimates. The CG is a tuning hypothesis. No flight log, scale,
balance, motor stand, or wind-tunnel validation has been performed.

## Runtime

Accumulate elapsed simulation time outside the model. Call
`flight.step(FLIGHT_STEP, inputs, wind)` once per 1/180 second. The integrator
advances world velocity and position using semi-implicit Euler, applies the
principal-axis angular equations with gyroscopic terms, and composes a
normalized body-to-world quaternion. Units are metres, kilograms, seconds
and radians, except compass angles in degrees and motor RPM.

- Call `new FlightDynamics(surfaceQuery)`, then `reset(groundPoint, headingDeg)`.
  The point lies on the ground. The rigid body origin is the approximate CG.
- Body axes are +X right, +Y up, −Z forward. World axes are +X east, +Y up,
  +Z south. Heading is clockwise from north.
- Throttle is 0 to 1. Pitch, roll and yaw are −1 to +1 with positive inputs
  producing nose up, right bank, right yaw respectively. Commands are rate
  limited to approximate servo and motor response.
- Wind direction is the bearing the wind comes from. A gust affects both
  horizontal flow and a small synthetic vertical perturbation.
- The electric model limits current to the 52 A ESC rating and tracks
  capacity, pack sag, RPM and static thrust. A pitch-speed approximation
  reduces thrust with forward speed. The motor temperature estimate is
  indicative only. The model lacks measured propeller curves and thermal
  protection data.
- The symmetric polar blends into flat-plate behavior after stall. Induced
  drag and lift vary with ground clearance. A slipstream estimate adds tail
  authority, and the propeller adds residual roll torque, asymmetric thrust
  and gyroscopic coupling.
- Three spring-damper contacts share a sampled local tangent plane. Lateral
  tire friction, tail steering and surface-dependent rolling resistance are
  approximate. The obstacle and wingtip checks do not resolve detailed
  aircraft geometry, individual wheel steps or passage beneath a bridge.
  Impact terminates motion until reset.

## Regression checks

Run `node --test tests/flight.test.js` with Three.js installed. These synthetic
scenarios exercise signs, units, control response, takeoff, inverted flight,
landing and terminal conditions. They do not establish real-aircraft accuracy.
For calibration, capture measured mass, CG, trim, control throws, thrust/current
curves and timed maneuvers with the same battery and propeller.
