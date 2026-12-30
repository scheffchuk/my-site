import type { PrototypeMetadata } from "@/lib/prototypes";

export const metadata: PrototypeMetadata = {
  title: "Nobody",
  description: "Photorealistic 3D portrait in WebGPU",
  tags: ["3d", "webgpu", "vgpu"],
  createdAt: "2026-12-30",
  updatedAt: "2026-12-30T16:15:00Z",
  credits: [
    {
      name: "Ediz Ege Mercan — Nobody (MIT)",
      role: "Anatomical portrait assets, lighting calibration & concept",
      url: "https://github.com/EddizEge/nobody",
      note: "Copyright (c) 2026 Ediz Ege Mercan (MIT). 4-age anatomical geometry and Kubelka-Munk skin/eye maps adapted for real-time vgpu rendering; full notice in How it works.",
    },
    {
      name: "Eric Heitz, Jonathan Dupuy, Stephen Hill & David Neubelt (BSD-3)",
      role: "Linearly Transformed Cosines (SIGGRAPH 2016)",
      url: "https://eheitzresearch.wordpress.com/415-2/",
      note: "Copyright (c) 2017 Eric Heitz et al. Real-Time Polygonal-Light Shading with Linearly Transformed Cosines (ACM TOG 35(4), 2016); full notice in How it works.",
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
