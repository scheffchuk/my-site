import type { PrototypeMetadata } from "@/lib/prototypes";

export const metadata: PrototypeMetadata = {
  title: "Nobody",
  description: "Procedural 3D portrait in WebGPU",
  tags: ["3d", "webgpu", "vgpu"],
  createdAt: "2026-12-30",
  updatedAt: "2026-12-30T12:30:00Z",
  credits: [
    {
      name: "Ediz Ege Mercan — Nobody",
      role: "Original reference & concept",
      url: "https://github.com/EddizEge/nobody",
      note: "Remixed as a clean-room real-time vgpu portrait with Kubelka-Munk spectral skin, age morphing, soft-tissue pull, and interactive tools.",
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
