import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const { sin, cos, PI, abs } = Math;
const { smoothstep } = T.MathUtils;

// Cut a panel on a 2D pattern, then drape it in local space. UVs are in metres
// so the size of a stitch or a leather pore is independent of the mesh density.
function cut(
  cols: number,
  rows: number,
  point: (u: number, v: number) => [number, number, number, number, number],
) {
  const panel = new T.PlaneGeometry(1, 1, cols, rows);
  const { position, uv } = panel.attributes;
  for (let i = 0; i < position.count; i++) {
    const [x, y, z, s, t] = point(uv.getX(i), uv.getY(i));
    position.setXYZ(i, x, y, z);
    uv.setXY(i, s, t);
  }
  panel.computeVertexNormals();
  return panel;
}

function join(pieces: T.BufferGeometry[]) {
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return geometry;
}

// The inner layer narrows at the waist, with a leather front and a folded
// trouser rise below the belt. The long coat hangs open over both sides.
function vest() {
  return cut(100, 88, (u, v) => {
    const a = (u - 0.5) * PI * 2;
    const d = 0.041 + 0.602 * v;
    const flare = smoothstep(d, 0.402, 0.65);
    const x = 0.192 * sin(a);
    const seam = 0.005 * Math.exp(-abs(x) * 320);
    const wrinkle =
      (0.002 + 0.003 * flare) *
      (sin(89 * d + 9 * sin(a)) * 0.42 +
        sin(29 * d + 25 * a) * 0.42 +
        sin(32 * a + sin(51 * d)));
    const r =
      0.14 +
      0.022 * flare +
      0.025 * (1 - smoothstep(d, 0.1, 0.395)) +
      wrinkle -
      seam;
    return [
      x * (1 + 0.19 * flare),
      -d - 0.073 * flare * sin(a) ** 2,
      -r * cos(a),
      a * 0.192,
      d,
    ];
  });
}

function coatPanel() {
  return cut(68, 96, (u, v) => {
    const d = 0.063 + v * 0.97;
    const flare = smoothstep(d, 0.405, 0.966);
    const gap = 0.415 + 0.41 * flare + 0.13 * (1 - smoothstep(d, 0.07, 0.34));
    const angle = gap + u * (2.83 - gap);
    const s = u * 0.52;
    const opening = Math.exp(-s * 44);
    const hem = 0.004 * Math.exp(-((s - 0.007) ** 2) / 0.00004);
    const rib = sin(21 * angle + sin(5 * v)) + sin(43 * angle - 3 * v) * 0.47;
    const fold =
      (0.004 + 0.009 * flare) * rib + 0.0017 * sin(81 * d + angle * 5);
    const radius = 0.218 + flare * 0.09 + fold + hem;
    const sweep =
      0.197 +
      0.042 * flare +
      0.014 * (1 - smoothstep(d, 0.08, 0.31)) +
      opening * (0.016 + 0.011 * sin(20 * d));
    return [
      radius * sin(angle),
      -d + flare * 0.036 * sin(5 * angle),
      -(sweep + fold * 0.68 + hem) * cos(angle),
      s,
      d,
    ];
  });
}

// Raised belts follow the curvature of the waistcoat. Each buckle is an actual
// bevelled frame, pin and pair of rivets that pick up the nearest light.
function fastening(d: number, width: number, tilt: number, offset: number) {
  const belt = cut(74, 12, (u, v) => {
    const a = (u - 0.5) * PI * 1.45;
    const s = 0.207 * a;
    const x = 0.207 * sin(a);
    const ridge = 0.002 * sin(PI * v) + 0.002 * cos(2 * PI * v);
    const r =
      0.156 +
      0.03 * (1 - smoothstep(d, 0.12, 0.44)) +
      0.006 * Math.exp(-abs(s) * 26) +
      ridge;
    return [
      x,
      -d - tilt * x + (v - 0.5) * width,
      -r * cos(a),
      s - offset,
      (v - 0.5) * width,
    ];
  });
  const w = width * 0.65,
    h = width * 0.62;
  const outline = new T.Shape();
  const hole = new T.Path();
  for (const path of [outline, hole]) {
    const t = path === outline ? 0 : 0.0055;
    const x = w - t,
      y = h - t,
      r = 0.003;
    path.moveTo(-x + r, -y);
    path.lineTo(x - r, -y);
    path.quadraticCurveTo(x, -y, x, -y + r);
    path.lineTo(x, y - r);
    path.quadraticCurveTo(x, y, x - r, y);
    path.lineTo(-x + r, y);
    path.quadraticCurveTo(-x, y, -x, y - r);
    path.lineTo(-x, -y + r);
    path.quadraticCurveTo(-x, -y, -x + r, -y);
  }
  outline.holes.push(hole);
  const frame = new T.ExtrudeGeometry(outline, {
    depth: 0.005,
    bevelSegments: 2,
    bevelSize: 0.0009,
    bevelThickness: 0.001,
    curveSegments: 4,
  });
  const pin = new T.CylinderGeometry(0.0019, 0.0019, w * 1.38, 9)
    .rotateZ(PI / 2)
    .translate(-w * 0.35, 0, -0.001);
  const hardware = join([
    frame,
    pin.toNonIndexed(),
    ...[-1, 1].map((side) =>
      new T.SphereGeometry(0.0042, 10, 8)
        .scale(1, 1, 0.45)
        .translate(side * (w + 0.014), 0, 0.008)
        .toNonIndexed(),
    ),
  ]);
  pin.dispose();
  hardware.rotateZ(-Math.atan(tilt));
  hardware.rotateY(-offset / 0.207);
  hardware.translate(
    offset,
    -d - offset * tilt,
    -0.174 - 0.03 * (1 - smoothstep(d, 0.12, 0.44)),
  );
  return { belt, hardware };
}

// A bias-cut strap crosses the upper chest and turns under the arm.
function shoulderStrap() {
  return cut(14, 54, (u, v) => {
    const a = -0.398 + v * 2.35 + (u - 0.5) * 0.16;
    const d = 0.008 + 0.487 * v - (u - 0.5) * 0.032;
    const s = 0.65 * v;
    const r =
      0.179 +
      0.035 * smoothstep(v, 0.125, 0.39) +
      0.004 * sin(u * PI) +
      0.0015 * sin(v * 36);
    return [0.245 * sin(a), -d, -r * cos(a), s, -0.044 * (u - 0.5)];
  });
}

export function tailoring() {
  const straps = [
    fastening(0.212, 0.034, 0.06, -0.003),
    fastening(0.314, 0.034, -0.014, 0.002),
    fastening(0.454, 0.049, -0.106, 0.015),
  ];
  return {
    vest: vest(),
    coat: coatPanel(),
    belts: join([...straps.map((s) => s.belt), shoulderStrap()]),
    buckles: join(straps.map((s) => s.hardware)),
  };
}

export function leg(thigh: boolean) {
  return cut(48, 64, (u, v) => {
    const a = 2 * PI * u;
    const x = sin(a),
      z = -cos(a);
    const t = 1 - v;
    const high = thigh ? smoothstep(t, 0.18, 0.31) : 0;
    const fold = 44 * t + x * 2.5 + z + 0.9 * sin(17 * t + x);
    const crease = 0.65 * sin(fold) + 0.34 * sin(2.41 * fold + z);
    const strap = thigh
      ? 0
      : smoothstep(t, 0.18, 0.2) * (1 - smoothstep(t, 0.3, 0.32)) +
        smoothstep(t, 0.62, 0.64) * (1 - smoothstep(t, 0.68, 0.7));
    const cuff = thigh
      ? smoothstep(t, 0.18, 0.23) * (1 - smoothstep(t, 0.244, 0.27))
      : 0;
    const base = thigh
      ? 0.074 + 0.022 * sin(2.5 * t)
      : 0.047 + 0.023 * smoothstep(t, 0.23, 0.68) + 0.006 * sin(t * 9 - 4);
    const knee = thigh ? 1 - high : smoothstep(t, 0.68, 0.86);
    const wrinkle =
      (0.002 + 0.009 * knee + 0.008 * high) * crease * (1 - 0.8 * strap);
    const panel = thigh ? 0 : 0.006 * smoothstep(-z, 0.12, 0.45) * sin(PI * t);
    const r = base + wrinkle + 0.005 * strap + 0.009 * cuff + panel;
    return [
      x * r * 0.95,
      t * (thigh ? 1.12 : 1.09) - 0.046,
      z * r * 1.05,
      (u - 0.5) * 0.5,
      t,
    ];
  });
}

// Right sleeve and glove. The other side mirrors the cut. A relaxed hand has
// a longer middle finger, progressively more curl toward the little finger
// and an opposed thumb. Each digit follows its own tapered arc.
export function sleeve() {
  return cut(32, 32, (u, v) => {
    const a = PI * 2 * u;
    const r =
      0.068 -
      0.018 * v +
      (0.002 + 0.005 * v) * sin(v * 40 + sin(a) * (1 + 3 * v));
    return [sin(a) * r, -0.34 * v, -cos(a) * r, u * 0.35, -0.34 * (1 - v)];
  });
}

export function glove() {
  const cuff = cut(44, 76, (u, v) => {
    const d = 0.323 * v - 0.024;
    const a = PI * 2 * u;
    const turn = smoothstep(d, 0.012, 0.031);
    const wrist = smoothstep(d, 0.082, 0.27);
    const loop = smoothstep(d, 0.189, 0.194) * (1 - smoothstep(d, 0.22, 0.225));
    const line = d + 0.006 * cos(a * 2);
    const ribs =
      Math.max(0, 1 - Math.abs(Math.sin((line - 0.035) * 68)) * 0.95) ** 3;
    const plates =
      ribs * smoothstep(d, 0.015, 0.044) * (1 - smoothstep(d, 0.16, 0.185));
    const edge = 0.006 * Math.exp(-((d - 0.012) ** 2) / 0.00004);
    const wrinkle =
      0.0025 * sin(138 * d + sin(2 * a + v) * 3.5) +
      0.001 * cos(193 * d + 3 * a);
    const r =
      0.067 -
      0.011 * turn -
      0.023 * wrist +
      edge +
      0.005 * loop +
      0.005 * plates +
      wrinkle * (1 - loop);
    return [sin(a) * r, -d, -cos(a) * r * 1.12, u * 0.316, d];
  });
  const palm = cut(32, 26, (u, v) => {
    const a = PI * 2 * u;
    const y = 0.261 + 0.12 * v;
    const knuckles =
      (0.87 + 0.13 * sin(v * PI)) * (1 - 0.38 * smoothstep(v, 0.84, 1));
    const tendons = 0.0025 * sin(cos(a) * 11) * sin(v * PI);
    return [
      (sin(a) * (0.032 - 0.01 * v) + tendons) * knuckles - 0.01 * v,
      -y,
      -cos(a) * (0.034 + 0.013 * sin(PI * v * 0.76)) * knuckles,
      u * 0.219,
      y,
    ];
  });
  const digits = [0.083, 0.09, 0.085, 0.07, 0.076].map((length, i) => {
    const thumb = i === 4;
    const base = thumb ? 0.311 : 0.36 + 0.005 * sin(i * 1.28);
    const curl = thumb ? 1.28 : 1.44 + 0.205 * i;
    return cut(14, 18, (u, v) => {
      const a = PI * 2 * u;
      const angle = 0.14 + v * curl;
      const taper = Math.sqrt(1 - Math.pow(smoothstep(v, 0.81, 1), 2));
      const r =
        (thumb ? 0.017 : 0.0135 - 0.0006 * i) *
        taper *
        (1 - v * 0.23 + 0.072 * sin(5 * PI * v));
      const x = thumb
        ? -0.006 - 0.036 * v
        : -0.003 - ((1 - cos(angle)) * length) / curl;
      const y = thumb
        ? base + 0.07 * v
        : base + ((sin(angle) - 0.14) * length) / curl;
      const z = thumb
        ? -0.02 - 0.028 * sin(v * 2.39)
        : (i - 1.5) * 0.0204 * (1 + 0.028 * v);
      return [
        x + r * sin(a) * cos(angle),
        -y - r * sin(a) * sin(angle),
        z - r * cos(a),
        u * 0.079,
        y,
      ];
    });
  });
  return join([cuff, palm, ...digits]);
}
