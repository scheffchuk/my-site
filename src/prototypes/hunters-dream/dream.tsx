"use client";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Button } from "@ui-sdk/react/button";
import { ArrowLeft, SlidersHorizontal, Volume2, VolumeX } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { controlCode, makeWorld } from "./world";
import type { DollState } from "./doll";
import EntryDialog from "./entry-dialog";
import Panel from "./panel";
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
export default function Dream() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const game = useRef<ReturnType<typeof makeWorld> | null>(null);
  const exitTimer = useRef<number | null>(null);
  const enteredRef = useRef(false);
  const [step, progress] = useState(0);
  const [entered, setEntered] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [flying, mode] = useState(false);
  const [hidden, hide] = useState(false);
  const [panel, show] = useState(false);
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

  function steer(e: PointerEvent<HTMLDivElement>) {
    const el = e.currentTarget,
      world = game.current;
    if (!world || !el.hasPointerCapture(e.pointerId)) return;
    const b = el.getBoundingClientRect();
    const x = e.clientX - b.left - b.width / 2;
    const y = e.clientY - b.top - b.height / 2;
    const distance = Math.hypot(x, y);
    const speed =
      distance > 66 ? 1.1 : Math.min(1, Math.max(0, (distance - 5) / 27));
    world.stick.set(x, y).setLength(speed);
    world.request();
    el.style.setProperty(
      "--offset",
      `translate(${world.stick.x * 30}px,${world.stick.y * 30}px)`,
    );
  }

  useEffect(() => {
    const hideControls = (e: KeyboardEvent) => {
      if (!enteredRef.current || root.current?.dataset.testing === "true")
        return;
      const code = controlCode(e);
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (
        ["Escape", "KeyG", "KeyH"].includes(code) &&
        document.pointerLockElement === el
      ) {
        document.exitPointerLock();
        hide(false);
        if (code !== "KeyG") return;
      }
      if (code === "KeyG") {
        hide(false);
        show((v) => !v);
        return;
      }
      if (e.target instanceof HTMLElement && e.target.closest("aside")) return;
      if (code === "Escape") show(false);
      if (code === "KeyH") hide((on) => !on);
    };
    const fail = () => progress(-1);
    const el = canvas.current!;
    if (
      !el.getContext("webgl2", {
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      })
    ) {
      fail();
      return;
    }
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
    );
    game.current = world;
    const params = new URLSearchParams(window.location.search);
    if (params.has("qa") && !params.has("entry")) {
      enteredRef.current = true;
      setEntered(true);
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
    if (panel) game.current?.cancelDialogue();
  }, [panel]);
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
  function handleEnter() {
    if (exiting || entered) return;
    enteredRef.current = true;
    game.current?.enter(true);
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
  return (
    <div
      ref={root}
      data-clean={hidden && step === 6 && entered}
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
        onPointerDown={() => show(false)}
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
        />
      )}
      {step === 6 && entered && dialogue && !running && !panel && (
        <div className={css.dialogue} data-speaking={dialogue !== "talk"}>
          <Button
            className={css.speech}
            aria-keyshortcuts="X E"
            onClick={() => game.current?.interact()}
          >
            {dialogue === "talk" && (
              <>
                <span className={css.filigree} aria-hidden="true" />
                <span className={css.filigree} aria-hidden="true" />
                <span className={css.cross} aria-hidden="true" />
              </>
            )}
            <span aria-live="polite" aria-atomic="true">
              <span key={dialogue}>{t(dialogue)}</span>
            </span>
          </Button>
        </div>
      )}
      {running && (
        <Button className={css.stop} onClick={() => game.current?.cancel()}>
          {t("stop")} · {stats.section ? t(stats.section) : t("streaming")}
        </Button>
      )}
      {entered && (
        <div className={css.top}>
          <Link
            href="/skill-hunter"
            aria-label="Skill Hunter"
            className={css.back}
          >
            <ArrowLeft size={17} />
          </Link>
          {step === 6 && (
            <div className={css.controls}>
              <Button
                title={t("graphics") + " (G)"}
                aria-label={t("graphics")}
                aria-expanded={panel}
                onClick={() => show((v) => !v)}
              >
                <SlidersHorizontal />
              </Button>
              <Button
                title={t(sound ? "mute" : "unmute")}
                aria-label={t(sound ? "mute" : "unmute")}
                onClick={() => setSound((on) => !on)}
              >
                {sound ? <Volume2 /> : <VolumeX />}
              </Button>
            </div>
          )}
        </div>
      )}
      {((!entered && step >= 0 && !exiting) || (step === 6 && entered)) && (
        <div className={css.hints}>
          <span>
            <kbd>WASD</kbd>
            {t("move")}
          </span>
          <span>
            <kbd>Shift</kbd>
            {t("run")}
          </span>
          <span>
            <kbd>1–4</kbd>
            {t("views")}
          </span>
          <span>
            <kbd>F</kbd>
            {t(flying ? "walk" : "fly")}
          </span>
          {flying && (
            <span>
              <kbd>Q E</kbd>
              {t("height")}
            </span>
          )}
          <span>
            <kbd>H</kbd>
            {t("hide")}
          </span>
          <span className={css.lookHint}>{t("look")}</span>
        </div>
      )}
      {step === 6 && entered && (
        <>
          {panel && (
            <Panel
              s={settings}
              bodyMotion={bodyMotion}
              reduced={reduced}
              setBodyMotion={setBodyMotion}
              stats={stats}
              report={report}
              running={running}
              close={() => show(false)}
              configure={(s) => game.current?.configure(s)}
              unavailable={unavailable}
              run={(gpu) => {
                if (running) game.current?.cancel();
                else {
                  run(true);
                  show(false);
                  hide(true);
                  game.current?.benchmark(gpu);
                }
              }}
            />
          )}
          <div
            className={css.stick}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              steer(e);
            }}
            onPointerMove={steer}
            onLostPointerCapture={(e) => {
              game.current?.stick.set(0, 0);
              e.currentTarget.style.removeProperty("--offset");
            }}
          />
        </>
      )}
    </div>
  );
}
