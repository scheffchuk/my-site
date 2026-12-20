"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { useForm } from "@tanstack/react-form-nextjs";
import { useTranslations } from "next-intl";
import { api } from "../../../convex/_generated/api";
import useClickOutside from "@/hooks/useClickOutside";
import { AnimatePresence, m, MotionConfig } from "motion/react";
import type { SignatureRef } from "@uiw/react-signature";
import { cn } from "@/lib/utils";
import type { OptimisticEntry } from "./guestbook-entries";
import { useAction } from "convex/react";
import { Loader2 } from "lucide-react";
import {
  GuestbookFormStep,
  GuestbookSignatureStep,
  type ServerValidationErrors,
} from "./write-note-steps";

const transition = {
  type: "spring",
  bounce: 0.1,
  duration: 0.25,
} as const;

type Step = "idle" | "form" | "signature" | "success";

type WriteNoteCTAProps = {
  onEntryCreated: (entry: OptimisticEntry) => void;
};

function getRandomPosition(min: number, max: number) {
  return Math.random() * (max - min) + min;
}

function captureSignatureSvg(signature: SignatureRef | null): string | null {
  const svgEl = signature?.svg?.cloneNode(true) as SVGSVGElement | undefined;
  if (!svgEl) return null;
  const w = signature?.svg?.clientWidth;
  const h = signature?.svg?.clientHeight;
  if (!w || !h) return null;
  svgEl.removeAttribute("style");
  svgEl.setAttribute("width", `${w}px`);
  svgEl.setAttribute("height", `${h}px`);
  svgEl.setAttribute("viewBox", `0 0 ${w} ${h}`);
  return svgEl.outerHTML;
}

export function WriteNoteCTA({ onEntryCreated }: WriteNoteCTAProps) {
  const t = useTranslations("Guestbook.cta");
  const [step, setStep] = useState<Step>("idle");
  const [serverValidationErrors, setServerValidationErrors] =
    useState<ServerValidationErrors>({});
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const ref = useRef<HTMLDivElement>(null);
  const signatureRef = useRef<SignatureRef>(null);

  const moderateAndCreate = useAction(api.guestbookActions.moderateAndCreate);
  const form = useForm({
    defaultValues: {
      name: "",
      message: "",
    },
  });

  const buttonText =
    step === "form"
      ? t("next")
      : step === "signature"
        ? t("submit")
        : step === "success"
          ? t("thanks")
          : t("idleOpen");

  const translateServerError = (error?: string) => {
    if (!error) return undefined;
    switch (error) {
      case "pls fill out all fields":
        return t("errors.required");
      case "ur name is too long":
        return t("errors.nameTooLong");
      case "love ur long entry, but can u make it shorter?":
        return t("errors.messageTooLong");
      case "let's keep it clean":
        return t("errors.flagged");
      default:
        return error;
    }
  };
  const validateName = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return t("errors.required");
    if (trimmed.length > 50) return t("errors.nameTooLong");
    return undefined;
  };
  const validateMessage = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return t("errors.required");
    if (trimmed.length > 200) return t("errors.messageTooLong");
    return undefined;
  };

  useEffect(() => {
    if (step !== "success") return;
    const timer = setTimeout(() => setStep("idle"), 2000);
    return () => clearTimeout(timer);
  }, [step]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isOpen]);

  const clearServerErrors = () => setServerValidationErrors({});
  const setServerErrors = (errors?: Record<string, string[]>) => {
    setServerValidationErrors({
      name: translateServerError(errors?.name?.[0]),
      message: translateServerError(errors?.message?.[0]),
    });
  };
  const clearServerError = (field: keyof ServerValidationErrors) => {
    setServerValidationErrors((prev) => {
      if (!prev[field]) return prev;
      return { ...prev, [field]: undefined };
    });
  };
  const getTrimmedValues = () => {
    const { name, message } = form.state.values;
    return { name: name.trim(), message: message.trim() };
  };
  const openFlow = () => {
    setIsOpen(true);
    setStep("form");
  };
  const validateStep = async () => {
    const { name, message } = getTrimmedValues();
    const clientNameError = validateName(name);
    const clientMessageError = validateMessage(message);
    if (clientNameError || clientMessageError) {
      clearServerErrors();
      await Promise.all([
        form.validateField("name", "submit"),
        form.validateField("message", "submit"),
      ]);
      return false;
    }

    setLoading(true);
    try {
      const result = await moderateAndCreate({
        name,
        message,
        validateOnly: true,
      });
      if (!result.success) {
        setServerErrors(result.errors);
        return false;
      }
      clearServerErrors();
      return true;
    } finally {
      setLoading(false);
    }
  };
  const submitStep = async () => {
    setLoading(true);
    try {
      const sig = captureSignatureSvg(signatureRef.current);
      if (!sig) return;

      const localEntryId = crypto.randomUUID();
      const { name, message } = getTrimmedValues();
      const result = await moderateAndCreate({
        name,
        message,
        signature: sig,
        localEntryId,
      });

      if (!result.success) {
        setServerErrors(result.errors);
        return;
      }

      const initialX = getRandomPosition(
        100,
        typeof window !== "undefined" ? window.innerWidth - 150 : 800,
      );
      const initialY = getRandomPosition(
        100,
        typeof window !== "undefined" ? window.innerHeight - 150 : 600,
      );

      onEntryCreated({
        id: crypto.randomUUID(),
        localEntryId,
        name,
        message,
        signature: sig,
        initialX,
        initialY,
      });

      setStep("success");
      setIsOpen(false);
      clearServerErrors();
      form.reset();
      signatureRef.current?.clear?.();
    } finally {
      setLoading(false);
    }
  };
  const handleClick = async () => {
    if (loading) return;
    if (step === "success") {
      setStep("idle");
      return;
    }
    if (!isOpen) {
      openFlow();
      return;
    }
    if (step === "form") {
      const isValid = await validateStep();
      if (!isValid) return;
      setStep("signature");
      return;
    }
    if (step === "signature") {
      await submitStep();
    }
  };
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleClick();
  };

  useClickOutside(ref, () => setIsOpen(false));

  return (
    <MotionConfig transition={transition}>
      <div
        ref={ref}
        className="absolute right-4 bottom-4 z-50 w-72 max-w-[calc(100%-2rem)] sm:right-8 sm:bottom-8 sm:max-w-[calc(100%-4rem)]"
      >
        <form onSubmit={handleSubmit} aria-busy={loading}>
          <div className="border-accent/25 bg-background/95 flex max-h-[calc(100dvh-4rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] w-full flex-col overflow-hidden rounded-lg border shadow-lg backdrop-blur-sm">
            <AnimatePresence initial={false} mode="wait">
              {isOpen ? (
                <m.div
                  key="content"
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.98 }}
                  className="min-h-0 origin-bottom overflow-y-auto overscroll-contain"
                >
                  <div className="p-4">
                    {step === "form" && (
                      <GuestbookFormStep
                        form={form}
                        serverValidationErrors={serverValidationErrors}
                        validateName={validateName}
                        validateMessage={validateMessage}
                        clearServerError={clearServerError}
                        onQuickSubmit={() => void handleClick()}
                      />
                    )}
                    {step === "signature" && (
                      <GuestbookSignatureStep signatureRef={signatureRef} />
                    )}
                  </div>
                </m.div>
              ) : null}
            </AnimatePresence>

            <button
              type="submit"
              disabled={loading}
              aria-busy={loading}
              className={cn(
                "press-feedback inline-flex w-full shrink-0 items-center justify-center gap-2 px-4 py-3 text-sm font-medium",
                "hover:bg-accent/10 focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
                "disabled:opacity-70",
              )}
            >
              {loading && (
                <Loader2 className="animate-spin" size={12} aria-hidden />
              )}
              {isOpen || step === "success" ? buttonText : t("idle")}
            </button>
          </div>
        </form>
      </div>
    </MotionConfig>
  );
}
