import * as THREE from 'three';
import { solarPosition } from './SolarPosition.js';

// Sun and sky light for a given Korean wall time at the surveyed airfield.
// World axes: +X east, -Z north.
export class DynamicEnvironment {
  constructor({ latitude, longitude, sunLight, hemisphereLight, scene }) {
    this.latitude = latitude;
    this.longitude = longitude;
    this.sunLight = sunLight;
    this.hemisphereLight = hemisphereLight;
    this.scene = scene;
  }

  update(now = new Date(Date.now() + 9 * 3600000)) {
    // `now` carries Korean wall time in its UTC fields.
    const place = solarPosition(now.getTime() - 9 * 3600000, this.latitude, this.longitude);
    const altitude = THREE.MathUtils.degToRad(place.altitude);
    const azimuth = THREE.MathUtils.degToRad(place.azimuth);

    const daylight = THREE.MathUtils.clamp(Math.sin(altitude) * 3.2, 0.04, 1);
    const distance = 700;
    this.sunLight.position.set(
      Math.sin(azimuth) * Math.cos(altitude) * distance,
      Math.sin(altitude) * distance,
      -Math.cos(azimuth) * Math.cos(altitude) * distance
    );
    // Near the horizon the bright sky still lights the ground, and the eye and
    // camera adapt, so neither term falls in proportion to the sun's height.
    const sine = Math.sin(altitude);
    const skylight = 0.62 * THREE.MathUtils.smoothstep(sine, -0.10, 0.08);
    const direct = Math.max(daylight, Math.sqrt(Math.max(0, sine)) * 1.35);
    this.sunLight.intensity = 0.12 + Math.min(1, direct) * 2.4;
    this.hemisphereLight.intensity = 0.35 + Math.max(daylight, skylight) * 1.25;
    const low = 1 - THREE.MathUtils.smoothstep(sine, 0.02, 0.32);
    this.sunLight.color.setHSL(0.10 - 0.025 * low, 0.42 + 0.48 * low, 0.90 - 0.24 * low);

    return { solarAltitudeDeg: place.altitude, solarAzimuthDeg: place.azimuth };
  }
}
