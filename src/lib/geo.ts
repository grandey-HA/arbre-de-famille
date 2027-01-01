/** Projection conique conforme centrée sur la France : 1 unité ≈ 1 km, y vers le bas. */
const RAD = Math.PI / 180, R = 6371;
const LON0 = 2.8 * RAD, LAT0 = 46.6 * RAD, LAT1 = 44 * RAD, LAT2 = 49 * RAD;
const t = (lat: number) => Math.tan(Math.PI / 4 + lat / 2);
const N = Math.log(Math.cos(LAT1) / Math.cos(LAT2)) / Math.log(t(LAT2) / t(LAT1));
const F = R * Math.cos(LAT1) * t(LAT1) ** N / N;
const rho = (lat: number) => F / t(lat) ** N;

export function project(lon: number, lat: number): [number, number] {
  const a = N * (lon * RAD - LON0), r = rho(lat * RAD);
  return [r * Math.sin(a), r * Math.cos(a) - rho(LAT0)];
}
