import { CANVAS_H, CANVAS_W, drawCompanion, type CompanionDraw } from '../../src/journey/companionCanvas';
import { describe, expect, it } from 'vitest';
import {
  CADENCE, FAMILY_ROLES, PORTRAIT_COUNT, REDUCED_T, cityFacts, counterAt, envelopeAt, familyFor, groupSpecs, lossAt, portraitIndex,
  RECIPES, activityAt, eventAt, eventsBetween, feedParams, redrawEvery, spectrumAt, statusStep, transcriptReveal, transcriptStep, trendAt, waveAt, type Family,
} from '../../src/journey/companions';

const FAMS: Family[] = [0, 1, 2];
const overlap = (a: { dx: number; dy: number; w: number; h: number }, b: typeof a) =>
  Math.abs(a.dx - b.dx) < (a.w + b.w) / 2 && Math.abs(a.dy - b.dy) < (a.h + b.h) / 2;

describe('companion families across a 2-4 stop visit', () => {
  it('consecutive panelled stops always differ and a 4-stop visit (3 panelled stops) shows all three families', () => {
    for (let first = 0; first < 10; first++) {
      const f = [0, 1, 2].map((k) => familyFor(first, k));
      expect(f[0]).not.toBe(f[1]); expect(f[1]).not.toBe(f[2]);
      expect(new Set(f).size).toBe(3);
      expect(familyFor(first, 0)).toBe(familyFor(first, 0)); // stable for a recorded visit (back / redo)
    }
  });
  it('a 3-stop visit has two panelled stops; with the per-visit offset (2 x ordinal) ANY two consecutive visits show all three families', () => {
    const visit = (ordinal: number) => [0, 1].map((k) => familyFor(ordinal * 2, k)); // stops 0 and 1 are the panelled (medium) ones
    for (let v = 0; v < 12; v++) {
      expect(new Set(visit(v)).size).toBe(2); // two different families inside one visit
      expect(new Set([...visit(v), ...visit(v + 1)]).size).toBe(3); // the document family is reached within two visits
    }
  });
  it('the three groups have clearly different silhouettes: tall, wide + shallow, narrow', () => {
    const [a, b, c] = FAMS.map((f) => groupSpecs(f, 0, true));
    expect(a[0].h / a[0].w).toBeGreaterThan(1.3);       // A: tall portrait card
    expect(b[0].w / b[0].h).toBeGreaterThan(3);         // B: wide shallow strip
    expect(c[0].w).toBeLessThan(7); expect(c[0].h / c[0].w).toBeGreaterThan(1.2); // C: narrow paper
    expect(FAMILY_ROLES.map((r) => r[0])).toEqual(['portrait', 'wave', 'paper']);
  });
  it('every group stays beside / below the pane inside the view extents and its two cards never overlap', () => {
    for (const slot of [0, 1, 2, 5]) for (const f of FAMS) {
      const land = groupSpecs(f, slot, true); const port = groupSpecs(f, slot, false);
      for (const s of land) { expect(Math.abs(s.dx) - s.w / 2).toBeGreaterThanOrEqual(10); expect(Math.abs(s.dx) + s.w / 2).toBeLessThanOrEqual(22.6); expect(Math.abs(s.dy) + s.h / 2).toBeLessThanOrEqual(8.2); }
      for (const s of port) { expect(Math.abs(s.dx) + s.w / 2).toBeLessThanOrEqual(11.6); expect(Math.abs(s.dy) + s.h / 2).toBeLessThanOrEqual(27.6); }
      expect(overlap(land[0], land[1])).toBe(false); expect(overlap(port[0], port[1])).toBe(false);
    }
  });
});

describe('deterministic procedural motion', () => {
  it('during any 3 s hold the signal envelope, the transcript, the counter and the status channel all evolve (different cadences)', () => {
    for (let t = 0; t < 40; t += 0.7) {
      const env = Array.from({ length: 31 }, (_, i) => envelopeAt(t + i * 0.1));
      expect(Math.max(...env) - Math.min(...env)).toBeGreaterThan(0.04); // the envelope visibly changes within 3 s
      expect(transcriptStep(t + 3)).toBeGreaterThan(transcriptStep(t)); // a new transcript line (2.6 s cadence)
      expect(counterAt(t + 3, 0)).toBeGreaterThan(counterAt(t, 0));       // the 1 s counter
    }
    expect(new Set([CADENCE.envelope, CADENCE.transcript, CADENCE.status, CADENCE.counter, CADENCE.entries]).size).toBe(5); // not one shared clock
    expect(new Set(Array.from({ length: 20 }, (_, i) => statusStep(i * 1))).size).toBeGreaterThan(3);
  });
  it('is smooth and continuous in time and space (no loop jump, no random noise) and deterministic', () => {
    for (let t = 0; t < 30; t += 0.37) for (let x = 0; x <= 1; x += 0.1) {
      expect(Math.abs(waveAt(x, t + 1 / 60) - waveAt(x, t))).toBeLessThan(0.2); // bounded per-frame change, also through a dropout
      expect(Math.abs(waveAt(x + 0.002, t) - waveAt(x, t))).toBeLessThan(0.15);
      expect(Math.abs(trendAt(x, t + 1 / 60) - trendAt(x, t))).toBeLessThan(0.02);
      expect(waveAt(x, t)).toBe(waveAt(x, t));
    }
    for (let t = 0; t < 60; t += 0.5) { const e = envelopeAt(t, 1.3); expect(e).toBeGreaterThanOrEqual(0.04); expect(e).toBeLessThanOrEqual(1); }
    expect(transcriptReveal(0)).toBe(0); expect(transcriptReveal(CADENCE.transcript - 1e-6)).toBe(1);
  });
  it('a smooth ~1.4 s SIGNAL LOST dropout recurs every 7.3 s; the reduced composition is calm and never lost', () => {
    const lost = Array.from({ length: 730 }, (_, i) => lossAt(i * 0.01)); // exactly one period
    expect(Math.max(...lost)).toBeGreaterThan(0.99);
    const secs = lost.filter((v) => v > 0.5).length * 0.01; expect(secs).toBeGreaterThan(0.8); expect(secs).toBeLessThan(1.8);
    expect(lossAt(CADENCE.loss + 6.2)).toBeGreaterThan(0.99);
    expect(lossAt(REDUCED_T)).toBe(0);
    expect(redrawEvery('wave', true)).toBe(0); expect(redrawEvery('trend', true)).toBe(0); // reduced motion: nothing keeps redrawing
    expect(redrawEvery('wave', false)).toBeGreaterThan(0); expect(redrawEvery('portrait', false, 'classic')).toBeGreaterThan(0); expect(redrawEvery('paper', false, 'classic')).toBe(0); // abstract profile animates; classic paper stays static
    expect(redrawEvery('portrait', false)).toBeGreaterThan(0); expect(redrawEvery('paper', false, 'events')).toBeGreaterThan(0); expect(redrawEvery('paper', true, 'events')).toBe(0);
  });
});

describe('content belongs to the active city and the fictional portraits', () => {
  it('loaded fictional portraits use three stable feed-selected columns without stretching or animation', () => {
    const sheet = { complete: true, naturalWidth: 1536, naturalHeight: 1024 } as HTMLImageElement;
    const feeds = Array.from({ length: 200 }, (_, i) => `profile-${i}`).filter(id => feedParams(id, 'paris').recipe === 'classic');
    const chosen = [0, 1, 2].map(column => feeds.find(id => feedParams(id, 'paris').seed % 3 === column)!);
    expect(chosen.every(Boolean)).toBe(true);
    const render = (id: string, image: HTMLImageElement | null, time: number, reduced = false) => {
      const calls: unknown[][] = [];
      const ctx = new Proxy({ measureText: (s: string) => ({ width: s.length * 6 }) } as Record<string, unknown>, {
        get: (o, k: string) => k in o ? o[k] : (...args: unknown[]) => calls.push([k, ...args]),
        set: () => true,
      });
      const cv = { width: CANVAS_W, height: CANVAS_H, getContext: () => ctx } as unknown as HTMLCanvasElement;
      drawCompanion(cv, 'portrait', 8, 6, { time, reduced, city: cityFacts('paris'), cityId: 'paris', slot: 1, feedLabel: 'ARCHIVE', feedId: id, portraitIdx: 0, portraits: image });
      return calls;
    };
    chosen.forEach((id, column) => {
      const calls = render(id, sheet, 3); const image = calls.find(c => c[0] === 'drawImage')!;
      expect(image.slice(2, 6)).toEqual([column * 512, 0, 512, 1024]);
      expect(Number(image[8]) / Number(image[9])).toBeCloseTo(0.5);
      expect(calls).toEqual(render(id, sheet, 80));
      expect(render(id, sheet, 3, true)).toEqual(render(id, sheet, 80, true));
      expect(calls.filter(c => c[0] === 'fillText' && c[1] === 'DEMO')).toHaveLength(1);
      expect(calls.some(c => c[1] === 'FICTIONAL PROFILE')).toBe(true);
    });
    for (const image of [null, { ...sheet, complete: false }, { ...sheet, naturalWidth: 0 }]) {
      expect(render(chosen[0], image as HTMLImageElement | null, 3).some(c => c[0] === 'drawImage')).toBe(false);
    }
  });
  it('city facts come from the catalog (verified places keep their source label; stock cities say archive place)', () => {
    expect(cityFacts('butlerville').place).toContain('BUTLERVILLE');
    expect(cityFacts('butlerville').source).toBe('MEVA collection');
    expect(cityFacts('paris')).toMatchObject({ name: 'PARIS', country: 'FRANCE', place: 'ARCHIVE PLACE · PARIS', source: 'STOCK ARCHIVE' });
    expect(cityFacts('nowhere').name).toBe('UNKNOWN');
  });
  it('portrait index is one of the three sheet columns and stable per (city, stop)', () => {
    for (const city of ['butlerville', 'paris', 'tokyo']) for (let s = 0; s < 10; s++) {
      const i = portraitIndex(city, s); expect(i).toBeGreaterThanOrEqual(0); expect(i).toBeLessThan(PORTRAIT_COUNT); expect(portraitIndex(city, s)).toBe(i);
    }
    expect(new Set([0, 1, 2, 3, 4, 5].map((s) => portraitIndex('butlerville', s))).size).toBeGreaterThan(1);
  });
});

describe('per-feed presentation recipes', () => {
  // stable feed identities; the DISPLAY label of real feeds is one generic repeated archive label
  const labels = Array.from({ length: 60 }, (_, i) => `feed-${String(i * 7 + 3).padStart(3, '0')}`);
  const GENERIC = 'ARCHIVE / CITY VIEW';
  it('recipe and parameters are a stable function of the feed label and every recipe (incl. non-portrait ones) occurs', () => {
    const rs = labels.map((l) => feedParams(l, 'paris', 1));
    expect(rs.map((r) => r.recipe)).toEqual(labels.map((l) => feedParams(l, 'paris', 4).recipe)); // identity-driven: both cards / any slot of a feed agree
    expect(feedParams(labels[0], 'paris')).toEqual(feedParams(labels[0], 'paris')); // deterministic through a revisit
    expect(feedParams(labels[0], 'paris').seed).not.toBe(feedParams(labels[0], 'tokyo').seed);
    const seen = new Set(rs.map((r) => r.recipe)); expect(seen.size).toBe(RECIPES.length);
    for (const r of RECIPES) expect(rs.filter((x) => x.recipe === r).length).toBeGreaterThan(4); // no recipe dominates
    expect(new Set(rs.map((r) => r.seed)).size).toBeGreaterThan(55);
    expect(feedParams('', 'paris', 1).seed).not.toBe(feedParams('', 'paris', 2).seed);
  });
  it('feeds sharing ONE generic display label still get distinct recipes / params / drawn geometry, repeatably', () => {
    const ids = labels.slice(0, 20); const ps = ids.map((i) => feedParams(i, 'paris', 0));
    expect(new Set(ps.map((x) => x.seed)).size).toBe(20); expect(new Set(ps.map((x) => x.recipe)).size).toBeGreaterThan(2);
    const sigs = ids.map((i) => record('portrait', i, 3));
    expect(new Set(sigs).size).toBe(20); expect(record('portrait', ids[0], 3)).toBe(sigs[0]);
    const cl = ids.filter((i) => feedParams(i, 'paris').recipe === 'classic'); expect(cl.length).toBeGreaterThan(1);
    expect(new Set(cl.map((i) => record('portrait', i, 3))).size).toBe(cl.length); // classic abstract profiles differ too
  });
  it('simulated content genuinely varies with time but is deterministic and bounded', () => {
    const p = feedParams(labels[3], 'paris');
    const spec = (t: number) => Array.from({ length: 24 }, (_, k) => spectrumAt(p.seed, k, 24, t));
    expect(spec(1)).toEqual(spec(1)); expect(spec(1)).not.toEqual(spec(2.3));
    for (const v of [...spec(1), ...spec(9)]) { expect(v).toBeGreaterThanOrEqual(0.03); expect(v).toBeLessThanOrEqual(1); }
    expect(activityAt(p.seed, 0.5, 1)).not.toBe(activityAt(p.seed, 0.5, 4)); expect(Math.abs(activityAt(p.seed, 0.5, 1.001) - activityAt(p.seed, 0.5, 1))).toBeLessThan(0.01);
    expect(eventsBetween(p.seed, 0, 20).length).toBeGreaterThan(3); expect(eventsBetween(p.seed, 0, 20)).toEqual(eventsBetween(p.seed, 0, 20));
    for (let i = 0; i < 30; i++) expect(eventAt(p.seed, i + 1).start).toBeGreaterThan(eventAt(p.seed, i).start);
    expect(eventsBetween(p.seed, 30, 42).map((e) => e.n)).not.toEqual(eventsBetween(p.seed, 0, 12).map((e) => e.n));
  });
  // A recording 2D context: the drawn command stream (with numeric args) is what we compare, so no DOM is needed.
  const record = (role: Parameters<typeof drawCompanion>[1], label: string, time: number, reduced = false) => {
    const log: string[] = [];
    const ctx = new Proxy({ measureText: (s: string) => ({ width: s.length * 6 }) } as Record<string, unknown>, {
      get: (o, k: string) => (k in o ? o[k] : (...a: unknown[]) => { log.push(`${k}(${a.map((v) => typeof v === 'number' ? v.toFixed(2) : String(v)).join(',')})`); }),
      set: (_o, k: string, v) => { log.push(`${k}=${String(v)}`); return true; },
    });
    const cv = { width: CANVAS_W, height: CANVAS_H, getContext: () => ctx } as unknown as HTMLCanvasElement;
    const d: CompanionDraw = { time, reduced, city: cityFacts('paris'), cityId: 'paris', slot: 1, feedLabel: GENERIC, feedId: label, portraitIdx: 0, portraits: null };
    drawCompanion(cv, role, 8, 6, d); return log.join('|');
  };
  const byRecipe = (r: string) => labels.find((l) => feedParams(l, 'paris').recipe === r)!;
  it('each recipe draws a different layout per card, animates with time, honestly labels itself, and freezes under reduced motion', () => {
    const roles = ['portrait', 'dossier', 'wave', 'transcript', 'paper', 'trend'] as const;
    const sigs = new Set<string>();
    for (const r of ['scan', 'spectrum', 'activity', 'events']) for (const role of roles) {
      const a = record(role, byRecipe(r), 3); sigs.add(a);
      expect(record(role, byRecipe(r), 3)).toBe(a);                         // deterministic
      expect(record(role, byRecipe(r), 3.7)).not.toBe(a);                   // time-dependent (also for the formerly static portrait / paper roles)
      expect(a.match(/DEMO/g)).toHaveLength(1); expect(a).not.toMatch(/drawImage|SUBJECT|SIMULATED|SYNTHETIC|NOT (A |RECORDED )?(AUDIO|PERSON|RECORD)/); // one discreet DEMO marker, no repeated disclaimers, no photo / identity
      expect(record(role, byRecipe(r), 3, true)).toBe(record(role, byRecipe(r), 77, true)); // reduced: frozen
    }
    expect(sigs.size).toBe(4 * 2); // primary / secondary x four recipes: eight distinct layouts (the six roles collapse onto two per recipe)
    const prof = record('portrait', byRecipe('classic'), 3); // classic portrait is now a seeded abstract profile: animated, no face / person text
    expect(record('portrait', byRecipe('classic'), 8)).not.toBe(prof); expect(prof).toContain('PROFILE'); expect(prof.match(/DEMO/g)).toHaveLength(1);
    expect(prof).not.toMatch(/SUBJECT|drawImage|SYNTHETIC|NOT A PERSON/); expect(record('portrait', byRecipe('classic'), 3, true)).toBe(record('portrait', byRecipe('classic'), 50, true));
    const other = labels.find((l) => feedParams(l, 'paris').recipe === 'classic' && l !== byRecipe('classic'))!; expect(record('portrait', other, 3)).not.toBe(prof); // seeded per feed
    expect(record('wave', byRecipe('spectrum'), 3)).not.toContain('SIGNAL LOST'); // not the old waveform card
  });
});
