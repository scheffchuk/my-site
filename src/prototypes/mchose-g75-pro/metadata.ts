import type { PrototypeMetadata } from "@/lib/prototypes";

export const metadata: PrototypeMetadata = {
  title: "MCHOSE G75 Pro",
  description: "3D mechanical keyboard & WebGPU anatomy",
  tags: ["3d", "webgpu", "vgpu"],
  createdAt: "2026-12-28",
  updatedAt: "2026-12-28T12:45:00Z",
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
      name: "Josh Comeau (button-sounds)",
      role: "MIT-licensed Leobog Reaper switch studio recordings",
      url: "https://github.com/joshwcomeau/button-sounds",
      note: "48 kHz studio key-down, key-up, modifier, and spacebar samples resampled into 32 kHz mono 16-slot WAV stand-in banks for Cabbage Tofu V2 and Matcha Latte V2 releases.",
    },
    {
      name: "MechSim (cjlangan / Mechvibes community)",
      role: "MIT-licensed creamy linear switch sample pack",
      url: "https://github.com/cjlangan/MechSim",
      note: "creamy-generic switch downstroke and spacebar samples resampled into 32 kHz mono 16-slot WAV stand-in banks for Matcha Latte V2.",
    },
  ],
};
