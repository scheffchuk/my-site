import { DEFAULT_PRESSING_CONDITION } from "./data";
import { buildModulationMap, cutGrooves, pressRecord } from "./lathe-press";
import { synthesizePresetTracks, type RawStereoTrack } from "./synth-records";
import type { PressingCondition, SynthPresetId } from "./types";

type MasterRequest =
  | {
      t: "preset";
      id: number;
      presetId: SynthPresetId;
      fs: number;
      cond: PressingCondition;
      seed: number;
    }
  | {
      t: "tracks";
      id: number;
      tracks: RawStereoTrack[];
      fs: number;
      cond: PressingCondition;
      seed: number;
    }
  | {
      t: "repress";
      id: number;
      cond: PressingCondition;
      seed: number;
    };

let cachedSource: { tracks: RawStereoTrack[]; fs: number } | null = null;

self.onmessage = (ev: MessageEvent<MasterRequest>) => {
  const msg = ev.data;
  try {
    if (msg.t === "preset") {
      self.postMessage({ t: "status", id: msg.id, msg: "Synthesizing tracks" });
      cachedSource = {
        tracks: synthesizePresetTracks(msg.presetId, msg.fs),
        fs: msg.fs,
      };
    } else if (msg.t === "tracks") {
      cachedSource = { tracks: msg.tracks, fs: msg.fs };
    }

    if (!cachedSource) return;

    self.postMessage({
      t: "status",
      id: msg.id,
      msg: "Cutting lacquer grooves",
    });
    const rec = cutGrooves(cachedSource.tracks, cachedSource.fs, {
      maxExtra: 160e-6,
    });

    self.postMessage({ t: "status", id: msg.id, msg: "Pressing vinyl" });
    pressRecord(rec, { ...DEFAULT_PRESSING_CONDITION, ...msg.cond }, msg.seed);
    const modMap = buildModulationMap(rec);

    const wallInCopy =
      rec.wallIn.byteOffset === 0 &&
      rec.wallIn.byteLength === rec.wallIn.buffer.byteLength
        ? rec.wallIn
        : rec.wallIn.slice();
    const wallOutCopy =
      rec.wallOut.byteOffset === 0 &&
      rec.wallOut.byteLength === rec.wallOut.buffer.byteLength
        ? rec.wallOut
        : rec.wallOut.slice();
    rec.wallIn = wallInCopy;
    rec.wallOut = wallOutCopy;

    self.postMessage(
      { t: "done", id: msg.id, rec, modMap },
      {
        transfer: [wallInCopy.buffer, wallOutCopy.buffer, modMap.data.buffer],
      },
    );
  } catch (err) {
    self.postMessage({
      t: "error",
      id: msg.id,
      msg: err instanceof Error ? err.message : String(err),
    });
  }
};
