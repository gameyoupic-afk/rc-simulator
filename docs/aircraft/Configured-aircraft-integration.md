# JSON-driven RC aircraft integration · 2027-01-01

## Aircraft and coordinate contract

- Original attached manifest, Vulcan JSON/GLB and Voodoo JSON/GLB are copied without modification.
- Registered models: existing ANGEL F3A (legacy calibrated model), Freewing Vulcan 70 mm EDF 6S, FMS P-51 Voodoo 1100 mm 4S. Manifest entries load asynchronously; invalid configurations are disabled, model fetch failure blocks launch rather than substituting a fake model.
- Forward −Z, right +X, up +Y. The configured solver integrates the CG, and fixes the visual origin at the supplied CG offset. Ground contacts and aerodynamic/thrust arms are relative to CG. No model rescaling; nominal and actual bounds can differ.

## Parameter-to-code map

The JSON is the authoritative input, not an asserted manufacturer specification. All fields are retained. Values that are metadata or validation targets are explicitly not forced into an equation.

| JSON section | Use / limitation |
|---|---|
| aircraft_id, display_name, sku, manifest schema/category/paths/type | catalogue, model selection, diagnostics and propulsion/audio dispatch |
| model_asset.file/root_node/merged_mesh/forward_rotation_y_rad/glb_bounds_m | file registry, root and bounds verification, CG registration, optional gear/prop node animation; height also locates upper-body collider |
| coordinate_system | reject unsupported axes, units or handedness |
| dry_mass_kg, battery_mass_kg, auw_mass_kg, inertia tensor | consistency check, total mass, principal rigid-body moments |
| cg_from_wing_root_le_m, cg_percent_mac | retained CG reference numbers; model-space CG offset supplies actual moment arms because LE and MAC datum geometry are not independent measurements |
| geometry length/span/area/AR/MAC, main_wing root/tip chord/sweep/dihedral/incidence/washout | size, normalized strip area, tapered swept local frame, wing position, induced drag, pitching moment, ground effect and hinge scale |
| airfoil | descriptive section identifier; no Reynolds/Mach-dependent polars supplied, so the listed lift curve/stall coefficients serve as the initial polar |
| horizontal_stabilizer and vertical_stabilizer dimensions, sweep and incidence | tail effective lift slope from finite AR, tail drag, local flow and local moment arm; vertical height interpreted as half-span of mirrored aspect-ratio estimate |
| aerodynamics | clean, gear and flap parasite drag; induced drag via Oswald and AR; lift slope/intercept/max, flap lift, interpolated stall angles, flap pitch-up moment |
| aerodynamics_advanced | 12 strips for both files, independent local airspeed/AoA and stall latch, smooth post-stall limit, wing-height ground effect, side-force crossflow |
| propulsion | class, motor KV, ESC ceiling, fan/prop diameter & blades, battery cells/voltage/capacity, transient vs continuous current, static thrust, efflux/pitch speed, dynamic thrust decay, spool time constant |
| propulsion_advanced | rotation direction, rotor momentum, reaction torque, P-factor, gyroscopic moment, propwash, inlet ram drag, battery internal resistance |
| control_dynamics | speed and torque-limited servo, assumed hinge reference area/chord, differential, individual throws, flap positions; gyro system text + three-axis gains |
| ground_and_damage | tricycle/taildragger steering axle, retract duration, wheel extension, spring/damper/travel, surface friction, contact effective-mass impulse thresholds, optional prop strike geometry |
| local_offsets_threejs | CG, strip centroid, tail, fin, thrust, thrust angles and all wheel positions |
| default_tx_profile | per-axis expo, low/high, flap-elevator mixes, default gyro |
| performance_reference | max/cruise speed/stall/endurance reference retained for validation, not artificially clamped; full-charge current/voltage/capacity determine real-time endurance |

## Numerical and physical assumptions

- Both solvers use 240 Hz semi-implicit Euler; a timer accumulator is scheduled independently of requestAnimationFrame, with a bounded 250 ms catch-up. Browser timers and terrain raycasts still share the main thread, so this is not hard real-time or a Worker-isolated simulation. Rendering follows the display refresh; no 60 FPS guarantee.
- Density is fixed 1.225 kg/m³. Wing strips have local rotational flow and geometry, but no CFD, compressible flow, dynamic wake/free-vortex solver or measured Reynolds-dependent polars. Wing and tail lift slope, downwash, control footprints and separated-flow blend are low-order approximations. Full flap reference is area-distributed. Stall recovery uses the specified hysteresis.
- Battery OCV curve, current vs spool exponent, motor load efficiency and rated EDF RPM factor are assumptions. Fresh loaded pack at the listed continuous current anchors the specified static thrust. The EDF fan and Voodoo rotor RPM model is provisional. Torque scales with hinge area/chord estimates because measured control sizes and hinge moments were not included. A nominal 4 Ah at 66 A gives approximately 218 s at constant 66 A vs the Vulcan 210 s reference; voltage sag/current/transient load and usable charge drive actual simulation, not arbitrary 210-second depletion. Voodoo 480 s likewise represents a reference mixed-throttle flight rather than full-throttle current.
- Gear contact points use separate terrain queries with small local caching. Impulse threshold uses estimated effective contact mass including rotational inertia; below threshold scrapes/rebound are modeled, above threshold triggers terminal damage with debris. Strut bottom-out is a stiff spring, not finite-element crash mechanics. Debris seams are estimated triangle regions, not actual structural fracture.
- SAFE uses approximate bank/pitch limits (55°/35°) in the control law, not an absolute attitude clamp; overshoot/stall can occur. Gyro PID gains supplied do not establish verified controller bandwidth.

## Presentation and controls

G gear, L three-position flap, Y gyro, R dual rate, F1 strip overlay. UI buttons also toggle. USB RC transmitter keeps existing calibration and throttle arm; additional axes or buttons can be mapped independently under transmitter settings. Device-specific switch sign and actual hardware must be tested. When configured model selected, its JSON expo/rate replaces the global USB response curve (trim and calibration remain). Ground tracking, chase, FPV and free camera remain; distant ground view adds PIP. High-G ribbons and EDF nozzle shimmer are procedural approximations, not fluid/vapor simulation. Original merged GLBs contain no independent gear nodes; no arbitrary surgery of those assets, so gear physics/state and drag are correct but folded gear motion is unavailable. Voodoo prop/control animation requires suitable nodes or measured hinge partition. Reset is synchronous from Space/button; visual response depends on render refresh.

## Verification boundaries

No measured aerodynamic polar, wind-tunnel, actual EDF thrust/current curve, RC telemetry, actual gyro firmware or fan recordings supplied. Neither comparison with a commercial simulator nor real-aircraft training equivalence is established. The reference speed/endurance/stall figures are goals for subsequent measured calibration, not certified output. Automated tests verify data paths and behavioral checks. Browser smoke test is included in tools/check-aircraft.mjs; use installed Chrome or CHROME_PATH. Actual USB, GPU speed, browser rendering and real flight correlation require direct validation. The first integration commit 776ec5e passed the GitHub Actions syntax/unit check and Pages deployment; public manifest/module responses were verified. Cloud browser returned WebGL 2 unavailable, so no visual flight validation is claimed.
