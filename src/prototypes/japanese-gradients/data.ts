import type { JapaneseGradient } from "./types";

export const JAPANESE_GRADIENTS: readonly JapaneseGradient[] = [
  {
    id: "akane",
    name: "Akane",
    kanji: "茜",
    english: "Madder root",
    topInk: "dark",
    bottomInk: "light",
    tickInks: ["dark", "light"],
    stops: [
      { hex: "#DCD7D8", stop: 0 },
      { hex: "#F44F62", stop: 42 },
      { hex: "#382442", stop: 63 },
      { hex: "#111327", stop: 100 },
    ],
  },
  {
    id: "seiji",
    name: "Seiji",
    kanji: "青磁",
    english: "Celadon glaze",
    topInk: "light",
    bottomInk: "dark",
    tickInks: ["dark", "dark"],
    stops: [
      { hex: "#153E3B", stop: 0 },
      { hex: "#4F897A", stop: 37 },
      { hex: "#A4C9B0", stop: 68 },
      { hex: "#E7E9CF", stop: 100 },
    ],
  },
  {
    id: "kohaku",
    name: "Kohaku",
    kanji: "琥珀",
    english: "Amber",
    topInk: "dark",
    bottomInk: "light",
    tickInks: ["dark", "dark"],
    stops: [
      { hex: "#C9A080", stop: 0 },
      { hex: "#F4C779", stop: 25 },
      { hex: "#C47B36", stop: 57 },
      { hex: "#57342C", stop: 100 },
    ],
  },
  {
    id: "fuji",
    name: "Fuji",
    kanji: "藤",
    english: "Wisteria",
    topInk: "light",
    bottomInk: "dark",
    tickInks: ["dark", "dark"],
    stops: [
      { hex: "#463D62", stop: 0 },
      { hex: "#8A7FA9", stop: 33 },
      { hex: "#C5BBD4", stop: 66 },
      { hex: "#EEDCDE", stop: 100 },
    ],
  },
  {
    id: "koke",
    name: "Koke",
    kanji: "苔",
    english: "Moss",
    topInk: "dark",
    bottomInk: "light",
    tickInks: ["dark", "light"],
    stops: [
      { hex: "#DDE2B7", stop: 0 },
      { hex: "#AAB771", stop: 30 },
      { hex: "#637549", stop: 68 },
      { hex: "#283C32", stop: 100 },
    ],
  },
  {
    id: "benibana",
    name: "Benibana",
    kanji: "紅花",
    english: "Safflower",
    topInk: "light",
    bottomInk: "dark",
    tickInks: ["light", "dark"],
    stops: [
      { hex: "#552438", stop: 0 },
      { hex: "#BE4155", stop: 35 },
      { hex: "#EE8577", stop: 59 },
      { hex: "#F3CFAC", stop: 100 },
    ],
  },
  {
    id: "ruri",
    name: "Ruri",
    kanji: "瑠璃",
    english: "Lapis lazuli",
    topInk: "light",
    bottomInk: "dark",
    tickInks: ["light", "dark"],
    stops: [
      { hex: "#19213D", stop: 0 },
      { hex: "#3E60BC", stop: 43 },
      { hex: "#87AEDE", stop: 69 },
      { hex: "#E4E8E4", stop: 100 },
    ],
  },
  {
    id: "hinoki",
    name: "Hinoki",
    kanji: "檜",
    english: "Japanese cypress",
    topInk: "dark",
    bottomInk: "light",
    tickInks: ["dark", "dark"],
    stops: [
      { hex: "#F1E9CE", stop: 0 },
      { hex: "#D7BE94", stop: 32 },
      { hex: "#AB8665", stop: 62 },
      { hex: "#654E40", stop: 100 },
    ],
  },
  {
    id: "shiso",
    name: "Shiso",
    kanji: "紫蘇",
    english: "Shiso leaf",
    topInk: "dark",
    bottomInk: "light",
    tickInks: ["dark", "light"],
    stops: [
      { hex: "#E5DADF", stop: 0 },
      { hex: "#C493AB", stop: 28 },
      { hex: "#8B4F72", stop: 63 },
      { hex: "#3F2847", stop: 100 },
    ],
  },
  {
    id: "sumi",
    name: "Sumi",
    kanji: "墨",
    english: "Soot ink",
    topInk: "light",
    bottomInk: "dark",
    tickInks: ["light", "dark"],
    stops: [
      { hex: "#222525", stop: 0 },
      { hex: "#51595B", stop: 39 },
      { hex: "#A2A8A4", stop: 71 },
      { hex: "#E5E3D9", stop: 100 },
    ],
  },
  {
    id: "yunagi",
    name: "Yūnagi",
    kanji: "夕凪",
    english: "Evening calm",
    topInk: "dark",
    bottomInk: "light",
    tickInks: ["dark", "light"],
    stops: [
      { hex: "#C7BED0", stop: 0 },
      { hex: "#F5AC83", stop: 43 },
      { hex: "#785B7B", stop: 62 },
      { hex: "#212742", stop: 100 },
    ],
  },
  {
    id: "asagi",
    name: "Asagi",
    kanji: "浅葱",
    english: "Pale blue-green",
    topInk: "dark",
    bottomInk: "light",
    tickInks: ["dark", "dark"],
    stops: [
      { hex: "#E3EEE4", stop: 0 },
      { hex: "#97D2CE", stop: 29 },
      { hex: "#4F959E", stop: 60 },
      { hex: "#284A5C", stop: 100 },
    ],
  },
  {
    id: "urushi",
    name: "Urushi",
    kanji: "漆",
    english: "Japanese lacquer",
    topInk: "light",
    bottomInk: "light",
    tickInks: ["light", "dark"],
    stops: [
      { hex: "#2B202A", stop: 0 },
      { hex: "#8E3340", stop: 41 },
      { hex: "#E06450", stop: 60 },
      { hex: "#37252E", stop: 100 },
    ],
  },
  {
    id: "ayame",
    name: "Ayame",
    kanji: "菖蒲",
    english: "Japanese iris",
    topInk: "dark",
    bottomInk: "light",
    tickInks: ["dark", "light"],
    stops: [
      { hex: "#E3DCEC", stop: 0 },
      { hex: "#B3A4D7", stop: 26 },
      { hex: "#8062AA", stop: 60 },
      { hex: "#432E61", stop: 100 },
    ],
  },
  {
    id: "kaki",
    name: "Kaki",
    kanji: "柿",
    english: "Persimmon",
    topInk: "light",
    bottomInk: "dark",
    tickInks: ["light", "dark"],
    stops: [
      { hex: "#632E2B", stop: 0 },
      { hex: "#BC5638", stop: 33 },
      { hex: "#F18F50", stop: 59 },
      { hex: "#F4D8B1", stop: 100 },
    ],
  },
  {
    id: "aotake",
    name: "Aotake",
    kanji: "青竹",
    english: "Green bamboo",
    topInk: "light",
    bottomInk: "dark",
    tickInks: ["dark", "dark"],
    stops: [
      { hex: "#285850", stop: 0 },
      { hex: "#529A76", stop: 34 },
      { hex: "#A6C99A", stop: 65 },
      { hex: "#E4E2B7", stop: 100 },
    ],
  },
  {
    id: "sakura",
    name: "Sakura",
    kanji: "桜",
    english: "Cherry blossom",
    topInk: "dark",
    bottomInk: "dark",
    tickInks: ["dark", "dark"],
    stops: [
      { hex: "#F5EBE2", stop: 0 },
      { hex: "#ECC3C1", stop: 34 },
      { hex: "#D796A5", stop: 63 },
      { hex: "#B6A6BC", stop: 100 },
    ],
  },
  {
    id: "tetsusabi",
    name: "Tetsusabi",
    kanji: "鉄錆",
    english: "Iron oxide",
    topInk: "light",
    bottomInk: "dark",
    tickInks: ["dark", "dark"],
    stops: [
      { hex: "#323B42", stop: 0 },
      { hex: "#6C8285", stop: 30 },
      { hex: "#B37F6A", stop: 61 },
      { hex: "#E4C5AA", stop: 100 },
    ],
  },
  {
    id: "yuzu",
    name: "Yuzu",
    kanji: "柚子",
    english: "Yuzu peel",
    topInk: "light",
    bottomInk: "dark",
    tickInks: ["dark", "dark"],
    stops: [
      { hex: "#505638", stop: 0 },
      { hex: "#B5B953", stop: 27 },
      { hex: "#F0DD70", stop: 54 },
      { hex: "#F3EDC4", stop: 100 },
    ],
  },
  {
    id: "gofun",
    name: "Gofun",
    kanji: "胡粉",
    english: "Oyster shell pigment",
    topInk: "dark",
    bottomInk: "dark",
    tickInks: ["dark", "dark"],
    stops: [
      { hex: "#F4EFE1", stop: 0 },
      { hex: "#D8D6C8", stop: 30 },
      { hex: "#AAB3AF", stop: 66 },
      { hex: "#D8DCD7", stop: 100 },
    ],
  },
  {
    id: "shinonome",
    name: "Shinonome",
    kanji: "東雲",
    english: "Daybreak",
    topInk: "light",
    bottomInk: "dark",
    tickInks: ["dark", "dark"],
    stops: [
      { hex: "#151944", stop: 0 },
      { hex: "#837BC7", stop: 39 },
      { hex: "#FF734C", stop: 57 },
      { hex: "#FFE6AC", stop: 100 },
    ],
  },
  {
    id: "tokiwa",
    name: "Tokiwa",
    kanji: "常磐",
    english: "Evergreen",
    topInk: "dark",
    bottomInk: "light",
    tickInks: ["dark", "light"],
    stops: [
      { hex: "#EDE7C9", stop: 0 },
      { hex: "#99C799", stop: 31 },
      { hex: "#00735C", stop: 69 },
      { hex: "#062E2A", stop: 100 },
    ],
  },
  {
    id: "botan",
    name: "Botan",
    kanji: "牡丹",
    english: "Tree peony",
    topInk: "light",
    bottomInk: "dark",
    tickInks: ["light", "dark"],
    stops: [
      { hex: "#300D26", stop: 0 },
      { hex: "#9D164B", stop: 33 },
      { hex: "#FF3972", stop: 54 },
      { hex: "#FFD7C4", stop: 100 },
    ],
  },
  {
    id: "shirayuki",
    name: "Shirayuki",
    kanji: "白雪",
    english: "Fresh snow",
    topInk: "dark",
    bottomInk: "light",
    tickInks: ["dark", "dark"],
    stops: [
      { hex: "#FFF9ED", stop: 0 },
      { hex: "#DAD9D6", stop: 45 },
      { hex: "#89848B", stop: 76 },
      { hex: "#322E39", stop: 100 },
    ],
  },
  {
    id: "hotaru",
    name: "Hotaru",
    kanji: "蛍",
    english: "Firefly",
    topInk: "light",
    bottomInk: "dark",
    tickInks: ["light", "dark"],
    stops: [
      { hex: "#101D25", stop: 0 },
      { hex: "#285346", stop: 42 },
      { hex: "#D6EF62", stop: 60 },
      { hex: "#FFF1C3", stop: 100 },
    ],
  },
  {
    id: "sumire",
    name: "Sumire",
    kanji: "菫",
    english: "Violet",
    topInk: "dark",
    bottomInk: "light",
    tickInks: ["dark", "light"],
    stops: [
      { hex: "#F8DEDA", stop: 0 },
      { hex: "#CBACED", stop: 28 },
      { hex: "#7848B1", stop: 63 },
      { hex: "#29183F", stop: 100 },
    ],
  },
  {
    id: "momiji",
    name: "Momiji",
    kanji: "紅葉",
    english: "Autumn maple",
    topInk: "light",
    bottomInk: "dark",
    tickInks: ["light", "dark"],
    stops: [
      { hex: "#481429", stop: 0 },
      { hex: "#C32619", stop: 37 },
      { hex: "#FF731F", stop: 66 },
      { hex: "#FFD876", stop: 100 },
    ],
  },
  {
    id: "kuroshio",
    name: "Kuroshio",
    kanji: "黒潮",
    english: "Black current",
    topInk: "dark",
    bottomInk: "light",
    tickInks: ["dark", "light"],
    stops: [
      { hex: "#C5EFE0", stop: 0 },
      { hex: "#34B9C9", stop: 24 },
      { hex: "#104B91", stop: 52 },
      { hex: "#080F2B", stop: 100 },
    ],
  },
  {
    id: "toki",
    name: "Toki",
    kanji: "朱鷺",
    english: "Crested ibis",
    topInk: "dark",
    bottomInk: "light",
    tickInks: ["dark", "dark"],
    stops: [
      { hex: "#F6EDDF", stop: 0 },
      { hex: "#FFA897", stop: 40 },
      { hex: "#C86474", stop: 71 },
      { hex: "#622E46", stop: 100 },
    ],
  },
  {
    id: "kintsugi",
    name: "Kintsugi",
    kanji: "金継ぎ",
    english: "Gold repair",
    topInk: "light",
    bottomInk: "dark",
    tickInks: ["light", "dark"],
    stops: [
      { hex: "#191B1C", stop: 0 },
      { hex: "#524637", stop: 46 },
      { hex: "#D7A046", stop: 64 },
      { hex: "#F5E3BC", stop: 100 },
    ],
  },
] as const;

type RgbTuple = readonly [number, number, number];

function hexToUnitRgb(hex: string): RgbTuple {
  const numeric = Number.parseInt(hex.slice(1), 16);
  return [
    ((numeric >> 16) & 255) / 255,
    ((numeric >> 8) & 255) / 255,
    (numeric & 255) / 255,
  ];
}

function formatRgb(rgb: RgbTuple, useP3: boolean): string {
  if (useP3) {
    return `color(display-p3 ${rgb[0].toFixed(4)} ${rgb[1].toFixed(4)} ${rgb[2].toFixed(4)})`;
  }
  const r = Math.round(rgb[0] * 255);
  const g = Math.round(rgb[1] * 255);
  const b = Math.round(rgb[2] * 255);
  return `rgb(${r} ${g} ${b})`;
}

function easeStop(t: number): number {
  const smooth = t * t * (3 - 2 * t);
  return 0.6 * smooth + 0.4 * t;
}

export function buildSmoothGradientCss(
  gradient: JapaneseGradient,
  useP3: boolean,
): string {
  const samples: string[] = [];
  const subdivisions = 4;

  for (let i = 0; i < gradient.stops.length - 1; i++) {
    const start = gradient.stops[i];
    const end = gradient.stops[i + 1];
    const rgbA = hexToUnitRgb(start.hex);
    const rgbB = hexToUnitRgb(end.hex);
    const steps =
      i === gradient.stops.length - 2 ? subdivisions : subdivisions - 1;

    for (let step = 0; step <= steps; step++) {
      const t = step / subdivisions;
      const e = easeStop(t);
      const pos = start.stop + (end.stop - start.stop) * t;
      const mixed: RgbTuple = [
        rgbA[0] + (rgbB[0] - rgbA[0]) * e,
        rgbA[1] + (rgbB[1] - rgbA[1]) * e,
        rgbA[2] + (rgbB[2] - rgbA[2]) * e,
      ];
      samples.push(`${formatRgb(mixed, useP3)} ${pos.toFixed(1)}%`);
    }
  }

  return `linear-gradient(180deg, ${samples.join(", ")})`;
}

export function buildCopyCss(gradient: JapaneseGradient): string {
  const stops = gradient.stops
    .map((entry) => `${entry.hex} ${entry.stop}%`)
    .join(", ");
  return `background: linear-gradient(180deg, ${stops});`;
}

export function hexToP3Css(hex: string): string {
  return formatRgb(hexToUnitRgb(hex), true);
}

export function buildMiniSwatchCss(gradient: JapaneseGradient): string {
  const stops = gradient.stops
    .map((entry) => {
      const rgb = hexToUnitRgb(entry.hex);
      return `${formatRgb(rgb, true)} ${entry.stop}%`;
    })
    .join(", ");
  return `linear-gradient(180deg, ${stops})`;
}
