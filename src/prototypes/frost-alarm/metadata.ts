import type { PrototypeMetadata } from "@/lib/prototypes";

export const metadata: PrototypeMetadata = {
  title: "Frost Alarm",
  description: "3D outdoor frost monitor in WebGPU",
  tags: ["3d", "webgpu", "vgpu"],
  createdAt: "2026-12-26",
  updatedAt: "2026-12-26T03:03:00Z",
  credits: [
    {
      name: "UI SDK — Frost Alarm",
      role: "Original 2D interface & motion spec",
      url: "https://ui-sdk.dev",
      note: "Translated from the 2D Braun-inspired LCD & tactile slider design into a real-time 3D WebGPU instrument.",
    },
  ],
};
