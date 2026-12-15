"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Tinos } from "next/font/google";
import { Link } from "@/i18n/navigation";
import css from "./entry-dialog.module.css";

const romanSerif = Tinos({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-entry-serif",
  display: "swap",
});

export type EntryDialogProps = {
  /** Current loading stage: < 0 = error, 0..5 = loading, 6 = ready for entry. */
  step: number;
  /** True while fading out after confirming YES. */
  exiting?: boolean;
  /** Localized strings. */
  labels: {
    loading: string;
    failed: string;
    prompt: string;
    yes: string;
    no: string;
    retry: string;
  };
  leaveHref: string;
  onEnter: () => void;
  onLeave?: () => void;
  onRetry?: () => void;
};

/**
 * Full-width Bloodborne wrought-iron rail (top; vertically mirrored for bottom).
 * Traced 1:1 from 1920x1080 in-game Bloodborne confirm dialog (1093px rail):
 * - Continuous bevelled silver rod with left/right diagonal-strut spiral corner finials
 * - Twin satellite scroll accents flanking the centerpiece across a clean bare-rod gap
 * - Calligraphic heart-lyre centerpiece with upper shoulder thorns, side C-scrolls, and rising wave spurs
 * - Multi-band embossed lower cornice: dark trough + fine hairline + beaded egg-and-dart frieze + linked filigree oval chain
 */
function OrnateRail({
  position,
  idPrefix,
}: {
  position: "top" | "bottom";
  idPrefix: string;
}) {
  const isBottom = position === "bottom";
  const metalGrad = `${idPrefix}-metal`;
  const rodGrad = `${idPrefix}-rod`;
  const beadPat = `${idPrefix}-beads`;
  const chainPat = `${idPrefix}-chain`;
  const corniceFade = `${idPrefix}-cfade`;
  const corniceMask = `${idPrefix}-cmask`;
  const chainFade = `${idPrefix}-chfade`;
  const chainMask = `${idPrefix}-chmask`;
  const mistGrad = `${idPrefix}-mist`;

  return (
    <div
      className={isBottom ? `${css.rail} ${css.railBottom}` : css.rail}
      aria-hidden="true"
      data-agent-native-node-id={
        isBottom ? "dream-entry-rail-bottom" : "dream-entry-rail-top"
      }
      data-agent-native-layer-name={
        isBottom ? "Bottom Ornate Rail" : "Top Ornate Rail"
      }
    >
      <svg
        className={css.railSvg}
        viewBox="0 0 1094 54"
        fill="none"
        preserveAspectRatio="xMidYMin meet"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* Weathered forged pewter vertical metallic gradient */}
          <linearGradient
            id={metalGrad}
            x1="0"
            y1="5"
            x2="0"
            y2="34"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#d2d6dd" />
            <stop offset="38%" stopColor="#9fa5af" />
            <stop offset="76%" stopColor="#666c75" />
            <stop offset="100%" stopColor="#8d939e" />
          </linearGradient>

          {/* Horizontal silver rod sheen */}
          <linearGradient
            id={rodGrad}
            x1="0"
            y1="0"
            x2="1094"
            y2="0"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#868c96" stopOpacity="0.06" />
            <stop offset="1.8%" stopColor="#b0b6c0" stopOpacity="0.88" />
            <stop offset="22%" stopColor="#a7adb8" stopOpacity="0.84" />
            <stop offset="50%" stopColor="#d8dce3" stopOpacity="0.96" />
            <stop offset="78%" stopColor="#a7adb8" stopOpacity="0.84" />
            <stop offset="98.2%" stopColor="#b0b6c0" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#868c96" stopOpacity="0.06" />
          </linearGradient>

          {/* Horizontal fade mask for the beaded cornice frieze (~44% width, fading out cleanly under satellites) */}
          <linearGradient id={corniceFade} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#000" />
            <stop offset="26%" stopColor="#000" />
            <stop offset="35%" stopColor="#9a9a9a" />
            <stop offset="50%" stopColor="#fff" />
            <stop offset="65%" stopColor="#9a9a9a" />
            <stop offset="74%" stopColor="#000" />
            <stop offset="100%" stopColor="#000" />
          </linearGradient>
          <mask id={corniceMask}>
            <rect
              x="0"
              y="33"
              width="1094"
              height="20"
              fill={`url(#${corniceFade})`}
            />
          </mask>

          {/* Tighter horizontal fade mask for the lower linked oval filigree chain (~30% width) */}
          <linearGradient id={chainFade} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#000" />
            <stop offset="33%" stopColor="#000" />
            <stop offset="42%" stopColor="#9c9c9c" />
            <stop offset="50%" stopColor="#fff" />
            <stop offset="58%" stopColor="#9c9c9c" />
            <stop offset="67%" stopColor="#000" />
            <stop offset="100%" stopColor="#000" />
          </linearGradient>
          <mask id={chainMask}>
            <rect
              x="0"
              y="39"
              width="1094"
              height="14"
              fill={`url(#${chainFade})`}
            />
          </mask>

          {/* Embossed vertical egg-and-dart bead pattern (Band 3) */}
          <pattern
            id={beadPat}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="translate(0 37.5)"
          >
            <rect x="0" y="0" width="6" height="6" fill="rgba(16,18,22,0.72)" />
            <ellipse
              cx="3"
              cy="3"
              rx="1.65"
              ry="2.25"
              fill="rgba(162,168,178,0.46)"
              stroke="rgba(218,224,234,0.34)"
              strokeWidth="0.55"
            />
            <line
              x1="0"
              y1="0.4"
              x2="6"
              y2="0.4"
              stroke="rgba(196,202,212,0.38)"
              strokeWidth="0.65"
            />
            <line
              x1="0"
              y1="5.6"
              x2="6"
              y2="5.6"
              stroke="rgba(182,188,198,0.42)"
              strokeWidth="0.7"
            />
          </pattern>

          {/* Delicate repeating linked oval filigree chain (Band 4) */}
          <pattern
            id={chainPat}
            width="14"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="translate(0 44)"
          >
            <ellipse
              cx="7"
              cy="2.8"
              rx="4.8"
              ry="1.85"
              fill="none"
              stroke="rgba(166,172,182,0.52)"
              strokeWidth="0.95"
            />
            <circle cx="0" cy="2.8" r="1.05" fill="rgba(184,190,200,0.48)" />
            <circle cx="14" cy="2.8" r="1.05" fill="rgba(184,190,200,0.48)" />
          </pattern>

          {/* Soft smoky silver-mist light wash directly under the center cornice */}
          <radialGradient id={mistGrad} cx="50%" cy="22%" r="50%">
            <stop offset="0%" stopColor="#c8ced8" stopOpacity="0.22" />
            <stop offset="45%" stopColor="#9aa2b0" stopOpacity="0.09" />
            <stop offset="100%" stopColor="#000" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* === LOWER CORNICE BANDS (masked smoothly across center) === */}
        {/* Soft misty silver aura below the cornice */}
        <ellipse cx="547" cy="44" rx="220" ry="11" fill={`url(#${mistGrad})`} />

        {/* Recessed dark shadow trough + subtle hairline directly below main rod */}
        <g mask={`url(#${corniceMask})`}>
          <rect
            x="0"
            y="33.8"
            width="1094"
            height="3.8"
            fill="rgba(6,8,10,0.9)"
          />
          <line
            x1="0"
            y1="36.2"
            x2="1094"
            y2="36.2"
            stroke="rgba(154,160,170,0.4)"
            strokeWidth="0.85"
          />
          {/* Beaded egg-and-dart embossed pewter band */}
          <rect
            x="0"
            y="37.5"
            width="1094"
            height="6"
            fill={`url(#${beadPat})`}
          />
        </g>

        {/* Lower linked oval filigree chain centered beneath the heart-lyre */}
        <g mask={`url(#${chainMask})`}>
          <rect
            x="0"
            y="44"
            width="1094"
            height="6"
            fill={`url(#${chainPat})`}
          />
          <line
            x1="340"
            y1="49.8"
            x2="754"
            y2="49.8"
            stroke="rgba(148,154,164,0.28)"
            strokeWidth="0.7"
          />
        </g>

        {/* === CONTINUOUS BEVELLED SILVER MAIN ROD === */}
        <line
          x1="4"
          y1="34.2"
          x2="1090"
          y2="34.2"
          stroke="rgba(0,0,0,0.88)"
          strokeWidth="2.2"
        />
        <line
          x1="4"
          y1="32.5"
          x2="1090"
          y2="32.5"
          stroke={`url(#${rodGrad})`}
          strokeWidth="1.9"
        />

        {/* === DARK FORGED BACKING FOR EMBOSS RELIEF === */}
        <g
          transform="translate(0 1.3)"
          stroke="rgba(0,0,0,0.9)"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path
            d="M547 16.5 C541.8 6.5 529.5 6 523.4 13.2 C517.8 19.8 522.4 29 531 28.4 C537.4 27.9 540 22.2 536.6 18.2 C533.8 15 529 16 528.6 19.6"
            strokeWidth="3.8"
          />
          <path
            d="M547 16.5 C552.2 6.5 564.5 6 570.6 13.2 C576.2 19.8 571.6 29 563 28.4 C556.6 27.9 554 22.2 557.4 18.2 C560.2 15 565 16 565.4 19.6"
            strokeWidth="3.8"
          />
          <path
            d="M547 16.5 C545.2 25.5 538.5 31.8 525 32.5 C512 33 502.5 29.2 496 22.4"
            strokeWidth="3.4"
          />
          <path
            d="M547 16.5 C548.8 25.5 555.5 31.8 569 32.5 C582 33 591.5 29.2 598 22.4"
            strokeWidth="3.4"
          />
        </g>

        {/* === CENTERPIECE: Symmetrical Bloodborne Heart-Lyre Crest === */}
        <g
          stroke={`url(#${metalGrad})`}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Left main heart-lyre spiral (meeting center V-cleft at x=547, y=16.5) */}
          <path
            d="M547 16.5 C541.8 6.4 529.4 6 523.4 13.2 C517.8 19.8 522.4 28.8 531 28.2 C537.4 27.7 540 22 536.6 18.2 C533.9 15.1 529.2 16 528.8 19.5 C528.5 21.8 531 23 532.6 21.6"
            strokeWidth="2.35"
          />
          {/* Right main heart-lyre spiral */}
          <path
            d="M547 16.5 C552.2 6.4 564.6 6 570.6 13.2 C576.2 19.8 571.6 28.8 563 28.2 C556.6 27.7 554 22 557.4 18.2 C560.1 15.1 564.8 16 565.2 19.5 C565.5 21.8 563 23 561.4 21.6"
            strokeWidth="2.35"
          />

          {/* Central lower gothic cusp sweeping down into main rod */}
          <path
            d="M547 16.5 C545.4 25.2 539.5 31.6 527.5 32.5"
            strokeWidth="2.45"
          />
          <path
            d="M547 16.5 C548.6 25.2 554.5 31.6 566.5 32.5"
            strokeWidth="2.45"
          />

          {/* Tiny pointed shoulder thorns on outer upper arch of the lyre */}
          <path
            d="M521.5 15.8 C517.4 13.8 514 14.2 512.5 16.4 C515.4 16.6 518.2 17.6 520 19.2"
            fill={`url(#${metalGrad})`}
            strokeWidth="1.2"
          />
          <path
            d="M572.5 15.8 C576.6 13.8 580 14.2 581.5 16.4 C578.6 16.6 575.8 17.6 574 19.2"
            fill={`url(#${metalGrad})`}
            strokeWidth="1.2"
          />

          {/* Sweeping concave flank bridge dipping to rail and curling into side C-scroll */}
          <path
            d="M523.4 13.2 C514 20.5 508.5 30.2 496.8 31.8 C489.2 32.6 485.4 27.6 486.2 22.8 C486.8 18.8 491.6 18 494 20.8 C495.6 22.8 494 25.6 491.4 25"
            strokeWidth="2.2"
          />
          <path
            d="M570.6 13.2 C580 20.5 585.5 30.2 597.2 31.8 C604.8 32.6 608.6 27.6 607.8 22.8 C607.2 18.8 602.4 18 600 20.8 C598.4 22.8 600 25.6 602.6 25"
            strokeWidth="2.2"
          />

          {/* Rising outer acanthus wave-spur beside the side C-scroll */}
          <path
            d="M494 32.5 C481 32.5 473.5 29.4 468.5 23.6 C466.4 21.2 463.4 22.2 464.2 24.8 C464.8 26.8 467.2 27.2 468.2 25.8"
            strokeWidth="2.1"
          />
          <path
            d="M600 32.5 C613 32.5 620.5 29.4 625.5 23.6 C627.6 21.2 630.6 22.2 629.8 24.8 C629.2 26.8 626.8 27.2 625.8 25.8"
            strokeWidth="2.1"
          />

          {/* Outer low chevron flick terminating the centerpiece onto the rail */}
          <path
            d="M466 32.5 C458.5 32.5 453.8 30.2 450.5 27.4 C449 26.2 447.2 27.4 448.2 29"
            strokeWidth="1.75"
          />
          <path
            d="M628 32.5 C635.5 32.5 640.2 30.2 643.5 27.4 C645 26.2 646.8 27.4 645.8 29"
            strokeWidth="1.75"
          />

          {/* Small tucked decorative beads inside the lower lyre hollow */}
          <circle cx="515.5" cy="28.4" r="1.5" fill={`url(#${metalGrad})`} />
          <circle cx="578.5" cy="28.4" r="1.5" fill={`url(#${metalGrad})`} />

          {/* === SATELLITE SCROLL PAIR flanking centerpiece across bare-rod gap === */}
          {/* Left satellite (diagonal-strut outer spiral + inner wave-flick + low bead) */}
          <path
            d="M366 32.5 C359.5 32.5 352.2 25.4 345.4 21.6 C340.6 19 334.6 20.6 334.4 25.4 C334.2 29.2 338.2 31.8 342 30.6 C344.2 29.8 344.4 26.8 342 26 C340.4 25.4 339.4 26.8 340.2 28"
            strokeWidth="2.1"
          />
          <path
            d="M379 32.5 C370.5 32.5 365.4 29.4 361.8 24.4 C360.2 22.2 362.2 20.2 364.6 21.6 C366 22.4 365.8 24.4 364.2 24.8"
            strokeWidth="1.95"
          />
          <circle cx="385.5" cy="31" r="1.45" fill={`url(#${metalGrad})`} />

          {/* Right satellite (mirrored around x=547) */}
          <path
            d="M728 32.5 C734.5 32.5 741.8 25.4 748.6 21.6 C753.4 19 759.4 20.6 759.6 25.4 C759.8 29.2 755.8 31.8 752 30.6 C749.8 29.8 749.6 26.8 752 26 C753.6 25.4 754.6 26.8 753.8 28"
            strokeWidth="2.1"
          />
          <path
            d="M715 32.5 C723.5 32.5 728.6 29.4 732.2 24.4 C733.8 22.2 731.8 20.2 729.4 21.6 C728 22.4 728.2 24.4 729.8 24.8"
            strokeWidth="1.95"
          />
          <circle cx="708.5" cy="31" r="1.45" fill={`url(#${metalGrad})`} />

          {/* === FAR LEFT & RIGHT CORNER FINIALS === */}
          {/* Far left corner (exact diagonal-strut spiral + wave-flick + bead from 03-hd-corner-left) */}
          <path
            d="M36 32.5 C29.5 32.5 22.4 25.4 15.6 21.6 C10.8 19 4.8 20.6 4.6 25.4 C4.4 29.2 8.4 31.8 12.2 30.6 C14.4 29.8 14.6 26.8 12.2 26 C10.6 25.4 9.6 26.8 10.4 28"
            strokeWidth="2.1"
          />
          <path
            d="M49 32.5 C40.5 32.5 35.4 29.4 31.8 24.4 C30.2 22.2 32.2 20.2 34.6 21.6 C36 22.4 35.8 24.4 34.2 24.8"
            strokeWidth="1.95"
          />
          <circle cx="55.5" cy="31" r="1.45" fill={`url(#${metalGrad})`} />

          {/* Far right corner (mirrored around x=547) */}
          <path
            d="M1058 32.5 C1064.5 32.5 1071.6 25.4 1078.4 21.6 C1083.2 19 1089.2 20.6 1089.4 25.4 C1089.6 29.2 1085.6 31.8 1081.8 30.6 C1079.6 29.8 1079.4 26.8 1081.8 26 C1083.4 25.4 1084.4 26.8 1083.6 28"
            strokeWidth="2.1"
          />
          <path
            d="M1045 32.5 C1053.5 32.5 1058.6 29.4 1062.2 24.4 C1063.8 22.2 1061.8 20.2 1059.4 21.6 C1058 22.4 1058.2 24.4 1059.8 24.8"
            strokeWidth="1.95"
          />
          <circle cx="1038.5" cy="31" r="1.45" fill={`url(#${metalGrad})`} />
        </g>
      </svg>
    </div>
  );
}

/**
 * Bloodborne option underline bar traced 1:1 from 1080p crops (04-hd-yes-option & 05-hd-no-option):
 * Razor-clean full-width straight top shelf with sleek pierced-bracket corner scrolls
 * and flowing low concave acanthus inner tails tucked underneath both ends.
 */
function OptionFiligree({ className }: { className?: string }) {
  return (
    <svg
      className={className ? `${css.optionRule} ${className}` : css.optionRule}
      viewBox="0 0 280 14"
      fill="none"
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Straight beveled top shelf extending cleanly corner-to-corner */}
      <line
        x1="1.5"
        y1="2"
        x2="278.5"
        y2="2"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
      <line
        x1="3"
        y1="3.4"
        x2="277"
        y2="3.4"
        stroke="rgba(0,0,0,0.8)"
        strokeWidth="1"
      />

      {/* Left sleek pierced corner bracket + concave acanthus inner tail */}
      <path
        d="M2.5 2.2 C1.4 4.2 1.4 8.4 4.4 10.6 C7.4 12.6 12.6 10.8 17.2 6.8 C20.8 3.6 25.4 2.4 33 2.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M4.6 3.8 C4 6.2 6.2 8.2 8.4 7.2 C9.8 6.5 9.4 4.4 7.6 4.4"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      {/* Sweeping inner acanthus tail curving gently back left */}
      <path
        d="M25 2.6 C20.4 4.2 18.6 7.8 20.8 10.2 C22.4 11.8 25.4 11.4 25.6 9.4 C25.8 8 24 7.4 23 8.4"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      <path
        d="M32 2.4 C37 2.6 40.5 4.2 43 5.4"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
      />

      {/* Right sleek pierced corner bracket + concave acanthus inner tail (mirrored around x=140) */}
      <path
        d="M277.5 2.2 C278.6 4.2 278.6 8.4 275.6 10.6 C272.6 12.6 267.4 10.8 262.8 6.8 C259.2 3.6 254.6 2.4 247 2.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M275.4 3.8 C276 6.2 273.8 8.2 271.6 7.2 C270.2 6.5 270.6 4.4 272.4 4.4"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <path
        d="M255 2.6 C259.6 4.2 261.4 7.8 259.2 10.2 C257.6 11.8 254.6 11.4 254.4 9.4 C254.2 8 256 7.4 257 8.4"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      <path
        d="M248 2.4 C243 2.6 239.5 4.2 237 5.4"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function EntryDialog({
  step,
  exiting = false,
  labels,
  leaveHref,
  onEnter,
  onLeave,
  onRetry,
}: EntryDialogProps) {
  const ready = step === 6;
  const failed = step < 0;
  const [selected, setSelected] = useState<"yes" | "no">("yes");
  const yesRef = useRef<HTMLButtonElement>(null);
  const noRef = useRef<HTMLAnchorElement>(null);
  const rawId = useId().replace(/:/g, "");
  const titleId = `bb-entry-title-${rawId}`;

  useEffect(() => {
    if (ready && !exiting) {
      setSelected("yes");
      yesRef.current?.focus({ preventScroll: true });
    }
  }, [ready, exiting]);

  useEffect(() => {
    if (!ready || exiting) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowLeft" || e.code === "KeyA") {
        e.preventDefault();
        setSelected("yes");
        yesRef.current?.focus({ preventScroll: true });
      } else if (e.key === "ArrowRight" || e.code === "KeyD") {
        e.preventDefault();
        setSelected("no");
        noRef.current?.focus({ preventScroll: true });
      } else if (e.key === "Escape") {
        e.preventDefault();
        setSelected("no");
        noRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ready, exiting]);

  const progressRatio = Math.max(0.08, Math.min(1, (step + 1) / 7));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-ready={ready}
      data-exiting={exiting}
      data-agent-native-node-id="dream-entry-overlay"
      data-agent-native-layer-name="Bloodborne Entry Overlay"
      className={`${css.overlay} ${romanSerif.variable}`}
    >
      <div className={css.frame}>
        <div
          className={css.scrim}
          aria-hidden="true"
          data-agent-native-node-id="dream-entry-scrim"
          data-agent-native-layer-name="Feathered Dark Scrim"
        />

        <OrnateRail position="top" idPrefix={`bb-top-${rawId}`} />

        <div className={css.body}>
          <h2
            id={titleId}
            className={css.prompt}
            data-agent-native-node-id="dream-entry-prompt"
            data-agent-native-layer-name="Prompt Heading"
          >
            {failed ? labels.failed : ready ? labels.prompt : labels.loading}
          </h2>

          {failed ? (
            <div
              className={css.singleAction}
              data-agent-native-node-id="dream-entry-choices"
              data-agent-native-layer-name="Error Action"
            >
              <button
                type="button"
                className={css.choice}
                data-active="true"
                onClick={onRetry ?? onLeave}
              >
                <span className={css.choiceGlow} aria-hidden="true" />
                <span className={css.choiceLabel}>{labels.retry}</span>
                <span className={css.ruleWrap} aria-hidden="true">
                  <OptionFiligree />
                </span>
              </button>
            </div>
          ) : ready ? (
            <div
              className={css.choices}
              data-agent-native-node-id="dream-entry-choices"
              data-agent-native-layer-name="YES / NO Choices"
            >
              <button
                ref={yesRef}
                type="button"
                className={css.choice}
                data-active={selected === "yes"}
                onMouseEnter={() => setSelected("yes")}
                onFocus={() => setSelected("yes")}
                onClick={onEnter}
              >
                <span className={css.choiceGlow} aria-hidden="true" />
                <span className={css.choiceLabel}>{labels.yes}</span>
                <span className={css.ruleWrap} aria-hidden="true">
                  <OptionFiligree />
                </span>
              </button>

              <Link
                ref={noRef}
                href={leaveHref}
                className={css.choice}
                data-active={selected === "no"}
                onMouseEnter={() => setSelected("no")}
                onFocus={() => setSelected("no")}
                onClick={onLeave}
              >
                <span className={css.choiceGlow} aria-hidden="true" />
                <span className={css.choiceLabel}>{labels.no}</span>
                <span className={css.ruleWrap} aria-hidden="true">
                  <OptionFiligree />
                </span>
              </Link>
            </div>
          ) : (
            <div
              className={css.progressSlot}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={7}
              aria-valuenow={Math.max(0, step + 1)}
              aria-label={labels.loading}
              data-agent-native-node-id="dream-entry-progress"
              data-agent-native-layer-name="Loading Filigree Track"
            >
              <div className={css.progressTrack}>
                <div
                  className={css.progressFill}
                  style={{ transform: `scaleX(${progressRatio})` }}
                />
                <div
                  className={css.progressTipGlow}
                  style={{ left: `${2 + progressRatio * 96}%` }}
                  aria-hidden="true"
                />
                <OptionFiligree className={css.progressFiligree} />
              </div>
            </div>
          )}
        </div>

        <OrnateRail position="bottom" idPrefix={`bb-bot-${rawId}`} />
      </div>
    </div>
  );
}
