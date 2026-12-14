"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Footprints,
  Feather,
  RotateCcw,
  Expand,
  Shrink,
  SlidersHorizontal,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { makeWorld } from "./world";
import Panel from "./panel";
import { defaults, empty } from "./graphics";
import type { Report } from "./benchmark";
import css from "./dream.module.css";
const views = ["workshop", "garden", "field", "overlook"] as const;
export default function Dream() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const game = useRef<ReturnType<typeof makeWorld> | null>(null);
  const [step, progress] = useState(0);
  const [view, select] = useState(1);
  const [flying, mode] = useState(false);
  const [hidden, hide] = useState(false);
  const [full, fullscreen] = useState(false);
  const [panel, show] = useState(false);
  const [settings, configure] = useState(() => defaults());
  const [stats, measure] = useState(empty);
  const [report, save] = useState<Report | null>(null);
  const [unavailable, disable] = useState(false);
  const [running, run] = useState(false);
  const t = useTranslations("Dream");
  useEffect(() => {
    const hideControls = (e: KeyboardEvent) => {
      if (root.current?.dataset.testing === "true") return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.code === "KeyG") {
        hide(false);
        show((v) => !v);
        return;
      }
      if (e.target instanceof HTMLElement && e.target.closest("aside")) return;
      if (e.code === "Escape") show(false);
      if (e.code === "KeyH") hide((on) => !on);
    };
    const change = () => fullscreen(Boolean(document.fullscreenElement));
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
      select,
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
    );
    game.current = world;
    document.addEventListener("fullscreenchange", change);
    window.addEventListener("keydown", hideControls);
    return () => {
      window.removeEventListener("keydown", hideControls);
      document.removeEventListener("fullscreenchange", change);
      world.dispose();
      game.current = null;
    };
  }, []);
  return (
    <div
      ref={root}
      data-clean={hidden && step === 6}
      data-testing={running}
      className={`dark ${css.stage}`}
    >
      <canvas
        onDoubleClick={() => !running && hide((on) => !on)}
        tabIndex={0}
        aria-label={t("explore")}
        ref={canvas}
      />
      <div className={css.shade} />
      {running && (
        <Button className={css.stop} onClick={() => game.current?.cancel()}>
          {t("stop")} · {stats.section ? t(stats.section) : t("streaming")}
        </Button>
      )}
      <div className={css.top}>
        <Link href="/skill-hunter" aria-label="Skill Hunter">
          <ArrowLeft size={17} />
        </Link>
        <h1>Hunter’s Dream</h1>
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
              title={t(flying ? "walk" : "fly")}
              aria-label={t(flying ? "walk" : "fly")}
              onClick={() => game.current?.toggle()}
            >
              {flying ? <Footprints /> : <Feather />}
            </Button>
            <Button
              aria-label={t("reset")}
              title={t("reset")}
              onClick={() => game.current?.setView(view)}
            >
              <RotateCcw />
            </Button>
            {document.fullscreenEnabled && (
              <Button
                aria-label={t(full ? "exit" : "full")}
                title={t(full ? "exit" : "full")}
                onClick={() =>
                  full
                    ? document.exitFullscreen()
                    : root.current?.requestFullscreen()
                }
              >
                {full ? <Shrink /> : <Expand />}
              </Button>
            )}
          </div>
        )}
      </div>
      {step !== 6 ? (
        <div className={css.loading}>
          {step < 0 ? t("failed") : t("loading")}{" "}
          {step >= 0 && <progress value={step + 1} max={7} />}
        </div>
      ) : (
        <>
          {panel && (
            <Panel
              s={settings}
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
          <div className={css.nav}>
            <Button
              aria-label={t("prev")}
              onClick={() => game.current?.setView(view - 1)}
            >
              <ChevronLeft />
            </Button>
            <span aria-live="polite">
              <small>0{view + 1} / 04</small>
              {t(views[view])}
            </span>
            <Button
              aria-label={t("next")}
              onClick={() => game.current?.setView(view + 1)}
            >
              <ChevronRight />
            </Button>
          </div>
          <div className={css.hints}>
            <kbd>WASD</kbd>
            {t("move")} <kbd>Shift</kbd>
            {t("run")} <kbd>1–4</kbd>
            {t("views")} <kbd>F</kbd>
            {t(flying ? "walk" : "fly")}{" "}
            {flying && (
              <>
                <kbd>Q E</kbd>
                {t("height")}
              </>
            )}
            <kbd>H</kbd>
            {t("hide")}
            <span>{t("look")}</span>
          </div>
          <div
            className={css.stick}
            onPointerDown={(e) =>
              e.currentTarget.setPointerCapture(e.pointerId)
            }
            onPointerMove={(e) => {
              const el = e.currentTarget;
              if (!el.hasPointerCapture(e.pointerId)) return;
              const b = el.getBoundingClientRect();
              const w = game.current!;
              w.stick
                .set(
                  (e.clientX - b.left - b.width / 2) / 32,
                  (e.clientY - b.top - b.height / 2) / 32,
                )
                .clampLength(0, 1);
              w.request();
              el.style.setProperty(
                "--offset",
                `translate(${w.stick.x * 31}px,${w.stick.y * 31}px)`,
              );
            }}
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
