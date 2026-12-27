"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { makeWorld } from "./world";
import type { GamepadFamily } from "./gamepad";
import type { DollState } from "./doll";
import EntryDialog, { type EntryDialogHandle } from "./entry-dialog";
import {
  createDreamGamepadHandler,
  createDreamKeyHandler,
} from "./dream-controls";
import { DreamOverlay } from "./dream-hud";
import { defaults, empty } from "./graphics";
import type { Report } from "./benchmark";
import css from "./dream.module.css";

const preferenceKey = "skill-hunter:hunters-dream:body-motion";
const soundKey = "skill-hunter:hunters-dream:sound";

function readPreference(key: string) {
  try {
    return localStorage.getItem(key) !== "false";
  } catch {
    return true;
  }
}

const subscribeNoop = () => () => {};

function getQaAutoEntry() {
  const params = new URLSearchParams(window.location.search);
  return params.has("qa") && !params.has("entry");
}

function getServerQaAutoEntry() {
  return false;
}

export default function Dream() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const game = useRef<ReturnType<typeof makeWorld> | null>(null);
  const exitTimer = useRef<number | null>(null);
  const qaAutoEntry = useSyncExternalStore(
    subscribeNoop,
    getQaAutoEntry,
    getServerQaAutoEntry,
  );
  const [step, progress] = useState(0);
  const [enteredManually, setEntered] = useState(false);
  const entered = enteredManually || qaAutoEntry;
  const enteredRef = useRef(entered);
  const panelRef = useRef(false);
  const runningRef = useRef(false);
  const entryController = useRef<EntryDialogHandle | null>(null);
  const [exiting, setExiting] = useState(false);
  const [flying, mode] = useState(false);
  const [hidden, hide] = useState(false);
  const [panel, show] = useState(false);
  const [padFamily, setPadFamily] = useState<GamepadFamily | null>(null);
  const [bodyMotion, setBodyMotion] = useState(() =>
    readPreference(preferenceKey),
  );
  const [sound, setSound] = useState(() => readPreference(soundKey));
  const [dialogue, showDialogue] = useState<DollState>(null);
  const [reduced, setReduced] = useState(false);
  const [settings, configure] = useState(() => defaults());
  const [stats, measure] = useState(empty);
  const [report, save] = useState<Report | null>(null);
  const [unavailable, disable] = useState(false);
  const [running, run] = useState(false);
  const t = useTranslations("Dream");

  useEffect(() => {
    const fail = () => progress(-1);
    const el = canvas.current!;
    if (
      !el.getContext("webgl2", {
        antialias: false,
        alpha: false,
        powerPreference: "high-performance",
      })
    ) {
      fail();
      return;
    }

    const controlRefs = {
      canvas: el,
      root,
      game,
      enteredRef,
      panelRef,
      runningRef,
      entryController,
      setPadFamily,
      hide,
      show,
    };
    const hideControls = createDreamKeyHandler(controlRefs);
    const handleGamepad = createDreamGamepadHandler(controlRefs);

    const world = makeWorld(
      el,
      progress,
      mode,
      () => {},
      fail,
      measure,
      () => disable(true),
      (r) => {
        run(false);
        save(r);
        show(true);
        hide(false);
      },
      configure,
      showDialogue,
      handleGamepad,
    );
    game.current = world;

    if (getQaAutoEntry()) {
      enteredRef.current = true;
      world.enter();
    }

    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setReduced(preference.matches);
    updatePreference();
    preference.addEventListener("change", updatePreference);
    window.addEventListener("keydown", hideControls);
    return () => {
      if (exitTimer.current !== null) window.clearTimeout(exitTimer.current);
      preference.removeEventListener("change", updatePreference);
      window.removeEventListener("keydown", hideControls);
      world.dispose();
      game.current = null;
    };
  }, []);

  useEffect(() => {
    panelRef.current = panel;
    if (panel) game.current?.cancelDialogue();
  }, [panel]);
  useEffect(() => {
    runningRef.current = running;
  }, [running]);
  useEffect(() => {
    game.current?.setBodyMotion(bodyMotion);
    try {
      localStorage.setItem(preferenceKey, String(bodyMotion));
    } catch {}
  }, [bodyMotion]);
  useEffect(() => {
    game.current?.setSound(sound);
    try {
      localStorage.setItem(soundKey, String(sound));
    } catch {}
  }, [sound]);

  function handleEnter(lockPointer = true) {
    if (exiting || entered) return;
    enteredRef.current = true;
    canvas.current?.focus({ preventScroll: true });
    game.current?.enter(lockPointer);
    if (reduced) {
      setEntered(true);
      return;
    }
    setExiting(true);
    exitTimer.current = window.setTimeout(() => {
      setEntered(true);
      setExiting(false);
      exitTimer.current = null;
    }, 620);
  }

  function handleBenchmark(gpu?: boolean) {
    if (running) {
      game.current?.cancel();
      return;
    }
    run(true);
    show(false);
    hide(true);
    game.current?.benchmark(gpu);
  }

  const ready = step === 6;

  return (
    <div
      ref={root}
      data-clean={hidden && ready && entered}
      data-testing={running}
      className={`dark ${css.stage}`}
    >
      <canvas
        onDoubleClick={() =>
          entered &&
          !running &&
          !document.pointerLockElement &&
          hide((on) => !on)
        }
        onPointerDown={() => {
          setPadFamily((prev) => (prev ? null : prev));
          show(false);
        }}
        tabIndex={0}
        aria-label={t("explore")}
        ref={canvas}
      />
      <div className={css.shade} />
      {!entered && (
        <EntryDialog
          step={step}
          exiting={exiting}
          labels={{
            loading: t("loading"),
            failed: t("failed"),
            prompt: t("entryPrompt"),
            yes: t("yes"),
            no: t("no"),
            retry: t("retry"),
          }}
          leaveHref="/skill-hunter"
          onEnter={handleEnter}
          onLeave={() => game.current?.dispose()}
          onRetry={() => window.location.reload()}
          controllerRef={entryController}
        />
      )}
      <DreamOverlay
        ready={ready}
        entered={entered}
        exiting={exiting}
        step={step}
        running={running}
        panel={panel}
        sound={sound}
        flying={flying}
        padFamily={padFamily}
        dialogue={dialogue}
        settings={settings}
        bodyMotion={bodyMotion}
        reduced={reduced}
        stats={stats}
        report={report}
        unavailable={unavailable}
        onInteract={() => game.current?.interact()}
        onCancel={() => game.current?.cancel()}
        onTogglePanel={() => show((v) => !v)}
        onClosePanel={() => show(false)}
        onToggleSound={() => setSound((on) => !on)}
        onSetBodyMotion={setBodyMotion}
        onConfigure={(s) => game.current?.configure(s)}
        onBenchmark={handleBenchmark}
      />
    </div>
  );
}
