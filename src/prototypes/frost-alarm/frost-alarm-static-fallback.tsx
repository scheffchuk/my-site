"use client";

import { useId } from "react";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import {
  BIG,
  BIG_BARS,
  CELL,
  COLS,
  FINISH_PALETTES,
  GX,
  GY,
  HOURS,
  MINUS_POINTS,
  PITCH,
  ROWS,
  SEGMENT_SETS,
  SLANT_DEG,
  SMALL,
  SMALL_BARS,
  buildDotTextSvgPath,
  buildGraphSvgPath,
  deriveLcdMetrics,
  formatFrostAlarmAriaLabel,
  pointsToSvgString,
  type DigitSize,
} from "./data";
import type { FrostAlarmFinishId, LcdDisplayState } from "./types";

function SvgDigit({
  ch,
  x,
  y,
  size,
}: {
  ch: string;
  x: number;
  y: number;
  size: DigitSize;
}) {
  const lit = SEGMENT_SETS[ch];
  const shapes = size === BIG ? BIG_BARS : SMALL_BARS;
  return (
    <g
      transform={`translate(${x} ${y}) skewX(${SLANT_DEG})`}
      style={{ transformOrigin: `0 ${size.H}px` }}
    >
      {Object.entries(shapes).map(([k, points]) => (
        <polygon
          key={k}
          points={pointsToSvgString(points)}
          fill="#1b2016"
          fillOpacity={lit?.has(k) ? 1 : 0.065}
        />
      ))}
    </g>
  );
}

interface FrostAlarmStaticFallbackProps {
  displayState: LcdDisplayState;
  finish: FrostAlarmFinishId;
  fontClassName?: string;
  onCheckedChange: (checked: boolean) => void;
}

export function FrostAlarmStaticFallback({
  displayState,
  finish,
  fontClassName,
  onCheckedChange,
}: FrostAlarmStaticFallbackProps) {
  const switchId = useId();
  const palette = FINISH_PALETTES[finish];
  const { readout, bell, pointOn, big, outdoorNegative, lowChars, unit } =
    deriveLcdMetrics(displayState);

  return (
    <div className="flex h-full w-full items-center justify-center p-4">
      <div
        style={{
          background: `linear-gradient(178deg, ${palette.faceStops[0]} 0%, ${palette.faceStops[1]} 46%, ${palette.faceStops[2]} 100%)`,
          color: palette.inkHex,
        }}
        className={`relative aspect-square w-full max-w-[440px] overflow-hidden rounded-[22px] shadow-2xl select-none ${fontClassName ?? ""}`}
      >
        <div className="absolute inset-x-[3.33%] top-[3.33%] h-[60.74%] rounded-[13px] bg-[linear-gradient(180deg,#1d1d1f_0%,#111112_30%,#0b0b0c_100%)] shadow-[0_-1.5px_0_#9c6f00,0_1.5px_0_#ffe07a,inset_0_0_0_1px_#000,inset_0_2px_1px_#ffffff14]">
          <span className="absolute top-[2.7%] left-[4.5%] text-[10px] tracking-[0.2em] text-[#e9e6da] uppercase">
            Outdoor
          </span>

          <div
            className="absolute inset-x-[4.36%] top-[8.5%] bottom-[9.1%] overflow-hidden rounded-[3px] bg-[radial-gradient(120%_130%_at_18%_0%,#bcc4ad_0%,#aab39b_48%,#9aa48b_100%)] shadow-[inset_0_5px_7px_-2px_#2b33205c,inset_3px_0_5px_-3px_#2b332040,inset_0_0_0_1px_#20261a66]"
            role="img"
            aria-label={formatFrostAlarmAriaLabel(displayState)}
          >
            <svg
              viewBox="0 0 460 270"
              aria-hidden="true"
              className="block h-full w-full drop-shadow-[1.4px_2px_0.5px_#1b201638]"
            >
              <g
                transform={`skewX(${SLANT_DEG})`}
                style={{ transformOrigin: "0 154px" }}
              >
                <polygon
                  points={pointsToSvgString(MINUS_POINTS)}
                  fill="#1b2016"
                  fillOpacity={outdoorNegative ? 1 : 0.065}
                />
              </g>
              <SvgDigit ch={big[0]!} x={64} y={14} size={BIG} />
              <SvgDigit ch={big[1]!} x={166} y={14} size={BIG} />
              <rect x={257.5} y={137} width={17} height={17} fill="#1b2016" />
              <SvgDigit ch={big[3]!} x={286} y={14} size={BIG} />

              <g fill="none" stroke="#1b2016">
                <circle cx="403" cy="23.5" r="7" strokeWidth="5" />
                <path
                  d={
                    unit === "C"
                      ? "M444.5 21.5H422V54H444.5"
                      : "M422 54V21.5H444.5M422 36H440"
                  }
                  strokeWidth="7"
                />
              </g>
              <path
                d="M420 94 444 120H396Z"
                fill="#1b2016"
                fillOpacity={0.065}
              />
              <path d="M396 128H444L420 154Z" fill="#1b2016" />

              <path
                d={buildDotTextSvgPath("LOW", 16, 187, 2.3)}
                fill="#1b2016"
              />
              <SvgDigit ch={lowChars[0]} x={64} y={176} size={SMALL} />
              <SvgDigit ch={lowChars[1]} x={98} y={176} size={SMALL} />
              <rect x={124} y={207} width={5} height={5} fill="#1b2016" />
              <SvgDigit ch={lowChars[2]} x={132} y={176} size={SMALL} />

              <g fill="#1b2016" fillOpacity={bell ? 1 : 0.065}>
                <path d="M30 220.5a2.6 2.6 0 0 1 2.6 2.6v.9a9 9 0 0 1 6.4 8.6v7.9l3.5 4.6v2.4h-25v-2.4l3.5-4.6v-7.9a9 9 0 0 1 6.4-8.6v-.9a2.6 2.6 0 0 1 2.6-2.6Z" />
                <path d="M25.8 250h8.4a4.2 4.2 0 0 1-8.4 0Z" />
              </g>
              <SvgDigit ch={readout[0]} x={64} y={220} size={SMALL} />
              <SvgDigit ch={readout[1]} x={98} y={220} size={SMALL} />
              <rect
                x={124}
                y={251}
                width={5}
                height={5}
                fill="#1b2016"
                fillOpacity={pointOn ? 1 : 0.065}
              />
              <SvgDigit ch={readout[2]} x={132} y={220} size={SMALL} />

              <defs>
                <pattern
                  id="fa-static-grid"
                  x={GX}
                  y={GY}
                  width={PITCH}
                  height={PITCH}
                  patternUnits="userSpaceOnUse"
                >
                  <rect width={CELL} height={CELL} />
                </pattern>
              </defs>
              <rect
                x={GX}
                y={GY}
                width={COLS * PITCH}
                height={ROWS * PITCH}
                fill="url(#fa-static-grid)"
                fillOpacity={0.075}
              />
              <path d={buildGraphSvgPath(displayState)} fill="#1b2016" />
            </svg>
          </div>

          <div
            aria-hidden="true"
            className="absolute right-[7.5%] bottom-[1.2%] left-[44.8%] flex justify-between text-[9px] tracking-[0.06em] text-[#e9e6da]"
          >
            {HOURS.map((h) => (
              <span key={h}>{h}</span>
            ))}
          </div>
        </div>

        <div className="absolute inset-x-0 top-[64.1%] bottom-0 flex items-center justify-between px-[7.2%]">
          <label
            htmlFor={switchId}
            className="cursor-pointer text-[20px] leading-[1.3] tracking-[0.04em] uppercase sm:text-[24px]"
          >
            Frost
            <br />
            alarm
          </label>
          <div className="flex flex-col items-center gap-2">
            <Switch
              id={switchId}
              checked={displayState.armed}
              onCheckedChange={onCheckedChange}
              className="relative h-[86px] w-[204px] cursor-pointer rounded-[12px] bg-[#0a0a0a] p-[7px] shadow-[0_-1.5px_0_#9c6f00,0_1.5px_0_#ffe07a,inset_0_5px_8px_#000] focus-visible:outline-[3px] focus-visible:outline-offset-4 focus-visible:outline-[#17150f]"
            >
              <span
                aria-hidden="true"
                style={{
                  background: `linear-gradient(90deg, ${palette.signalHex} 0 50%, #1a1a1b 50%)`,
                }}
                className="pointer-events-none absolute inset-[9px] rounded-[5px]"
              />
              <SwitchThumb className="relative z-10 block h-full w-1/2 rounded-[5px] bg-[linear-gradient(180deg,#424346_0%,#2e2f31_55%,#222325_100%)] shadow-[inset_0_1.5px_0_#6a6b6f,inset_0_-2px_0_#131314,0_6px_8px_-2px_#000000cc] transition-transform duration-150 ease-[cubic-bezier(0.25,0.8,0.3,1)] data-[checked]:translate-x-full motion-reduce:transition-none" />
            </Switch>
            <span
              aria-hidden="true"
              className="grid w-full grid-cols-2 text-center text-[11px] tracking-[0.2em] uppercase"
            >
              <span>Off</span>
              <span>On</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
