#!/usr/bin/env node
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const refDirArg = process.argv[2];
if (!refDirArg) {
  console.error(
    "Usage: node scripts/build-nobody-engine.mjs <path-to-EddizEge-nobody-clone>",
  );
  process.exit(1);
}

const refDir = path.resolve(refDirArg);
const outDir = path.resolve("public/prototypes/nobody/engine");
mkdirSync(outDir, { recursive: true });

const viteEntry = pathToFileURL(
  path.join(refDir, "node_modules/vite/dist/node/index.js"),
).href;
const { build } = await import(viteEntry);

const normalizeId = (id) => (id ?? "").replace(/\\/g, "/");
const isCizici = (id) => normalizeId(id).endsWith("/src/cizici/cizici.ts");

function replaceExact(code, target, replacement, label) {
  const parts = code.split(target);
  if (parts.length !== 2) {
    throw new Error(
      `perfPlugin anchor mismatch for ${label}: expected 1 match, found ${parts.length - 1}`,
    );
  }
  return parts[0] + replacement + parts[1];
}

const kopruPlugin = () => ({
  name: "kopru",
  enforce: "pre",
  resolveId(id, importer) {
    if (id === "./dikis.ts" && isCizici(importer)) {
      return path.join(refDir, "src/sayfa/dikis.ts").replace(/\\/g, "/");
    }
    return null;
  },
  transform(code, id) {
    if (!isCizici(id)) return null;
    const anchor = "for (const [a, b] of L) { const n = kod.split(a)";
    let next = code;
    if (next.includes(anchor)) {
      next = next.replace(
        anchor,
        "for (let [a, b] of L) { if (!kod.includes(a)) a = a.trimStart(); const n = kod.split(a)",
      );
    }
    if (next.split("function yumusat(").length !== 2) {
      return { code: next, map: null };
    }
    return {
      code: `${next.replace("function yumusat(", "function yumusatOzgun(")}\nimport { yumusat } from '../sayfa/yumusat.ts';\n`,
      map: null,
    };
  },
});

const perfPlugin = () => ({
  name: "nobody-perf",
  enforce: "pre",
  transform(code, id) {
    const file = normalizeId(id);

    if (file.endsWith("/src/cizici/boru.ts")) {
      let next = code;
      next = replaceExact(
        next,
        `abstract class Boru {
  protected kumeler: GPUBindGroupLayout[] = []; protected duzen!: GPUPipelineLayout;
  protected constructor(protected readonly g: Gpu, readonly ad: string, protected readonly yer: Yer[], gorunur: (t: Tur) => number) {
    const n = Math.max(0, ...yer.map((y) => y.g + 1)); for (let i = 0; i < n; i++) this.kumeler.push(g.d.createBindGroupLayout({ label: \`\${ad}.\${i}\`, entries: yer.filter((y) => y.g === i).map((y) => ({ binding: y.b, visibility: gorunur(y.tur), ...y.tur })) }));
    this.duzen = g.d.createPipelineLayout({ bindGroupLayouts: this.kumeler });
  }
  bagla(p: GPUComputePassEncoder | GPURenderPassEncoder, k: Kaynaklar): void { this.kume(k).forEach((b, i) => p.setBindGroup(i, b)); }
  kume(k: Kaynaklar): GPUBindGroup[] {
    return this.kumeler.map((layout, i) => this.g.d.createBindGroup({ label: this.ad, layout, entries: this.yer.filter((y) => y.g === i).map((y) => {
      const r = k[y.ad]; if (!r) throw new Error(\`\${this.ad}: kaynak yok: \${y.ad}\`); return { binding: y.b, resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView() : r }; }) }));
  }
}`,
        `const _tvCache = new WeakMap<GPUTexture, GPUTextureView>();
const _viewOf = (t: GPUTexture): GPUTextureView => { let v = _tvCache.get(t); if (!v) { v = t.createView(); _tvCache.set(t, v); } return v; };
abstract class Boru {
  protected kumeler: GPUBindGroupLayout[] = []; protected duzen!: GPUPipelineLayout;
  private readonly _grupYer: Yer[][] = [];
  private readonly _bgCache: { deps: unknown[]; bg: GPUBindGroup }[][] = [];
  protected constructor(protected readonly g: Gpu, readonly ad: string, protected readonly yer: Yer[], gorunur: (t: Tur) => number) {
    const n = Math.max(0, ...yer.map((y) => y.g + 1));
    for (let i = 0; i < n; i++) {
      const gy = yer.filter((y) => y.g === i);
      this._grupYer.push(gy);
      this._bgCache.push([]);
      this.kumeler.push(g.d.createBindGroupLayout({ label: \`\${ad}.\${i}\`, entries: gy.map((y) => ({ binding: y.b, visibility: gorunur(y.tur), ...y.tur })) }));
    }
    this.duzen = g.d.createPipelineLayout({ bindGroupLayouts: this.kumeler });
  }
  bagla(p: GPUComputePassEncoder | GPURenderPassEncoder, k: Kaynaklar): void {
    const bgs = this.kume(k);
    for (let i = 0; i < bgs.length; i++) p.setBindGroup(i, bgs[i]);
  }
  kume(k: Kaynaklar): GPUBindGroup[] {
    const out: GPUBindGroup[] = new Array(this.kumeler.length);
    for (let i = 0; i < this.kumeler.length; i++) {
      const gy = this._grupYer[i];
      const cache = this._bgCache[i];
      const deps: unknown[] = new Array(gy.length);
      for (let j = 0; j < gy.length; j++) {
        const r = k[gy[j].ad];
        if (!r) throw new Error(\`\${this.ad}: kaynak yok: \${gy[j].ad}\`);
        deps[j] = r;
      }
      let hit: GPUBindGroup | null = null;
      for (let c = 0; c < cache.length; c++) {
        const cd = cache[c].deps;
        let same = true;
        for (let j = 0; j < deps.length; j++) { if (cd[j] !== deps[j]) { same = false; break; } }
        if (same) { hit = cache[c].bg; break; }
      }
      if (!hit) {
        hit = this.g.d.createBindGroup({
          label: this.ad,
          layout: this.kumeler[i],
          entries: gy.map((y, j) => {
            const r = deps[j] as Bag;
            return { binding: y.b, resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? _viewOf(r) : r };
          }),
        });
        if (cache.length >= 8) cache.shift();
        cache.push({ deps, bg: hit });
      }
      out[i] = hit;
    }
    return out;
  }
}`,
        "boru.ts bindGroup cache",
      );
      return { code: next, map: null };
    }

    if (file.endsWith("/src/fizik/kur.ts")) {
      let next = code;
      next = replaceExact(
        next,
        "for (let t = 0, par = ara ? 8 : EN_COK; t < tur; t += par)",
        "for (let t = 0, par = ara ? 4 : EN_COK; t < tur; t += par)",
        "fizik/kur.ts alanKur slice size",
      );
      next = replaceExact(
        next,
        "this.artik = Math.min(this.artik + dt, EN_COK * this.h);",
        "this.artik = Math.min(this.artik + dt, 6 * this.h);",
        "fizik/kur.ts adim substep cap",
      );
      next = replaceExact(
        next,
        "turSakin = 2;",
        "turSakin = 1;",
        "fizik/kur.ts turSakin",
      );
      next = replaceExact(
        next,
        "let q58: GPUBuffer | null = null, sil: ReturnType<typeof setTimeout> | undefined; const kose58 = (): GPUBuffer => { clearTimeout(sil); sil = setTimeout(() => { q58?.destroy(); q58 = null; }, 1500); if (!q58) { q58 = g.tampon(Q); koseBag = null; } return q58; };",
        "let q58: GPUBuffer | null = null; const kose58 = (): GPUBuffer => { if (!q58) { q58 = g.tampon(Q); koseBag = null; } return q58; };",
        "fizik/kur.ts resident q58",
      );
      next = replaceExact(
        next,
        "const iri = this.iri = this.sakin ? YUK.fizik : 1;",
        "const iri = this.iri = this.sakin ? Math.max(2, YUK.fizik) : 1;",
        "fizik/kur.ts iri",
      );
      next = replaceExact(
        next,
        "private get sakin(): boolean { const d = this.denetim; return YUK.fizik > 1 && this.toparlaSn <= 0 && d.sakinSn > 0.8 && !d.tut.some(Boolean) && !d.bas.some(Boolean) && !d.leke.some(Boolean) && Math.hypot(...d.ivme) <= 3; }",
        "private get sakin(): boolean { const d = this.denetim; return this.toparlaSn <= 0 && d.sakinSn > 0.8 && !d.tut.some(Boolean) && !d.bas.some(Boolean) && !d.leke.some(Boolean) && Math.hypot(...d.ivme) <= 3; }",
        "fizik/kur.ts sakin",
      );
      next = replaceExact(
        next,
        "const { g } = this, H = kat * this.h, n = Math.floor(this.artik / H + 1e-6); this.artik = Math.max(0, this.artik - n * H); if (!n) return;",
        "const { g } = this, H = kat * this.h, rawN = Math.floor(this.artik / H + 1e-6); this.artik = Math.max(0, this.artik - rawN * H); const n = Math.min(2, rawN); if (!n) return;",
        "fizik/kur.ts iriAdim cap",
      );
      next = replaceExact(
        next,
        "for (let t = 0; t < this.tur; t++) this.renkler.forEach(([, tam], r) => {",
        "const maxT = tur <= 1 ? Math.min(this.tur, 2) : this.tur; for (let t = 0; t < maxT; t++) this.renkler.forEach(([, tam], r) => {",
        "fizik/kur.ts coz maxT",
      );
      return { code: next, map: null };
    }

    if (file.endsWith("/src/giysi/ek.ts")) {
      let next = code;
      next = replaceExact(
        next,
        "const hal = { ruzgar: [0, 0, 0] as [number, number, number], nefes: 0, zaman: 0, kalan: 0, esiyor: false, dt: 1 / 60 }, ADIM = 3, TUR = 7;",
        "const hal = { ruzgar: [0, 0, 0] as [number, number, number], nefes: 0, zaman: 0, kalan: 0, esiyor: false, dt: 1 / 60, sonNefes: 0, havGor: false }, ADIM = 3, TUR = 7;",
        "giysi/ek.ts hal init",
      );
      next = replaceExact(
        next,
        "duruma(d) { if (d.ruzgar) hal.ruzgar = d.ruzgar; if (d.nefes !== undefined) hal.nefes = d.nefes; if (d.dt !== undefined) hal.dt = d.dt; if (d.esiyor !== undefined) hal.esiyor = d.esiyor; if (d.dt === undefined || d.ruzgar || d.nefes !== undefined || d.esiyor !== undefined) hal.kalan = 90; },",
        "duruma(d) { let wake = false; if (d.ruzgar) { hal.ruzgar = d.ruzgar; if (d.ruzgar[0] * d.ruzgar[0] + d.ruzgar[1] * d.ruzgar[1] + d.ruzgar[2] * d.ruzgar[2] > 1e-6) wake = true; } if (d.nefes !== undefined) { if (Math.abs(d.nefes - hal.sonNefes) > 0.08) { hal.sonNefes = d.nefes; wake = true; } hal.nefes = d.nefes; } if (d.dt !== undefined) hal.dt = d.dt; if (d.esiyor !== undefined) { if (d.esiyor || (hal.esiyor && !d.esiyor)) wake = true; hal.esiyor = d.esiyor; } if (wake) hal.kalan = 90; },",
        "giysi/ek.ts duruma sleep fix",
      );
      next = replaceExact(
        next,
        "kare(q: KareBilgi) { if (q.iz) { const [x, y, z] = q.iz.ileri, d = 180 / Math.PI; kolBak = yumusak(Math.max((Math.abs(Math.atan2(-x, -z) * d - 16) - 4) / 10, (Math.abs(Math.asin(-y) * d - 3) - 3) / 6, (q.boy[0] / q.boy[1] - 1.8) / 0.3)); kolYaz(); } if (q.yeni && k && ilk++) hal.kalan = 90;",
        "kare(q: KareBilgi) { if (q.iz) { const [x, y, z] = q.iz.ileri, d = 180 / Math.PI; kolBak = yumusak(Math.max((Math.abs(Math.atan2(-x, -z) * d - 16) - 4) / 10, (Math.abs(Math.asin(-y) * d - 3) - 3) / 6, (q.boy[0] / q.boy[1] - 1.8) / 0.3)); kolYaz(); const camD = Math.max(0.2, Math.hypot(q.iz.goz[0], q.iz.goz[1], q.iz.goz[2]) - 0.14); hal.havGor = (2000 * q.iz.tan * camD) / Math.max(1, q.boy[1]) < 0.18; } if (q.yeni && k && !ilk++) hal.kalan = 12;",
        "giysi/ek.ts kare sleep fix",
      );
      next = replaceExact(
        next,
        "if (K.hav.sik) {",
        "if (K.hav.sik && hal.havGor) {",
        "giysi/ek.ts hav zoom gate",
      );
      return { code: next, map: null };
    }

    if (file.endsWith("/src/cizici/cizici.ts")) {
      let next = code;
      next = replaceExact(
        next,
        "private g2(ad: string): GPUTextureView { return (this.k[ad] as GPUTexture).createView(); }",
        "private readonly _v2 = new WeakMap<GPUTexture, GPUTextureView>(); private g2(ad: string): GPUTextureView { const t = this.k[ad] as GPUTexture; let v = this._v2.get(t); if (!v) { v = t.createView(); this._v2.set(t, v); } return v; }",
        "cizici.ts g2 view cache",
      );
      next = replaceExact(
        next,
        "this.uvCiz(e, 'harita', 'konumH', 'normalH'); this.sigdir(e); if (ilk || this.kopruTaze)",
        "this.uvCiz(e, 'harita', 'konumH', 'normalH'); if (ilk || this.kopruTaze || this.sayac % (this.nt.uvAra ?? 1) === 0) this.sigdir(e); if (ilk || this.kopruTaze)",
        "cizici.ts lazy sigdir",
      );
      next = replaceExact(
        next,
        "const q = JSON.stringify(s.kamera);",
        "const _km = s.kamera; const q = `${_km.goz[0]},${_km.goz[1]},${_km.goz[2]},${_km.hedef[0]},${_km.hedef[1]},${_km.hedef[2]},${_km.fov},${_km.odak},${_km.diyafram}`;",
        "cizici.ts fast camera key",
      );
      return { code: next, map: null };
    }

    if (file.endsWith("/src/kil/kil.ts")) {
      let next = code;
      next = replaceExact(
        next,
        "private asil(): GPUBuffer { clearTimeout(this.asilS); this.asilS = setTimeout(() => { this.asilT?.destroy(); this.asilT = undefined; }, 1500); return (this.asilT ??= this.g.tampon(this.tam.tel as Uint32Array<ArrayBuffer>)); }",
        "private asil(): GPUBuffer { return (this.asilT ??= this.g.tampon(this.tam.tel as Uint32Array<ArrayBuffer>)); }",
        "kil.ts resident asilT",
      );
      next = replaceExact(
        next,
        "private gec(e: GPUCommandEncoder, ad: string, k: Record<number, Bag | GPUSampler>, boy: readonly number[] | GPUBuffer, G?: Record<number, Bag>, yer = 0): void {\n    const p = this.p[ad], i = this.sira++, c = e.beginComputePass({ label: `kıl ${ad}`, ...(this.zaman ? { timestampWrites: { querySet: this.zaman, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1 } } : {}) }), kume = (j: number, q: Record<number, Bag | GPUSampler>) => c.setBindGroup(j, this.g.d.createBindGroup({ layout: p.getBindGroupLayout(j), entries: Object.entries(q).map(([m, r]) => ({ binding: Number(m), resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView() : (r as GPUBindingResource) })) }));\n    c.setPipeline(p); kume(0, k); if (G) kume(1, G); if (boy instanceof GPUBuffer) c.dispatchWorkgroupsIndirect(boy, yer); else c.dispatchWorkgroups(boy[0], boy[1] ?? 1); c.end();\n  }",
        `private readonly _kv = new WeakMap<GPUTexture, GPUTextureView>();
  private readonly _kbg = new Map<string, { keys: number[]; deps: unknown[]; bg: GPUBindGroup }[]>();
  private _view(t: GPUTexture): GPUTextureView { let v = this._kv.get(t); if (!v) { v = t.createView(); this._kv.set(t, v); } return v; }
  private gec(e: GPUCommandEncoder, ad: string, k: Record<number, Bag | GPUSampler>, boy: readonly number[] | GPUBuffer, G?: Record<number, Bag>, yer = 0): void {
    const p = this.p[ad], i = this.sira++, c = e.beginComputePass({ label: \`kıl \${ad}\`, ...(this.zaman ? { timestampWrites: { querySet: this.zaman, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1 } } : {}) });
    const kume = (j: number, q: Record<number, Bag | GPUSampler>) => {
      const ck = \`\${ad}:\${j}\`;
      let list = this._kbg.get(ck);
      if (!list) { list = []; this._kbg.set(ck, list); }
      const rawEntries = Object.entries(q);
      const len = rawEntries.length;
      const keys = new Array<number>(len);
      const deps = new Array<unknown>(len);
      for (let x = 0; x < len; x++) { keys[x] = Number(rawEntries[x][0]); deps[x] = rawEntries[x][1]; }
      let hit: GPUBindGroup | null = null;
      for (let h = 0; h < list.length; h++) {
        const item = list[h];
        if (item.keys.length !== len) continue;
        let same = true;
        for (let x = 0; x < len; x++) { if (item.keys[x] !== keys[x] || item.deps[x] !== deps[x]) { same = false; break; } }
        if (same) { hit = item.bg; break; }
      }
      if (!hit) {
        hit = this.g.d.createBindGroup({
          layout: p.getBindGroupLayout(j),
          entries: keys.map((binding, x) => {
            const r = deps[x];
            return { binding, resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? this._view(r) : (r as GPUBindingResource) };
          }),
        });
        if (list.length >= 6) list.shift();
        list.push({ keys, deps, bg: hit });
      }
      c.setBindGroup(j, hit);
    };
    c.setPipeline(p); kume(0, k); if (G) kume(1, G); if (boy instanceof GPUBuffer) c.dispatchWorkgroupsIndirect(boy, yer); else c.dispatchWorkgroups(boy[0], boy[1] ?? 1); c.end();
  }`,
        "kil.ts gec bindGroup cache",
      );
      return { code: next, map: null };
    }

    if (file.endsWith("/src/kil/ek.ts")) {
      let next = code;
      next = replaceExact(
        next,
        "const golge: KilEk['golge'] = { sirasi: 'opak', ciz(e, _h, s, k) {\n    if (!nKir) return; const p = e.beginRenderPass({ label: 'kirpik gölgesi', colorAttachments: [], depthStencilAttachment: { view: (k.atlas as GPUTexture).createView(), depthLoadOp: 'load', depthStoreOp: 'store' } }); p.setPipeline(atlasP);\n    p.setBindGroup(0, g.d.createBindGroup({ layout: atlasP.getBindGroupLayout(0), entries: [s, k.kose as GPUBuffer, kil.ic.tel, kil.ic.ucgen, kirSayi, k.durus as GPUBuffer].map((buffer, binding) => ({ binding, resource: { buffer } })) })); p.draw(36, 32 * nKir); p.end();\n  } };",
        `const _ev = new WeakMap<GPUTexture, GPUTextureView>();
  const _evOf = (t: GPUTexture): GPUTextureView => { let v = _ev.get(t); if (!v) { v = t.createView(); _ev.set(t, v); } return v; };
  let _atlasBg: GPUBindGroup | null = null, _atlasDeps: unknown[] = [];
  let _geriBg: GPUBindGroup | null = null, _geriDeps: unknown[] = [];
  const golge: KilEk['golge'] = { sirasi: 'opak', ciz(e, _h, s, k) {
    if (!nKir) return; const p = e.beginRenderPass({ label: 'kirpik gölgesi', colorAttachments: [], depthStencilAttachment: { view: _evOf(k.atlas as GPUTexture), depthLoadOp: 'load', depthStoreOp: 'store' } }); p.setPipeline(atlasP);
    const deps = [s, k.kose as GPUBuffer, kil.ic.tel, kil.ic.ucgen, kirSayi, k.durus as GPUBuffer];
    if (!_atlasBg || deps.some((x, idx) => x !== _atlasDeps[idx])) { _atlasDeps = deps; _atlasBg = g.d.createBindGroup({ layout: atlasP.getBindGroupLayout(0), entries: deps.map((buffer, binding) => ({ binding, resource: { buffer } })) }); }
    p.setBindGroup(0, _atlasBg); p.draw(36, 32 * nKir); p.end();
  } };`,
        "kil/ek.ts atlas bindGroup cache",
      );
      next = replaceExact(
        next,
        "const K = kil.karolar, p = e.beginRenderPass({ colorAttachments: [{ view: renk.createView(), loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: der.createView(), depthLoadOp: 'load', depthStoreOp: 'store' } }); p.setPipeline(geri); p.setBindGroup(0, g.d.createBindGroup({ layout: geri.getBindGroupLayout(0), entries: [{ binding: 0, resource: cikis.createView() }, { binding: 1, resource: z2.createView() }, { binding: 2, resource: { buffer: K.liste } }] })); p.drawIndirect(K.dolayli, K.yer); p.end();",
        "const K = kil.karolar, p = e.beginRenderPass({ colorAttachments: [{ view: _evOf(renk), loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: _evOf(der), depthLoadOp: 'load', depthStoreOp: 'store' } }); p.setPipeline(geri); if (!_geriBg || _geriDeps[0] !== cikis || _geriDeps[1] !== z2 || _geriDeps[2] !== K.liste) { _geriDeps = [cikis, z2, K.liste]; _geriBg = g.d.createBindGroup({ layout: geri.getBindGroupLayout(0), entries: [{ binding: 0, resource: _evOf(cikis) }, { binding: 1, resource: _evOf(z2) }, { binding: 2, resource: { buffer: K.liste } }] }); } p.setBindGroup(0, _geriBg); p.drawIndirect(K.dolayli, K.yer); p.end();",
        "kil/ek.ts geri bindGroup cache",
      );
      return { code: next, map: null };
    }

    if (file.endsWith("/src/sayfa/sahne_isci.ts")) {
      let next = code;
      next = replaceExact(
        next,
        "let sahne: Sahne | null = null,",
        "let aktifGpu: Gpu | null = null, kapaliMi = false, sahne: Sahne | null = null,",
        "sahne_isci.ts aktifGpu state",
      );
      next = replaceExact(
        next,
        "if (!navigator.gpu) throw Object.assign(new Error('WebGPU yok'), { neden: 'yok' }); let g: Gpu; try { g = await Gpu.ac(); }",
        "if (!navigator.gpu) throw Object.assign(new Error('WebGPU yok'), { neden: 'yok' }); let g: Gpu; try { g = await Gpu.ac(); if (kapaliMi) { g.kapat(); return; } aktifGpu = g; }",
        "sahne_isci.ts track aktifGpu",
      );
      next = replaceExact(
        next,
        "void say('dokunma', alanlar);",
        "void say('dokunma', fizikTak);",
        "sahne_isci.ts say dokunma critical path",
      );
      next = replaceExact(
        next,
        "const hepsi = Promise.all([hazirMi.catch((e) => console.error('her yaşın deri hattı derlenmedi, yüz 58\\'de', e)), agizTak, alanlar, kilYas.catch(() => {}), yasP, aletP, yamaP, gozHatP.catch(() => {}) /* hatası aşağıda */]).then(() => Promise.race([katman, new Promise((r) => setTimeout(r, 15_000))])) /* katmanın hattı düştüyse pişmez: ötekiler hazırken en çok 15 sn */; /** gözün bir hattı düşerse kalan beklenmez: hata hemen söylenir */ const gozle = <T>(p: Promise<T>): Promise<T> => Promise.race([p, gozHatP.then(() => p)]); await gozle(ilkP); await gozle(Promise.race([hepsi, new Promise<void>((r) => setTimeout(() => { sure['süre doldu'] = 1; r(); }, Math.max(0, (1000 * m.azami || AZAMI) - performance.now())))])); an('hepsi hazır'); OKUMA.ac(); if (usulHat()) duzenKoy(sonra()); else HATSIRA.koy(null); await gozHatP; /* süre dolsa da; düşerse açılış eskisi gibi hata verir */ if (!deriVar) { /* süre doldu ya da her yaşın hattı hiç derlenmedi: 58'in kendi hatları istenir, hangisi önce gelirse yüz onunla açılır */ console.warn('her yaşın derisi hazır değil, 58\\'in kendi hattı isteniyor'); /* usulde yer az: 58'in ağır hattı araya girip bekleneni geciktirmesin, 30 sn sonra istenir */ const elli8 = async (): Promise<unknown> => { if (usulHat()) await Promise.race([hazirMi.catch(() => {}), new Promise((r) => setTimeout(r, 30_000))]); return deriVar ? undefined : c.z.tamEv(); }; await Promise.any([hazirMi, elli8()]); an('58\\'in derisi'); }\n    /* Perde arkasında: ekranda siluet sürer, kart her yaşın ve ışığın ilk karesini burada çizer (dokular, gölgeler ilk kez dolar); sonra 58'in ölçüsü zayıf kartın kademesini seçer. */\n    await soluk(); await g.bitti(0); if (!m.az) { s.bekleyen = bek; s.gozler = bek.goz; } bek.topla(); yolla({ t: 'toplan' }); an('toplan'); s.perdede = 1; const ciz = async (n: number): Promise<void> => { for (let i = 0; i < n; i++) { s.kare(1 / 60); await g.d.queue.onSubmittedWorkDone(); } }; { const q = s.yas, y0 = q?.yas ?? 58; if (q) { ARKA.gec('dur'); await q.isit((y) => kil.kil.yasla(y), 0); for (const y of [8, 24, 90]) if (y >= yasAcik[0]) { q.git(y, true); await ciz(2); } q.git(y0, true); } }\n    ARKA.gec('dur'); /* deneme kareleri temiz ölçülsün */ s.durt(true); let en = 1e9; const saat = !SIRALI && ARKA.derler && g.d.features.has('timestamp-query'); for (let i = 0; i < 5; i++) { if (saat && i === 2) { g.d.pushErrorScope('validation'); SAAT.yalniz = true; SAAT.ac(g); } const q = performance.now(); s.kare(1 / 60); await g.d.queue.onSubmittedWorkDone(); if (i > 1) { en = Math.min(en, performance.now() - q); if (en < 14) break; } } s.durt(false); sure['ilk kare ölçüsü'] = Math.round(en); if (saat) { /* hatlar derlenirken haber geç gelir (aynı kartta 16 da ölçüldü 61 de): kartın kendi saatine bakılır; olmazsa ilk pencereler düzeltir (`Kademe.derlerken`) */ const o = SAAT.oku().then(() => SAAT.alt.KARE ?? 0, () => 0), h = g.d.popErrorScope().catch(() => null), k = await o, bozuk = await h; if (bozuk) console.warn('ilk karenin kart saati okunamadı', bozuk.message); SAAT.s = null; SAAT.yalniz = false; sure['ilk karenin kart saati'] = Math.round(10 * k) / 10; if (k > 1 && !bozuk) en = Math.min(en, k); } if (s.kademe.basla(en)) s.c.z.nitelik(s.kademe.nitelik); s.perdede = 2; await ciz(4); bek.dur();",
        `const ilkAcilis = Promise.all([hazirMi.catch((e) => console.error('her yaşın deri hattı derlenmedi, yüz 58\\'de', e)), agizTak, fizikTak, gozHatP.catch(() => {})]);
    const hepsi = Promise.all([ilkAcilis, alanlar, kilYas.catch(() => {}), yasP, aletP, yamaP]).then(() => Promise.race([katman, new Promise((r) => setTimeout(r, 15_000))]));
    const gozle = <T>(p: Promise<T>): Promise<T> => Promise.race([p, gozHatP.then(() => p)]);
    await gozle(ilkP);
    await gozle(Promise.race([ilkAcilis, new Promise<void>((r) => setTimeout(() => { sure['süre doldu'] = 1; r(); }, Math.max(0, (1000 * m.azami || AZAMI) - performance.now())))]));
    if (kapaliMi) return;
    an('hepsi hazır'); OKUMA.ac(); if (usulHat()) duzenKoy(sonra()); else HATSIRA.koy(null); await gozHatP;
    if (!deriVar) { console.warn('her yaşın derisi hazır değil, 58\\'in kendi hattı isteniyor'); const elli8 = async (): Promise<unknown> => { if (usulHat()) await Promise.race([hazirMi.catch(() => {}), new Promise((r) => setTimeout(r, 30_000))]); return deriVar ? undefined : c.z.tamEv(); }; await Promise.any([hazirMi, elli8()]); an('58\\'in derisi'); }
    await soluk(); await g.bitti(0); if (kapaliMi) return; if (!m.az) { s.bekleyen = bek; s.gozler = bek.goz; } bek.topla(); yolla({ t: 'toplan' }); an('toplan'); s.perdede = 1; const ciz = async (n: number): Promise<void> => { for (let i = 0; i < n; i++) { s.kare(1 / 60); await g.d.queue.onSubmittedWorkDone(); } };
    ARKA.gec('dur'); s.durt(true); let en = 1e9; const saat = !SIRALI && ARKA.derler && g.d.features.has('timestamp-query'); for (let i = 0; i < 3; i++) { if (saat && i === 1) { g.d.pushErrorScope('validation'); SAAT.yalniz = true; SAAT.ac(g); } const q = performance.now(); s.kare(1 / 60); await g.d.queue.onSubmittedWorkDone(); if (i > 0) { en = Math.min(en, performance.now() - q); if (en < 14) break; } } s.durt(false); sure['ilk kare ölçüsü'] = Math.round(en); if (saat) { const o = SAAT.oku().then(() => SAAT.alt.KARE ?? 0, () => 0), h = g.d.popErrorScope().catch(() => null), k = await o, bozuk = await h; if (bozuk) console.warn('ilk karenin kart saati okunamadı', bozuk.message); SAAT.s = null; SAAT.yalniz = false; sure['ilk karenin kart saati'] = Math.round(10 * k) / 10; if (k > 1 && !bozuk) en = Math.min(en, k); } if (s.kademe.basla(en)) s.c.z.nitelik(s.kademe.nitelik); s.perdede = 2; await ciz(2); bek.dur();`,
        "sahne_isci.ts progressive age-58-first unlock",
      );
      next = replaceExact(
        next,
        "await hepsi; an('arka plan'); if (!SIRALI && !m.cabuk) { for (const k of ['ev', 'yas', ...(kip.hafif ? [] : ['yakin' as const])] as const) c.z.metinHazirla(k); void isikP.then(() => { arali = true; return c.z.ozelHatlar(!kip.hafif); }).then(() => { an('yakın hatlar'); yolla({ t: 'sure', sure }); }, (e) => console.warn('özel hatlar gelmedi, genel hatlar sürüyor', e)); }\n    void havuz.bitti().then(() => yolla({ t: 'hesapBitti' })); /* sayfa bunu duyunca işçileri kapatır */ yolla({ t: 'sure', sure }); await alanYaz(); return;",
        "if (!SIRALI && !m.cabuk) { for (const k of ['ev', 'yas', ...(kip.hafif ? [] : ['yakin' as const])] as const) c.z.metinHazirla(k); }\n    void Promise.allSettled([yasVeriP, gencHesapP, yamaVeriP, fizikP, agizP]).then(() => havuz.bitti()).then(() => yolla({ t: 'hesapBitti' }));\n    await hepsi; an('arka plan'); if (!SIRALI && !m.cabuk) { void isikP.then(() => { arali = true; return c.z.ozelHatlar(!kip.hafif); }).then(() => { an('yakın hatlar'); yolla({ t: 'sure', sure }); }, (e) => console.warn('özel hatlar gelmedi, genel hatlar sürüyor', e)); }\n    yolla({ t: 'sure', sure }); await alanYaz(); return;",
        "sahne_isci.ts early hesapBitti persistence",
      );
      next = replaceExact(
        next,
        "if (m.t === 'usul') { usulSon = m; usulVer(m); usulArtti?.(); return; }",
        "if ((m as { t: string }).t === 'kapat') { kapaliMi = true; if (sahne) { sahne.olu = true; sahne.gizli(true); } karanlikta?.dur(); aktifGpu?.kapat(); aktifGpu = null; (self as unknown as Worker).postMessage({ t: 'kapandi' }); return; }\n  if (m.t === 'usul') { usulSon = m; usulVer(m); usulArtti?.(); return; }",
        "sahne_isci.ts clean kapat handler",
      );
      return { code: next, map: null };
    }

    return null;
  },
});

const KEEP_WGSL_MARKER =
  /^\/\/(===|#|ONDE| \d+\)| [A-Z]{3,}_[A-Z]{3,}| Ayva tabakası: saçlı deride yok;)|^\/\*\* Bikübik/;

const sadePlugin = () => ({
  name: "sade",
  enforce: "pre",
  load(id) {
    if (!id.endsWith(".wgsl?raw")) return null;
    const filePath = id.slice(0, -4);
    if (/\/src\/giysi\//.test(filePath.replace(/\\/g, "/"))) return null;
    const cleaned = readFileSync(filePath, "utf8")
      .replace(/\r\n/g, "\n")
      .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (match) =>
        KEEP_WGSL_MARKER.test(match) ? match : match.startsWith("/*") ? " " : "",
      )
      .replace(/^[ \t]+(?![ \t]|\/\/)/gm, "")
      .replace(/[ \t]+$/gm, "")
      .replace(/\n{2,}/g, "\n");
    return `export default ${JSON.stringify(cleaned)};`;
  },
});

async function compileIife(entryRel, globalName) {
  const entry = path.join(refDir, entryRel);
  const result = await build({
    configFile: false,
    root: refDir,
    logLevel: "error",
    plugins: [kopruPlugin(), perfPlugin(), sadePlugin()],
    build: {
      write: false,
      target: "es2022",
      minify: true,
      lib: {
        entry,
        formats: ["iife"],
        name: globalName,
        fileName: "bundle",
      },
    },
  });
  const chunks = [result].flat().flatMap((item) => item.output ?? []);
  if (chunks.length !== 1 || chunks[0].type !== "chunk") {
    throw new Error(`Expected single chunk for ${entryRel}`);
  }
  return chunks[0].code;
}

const sahneCode = await compileIife("src/sayfa/sahne_isci.ts", "__nobodySahne");
const hesapCode = await compileIife("src/sayfa/hesap_isci.ts", "__nobodyHesap");
const audioCode = await compileIife("src/ses/calici.ts", "__nobodyAudio");

writeFileSync(path.join(outDir, "sahne-worker.js"), sahneCode, "utf8");
writeFileSync(path.join(outDir, "hesap-worker.js"), hesapCode, "utf8");
writeFileSync(path.join(outDir, "audio-synth.js"), audioCode, "utf8");

const hash = createHash("sha256")
  .update(hesapCode)
  .update(sahneCode)
  .update(audioCode)
  .digest("hex")
  .slice(0, 16);

const manifest = {
  version: hash,
  upstream: "https://github.com/EddizEge/nobody",
  files: {
    sceneWorker: `/prototypes/nobody/engine/sahne-worker.js?v=${hash}`,
    computeWorker: `/prototypes/nobody/engine/hesap-worker.js?v=${hash}`,
    audioSynth: `/prototypes/nobody/engine/audio-synth.js?v=${hash}`,
  },
  bytes: {
    sceneWorker: Buffer.byteLength(sahneCode, "utf8"),
    computeWorker: Buffer.byteLength(hesapCode, "utf8"),
    audioSynth: Buffer.byteLength(audioCode, "utf8"),
  },
};

writeFileSync(
  path.join(outDir, "manifest.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
  "utf8",
);

const tsManifest = `export const NOBODY_ENGINE_MANIFEST = {
  version: ${JSON.stringify(manifest.version)},
  files: {
    sceneWorker: ${JSON.stringify(manifest.files.sceneWorker)},
    computeWorker: ${JSON.stringify(manifest.files.computeWorker)},
    audioSynth: ${JSON.stringify(manifest.files.audioSynth)},
  },
} as const;
`;

writeFileSync(
  path.resolve("src/prototypes/nobody/engine-manifest.ts"),
  tsManifest,
  "utf8",
);

copyFileSync(
  path.join(refDir, "THIRD_PARTY_NOTICES.md"),
  path.resolve("public/prototypes/nobody/THIRD_PARTY_NOTICES.txt"),
);

console.log("Built nobody engine bundles:", manifest);
