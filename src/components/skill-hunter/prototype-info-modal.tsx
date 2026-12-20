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
import { ArrowUpRight, BookOpen, X } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { PrototypeCredit } from "@/lib/prototypes";

interface PrototypeInfoModalLabels {
  trigger: string;
  openModal: string;
  close: string;
  creditsHeading: string;
  createdLabel: string;
  updatedLabel: string;
  noHowItWorks: string;
}

interface PrototypeInfoContextValue {
  openModal: () => void;
  labels: Pick<PrototypeInfoModalLabels, "trigger" | "openModal">;
}

const PrototypeInfoContext = createContext<PrototypeInfoContextValue | null>(
  null,
);

export function usePrototypeInfoModal() {
  return useContext(PrototypeInfoContext);
}

export function PrototypeInfoTrigger() {
  const ctx = usePrototypeInfoModal();
  if (!ctx) return null;

  return (
    <DialogTrigger
      aria-label={ctx.labels.openModal}
      className="press-feedback border-accent/30 bg-card/80 text-accent-chrome-muted hover:border-accent/55 hover:bg-muted/60 hover:text-accent-chrome focus-visible:ring-ring relative inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xs border p-0 text-xs leading-none font-medium transition-colors duration-150 ease-out before:absolute before:-inset-x-1.5 before:-inset-y-2 before:content-[''] focus-visible:ring-2 focus-visible:outline-none sm:w-auto sm:px-2 sm:before:inset-0"
    >
      <BookOpen className="size-3 shrink-0" aria-hidden />
      <span className="hidden sm:inline">{ctx.labels.trigger}</span>
    </DialogTrigger>
  );
}

interface PrototypeInfoProviderProps {
  title: string;
  description: string;
  tags: readonly string[];
  createdAt: string;
  updatedAt: string;
  credits?: readonly PrototypeCredit[];
  howItWorks: ReactNode;
  labels: PrototypeInfoModalLabels;
  children: ReactNode;
}

function formatDate(isoDate: string): string {
  return isoDate.slice(0, 10);
}

export function PrototypeInfoProvider({
  title,
  description,
  tags,
  createdAt,
  updatedAt,
  credits,
  howItWorks,
  labels,
  children,
}: PrototypeInfoProviderProps) {
  const [open, setOpen] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  const openModal = useCallback(() => {
    setOpen(true);
  }, []);

  const contextValue = useMemo<PrototypeInfoContextValue>(
    () => ({
      openModal,
      labels: {
        trigger: labels.trigger,
        openModal: labels.openModal,
      },
    }),
    [openModal, labels.trigger, labels.openModal],
  );

  const hasHowItWorks = howItWorks !== null && howItWorks !== undefined;
  const creditItems = credits ?? [];

  // Keep non-dialog shortcuts inside the modal from triggering prototype window listeners.
  useEffect(() => {
    if (!open) return;
    const node = contentRef.current;
    if (!node) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" && event.key !== "Tab") {
        event.stopPropagation();
      }
    };

    node.addEventListener("keydown", handleKeyDown);
    return () => {
      node.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <PrototypeInfoContext.Provider value={contextValue}>
      <Dialog open={open} onOpenChange={setOpen}>
        {children}

        <DialogBackdrop className="bg-background/80 fixed inset-0 backdrop-blur-md transition-opacity duration-200 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none" />

        <DialogContent
          ref={contentRef}
          initialFocus="content"
          className="bg-background text-foreground fixed inset-0 m-0 flex h-dvh w-screen max-w-none flex-col overflow-y-auto overscroll-contain pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] transition-[opacity,translate] duration-200 ease-out outline-none data-ending-style:translate-y-1 data-ending-style:opacity-0 data-starting-style:translate-y-2 data-starting-style:opacity-0 motion-reduce:transition-none"
        >
          <div className="border-accent/20 bg-background/90 sticky top-0 z-10 shrink-0 border-b backdrop-blur-sm">
            <div className="mx-auto flex min-h-14 w-full max-w-3xl items-center justify-between gap-4 px-5 py-2.5 sm:px-6">
              <div className="min-w-0">
                <DialogTitle className="text-accent-chrome truncate text-sm font-medium tracking-tight sm:text-base">
                  {title}
                </DialogTitle>
                <DialogDescription className="text-accent-chrome-muted truncate text-xs sm:text-sm">
                  {description}
                </DialogDescription>
              </div>

              <DialogClose
                aria-label={labels.close}
                className="press-feedback border-accent/30 bg-card/80 text-accent-chrome-muted hover:border-accent/55 hover:bg-muted/60 hover:text-accent-chrome focus-visible:ring-ring inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none sm:size-8"
              >
                <X className="size-4" aria-hidden />
              </DialogClose>
            </div>
          </div>

          <div className="mx-auto w-full max-w-3xl space-y-8 px-5 pt-7 pb-[calc(3rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-9">
            <div className="border-accent/20 bg-card/60 flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-1.5">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="border-accent/25 text-accent-chrome-muted rounded-xs border px-1.5 py-0.5 font-mono text-[11px]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
              <div className="text-accent-chrome-muted flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs tabular-nums">
                <span>
                  {labels.createdLabel} {formatDate(createdAt)}
                </span>
                <span>
                  {labels.updatedLabel} {formatDate(updatedAt)}
                </span>
              </div>
            </div>

            {hasHowItWorks ? (
              <article>{howItWorks}</article>
            ) : (
              <p className="text-muted-foreground text-sm">
                {labels.noHowItWorks}
              </p>
            )}

            {creditItems.length > 0 ? (
              <section aria-labelledby="prototype-credits-heading">
                <h2
                  id="prototype-credits-heading"
                  className="border-accent/20 text-accent-chrome mb-4 border-b pb-2 text-base font-medium tracking-tight"
                >
                  {labels.creditsHeading}
                </h2>
                <ul className="border-accent/20 bg-card/40 divide-accent/20 divide-y rounded-lg border">
                  {creditItems.map((credit) => (
                    <li
                      key={`${credit.role}:${credit.name}`}
                      className="flex flex-col gap-1.5 p-4 sm:p-5"
                    >
                      <span className="text-accent-chrome-muted font-mono text-[11px]">
                        {credit.role}
                      </span>

                      {credit.url ? (
                        <a
                          href={credit.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-accent-chrome decoration-accent/35 hover:decoration-accent focus-visible:ring-ring inline-flex w-fit items-center gap-1 rounded-xs text-sm font-medium underline underline-offset-4 transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none sm:text-[15px]"
                        >
                          <span>{credit.name}</span>
                          <ArrowUpRight
                            className="size-3.5 shrink-0 opacity-75"
                            aria-hidden
                          />
                        </a>
                      ) : (
                        <span className="text-foreground text-sm font-medium sm:text-[15px]">
                          {credit.name}
                        </span>
                      )}

                      {credit.note ? (
                        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
                          {credit.note}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </PrototypeInfoContext.Provider>
  );
}
