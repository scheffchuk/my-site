import Image from "next/image";
import type { CSSProperties } from "react";
import styles from "./modular-bookshelf.module.css";
import { hashBookId, SPINE_SERIF_FONT } from "./spine-layout";
import type { LibraryBook } from "./types";

function wrapCoverTitle(title: string, maxChars: number): readonly string[] {
  const shortTitle = title.split(":")[0] ?? title;
  const words = shortTitle.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === 3) break;
    }
  }

  if (current && lines.length < 4) {
    lines.push(current);
  }
  return lines;
}

function getCoverCropStyle(book: LibraryBook): CSSProperties | undefined {
  if (!book.coverCrop) return undefined;
  const { x, y, width, height, sourceWidth } = book.coverCrop;
  return {
    aspectRatio: `${width} / ${height}`,
    "--cover-width": `${(sourceWidth / width) * 100}%`,
    "--cover-left": `${(-x / width) * 100}%`,
    "--cover-top": `${(-y / height) * 100}%`,
  } as CSSProperties;
}

interface CoverPatternProps {
  variant: number;
  bandColor: string;
  ink: string;
}

function CoverPattern({ variant, bandColor, ink }: CoverPatternProps) {
  const isMono = bandColor === ink;

  if (variant === 0) {
    return (
      <>
        <rect
          x="0"
          y="124"
          width="120"
          height="52"
          fill={bandColor}
          opacity={isMono ? 0.14 : 0.92}
        />
        <line
          x1="14"
          y1="26"
          x2="106"
          y2="26"
          stroke={ink}
          strokeOpacity="0.25"
          strokeWidth="0.8"
        />
      </>
    );
  }

  if (variant === 1) {
    return (
      <>
        <rect
          x="0"
          y="0"
          width="120"
          height="20"
          fill={bandColor}
          opacity={isMono ? 0.16 : 0.95}
        />
        <circle
          cx="84"
          cy="128"
          r="24"
          fill="none"
          stroke={ink}
          strokeOpacity="0.22"
          strokeWidth="1.2"
        />
        <circle
          cx="94"
          cy="136"
          r="14"
          fill={bandColor}
          fillOpacity={isMono ? 0.18 : 0.72}
        />
      </>
    );
  }

  if (variant === 2) {
    return (
      <>
        <rect
          x="12"
          y="12"
          width="96"
          height="152"
          fill="none"
          stroke={ink}
          strokeOpacity="0.28"
          strokeWidth="0.9"
        />
        <rect
          x="16"
          y="108"
          width="88"
          height="36"
          fill={bandColor}
          fillOpacity={isMono ? 0.12 : 0.85}
        />
      </>
    );
  }

  return (
    <>
      <rect
        x="14"
        y="106"
        width="42"
        height="42"
        fill={bandColor}
        fillOpacity={isMono ? 0.16 : 0.88}
      />
      <rect
        x="60"
        y="106"
        width="46"
        height="19"
        fill={ink}
        fillOpacity="0.12"
      />
      <rect
        x="60"
        y="129"
        width="46"
        height="19"
        fill={ink}
        fillOpacity="0.08"
      />
    </>
  );
}

export function BookCover({ book }: { book: LibraryBook }) {
  if (book.coverSrc) {
    const coverWidth = book.coverCrop?.sourceWidth ?? 120;
    const coverHeight = book.coverCrop
      ? Math.round(
          (book.coverCrop.sourceWidth * book.coverCrop.height) /
            book.coverCrop.width,
        )
      : 176;
    const coverSizes = book.coverCrop
      ? `${Math.ceil((book.coverCrop.sourceWidth / book.coverCrop.width) * 76)}px`
      : "(max-width: 450px) 60px, 76px";

    return (
      <span
        className={`${styles.cover} ${book.coverCrop ? styles.coverCropped : ""}`}
        style={getCoverCropStyle(book)}
      >
        <Image
          src={book.coverSrc}
          alt={`${book.title} cover`}
          width={coverWidth}
          height={coverHeight}
          sizes={coverSizes}
        />
      </span>
    );
  }

  const seed = hashBookId(book.id);
  const layoutVariant = seed % 4;
  const bandColor =
    book.spine?.bands?.[0]?.color ??
    book.spine?.label?.background ??
    book.accent ??
    book.ink;
  const useSerif =
    Boolean(book.spine?.fontFamily === SPINE_SERIF_FONT) || seed % 3 === 0;
  const titleLines = wrapCoverTitle(book.title, 14);
  const shortAuthor = book.author.split(/,| with /)[0] ?? book.author;
  const authorY = layoutVariant === 1 ? 35 : 22;
  const titleStartY = layoutVariant === 1 ? 54 : 44;

  return (
    <span className={styles.cover}>
      <svg
        viewBox="0 0 120 176"
        role="img"
        aria-label={`${book.title} cover`}
        className="block h-auto w-full"
      >
        <defs>
          <linearGradient
            id={`cover-sheen-${book.id}`}
            x1="0"
            y1="0"
            x2="1"
            y2="0"
          >
            <stop offset="0" stopColor="#000000" stopOpacity="0.22" />
            <stop offset="0.06" stopColor="#ffffff" stopOpacity="0.16" />
            <stop offset="0.11" stopColor="#000000" stopOpacity="0.06" />
            <stop offset="0.16" stopColor="#ffffff" stopOpacity="0.03" />
            <stop offset="0.92" stopColor="#000000" stopOpacity="0" />
            <stop offset="1" stopColor="#000000" stopOpacity="0.12" />
          </linearGradient>
        </defs>

        <rect width="120" height="176" fill={book.color} />

        <CoverPattern
          variant={layoutVariant}
          bandColor={bandColor}
          ink={book.ink}
        />

        <text
          x="16"
          y={authorY}
          fill={book.ink}
          fillOpacity="0.72"
          fontSize="6.5"
          fontWeight="600"
          letterSpacing="0.06em"
        >
          {shortAuthor.toUpperCase().slice(0, 22)}
        </text>

        {titleLines.map((line, lineIndex) => (
          <text
            key={lineIndex}
            x="16"
            y={titleStartY + lineIndex * 15}
            fill={book.ink}
            fontSize="12.5"
            fontWeight="700"
            fontFamily={useSerif ? SPINE_SERIF_FONT : "inherit"}
            letterSpacing="-0.015em"
          >
            {line}
          </text>
        ))}

        <text
          x="16"
          y="162"
          fill={book.ink}
          fillOpacity="0.6"
          fontSize="5.8"
          letterSpacing="0.08em"
        >
          {(book.publisher ?? book.format).toUpperCase().slice(0, 22)}
        </text>

        <rect width="120" height="176" fill={`url(#cover-sheen-${book.id})`} />
      </svg>
    </span>
  );
}
