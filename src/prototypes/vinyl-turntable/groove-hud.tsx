"use client";

import { useEffect, useRef } from "react";
import { TAU } from "./data";
import type { TurntableTelemetry } from "./types";
import styles from "./vinyl-turntable.module.css";

interface GrooveHudProps {
  visible: boolean;
  telemetry: TurntableTelemetry | null;
  grooveView: Float32Array | null;
  isLight: boolean;
}

const SCOPE_ROWS = 5;
const SCOPE_COLS = 160;

export function GrooveHud({
  visible,
  telemetry,
  grooveView,
  isLight,
}: GrooveHudProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const scaleY = h / 2 / 95e-6;

    ctx.fillStyle = isLight ? "#e6e4de" : "#1c1c20";
    ctx.fillRect(0, 0, w, h);

    if (!grooveView) return;

    const toX = (c: number) => (c / (SCOPE_COLS - 1)) * w;
    const toY = (m: number) => h / 2 - m * scaleY;

    const fillPath = new Path2D();
    const edgePath = new Path2D();
    for (let g = 0; g < SCOPE_ROWS; g++) {
      for (let c = 0; c + 1 < SCOPE_COLS; c++) {
        const o = (g * SCOPE_COLS + c) * 2;
        const a0 = grooveView[o]!;
        const b0 = grooveView[o + 1]!;
        const a1 = grooveView[o + 2]!;
        const b1 = grooveView[o + 3]!;
        if (
          Number.isNaN(a0) ||
          Number.isNaN(a1) ||
          toY(a0) > 2 * h ||
          toY(b0) < -h
        ) {
          continue;
        }
        const x0 = toX(c);
        const x1 = toX(c + 1);
        fillPath.moveTo(x0, toY(a0));
        fillPath.lineTo(x1 + 0.5, toY(a1));
        fillPath.lineTo(x1 + 0.5, toY(b1));
        fillPath.lineTo(x0, toY(b0));
        fillPath.closePath();

        edgePath.moveTo(x0, toY(a0));
        edgePath.lineTo(x1, toY(a1));
        edgePath.moveTo(x0, toY(b0));
        edgePath.lineTo(x1, toY(b1));
      }
    }

    ctx.fillStyle = isLight ? "#d1cec6" : "#060607";
    ctx.fill(fillPath);

    ctx.strokeStyle = isLight ? "#4d4a44" : "#b9b2a6";
    ctx.lineWidth = 1.5;
    ctx.stroke(edgePath);

    const xg = grooveView[SCOPE_ROWS * SCOPE_COLS * 2] ?? 0;
    const hc = grooveView[SCOPE_ROWS * SCOPE_COLS * 2 + 1] ?? 1;
    const seated = hc < 40e-6;

    ctx.strokeStyle = isLight
      ? "rgba(217,119,6,0.45)"
      : "rgba(255,180,84,0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.stroke();

    ctx.fillStyle = seated
      ? isLight
        ? "#d97706"
        : "#ffb454"
      : isLight
        ? "rgba(217,119,6,0.3)"
        : "rgba(255,180,84,0.25)";
    ctx.beginPath();
    ctx.arc(
      w / 2,
      toY(Number.isNaN(xg) ? 0 : xg),
      Math.max(5, 13e-6 * scaleY),
      0,
      TAU,
    );
    ctx.fill();
  }, [grooveView, isLight]);

  const rpmText = telemetry
    ? `${((telemetry.wp * 60) / TAU).toFixed(2)} rpm`
    : "-";
  const grooveSpeed = telemetry
    ? `${(telemetry.vg * 100).toFixed(1)} cm/s`
    : "-";
  const radiusText = telemetry ? `${(telemetry.r * 1000).toFixed(1)} mm` : "-";
  const trackErr = telemetry
    ? `${((Math.asin(Math.max(-1, Math.min(1, telemetry.err))) * 180) / Math.PI).toFixed(2)}°`
    : "-";
  const leftForce = telemetry ? `${(telemetry.nIn * 1000).toFixed(1)} mN` : "-";
  const rightForce = telemetry
    ? `${(telemetry.nOut * 1000).toFixed(1)} mN`
    : "-";
  const mistrack = telemetry ? `${(telemetry.loss * 100).toFixed(0)} %` : "-";
  const stylusHeight = telemetry
    ? telemetry.hc > 1e-4
      ? `${(telemetry.hc * 1000).toFixed(1)} mm`
      : `${(telemetry.hc * 1e6).toFixed(1)} µm`
    : "-";
  const cantilever = telemetry
    ? `${(telemetry.xi * 1e6).toFixed(0)}/${(telemetry.ze * 1e6).toFixed(0)} µm`
    : "-";
  const dspLoad =
    telemetry && telemetry.load != null
      ? `${(telemetry.load * 100).toFixed(0)} %`
      : "-";

  return (
    <section
      aria-label="Groove microscope telemetry"
      aria-hidden={!visible}
      className={styles.hud}
      data-visible={visible ? "true" : "false"}
    >
      <canvas
        ref={canvasRef}
        width={540}
        height={124}
        className={styles.scope}
        title="Groove walls passing under the diamond stylus"
      />
      <div className={styles.stats}>
        <div className={styles.statRow}>
          <span>speed</span>
          <b>{rpmText}</b>
        </div>
        <div className={styles.statRow}>
          <span>groove</span>
          <b>{grooveSpeed}</b>
        </div>
        <div className={styles.statRow}>
          <span>radius</span>
          <b>{radiusText}</b>
        </div>
        <div className={styles.statRow}>
          <span>tracking err</span>
          <b>{trackErr}</b>
        </div>
        <div className={styles.statRow}>
          <span>left wall</span>
          <b>{leftForce}</b>
        </div>
        <div className={styles.statRow}>
          <span>right wall</span>
          <b>{rightForce}</b>
        </div>
        <div className={styles.statRow}>
          <span>mistracking</span>
          <b>{mistrack}</b>
        </div>
        <div className={styles.statRow}>
          <span>stylus z</span>
          <b>{stylusHeight}</b>
        </div>
        <div className={styles.statRow}>
          <span>cantilever</span>
          <b>{cantilever}</b>
        </div>
        <div className={styles.statRow}>
          <span>DSP load</span>
          <b>{dspLoad}</b>
        </div>
      </div>
    </section>
  );
}
