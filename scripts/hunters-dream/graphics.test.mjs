import assert from "node:assert/strict";
import test from "node:test";
import {
  defaults,
  detectDefaultPreset,
  drawingPixelRatio,
  effectSizes,
  sceneRenderSize,
} from "../../src/prototypes/hunters-dream/graphics.ts";

test("tier budgets allow native 4K, preserve scale and cap interactive Original", () => {
  const settings = defaults("high");
  const ratio = (w, h, dpr, moving = false) =>
    drawingPixelRatio(settings, w, h, dpr, moving);
  for (const preset of ["high", "cinematic", "custom"]) {
    settings.preset = preset;
    assert.equal(ratio(3840, 2160, 1), 1);
    assert.equal(ratio(1920, 1080, 2), 2);
    assert.equal(ratio(7680, 4320, 1), Math.sqrt(8_300_000 / (7680 * 4320)));
  }
  settings.preset = "balanced";
  assert.equal(ratio(1920, 1080, 1), 1);
  assert.equal(ratio(3840, 2160, 1), Math.sqrt(2_800_000 / (3840 * 2160)));
  settings.preset = "performance";
  assert.equal(ratio(1920, 1080, 1), Math.sqrt(1_500_000 / (1920 * 1080)));
  settings.scale = 0.8;
  assert.equal(ratio(320, 640, 3), 1.6);
  // With temporal upscaling active, output canvas stays full-res while scale applies to sceneRenderSize.
  assert.equal(drawingPixelRatio(settings, 320, 640, 3, false, true), 2);
  settings.original = true;
  assert.equal(
    ratio(1920, 1080, 1, true),
    Math.sqrt(820_000 / (1920 * 1080)) * 0.8,
  );
});

test("sceneRenderSize engages TAAU on High at 4K and respects scale while staying 1:1 below 1440p or without TAA", () => {
  const high = defaults("high");
  // High at 1080p and 1440p stays 1:1 native
  assert.deepEqual(sceneRenderSize(1920, 1080, high, true), [1920, 1080]);
  assert.deepEqual(sceneRenderSize(2560, 1440, high, true), [2560, 1440]);
  // High at 4K renders 3D internally around ~4.1 MP (~70% linear) for 4K TAAU output
  const [hw, hh] = sceneRenderSize(3840, 2160, high, true);
  assert.ok(hw < 3840 && hh < 2160);
  assert.ok(hw >= 2680 && hw <= 2720);
  assert.ok(hh >= 1508 && hh <= 1530);
  assert.ok(Math.abs(hw / hh - 16 / 9) < 0.01);
  // Without TAA active, render size stays 1:1 with output
  assert.deepEqual(sceneRenderSize(3840, 2160, high, false), [3840, 2160]);

  // Cinematic stays native 4K at scale = 1, and upscales cleanly when scale < 1
  const cine = defaults("cinematic");
  assert.deepEqual(sceneRenderSize(3840, 2160, cine, true), [3840, 2160]);
  cine.scale = 0.75;
  assert.deepEqual(sceneRenderSize(3840, 2160, cine, true), [2880, 1620]);

  // Balanced at 1080p stays 1:1 at scale = 1, and upscales internally when scale < 1
  const bal = defaults("balanced");
  assert.deepEqual(sceneRenderSize(1920, 1080, bal, true), [1920, 1080]);
  bal.scale = 0.8;
  assert.deepEqual(sceneRenderSize(1920, 1080, bal, true), [1536, 864]);
});

test("AO, mist and glow preserve aspect within their individual budgets", () => {
  assert.deepEqual(effectSizes(1920, 1080, "balanced"), {
    ao: [960, 540],
    mist: [480, 270],
    glow: [480, 270],
  });
  for (const preset of ["high", "cinematic", "custom"]) {
    assert.deepEqual(effectSizes(1920, 1080, preset).mist, [960, 540]);
    assert.deepEqual(effectSizes(3840, 2160, preset), {
      ao: [1280, 720],
      mist: [960, 540],
      glow: [960, 540],
    });
  }
  assert.deepEqual(effectSizes(5120, 2160, "high"), {
    ao: [1280, 540],
    mist: [960, 405],
    glow: [960, 405],
  });
  assert.deepEqual(effectSizes(375, 813, "balanced").mist, [94, 204]);
  assert.deepEqual(effectSizes(1, 1, "performance").glow, [1, 1]);
});

const desktop = (adapter, extra = {}) =>
  detectDefaultPreset({
    adapter,
    coarsePointer: false,
    maxTextureSize: 16384,
    hdr: true,
    hardwareConcurrency: 12,
    deviceMemory: 8,
    saveData: false,
    ...extra,
  });

test("detectDefaultPreset floors touch, saveData, low-spec, non-HDR and software renderers to performance", () => {
  assert.equal(
    desktop("ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Direct3D11)", {
      coarsePointer: true,
    }),
    "performance",
  );
  assert.equal(
    desktop("ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Direct3D11)", {
      saveData: true,
    }),
    "performance",
  );
  assert.equal(
    desktop("ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Direct3D11)", {
      hdr: false,
    }),
    "performance",
  );
  assert.equal(
    desktop("ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Direct3D11)", {
      maxTextureSize: 2048,
    }),
    "performance",
  );
  assert.equal(
    desktop("ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Direct3D11)", {
      deviceMemory: 2,
    }),
    "performance",
  );
  assert.equal(
    desktop("ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Direct3D11)", {
      hardwareConcurrency: 2,
    }),
    "performance",
  );

  for (const adapter of [
    "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
    "llvmpipe (LLVM 18.1.8, 256 bits)",
    "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)",
    "ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E9B) Direct3D11 vs_5_0 ps_5_0, D3D11)",
    "Mesa Intel(R) HD Graphics 520 (SKL GT2)",
    "ANGLE (NVIDIA, NVIDIA GeForce GT 1030 Direct3D11)",
    "ANGLE (NVIDIA, NVIDIA GeForce MX350 Direct3D11)",
    "NVIDIA GeForce GTX 750 Ti/PCIe/SSE2",
    "AMD Radeon R7 240",
    "AMD Radeon RX 550",
  ]) {
    assert.equal(desktop(adapter), "performance", adapter);
  }
});

test("detectDefaultPreset assigns Apple Silicon models and masked Safari Apple GPU cleanly", () => {
  assert.equal(
    desktop(
      "ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)",
    ),
    "balanced",
  );
  assert.equal(
    desktop(
      "ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)",
    ),
    "high",
  );
  assert.equal(
    desktop(
      "ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version)",
    ),
    "high",
  );
  assert.equal(
    desktop(
      "ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)",
    ),
    "cinematic",
  );
  assert.equal(
    desktop(
      "ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Ultra, Unspecified Version)",
    ),
    "cinematic",
  );
  // Safari masks renderer to "Apple GPU"
  assert.equal(
    desktop("Apple GPU", { hardwareConcurrency: 8, deviceMemory: undefined }),
    "balanced",
  );
  assert.equal(
    desktop("Apple GPU", { hardwareConcurrency: 14, deviceMemory: undefined }),
    "high",
  );
  assert.equal(
    desktop("Apple GPU", {
      coarsePointer: true,
      hardwareConcurrency: 6,
      deviceMemory: undefined,
    }),
    "performance",
  );
});

test("detectDefaultPreset classifies NVIDIA, AMD, Intel and unknown desktop GPUs", () => {
  // Flagship desktop GPUs -> cinematic
  for (const adapter of [
    "ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 (0x00002684) Direct3D11 vs_5_0 ps_5_0, D3D11)",
    "NVIDIA GeForce RTX 5080/PCIe/SSE2",
    "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Ti SUPER Direct3D11)",
    "NVIDIA GeForce RTX 3080/PCIe/SSE2",
    "NVIDIA RTX 5000 Ada Generation",
    "AMD Radeon RX 7900 XTX (radeonsi, navi31, LLVM 18.1.8)",
    "ANGLE (AMD, AMD Radeon RX 9070 XT Direct3D11)",
    "AMD Radeon RX 6900 XT",
  ]) {
    assert.equal(desktop(adapter), "cinematic", adapter);
  }

  // Mid/high discrete & laptop flagships -> high
  for (const adapter of [
    "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Laptop GPU Direct3D11)",
    "ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Laptop GPU Direct3D11)",
    "ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Direct3D11)",
    "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Ti Direct3D11)",
    "NVIDIA GeForce RTX 2080/PCIe/SSE2",
    "NVIDIA RTX A4000",
    "NVIDIA GeForce GTX 1080 Ti",
    "AMD Radeon RX 7800 XT (radeonsi, navi32)",
    "AMD Radeon RX 6700 XT",
    "AMD Radeon RX 7900M",
    "AMD Radeon RX 5700 XT",
    "ANGLE (Intel, Intel(R) Arc(TM) B580 Graphics Direct3D11)",
    "ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11)",
  ]) {
    assert.equal(desktop(adapter), "high", adapter);
  }

  // Standard / modern integrated / entry discrete / unknown -> balanced
  for (const adapter of [
    "ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 Laptop GPU Direct3D11)",
    "ANGLE (NVIDIA, NVIDIA GeForce RTX 4050 Laptop GPU Direct3D11)",
    "ANGLE (NVIDIA, NVIDIA GeForce RTX 2060 Direct3D11)",
    "ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 SUPER Direct3D11)",
    "ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11)",
    "ANGLE (Intel, Intel(R) Arc(TM) Graphics Direct3D11)",
    "ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11)",
    "AMD Radeon 780M",
    "AMD Radeon RX 580",
    "Qualcomm(R) Adreno(TM) X1-85 GPU",
    "WebKit WebGL",
    "",
  ]) {
    assert.equal(desktop(adapter), "balanced", adapter);
  }
});

test("detectDefaultPreset caps high/cinematic to balanced on constrained memory or CPU", () => {
  assert.equal(
    desktop("NVIDIA GeForce RTX 4080", { deviceMemory: 4 }),
    "balanced",
  );
  assert.equal(
    desktop("NVIDIA GeForce RTX 4080", { hardwareConcurrency: 4 }),
    "balanced",
  );
});
