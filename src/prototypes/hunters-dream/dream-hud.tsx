"use client";

import { Button } from "@ui-sdk/react/button";
import {
  ArrowLeft,
  BookOpen,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { usePrototypeInfoModal } from "@/components/skill-hunter/prototype-info-modal";
import { Link } from "@/i18n/navigation";
import { gamepadGlyphs, type GamepadFamily } from "./gamepad";
import type { DollState } from "./doll";
import type { Report } from "./benchmark";
import type { Metrics, Settings } from "./graphics";
import Panel from "./panel";
import css from "./dream.module.css";

export function DollDialogue({
  dialogue,
  padFamily,
  onInteract,
}: {
  dialogue: NonNullable<DollState>;
  padFamily: GamepadFamily | null;
  onInteract: () => void;
}) {
  const t = useTranslations("Dream");
  const padHints = padFamily ? gamepadGlyphs(padFamily) : null;
  return (
    <div className={css.dialogue} data-speaking={dialogue !== "talk"}>
      <Button
        className={css.speech}
        aria-keyshortcuts="X E"
        onClick={onInteract}
      >
        {dialogue === "talk" && (
          <>
            <span className={css.filigree} aria-hidden="true" />
            <span className={css.filigree} aria-hidden="true" />
            {padHints && padFamily !== "playstation" ? (
              <span className={css.padBadge} aria-hidden="true">
                {padHints.confirm}
              </span>
            ) : (
              <span className={css.cross} aria-hidden="true" />
            )}
          </>
        )}
        <span aria-live="polite" aria-atomic="true">
          <span key={dialogue}>{t(dialogue)}</span>
        </span>
      </Button>
    </div>
  );
}

export function DreamTopBar({
  ready,
  panel,
  sound,
  onTogglePanel,
  onToggleSound,
}: {
  ready: boolean;
  panel: boolean;
  sound: boolean;
  onTogglePanel: () => void;
  onToggleSound: () => void;
}) {
  const t = useTranslations("Dream");
  const infoModal = usePrototypeInfoModal();
  return (
    <div className={css.top}>
      <Link href="/skill-hunter" aria-label="Skill Hunter" className={css.back}>
        <ArrowLeft size={17} />
      </Link>
      {ready && (
        <div className={css.controls}>
          {infoModal ? (
            <Button
              title={infoModal.labels.openModal}
              aria-label={infoModal.labels.openModal}
              onClick={infoModal.openModal}
            >
              <BookOpen />
            </Button>
          ) : null}
          <Button
            title={t("graphics") + " (G)"}
            aria-label={t("graphics")}
            aria-expanded={panel}
            onClick={onTogglePanel}
          >
            <SlidersHorizontal />
          </Button>
          <Button
            title={t(sound ? "mute" : "unmute")}
            aria-label={t(sound ? "mute" : "unmute")}
            onClick={onToggleSound}
          >
            {sound ? <Volume2 /> : <VolumeX />}
          </Button>
        </div>
      )}
    </div>
  );
}

function RunKeycap({ padFamily }: { padFamily: GamepadFamily | null }) {
  const padHints = padFamily ? gamepadGlyphs(padFamily) : null;
  if (!padHints) return <>Shift</>;
  if (padFamily === "playstation") {
    return (
      <>
        <svg className={css.padSymbol} viewBox="0 0 10 10" aria-hidden="true">
          <circle cx="5" cy="5" r="3.8" />
        </svg>
        <span>/ L3</span>
      </>
    );
  }
  return <>{padHints.run}</>;
}

function FlyKeycap({ padFamily }: { padFamily: GamepadFamily | null }) {
  const padHints = padFamily ? gamepadGlyphs(padFamily) : null;
  if (!padHints) return <>F</>;
  if (padFamily === "playstation") {
    return (
      <svg className={css.padSymbol} viewBox="0 0 10 10" aria-hidden="true">
        <polygon points="5,1.3 8.9,8.4 1.1,8.4" />
      </svg>
    );
  }
  return <>{padHints.fly}</>;
}

export function DreamHints({
  padFamily,
  flying,
}: {
  padFamily: GamepadFamily | null;
  flying: boolean;
}) {
  const t = useTranslations("Dream");
  const padHints = padFamily ? gamepadGlyphs(padFamily) : null;
  return (
    <div className={css.hints}>
      <span>
        <kbd>{padHints ? padHints.move : "WASD"}</kbd>
        {t("move")}
      </span>
      {padHints && (
        <span>
          <kbd>{padHints.look}</kbd>
          {t("lookStick")}
        </span>
      )}
      <span>
        <kbd>
          <RunKeycap padFamily={padFamily} />
        </kbd>
        {t("run")}
      </span>
      <span>
        <kbd>{padHints ? padHints.views : "1–4"}</kbd>
        {t("views")}
      </span>
      <span>
        <kbd>
          <FlyKeycap padFamily={padFamily} />
        </kbd>
        {t(flying ? "walk" : "fly")}
      </span>
      {flying && (
        <span>
          <kbd>{padHints ? padHints.height : "Q E"}</kbd>
          {t("height")}
        </span>
      )}
      <span>
        <kbd>{padHints ? padHints.hide : "H"}</kbd>
        {t("hide")}
      </span>
      {!padHints && <span className={css.lookHint}>{t("look")}</span>}
    </div>
  );
}

function resolveOverlayVisibility(state: {
  ready: boolean;
  entered: boolean;
  exiting: boolean;
  step: number;
  running: boolean;
  panel: boolean;
  dialogue: DollState;
}) {
  const { ready, entered, exiting, step, running, panel, dialogue } = state;
  return {
    showHints: (!entered && step >= 0 && !exiting) || (ready && entered),
    showDialogue: Boolean(ready && entered && dialogue && !running && !panel),
    showPanel: ready && entered && panel,
  };
}

export function DreamOverlay({
  ready,
  entered,
  exiting,
  step,
  running,
  panel,
  sound,
  flying,
  padFamily,
  dialogue,
  settings,
  bodyMotion,
  reduced,
  stats,
  report,
  unavailable,
  onInteract,
  onCancel,
  onTogglePanel,
  onClosePanel,
  onToggleSound,
  onSetBodyMotion,
  onConfigure,
  onBenchmark,
}: {
  ready: boolean;
  entered: boolean;
  exiting: boolean;
  step: number;
  running: boolean;
  panel: boolean;
  sound: boolean;
  flying: boolean;
  padFamily: GamepadFamily | null;
  dialogue: DollState;
  settings: Settings;
  bodyMotion: boolean;
  reduced: boolean;
  stats: Metrics;
  report: Report | null;
  unavailable: boolean;
  onInteract: () => void;
  onCancel: () => void;
  onTogglePanel: () => void;
  onClosePanel: () => void;
  onToggleSound: () => void;
  onSetBodyMotion: (on: boolean) => void;
  onConfigure: (s: Settings) => void;
  onBenchmark: (gpu?: boolean) => void;
}) {
  const t = useTranslations("Dream");
  const { showHints, showDialogue, showPanel } = resolveOverlayVisibility({
    ready,
    entered,
    exiting,
    step,
    running,
    panel,
    dialogue,
  });

  return (
    <>
      {showDialogue && dialogue && (
        <DollDialogue
          dialogue={dialogue}
          padFamily={padFamily}
          onInteract={onInteract}
        />
      )}
      {running && (
        <Button className={css.stop} onClick={onCancel}>
          {t("stop")} · {stats.section ? t(stats.section) : t("streaming")}
        </Button>
      )}
      {entered && (
        <DreamTopBar
          ready={ready}
          panel={panel}
          sound={sound}
          onTogglePanel={onTogglePanel}
          onToggleSound={onToggleSound}
        />
      )}
      {showHints && <DreamHints padFamily={padFamily} flying={flying} />}
      {showPanel && (
        <Panel
          s={settings}
          bodyMotion={bodyMotion}
          reduced={reduced}
          setBodyMotion={onSetBodyMotion}
          stats={stats}
          report={report}
          running={running}
          close={onClosePanel}
          configure={onConfigure}
          unavailable={unavailable}
          run={onBenchmark}
        />
      )}
    </>
  );
}
