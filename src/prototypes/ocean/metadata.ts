import type { PrototypeMetadata } from "@/lib/prototypes";

export const metadata: PrototypeMetadata = {
  title: "Open Ocean",
  description: "FFT ocean with NASA Sun, Moon & stars",
  tags: ["3d", "webgpu", "vgpu"],
  createdAt: "2026-12-19",
  updatedAt: "2026-12-25T00:15:00Z",
  credits: [
    {
      name: "Chris Tate (@ctate) — ZeroLang Ocean",
      role: "Original reference",
      url: "https://github.com/vercel-labs/zerolang/tree/main/examples/ocean",
      note: "Remixed from ocean-wasm.vercel.dev.",
    },
    {
      name: "Vercel Labs — vgpu Realistic Ocean",
      role: "Ocean shading & foam architecture",
      url: "https://vgpu.sh/examples/realistic-ocean",
      note: "3-cascade band-limited FFT, persistent Jacobian foam lace, LEAN lost slope variance, and reversed-Z radial sea mesh.",
    },
    {
      name: "NASA SVS Deep Star Maps 2020",
      role: "Star atlas",
      url: "https://svs.gsfc.nasa.gov/4851/",
      note: "Ernie Wright (NASA/GSFC) · Hipparcos-2, Tycho-2, Gaia DR2.",
    },
    {
      name: "NOAA & Jean Meeus",
      role: "Solar & lunar ephemeris",
    },
  ],
};
