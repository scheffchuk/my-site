"use client";

import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { Tinos } from "next/font/google";
import { Link } from "@/i18n/navigation";
import { OptionFiligree, OrnateRail } from "./entry-ornaments";
import css from "./entry-dialog.module.css";

const romanSerif = Tinos({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-entry-serif",
  display: "swap",
});

export type EntryDialogHandle = {
  move: (dir: -1 | 1) => void;
  confirm: () => void;
  cancel: () => void;
};

export type EntryDialogProps = {
  /** Current loading stage: < 0 = error, 0..5.99 = loading, 6 = ready for entry. */
  step: number;
  /** True while fading out after confirming YES. */
  exiting?: boolean;
  /** Localized strings. */
  labels: {
    loading: string;
    failed: string;
    prompt: string;
    yes: string;
    no: string;
    retry: string;
  };
  leaveHref: string;
  onEnter: (lockPointer?: boolean) => void;
  onLeave?: () => void;
  onRetry?: () => void;
  controllerRef?: RefObject<EntryDialogHandle | null>;
};

export default function EntryDialog({
  step,
  exiting = false,
  labels,
  leaveHref,
  onEnter,
  onLeave,
  onRetry,
  controllerRef,
}: EntryDialogProps) {
  const loaded = step >= 6;
  const failed = step < 0;
  const [promptVisible, setPromptVisible] = useState(false);
  const ready = loaded && promptVisible;
  const [selected, setSelected] = useState<"yes" | "no">("yes");
  const yesRef = useRef<HTMLButtonElement>(null);
  const noRef = useRef<HTMLAnchorElement>(null);
  const rawId = useId().replace(/:/g, "");
  const titleId = `bb-entry-title-${rawId}`;

  useEffect(() => {
    if (!loaded) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const id = window.setTimeout(
      () => setPromptVisible(true),
      reduced ? 0 : 280,
    );
    return () => window.clearTimeout(id);
  }, [loaded]);

  useEffect(() => {
    if (ready && !exiting) {
      yesRef.current?.focus({ preventScroll: true });
    }
  }, [ready, exiting]);

  useEffect(() => {
    if (!ready || exiting) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowLeft" || e.code === "KeyA") {
        e.preventDefault();
        setSelected("yes");
        yesRef.current?.focus({ preventScroll: true });
      } else if (e.key === "ArrowRight" || e.code === "KeyD") {
        e.preventDefault();
        setSelected("no");
        noRef.current?.focus({ preventScroll: true });
      } else if (e.key === "Escape") {
        e.preventDefault();
        setSelected("no");
        noRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ready, exiting]);

  useEffect(() => {
    if (!controllerRef) return;
    controllerRef.current = {
      move(dir) {
        if (!ready || exiting) return;
        const next = dir < 0 ? "yes" : "no";
        setSelected(next);
        (next === "yes" ? yesRef : noRef).current?.focus({
          preventScroll: true,
        });
      },
      confirm() {
        if (failed) {
          (onRetry ?? onLeave)?.();
          return;
        }
        if (!ready || exiting) return;
        if (selected === "yes") onEnter(false);
        else noRef.current?.click();
      },
      cancel() {
        if (!ready || exiting) return;
        setSelected("no");
        noRef.current?.focus({ preventScroll: true });
      },
    };
    return () => {
      controllerRef.current = null;
    };
  }, [
    controllerRef,
    ready,
    exiting,
    failed,
    selected,
    onEnter,
    onLeave,
    onRetry,
  ]);

  const progressRatio = loaded ? 1 : Math.max(0.03, Math.min(0.99, step / 6));

  return (
    <dialog
      open
      aria-labelledby={titleId}
      data-ready={ready}
      data-exiting={exiting}
      data-agent-native-node-id="dream-entry-overlay"
      data-agent-native-layer-name="Bloodborne Entry Overlay"
      className={`${css.overlay} ${romanSerif.variable}`}
    >
      <div className={css.frame}>
        <div
          className={css.scrim}
          aria-hidden="true"
          data-agent-native-node-id="dream-entry-scrim"
          data-agent-native-layer-name="Feathered Dark Scrim"
        />

        <OrnateRail position="top" idPrefix={`bb-top-${rawId}`} />

        <div className={css.body}>
          <h2
            id={titleId}
            className={css.prompt}
            data-agent-native-node-id="dream-entry-prompt"
            data-agent-native-layer-name="Prompt Heading"
          >
            {failed ? labels.failed : ready ? labels.prompt : labels.loading}
          </h2>

          {failed ? (
            <div
              className={css.singleAction}
              data-agent-native-node-id="dream-entry-choices"
              data-agent-native-layer-name="Error Action"
            >
              <button
                type="button"
                className={css.choice}
                data-active="true"
                onClick={onRetry ?? onLeave}
              >
                <span className={css.choiceGlow} aria-hidden="true" />
                <span className={css.choiceLabel}>{labels.retry}</span>
                <span className={css.ruleWrap} aria-hidden="true">
                  <OptionFiligree />
                </span>
              </button>
            </div>
          ) : ready ? (
            <div
              className={css.choices}
              data-agent-native-node-id="dream-entry-choices"
              data-agent-native-layer-name="YES / NO Choices"
            >
              <button
                ref={yesRef}
                type="button"
                className={css.choice}
                data-active={selected === "yes"}
                onMouseEnter={() => setSelected("yes")}
                onFocus={() => setSelected("yes")}
                onClick={() => onEnter(true)}
              >
                <span className={css.choiceGlow} aria-hidden="true" />
                <span className={css.choiceLabel}>{labels.yes}</span>
                <span className={css.ruleWrap} aria-hidden="true">
                  <OptionFiligree />
                </span>
              </button>

              <Link
                ref={noRef}
                href={leaveHref}
                className={css.choice}
                data-active={selected === "no"}
                onMouseEnter={() => setSelected("no")}
                onFocus={() => setSelected("no")}
                onClick={onLeave}
              >
                <span className={css.choiceGlow} aria-hidden="true" />
                <span className={css.choiceLabel}>{labels.no}</span>
                <span className={css.ruleWrap} aria-hidden="true">
                  <OptionFiligree />
                </span>
              </Link>
            </div>
          ) : (
            <div
              className={css.progressSlot}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progressRatio * 100)}
              aria-label={labels.loading}
              data-agent-native-node-id="dream-entry-progress"
              data-agent-native-layer-name="Loading Filigree Track"
            >
              <div className={css.progressTrack}>
                <div
                  className={css.progressFill}
                  style={{ transform: `scaleX(${progressRatio})` }}
                />
                <div
                  className={css.progressTipGlow}
                  style={{ left: `${2 + progressRatio * 96}%` }}
                  aria-hidden="true"
                />
                <OptionFiligree className={css.progressFiligree} />
              </div>
            </div>
          )}
        </div>

        <OrnateRail position="bottom" idPrefix={`bb-bot-${rawId}`} />
      </div>
    </dialog>
  );
}
