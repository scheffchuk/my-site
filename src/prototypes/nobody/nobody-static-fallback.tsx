"use client";

export function NobodyStaticFallback({ age }: { age: number }) {
  return (
    <div className="bg-background text-foreground flex h-full w-full flex-col items-center justify-center gap-4 p-6 text-center">
      <svg
        viewBox="0 0 240 280"
        className="h-64 w-56 opacity-80"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="nobody-studio-grad" cx="42%" cy="34%" r="65%">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.06" />
          </radialGradient>
        </defs>
        <ellipse
          cx="120"
          cy="112"
          rx="58"
          ry="74"
          fill="url(#nobody-studio-grad)"
          stroke="currentColor"
          strokeOpacity="0.28"
          strokeWidth="1.5"
        />
        <path
          d="M90 176 L94 214 Q120 226 146 214 L150 176"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.25"
          strokeWidth="1.5"
        />
        <path
          d="M42 268 Q68 214 120 214 Q172 214 198 268"
          fill="url(#nobody-studio-grad)"
          stroke="currentColor"
          strokeOpacity="0.25"
          strokeWidth="1.5"
        />
        <circle cx="98" cy="108" r="4" fill="currentColor" fillOpacity="0.55" />
        <circle
          cx="142"
          cy="108"
          r="4"
          fill="currentColor"
          fillOpacity="0.55"
        />
      </svg>
      <p className="text-muted-foreground max-w-xs text-xs tracking-wide">
        WebGPU and WebGL are unavailable in this browser. Age {Math.round(age)}
      </p>
    </div>
  );
}
