export function ETrackRail({ id }: { id: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none absolute top-0 left-0 block h-full w-full overflow-visible"
    >
      <defs>
        <linearGradient
          id={`${id}-track-l`}
          gradientUnits="userSpaceOnUse"
          x1="2"
          y1="0"
          x2="5.5"
          y2="0"
        >
          <stop offset="0" stopColor="var(--rail-channel-deep)" />
          <stop offset="0.35" stopColor="var(--rail-channel-mid)" />
          <stop offset="1" stopColor="var(--rail-channel-light)" />
        </linearGradient>
        <linearGradient
          id={`${id}-track-r`}
          gradientUnits="userSpaceOnUse"
          x1="7.5"
          y1="0"
          x2="11"
          y2="0"
        >
          <stop offset="0" stopColor="var(--rail-channel-deep)" />
          <stop offset="0.35" stopColor="var(--rail-channel-mid)" />
          <stop offset="1" stopColor="var(--rail-channel-light)" />
        </linearGradient>
        <linearGradient
          id={`${id}-rib`}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="0"
          x2="2"
          y2="0"
          spreadMethod="repeat"
        >
          <stop offset="0" stopColor="var(--rail-rib-hi)" />
          <stop offset="0.3" stopColor="var(--rail-rib-mid)" />
          <stop offset="1" stopColor="var(--rail-rib-lo)" />
        </linearGradient>
        <pattern
          id={`${id}-screws`}
          patternUnits="userSpaceOnUse"
          x="0"
          y="34"
          width="13"
          height="70"
        >
          <circle cx="6.5" cy="3" r="2.3" fill="var(--rail-screw-well)" />
          <circle
            cx="6.5"
            cy="3"
            r="1.8"
            fill="var(--rail-screw-head)"
            stroke="var(--rail-screw-rim)"
            strokeWidth="0.3"
          />
          <circle
            cx="6.1"
            cy="2.6"
            r="0.8"
            fill="var(--rail-screw-spec)"
            opacity="0.8"
          />
          <path
            d="M6.5 1.7 L6.5 4.3"
            stroke="var(--rail-screw-slot)"
            strokeWidth="0.5"
            strokeLinecap="round"
          />
        </pattern>
      </defs>

      <rect
        x="2"
        y="0"
        width="3.5"
        height="100%"
        fill={`url(#${id}-track-l)`}
      />
      <rect
        x="7.5"
        y="0"
        width="3.5"
        height="100%"
        fill={`url(#${id}-track-r)`}
      />

      <svg x="0" y="0" width="2" height="100%" overflow="visible">
        <rect x="0" y="0" width="2" height="100%" fill={`url(#${id}-rib)`} />
      </svg>
      <svg x="5.5" y="0" width="2" height="100%" overflow="visible">
        <rect x="0" y="0" width="2" height="100%" fill={`url(#${id}-rib)`} />
      </svg>
      <svg x="11" y="0" width="2" height="100%" overflow="visible">
        <rect x="0" y="0" width="2" height="100%" fill={`url(#${id}-rib)`} />
      </svg>

      <rect x="0" y="0" width="13" height="100%" fill={`url(#${id}-screws)`} />

      <g data-rail-cap="">
        <rect x="0" y="0" width="2" height="0.8" fill="var(--rail-cap-hi)" />
        <rect x="5.5" y="0" width="2" height="0.8" fill="var(--rail-cap-hi)" />
        <rect x="11" y="0" width="2" height="0.8" fill="var(--rail-cap-hi)" />
        <rect
          x="2"
          y="0"
          width="3.5"
          height="1.2"
          fill="var(--rail-cap-void)"
        />
        <rect
          x="7.5"
          y="0"
          width="3.5"
          height="1.2"
          fill="var(--rail-cap-void)"
        />
      </g>
    </svg>
  );
}

export function FoldedShelfTray({ id }: { id: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="100%"
      height="10"
      className="block overflow-visible"
    >
      <defs>
        <linearGradient
          id={`${id}-lip`}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="0"
          x2="0"
          y2="8"
        >
          <stop offset="0" stopColor="var(--tray-lip-0)" />
          <stop offset="0.3" stopColor="var(--tray-lip-1)" />
          <stop offset="0.75" stopColor="var(--tray-lip-2)" />
          <stop offset="0.9" stopColor="var(--tray-lip-3)" />
          <stop offset="1" stopColor="var(--tray-lip-4)" />
        </linearGradient>
        <linearGradient
          id={`${id}-deck`}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="-4"
          x2="0"
          y2="0"
        >
          <stop offset="0" stopColor="var(--tray-deck-back)" />
          <stop offset="1" stopColor="var(--tray-deck-front)" />
        </linearGradient>
        <linearGradient
          id={`${id}-cheek`}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="-68"
          x2="0"
          y2="5"
        >
          <stop offset="0" stopColor="var(--tray-cheek-top)" />
          <stop offset="1" stopColor="var(--tray-cheek-bot)" />
        </linearGradient>
        <linearGradient
          id={`${id}-pin`}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="-58.9"
          x2="0"
          y2="-57.1"
        >
          <stop offset="0" stopColor="var(--tray-pin-hi)" />
          <stop offset="0.45" stopColor="var(--tray-pin-mid)" />
          <stop offset="1" stopColor="var(--tray-pin-lo)" />
        </linearGradient>
      </defs>

      <rect x="0" y="-4" width="100%" height="4.5" fill={`url(#${id}-deck)`} />
      <rect
        x="0"
        y="-4.4"
        width="100%"
        height="0.8"
        fill="var(--tray-crease)"
      />

      <rect
        x="-7.5"
        y="-58.9"
        width="3.5"
        height="1.8"
        fill={`url(#${id}-pin)`}
      />
      <rect
        x="-13"
        y="-58.9"
        width="3.5"
        height="1.8"
        fill={`url(#${id}-pin)`}
      />
      <rect
        x="-6.4"
        y="-68"
        width="1.4"
        height="70"
        rx="0.7"
        fill={`url(#${id}-cheek)`}
      />
      <rect
        x="-6.4"
        y="-67"
        width="0.45"
        height="68"
        fill="var(--tray-edge-hi)"
        opacity="0.85"
      />
      <rect
        x="-5.35"
        y="-67"
        width="0.35"
        height="68"
        fill="var(--tray-edge-lo)"
        opacity="0.8"
      />

      <svg x="100%" overflow="visible" className="overflow-visible">
        <rect
          x="4"
          y="-58.9"
          width="3.5"
          height="1.8"
          fill={`url(#${id}-pin)`}
        />
        <rect
          x="9.5"
          y="-58.9"
          width="3.5"
          height="1.8"
          fill={`url(#${id}-pin)`}
        />
        <rect
          x="5"
          y="-68"
          width="1.4"
          height="70"
          rx="0.7"
          fill={`url(#${id}-cheek)`}
        />
        <rect
          x="5"
          y="-67"
          width="0.45"
          height="68"
          fill="var(--tray-edge-hi)"
          opacity="0.85"
        />
        <rect
          x="6.05"
          y="-67"
          width="0.35"
          height="68"
          fill="var(--tray-edge-lo)"
          opacity="0.8"
        />
        <path
          d="M6.4 0 H-0.5 V4.5 Q0 2 2.6 2 H5.6 Q6.4 2 6.4 1.2 Z"
          fill={`url(#${id}-lip)`}
        />
        <path
          d="M5.6 2 H2.6 Q0 2 -0.3 4.2"
          fill="none"
          stroke="var(--tray-fillet-stroke)"
          strokeWidth="0.35"
          opacity="0.55"
        />
      </svg>

      <path
        d="M-6.4 0 H0.5 V4.5 Q0 2 -2.6 2 H-5.6 Q-6.4 2 -6.4 1.2 Z"
        fill={`url(#${id}-lip)`}
      />
      <path
        d="M-5.6 2 H-2.6 Q0 2 0.3 4.2"
        fill="none"
        stroke="var(--tray-fillet-stroke)"
        strokeWidth="0.35"
        opacity="0.55"
      />

      <rect
        x="0"
        y="0"
        width="100%"
        height="8"
        rx="3"
        fill={`url(#${id}-lip)`}
      />
      <rect x="0" y="0" width="100%" height="4" fill={`url(#${id}-lip)`} />
      <rect
        x="-4.7"
        y="0"
        width="100%"
        height="0.6"
        fill="var(--tray-edge-hi)"
        opacity="0.9"
      />
    </svg>
  );
}
