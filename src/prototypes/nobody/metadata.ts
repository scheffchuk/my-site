import type { PrototypeMetadata } from "@/lib/prototypes";

export const metadata: PrototypeMetadata = {
  title: "Nobody",
  description: "Procedural 3D digital human in WebGPU",
  tags: ["3d", "webgpu", "physics", "audio"],
  createdAt: "2026-12-30",
  updatedAt: "2026-12-30T18:55:00Z",
  credits: [
    {
      name: "Ediz Ege Mercan — Nobody (MIT)",
      role: "Procedural WebGPU digital human engine, physics, shaders & Web Audio",
      url: "https://github.com/EddizEge/nobody",
      note: "Copyright (c) 2026 Ediz Ege Mercan (MIT). Full off-main-thread WebGPU worker engine and procedural audio synthesizer adapted into Skill Hunter with progressive WebGL2/SVG fallbacks.",
    },
    {
      name: "Eric Heitz, Jonathan Dupuy, Stephen Hill & David Neubelt (BSD-3)",
      role: "Linearly Transformed Cosines (SIGGRAPH 2016)",
      url: "https://eheitzresearch.wordpress.com/415-2/",
      note: "Copyright (c) 2017 Eric Heitz et al. Real-Time Polygonal-Light Shading with Linearly Transformed Cosines (ACM TOG 35(4), 2016).",
    },
    {
      name: "Mark Jarzynski & Marc Olano (MIT)",
      role: "pcg3d GPU hash functions (JCGT 2020)",
      url: "https://github.com/markjarzynski/PCG3D",
    },
    {
      name: "Inigo Quilez (MIT)",
      role: "Analytic derivative noise & polynomial smooth minimum",
      url: "https://iquilezles.org/articles/morenoise/",
    },
  ],
};
