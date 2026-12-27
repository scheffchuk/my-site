"use client";

import { type RefObject, useEffect } from "react";

export function useStopKeyPropagation(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
  allowedKeys: readonly string[],
) {
  useEffect(() => {
    if (!enabled) return;
    const node = ref.current;
    if (!node) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!allowedKeys.includes(event.key)) {
        event.stopPropagation();
      }
    };

    node.addEventListener("keydown", handleKeyDown);
    return () => {
      node.removeEventListener("keydown", handleKeyDown);
    };
  }, [ref, enabled, allowedKeys]);
}
