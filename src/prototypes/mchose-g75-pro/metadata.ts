import type { PrototypeMetadata } from "@/lib/prototypes";

export const metadata: PrototypeMetadata = {
  title: "MCHOSE G75 Pro",
  description: "3D mechanical keyboard & WebGPU anatomy",
  tags: ["3d", "webgpu", "vgpu"],
  createdAt: "2026-12-28",
  updatedAt: "2026-12-28T13:30:00Z",
  credits: [
    {
      name: "Keytone by 1weiho",
      role: "Interactive 3D keyboard playground inspiration",
      url: "https://github.com/1weiho/keytone",
      note: "Remixed into a single-board MCHOSE G75 Pro study rendered in WebGPU with an exploded 9-layer hardware anatomy view.",
    },
    {
      name: "MCHOSE",
      role: "G75 Pro 75% leaf-spring gasket hardware reference",
      url: "https://www.mchose.store",
      note: "Dimensions (321.62 × 139.48 × 42.14 mm), 82-key 75% layout, 5-layer acoustic dampening stack, and Huano Matcha Latte V2 / KTT Cabbage Tofu V2 switch specs.",
    },
    {
      name: "MechSim (cjlangan / Mechvibes community)",
      role: "MIT-licensed POM linear switch sample recordings (nk-cream)",
      url: "https://github.com/cjlangan/MechSim",
      note: "Individual key-down, modifier, and spacebar POM linear switch samples resampled into 32 kHz mono 16-slot (180 ms/slot) WAV stand-in banks voiced for KTT Cabbage Tofu V2 (crisp marbly mahjong clack) and Huano Matcha Latte V2 (creamy muted thock).",
    },
  ],
};
