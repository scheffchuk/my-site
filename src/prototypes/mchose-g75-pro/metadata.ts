import type { PrototypeMetadata } from "@/lib/prototypes";

export const metadata: PrototypeMetadata = {
  title: "MCHOSE G75 Pro",
  description: "3D mechanical keyboard & WebGPU anatomy",
  tags: ["3d", "webgpu", "vgpu"],
  createdAt: "2026-12-28",
  updatedAt: "2026-12-29T00:00:00Z",
  credits: [
    {
      name: "Keytone by 1weiho",
      role: "Interactive 3D keyboard playground & audio architecture inspiration",
      url: "https://github.com/1weiho/keytone",
      note: "Remixed into a single-board MCHOSE G75 Pro study rendered in WebGPU with Keytone-style 16-slot transient playback and an exploded 9-layer hardware anatomy view.",
    },
    {
      name: "MCHOSE",
      role: "G75 Pro 75% leaf-spring gasket hardware reference",
      url: "https://www.mchose.store",
      note: "Dimensions (321.62 × 139.48 × 42.14 mm), 82-key 75% layout, 5-layer acoustic dampening stack, and Huano Matcha Latte V2 / KTT Cabbage Tofu V2 switch specs.",
    },
    {
      name: "button-sounds by Josh Comeau",
      role: "MIT-licensed EPOMAKER × LEOBOG Hi75 studio recordings",
      url: "https://github.com/joshwcomeau/button-sounds",
      note: "Isolated key-down, key-up, heavy modifier, and spacebar transients for the Matcha Latte V2 bank.",
    },
    {
      name: "MechSim (cjlangan / Mechvibes community)",
      role: "MIT-licensed Cherry MX Black (PBT) switch recordings",
      url: "https://github.com/cjlangan/MechSim",
      note: "Isolated key-down, key-up, modifier, and spacebar transients for the Cabbage Tofu V2 bank.",
    },
  ],
};
