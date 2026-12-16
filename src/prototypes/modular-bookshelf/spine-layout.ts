import type { CSSProperties } from "react";
import type {
  BindingKind,
  LibraryBook,
  ShelfCategory,
  ShelfKnobs,
  SpineDesign,
} from "./types";

export const SPINE_SERIF_FONT =
  "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif";
export const SPINE_MONO_FONT = "'SF Mono', Menlo, Consolas, monospace";

export function hashBookId(text: string): number {
  let value = 7;
  for (let i = 0; i < text.length; i += 1) {
    value = (value * 31 + text.charCodeAt(i)) >>> 0;
  }
  return value;
}

function extractPrimarySurname(author: string): string {
  const firstAuthor = author.split(/,| and | & | with /)[0] ?? "";
  const parts = firstAuthor.trim().split(/\s+/);
  return parts[parts.length - 1] ?? "";
}

function synthesizeAudioSpine(book: LibraryBook): SpineDesign {
  const seed = hashBookId(book.id);
  const uppercase = (seed >> 8) % 3 !== 0;
  const height = 150 + (seed % 9) * 5;
  let width = 17 + ((seed >> 4) % 5) * 2;

  const titleText = uppercase ? book.title.toUpperCase() : book.title;
  const surname = extractPrimarySurname(book.author);
  const authorText = uppercase ? surname.toUpperCase() : surname;
  const glyphRatio = uppercase ? 0.72 : 0.58;
  const availableHeight = height - 18 - 12 - authorText.length * 6 * glyphRatio;

  let lines = [titleText];
  let fontSize = availableHeight / Math.max(1, titleText.length * glyphRatio);

  if (fontSize < 5.6 && titleText.includes(" ")) {
    const words = titleText.split(" ");
    let splitIndex = 1;
    let bestDistance = Number.POSITIVE_INFINITY;
    const midpoint = titleText.length / 2;

    for (let i = 1; i < words.length; i += 1) {
      const candidateLength = words.slice(0, i).join(" ").length;
      const distance = Math.abs(candidateLength - midpoint);
      if (distance < bestDistance) {
        bestDistance = distance;
        splitIndex = i;
      }
    }

    lines = [
      words.slice(0, splitIndex).join(" "),
      words.slice(splitIndex).join(" "),
    ];
    width = Math.max(width, 22);
    const longest = Math.max(...lines.map((line) => line.length));
    fontSize = Math.min(
      availableHeight / Math.max(1, longest * glyphRatio),
      (width - 7) / 2.3,
    );
  }

  const clampedFontSize =
    Math.round(Math.max(4.4, Math.min(8.5, width * 0.42, fontSize)) * 10) / 10;
  const binding: BindingKind = (seed >> 12) % 4 === 0 ? "hard" : "paper";

  return {
    height,
    width,
    binding,
    creased: (seed >> 14) % 3 === 0,
    flipped: (seed >> 16) % 5 === 0,
    fontFamily: (seed >> 10) % 4 === 0 ? SPINE_SERIF_FONT : undefined,
    lines: lines.map((line) => ({
      text: line,
      fontSize: clampedFontSize,
      weight: 600,
      tracking: uppercase ? "0.03em" : undefined,
    })),
    author: {
      text: authorText,
      fontSize: 6,
      weight: 500,
      tracking: uppercase ? "0.03em" : undefined,
    },
  };
}

function buildFallbackSpine(book: LibraryBook): SpineDesign {
  return {
    height: 170,
    width: 21,
    binding: "paper",
    lines: [{ text: book.title, fontSize: 9, weight: 600 }],
    author: { text: extractPrimarySurname(book.author), fontSize: 8 },
  };
}

export function resolveSpine(book: LibraryBook): SpineDesign {
  if (book.spine) return book.spine;
  return book.format === "Audio"
    ? synthesizeAudioSpine(book)
    : buildFallbackSpine(book);
}

export function buildShelfBays(
  books: readonly LibraryBook[],
  categories: readonly ShelfCategory[],
): readonly (readonly LibraryBook[])[] {
  const categorySet = new Set(categories);
  return categories.map((category, bayIndex) => {
    const inCategory = books.filter((book) =>
      categorySet.has(book.category)
        ? book.category === category
        : bayIndex === categories.length - 1,
    );
    const printed = inCategory.filter((book) => book.format === "Print");
    const audio = inCategory.filter((book) => book.format === "Audio");
    return bayIndex % 2 === 1 ? [...printed, ...audio] : [...audio, ...printed];
  });
}

export function formatBookMeta(book: LibraryBook): string {
  const parts: string[] = [];
  if (book.publisher) parts.push(book.publisher);
  if (book.year) parts.push(`Published ${book.year}`);
  return parts.join(" · ");
}

export function buildShelfCssVars(knobs: ShelfKnobs): CSSProperties {
  const leanRadians = (knobs.leanAngle * Math.PI) / 180;
  return {
    "--shelf-scale-mult": String(knobs.scale),
    "--book-lean-deg": `${knobs.leanAngle}deg`,
    "--book-lean-sin": Math.sin(leanRadians).toFixed(4),
    "--book-select-lift": `${knobs.selectLift}px`,
    "--book-gap": `${knobs.spineGap}px`,
    "--shelf-shadow-alpha": String(knobs.shadowDepth),
  } as CSSProperties;
}

export function createRandomShelfKnobs(): Partial<ShelfKnobs> {
  const pick = <T>(items: readonly T[]): T =>
    items[Math.floor(Math.random() * items.length)] as T;
  const round = (value: number, step: number) =>
    Math.round(value / step) * step;

  return {
    scale: round(0.88 + Math.random() * 0.24, 0.01),
    leanAngle: round(2 + Math.random() * 8, 0.5),
    selectLift: round(4 + Math.random() * 8, 1),
    spineGap: round(0.5 + Math.random() * 2, 0.5),
    shadowDepth: round(0.65 + Math.random() * 0.65, 0.05),
    surface: pick(["adaptive", "gallery"] as const),
  };
}
