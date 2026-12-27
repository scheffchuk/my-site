import type { Dispatch, MutableRefObject, RefObject, SetStateAction } from "react";
import { controlCode, type makeWorld } from "./world";
import type { GamepadFamily, GamepadSample } from "./gamepad";
import type { EntryDialogHandle } from "./entry-dialog";

type DreamControlRefs = {
  canvas: HTMLCanvasElement;
  root: RefObject<HTMLDivElement | null>;
  game: MutableRefObject<ReturnType<typeof makeWorld> | null>;
  enteredRef: MutableRefObject<boolean>;
  panelRef: MutableRefObject<boolean>;
  runningRef: MutableRefObject<boolean>;
  entryController: MutableRefObject<EntryDialogHandle | null>;
  setPadFamily: Dispatch<SetStateAction<GamepadFamily | null>>;
  hide: Dispatch<SetStateAction<boolean>>;
  show: Dispatch<SetStateAction<boolean>>;
};

export function createDreamKeyHandler(refs: DreamControlRefs) {
  return (e: KeyboardEvent) => {
    refs.setPadFamily((prev) => (prev ? null : prev));
    if (!refs.enteredRef.current || refs.root.current?.dataset.testing === "true")
      return;
    const code = controlCode(e);
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (
      ["Escape", "KeyG", "KeyH"].includes(code) &&
      document.pointerLockElement === refs.canvas
    ) {
      document.exitPointerLock();
      refs.hide(false);
      if (code !== "KeyG") return;
    }
    if (code === "KeyG") {
      refs.hide(false);
      refs.show((v) => !v);
      return;
    }
    if (code === "Escape") {
      refs.show(false);
      return;
    }
    if (e.target instanceof HTMLElement && e.target.closest("aside")) return;
    if (code === "KeyH") refs.hide((on) => !on);
  };
}

export function createDreamGamepadHandler(refs: DreamControlRefs) {
  return (sample: GamepadSample) => {
    if (!sample.connected) {
      refs.setPadFamily((prev) => (prev ? null : prev));
      return false;
    }
    if (sample.active) {
      refs.setPadFamily((prev) => (prev === sample.family ? prev : sample.family));
    }
    if (!refs.enteredRef.current) {
      if (sample.navX !== 0) refs.entryController.current?.move(sample.navX);
      if (sample.confirm) refs.entryController.current?.confirm();
      if (sample.cancel) refs.entryController.current?.cancel();
      return true;
    }
    if (refs.runningRef.current) {
      if (sample.cancel) refs.game.current?.cancel();
      return true;
    }
    if (sample.togglePanel) {
      if (document.pointerLockElement === refs.canvas) document.exitPointerLock();
      refs.hide(false);
      refs.show((v) => !v);
      return true;
    }
    if (refs.panelRef.current) {
      if (sample.cancel) refs.show(false);
      return true;
    }
    if (sample.toggleHints) refs.hide((on) => !on);
    return false;
  };
}
