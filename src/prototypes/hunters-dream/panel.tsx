import { useId } from "react";
import { Button } from "@ui-sdk/react/button";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { X, Download, Play } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  defaults,
  presets,
  profiles,
  skies,
  passes,
  type Settings,
  type Metrics,
} from "./graphics";
import type { Report } from "./benchmark";
import css from "./dream.module.css";

const controls = [
  ["moon", 2, 0.05],
  ["lamps", 2, 0.05],
  ["fog", 1.5, 0.05],
  ["ao", 1, 0.05],
  ["bloom", 1, 0.05],
  ["reflection", 1.5, 0.05],
  ["foliage", 65, 1],
  ["scale", 1, 0.05],
] as const;

function PanelMeter({ stats }: { stats: Metrics }) {
  const t = useTranslations("Dream");
  const status = stats.fallback
    ? t("partial")
    : stats.loading
      ? t("streaming")
      : t("ready");
  return (
    <>
      <div className={css.meter}>
        <strong>{stats.fps.toFixed(1)} FPS</strong>
        <span>{stats.ms.toFixed(1)} ms</span>
        <span>
          {stats.width} × {stats.height}
        </span>
      </div>
      <small>
        {(stats.triangles / 1e6).toFixed(2)}M △ · {stats.calls} {t("calls")} · ≈
        {stats.memory} MiB
      </small>
      <small>{stats.adapter}</small>
      <small>
        {stats.detail} HD · {status}
        {stats.stage > 0 ? " · " + t("adaptive") + " " + stats.stage : ""}
      </small>
    </>
  );
}

function BenchmarkReport({
  report,
  running,
}: {
  report: Report | null;
  running: boolean;
}) {
  const t = useTranslations("Dream");
  if (!report || running) return null;
  if (report.webglError) {
    return (
      <small role="alert">
        {t("invalidTest")} (0x{report.webglError.toString(16)})
      </small>
    );
  }
  return (
    <div className={css.results}>
      <strong>
        {report.fps} FPS · P95 {report.p95} ms
      </strong>
      <small>
        {report.backend} · {report.width} × {report.height} ·{" "}
        {t(report.settings.original ? "original" : report.settings.preset)} ·{" "}
        {t(report.settings.original ? "moon" : report.settings.sky)}
      </small>
      {report.sections.map((section) => (
        <div key={section.name}>
          <span>{t(section.name)}</span>
          <span>{section.fps} FPS</span>
          <span>{section.p95} ms</span>
        </div>
      ))}
      <a
        href={
          "data:application/json;charset=utf-8," +
          encodeURIComponent(JSON.stringify(report, null, 2))
        }
        download="hunters-dream-benchmark.json"
      >
        <Download size={14} />
        {t("export")}
      </a>
    </div>
  );
}

function SliderControl({
  id,
  label,
  min,
  max,
  step,
  value,
  onChange,
}: {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className={css.sliderRow}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output htmlFor={id}>{value}</output>
    </div>
  );
}

export default function Panel({
  s,
  stats,
  bodyMotion,
  reduced,
  setBodyMotion,
  report,
  running,
  configure,
  close,
  run,
  unavailable,
}: {
  s: Settings;
  stats: Metrics;
  bodyMotion: boolean;
  reduced: boolean;
  setBodyMotion: (enabled: boolean) => void;
  report: Report | null;
  running: boolean;
  configure: (next: Settings) => void;
  close: () => void;
  run: (gpu?: boolean) => void;
  unavailable: boolean;
}) {
  const t = useTranslations("Dream");
  const idPrefix = useId();
  const set = (patch: Partial<Settings>) => configure({ ...s, ...patch });
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- catches Escape bubbling from interactive controls inside the panel
    <aside
      className={css.panel}
      aria-label={t("graphics")}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !running) close();
      }}
    >
      <div className={css.panelHead}>
        <h2>{t("graphics")}</h2>
        <Button onClick={close} aria-label={t("close")}>
          <X />
        </Button>
      </div>
      <PanelMeter stats={stats} />
      <div className={css.run}>
        <Button onClick={() => run()} disabled={!running && stats.loading}>
          <Play />
          {running ? t("stop") : t("runTest")}
        </Button>
        {!running && (
          <Button
            onClick={() => run(true)}
            disabled={stats.loading || unavailable}
          >
            {t(unavailable ? "gpuError" : "gpu")}
          </Button>
        )}
        {running && stats.section && <span>{t(stats.section)}</span>}
      </div>
      <BenchmarkReport report={report} running={running} />
      <fieldset className={css.walking} disabled={running}>
        <label>
          {t("bodyMotion")}
          <Switch
            aria-label={t("bodyMotion")}
            disabled={reduced}
            checked={!reduced && bodyMotion}
            onCheckedChange={setBodyMotion}
          >
            <SwitchThumb />
          </Switch>
        </label>
      </fieldset>
      <fieldset disabled={running}>
        <label>
          {t("compare")} · V
          <input
            type="checkbox"
            checked={s.original}
            onChange={() => set({ original: !s.original })}
          />
        </label>
        <fieldset disabled={s.original}>
          <label>
            {t("quality")}
            <select
              value={s.preset}
              onChange={(e) => {
                const preset = e.target.value as keyof typeof profiles;
                if (preset in profiles)
                  configure({ ...defaults(preset), sky: s.sky });
                else set({ preset: "custom" });
              }}
            >
              {presets.map((p) => (
                <option key={p} value={p}>
                  {t(p)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("state")}
            <select
              value={s.sky}
              onChange={(e) => set({ sky: e.target.value as Settings["sky"] })}
            >
              {skies.map((p) => (
                <option key={p} value={p}>
                  {t(p)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("pass")}
            <select
              value={s.pass}
              onChange={(e) =>
                set({ pass: e.target.value as Settings["pass"] })
              }
            >
              {passes.map((p) => (
                <option key={p} value={p}>
                  {t(p)}
                </option>
              ))}
            </select>
          </label>
          {(["detail", "temporal", "adaptive", "animate"] as const).map(
            (key) => (
              <label key={key}>
                {t(key)}
                <input
                  type="checkbox"
                  checked={s[key]}
                  disabled={key === "temporal" && !s.animate}
                  onChange={() => set({ [key]: !s[key], preset: "custom" })}
                />
              </label>
            ),
          )}
          <label>
            {t("shadows")}
            <select
              value={s.shadows}
              onChange={(e) =>
                set({ shadows: Number(e.target.value), preset: "custom" })
              }
            >
              {[0, 512, 1024, 2048].map((n) => (
                <option key={n} value={n}>
                  {n || t("baked")}
                </option>
              ))}
            </select>
          </label>
          {controls.map(([key, max, step]) => (
            <SliderControl
              key={key}
              id={`${idPrefix}-${key}`}
              label={t(key === "moon" ? "moonlight" : key)}
              min={key === "scale" ? 0.5 : key === "foliage" ? 6 : 0}
              max={max}
              step={step}
              value={s[key]}
              onChange={(value) => set({ [key]: value, preset: "custom" })}
            />
          ))}
        </fieldset>
      </fieldset>
    </aside>
  );
}
