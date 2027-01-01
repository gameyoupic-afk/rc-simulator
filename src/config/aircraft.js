// Aircraft definitions are data-only. Values include source confidence notes.
// Manufacturer-listed values and user-supplied simulation estimates are deliberately separated.
export const aircraftRegistry = {
  "angel-f3a": {
    id: "angel-f3a",
    name: "Skywing ANGEL F3A 48-inch PP 30E",
    modelUrl: new URL("../../assets/aircraft/angel_rigged.glb", import.meta.url).href,
    geometry: {
      wingspanM: 1.219,
      fuselageLengthM: 1.259,
      wingAreaM2: 0.292,
      aspectRatio: 5.09,
      meanGeometricChordM: 0.240,
      structure: "Foam + balsa/carbon reinforcement"
    },
    mass: {
      emptyKg: 0.987,
      allUpKg: 1.210,
      allUpConfiguration: "4S 2200mAh LiPo reference configuration",
      wingLoadingKgM2: 4.14,
      wingLoadingGdm2: 41.4
    },
    propulsion: {
      motor: {
        model: "SunnySky X2820-KV860",
        kvRpmPerVolt: 860,
        topology: "12N14P brushless outrunner",
        massKg: 0.143,
        windingResistanceOhm: 0.0258,
        noLoadCurrentA: 1.3,
        noLoadVoltageV: 10,
        maxCurrentA: 65,
        maxCurrentDurationSeconds: 30,
        maxPowerW: 960
      },
      propeller: { diameterIn: 12, pitchIn: 6.5, spinnerDiameterMm: 45 },
      esc: { model: "Skywing 52A", currentLimitA: 52, becVoltageV: 7.4, becCurrentA: 5 },
      battery: { cellCount: 4, nominalVoltageV: 14.8, capacityMahMin: 2200, capacityMahMax: 2600 },
      staticThrustEstimate: { minKgf: 2.0, maxKgf: 2.4, rpmMin: 9500, rpmMax: 10500, status: "unverified estimate; measure with a thrust stand" }
    },
    controls: {
      servoCount: 4,
      servoModel: "Skywing 015HV",
      lowRateDeg: { aileron: [10, 12], elevator: [8, 10], rudder: [12, 15] },
      highRateDeg: { aileron: [20, 25], elevator: [20, 20], rudder: [25, 30] },
      throwStatus: "initial setup estimates from user-provided F3A-class guidance; not verified manufacturer throws"
    },
    aerodynamics: {
      airfoil: {
        candidates: ["NACA 0012", "NACA 0014"],
        status: "proxy only; exact manufacturer airfoil is unpublished",
        note: "Use symmetric-airfoil polars as an initial approximation, not as confirmed geometry."
      },
      cg: {
        macFractionRange: [0.28, 0.30],
        status: "initial neutral-CG tuning hypothesis; verify by balance test and flight trimming"
      },
      flightCharacteristics: [
        "precision aerobatic tracking",
        "symmetric-flight capability is an intended tuning target, not a measured guarantee",
        "knife-edge requires moderate or higher airspeed in the initial model"
      ]
    },
    simulation: {
      inertia: { ixxKgM2: null, iyyKgM2: null, izzKgM2: null, status: "estimate from mass distribution or identify from flight logs" },
      stallSpeedMps: null,
      liftDragPolars: null,
      dampingDerivatives: null,
      validationStatus: "not flight-validated"
    },
    sources: [
      { label: "Skywing product page", url: "https://www.skywing-rc.com/product_89344.html", status: "manufacturer product reference" },
      { label: "User-supplied technical compilation", status: "working dataset; distinguish listed specifications from estimates" }
    ]
  }
};

export const defaultAircraftId = "angel-f3a";
