import * as THREE from 'three';

// Approximate local solar position from browser clock and the surveyed airfield location.
// Suitable for visual daylight only; not an astronomical/navigation reference.
export class DynamicEnvironment {
  constructor({ latitude, longitude, sunLight, hemisphereLight, scene }) {
    this.latitude = THREE.MathUtils.degToRad(latitude);
    this.longitude = longitude;
    this.sunLight = sunLight;
    this.hemisphereLight = hemisphereLight;
    this.scene = scene;
  }

  update(now = new Date(Date.now() + 9 * 3600000)) {
    const day = dayOfYear(now);
    const hour = now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600;
    const declination = THREE.MathUtils.degToRad(23.44) *
      Math.sin((2 * Math.PI / 365) * (day - 81));
    const solarMinutes = hour * 60 + 4 * (this.longitude - 135);
    const hourAngle = THREE.MathUtils.degToRad(solarMinutes / 4 - 180);

    const sinAltitude = Math.sin(this.latitude) * Math.sin(declination) +
      Math.cos(this.latitude) * Math.cos(declination) * Math.cos(hourAngle);
    const altitude = Math.asin(THREE.MathUtils.clamp(sinAltitude, -1, 1));
    const azimuth = Math.atan2(
      -Math.sin(hourAngle),
      Math.tan(declination) * Math.cos(this.latitude) -
        Math.sin(this.latitude) * Math.cos(hourAngle)
    );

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

    return { solarAltitudeDeg: THREE.MathUtils.radToDeg(altitude) };
  }
}

function dayOfYear(date) {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  return Math.floor((date - start) / 86400000);
}
