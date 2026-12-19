/**
 * NOAA/Meeus solar, lunar, and sidereal J2000 coordinate engine.
 *
 * - Solar geometry: NOAA Solar Calculator equations (checked against NREL SPA).
 * - Lunar ephemeris: Meeus Astronomical Algorithms (Ch. 21, 22, 40, 47, 48)
 *   with full 60-term longitude/distance (Table 47.A) and 60-term latitude
 *   (Table 47.B) periodic series, nutation, and WGS84 topocentric parallax.
 * - Starfield alignment: J2000 precession + nutation matrix mapping local
 *   horizon rays (+X East, +Y Zenith, +Z South) to ICRF/J2000 equatorial axes
 *   matching NASA SVS Deep Star Maps 2020.
 */

export interface GeoLocation {
  readonly latitude: number;
  readonly longitude: number;
  readonly label?: string;
}

type Vec3 = readonly [number, number, number];

interface SolarPosition {
  readonly azimuthDeg: number;
  readonly elevationDeg: number;
  readonly apparentElevationDeg: number;
}

interface LunarPosition {
  readonly azimuthDeg: number;
  readonly elevationDeg: number;
  readonly rightAscensionRad: number;
  readonly declinationRad: number;
  readonly distanceKm: number;
  readonly topocentricDistanceKm: number;
  readonly illuminatedFraction: number;
  readonly phaseAngleRad: number;
  readonly angularRadiusRad: number;
  readonly isWaxing: boolean;
  readonly phaseName: string;
  /** Local world coordinates: +X East, +Y Zenith, +Z South (-Z True North). */
  readonly sunDirection: Vec3;
  readonly moonDirection: Vec3;
  /** Unit vector from Moon toward Sun in local world coordinates (for terminator). */
  readonly illuminationDirection: Vec3;
}

export interface CelestialFrame {
  readonly date: Date;
  readonly location: GeoLocation;
  readonly sun: SolarPosition;
  readonly moon: LunarPosition;
  readonly localSiderealRad: number;
  /**
   * Rows for transforming local (+X East, +Y Up, +Z South) rays into
   * shader equatorial frame: X = RA 0h, Y = North Celestial Pole, Z = RA 6h.
   */
  readonly eqRowX: Vec3;
  readonly eqRowY: Vec3;
  readonly eqRowZ: Vec3;
  readonly isNight: boolean;
  readonly starVisibility: number;
  readonly nightAdaptation: number;
  readonly adaptedExposure: number;
  readonly starRadianceScale: number;
  readonly earthshineScale: number;
  readonly moonSurfaceRadiance: number;
  readonly defaultHeadingDeg: number;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const TWO_PI = Math.PI * 2;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrap(v: number, mod: number): number {
  const r = v % mod;
  return r < 0 ? r + mod : r;
}

function smoothFade(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Column-major 3x3 matrix helpers: [c0x,c0y,c0z, c1x,c1y,c1z, c2x,c2y,c2z]
type Mat3 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

function rotX(a: number): Mat3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [1, 0, 0, 0, c, s, 0, -s, c];
}

function rotY(a: number): Mat3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, 0, -s, 0, 1, 0, s, 0, c];
}

function rotZ(a: number): Mat3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, s, 0, -s, c, 0, 0, 0, 1];
}

function mulMat3(a: Mat3, b: Mat3): Mat3 {
  return [
    a[0] * b[0] + a[3] * b[1] + a[6] * b[2],
    a[1] * b[0] + a[4] * b[1] + a[7] * b[2],
    a[2] * b[0] + a[5] * b[1] + a[8] * b[2],
    a[0] * b[3] + a[3] * b[4] + a[6] * b[5],
    a[1] * b[3] + a[4] * b[4] + a[7] * b[5],
    a[2] * b[3] + a[5] * b[4] + a[8] * b[5],
    a[0] * b[6] + a[3] * b[7] + a[6] * b[8],
    a[1] * b[6] + a[4] * b[7] + a[7] * b[8],
    a[2] * b[6] + a[5] * b[7] + a[8] * b[8],
  ];
}

function transposeMat3(m: Mat3): Mat3 {
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}

function mulMat3Vec(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
    m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
    m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
  ];
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function sphericalToCartesian(lonRad: number, latRad: number): Vec3 {
  const cosLat = Math.cos(latRad);
  return [
    cosLat * Math.cos(lonRad),
    cosLat * Math.sin(lonRad),
    Math.sin(latRad),
  ];
}

function solarRefractionDeg(elevationDeg: number): number {
  if (elevationDeg > 85) return 0;
  const tanE = Math.tan(elevationDeg * DEG_TO_RAD);
  let arcsec: number;
  if (elevationDeg > 5) {
    arcsec =
      58.1 / tanE - 0.07 / (tanE * tanE * tanE) + 0.000086 / Math.pow(tanE, 5);
  } else if (elevationDeg > -0.575) {
    arcsec =
      1735 +
      elevationDeg *
        (-518.2 +
          elevationDeg *
            (103.4 + elevationDeg * (-12.79 + elevationDeg * 0.711)));
  } else {
    arcsec = -20.774 / tanE;
  }
  return arcsec / 3600;
}

function calculateSolarPosition(
  date: Date,
  location: GeoLocation,
): SolarPosition {
  const unixSec = date.getTime() / 1000;
  const jd = unixSec / 86400 + 2440587.5;
  const centuries = (jd - 2451545) / 36525;

  const meanLon = wrap(
    280.46646 + centuries * (36000.76983 + centuries * 0.0003032),
    360,
  );
  const meanAnom =
    (357.52911 + centuries * (35999.05029 - 0.0001537 * centuries)) *
    DEG_TO_RAD;
  const ecc =
    0.016708634 - centuries * (0.000042037 + 0.0000001267 * centuries);
  const eqCenter =
    Math.sin(meanAnom) *
      (1.914602 - centuries * (0.004817 + 0.000014 * centuries)) +
    Math.sin(2 * meanAnom) * (0.019993 - 0.000101 * centuries) +
    Math.sin(3 * meanAnom) * 0.000289;
  const omega = (125.04 - 1934.136 * centuries) * DEG_TO_RAD;
  const appLon =
    (meanLon + eqCenter - 0.00569 - 0.00478 * Math.sin(omega)) * DEG_TO_RAD;
  const obliqSec =
    21.448 -
    centuries * (46.815 + centuries * (0.00059 - centuries * 0.001813));
  const obliq =
    (23 + (26 + obliqSec / 60) / 60 + 0.00256 * Math.cos(omega)) * DEG_TO_RAD;
  const dec = Math.asin(Math.sin(obliq) * Math.sin(appLon));

  const y = Math.tan(obliq / 2) ** 2;
  const lonRad = meanLon * DEG_TO_RAD;
  const eqTime =
    4 *
    RAD_TO_DEG *
    (y * Math.sin(2 * lonRad) -
      2 * ecc * Math.sin(meanAnom) +
      4 * ecc * y * Math.sin(meanAnom) * Math.cos(2 * lonRad) -
      0.5 * y * y * Math.sin(4 * lonRad) -
      1.25 * ecc * ecc * Math.sin(2 * meanAnom));

  const utcMin = wrap(unixSec, 86400) / 60;
  const solarMin = wrap(utcMin + eqTime + 4 * location.longitude, 1440);
  const hourAngle = (solarMin / 4 - 180) * DEG_TO_RAD;
  const latRad = location.latitude * DEG_TO_RAD;

  const sinEl =
    Math.sin(latRad) * Math.sin(dec) +
    Math.cos(latRad) * Math.cos(dec) * Math.cos(hourAngle);
  const elevationDeg = Math.asin(clamp(sinEl, -1, 1)) * RAD_TO_DEG;
  const azimuthDeg = wrap(
    Math.atan2(
      Math.sin(hourAngle),
      Math.cos(hourAngle) * Math.sin(latRad) - Math.tan(dec) * Math.cos(latRad),
    ) *
      RAD_TO_DEG +
      180,
    360,
  );

  return {
    azimuthDeg,
    elevationDeg,
    apparentElevationDeg: elevationDeg + solarRefractionDeg(elevationDeg),
  };
}

// Leap-second table (TAI - UTC through 2017+) + NASA delta-T polynomial for TT - UTC
const LEAP_EPOCHS: readonly (readonly [number, number])[] = [
  [1483228800, 37],
  [1435708800, 36],
  [1341100800, 35],
  [1230768000, 34],
  [1136073600, 33],
  [915148800, 32],
  [867715200, 31],
  [820454400, 30],
  [773020800, 29],
  [741484800, 28],
  [709948800, 27],
  [662688000, 26],
  [631152000, 25],
  [567993600, 24],
  [489024000, 23],
  [425865600, 22],
  [394329600, 21],
  [362793600, 20],
  [315532800, 19],
  [283996800, 18],
  [252460800, 17],
  [220924800, 16],
  [189302400, 15],
  [157766400, 14],
  [126230400, 13],
  [94694400, 12],
  [78796800, 11],
  [63072000, 10],
];

function terrestrialTimeOffsetSec(unixSec: number): number {
  for (const [epoch, taiMinusUtc] of LEAP_EPOCHS) {
    if (unixSec >= epoch) return taiMinusUtc + 32.184;
  }
  const year = 1970 + unixSec / (365.2425 * 86400);
  const x = year - 1975;
  return 45.45 + 1.067 * x - (x * x) / 260 - (x * x * x) / 718;
}

// Meeus Table 47.A: [D, M, M', F, sigmaL (1e-6 deg), sigmaR (1e-3 km)]
const LUNAR_LON_DIST_TERMS: readonly (readonly [
  number,
  number,
  number,
  number,
  number,
  number,
])[] = [
  [0, 0, 1, 0, 6288774, -20905355],
  [2, 0, -1, 0, 1274027, -3699111],
  [2, 0, 0, 0, 658314, -2955968],
  [0, 0, 2, 0, 213618, -569925],
  [0, 1, 0, 0, -185116, 48888],
  [0, 0, 0, 2, -114332, -3149],
  [2, 0, -2, 0, 58793, 246158],
  [2, -1, -1, 0, 57066, -152138],
  [2, 0, 1, 0, 53322, -170733],
  [2, -1, 0, 0, 45758, -204586],
  [0, 1, -1, 0, -40923, -129620],
  [1, 0, 0, 0, -34720, 108743],
  [0, 1, 1, 0, -30383, 104755],
  [2, 0, 0, -2, 15327, 10321],
  [0, 0, 1, 2, -12528, 0],
  [0, 0, 1, -2, 10980, 79661],
  [4, 0, -1, 0, 10675, -34782],
  [0, 0, 3, 0, 10034, -23210],
  [4, 0, -2, 0, 8548, -21636],
  [2, 1, -1, 0, -7888, 24208],
  [2, 1, 0, 0, -6766, 30824],
  [1, 0, -1, 0, -5163, -8379],
  [1, 1, 0, 0, 4987, -16675],
  [2, -1, 1, 0, 4036, -12831],
  [2, 0, 2, 0, 3994, -10445],
  [4, 0, 0, 0, 3861, -11650],
  [2, 0, -3, 0, 3665, 14403],
  [0, 1, -2, 0, -2689, -7003],
  [2, 0, -1, 2, -2602, 0],
  [2, -1, -2, 0, 2390, 10056],
  [1, 0, 1, 0, -2348, 6322],
  [2, -2, 0, 0, 2236, -9884],
  [0, 1, 2, 0, -2120, 5751],
  [0, 2, 0, 0, -2069, 0],
  [2, -2, -1, 0, 2048, -4950],
  [2, 0, 1, -2, -1773, 4130],
  [2, 0, 0, 2, -1595, 0],
  [4, -1, -1, 0, 1215, -3958],
  [0, 0, 2, 2, -1110, 0],
  [3, 0, -1, 0, -892, 3258],
  [2, 1, 1, 0, -810, 2616],
  [4, -1, -2, 0, 759, -1897],
  [0, 2, -1, 0, -713, -2117],
  [2, 2, -1, 0, -700, 2354],
  [2, 1, -2, 0, 691, 0],
  [2, -1, 0, -2, 596, 0],
  [4, 0, 1, 0, 549, -1423],
  [0, 0, 4, 0, 537, -1117],
  [4, -1, 0, 0, 520, -1571],
  [1, 0, -2, 0, -487, -1739],
  [2, 1, 0, -2, -399, 0],
  [0, 0, 2, -2, -381, -4421],
  [1, 1, 1, 0, 351, 0],
  [3, 0, -2, 0, -340, 0],
  [4, 0, -3, 0, 330, 0],
  [2, -1, 2, 0, 327, 0],
  [0, 2, 1, 0, -323, 1165],
  [1, 1, -1, 0, 299, 0],
  [2, 0, 3, 0, 294, 0],
  [2, 0, -1, -2, 0, 8752],
];

// Meeus Table 47.B: [D, M, M', F, sigmaB (1e-6 deg)]
const LUNAR_LAT_TERMS: readonly (readonly [
  number,
  number,
  number,
  number,
  number,
])[] = [
  [0, 0, 0, 1, 5128122],
  [0, 0, 1, 1, 280602],
  [0, 0, 1, -1, 277693],
  [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413],
  [2, 0, -1, -1, 46271],
  [2, 0, 0, 1, 32573],
  [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266],
  [0, 0, 2, -1, 8822],
  [2, -1, 0, -1, 8216],
  [2, 0, -2, -1, 4324],
  [2, 0, 1, 1, 4200],
  [2, 1, 0, -1, -3359],
  [2, -1, -1, 1, 2463],
  [2, -1, 0, 1, 2211],
  [2, -1, -1, -1, 2065],
  [0, 1, -1, -1, -1870],
  [4, 0, -1, -1, 1828],
  [0, 1, 0, 1, -1794],
  [0, 0, 0, 3, -1749],
  [0, 1, -1, 1, -1565],
  [1, 0, 0, 1, -1491],
  [0, 1, 1, 1, -1475],
  [0, 1, 1, -1, -1410],
  [0, 1, 0, -1, -1344],
  [1, 0, 0, -1, -1335],
  [0, 0, 3, 1, 1107],
  [4, 0, 0, -1, 1021],
  [4, 0, -1, 1, 833],
  [0, 0, 1, -3, 777],
  [4, 0, -2, 1, 671],
  [2, 0, 0, -3, 607],
  [2, 0, 2, -1, 596],
  [2, -1, 1, -1, 491],
  [2, 0, -2, 1, -451],
  [0, 0, 3, -1, 439],
  [2, 0, 2, 1, 422],
  [2, 0, -3, -1, 421],
  [2, 1, -1, 1, -366],
  [2, 1, 0, 1, -351],
  [4, 0, 0, 1, 331],
  [2, -1, 1, 1, 315],
  [2, -2, 0, -1, 302],
  [0, 0, 1, 3, -283],
  [2, 1, 1, -1, -229],
  [1, 1, 0, -1, 223],
  [1, 1, 0, 1, 223],
  [0, 1, -2, -1, -220],
  [2, 1, -1, -1, -220],
  [1, 0, 1, 1, -185],
  [2, -1, -2, -1, 181],
  [0, 1, 2, 1, -177],
  [4, 0, -2, -1, 176],
  [4, -1, -1, -1, 166],
  [1, 0, 1, -1, -164],
  [4, 0, 1, -1, 132],
  [1, 0, -1, -1, -119],
  [4, -1, 0, -1, 115],
  [2, -2, 0, 1, 107],
];

function describeMoonPhase(fraction: number, isWaxing: boolean): string {
  if (fraction < 0.03) return "New Moon";
  if (fraction > 0.97) return "Full Moon";
  if (Math.abs(fraction - 0.5) < 0.06) {
    return isWaxing ? "First Quarter" : "Last Quarter";
  }
  if (fraction < 0.5) {
    return isWaxing ? "Waxing Crescent" : "Waning Crescent";
  }
  return isWaxing ? "Waxing Gibbous" : "Waning Gibbous";
}

export function calculateCelestialFrame(
  date: Date,
  location: GeoLocation,
): CelestialFrame {
  const sun = calculateSolarPosition(date, location);

  const unixSec = date.getTime() / 1000;
  const jdUTC = unixSec / 86400 + 2440587.5;
  const jdTT = jdUTC + terrestrialTimeOffsetSec(unixSec) / 86400;
  const t = (jdTT - 2451545) / 36525;
  const t2 = t * t;
  const t3 = t2 * t;
  const t4 = t3 * t;

  const lonMean =
    (218.3164477 +
      481267.88123421 * t -
      0.0015786 * t2 +
      t3 / 538841 -
      t4 / 65194000) *
    DEG_TO_RAD;
  const elong =
    (297.8501921 +
      445267.1114034 * t -
      0.0018819 * t2 +
      t3 / 545868 -
      t4 / 113065000) *
    DEG_TO_RAD;
  const sunAnom =
    (357.5291092 + 35999.0502909 * t - 0.0001536 * t2 + t3 / 24490000) *
    DEG_TO_RAD;
  const moonAnom =
    (134.9633964 +
      477198.8675055 * t +
      0.0087414 * t2 +
      t3 / 69699 -
      t4 / 14712000) *
    DEG_TO_RAD;
  const argLat =
    (93.272095 +
      483202.0175233 * t -
      0.0036539 * t2 -
      t3 / 3526000 +
      t4 / 863310000) *
    DEG_TO_RAD;
  const eccFactor = 1 - 0.002516 * t - 0.0000074 * t2;

  let lonSum = 0;
  let distSum = 0;
  for (const [d, m, mp, f, sL, sR] of LUNAR_LON_DIST_TERMS) {
    const angle = d * elong + m * sunAnom + mp * moonAnom + f * argLat;
    const ePow =
      m === 0 ? 1 : Math.abs(m) === 1 ? eccFactor : eccFactor * eccFactor;
    lonSum += sL * ePow * Math.sin(angle);
    distSum += sR * ePow * Math.cos(angle);
  }

  let latSum = 0;
  for (const [d, m, mp, f, sB] of LUNAR_LAT_TERMS) {
    const angle = d * elong + m * sunAnom + mp * moonAnom + f * argLat;
    const ePow =
      m === 0 ? 1 : Math.abs(m) === 1 ? eccFactor : eccFactor * eccFactor;
    latSum += sB * ePow * Math.sin(angle);
  }

  const a1 = (119.75 + 131.849 * t) * DEG_TO_RAD;
  const a2 = (53.09 + 479264.29 * t) * DEG_TO_RAD;
  const a3 = (313.45 + 481266.484 * t) * DEG_TO_RAD;
  lonSum +=
    3958 * Math.sin(a1) +
    1962 * Math.sin(lonMean - argLat) +
    318 * Math.sin(a2);
  latSum +=
    -2235 * Math.sin(lonMean) +
    382 * Math.sin(a3) +
    175 * Math.sin(a1 - argLat) +
    175 * Math.sin(a1 + argLat) +
    127 * Math.sin(lonMean - moonAnom) -
    115 * Math.sin(lonMean + moonAnom);

  const lunarLon = lonMean + (lonSum / 1e6) * DEG_TO_RAD;
  const lunarLat = (latSum / 1e6) * DEG_TO_RAD;
  const lunarDistKm = 385000.56 + distSum / 1000;

  // Nutation and true obliquity
  const solarMeanLon =
    (280.46646 + 36000.76983 * t + 0.0003032 * t2) * DEG_TO_RAD;
  const node =
    (125.04452 - 1934.136261 * t + 0.0020708 * t2 + t3 / 450000) * DEG_TO_RAD;
  const deltaPsi =
    ((-17.2 * Math.sin(node) -
      1.32 * Math.sin(2 * solarMeanLon) -
      0.23 * Math.sin(2 * lonMean) +
      0.21 * Math.sin(2 * node)) /
      3600) *
    DEG_TO_RAD;
  const deltaEps =
    ((9.2 * Math.cos(node) +
      0.57 * Math.cos(2 * solarMeanLon) +
      0.1 * Math.cos(2 * lonMean) -
      0.09 * Math.cos(2 * node)) /
      3600) *
    DEG_TO_RAD;
  const epsMean =
    (23 +
      (26 + (21.448 - 46.815 * t - 0.00059 * t2 + 0.001813 * t3) / 60) / 60) *
    DEG_TO_RAD;
  const epsTrue = epsMean + deltaEps;

  const eclToEq = rotX(epsTrue);
  const lunarUnit = mulMat3Vec(
    eclToEq,
    sphericalToCartesian(lunarLon + deltaPsi, lunarLat),
  );
  const lunarRA = wrap(Math.atan2(lunarUnit[1], lunarUnit[0]), TWO_PI);
  const lunarDec = Math.asin(clamp(lunarUnit[2], -1, 1));
  const lunarEqKm: Vec3 = [
    lunarUnit[0] * lunarDistKm,
    lunarUnit[1] * lunarDistKm,
    lunarUnit[2] * lunarDistKm,
  ];

  // Solar equatorial 3D position in km
  const solarCenter =
    ((1.914602 - 0.004817 * t - 0.000014 * t2) * Math.sin(sunAnom) +
      (0.019993 - 0.000101 * t) * Math.sin(2 * sunAnom) +
      0.000289 * Math.sin(3 * sunAnom)) *
    DEG_TO_RAD;
  const solarTrueLon = solarMeanLon + solarCenter;
  const solarAppLon = solarTrueLon + deltaPsi - (20.4898 / 3600) * DEG_TO_RAD;
  const solarEcc = 0.016708634 - 0.000042037 * t - 0.0000001267 * t2;
  const solarRadiusAU =
    (1.000001018 * (1 - solarEcc * solarEcc)) /
    (1 + solarEcc * Math.cos(sunAnom + solarCenter));
  const solarUnit = mulMat3Vec(eclToEq, sphericalToCartesian(solarAppLon, 0));
  const solarDistKm = solarRadiusAU * 149597870.7;
  const solarEqKm: Vec3 = [
    solarUnit[0] * solarDistKm,
    solarUnit[1] * solarDistKm,
    solarUnit[2] * solarDistKm,
  ];

  // Local Apparent Sidereal Time & local horizon basis (+X East, +Y Up, +Z South)
  const tu = (jdUTC - 2451545) / 36525;
  const gmst =
    (280.46061837 +
      360.98564736629 * (jdUTC - 2451545) +
      0.000387933 * tu * tu -
      (tu * tu * tu) / 38710000) *
      DEG_TO_RAD +
    deltaPsi * Math.cos(epsTrue);
  const lst = wrap(gmst + location.longitude * DEG_TO_RAD, TWO_PI);

  const phi = location.latitude * DEG_TO_RAD;
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const sinLst = Math.sin(lst);
  const cosLst = Math.cos(lst);

  // Columns: east, up, south
  const localToOfDate: Mat3 = [
    -sinLst,
    cosLst,
    0,
    cosPhi * cosLst,
    cosPhi * sinLst,
    sinPhi,
    sinPhi * cosLst,
    sinPhi * sinLst,
    -cosPhi,
  ];
  const dateToLocal = transposeMat3(localToOfDate);

  // WGS84 sea-level observer for topocentric lunar parallax
  const flat = 1 / 298.257223563;
  const e2 = flat * (2 - flat);
  const primeVert = 6378.137 / Math.sqrt(1 - e2 * sinPhi * sinPhi);
  const obsKm: Vec3 = [
    primeVert * cosPhi * cosLst,
    primeVert * cosPhi * sinLst,
    primeVert * (1 - e2) * sinPhi,
  ];

  const topoMoonEq: Vec3 = [
    lunarEqKm[0] - obsKm[0],
    lunarEqKm[1] - obsKm[1],
    lunarEqKm[2] - obsKm[2],
  ];
  const topoDistKm = Math.hypot(topoMoonEq[0], topoMoonEq[1], topoMoonEq[2]);
  const moonDir = normalize3(mulMat3Vec(dateToLocal, topoMoonEq));
  const sunDir = normalize3(mulMat3Vec(dateToLocal, solarEqKm));

  const moonToSunEq: Vec3 = [
    solarEqKm[0] - lunarEqKm[0],
    solarEqKm[1] - lunarEqKm[1],
    solarEqKm[2] - lunarEqKm[2],
  ];
  const moonToObsEq: Vec3 = [
    obsKm[0] - lunarEqKm[0],
    obsKm[1] - lunarEqKm[1],
    obsKm[2] - lunarEqKm[2],
  ];
  const illuminationDirection = normalize3(
    mulMat3Vec(dateToLocal, moonToSunEq),
  );
  const phaseCos = clamp(
    dot3(normalize3(moonToSunEq), normalize3(moonToObsEq)),
    -1,
    1,
  );
  const illuminatedFraction = (1 + phaseCos) * 0.5;
  const isWaxing = wrap(lunarLon - solarTrueLon, TWO_PI) < Math.PI;

  const moonAzimuthDeg = wrap(
    Math.atan2(moonDir[0], -moonDir[2]) * RAD_TO_DEG,
    360,
  );
  const moonElevationDeg = Math.asin(clamp(moonDir[1], -1, 1)) * RAD_TO_DEG;

  const moon: LunarPosition = {
    azimuthDeg: moonAzimuthDeg,
    elevationDeg: moonElevationDeg,
    rightAscensionRad: lunarRA,
    declinationRad: lunarDec,
    distanceKm: lunarDistKm,
    topocentricDistanceKm: topoDistKm,
    illuminatedFraction,
    phaseAngleRad: Math.acos(phaseCos),
    angularRadiusRad: Math.asin(1737.4 / topoDistKm),
    isWaxing,
    phaseName: describeMoonPhase(illuminatedFraction, isWaxing),
    sunDirection: sunDir,
    moonDirection: moonDir,
    illuminationDirection,
  };

  // J2000 precession + nutation so fixed NASA SVS Deep Star Maps stay aligned
  const zeta =
    ((2306.2181 * t + 0.30188 * t2 + 0.017998 * t3) / 3600) * DEG_TO_RAD;
  const zPre =
    ((2306.2181 * t + 1.09468 * t2 + 0.018203 * t3) / 3600) * DEG_TO_RAD;
  const theta =
    ((2004.3109 * t - 0.42665 * t2 - 0.041833 * t3) / 3600) * DEG_TO_RAD;
  const precession = mulMat3(rotZ(zPre), mulMat3(rotY(-theta), rotZ(zeta)));
  const nutation = mulMat3(
    rotX(epsTrue),
    mulMat3(rotZ(deltaPsi), rotX(-epsMean)),
  );
  const localToJ2000 = mulMat3(
    transposeMat3(mulMat3(nutation, precession)),
    localToOfDate,
  );

  // Map rows to shader equatorial frame: X = RA0 (row 0), Y = NCP (row 2), Z = RA6h (row 1)
  const eqRowX: Vec3 = [localToJ2000[0], localToJ2000[3], localToJ2000[6]];
  const eqRowY: Vec3 = [localToJ2000[2], localToJ2000[5], localToJ2000[8]];
  const eqRowZ: Vec3 = [localToJ2000[1], localToJ2000[4], localToJ2000[7]];

  // Human eye adaptation and star/earthshine scaling (matching CelestialUniforms)
  const starVisibility = smoothFade(-5, -18, sun.elevationDeg);
  const nightAdaptation = smoothFade(-2, -14, sun.elevationDeg);
  const moonAboveHorizon = smoothFade(-0.3, 8, moon.elevationDeg);
  const moonGlare = moon.illuminatedFraction * moonAboveHorizon;
  const previousExposure = 1.35 * (1 + 47 * nightAdaptation);
  const adaptedExposure = 1.35 * Math.pow(1000, nightAdaptation);
  const starRadianceScale =
    ((0.019 * previousExposure) / adaptedExposure) * (1 - 0.62 * moonGlare);
  const earthshineScale = (0.0002 * previousExposure) / adaptedExposure;

  const isNight = sun.elevationDeg < -0.833;
  // Face the Moon at night when it is above the horizon, else face South/Galactic sky
  const defaultHeadingDeg = isNight
    ? moon.elevationDeg > 1
      ? moon.azimuthDeg
      : location.latitude >= 0
        ? 180
        : 0
    : sun.azimuthDeg;

  return {
    date,
    location,
    sun,
    moon,
    localSiderealRad: lst,
    eqRowX,
    eqRowY,
    eqRowZ,
    isNight,
    starVisibility,
    nightAdaptation,
    adaptedExposure,
    starRadianceScale,
    earthshineScale,
    moonSurfaceRadiance: 0.6,
    defaultHeadingDeg,
  };
}

/**
 * Finds a realistic cloudless astronomical night timestamp near `referenceDate`
 * for `location`, preferring an instant where the Sun is deep below the horizon
 * (`< -16°`) and the Moon is well-framed above the horizon (`10°–42°`).
 */
export function findBestNightDate(
  referenceDate: Date,
  location: GeoLocation,
): Date {
  const baseMs = referenceDate.getTime();
  // Search +/- 36 hours in 20-minute steps to find a dark night with a visible Moon
  let bestMs = baseMs;
  let bestScore = -Infinity;

  for (let step = -108; step <= 108; step++) {
    const ms = baseMs + step * 20 * 60 * 1000;
    const d = new Date(ms);
    const frame = calculateCelestialFrame(d, location);
    if (frame.sun.elevationDeg > -14) continue;

    const sunDarkness = clamp((-frame.sun.elevationDeg - 14) / 10, 0, 1);
    const moonEl = frame.moon.elevationDeg;
    const moonFraming =
      moonEl >= 10 && moonEl <= 26
        ? 1.0 - Math.abs(moonEl - 17.5) / 16
        : moonEl > 26 && moonEl <= 36
          ? 0.45
          : moonEl > 0
            ? 0.2
            : 0.0;
    const moonPhaseScore = 0.25 + 0.75 * frame.moon.illuminatedFraction;
    // Slight preference for staying close to today
    const recencyPenalty = Math.abs(step) * 0.002;
    const score =
      sunDarkness * 2.0 + moonFraming * moonPhaseScore * 3.0 - recencyPenalty;

    if (score > bestScore) {
      bestScore = score;
      bestMs = ms;
    }
  }

  return new Date(bestMs);
}

/**
 * Finds a golden-hour sunset instant near `referenceDate` for `location`
 * where the Sun sits right above the horizon (`~0.8°–2.5°` elevation, descending).
 */
export function findSunsetDate(
  referenceDate: Date,
  location: GeoLocation,
): Date {
  const baseMs = referenceDate.getTime();
  let bestMs = baseMs;
  let bestErr = Infinity;

  for (let step = -36; step <= 36; step++) {
    const ms = baseMs + step * 20 * 60 * 1000;
    const sNow = calculateSolarPosition(new Date(ms), location);
    const sNext = calculateSolarPosition(
      new Date(ms + 10 * 60 * 1000),
      location,
    );
    const isSetting = sNext.elevationDeg < sNow.elevationDeg;
    if (!isSetting) continue;
    const err = Math.abs(sNow.elevationDeg - 1.2);
    if (err < bestErr) {
      bestErr = err;
      bestMs = ms;
    }
  }

  return new Date(bestMs);
}
