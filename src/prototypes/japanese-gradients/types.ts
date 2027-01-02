type JapaneseGradientId =
  | "akane"
  | "seiji"
  | "kohaku"
  | "fuji"
  | "koke"
  | "benibana"
  | "ruri"
  | "hinoki"
  | "shiso"
  | "sumi"
  | "yunagi"
  | "asagi"
  | "urushi"
  | "ayame"
  | "kaki"
  | "aotake"
  | "sakura"
  | "tetsusabi"
  | "yuzu"
  | "gofun"
  | "shinonome"
  | "tokiwa"
  | "botan"
  | "shirayuki"
  | "hotaru"
  | "sumire"
  | "momiji"
  | "kuroshio"
  | "toki"
  | "kintsugi";

type AdaptiveInk = "dark" | "light";

interface GradientStop {
  readonly hex: string;
  readonly stop: number;
}

export interface JapaneseGradient {
  readonly id: JapaneseGradientId;
  readonly name: string;
  readonly kanji: string;
  readonly english: string;
  readonly topInk: AdaptiveInk;
  readonly bottomInk: AdaptiveInk;
  readonly tickInks: readonly [AdaptiveInk, AdaptiveInk];
  readonly stops: readonly [
    GradientStop,
    GradientStop,
    GradientStop,
    GradientStop,
  ];
}
