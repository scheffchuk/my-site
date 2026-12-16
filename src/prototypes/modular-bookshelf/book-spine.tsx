import type { CSSProperties, KeyboardEvent } from "react";
import { Toggle } from "@ui-sdk/react/toggle";
import styles from "./modular-bookshelf.module.css";
import { resolveSpine } from "./spine-layout";
import type { LibraryBook, SpineAuthorSpec, SpineLine } from "./types";

interface BookSpineProps {
  book: LibraryBook;
  isSelected: boolean;
  isLeaning: boolean;
  buttonRef: (node: HTMLButtonElement | null) => void;
  onSelect: (id: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, id: string) => void;
}

function px(value: number): string {
  return `${value}px`;
}

function buildTextStyle(spec: SpineLine | SpineAuthorSpec): CSSProperties {
  return {
    "--fs": px(spec.fontSize || 9),
    color: spec.color,
    fontWeight: spec.weight,
    letterSpacing: spec.tracking,
    fontFamily: spec.fontFamily,
    fontStyle: "fontStyle" in spec ? spec.fontStyle : undefined,
    background: spec.background,
    padding: spec.background ? "3px 1.5px" : undefined,
  } as CSSProperties;
}

export function BookSpine({
  book,
  isSelected,
  isLeaning,
  buttonRef,
  onSelect,
  onKeyDown,
}: BookSpineProps) {
  const spine = resolveSpine(book);
  const bands = spine.bands ?? [];
  const topBand = bands.find((band) => band.at === "top");
  const bottomBand = bands.find((band) => band.at === "bottom");

  const bindingClass =
    spine.binding === "hard"
      ? styles.bookHard
      : spine.binding === "cloth"
        ? styles.bookCloth
        : styles.bookPaper;

  const titleNode = (
    <span
      className={`${styles.spineTitle} ${spine.label ? styles.spineTitleLabeled : ""}`}
      style={
        spine.label
          ? { background: spine.label.background, color: spine.label.color }
          : undefined
      }
    >
      {spine.lines.map((line, index) => (
        <span
          key={index}
          className={styles.spineLine}
          style={buildTextStyle(line)}
        >
          {line.segments
            ? line.segments.map((segment, segIndex) => (
                <span key={segIndex} style={{ color: segment.color }}>
                  {segment.text}
                </span>
              ))
            : line.text}
        </span>
      ))}
    </span>
  );

  const authorNode =
    spine.author && spine.author.text ? (
      <span
        className={`${styles.spineAuthor} ${styles.spineLine}`}
        style={buildTextStyle(spine.author)}
      >
        {spine.author.text}
      </span>
    ) : null;

  const bookStyle = {
    "--book-bg": book.color,
    "--book-ink": book.ink,
    "--book-h": px(spine.height),
    "--book-w": px(spine.width),
    "--pt": px(9 + (topBand ? topBand.size : 0)),
    "--pb": px(9 + (bottomBand ? bottomBand.size : 0)),
    fontFamily: spine.fontFamily,
  } as CSSProperties;

  return (
    <Toggle
      ref={buttonRef}
      pressed={isSelected}
      onPressedChange={() => onSelect(book.id)}
      onKeyDown={(event) => onKeyDown(event, book.id)}
      aria-label={`${book.title} by ${book.author}`}
      className={`${styles.book} ${bindingClass} ${isLeaning ? styles.bookLean : ""}`}
      style={bookStyle}
    >
      <span
        className={`${styles.spine} ${spine.creased ? styles.spineCreased : ""}`}
        aria-hidden="true"
      >
        {bands.map((band) => (
          <span
            key={band.at}
            className={`${styles.band} ${band.at === "top" ? styles.bandTop : styles.bandBottom}`}
            style={
              {
                "--band-size": px(band.size),
                background: band.color,
              } as CSSProperties
            }
          />
        ))}
        <span className={styles.spineText}>
          {spine.flipped ? authorNode : titleNode}
          {spine.flipped ? titleNode : authorNode}
        </span>
        <span className={styles.spineLight} />
      </span>
    </Toggle>
  );
}
