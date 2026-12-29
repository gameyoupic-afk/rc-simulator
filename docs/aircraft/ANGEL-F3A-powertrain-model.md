# ANGEL F3A powertrain model

Implementation: `src/physics/ElectricPowertrain.js`

## Included reference inputs
- 4S nominal voltage: 14.8 V
- Battery capacity: 2.2 Ah baseline (the aircraft setup allows 2.2–2.6 Ah)
- Motor KV: 860 rpm/V
- Motor winding resistance: 25.8 mΩ
- No-load current: 1.3 A at 10 V
- ESC current limit: 52 A
- Estimated loaded full-throttle RPM: 10,000 rpm
- Estimated static thrust: 2.2 kgf at the reference RPM

## Model outputs
Throttle, approximate current, terminal voltage, RPM, static thrust, electrical power, consumed capacity and a simple motor-temperature indicator.

## Explicit limitations
This is a prototype approximation. The 12 mΩ supply sag, current-vs-throttle curve, loaded RPM and thrust scaling are provisional assumptions. It does not yet model battery chemistry / state-of-charge voltage curves, propeller advance ratio, motor timing, ESC efficiency, thermal time constants or airflow cooling accurately.

The 2.2 kgf reference thrust is the midpoint of the user-provided 2.0–2.4 kgf estimate, not a manufacturer test result. Replace it with measured static thrust, current, voltage and RPM from the exact powertrain.

The ESC limit is capped at 52 A even though the motor's stated 65 A / 30 s capability is higher. The current cap is not a substitute for thermal or manufacturer safety limits.

## Manufacturer references
- ANGEL F3A product data: https://www.skywing-rc.com/product_89344.html
- 48PP 30E installation manual page: https://www.skywing-rc.com/product_71792.html
- Manufacturer instructions index: https://www.skywing-rc.com/Instructions.html
