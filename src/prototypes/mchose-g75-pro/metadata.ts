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
      name: "PERFECT_PC — MCHOSE G75 Pro Matcha Latte Sound Test",
      role: "Huano Matcha Latte V2 typing recording source",
      url: "https://www.youtube.com/watch?v=91iFzZBWPDo",
      note: "Real MCHOSE G75 Pro Matcha Latte typing test sliced into isolated downstroke, release, modifier, and spacebar transients.",
    },
    {
      name: "PERFECT_PC — MCHOSE G75 Pro Tofu Axis V2 Sound Test",
      role: "KTT Cabbage Tofu V2 typing recording source",
      url: "https://www.youtube.com/watch?v=TXaz2xazMOQ",
      note: "Real MCHOSE G75 Pro Cabbage Tofu V2 typing test sliced into isolated downstroke, release, modifier, and spacebar transients.",
    },
  ],
};
