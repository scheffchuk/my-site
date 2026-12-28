import { useEffect, type RefObject } from "react";
import { KEY_BY_CODE } from "./data";
import type { KeyboardRendererHandle } from "./types";

export function usePhysicalKeyboardInput(
  rendererRef: RefObject<KeyboardRendererHandle | null>,
): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          (target instanceof HTMLElement && target.isContentEditable) ||
          target.closest(
            'input, textarea, select, [role="dialog"], [role="slider"], [role="menuitem"]',
          ) !== null)
      ) {
        return;
      }
      if (
        Boolean(target?.closest("button, a")) &&
        (e.code === "Space" || e.code === "Enter")
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || e.code === "Tab") return;
      if (!KEY_BY_CODE.has(e.code)) return;
      if (e.code === "Space" || e.code.startsWith("Arrow")) {
        e.preventDefault();
      }
      if (e.repeat) return;
      rendererRef.current?.pressKey(e.code, true);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (!KEY_BY_CODE.has(e.code)) return;
      rendererRef.current?.releaseKey(e.code);
    };

    const onBlur = () => {
      rendererRef.current?.releaseAllKeys();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [rendererRef]);
}
