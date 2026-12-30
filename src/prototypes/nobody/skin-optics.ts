export interface SkinLutData {
  width: number;
  height: number;
  melaninSlices: number;
  bloodSlices: number;
  oxySlices: number;
  data: Uint8Array;
}

const WAVELENGTHS_NM = Array.from({ length: 31 }, (_, i) => 400 + i * 10);

const OXY_HB = [
  266232, 466840, 480360, 246072, 102580, 62816, 44480, 33209.2, 26629.2,
  23684.4, 20932.8, 20035.2, 24202.4, 39956.8, 53236, 43016, 32613.2, 44496,
  50104, 14400.8, 3200, 1506, 942, 610, 442, 368, 319.6, 294, 277.6, 276, 290,
] as const;

const DEOXY_HB = [
  223296, 303956, 407560, 528600, 413280, 103292, 23388.8, 16156.4, 14550,
  16684, 20862, 25773.6, 31589.6, 39036.4, 46592, 53412, 53788, 45072, 37020,
  28324.4, 14677.2, 9443.6, 6509.6, 5148.8, 4345.2, 3750.12, 3226.56, 2795.12,
  2407.92, 2051.96, 1794.28,
] as const;

const CIE_X = [
  0.01431, 0.04351, 0.13438, 0.2839, 0.34828, 0.3362, 0.2908, 0.19536, 0.09564,
  0.03201, 0.0049, 0.0093, 0.06327, 0.1655, 0.2904, 0.43345, 0.5945, 0.7621,
  0.9163, 1.0263, 1.0622, 1.0026, 0.85445, 0.6424, 0.4479, 0.2835, 0.1649,
  0.0874, 0.04677, 0.0227, 0.01136,
] as const;

const CIE_Y = [
  0.000396, 0.00121, 0.004, 0.0116, 0.023, 0.038, 0.06, 0.09098, 0.13902,
  0.20802, 0.323, 0.503, 0.71, 0.862, 0.954, 0.99495, 0.995, 0.952, 0.87, 0.757,
  0.631, 0.503, 0.381, 0.265, 0.175, 0.107, 0.061, 0.032, 0.017, 0.00821,
  0.0041,
] as const;

const CIE_Z = [
  0.06785, 0.2074, 0.6456, 1.3856, 1.74706, 1.77211, 1.6692, 1.28764, 0.81295,
  0.46518, 0.272, 0.1582, 0.07825, 0.04216, 0.0203, 0.00875, 0.0039, 0.0021,
  0.00165, 0.0011, 0.0008, 0.00034, 0.00019, 0.00005, 0.00002, 0, 0, 0, 0, 0, 0,
] as const;

const D65 = [
  82.7549, 91.486, 93.4318, 86.6823, 104.865, 117.008, 117.812, 114.861,
  115.923, 108.811, 109.354, 107.802, 104.79, 107.689, 104.405, 104.046, 100,
  96.3342, 95.788, 88.6856, 90.0062, 89.5991, 87.6987, 83.2886, 83.6992,
  80.0268, 80.2146, 82.2778, 78.2842, 69.7213, 71.6091,
] as const;

const OPTICAL_TABLE = WAVELENGTHS_NM.map((nm) => ({
  melaninAbs: 6.6e10 * nm ** -3.33,
  baselineAbs: 7.84e7 * nm ** -3.255,
  scattering: 0.5 * 4.6 * (nm / 500) ** -1.421,
}));

function xyzToLinearSrgb(
  x: number,
  y: number,
  z: number,
): [number, number, number] {
  return [
    3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
    -0.969266 * x + 1.8760108 * y + 0.041556 * z,
    0.0556434 * x - 0.2040259 * y + 1.0572252 * z,
  ];
}

function spectrumToXyz(
  sampleAt: (idx: number) => number,
): [number, number, number] {
  let x = 0;
  let y = 0;
  let z = 0;
  let norm = 0;
  for (let i = 0; i < 31; i++) {
    const weighted = sampleAt(i) * D65[i];
    x += weighted * CIE_X[i];
    y += weighted * CIE_Y[i];
    z += weighted * CIE_Z[i];
    norm += D65[i] * CIE_Y[i];
  }
  return [x / norm, y / norm, z / norm];
}

const WHITE_REF = xyzToLinearSrgb(...spectrumToXyz(() => 1));

function computeSkinReflectance(
  melanin: number,
  blood: number,
  oxygenation: number,
): [number, number, number] {
  const [r, g, b] = xyzToLinearSrgb(
    ...spectrumToXyz((i) => {
      const opt = OPTICAL_TABLE[i];
      const s = opt.scattering;
      const ke =
        1.6 * (melanin * opt.melaninAbs + (1 - melanin) * opt.baselineAbs);
      const hb = oxygenation * OXY_HB[i] + (1 - oxygenation) * DEOXY_HB[i];
      const kd = 1.6 * (blood * 5.356e-4 * hb + (1 - blood) * opt.baselineAbs);

      const f = 1 + kd / s;
      const dermisRefl = f - Math.sqrt(Math.max(0, f * f - 1));
      const a = 1 + ke / s;
      const q = Math.sqrt(Math.max(0, a * a - 1));
      const x = q * s * 0.06;
      const denom = a * Math.sinh(x) + q * Math.cosh(x);
      const r1 = Math.sinh(x) / denom;
      const t1 = q / denom;
      const total = r1 + (t1 * t1 * dermisRefl) / (1 - r1 * dermisRefl);
      return (0.47 * total) / (1 - 0.53 * total);
    }),
  );

  return [
    Math.max(0, r / WHITE_REF[0]),
    Math.max(0, g / WHITE_REF[1]),
    Math.max(0, b / WHITE_REF[2]),
  ];
}

const SKIN_LUT_RANGE = {
  melaninMin: 0.005,
  melaninMax: 0.15,
  bloodMin: 0.001,
  bloodMax: 0.15,
  oxyMin: 0.3,
  oxyMax: 0.95,
} as const;

let cachedLut: SkinLutData | null = null;

export function getSkinReflectanceLut(): SkinLutData {
  if (cachedLut) return cachedLut;
  const melaninSlices = 64;
  const bloodSlices = 64;
  const oxySlices = 4;
  const width = melaninSlices * oxySlices;
  const height = bloodSlices;
  const data = new Uint8Array(width * height * 4);

  const logSample = (min: number, max: number, idx: number, count: number) =>
    min * (max / min) ** (idx / (count - 1));

  for (let o = 0; o < oxySlices; o++) {
    const oxy =
      SKIN_LUT_RANGE.oxyMin +
      ((SKIN_LUT_RANGE.oxyMax - SKIN_LUT_RANGE.oxyMin) * o) / (oxySlices - 1);
    for (let j = 0; j < bloodSlices; j++) {
      const blood = logSample(
        SKIN_LUT_RANGE.bloodMin,
        SKIN_LUT_RANGE.bloodMax,
        j,
        bloodSlices,
      );
      for (let i = 0; i < melaninSlices; i++) {
        const mel = logSample(
          SKIN_LUT_RANGE.melaninMin,
          SKIN_LUT_RANGE.melaninMax,
          i,
          melaninSlices,
        );
        const [r, g, b] = computeSkinReflectance(mel, blood, oxy);
        const px = (j * width + o * melaninSlices + i) * 4;
        data[px] = Math.round(Math.min(1, r) * 255);
        data[px + 1] = Math.round(Math.min(1, g) * 255);
        data[px + 2] = Math.round(Math.min(1, b) * 255);
        data[px + 3] = 255;
      }
    }
  }

  cachedLut = {
    width,
    height,
    melaninSlices,
    bloodSlices,
    oxySlices,
    data,
  };
  return cachedLut;
}
