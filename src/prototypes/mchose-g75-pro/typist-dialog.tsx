"use client";

import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import { Play, Type, X } from "lucide-react";
import { useState } from "react";
import { DEMO_SCRIPT } from "./data";

interface TypistDialogProps {
  onTypeText: (text: string) => void;
}

export function TypistDialog({ onTypeText }: TypistDialogProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(DEMO_SCRIPT);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) return;
    setOpen(false);
    onTypeText(cleaned);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        aria-label="Type custom text"
        title="Type custom text"
        className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring press-feedback inline-flex size-11 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none sm:size-9"
      >
        <Type className="size-4" />
      </DialogTrigger>
      <DialogBackdrop className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs transition-opacity duration-150 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none" />
      <DialogContent
        initialFocus="#g75-custom-text"
        className="border-border/80 bg-card/95 text-card-foreground fixed top-1/2 left-1/2 z-50 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl border p-4 shadow-2xl backdrop-blur-xl transition-[opacity,transform] duration-150 ease-out data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-none sm:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <DialogTitle className="text-foreground text-sm font-semibold tracking-tight">
              Type custom text
            </DialogTitle>
            <DialogDescription className="text-muted-foreground mt-0.5 text-xs">
              Play any sentence live on the keyboard.
            </DialogDescription>
          </div>
          <DialogClose
            aria-label="Close dialog"
            className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-10 items-center justify-center rounded-full transition-colors sm:size-8"
          >
            <X className="size-4" />
          </DialogClose>
        </div>

        <form onSubmit={handleSubmit} className="mt-3.5 flex flex-col gap-3">
          <label htmlFor="g75-custom-text" className="sr-only">
            Text to type on MCHOSE G75 Pro
          </label>
          <textarea
            id="g75-custom-text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={4}
            maxLength={320}
            placeholder="Type anything..."
            className="border-border bg-muted/60 text-foreground placeholder:text-muted-foreground focus-visible:ring-ring w-full resize-none rounded-xl border px-3 py-2.5 text-base leading-relaxed focus-visible:ring-2 focus-visible:outline-none sm:text-sm"
          />
          <div className="flex items-center justify-end gap-2">
            <DialogClose className="border-border text-muted-foreground hover:bg-muted inline-flex min-h-11 items-center justify-center rounded-full border px-4 py-2 text-xs font-medium transition-colors sm:min-h-9">
              Cancel
            </DialogClose>
            <button
              type="submit"
              className="bg-foreground text-background press-feedback inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium transition-opacity hover:opacity-90 sm:min-h-9"
            >
              <Play className="size-3.5 fill-current" />
              Play
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
