"use client";

import type { RefObject } from "react";
import Signature, { type SignatureRef } from "@uiw/react-signature";
import { useTranslations } from "next-intl";
import { Field, FieldContent, FieldError, FieldLabel } from "@/components/ui/field";
import { cn } from "@/lib/utils";

export type ServerValidationErrors = {
  name?: string;
  message?: string;
};

const inputClassName = cn(
  "w-full rounded-md border border-input bg-background px-3 py-2 text-base",
  "shadow-[rgba(0,0,0,0.06)_0px_2px_4px_0px_inset]",
  "placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
);

function getFieldError(formError: unknown, serverError?: string) {
  return (typeof formError === "string" ? formError : undefined) ?? serverError;
}

type GuestbookFormStepProps = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  form: any;
  serverValidationErrors: ServerValidationErrors;
  validateName: (value: string) => string | undefined;
  validateMessage: (value: string) => string | undefined;
  clearServerError: (field: keyof ServerValidationErrors) => void;
  onQuickSubmit: () => void;
};

export function GuestbookFormStep({
  form,
  serverValidationErrors,
  validateName,
  validateMessage,
  clearServerError,
  onQuickSubmit,
}: GuestbookFormStepProps) {
  const t = useTranslations("Guestbook.cta");

  return (
    <>
      <form.Subscribe
        selector={(state: {
          fieldMeta: {
            name?: { errors?: unknown[] };
            message?: { errors?: unknown[] };
          };
        }) => [
          state.fieldMeta.name?.errors?.[0],
          state.fieldMeta.message?.errors?.[0],
        ]}
      >
        {([nameError, messageError]: [unknown, unknown]) => (
          <p className="text-muted-foreground mb-3 text-sm">
            {(typeof nameError === "string" ? nameError : serverValidationErrors.name) ??
              (typeof messageError === "string"
                ? messageError
                : serverValidationErrors.message) ??
              t("formPrompt")}
          </p>
        )}
      </form.Subscribe>
      <div className="space-y-3">
        <form.Field
          name="name"
          validators={{
            onSubmit: () => validateName(form.state.values.name) ?? serverValidationErrors.name,
          }}
        >
          {(field: {
            state: { value: string; meta: { errors: unknown[] } };
            handleBlur: () => void;
            handleChange: (value: string) => void;
          }) => {
            const nameError = getFieldError(field.state.meta.errors[0], serverValidationErrors.name);
            return (
              <Field data-invalid={!!nameError}>
                <FieldLabel htmlFor="guestbook-created-by">{t("nameLabel")}</FieldLabel>
                <FieldContent>
                  <input
                    id="guestbook-created-by"
                    name="name"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => {
                      clearServerError("name");
                      field.handleChange(e.target.value);
                    }}
                    placeholder={t("namePlaceholder")}
                    autoComplete="name"
                    enterKeyHint="next"
                    className={cn(inputClassName, nameError && "border-destructive focus-visible:ring-destructive")}
                    aria-invalid={!!nameError}
                  />
                  <FieldError errors={nameError ? [{ message: nameError }] : undefined} />
                </FieldContent>
              </Field>
            );
          }}
        </form.Field>
        <form.Field
          name="message"
          validators={{
            onSubmit: () => validateMessage(form.state.values.message) ?? serverValidationErrors.message,
          }}
        >
          {(field: {
            state: { value: string; meta: { errors: unknown[] } };
            handleBlur: () => void;
            handleChange: (value: string) => void;
          }) => {
            const messageError = getFieldError(field.state.meta.errors[0], serverValidationErrors.message);
            return (
              <Field data-invalid={!!messageError}>
                <FieldLabel htmlFor="guestbook-entry">{t("messageLabel")}</FieldLabel>
                <FieldContent>
                  <textarea
                    id="guestbook-entry"
                    name="message"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => {
                      clearServerError("message");
                      field.handleChange(e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                        e.preventDefault();
                        onQuickSubmit();
                      }
                    }}
                    placeholder={t("messagePlaceholder")}
                    rows={3}
                    className={cn(
                      inputClassName,
                      "min-h-[80px] resize-none",
                      messageError && "border-destructive focus-visible:ring-destructive",
                    )}
                    aria-invalid={!!messageError}
                  />
                  <FieldError errors={messageError ? [{ message: messageError }] : undefined} />
                </FieldContent>
              </Field>
            );
          }}
        </form.Field>
      </div>
    </>
  );
}

type GuestbookSignatureStepProps = {
  signatureRef: RefObject<SignatureRef | null>;
};

export function GuestbookSignatureStep({ signatureRef }: GuestbookSignatureStepProps) {
  const t = useTranslations("Guestbook.cta");

  return (
    <>
      <p className="text-muted-foreground mb-3 text-sm">{t("signaturePrompt")}</p>
      <div className="space-y-2">
        <div className="relative flex h-36 w-full touch-none flex-col overflow-hidden overscroll-contain rounded-md border border-input bg-background select-none">
          <Signature
            ref={signatureRef}
            options={{
              size: 10,
              thinning: 0.25,
            }}
          />
        </div>
        <button
          type="button"
          onClick={() => signatureRef.current?.clear?.()}
          className="press-feedback text-muted-foreground hover:text-foreground text-sm"
        >
          {t("clear")}
        </button>
      </div>
    </>
  );
}
