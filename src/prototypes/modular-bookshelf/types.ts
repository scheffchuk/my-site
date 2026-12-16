export type ShelfCategory =
  | "Product & strategy"
  | "Design & craft"
  | "History & world"
  | "Markets & economics"
  | "Mind & habits"
  | "Systems & tech";

export type BookFormat = "Print" | "Audio";

export type BindingKind = "paper" | "hard" | "cloth";

export type ReadingView = "shelf" | "list";

export type ShelfSurfaceMode = "adaptive" | "gallery";

export interface SpineBand {
  readonly at: "top" | "bottom";
  readonly size: number;
  readonly color: string;
}

export interface SpineTextSegment {
  readonly text: string;
  readonly color?: string;
}

export interface SpineLine {
  readonly text?: string;
  readonly segments?: readonly SpineTextSegment[];
  readonly fontSize: number;
  readonly weight?: number;
  readonly tracking?: string;
  readonly color?: string;
  readonly fontFamily?: string;
  readonly fontStyle?: "normal" | "italic";
  readonly background?: string;
}

export interface SpineAuthorSpec {
  readonly text: string;
  readonly fontSize: number;
  readonly weight?: number;
  readonly tracking?: string;
  readonly color?: string;
  readonly fontFamily?: string;
  readonly fontStyle?: "normal" | "italic";
  readonly background?: string;
}

export interface SpineDesign {
  readonly height: number;
  readonly width: number;
  readonly binding: BindingKind;
  readonly creased?: boolean;
  readonly flipped?: boolean;
  readonly fontFamily?: string;
  readonly label?: {
    readonly background: string;
    readonly color: string;
  };
  readonly bands?: readonly SpineBand[];
  readonly lines: readonly SpineLine[];
  readonly author?: SpineAuthorSpec;
}

export interface CoverCrop {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly sourceWidth: number;
}

export interface LibraryBook {
  readonly id: string;
  readonly title: string;
  readonly author: string;
  readonly format: BookFormat;
  readonly category: ShelfCategory;
  readonly publisher?: string;
  readonly year?: number;
  readonly description: string;
  readonly url?: string;
  readonly color: string;
  readonly ink: string;
  readonly accent?: string;
  readonly coverSrc?: string;
  readonly coverCrop?: CoverCrop;
  readonly spine?: SpineDesign;
}

export interface ShelfKnobs {
  readonly scale: number;
  readonly leanAngle: number;
  readonly selectLift: number;
  readonly spineGap: number;
  readonly shadowDepth: number;
  readonly surface: ShelfSurfaceMode;
}
