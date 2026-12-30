import * as THREE from 'three';

// Approximate local solar position from browser clock and the surveyed airfield location.
// Suitable for visual daylight only; not an astronomical/navigation reference.
export class DynamicEnvironment {
  constructor({ latitude, longitude, sunLight, hemisphereLight, scene, windFromDeg = 235 }) {
    this.latitude = THREE.MathUtils.degToRad(latitude);
    this.longitude = longitude;
    this.sunLight = sunLight;
    this.hemisphereLight = hemisphereLight;
    this.scene = scene;
    this.windFromDeg = windFromDeg;
    this.wind = { directionDeg: windFromDeg, speedMps: 2.2, gustMps: 0 };
    this.lastWindUpdate = 0;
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
    this.sunLight.intensity = 0.12 + daylight * 2.4;
    this.hemisphereLight.intensity = 0.35 + daylight * 1.25;
    this.sunLight.color.setHSL(0.10, 0.42, 0.78 + daylight * 0.12);

    const elapsed = now.getTime() / 1000;
    this.wind.directionDeg = this.windFromDeg + 12 * Math.sin(elapsed * 0.012) + 4 * Math.sin(elapsed * 0.031);
    this.wind.speedMps = Math.max(0, 2.2 + 0.65 * Math.sin(elapsed * 0.021));
    this.wind.gustMps = 0.8 * Math.sin(elapsed * 0.19) +
      0.35 * Math.sin(elapsed * 0.47 + 1.7);
    return { ...this.wind, solarAltitudeDeg: THREE.MathUtils.radToDeg(altitude) };
  }
}

function dayOfYear(date) {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  return Math.floor((date - start) / 86400000);
}
