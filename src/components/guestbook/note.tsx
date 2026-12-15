"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { m } from "motion/react";

type NoteProps = {
  name: string;
  content: string;
  signature?: string;
  className?: string;
};

type ParsedPath = {
  id: string;
  d: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: string;
  fillRule?: "nonzero" | "evenodd" | "inherit";
};

type ParsedSignature = {
  viewBox: string;
  paths: ParsedPath[];
};

const SAFE_VIEWBOX_RE = /^[0-9.\-,\s]+$/;
const SAFE_PATH_D_RE = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.+\-,\s]+$/;
const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|none|currentColor|[a-zA-Z]+|rgba?\([0-9.,\s%]+\))$/;
const SAFE_NUMBER_RE = /^[0-9.]+$/;

function readAttr(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag);
  return match?.[1] ?? match?.[2];
}

function parseSignatureSvg(markup: string): ParsedSignature | null {
  const svgTagMatch = /<svg\b[^>]*>/i.exec(markup);
  if (!svgTagMatch) return null;

  const svgTag = svgTagMatch[0];
  let viewBox = readAttr(svgTag, "viewBox")?.trim();
  if (!viewBox || !SAFE_VIEWBOX_RE.test(viewBox)) {
    const w = parseFloat(readAttr(svgTag, "width") ?? "");
    const h = parseFloat(readAttr(svgTag, "height") ?? "");
    viewBox = Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 ? `0 0 ${w} ${h}` : "0 0 256 144";
  }

  const paths: ParsedPath[] = [];
  const seen = new Map<string, number>();
  const pathTagRe = /<path\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = pathTagRe.exec(markup)) !== null) {
    const tag = match[0];
    const d = readAttr(tag, "d")?.trim();
    if (!d || !SAFE_PATH_D_RE.test(d)) continue;

    const fill = readAttr(tag, "fill")?.trim();
    const stroke = readAttr(tag, "stroke")?.trim();
    const strokeWidth = readAttr(tag, "stroke-width")?.trim();
    const fillRuleRaw = readAttr(tag, "fill-rule")?.trim();
    const fillRule =
      fillRuleRaw === "nonzero" || fillRuleRaw === "evenodd" || fillRuleRaw === "inherit"
        ? fillRuleRaw
        : undefined;

    const count = (seen.get(d) ?? 0) + 1;
    seen.set(d, count);

    paths.push({
      id: `${d.slice(0, 24)}:${d.length}:${count}`,
      d,
      fill: fill && SAFE_COLOR_RE.test(fill) ? fill : undefined,
      stroke: stroke && SAFE_COLOR_RE.test(stroke) ? stroke : undefined,
      strokeWidth: strokeWidth && SAFE_NUMBER_RE.test(strokeWidth) ? strokeWidth : undefined,
      fillRule,
    });
  }

  if (paths.length === 0) return null;
  return { viewBox, paths };
}

export function Note({
  name,
  content,
  signature,
  className,
}: NoteProps) {
  const parsedSignature = useMemo(
    () => (signature ? parseSignatureSvg(signature) : null),
    [signature],
  );

  return (
    <m.div
      initial={{ opacity: 0, y: 2 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className={cn(
        "w-fit max-w-36 rounded-lg border border-black/10 bg-white px-1.5 pt-1.5 pb-2 text-neutral-900 backdrop-blur-[6px]",
        "shadow-md",
        "transition-shadow duration-300 ease-out hover:shadow-[0_4px_8px_rgba(0,0,0,0.15),0_8px_16px_rgba(0,0,0,0.15),0_16px_32px_rgba(0,0,0,0.15)]",
        className,
      )}
    >
      {parsedSignature ? (
        <div className="relative flex items-center justify-center overflow-hidden rounded-[4px] border border-black/10 bg-neutral-50">
          <svg
            viewBox={parsedSignature.viewBox}
            className="h-28 w-full fill-current"
            aria-hidden="true"
          >
            {parsedSignature.paths.map((path) => (
              <path
                key={path.id}
                d={path.d}
                fill={path.fill}
                stroke={path.stroke}
                strokeWidth={path.strokeWidth}
                fillRule={path.fillRule}
              />
            ))}
          </svg>
        </div>
      ) : null}
      <div className="mt-1.5 w-full wrap-break-word">
        <span className="mr-1 text-sm font-semibold text-neutral-500">{name}</span>
        <div className="text-sm font-medium leading-tight">{content}</div>
      </div>
    </m.div>
  );
}
