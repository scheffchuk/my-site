import {
  closePlaybackAudioContext,
  createPlaybackAudioContext,
  setPlaybackAudioAudible,
  unlockPlaybackAudio,
} from "@/lib/audio-session.client";
import { NOBODY_ENGINE_MANIFEST } from "./engine-manifest";

interface RefDryerAudio {
  guc: number;
  uzak: number;
  yer: "bos" | "deri" | "sac" | "kumas";
  yan: number;
}

interface RefThermalAudio {
  C: number;
  titre: number;
  soluk: number;
}

export interface RefToolAudioMessage {
  t: "aletSes";
  ad: "fon" | "su" | "savur" | "damla" | "tik" | "isi" | "dis";
  guc: number;
  uzak?: number;
  yer?: "bos" | "deri" | "sac" | "kumas";
  yan?: number;
  sn?: number;
  adet?: number;
  C?: number;
  titre?: number;
  soluk?: number;
}

interface CaliciInstance {
  hazir: boolean;
  hazirla(): Generator<void>;
  ac(open: boolean): void;
  tik(): boolean;
  yas(childFactor: number): void;
  olay(name: string, strength: number): void;
  tut(grabbing: boolean, dtSec: number): void;
  fon(state: RefDryerAudio): void;
  isi(state: RefThermalAudio): void;
  su(flow: number): void;
  savur(
    strength: number,
    delaySec: number,
    surface: "deri" | "sac" | "kumas",
    pan: number,
  ): void;
  damla(count: number): void;
  dugme(): void;
}

type CaliciConstructor = new (
  ctx: BaseAudioContext,
  seed: number,
  onWake: () => void,
) => CaliciInstance;

interface WindowWithNobodyAudio extends Window {
  __nobodyAudio?: {
    Calici?: CaliciConstructor;
  };
}

const CHILD_ALLOWED_EVENTS = new Set(["takirt"]);
const AUDIO_SCRIPT_URL = NOBODY_ENGINE_MANIFEST.files.audioSynth;

let scriptPromise: Promise<CaliciConstructor | null> | null = null;

function loadCaliciClass(): Promise<CaliciConstructor | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const existing = (window as WindowWithNobodyAudio).__nobodyAudio?.Calici;
  if (existing) return Promise.resolve(existing);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<CaliciConstructor | null>((resolve) => {
    const script = document.createElement("script");
    script.src = AUDIO_SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      resolve((window as WindowWithNobodyAudio).__nobodyAudio?.Calici ?? null);
    };
    script.onerror = () => {
      scriptPromise = null;
      resolve(null);
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export class NobodyRefAudio {
  private ctx: AudioContext | null = null;
  private synth: CaliciInstance | null = null;
  private enabled = false;
  private disposed = false;
  private loading = false;
  private tickTimer: number | null = null;
  private suspendTimer: number | null = null;
  private sliceTimer: number | null = null;
  private lastGrabMs = 0;
  private childFactor = 0;
  private dryerState: RefDryerAudio = {
    guc: 0,
    uzak: 0.22,
    yer: "bos",
    yan: 0,
  };
  private thermalState: RefThermalAudio = {
    C: 21,
    titre: 0,
    soluk: 0,
  };

  setEnabled(next: boolean): void {
    if (this.disposed) return;
    this.enabled = next;
    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }

    if (next && !this.ctx && !this.loading) {
      this.loading = true;
      const ctx = createPlaybackAudioContext(
        { sampleRate: 48000 },
        { isAudible: () => this.enabled },
      );
      if (!ctx) {
        this.loading = false;
        return;
      }
      this.ctx = ctx;
      void loadCaliciClass().then((CaliciCtor) => {
        this.loading = false;
        if (this.disposed || !this.ctx) return;
        if (!CaliciCtor) {
          closePlaybackAudioContext(this.ctx);
          this.ctx = null;
          return;
        }
        const synth = new CaliciCtor(this.ctx, Date.now(), () => this.wake());
        this.synth = synth;
        synth.yas(this.childFactor);
        this.runPreparedSlices(synth.hazirla());
        if (this.enabled) {
          setPlaybackAudioAudible(this.ctx, true);
          unlockPlaybackAudio(this.ctx, true);
          synth.fon(this.dryerState);
          synth.isi(this.thermalState);
          synth.ac(true);
          this.wake();
        } else {
          setPlaybackAudioAudible(this.ctx, false);
          synth.ac(false);
          if (this.ctx.state === "running") {
            void this.ctx.suspend().catch(() => {});
          }
        }
      });
      return;
    }

    if (!this.ctx || !this.synth) return;
    setPlaybackAudioAudible(this.ctx, next);
    if (next) {
      unlockPlaybackAudio(this.ctx, true);
      this.synth.fon(this.dryerState);
      this.synth.isi(this.thermalState);
      this.synth.ac(true);
      this.wake();
    } else {
      this.stopTick();
      this.synth.ac(false);
      this.suspendTimer = window.setTimeout(() => {
        this.suspendTimer = null;
        if (!this.enabled && this.ctx && this.ctx.state === "running") {
          void this.ctx.suspend().catch(() => {});
        }
      }, 500);
    }
  }

  setHidden(hidden: boolean): void {
    if (!this.ctx || !this.enabled) return;
    if (hidden) {
      void this.ctx.suspend().catch(() => {});
    } else {
      void this.ctx.resume().catch(() => {});
    }
  }

  setAge(age: number): void {
    const t = Math.max(0, Math.min(1, (18 - age) / 2));
    this.childFactor = t * t * (3 - 2 * t);
    this.synth?.yas(this.childFactor);
  }

  emitEvent(name: string, strength: number): void {
    if (
      !this.enabled ||
      !this.synth ||
      (this.childFactor > 0 && !CHILD_ALLOWED_EVENTS.has(name))
    ) {
      return;
    }
    this.synth.olay(name, strength);
  }

  emitGrab(grabbing: boolean): void {
    const now = performance.now();
    if (this.enabled && this.synth) {
      this.synth.tut(grabbing, (now - this.lastGrabMs) / 1000);
    }
    this.lastGrabMs = now;
  }

  emitToolMessage(msg: RefToolAudioMessage): void {
    if (msg.ad === "fon") {
      this.dryerState = {
        guc: msg.guc,
        uzak: msg.uzak ?? 0.22,
        yer: msg.yer ?? "deri",
        yan: msg.yan ?? 0,
      };
      if (this.enabled) this.synth?.fon(this.dryerState);
      return;
    }
    if (msg.ad === "isi") {
      this.thermalState = {
        C: msg.C ?? 21,
        titre: msg.titre ?? 0,
        soluk: msg.soluk ?? 0,
      };
      if (this.enabled) this.synth?.isi(this.thermalState);
      return;
    }
    if (msg.ad === "su" && !msg.guc) {
      this.synth?.su(0);
      return;
    }
    if (!this.enabled || !this.synth) return;

    switch (msg.ad) {
      case "savur":
        this.synth.savur(
          msg.guc,
          msg.sn ?? 0.15,
          msg.yer === "sac" || msg.yer === "kumas" ? msg.yer : "deri",
          msg.yan ?? 0,
        );
        break;
      case "su":
        this.synth.su(msg.guc);
        break;
      case "damla":
        this.synth.damla(msg.adet ?? 1);
        break;
      case "dis":
        this.synth.olay("takirt", msg.guc);
        break;
      case "tik":
        this.synth.dugme();
        break;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.enabled = false;
    this.stopTick();
    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }
    if (this.sliceTimer !== null) {
      window.clearTimeout(this.sliceTimer);
      this.sliceTimer = null;
    }
    if (this.synth) {
      this.synth.ac(false);
      this.synth = null;
    }
    closePlaybackAudioContext(this.ctx);
    this.ctx = null;
  }

  private runPreparedSlices(gen: Generator<void>): void {
    const step = () => {
      if (this.disposed) return;
      const start = performance.now();
      while (performance.now() - start < 2) {
        if (gen.next().done) {
          this.sliceTimer = null;
          return;
        }
      }
      this.sliceTimer = window.setTimeout(step, 4);
    };
    this.sliceTimer = window.setTimeout(step, 0);
  }

  private wake(): void {
    if (this.disposed || this.tickTimer !== null || !this.enabled) return;
    this.tickTimer = window.setInterval(() => {
      if (!this.synth?.tik()) {
        this.stopTick();
      }
    }, 60);
  }

  private stopTick(): void {
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }
}
