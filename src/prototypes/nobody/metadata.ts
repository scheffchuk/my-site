import type { PrototypeMetadata } from "@/lib/prototypes";

export const metadata: PrototypeMetadata = {
  title: "Nobody",
  description: "Photorealistic 3D portrait in WebGPU",
  tags: ["3d", "webgpu", "vgpu"],
  createdAt: "2026-12-30",
  updatedAt: "2026-12-30T14:00:00Z",
  credits: [
    {
      name: "Ediz Ege Mercan — Nobody (MIT)",
      role: "Anatomical portrait assets, lighting calibration & concept",
      url: "https://github.com/EddizEge/nobody",
      note: "MIT-licensed 4-age anatomical head/shirt/mouth/hair geometry and Kubelka-Munk GPU skin/eye maps adapted for a real-time vgpu WebGPU renderer.",
    },
    {
      name: "Eric Heitz et al. (BSD-3)",
      role: "Linearly Transformed Cosines rectangular softbox table",
      url: "https://eheitzresearch.wordpress.com/415-2/",
    },
    {
      name: "Scott Prahl & Steven Jacques (OMLC)",
      role: "Hemoglobin & melanin absorption spectra",
      url: "https://omlc.org/spectra/hemoglobin/",
    },
    {
      name: "Andrew Watson & John Yellott",
      role: "Pupil light-reflex & age diameter model",
    },
  ],
};
