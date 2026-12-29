// Aircraft definitions are data-only. Add new aircraft here without changing the renderer.
export const aircraftRegistry = {
  "angel-f3a": {
    id: "angel-f3a",
    name: "ANGEL F3A",
    modelUrl: "./assets/aircraft/ANGEL-F3A-original.glb",
    // Placeholder parameters until verified from the actual aircraft documentation.
    physics: {
      massKg: null,
      wingspanM: null,
      wingAreaM2: null,
      maxThrustN: null,
      stallSpeedMps: null
    }
  }
};

export const defaultAircraftId = "angel-f3a";
