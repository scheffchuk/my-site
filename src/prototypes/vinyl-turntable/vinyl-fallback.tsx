"use client";

interface VinylFallbackProps {
  colorVinyl: boolean;
  vinylColor: string;
  reason?: string;
}

export function VinylFallback({
  colorVinyl,
  vinylColor,
  reason,
}: VinylFallbackProps) {
  return (
    <div className="bg-background text-foreground flex min-h-[calc(100dvh-3.25rem)] flex-col items-center justify-center gap-5 px-6 py-12 text-center">
      <svg
        viewBox="0 0 320 240"
        className="w-full max-w-sm"
        role="img"
        aria-label="Vinyl turntable architectural fallback illustration"
      >
        <rect
          x="24"
          y="20"
          width="272"
          height="200"
          rx="14"
          className="fill-card stroke-border"
          strokeWidth="2"
        />
        <circle
          cx="132"
          cy="120"
          r="78"
          fill={colorVinyl ? vinylColor : "#151518"}
          className="stroke-border"
          strokeWidth="2"
        />
        <circle
          cx="132"
          cy="120"
          r="56"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.16"
          strokeWidth="1"
        />
        <circle
          cx="132"
          cy="120"
          r="40"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.16"
          strokeWidth="1"
        />
        <circle cx="132" cy="120" r="24" fill="#3a3936" />
        <circle cx="132" cy="120" r="3.5" fill="#d4d4d8" />
        <circle
          cx="244"
          cy="64"
          r="16"
          className="fill-muted stroke-border"
          strokeWidth="1.5"
        />
        <path
          d="M 244 64 L 244 134 Q 244 156 226 170 L 210 182"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.65"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <rect
          x="198"
          y="175"
          width="18"
          height="10"
          rx="2"
          transform="rotate(-35 207 180)"
          fill="#d97706"
        />
      </svg>

      <div className="max-w-sm space-y-1.5">
        <p className="text-sm font-medium">WebGL2 context unavailable</p>
        <p className="text-muted-foreground text-xs leading-relaxed">
          {reason ||
            "Enable hardware-accelerated WebGL2 in your browser to inspect the 3D turntable and groove simulation."}
        </p>
      </div>
    </div>
  );
}
