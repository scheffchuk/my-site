export function OceanStaticFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-background text-foreground relative flex h-full w-full items-center justify-center overflow-hidden p-6"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 750"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
      >
        <defs>
          <linearGradient id="ocean-sky-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3c679c" />
            <stop offset="52%" stopColor="#9ec0d8" />
            <stop offset="54%" stopColor="#c5d7e5" />
            <stop offset="55%" stopColor="#1f4968" />
            <stop offset="100%" stopColor="#071929" />
          </linearGradient>
          <radialGradient id="ocean-sun-grad" cx="62%" cy="22%" r="28%">
            <stop offset="0%" stopColor="#fff9ee" stopOpacity="0.95" />
            <stop offset="30%" stopColor="#f5e1c2" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#9ec0d8" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="1200" height="750" fill="url(#ocean-sky-grad)" />
        <rect width="1200" height="750" fill="url(#ocean-sun-grad)" />
        <path
          d="M0 440 Q180 415 360 442 T720 432 T1080 448 L1200 440 L1200 750 L0 750 Z"
          fill="#0f3a54"
          opacity="0.72"
        />
        <path
          d="M0 530 Q220 480 480 535 T960 515 L1200 540 L1200 750 L0 750 Z"
          fill="#0a2940"
          opacity="0.88"
        />
        <path
          d="M0 620 Q300 565 600 625 T1200 610 L1200 750 L0 750 Z"
          fill="#061726"
        />
      </svg>

      <div className="border-border bg-card/85 relative z-10 max-w-sm rounded-lg border px-5 py-4 text-center backdrop-blur-md">
        <p className="text-foreground text-sm font-medium">
          Graphics acceleration unavailable
        </p>
        <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
          Open this prototype in a WebGPU or WebGL2 browser to run the real-time
          FFT ocean simulation.
        </p>
      </div>
    </div>
  );
}
