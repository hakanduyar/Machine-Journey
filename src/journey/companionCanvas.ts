import {
  CADENCE, REDUCED_T, STATUSES, TRANSCRIPT, activityAt, counterAt, eventAt, eventsBetween, feedParams, noiseAt, spectrumAt, unit, envelopeAt, fileNumber, lossAt, phaseOf, statusStep, transcriptReveal,
  transcriptStep, trendAt, waveAt, type CityFacts, type FeedParams, type Recipe, type Role,
} from './companions';

/** Fixed texture size of every companion canvas; content is drawn in the panel's own aspect and scaled to it (no distortion). */
export const CANVAS_W = 768;
export const CANVAS_H = 384;
const PX = 60; // logical px per world unit
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const INK = '#e9f0f2'; const DIM = '#8fa5ad'; const LINE = 'rgba(233,240,242,0.55)'; const RED = '#d8403a'; const CYAN = 'rgba(140,210,225,0.95)';
const PAPER = '#ebe7da'; const PAPER_INK = '#1b2226'; const PAPER_DIM = '#5b6468';

export interface CompanionDraw {
  /** Seconds on the shared animation clock (frozen composition when `reduced`). */
  time: number; reduced: boolean;
  city: CityFacts; cityId: string | null; slot: number; feedLabel: string;
  /** Stable feed identity (production always passes it); seeds every recipe / profile, unlike the generic display label. */
  feedId?: string;
  portraitIdx: number; portraits: HTMLImageElement | null;
}

type Ctx = CanvasRenderingContext2D;
const font = (c: Ctx, px: number, weight = '') => { c.font = `${weight}${px}px ${MONO}`; };
/** Text that shrinks (to 55 %) rather than overflow `maxW`. */
function put(c: Ctx, s: string, x: number, y: number, size: number, color: string, maxW: number, weight = '') {
  let sz = size; font(c, sz, weight);
  while (sz > size * 0.55 && c.measureText(s).width > maxW) { sz -= 1; font(c, sz, weight); }
  c.fillStyle = color; c.fillText(s, x, y);
}
/** Main heading with ONE small honest tag beside it (the heading dominates; provenance stays visible but quiet). */
function head(c: Ctx, title: string, tag: string, x: number, y: number, size: number, maxW: number, paper = false) {
  put(c, title, x, y, size, paper ? PAPER_INK : INK, maxW * (tag ? 0.62 : 0.9), '600 '); if (!tag) return;
  const w = c.measureText(title).width;
  put(c, tag, x + w + size * 0.7, y, size * 0.5, paper ? PAPER_DIM : DIM, Math.max(10, maxW - w - size * 0.7));
}
function backing(c: Ctx, W: number, H: number, paper = false) {
  c.fillStyle = paper ? PAPER : 'rgba(4,8,11,0.98)'; c.fillRect(0, 0, W, H); // opaque compact backing
  c.strokeStyle = paper ? 'rgba(27,34,38,0.7)' : LINE; c.lineWidth = 2; c.strokeRect(1, 1, W - 2, H - 2);
}
/** Subdued white corner brackets (reference style guidance); no target glyph, no red marker. */
function brackets(c: Ctx, x: number, y: number, w: number, h: number, len: number) {
  c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 2.5; c.beginPath();
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]] as const) {
    c.moveTo(cx + sx * len, cy); c.lineTo(cx, cy); c.lineTo(cx, cy + sy * len);
  }
  c.stroke();
}
const demo = (c: Ctx, W: number, size: number, paper = false) => {
  font(c, size); const tw = c.measureText('DEMO').width;
  c.strokeStyle = paper ? PAPER_DIM : LINE; c.lineWidth = 1.5; c.strokeRect(W - tw - size * 1.1, size * 0.5, tw + size * 0.7, size * 1.3);
  c.fillStyle = paper ? PAPER_DIM : DIM; c.fillText('DEMO', W - tw - size * 0.75, size * 1.45);
};
const tri = (x: number) => { const f = x - Math.floor(x); return f < 0.5 ? f * 2 : 2 - f * 2; };
const mmss = (s: number) => `${String(Math.floor(s / 60) % 100).padStart(2, '0')}:${String(Math.floor(s) % 60).padStart(2, '0')}`;

const PAINT: Record<Role, (c: Ctx, W: number, H: number, d: CompanionDraw, t: number) => void> = {
  portrait(c, W, H, d, t) {
    // ABSTRACT PROFILE: seeded irregular node fingerprint + scan; no face, no identity (feed-seeded via feedParams)
    backing(c, W, H);
    const p = feedParams(d.feedId, d.cityId, d.slot); const tt = t + p.phase;
    const pad = W * 0.06; const ph = H * 0.76; const pw = W - pad * 2;
    c.fillStyle = '#0d1418'; c.fillRect(pad, pad, pw, ph);
    const sheet = d.portraits;
    if (sheet?.complete && sheet.naturalWidth > 0 && sheet.naturalHeight > 0) {
      // Authored fictional adults, never identities inferred from the camera. Preserve each column's aspect.
      const sw = sheet.naturalWidth / 3; const sh = sheet.naturalHeight;
      const scale = Math.min(pw / sw, ph / sh); const dw = sw * scale; const dh = sh * scale;
      const x = pad + (pw - dw) / 2; const y = pad + (ph - dh) / 2;
      c.drawImage(sheet, (p.seed % 3) * sw, 0, sw, sh, x, y, dw, dh);
      brackets(c, x, y, dw, dh, Math.min(dw, dh) * 0.12);
      const fs = Math.min(H * 0.052, W * 0.075);
      put(c, 'FICTIONAL PROFILE', pad, pad + ph + fs * 1.45, fs, INK, pw, '600 ');
      put(c, d.feedLabel, pad, pad + ph + fs * 2.6, fs * 0.8, DIM, pw * 0.7);
      demo(c, W, fs * 0.8);
      return;
    }
    const n = 14 + Math.floor(p.a * 10); const sy = tri(tt / (4 + p.b * 3));
    const pts = Array.from({ length: n }, (_, i) => ({
      x: pad + pw * (0.08 + 0.84 * (unit(p.seed, i * 2) * 0.8 + 0.2 * noiseAt(p.seed + i, tt * 0.25))),
      y: pad + ph * (0.08 + 0.84 * (unit(p.seed, i * 2 + 1) * 0.8 + 0.2 * noiseAt(p.seed + i + 99, tt * 0.22))),
    }));
    c.lineWidth = 1;
    pts.forEach((a, i) => {
      const near = pts.map((b, j) => ({ j, d: j === i ? 1e9 : Math.hypot(a.x - b.x, a.y - b.y) })).sort((u, v) => u.d - v.d).slice(0, 2);
      near.forEach(({ j }) => { const b = pts[j]; c.strokeStyle = j % 3 === 0 ? 'rgba(233,240,242,0.55)' : 'rgba(140,210,225,0.28)'; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, a.y); c.lineTo(b.x, b.y); c.stroke(); });
    });
    pts.forEach((a, i) => { const lit = Math.max(0, 1 - Math.abs((a.y - pad) / ph - sy) * 8); const r = 2 + 3 * unit(p.seed, i + 40) + 3 * lit; c.fillStyle = lit > 0.3 ? INK : CYAN; c.fillRect(a.x - r / 2, a.y - r / 2, r, r); });
    c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 2; c.beginPath(); c.moveTo(pad, pad + sy * ph); c.lineTo(pad + pw, pad + sy * ph); c.stroke();
    c.fillStyle = RED; c.fillRect(pad, pad + ph - 3, pw * (0.2 + 0.5 * p.c), 3);
    brackets(c, pad, pad, pw, ph, Math.min(pw, ph) * 0.12);
    const fs = Math.min(H * 0.052, W * 0.075);
    put(c, `PROFILE P-${fileNumber(d.cityId, d.slot)}`, pad, pad + ph + fs * 1.45, fs, INK, pw, '600 ');
    put(c, d.feedLabel, pad, pad + ph + fs * 2.6, fs * 0.8, DIM, pw * 0.7); demo(c, W, fs * 0.8);
  },
  dossier(c, W, H, d, t) {
    backing(c, W, H);
    const x = W * 0.06; const fs = Math.min(H * 0.078, W * 0.056); const ph = phaseOf(d.cityId, d.slot, 'dossier');
    head(c, 'RECORD', '', x, H * 0.14, fs * 1.3, W * 0.66);
    demo(c, W, fs * 0.8);
    c.strokeStyle = LINE; c.lineWidth = 1; c.beginPath(); c.moveTo(x, H * 0.2); c.lineTo(W - x, H * 0.2); c.stroke();
    const status = STATUSES[statusStep(t + ph) % STATUSES.length];
    const rows: [string, string][] = [['FILE', `F-${fileNumber(d.cityId, d.slot)}`], ['CITY', d.city.name], ['SOURCE', d.city.source], ['FEED', d.feedLabel]];
    rows.forEach(([k, v], i) => { const y = H * (0.31 + i * 0.12); put(c, k, x, y, fs * 0.82, DIM, W * 0.24); put(c, v, x + W * 0.26, y, fs, INK, W * 0.66); });
    const ys = H * 0.79; put(c, 'STATUS', x, ys, fs * 0.82, DIM, W * 0.24);
    const warn = status === 'ON HOLD';
    c.strokeStyle = warn ? RED : LINE; c.lineWidth = 1.5; c.strokeRect(x + W * 0.25, ys - fs * 1.05, W * 0.38, fs * 1.5);
    put(c, status, x + W * 0.28, ys, fs * 0.95, warn ? RED : INK, W * 0.33, '600 ');
    put(c, `T+${mmss(counterAt(t + ph, 0, CADENCE.counter))}`, x + W * 0.68, ys, fs * 0.9, DIM, W * 0.27);
    // thin simulated envelope: a second, calmer channel
    const by = H * 0.92; c.strokeStyle = CYAN; c.lineWidth = 1.4; c.beginPath();
    for (let i = 0; i <= 40; i++) { const u = i / 40; const y = by - waveAt(u, t, ph) * H * 0.035; if (i === 0) c.moveTo(x + u * (W - 2 * x), y); else c.lineTo(x + u * (W - 2 * x), y); }
    c.stroke();
  },
  wave(c, W, H, d, t) {
    backing(c, W, H);
    const x = W * 0.03; const fs = H * 0.13; const ph = phaseOf(d.cityId, d.slot, 'wave');
    const lost = lossAt(t); // one coordinated dropout event on the shared clock (not per-card blinking); 0 in the reduced composition
    head(c, 'SIGNAL', '', x, H * 0.2, fs * 1.1, W * 0.66);
    demo(c, W, fs * 0.8);
    const y0 = H * 0.3; const y1 = H * 0.78; const mid = (y0 + y1) / 2;
    c.strokeStyle = 'rgba(233,240,242,0.14)'; c.lineWidth = 1;
    for (let i = 0; i <= 10; i++) { c.beginPath(); c.moveTo(x + ((W - 2 * x) * i) / 10, y0); c.lineTo(x + ((W - 2 * x) * i) / 10, y1); c.stroke(); }
    c.beginPath(); c.moveTo(x, mid); c.lineTo(W - x, mid); c.stroke();
    c.strokeStyle = lost > 0.5 ? RED : CYAN; c.lineWidth = 2.2; c.beginPath();
    for (let i = 0; i <= 160; i++) { const u = i / 160; const y = mid - waveAt(u, t, ph) * (y1 - y0) * 0.5; if (i === 0) c.moveTo(x + u * (W - 2 * x), y); else c.lineTo(x + u * (W - 2 * x), y); }
    c.stroke();
    const ev = lost > 0.5 ? 'SIGNAL LOST' : 'LEVEL OK';
    c.strokeStyle = lost > 0.5 ? RED : LINE; c.lineWidth = 1.5; c.strokeRect(x, H * 0.82, W * 0.3, H * 0.15);
    put(c, ev, x + W * 0.02, H * 0.935, H * 0.115, lost > 0.5 ? RED : INK, W * 0.26, '600 ');
    put(c, `ENV ${Math.round(envelopeAt(t, ph) * 100)}%`, W * 0.4, H * 0.935, H * 0.115, DIM, W * 0.25);
    put(c, `CH 0${1 + (d.slot % 4)}`, W * 0.7, H * 0.935, H * 0.115, DIM, W * 0.27);
  },
  transcript(c, W, H, d, t) {
    backing(c, W, H);
    const x = W * 0.04; const fs = H * 0.115; const ph = phaseOf(d.cityId, d.slot, 'transcript');
    const step = transcriptStep(t + ph); const reveal = transcriptReveal(t + ph);
    head(c, 'TRANSCRIPT', '', x, H * 0.18, fs * 1.05, W * 0.74);
    demo(c, W, fs * 0.7);
    c.strokeStyle = LINE; c.lineWidth = 1; c.beginPath(); c.moveTo(x, H * 0.26); c.lineTo(W - x, H * 0.26); c.stroke();
    for (let k = 2; k >= 0; k--) {
      const n = step - k; if (n < 0) continue;
      const line = TRANSCRIPT[(n + d.slot) % TRANSCRIPT.length];
      const cur = k === 0; const shown = cur ? line.slice(0, Math.max(1, Math.ceil(line.length * reveal))) : line;
      put(c, `[${mmss(n * CADENCE.transcript)}] ${shown}`, x, H * (0.46 + (2 - k) * 0.19), fs, cur ? INK : DIM, W * 0.92);
    }
  },
  paper(c, W, H, d, t) {
    backing(c, W, H, true);
    const x = W * 0.08; const fs = Math.min(H * 0.055, W * 0.085);
    put(c, 'RECORD', x, H * 0.11, fs * 1.4, PAPER_INK, W * 0.84, '600 ');
    c.strokeStyle = 'rgba(27,34,38,0.55)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, H * 0.2); c.lineTo(W - x, H * 0.2); c.stroke();
    const rows: [string, string][] = [['PLACE', d.city.name], ['COUNTRY', d.city.country], ['REF', `R-${fileNumber(d.cityId, d.slot + 3)}`], ['SECTION', `${'ABCDEF'[d.slot % 6]}-${2 + (d.slot * 3) % 7}`], ['SOURCE', d.city.source], ['FEED', d.feedLabel]];
    rows.forEach(([k, v], i) => {
      const y = H * (0.28 + i * 0.1);
      put(c, k, x, y, fs * 0.78, PAPER_DIM, W * 0.3); put(c, v, x, y + fs * 1.15, fs, PAPER_INK, W * 0.84);
      c.strokeStyle = 'rgba(27,34,38,0.18)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y + fs * 1.5); c.lineTo(W - x, y + fs * 1.5); c.stroke();
    });
    c.strokeStyle = RED; c.lineWidth = 2; c.strokeRect(x, H * 0.9, W * 0.5, H * 0.065);
    put(c, 'DEMO', x + W * 0.03, H * 0.945, fs * 0.8, RED, W * 0.44, '600 ');
    void t;
  },
  trend(c, W, H, d, t) {
    backing(c, W, H);
    const x = W * 0.08; const fs = Math.min(H * 0.075, W * 0.085); const ph = phaseOf(d.cityId, d.slot, 'trend');
    put(c, 'TREND', x, H * 0.12, fs * 1.15, INK, W * 0.84, '600 ');
    put(c, 'DEMO', x, H * 0.19, fs * 0.7, DIM, W * 0.84);
    const px = x; const pw = W - 2 * x; const y0 = H * 0.26; const y1 = H * 0.66;
    c.strokeStyle = 'rgba(233,240,242,0.14)'; c.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(px, y0 + ((y1 - y0) * i) / 4); c.lineTo(px + pw, y0 + ((y1 - y0) * i) / 4); c.stroke(); }
    c.strokeStyle = CYAN; c.lineWidth = 2.2; c.beginPath();
    for (let i = 0; i <= 60; i++) { const u = i / 60; const y = y1 - trendAt(u, t + ph) * (y1 - y0); if (i === 0) c.moveTo(px + u * pw, y); else c.lineTo(px + u * pw, y); }
    c.stroke();
    const n = counterAt(t + ph, 400 + (fileNumber(d.cityId, d.slot) % 300), CADENCE.entries);
    put(c, 'ENTRIES', x, H * 0.78, fs * 0.8, DIM, W * 0.84);
    put(c, String(n).padStart(4, '0'), x, H * 0.92, fs * 2.1, INK, W * 0.84, '600 ');
  },
};

// ---------------------------------------------------------------- per-feed recipes: every signal / event here is simulated (the single DEMO badge says so)
type RPaint = (c: Ctx, W: number, H: number, d: CompanionDraw, t: number, p: FeedParams) => void;
const FAINT = 'rgba(233,240,242,0.14)';
const FILL = (a: number) => `rgba(140,210,225,${a.toFixed(3)})`;
/** Shared frame: heading + honest tag + DEMO box + thin rule + footer; returns the content box. */
function frame(c: Ctx, W: number, H: number, title: string, _tag: string, foot: string) {
  backing(c, W, H); const fs = Math.min(H * 0.1, W * 0.06); const x = W * 0.04;
  head(c, title, '', x, H * 0.16, fs * 1.1, W * 0.74); demo(c, W, fs * 0.75);
  c.strokeStyle = LINE; c.lineWidth = 1; c.beginPath(); c.moveTo(x, H * 0.21); c.lineTo(W - x, H * 0.21); c.stroke();
  put(c, foot, x, H * 0.965, fs * 0.7, DIM, W * 0.92);
  return { x, y: H * 0.27, w: W - 2 * x, h: H * 0.62, fs };
}
/** n unequal column ranges covering 0..1 (fine photo-node / data column rhythm). */
const cuts = (seed: number, n: number) => {
  const w = Array.from({ length: n }, (_, i) => 0.55 + unit(seed, i)); const s = w.reduce((a, b) => a + b, 0); let acc = 0;
  return w.map((v): [number, number] => { const r: [number, number] = [acc / s, (acc + v) / s]; acc += v; return r; });
};
const vline = (c: Ctx, x: number, y0: number, y1: number, w: number) => { c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = w; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke(); };

const RECIPE_PAINT: Record<Exclude<Recipe, 'classic'>, readonly [RPaint, RPaint]> = {
  // camera telemetry: unequal zone grid under a sweeping scan bar / drifting bracketed zones + counters
  scan: [
    (c, W, H, d, t, p) => {
      const f = frame(c, W, H, 'CAMERA GRID', '', `${d.feedLabel} · ${d.city.name}`);
      const cols = cuts(p.seed, 6 + Math.floor(p.a * 5)); const rows = 3 + Math.floor(p.b * 3); const tt = t + p.phase;
      const sx = tri(tt / (5 + p.c * 4)); const flag = Math.floor(unit(p.seed, Math.floor(tt / 3.4) + 70) * cols.length * rows);
      cols.forEach(([a0, a1], ci) => {
        for (let r = 0; r < rows; r++) {
          const lvl = noiseAt(p.seed + r * 17 + ci * 3, tt * 0.5) * 0.5 + Math.max(0, 1 - Math.abs((a0 + a1) / 2 - sx) * 5) * 0.5;
          const x = f.x + a0 * f.w + 2; const w = (a1 - a0) * f.w - 4; const y = f.y + (r * f.h) / rows + 2; const h = f.h / rows - 4;
          c.fillStyle = FILL(0.04 + 0.4 * lvl); c.fillRect(x, y, w, h); c.strokeStyle = FAINT; c.lineWidth = 1; c.strokeRect(x, y, w, h);
          if (ci * rows + r === flag) { c.strokeStyle = RED; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y + h); c.lineTo(x + w, y + h); c.stroke(); }
        }
      });
      vline(c, f.x + sx * f.w, f.y - 4, f.y + f.h + 4, 2);
    },
    (c, W, H, d, t, p) => {
      // Catalog facts, not measurements inferred from the video. A paper record contrasts with the scan grid.
      backing(c, W, H, true); const x = W * 0.055; const fs = Math.min(H * 0.085, W * 0.055);
      head(c, 'CAMERA RECORD', '', x, H * 0.16, fs * 1.1, W * 0.78, true); demo(c, W, fs * 0.75, true);
      const rows: [string, string][] = [['CITY', d.city.name], ['COUNTRY', d.city.country], ['COLLECTION', d.city.source], ['RECORD', d.feedId ?? d.feedLabel]];
      const rh = H * 0.175;
      rows.forEach(([label, value], i) => {
        const y = H * 0.27 + i * rh;
        put(c, label, x, y, fs * 0.58, PAPER_DIM, W * 0.88);
        put(c, value, x, y + fs * 1.18, fs * 0.84, PAPER_INK, W * 0.88, '600 ');
        c.strokeStyle = 'rgba(27,34,38,0.18)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y + rh * 0.78); c.lineTo(W - x, y + rh * 0.78); c.stroke();
      });
      c.fillStyle = PAPER_DIM; c.fillRect(x, H * 0.965, (W - 2 * x) * tri((t + p.phase) / 9), 2);

    },
  ],
  // synthetic spectrum bars with peak hold / scrolling waterfall (generated, never recorded audio)
  spectrum: [
    (c, W, H, d, t, p) => {
      const f = frame(c, W, H, 'SPECTRUM', '', `SIGNAL · ${d.city.name}`); const n = 20 + Math.floor(p.a * 20); const tt = t + p.phase; const bw = f.w / n;
      for (let k = 0; k < n; k++) {
        const v = spectrumAt(p.seed, k, n, tt); let pk = v; for (let j = 1; j <= 8; j++) pk = Math.max(pk, spectrumAt(p.seed, k, n, tt - j * 0.12) - j * 0.012);
        const x = f.x + k * bw + 1; const bwi = Math.max(1, bw - 2);
        c.fillStyle = FILL(0.25 + 0.6 * v); c.fillRect(x, f.y + f.h - v * f.h, bwi, v * f.h);
        c.fillStyle = INK; c.fillRect(x, f.y + f.h - pk * f.h - 2, bwi, 2);
        if (v > 0.88) { c.fillStyle = RED; c.fillRect(x, f.y + f.h, bwi, 3); }
      }
      c.strokeStyle = FAINT; c.lineWidth = 1; c.beginPath(); c.moveTo(f.x, f.y + f.h); c.lineTo(f.x + f.w, f.y + f.h); c.stroke();
    },
    (c, W, H, d, t, p) => {
      const f = frame(c, W, H, 'WATERFALL', '', `${d.feedLabel} · ${d.city.name}`); const cn = 30; const rn = 6 + Math.floor(p.b * 5); const step = 0.25; const tt = t + p.phase;
      const off = (tt / step) % 1; const cw = f.w / cn; const rh = f.h / rn;
      for (let j = 0; j <= cn; j++) for (let r = 0; r < rn; r++) {
        const ts = (Math.floor(tt / step) - (cn - j)) * step; const v = Math.round(spectrumAt(p.seed + 3, r, rn, ts) * 3) / 3;
        const x = f.x + (j - off) * cw; const x0 = Math.max(f.x, x); const x1 = Math.min(f.x + f.w, x + cw - 1); if (x1 <= x0) continue;
        c.fillStyle = FILL(0.03 + 0.6 * v); c.fillRect(x0, f.y + r * rh + 1, x1 - x0, rh - 2);
      }
    },
  ],
  // movement count graph / uneven zone histogram with a sweeping highlight
  activity: [
    (c, W, H, d, t, p) => {
      const f = frame(c, W, H, 'TRAFFIC COUNTER', '', `MODELLED ACTIVITY · ${d.city.name}`); const tt = t + p.phase;
      const value = Math.round(60 + 500 * activityAt(p.seed, 1, tt));
      put(c, String(value), f.x, f.y + f.h * 0.48, Math.min(f.h * 0.56, f.w * 0.28), INK, f.w * 0.7, '600 ');
      put(c, 'COUNT / MIN', f.x + f.w * 0.65, f.y + f.h * 0.35, f.fs * 0.67, DIM, f.w * 0.34);
      const y0 = f.y + f.h * 0.66; const gh = f.h * 0.29;
      c.strokeStyle = FAINT; c.lineWidth = 1; c.beginPath(); c.moveTo(f.x, y0 + gh); c.lineTo(f.x + f.w, y0 + gh); c.stroke();
      c.beginPath();
      for (let i = 0; i <= 56; i++) {
        const x = f.x + (i / 56) * f.w; const y = y0 + gh * (1 - activityAt(p.seed, i / 56, tt));
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.strokeStyle = CYAN; c.lineWidth = 2; c.stroke();

    },
    (c, W, H, d, t, p) => {
      const f = frame(c, W, H, 'ACTIVITY BY ZONE', '', `${d.feedLabel} · ${d.city.name}`); const bins = cuts(p.seed + 2, 7 + Math.floor(p.c * 6)); const tt = t + p.phase; const sweep = tri(tt / 6);
      let top = 0; let topV = 0; const vals = bins.map((_, i) => { const v = noiseAt(p.seed + i * 5, tt * 0.35) * 0.85 + 0.1; if (v > topV) { topV = v; top = i; } return v; });
      bins.forEach(([a0, a1], i) => {
        const x = f.x + a0 * f.w + 2; const w = (a1 - a0) * f.w - 4; const hh = vals[i] * f.h; const near = Math.max(0, 1 - Math.abs((a0 + a1) / 2 - sweep) * 6);
        c.fillStyle = FILL(0.15 + 0.35 * vals[i] + 0.4 * near); c.fillRect(x, f.y + f.h - hh, w, hh);
        if (i === top) { c.fillStyle = RED; c.fillRect(x, f.y + f.h, w, 3); }
      });
      vline(c, f.x + sweep * f.w, f.y, f.y + f.h, 1.5);
    },
  ],
  // timestamped abstract event strips: scrolling lanes / rising ticker
  events: [
    (c, W, H, d, t, p) => {
      const f = frame(c, W, H, 'EVENT STRIPS', '', `${d.feedLabel} · ${d.city.name}`); const now = t + p.phase + 12; const span = 12; const lw = f.w * 0.9; const lh = f.h / 4;
      for (let l = 0; l < 4; l++) { c.strokeStyle = FAINT; c.lineWidth = 1; c.beginPath(); c.moveTo(f.x, f.y + (l + 1) * lh - 2); c.lineTo(f.x + lw, f.y + (l + 1) * lh - 2); c.stroke(); put(c, 'ABCD'[l], f.x + lw + 10, f.y + l * lh + lh * 0.6, f.fs, DIM, f.w * 0.08); }
      for (const e of eventsBetween(p.seed, now - span, now)) {
        const x0 = Math.max(0, (e.start - (now - span)) / span); const x1 = Math.min(1, (e.start + e.len - (now - span)) / span); const y = f.y + e.lane * lh;
        c.fillStyle = FILL(0.45); c.fillRect(f.x + x0 * lw, y + lh * 0.2, (x1 - x0) * lw, lh * 0.5);
        if (e.kind === 'GATE') { c.fillStyle = RED; c.fillRect(f.x + x0 * lw, y + lh * 0.7, (x1 - x0) * lw, 3); }
      }
      vline(c, f.x + lw, f.y - 2, f.y + f.h, 2); put(c, `NOW ${mmss(now)}`, f.x + lw - f.w * 0.2, f.y + f.h + f.fs, f.fs * 0.75, INK, f.w * 0.2);
    },
    (c, W, H, d, t, p) => {
      const f = frame(c, W, H, 'EVENT LOG', '', `${d.feedLabel} · ${d.city.name}`); const now = t + p.phase + 12; const rn = 5; const rh = f.h / rn; const fr = (now / 2.2) % 1; const i1 = Math.floor(now / 2.2);
      c.save(); c.beginPath(); c.rect(f.x - 2, f.y, f.w + 4, f.h); c.clip();
      for (let r = 0; r < rn; r++) {
        const i = i1 - (rn - 1 - r); if (i < 0) continue; const e = eventAt(p.seed, i); const y = f.y + (r - fr) * rh + rh;
        put(c, `[${mmss(e.start)}] EVT-${1000 + ((i * 37 + Math.floor(p.a * 900)) % 9000)}`, f.x, y - rh * 0.3, f.fs * 0.95, r === rn - 1 ? INK : DIM, f.w * 0.62);
        put(c, e.kind, f.x + f.w * 0.68, y - rh * 0.3, f.fs * 0.95, e.kind === 'GATE' ? RED : CYAN, f.w * 0.3);
      }
      c.restore();
    },
  ],
};
const PRIMARY: readonly Role[] = ['portrait', 'wave', 'paper'];

/** Draws one companion into its fixed-size canvas (the panel's own aspect w x h in world units is preserved by scaling). */
export function drawCompanion(cv: HTMLCanvasElement, role: Role, w: number, h: number, d: CompanionDraw) {
  if (cv.width !== CANVAS_W || cv.height !== CANVAS_H) { cv.width = CANVAS_W; cv.height = CANVAS_H; }
  const c = cv.getContext('2d');
  if (!c) return;
  const W = w * PX; const H = h * PX;
  c.setTransform(CANVAS_W / W, 0, 0, CANVAS_H / H, 0, 0);
  c.clearRect(0, 0, W, H);
  c.textBaseline = 'alphabetic';
  const t = d.reduced ? REDUCED_T : d.time; const p = feedParams(d.feedId, d.cityId, d.slot);
  if (p.recipe === 'classic') PAINT[role](c, W, H, d, t);
  else RECIPE_PAINT[p.recipe][PRIMARY.includes(role) ? 0 : 1](c, W, H, d, t, p);
}
