// Apparent position of the sun after the NOAA solar calculator: equation of
// time, axial tilt and refraction near the horizon included. Good to about
// 0.02 degrees in this century. Azimuth is clockwise from true north.
const RAD=Math.PI/180;
export function solarPosition(ms,latitude,longitude){
  const t=(ms/86400000+2440587.5-2451545)/36525;
  const L=(280.46646+t*(36000.76983+t*.0003032))%360,M=(357.52911+t*(35999.05029-.0001537*t))*RAD;
  const e=.016708634-t*(.000042037+.0000001267*t);
  const centre=Math.sin(M)*(1.914602-t*(.004817+.000014*t))+Math.sin(2*M)*(.019993-.000101*t)+Math.sin(3*M)*.000289;
  const node=(125.04-1934.136*t)*RAD;
  const apparent=(L+centre-.00569-.00478*Math.sin(node))*RAD;
  const tilt=(23.439291-t*(.0130042+.00000016*t)+.00256*Math.cos(node))*RAD;
  const declination=Math.asin(Math.sin(tilt)*Math.sin(apparent));
  const y=Math.tan(tilt/2)**2,l=L*RAD;
  const equation=4/RAD*(y*Math.sin(2*l)-2*e*Math.sin(M)+4*e*y*Math.sin(M)*Math.cos(2*l)-.5*y*y*Math.sin(4*l)-1.25*e*e*Math.sin(2*M));
  const minutes=(ms/60000)%1440;
  const hour=((minutes+equation+4*longitude)/4-180)*RAD,lat=latitude*RAD;
  const sine=Math.sin(lat)*Math.sin(declination)+Math.cos(lat)*Math.cos(declination)*Math.cos(hour);
  const altitude=Math.asin(Math.max(-1,Math.min(1,sine)))/RAD;
  const azimuth=Math.atan2(-Math.sin(hour),Math.tan(declination)*Math.cos(lat)-Math.sin(lat)*Math.cos(hour))/RAD;
  return {altitude:altitude+refraction(altitude),azimuth:(azimuth+360)%360};
}
function refraction(h){
  if(h>85)return 0;
  const k=Math.tan(h*RAD);
  return (h>5?58.1/k-.07/k**3+.000086/k**5:h>-.575?1735+h*(-518.2+h*(103.4+h*(-12.79+h*.711))):-20.772/k)/3600;
}
