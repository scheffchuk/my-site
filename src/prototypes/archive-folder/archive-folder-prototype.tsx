"use client";

import "dialkit/styles.css";
import { DialRoot, useDialKitController } from "dialkit";
import { MotionConfig } from "motion/react";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import styles from "./archive-folder.module.css";
import { ArchiveFolderStage } from "./archive-folder-stage";
import {
  DEFAULT_ARCHIVE_STAMPS,
  DEFAULT_FOLIO_KNOBS,
  DEFAULT_FOLIO_SPRING,
} from "./data";
import { FinishSwatchGroup } from "./finish-swatch-group";
import { buildFolioCssVars, createRandomFolioKnobs } from "./folder-motion";
import type { ArchiveStampAsset, FolioFinishId } from "./types";

interface ArchiveFolderPrototypeProps {
  stamps?: readonly [ArchiveStampAsset, ArchiveStampAsset];
}

function isInsideDialKit(target: EventTarget | null): boolean {
  const element =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;
  return Boolean(element?.closest('.dialkit-root, [class*="dialkit-"]'));
}

export default function ArchiveFolderPrototype({
  stamps = DEFAULT_ARCHIVE_STAMPS,
}: ArchiveFolderPrototypeProps) {
  const { resolvedTheme } = useTheme();
  const [isDark, setIsDark] = useState(resolvedTheme === "dark");
  const [isOpen, setIsOpen] = useState(false);
  const [finish, setFinish] = useState<FolioFinishId>("obsidian");
  const pointerDownOnBackdropRef = useRef(false);

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains("dark"));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [resolvedTheme]);

  const controller = useDialKitController(
    "Archive Folder",
    {
      motion: DEFAULT_FOLIO_SPRING,
      frostedBlur: [DEFAULT_FOLIO_KNOBS.frostedBlur, 0, 36, 1],
      coverOpacity: [DEFAULT_FOLIO_KNOBS.coverOpacity, 0.35, 0.95, 0.01],
      peekAngle: [DEFAULT_FOLIO_KNOBS.peekAngle, 0, 45, 1],
      openAngle: [DEFAULT_FOLIO_KNOBS.openAngle, 30, 110, 1],
      tiltStrength: [DEFAULT_FOLIO_KNOBS.tiltStrength, 0, 2, 0.1],
      stampSpread: [DEFAULT_FOLIO_KNOBS.stampSpread, 0.5, 1.35, 0.05],
      toggleOpen: { type: "action", label: "Toggle Open" },
      randomize: { type: "action", label: "Randomize" },
      reset: { type: "action", label: "Reset" },
    },
    {
      persist: {
        key: "skill-hunter:archive-folder:motion",
        storage: "localStorage",
      },
      onAction: (action) => {
        if (action === "toggleOpen") {
          setIsOpen((open) => !open);
        } else if (action === "randomize") {
          controller.setValues(createRandomFolioKnobs());
        } else if (action === "reset") {
          controller.resetValues();
        }
      },
    },
  );
  const knobs = controller.values;
  const { getOpen: isDialKitOpen, setOpen: setDialKitOpen } = controller;

  useEffect(() => {
    let pointerDownOutside = false;

    const handlePointerDown = (event: PointerEvent) => {
      pointerDownOutside =
        isDialKitOpen() === true && !isInsideDialKit(event.target);
    };

    const handlePointerUp = (event: PointerEvent) => {
      if (isInsideDialKit(event.target)) {
        pointerDownOutside = false;
      }
    };

    const handleClick = (event: MouseEvent) => {
      const shouldClose =
        pointerDownOutside &&
        isDialKitOpen() === true &&
        !isInsideDialKit(event.target);
      pointerDownOutside = false;
      if (shouldClose) {
        setDialKitOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("pointerup", handlePointerUp, true);
    document.addEventListener("click", handleClick, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("pointerup", handlePointerUp, true);
      document.removeEventListener("click", handleClick, true);
    };
  }, [isDialKitOpen, setDialKitOpen]);

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={styles.stage}
        data-finish={finish}
        style={buildFolioCssVars(knobs)}
        onPointerDown={(event) => {
          pointerDownOnBackdropRef.current =
            isOpen && event.target === event.currentTarget;
        }}
        onPointerUp={(event) => {
          if (event.target !== event.currentTarget) {
            pointerDownOnBackdropRef.current = false;
          }
        }}
        onClick={(event) => {
          const startedOnBackdrop = pointerDownOnBackdropRef.current;
          pointerDownOnBackdropRef.current = false;
          if (
            startedOnBackdrop &&
            isOpen &&
            event.target === event.currentTarget
          ) {
            setIsOpen(false);
          }
        }}
      >
        <ArchiveFolderStage
          isOpen={isOpen}
          onOpenChange={setIsOpen}
          knobs={knobs}
          stamps={stamps}
        />
        <FinishSwatchGroup finish={finish} onFinishChange={setFinish} />
        <DialRoot
          productionEnabled
          position="bottom-right"
          defaultOpen={false}
          theme={isDark ? "dark" : "light"}
        />
      </div>
    </MotionConfig>
  );
}
