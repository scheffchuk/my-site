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
        className="border-border bg-card/85 text-foreground hover:bg-muted focus-visible:ring-ring press-feedback inline-flex size-11 items-center justify-center rounded-full border backdrop-blur-md transition-colors focus-visible:ring-2 focus-visible:outline-none"
      >
        <Type className="size-4" />
      </DialogTrigger>
      <DialogBackdrop className="fixed inset-0 z-40 bg-black/45 backdrop-blur-xs" />
      <DialogContent className="border-border bg-card text-card-foreground fixed top-1/2 left-1/2 z-50 w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl border p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <DialogTitle className="text-foreground text-base font-semibold tracking-tight">
              Type your text
            </DialogTitle>
            <DialogDescription className="text-muted-foreground mt-1 text-xs">
              Paste or write a sentence to play it live on the MCHOSE G75 Pro.
            </DialogDescription>
          </div>
          <DialogClose
            aria-label="Close dialog"
            className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-11 items-center justify-center rounded-full transition-colors sm:size-8"
          >
            <X className="size-4" />
          </DialogClose>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3">
          <label htmlFor="g75-custom-text" className="sr-only">
            Text to type on MCHOSE G75 Pro
          </label>
          <textarea
            id="g75-custom-text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={4}
            maxLength={320}
            placeholder="Type anything to hear the G75 Pro..."
            className="border-border bg-muted/60 text-foreground placeholder:text-muted-foreground focus-visible:ring-ring w-full resize-none rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed focus-visible:ring-2 focus-visible:outline-none"
          />
          <div className="flex items-center justify-end gap-2">
            <DialogClose className="border-border text-muted-foreground hover:bg-muted inline-flex min-h-11 items-center justify-center rounded-full border px-4 py-2 text-xs font-medium transition-colors sm:min-h-0">
              Cancel
            </DialogClose>
            <button
              type="submit"
              className="bg-foreground text-background press-feedback inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium transition-opacity hover:opacity-90 sm:min-h-0"
            >
              <Play className="size-3.5 fill-current" />
              Type on G75 Pro
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
