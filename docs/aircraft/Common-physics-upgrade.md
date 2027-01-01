# 전 기체 공통 물리와 착륙 · 2027-01-01

## 엔진 계약
- Three.js right-handed, +X right/+Y up/-Z forward. SI (angles converted to radians in the solver). CG is the rigid-body origin, G=9.81 m/s².
- Runtime: manifest → registry → ConfiguredFlight, all entries. Fixed 1/240 s semi-implicit Euler, attitude updated from integrated torque and gyroscopic term. Rendering is independent of the physics accumulator but both use the browser main thread. No direct stick-to-quaternion, fake lift, reduced gravity or velocity snap. SAFE alone commands corrective surfaces.
- For each wing strip, tail and fuselage component: point velocity v+ω×r minus local wind. Apply qS·CL/CD and r×F. Wing sections independently latch stall until below the hysteresis threshold. EDF and prop paths read their propulsion, power and servo values; estimates and reference targets are not measured polar data.
- Wheel contact normal closing speed drives asymmetric strut damping; spring force and friction are computed at each actual arm. Tire and bottom-out pulses use normal effective mass including inertia, with restitution once per contact/bottom-out entry. Damage threshold checks the single predicted/actual and accumulated shock impulse; static load is excluded from accumulation. Both surface types retain their actual rolling friction. AABB swept points cover solid object side/top strikes; no mesh-level material-fracture model.

## Ground schema
| Aircraft | Tire e | Bottom-out e | Sink threshold m/s | Gear type |
|---|---:|---:|---:|---|
| ANGEL F3A | 0.48 | 0.52 | 1.4 | taildragger |
| FMS P-51 Voodoo | 0.38 | 0.45 | 1.1 | taildragger |
| Freewing Vulcan 70mm | 0.42 | 0.50 | 1.3 | tricycle |

All configs: bump c = legacy c×0.65, rebound c = legacy c×0.30, bottom-out spring multiplier 8.0, asphalt restitution multiplier 1.0, grass 0.45. Missing optional legacy fields use the instructed defaults (tire 0.40, bottom-out 0.48, sink 1.2). K, stroke, gear/wing threshold, configuration, contact offsets, friction and retract values remain aircraft-specific. The original supplied Vulcan/Voodoo data is preserved other than extending the ground schema and adding a Voodoo visual-only blade envelope.

ANGEL: converted prior tuning to the standard data schema. Published wing dimensions and nominal reference mass were retained; unknown airfoil/tail/inertia, servo and propulsion values are provisional. Wheel minima from the previously registered scan have been used. Scan bounds 1.171×1.073 m differ from nominal wingspan/length 1.219×1.259 m; original model not stretched. Voodoo GLB blade triangles within the measured axial/radial envelope are separated only at runtime, preserving UVs/source GLB. Visual disk radius differs from nominal physics prop radius; root seam remains approximate. Merged gear and control surfaces still cannot be precisely articulated without a rigged asset.

## Field and experience
- Keep user-reviewed Sagot-ri 341.5×14 m surveyed asphalt and anchors. 0.75 m table / 0.5 m cones on shoulders are provisional training reference objects, not surveyed structures. Existing 5.2 m estimated windsock and landscape vegetation preserved.
- High 2048 / Ultra 4096 dynamic directional shadow, existing aircraft-depth/contact AO, procedural surface micro-normal and skid scuffs, fog, procedural high-dynamic-range sky/ground PMREM and subtle sun glare. Not an on-site photo HDRI, not volumetric atmosphere/CFD.
- Seeded advected 3D Perlin vector field plus logarithmic boundary layer and approximate orographic lift/lee rotor. Samples vary along span. Mast samples local field at cloth height, swivel integrated on the physics clock; vegetation uses shared gust data.
- LOS pilot eye 1.65 m above local ground, target vertical FOV 50° near →18° far, horizon target at 27.5% screen height when subject can still fit; high elevation prioritizes the aircraft. PIP appears beyond 80 m (hide below 77 m). Keyboard stick slew and return, USB calibration, expo/rate/trim, 3-axis gyro and reset. Procedural BPF, relative listener radial velocity Doppler, distance filtering, whoosh and impact chirps. F1 lift vectors and stall patches dynamically match strip count.

## Verification
`npm ci`, `npm test`, `node tools/browser.mjs local`. 85 regression tests passed, including all three takeoffs, zero dynamic pressure/no input torque, gravity, roll damping, hysteresis, same-drop comparison, asymmetric damping, bottom-out one-shot and failure thresholds, wind shear/space, swept collider, LOS horizon math, original Voodoo triangle conservation and windsock at 30/60/120 Hz. Actual browser rendering, USB and performance/flight validation remain distinct from algebraic tests. No RealFlight Evolution performance or fidelity equivalence/advantage claimed. Further work: measured aerodynamic polars and full nonlinear spin/landing identification, model rigging, environment textures from site, actual landing rate/attitude/impulse and flight logs, and GPU profiling.

Local browser smoke: Chromium 141 with SwiftShader, 800×450. The classic and survey terrains each loaded all three models, selected Voodoo (blade separation) and Vulcan, entered flight, switched LOS, F1, gear, flaps, gyro and rates, and reset to gear down using Space. Captures were visually reviewed; no browser errors reported. The legacy full 1920×1080 browser routine timed out waiting for its radio canvas on the software renderer, so full UI/timing/physical USB and high-end GPU performance remain unverified. Reproduce the smaller scenario with `CHROME_PATH=/path/to/chromium node tools/aircraft-smoke.mjs survey` (or classic).
