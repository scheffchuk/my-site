import { clamp, smoothstep } from "./data";
import type { RawEyeMesh, RawHairMesh, RawHeadMesh } from "./types";

const MM_TO_M = 0.001;

export const HEAD_VERTEX_STRIDE = 18;
export const EYE_VERTEX_STRIDE = 8;
export const HAIR_VERTEX_STRIDE = 12;

export const LEFT_EYE_CENTER_M: readonly [number, number, number] = [
  0.0315, 0.0172, 0.0728,
];
export const RIGHT_EYE_CENTER_M: readonly [number, number, number] = [
  -0.0315, 0.0172, 0.0728,
];
const EYE_RADIUS_M = 0.0118;

function gauss(d: number, sigma: number): number {
  const t = d / sigma;
  return Math.exp(-0.5 * t * t);
}

function gauss2(dx: number, dy: number, sx: number, sy: number): number {
  const a = dx / sx;
  const b = dy / sy;
  return Math.exp(-0.5 * (a * a + b * b));
}

function hash1(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function eyeLidBounds(absX: number): {
  inSpan: boolean;
  u: number;
  yUp: number;
  yLo: number;
} {
  const u = (absX - 31.5) / 14.0;
  if (Math.abs(u) >= 1) {
    return { inSpan: false, u, yUp: 17.2, yLo: 17.2 };
  }
  const arch = Math.pow(Math.max(0, 1 - u * u), 0.72);
  const yUp = 17.3 + 4.25 * arch + 0.6 * u;
  const yLo = 17.3 - 3.35 * Math.pow(Math.max(0, 1 - u * u), 0.76) + 0.45 * u;
  return { inSpan: true, u, yUp, yLo };
}

function evalSmoothCrossSection(
  theta: number,
  y: number,
): {
  x: number;
  z: number;
  zCenter: number;
} {
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const front = clamp(cosT, 0, 1);
  const back = clamp(-cosT, 0, 1);
  const side = Math.abs(sinT);

  const domeT = clamp((y - 54) / 78, 0, 1);
  const domeR = Math.sqrt(Math.max(0.0001, 1 - domeT * domeT));

  const jawLineY = -56 - 38 * Math.pow(front, 1.35) - 18 * back;
  const jawTaper = smoothstep(-16, jawLineY, y);
  const underChin = smoothstep(jawLineY + 14, jawLineY - 24, y);
  const neckBlend = smoothstep(jawLineY + 10, jawLineY - 28, y);
  const trapBlend = smoothstep(-126, -208, y);
  const shoulderBlend = smoothstep(-168, -245, y);

  const craniumRx =
    (76.5 +
      2.4 * gauss(y - 4, 24) -
      3.0 * gauss(y - 38, 18) * side -
      jawTaper * (15.5 + 16.0 * front * front)) *
    domeR;

  const craniumRzF =
    (95.5 +
      2.4 * gauss(y - 46, 22) -
      5.0 * gauss(y - 16, 15) +
      4.2 * gauss(y + 82, 14) -
      underChin * 40.0) *
    domeR;

  const craniumRzB =
    (93.0 + 4.8 * gauss(y - 24, 34) - 21.0 * smoothstep(0, -90, y)) * domeR;

  const craniumZc = 2.0 * smoothstep(-74, 14, y) - 8.0 * underChin * back;

  const neckRx =
    56.5 + 16.0 * trapBlend + 148.0 * Math.pow(shoulderBlend, 0.78);
  const neckRzF = 53.5 + 16.0 * trapBlend + 24.0 * shoulderBlend;
  const neckRzB = 59.5 + 14.0 * trapBlend + 24.0 * shoulderBlend;
  const neckZc = -18.0 - 10.0 * shoulderBlend;

  const rx = craniumRx * (1 - neckBlend) + neckRx * neckBlend;
  const rzF = craniumRzF * (1 - neckBlend) + neckRzF * neckBlend;
  const rzB = craniumRzB * (1 - neckBlend) + neckRzB * neckBlend;
  const zCenter = craniumZc * (1 - neckBlend) + neckZc * neckBlend;

  const rz = cosT >= 0 ? rzF : rzB;
  return {
    x: sinT * rx,
    z: zCenter + cosT * rz,
    zCenter,
  };
}

function evalHeadSurfacePoint(
  theta: number,
  v: number,
): {
  x: number;
  y: number;
  z: number;
  eyelidSign: number;
  softness: number;
  translucency: number;
  lipBlend: number;
  youngDelta: [number, number, number];
  oldDelta: [number, number, number];
} {
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const sideWeight = Math.abs(sinT);

  let y: number;
  if (v < 0.2) {
    y = -245 + (v / 0.2) * 145;
  } else if (v < 0.82) {
    const t = (v - 0.2) / 0.62;
    y = -100 + t * 172;
  } else {
    const t = (v - 0.82) / 0.18;
    y = 72 + Math.sin(t * Math.PI * 0.5) * 60;
  }

  const base = evalSmoothCrossSection(theta, y);
  let x = base.x;
  let z = base.z;

  if (y < -150) {
    const st = smoothstep(-150, -245, y);
    y -= Math.pow(sideWeight, 1.55) * 24 * st;
  }

  const absX = Math.abs(x);
  const signX = x >= 0 ? 1 : -1;
  const frontMask = smoothstep(0.06, 0.46, cosT);
  const faceMask =
    frontMask * smoothstep(-108, -82, y) * smoothstep(106, 76, y);

  let eyelidSign = 0;
  let softness = 0.06;
  let translucency = 0.08;
  let lipBlend = 0;

  if (faceMask > 0.001) {
    const browArchY =
      34.0 + 3.0 * gauss(absX - 27, 14) - 2.6 * smoothstep(38, 60, absX);
    const browRidge =
      4.8 * gauss(y - browArchY, 6.8) * smoothstep(60, 22, absX) * frontMask;
    const glabellaDip = -2.0 * gauss2(absX, y - 24, 9.5, 6.2) * frontMask;
    z += (browRidge + glabellaDip) * faceMask;

    const eyeSocket =
      -9.6 * gauss2(absX - 31.5, y - 17.0, 15.8, 10.2) * frontMask;
    const innerCanthus =
      -4.5 * gauss2(absX - 16.2, y - 15.2, 5.2, 4.4) * frontMask;
    z += (eyeSocket + innerCanthus) * faceMask;

    const bridgeT = clamp((24 - y) / 42, 0, 1);
    const bridgeProfile =
      smoothstep(29, 17, y) *
      smoothstep(-26.5, -15, y) *
      (7.8 + 14.2 * Math.pow(bridgeT, 0.88) + 1.5 * gauss(y - 3, 7.5));
    const bridgeWidth = 4.9 + 3.6 * Math.pow(bridgeT, 1.1);
    const noseBridge = bridgeProfile * gauss(absX, bridgeWidth) * frontMask;
    const noseTip = 13.5 * gauss2(absX, y + 17.8, 8.2, 7.2) * frontMask;
    const noseColumella = 5.4 * gauss2(absX, y + 25.0, 3.3, 3.6) * frontMask;
    const alarWing = 6.6 * gauss2(absX - 12.2, y + 21.6, 4.4, 4.4) * frontMask;
    const alarCrease =
      -2.4 * gauss2(absX - 16.4, y + 20.4, 2.3, 5.6) * frontMask;
    const nostrilHole =
      -5.4 * gauss2(absX - 7.1, y + 25.8, 2.9, 2.1) * frontMask;
    z +=
      (noseBridge +
        noseTip +
        noseColumella +
        alarWing +
        alarCrease +
        nostrilHole) *
      faceMask;
    y += -2.4 * gauss2(absX, y + 21.0, 8.0, 6.0) * frontMask;

    const cheekBone =
      5.2 * gauss2(absX - 42, y + 6, 16, 13) * smoothstep(-0.08, 0.52, cosT);
    const cheekFull = 3.2 * gauss2(absX - 35, y + 26, 16, 15) * frontMask;
    const buccalHollow =
      -3.0 * gauss2(absX - 47, y + 43, 12, 15) * smoothstep(-0.05, 0.5, cosT);
    z += cheekBone + cheekFull + buccalHollow;
    x += signX * (2.2 * gauss2(absX - 54, y + 4, 15, 12));

    const nlfT = clamp((-16 - y) / 36, 0, 1);
    const nlfX = 17.8 + nlfT * 14.5;
    const nlfMask =
      smoothstep(-10, -19, y) * smoothstep(-57, -43, y) * frontMask;
    const nlfDist = absX - nlfX;
    z +=
      (-1.5 * gauss(nlfDist, 2.6) + 1.6 * gauss(nlfDist - 4.8, 4.4)) * nlfMask;

    const philtrum = -1.6 * gauss2(absX, y + 39.5, 2.7, 6.2) * frontMask;
    const philtrumRidge =
      0.9 * gauss2(absX - 5.0, y + 40.0, 2.0, 5.5) * frontMask;

    const mouthU = absX / 25.5;
    const mouthEnv = mouthU < 1 ? Math.pow(1 - mouthU * mouthU, 0.68) : 0;
    const cupidsBow =
      -50.6 +
      1.0 * Math.cos(clamp(absX / 4.8, 0, Math.PI)) * smoothstep(12, 0, absX);
    const upperLipY = cupidsBow - 4.0 * (1 - mouthEnv);
    const mouthLineY = -54.5 - 0.6 * mouthU * mouthU;
    const lowerLipY = -58.2 + 3.0 * (1 - mouthEnv);

    const upperLip = 3.8 * mouthEnv * gauss(y - upperLipY, 2.7) * frontMask;
    const lowerLip = 4.4 * mouthEnv * gauss(y - lowerLipY, 3.2) * frontMask;
    const mouthPart = -3.4 * mouthEnv * gauss(y - mouthLineY, 1.3) * frontMask;
    const cornerDimple =
      -2.2 * gauss2(absX - 25.5, y + 54.8, 3.2, 3.2) * frontMask;
    const labioMental = -2.8 * gauss2(absX, y + 69.5, 15, 4.5) * frontMask;
    const chinBoss = 5.6 * gauss2(absX, y + 84.5, 15.5, 10.0) * frontMask;

    z +=
      philtrum +
      philtrumRidge +
      upperLip +
      lowerLip +
      mouthPart +
      cornerDimple +
      labioMental +
      chinBoss;

    lipBlend = clamp(
      mouthEnv *
        (gauss(y - upperLipY, 2.8) + gauss(y - lowerLipY, 3.3)) *
        frontMask,
      0,
      1,
    );
    translucency = Math.max(translucency, lipBlend * 0.34);

    const nostrilTrans =
      gauss2(absX - 11.2, y + 21.5, 7.2, 7.0) * frontMask * 0.72;
    translucency = Math.max(translucency, nostrilTrans);

    const cheekSoft =
      0.92 * gauss2(absX - 37, y + 32, 22, 23) * frontMask +
      0.52 * gauss2(absX, y + 54, 22, 13) * frontMask +
      0.34 * gauss2(absX - 26, y + 66, 17, 15) * frontMask;
    const boneLock =
      smoothstep(30, 54, y) + 0.85 * gauss2(absX, y + 4, 10.5, 19) * frontMask;
    softness = clamp(cheekSoft * (1 - clamp(boneLock, 0, 0.85)), 0.04, 1.0);

    const lid = eyeLidBounds(absX);
    if (cosT > 0.45) {
      const eyeCx = signX * 31.5;
      const eyeCy = 17.2;
      const eyeCz = 72.8;
      const dxE = x - eyeCx;
      const dyE = y - eyeCy;
      const dist2E = dxE * dxE + dyE * dyE;

      if (lid.inSpan) {
        const lidShellR = 12.85;
        const midY = (lid.yUp + lid.yLo) * 0.5;
        const halfH = Math.max(0.4, (lid.yUp - lid.yLo) * 0.5);
        const signedLid = Math.abs(y - midY) - halfH;
        const shellZ =
          eyeCz + Math.sqrt(Math.max(4, lidShellR * lidShellR - dist2E));

        if (signedLid < 0) {
          const insideT = clamp(-signedLid / halfH, 0, 1);
          const recess = smoothstep(0.0, 0.32, insideT);
          z = shellZ + 0.45 - recess * 18.0;
          eyelidSign = y >= midY ? 1 - recess : -(1 - recess);
        } else if (signedLid < 7.2) {
          const rimW = smoothstep(7.2, 0.0, signedLid);
          const cushion = 0.7 * gauss(signedLid - 1.2, 1.35);
          const crease =
            y >= midY
              ? -1.3 * gauss(signedLid - 4.0, 1.25)
              : -0.65 * gauss(signedLid - 4.2, 1.6);
          z = Math.max(
            z * (1 - rimW) + (shellZ + 0.5 + cushion + crease) * rimW,
            shellZ + 0.3,
          );
          eyelidSign = y >= midY ? rimW : -rimW;
        } else if (dist2E < 13.0 * 13.0) {
          const guardZ = eyeCz + Math.sqrt(13.0 * 13.0 - dist2E) + 0.4;
          if (z < guardZ) z = guardZ;
        }
      } else if (dist2E < 13.0 * 13.0) {
        const guardZ = eyeCz + Math.sqrt(13.0 * 13.0 - dist2E) + 0.4;
        if (z < guardZ) z = guardZ;
      }
    }
  }

  if (y < -95 && y > -210) {
    const nt = clamp((-95 - y) / 100, 0, 1);
    const scmX = 50 * (1 - nt) + 13 * nt;
    const scm =
      3.2 *
      gauss(absX - scmX, 8.8) *
      smoothstep(-96, -114, y) *
      smoothstep(-202, -172, y) *
      smoothstep(-0.2, 0.5, cosT);
    const adamApple = 3.6 * gauss2(absX, y + 129, 9.0, 10.5) * frontMask;
    const sternalNotch = -4.2 * gauss2(absX, y + 186, 13, 9.5) * frontMask;
    const clavicle =
      3.8 *
      gauss(y + 184 + 0.035 * absX, 7.2) *
      smoothstep(15, 35, absX) *
      smoothstep(155, 118, absX) *
      frontMask;
    z += scm + adamApple + sternalNotch + clavicle;
  }

  y +=
    (signX > 0 ? 0.65 : -0.45) * gauss2(absX - 29, y - 34, 17, 11) * frontMask;
  x += -0.75 * gauss2(absX, y + 4, 9.5, 17) * frontMask;

  const headMask = smoothstep(-105, -75, y);
  const neckTorsoMask = 1 - headMask;
  const eyeLockMask = gauss2(absX - 31.5, y - 17.2, 18.0, 12.0) * frontMask;

  const uniformYoungX = x * -0.09;
  const uniformYoungY = y * -0.09;
  const uniformYoungZ = z * -0.09;

  const sculptYoungX =
    x * (-0.09 * headMask - 0.2 * neckTorsoMask) +
    signX * 4.2 * gauss2(absX - 34, y + 30, 17, 16) * frontMask;
  const sculptYoungY =
    (y > 0 ? -0.09 * y : -0.13 * y * headMask) +
    10.0 * smoothstep(-40, -94, y) * headMask +
    (eyelidSign > 0 ? 1.0 * eyelidSign : 0);
  const sculptYoungZ =
    z * (-0.09 * headMask - 0.14 * neckTorsoMask) -
    3.8 * gauss2(absX, y + 14, 10.5, 16) * frontMask +
    3.6 * gauss2(absX - 32, y + 28, 16, 15) * frontMask -
    3.4 * gauss2(absX, y + 84, 15, 10) * frontMask;

  const youngX = sculptYoungX * (1 - eyeLockMask) + uniformYoungX * eyeLockMask;
  const youngY = sculptYoungY * (1 - eyeLockMask) + uniformYoungY * eyeLockMask;
  const youngZ = sculptYoungZ * (1 - eyeLockMask) + uniformYoungZ * eyeLockMask;

  const jowlMask = gauss2(absX - 36, y + 66, 16, 17) * frontMask;
  const underEyeBag = gauss2(absX - 31, y - 5.5, 10.5, 5.2) * frontMask;
  const templeHollow = gauss2(absX - 61, y - 34, 14, 18) * sideWeight;
  const cheekHollow = gauss2(absX - 46, y + 40, 12, 14) * frontMask;
  const oldNlfT = clamp((-16 - y) / 38, 0, 1);
  const oldNlf =
    gauss(absX - (17.8 + oldNlfT * 14.5), 2.4) *
    smoothstep(-12, -20, y) *
    smoothstep(-57, -43, y) *
    frontMask;

  const oldX =
    signX * (1.8 * jowlMask - 2.4 * templeHollow - 1.7 * cheekHollow);
  const oldY =
    -4.5 * jowlMask -
    2.1 * underEyeBag -
    1.6 * gauss2(absX, y + 18, 8.5, 7.5) * frontMask -
    (eyelidSign > 0 ? 1.1 * eyelidSign : 0);
  const oldZ =
    2.8 * jowlMask +
    2.1 * underEyeBag -
    2.0 * templeHollow -
    1.9 * cheekHollow -
    1.6 * oldNlf +
    1.5 * gauss2(absX - 24, y + 135, 11, 24) * frontMask;

  return {
    x: x * MM_TO_M,
    y: y * MM_TO_M,
    z: z * MM_TO_M,
    eyelidSign,
    softness,
    translucency,
    lipBlend,
    youngDelta: [youngX * MM_TO_M, youngY * MM_TO_M, youngZ * MM_TO_M],
    oldDelta: [oldX * MM_TO_M, oldY * MM_TO_M, oldZ * MM_TO_M],
  };
}

function appendShirtMesh(
  outPositions: number[],
  outUvs: number[],
  outAnatomy: number[],
  outYoung: number[],
  outOld: number[],
  outIndices: number[],
) {
  const segU = 96;
  const segV = 28;
  const baseIndex = outPositions.length / 3;

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const isCollarInner = iv === 0;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = (2 * u - 1) * Math.PI;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const front = clamp(cosT, 0, 1);
      const back = clamp(-cosT, 0, 1);
      const side = Math.abs(sinT);

      const collarY =
        -172 - 26 * Math.pow(front, 1.55) + 12 * Math.pow(back, 1.2);
      const hemY = -335;
      const y = isCollarInner
        ? collarY - 2
        : collarY + (hemY - collarY) * Math.pow(v, 1.08);

      const body = evalSmoothCrossSection(theta, Math.max(-245, y));
      const ribBand = gauss(v - 0.06, 0.045);
      const offsetMm = isCollarInner ? -1.5 : 3.2 + 2.4 * ribBand + v * 6.0;

      const dropY =
        Math.pow(side, 1.5) * 30 * smoothstep(0.02, 0.55, v) +
        Math.pow(side, 2.0) * 14 * smoothstep(0.5, 1.0, v);

      const rLen = Math.hypot(body.x, body.z - body.zCenter) || 1;
      const sx = (body.x + (body.x / rLen) * offsetMm) * MM_TO_M;
      const sy = (y - dropY) * MM_TO_M;
      const sz =
        (body.z + ((body.z - body.zCenter) / rLen) * offsetMm) * MM_TO_M;

      outPositions.push(sx, sy, sz);
      outUvs.push(u, v);
      outAnatomy.push(0, 0, 0, 2);
      outYoung.push(sx * -0.22, 0.014, sz * -0.15);
      outOld.push(0, 0.004, 0);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = baseIndex + iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      outIndices.push(a, c, b, b, c, d);
    }
  }
}

function appendEarMesh(
  side: 1 | -1,
  outPositions: number[],
  outUvs: number[],
  outAnatomy: number[],
  outYoung: number[],
  outOld: number[],
  outIndices: number[],
) {
  const segU = 24;
  const segV = 18;
  const baseIndex = outPositions.length / 3;

  const evalEar = (u: number, v: number) => {
    const phi = u * Math.PI * 2;
    const rad = v;

    const ex = Math.cos(phi) * 15.0 * rad;
    const ey = Math.sin(phi) * 29.5 * rad + 2.0 * Math.cos(phi) * rad;
    const lobeBulge =
      3.0 * gauss(phi + Math.PI * 0.5, 0.55) * smoothstep(0.3, 1.0, rad);
    const upperWidth = 2.4 * gauss(phi - Math.PI * 0.35, 0.7) * rad;

    const localY = ey - lobeBulge;
    const localBack = ex + upperWidth * Math.cos(phi);

    const helixRim = 3.8 * gauss(rad - 0.9, 0.13) * smoothstep(-22, -4, localY);
    const antiHelix =
      2.3 * gauss(rad - 0.58, 0.14) * smoothstep(-16, 17, localY);
    const conchaCup = -4.6 * gauss(rad - 0.28, 0.23);
    const frontThickness =
      (1 - rad * rad) * 4.2 + helixRim + antiHelix + conchaCup;
    const earPinOut =
      Math.min(13.8, 3.2 + 12.2 * smoothstep(-13, 15, localBack)) +
      frontThickness;

    const flareAngle = 0.32;
    const cosF = Math.cos(flareAngle);
    const sinF = Math.sin(flareAngle);

    const ox = side * (69.5 + earPinOut * cosF - localBack * sinF * 0.32);
    const oy = 1.5 + localY;
    const oz = -6.5 - localBack * cosF - earPinOut * sinF;

    const translucency = clamp(
      0.42 + 0.52 * smoothstep(0.35, 0.95, rad),
      0,
      0.96,
    );

    return {
      x: ox * MM_TO_M,
      y: oy * MM_TO_M,
      z: oz * MM_TO_M,
      u: 0.5 + 0.5 * Math.cos(phi) * rad,
      v: 0.5 + 0.5 * Math.sin(phi) * rad,
      translucency,
      youngDelta: [-side * 0.0055, 0.0015, 0.001] as [number, number, number],
      oldDelta: [
        side * 0.0016,
        -0.0036 * smoothstep(10, -26, localY),
        -0.001,
      ] as [number, number, number],
    };
  };

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const t = v < 0.5 ? v * 2 : (1 - v) * 2;
    const isBack = v > 0.5;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const pt = evalEar(u, Math.max(0.02, t));
      const backShift = isBack ? -0.0038 * (1 - t * 0.55) : 0;
      outPositions.push(
        pt.x + side * backShift * 0.7,
        pt.y,
        pt.z + backShift * 0.7,
      );
      outUvs.push(pt.u, pt.v);
      outAnatomy.push(0, 0.05, pt.translucency, 0);
      outYoung.push(...pt.youngDelta);
      outOld.push(...pt.oldDelta);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = baseIndex + iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (side > 0) {
        outIndices.push(a, c, b, b, c, d);
      } else {
        outIndices.push(a, b, c, b, d, c);
      }
    }
  }
}

function computeSmoothNormals(
  positions: Float32Array<ArrayBuffer>,
  indices: Uint32Array<ArrayBuffer>,
  seamCols: number,
  seamRows: number,
): Float32Array<ArrayBuffer> {
  const vertexCount = positions.length / 3;
  const normals = new Float32Array(vertexCount * 3);

  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 3;
    const ib = indices[i + 1] * 3;
    const ic = indices[i + 2] * 3;

    const ax = positions[ia];
    const ay = positions[ia + 1];
    const az = positions[ia + 2];

    const abx = positions[ib] - ax;
    const aby = positions[ib + 1] - ay;
    const abz = positions[ib + 2] - az;

    const acx = positions[ic] - ax;
    const acy = positions[ic + 1] - ay;
    const acz = positions[ic + 2] - az;

    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;

    normals[ia] += nx;
    normals[ia + 1] += ny;
    normals[ia + 2] += nz;
    normals[ib] += nx;
    normals[ib + 1] += ny;
    normals[ib + 2] += nz;
    normals[ic] += nx;
    normals[ic + 1] += ny;
    normals[ic + 2] += nz;
  }

  const rowStride = seamCols + 1;
  for (let iv = 0; iv <= seamRows; iv++) {
    const i0 = iv * rowStride * 3;
    const i1 = (iv * rowStride + seamCols) * 3;
    const sx = normals[i0] + normals[i1];
    const sy = normals[i0 + 1] + normals[i1 + 1];
    const sz = normals[i0 + 2] + normals[i1 + 2];
    normals[i0] = sx;
    normals[i0 + 1] = sy;
    normals[i0 + 2] = sz;
    normals[i1] = sx;
    normals[i1 + 1] = sy;
    normals[i1 + 2] = sz;
  }

  for (let i = 0; i < vertexCount; i++) {
    const p = i * 3;
    const len = Math.hypot(normals[p], normals[p + 1], normals[p + 2]) || 1;
    normals[p] /= len;
    normals[p + 1] /= len;
    normals[p + 2] /= len;
  }

  return normals;
}

let cachedHeadMesh: RawHeadMesh | null = null;

export function getHeadBustMesh(): RawHeadMesh {
  if (cachedHeadMesh) return cachedHeadMesh;

  const cols = 164;
  const rows = 144;

  const posList: number[] = [];
  const uvList: number[] = [];
  const anatomyList: number[] = [];
  const youngList: number[] = [];
  const oldList: number[] = [];

  for (let iv = 0; iv <= rows; iv++) {
    const v = iv / rows;
    for (let iu = 0; iu <= cols; iu++) {
      const u = iu / cols;
      const s = 2 * u - 1;
      const theta = Math.PI * s - 0.56 * Math.sin(Math.PI * s);
      const pt = evalHeadSurfacePoint(theta, v);
      posList.push(pt.x, pt.y, pt.z);
      uvList.push(u, v);
      anatomyList.push(
        pt.eyelidSign,
        pt.softness,
        pt.translucency,
        pt.lipBlend,
      );
      youngList.push(...pt.youngDelta);
      oldList.push(...pt.oldDelta);
    }
  }

  const indices: number[] = [];
  const stride = cols + 1;
  for (let iv = 0; iv < rows; iv++) {
    for (let iu = 0; iu < cols; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  appendShirtMesh(posList, uvList, anatomyList, youngList, oldList, indices);
  appendEarMesh(1, posList, uvList, anatomyList, youngList, oldList, indices);
  appendEarMesh(-1, posList, uvList, anatomyList, youngList, oldList, indices);

  const positions = new Float32Array(posList);
  const indexArray = new Uint32Array(indices);
  const normals = computeSmoothNormals(positions, indexArray, cols, rows);

  const vertexCount = positions.length / 3;
  const vertices = new Float32Array(vertexCount * HEAD_VERTEX_STRIDE);
  const softness = new Float32Array(vertexCount);

  for (let i = 0; i < vertexCount; i++) {
    const o = i * HEAD_VERTEX_STRIDE;
    const p = i * 3;
    const u = i * 2;
    const a = i * 4;

    vertices[o] = positions[p];
    vertices[o + 1] = positions[p + 1];
    vertices[o + 2] = positions[p + 2];

    vertices[o + 3] = normals[p];
    vertices[o + 4] = normals[p + 1];
    vertices[o + 5] = normals[p + 2];

    vertices[o + 6] = uvList[u];
    vertices[o + 7] = uvList[u + 1];

    vertices[o + 8] = anatomyList[a];
    vertices[o + 9] = anatomyList[a + 1];
    vertices[o + 10] = anatomyList[a + 2];
    vertices[o + 11] = anatomyList[a + 3];

    vertices[o + 12] = youngList[p];
    vertices[o + 13] = youngList[p + 1];
    vertices[o + 14] = youngList[p + 2];

    vertices[o + 15] = oldList[p];
    vertices[o + 16] = oldList[p + 1];
    vertices[o + 17] = oldList[p + 2];

    softness[i] = anatomyList[a + 1];
  }

  const mesh: RawHeadMesh = {
    vertices,
    indices: indexArray,
    vertexCount,
    indexCount: indexArray.length,
    positions,
    normals,
    softness,
  };
  cachedHeadMesh = mesh;
  return mesh;
}

let cachedEyeMesh: RawEyeMesh | null = null;

export function getEyeballMesh(): RawEyeMesh {
  if (cachedEyeMesh) return cachedEyeMesh;

  const segU = 36;
  const segV = 24;
  const vertices: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const phi = v * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = u * Math.PI * 2;
      const nx = sinP * Math.cos(theta);
      const ny = sinP * Math.sin(theta);
      const nz = cosP;

      const corneaBulge = smoothstep(0.84, 1.0, nz) * 0.0011;
      const r = EYE_RADIUS_M + corneaBulge;

      vertices.push(nx * r, ny * r, nz * r, nx, ny, nz, u, v);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  cachedEyeMesh = {
    vertices: new Float32Array(vertices),
    indices: new Uint16Array(indices),
    vertexCount: vertices.length / EYE_VERTEX_STRIDE,
    indexCount: indices.length,
  };
  return cachedEyeMesh;
}

let cachedHairMesh: RawHairMesh | null = null;

export function getHairMesh(): RawHairMesh {
  if (cachedHairMesh) return cachedHairMesh;

  const verts: number[] = [];
  const indices: number[] = [];

  const pushStrand = (
    root: [number, number, number],
    dir: [number, number, number],
    normal: [number, number, number],
    lengthM: number,
    widthM: number,
    curlDown: number,
    strandHash: number,
    recedeThreshold: number,
    regionKind: number,
  ) => {
    const segments = 2;
    const baseVertex = verts.length / HAIR_VERTEX_STRIDE;

    const sideX = dir[1] * normal[2] - dir[2] * normal[1];
    const sideY = dir[2] * normal[0] - dir[0] * normal[2];
    const sideZ = dir[0] * normal[1] - dir[1] * normal[0];
    const sideLen = Math.hypot(sideX, sideY, sideZ) || 1;
    const sx = sideX / sideLen;
    const sy = sideY / sideLen;
    const sz = sideZ / sideLen;

    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const taper = (1 - t * 0.86) * widthM;
      const px = root[0] + dir[0] * lengthM * t;
      const py = root[1] + dir[1] * lengthM * t - curlDown * t * t * lengthM;
      const pz = root[2] + dir[2] * lengthM * t;

      for (const side of [-1, 1] as const) {
        verts.push(
          px + sx * taper * side,
          py + sy * taper * side,
          pz + sz * taper * side,
          normal[0],
          normal[1],
          normal[2],
          t,
          strandHash,
          recedeThreshold,
          regionKind,
          dir[0],
          dir[2],
        );
      }
    }

    for (let s = 0; s < segments; s++) {
      const a = baseVertex + s * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  };

  const scalpCount = 5200;
  for (let i = 0; i < scalpCount; i++) {
    const h1 = hash1(i * 1.13 + 1);
    const h2 = hash1(i * 2.37 + 7);
    const h3 = hash1(i * 3.71 + 19);

    const u = ((i + 0.5) / scalpCount + (h1 - 0.5) * 0.0015) % 1;
    const theta = (u * 2 - 1) * Math.PI;
    const front = Math.cos(theta);
    const side = Math.abs(Math.sin(theta));

    const vMin = 0.68 - 0.24 * smoothstep(0.35, -0.75, front);
    const v = vMin + Math.pow(h2, 0.72) * (0.992 - vMin);
    const pt = evalHeadSurfacePoint(theta, v);
    const xMm = pt.x * 1000;
    const yMm = pt.y * 1000;
    const zMm = pt.z * 1000;

    const hairlineY =
      74 +
      14 * Math.pow(side, 1.25) * smoothstep(0.0, 0.9, front) -
      62 * smoothstep(0.22, -0.82, front);
    if (yMm < hairlineY) continue;
    if (Math.abs(xMm) > 64 && yMm < 24 && zMm > -20) continue;

    const templeRecedeZone =
      smoothstep(22, 58, Math.abs(xMm)) *
      smoothstep(22, 74, zMm) *
      smoothstep(112, 66, yMm);
    const crownThinZone =
      smoothstep(100, 130, yMm) * smoothstep(46, -32, zMm) * 0.52;
    const frontRecedeZone =
      smoothstep(56, 92, zMm) * smoothstep(102, 70, yMm) * 0.45;
    const recedeThreshold = clamp(
      1.0 -
        Math.max(templeRecedeZone, crownThinZone, frontRecedeZone) *
          (0.6 + 0.35 * h3),
      0.06,
      1.25,
    );

    const nLen = Math.hypot(pt.x, pt.y - 0.042, pt.z) || 1;
    const nx = pt.x / nLen;
    const ny = (pt.y - 0.042) / nLen;
    const nz = pt.z / nLen;

    const isTop = smoothstep(64, 102, yMm);
    const rawTx = 0.24 * isTop + nx * 0.08 + (h1 - 0.5) * 0.14;
    const rawTy = 0.14 * isTop - 0.86 * (1 - isTop) + ny * 0.08;
    const rawTz =
      0.68 * isTop - 0.28 * (1 - isTop) + nz * 0.08 + (h2 - 0.5) * 0.12;

    const dotTN = rawTx * nx + rawTy * ny + rawTz * nz;
    const tangX = rawTx - nx * dotTN * 0.88;
    const tangY = rawTy - ny * dotTN * 0.88;
    const tangZ = rawTz - nz * dotTN * 0.88;

    const lift = 0.11 + 0.06 * isTop;
    const dirX = tangX + nx * lift;
    const dirY = tangY + ny * lift;
    const dirZ = tangZ + nz * lift;
    const dLen = Math.hypot(dirX, dirY, dirZ) || 1;

    const lengthM = (0.0042 + 0.0034 * isTop) * (0.72 + 0.5 * h3);
    const widthM = 0.00068 + 0.00028 * h1;

    pushStrand(
      [pt.x - nx * 0.0006, pt.y - ny * 0.0006, pt.z - nz * 0.0006],
      [dirX / dLen, dirY / dLen, dirZ / dLen],
      [nx, ny, nz],
      lengthM,
      widthM,
      0.16,
      h3,
      recedeThreshold,
      0,
    );
  }

  for (const side of [-1, 1] as const) {
    const browCount = 240;
    for (let i = 0; i < browCount; i++) {
      const t = i / (browCount - 1);
      const h1 = hash1(i * 4.19 + (side > 0 ? 11 : 73));
      const h2 = hash1(i * 7.31 + (side > 0 ? 29 : 97));
      const absXMm = 11.5 + t * 40.0;
      const archY = 31.6 + 4.1 * Math.sin(t * Math.PI * 0.9) - 1.9 * t * t;
      const spreadY = (h1 - 0.5) * (5.6 * (1 - 0.48 * t));
      const yMm = archY + spreadY;

      const xMm = side * absXMm;
      const zMm =
        99.2 -
        0.0094 * absXMm * absXMm -
        0.014 * (yMm - 34) * (yMm - 34) +
        1.7 * gauss(absXMm - 26, 15);

      const dirX = side * (0.74 + 0.22 * t);
      const dirY = 0.34 * (1 - t) - 0.28 * t + (h2 - 0.5) * 0.2;
      const dirZ = 0.16 - 0.45 * t;
      const dLen = Math.hypot(dirX, dirY, dirZ) || 1;

      pushStrand(
        [xMm * MM_TO_M, yMm * MM_TO_M, zMm * MM_TO_M],
        [dirX / dLen, dirY / dLen, dirZ / dLen],
        [side * 0.22, 0.28, 0.93],
        (0.0056 + 0.0026 * h2) * (1 - 0.28 * t),
        0.00052,
        0.12,
        h1,
        1.35,
        1,
      );
    }

    const lashCount = 44;
    for (let i = 0; i < lashCount; i++) {
      const u = -0.84 + (i / (lashCount - 1)) * 1.68;
      const h1 = hash1(i * 5.7 + (side > 0 ? 3 : 41));
      const absXMm = 31.5 + u * 13.6;
      const lid = eyeLidBounds(absXMm);
      const eyeCx = side * 31.5;
      const dxE = side * absXMm - eyeCx;
      const dyUp = lid.yUp - 17.2;
      const zUp =
        72.8 + Math.sqrt(Math.max(4, 12.95 * 12.95 - dxE * dxE - dyUp * dyUp));

      const dirX = side * (0.24 * u);
      const dirY = 0.18 + 0.16 * h1;
      const dirZ = 0.95;
      const dLen = Math.hypot(dirX, dirY, dirZ) || 1;

      pushStrand(
        [side * absXMm * MM_TO_M, (lid.yUp - 0.25) * MM_TO_M, zUp * MM_TO_M],
        [dirX / dLen, dirY / dLen, dirZ / dLen],
        [0, 0.35, 0.94],
        (0.0036 + 0.0014 * h1) * Math.max(0.45, 1 - u * u * 0.55),
        0.0003,
        -0.25,
        h1,
        1.5,
        2,
      );
    }
  }

  cachedHairMesh = {
    vertices: new Float32Array(verts),
    indices: new Uint32Array(indices),
    vertexCount: verts.length / HAIR_VERTEX_STRIDE,
    indexCount: indices.length,
  };
  return cachedHairMesh;
}
