"use client";

import { Button } from "@ui-sdk/react/button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@ui-sdk/react/popover";
import { Disc3, RotateCcw, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { RECORD_PRESETS } from "./data";
import type { RecordPresetId } from "./types";
import styles from "./vinyl-turntable.module.css";

interface RecordShelfPopoverProps {
  activeRecordId: RecordPresetId | "custom";
  nowTitle: string;
  nowTime: string;
  isPlaying: boolean;
  cameraMoved: boolean;
  onSelectPreset: (id: RecordPresetId) => void;
  onCutFiles: (files: FileList | readonly File[]) => void;
  onResetView: () => void;
}

const ACCEPTED_AUDIO_TYPES =
  "audio/*,.mp3,.wav,.flac,.m4a,.ogg,.aac,.opus,.webm,.aif,.aiff";

export function RecordShelfPopover({
  activeRecordId,
  nowTitle,
  nowTime,
  isPlaying,
  cameraMoved,
  onSelectPreset,
  onCutFiles,
  onResetView,
}: RecordShelfPopoverProps) {
  const [open, setOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className={styles.topControls}>
      {/* Kept outside PopoverContent so closing/blurring the popover while the OS
          file dialog is open never unmounts the input before onChange fires. */}
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_AUDIO_TYPES}
        multiple
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(event) => {
          const picked = event.target.files
            ? Array.from(event.target.files)
            : [];
          event.target.value = "";
          if (picked.length > 0) {
            setOpen(false);
            onCutFiles(picked);
          }
        }}
      />

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          className={styles.recordTrigger}
          data-playing={isPlaying ? "true" : "false"}
        >
          <span className={styles.eq} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className={styles.nowTitle}>{nowTitle}</span>
          {nowTime ? <span className={styles.nowTime}>{nowTime}</span> : null}
        </PopoverTrigger>

        <PopoverContent
          side="bottom"
          align="start"
          sideOffset={8}
          className={styles.shelfContent}
        >
          <div className={styles.shelfHeader}>
            <PopoverTitle className={styles.shelfTitle}>Records</PopoverTitle>
            <PopoverDescription className={styles.shelfDesc}>
              Cut in real time by the 45/45 mastering lathe, or drop any audio
              file onto the deck.
            </PopoverDescription>
          </div>

          <div className={styles.shelfList}>
            {RECORD_PRESETS.map((preset) => {
              const current = activeRecordId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-current={current ? "true" : undefined}
                  className={styles.shelfItem}
                  onClick={() => {
                    onSelectPreset(preset.id);
                    setOpen(false);
                  }}
                >
                  <span className={styles.shelfItemMain}>
                    <Disc3
                      className="size-3.5 shrink-0 opacity-70"
                      aria-hidden="true"
                    />
                    <span className="truncate font-medium">{preset.title}</span>
                  </span>
                  <span className={styles.shelfItemMeta}>
                    {preset.catalogNo}
                  </span>
                </button>
              );
            })}
          </div>

          <div className={styles.shelfFooter}>
            <Button
              className={styles.uploadButton}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Cut audio file</span>
            </Button>
          </div>
        </PopoverContent>
      </Popover>

      {cameraMoved ? (
        <Button
          className={styles.resetButton}
          onClick={onResetView}
          aria-label="Reset camera view"
        >
          <RotateCcw className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Reset view</span>
        </Button>
      ) : null}
    </div>
  );
}
