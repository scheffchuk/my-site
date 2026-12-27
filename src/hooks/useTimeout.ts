"use client";

import { useEffect, useRef } from "react";

export function useTimeout(
  enabled: boolean,
  delayMs: number,
  onTimeout: () => void,
) {
  const onTimeoutRef = useRef(onTimeout);

  useEffect(() => {
    onTimeoutRef.current = onTimeout;
  }, [onTimeout]);

  useEffect(() => {
    if (!enabled) return;
    const timer = setTimeout(() => onTimeoutRef.current(), delayMs);
    return () => clearTimeout(timer);
  }, [enabled, delayMs]);
}
