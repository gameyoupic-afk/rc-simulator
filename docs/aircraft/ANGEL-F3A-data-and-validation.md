# ANGEL F3A reference dataset and confidence register

## Reference configuration
Aircraft: Skywing ANGEL F3A 48-inch PP 30E.
Manufacturer reference: https://www.skywing-rc.com/product_89344.html
The detailed dataset is stored in `src/config/aircraft.js`.

## Derived geometry checks
- Aspect ratio: 1.219^2 / 0.292 = 5.09.
- Mean geometric chord approximation: 0.292 / 1.219 = 0.2395 m (stored as 0.240 m).
- Wing loading at 1.210 kg AUW: 1.210 / 0.292 = 4.14 kg/m^2 = 41.4 g/dm^2.
- Weight at 1.210 kg: approximately 11.87 N.
- Estimated static thrust 2.0–2.4 kgf corresponds to approximately 19.6–23.5 N, or static thrust-to-weight ratio approximately 1.65–1.98.

## Important limitations and engineering cautions
1. CG at 28–30% MAC is a tuning hypothesis, not a verified manufacturer CG datum. Confirm with the actual aircraft balance point and flight trim.
2. NACA 0012–0014 are symmetric-airfoil proxies only. The exact wing section and its Reynolds-number-dependent polars are unknown.
3. 12x6.5 propeller static thrust and loaded RPM are estimates. Do not treat them as validated until measured with the exact motor, propeller, battery, ESC and timing.
4. The motor's stated 65 A / 30 s capability exceeds the Skywing 52 A ESC nominal rating. The simulation's electrical model must enforce the ESC, battery and thermal limits; do not assume 65 A is continuously available.
5. Control throws are provisional F3A-class setup ranges, not confirmed ANGEL manual values. Confirm direction, linkage geometry, dual rates and expo on the physical model.
6. AUW varies with battery, nose ballast, receiver, wiring and installation. Keep mass and CG adjustable in the simulator.
7. No verified inertia tensor, stall speed, lift/drag polar or damping derivatives are available yet. Keep these parameters unset or explicitly estimated; never silently substitute arbitrary values.
8. Current flight dynamics implementation is only a scaffold and is not yet calibrated or validated against the ANGEL F3A.

## Required measurements to graduate from prototype to calibrated model
- Actual ready-to-fly mass and battery mass.
- Actual CG location measured from the wing leading edge at the MAC reference station.
- Control surface throws measured at the trailing edge (low/high rate), plus expo.
- Static thrust, current, voltage and RPM with the exact power train.
- Video or telemetry logs for level flight speed, climb, roll rate, pitch response, and landing approach.
- Wing and tail geometry / airfoil section from CAD or direct measurement.

## Data policy
Every parameter must carry one of: manufacturer-confirmed, user-measured, derived, estimated, or unknown. Estimated values must remain editable and must not be presented as manufacturer specifications.
