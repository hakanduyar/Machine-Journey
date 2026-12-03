import { describe, expect, it } from 'vitest';
import { admitAvailableCityLayout, admitCityLayout, createAvailableLayoutFactory, createUniqueLayoutFactory } from '../../src/journey/uniqueCityLayout';
import type { RecordingCandidate } from '../../src/journey/recordingIdentity';
import { generateMosaic, tileCountFor } from '../../src/journey/layout';
import { planLeg } from '../../src/journey/route';

const N = 12;
const FEEDS = ['other0', ...Array.from({ length: N }, (_, i) => `f${i}`)];
const OWNED = FEEDS.slice(1);
const cand = (i: number, over: Partial<RecordingCandidate> = {}): RecordingCandidate => ({
  cityId: 'syn', feedId: `f${i}`, reviewedView: { viewId: `v${i}`, reviewRef: 'syn-review' },
  originalAssetKey: `k${i}`, provenance: { publisher: 'Syn', sourceUrl: `https://syn.example/${i}` }, ...over,
});
const all = Array.from({ length: N }, (_, i) => cand(i));
const run = (cands: RecordingCandidate[], slots = N, w = 1200, h = 600) =>
  admitCityLayout({ cityId: 'syn', requestedSlots: slots, candidates: cands, feedIds: FEEDS, ownedFeedIds: OWNED, width: w, height: h, seed: 11 });

describe('admitCityLayout', () => {
  it('ready: one canonical view per leaf, exact feed bindings, stable ids, full crop, no reuse', () => {
    const r = run(all);
    expect(r.status).toBe('ready');
    if (r.status !== 'ready') return;
    const t = r.mosaic.tiles;
    expect(t).toHaveLength(N);
    expect(new Set(t.map((x) => x.id)).size).toBe(N);
    expect(new Set(t.map((x) => x.feedIndex)).size).toBe(N);
    for (const x of t) {
      expect(x.id.startsWith('syn#view:')).toBe(true);
      expect(FEEDS[x.feedIndex]).toBe(`f${Number(x.id.split('view:v')[1])}`);
      expect(x.crop).toEqual({ z: 1, cx: 0.5, cy: 0.5 });
    }
  });

  it('identity is stable under input reorder and resize; only geometry moves', () => {
    const a = run(all);
    const b = run([...all].reverse());
    const c = run(all, N, 2400, 900);
    if (a.status !== 'ready' || b.status !== 'ready' || c.status !== 'ready') throw new Error('not ready');
    const map = (m: typeof a) => m.mosaic.tiles.map((x) => [x.id, x.feedIndex]);
    expect(map(b)).toEqual(map(a));
    expect(map(c)).toEqual(map(a));
    expect(c.mosaic.tiles[0].rect).not.toEqual(a.mosaic.tiles[0].rect);
  });

  it('shortage returns capacity and NO mosaic (never partial tiles)', () => {
    const r = run(all.slice(0, 5));
    expect(r.status).toBe('insufficient');
    if (r.status !== 'insufficient') return;
    expect([r.required, r.available, r.deficit]).toEqual([N, 5, N - 5]);
    expect('mosaic' in r).toBe(false);
  });

  it('missing/foreign media binding is invalid', () => {
    expect(run([...all.slice(0, N - 1), cand(N - 1, { feedId: 'nope' })]).status).toBe('invalid');
    expect(run([...all.slice(0, N - 1), cand(N - 1, { feedId: 'other0' })]).status).toBe('invalid'); // known but not city-owned
    expect(run([...all.slice(0, N - 1), cand(N - 1, { feedId: undefined })]).status).toBe('invalid');
  });

  it('two views on one feed, or duplicate aliases across views, are invalid', () => {
    expect(run([...all.slice(0, N - 1), cand(N - 1, { feedId: 'f0' })]).status).toBe('invalid');
    const aliased = [...all.slice(0, N - 1), cand(N - 1, { originalAssetKey: 'k0' })];
    const r = run(aliased);
    expect(r.status).toBe('invalid');
    if (r.status === 'invalid') expect(r.issues[0].kind).toBe('conflict');
  });

  it('requested slots follow tileCountFor and are parameterized', () => {
    const n = tileCountFor(900, 600, 3);
    const r = admitCityLayout({
      cityId: 'syn', requestedSlots: n, candidates: all, feedIds: FEEDS, ownedFeedIds: OWNED, width: 2700, height: 600,
    });
    expect(r.status).toBe(n <= N ? 'ready' : 'insufficient');
  });

  it('factory yields a mosaic for a ready city and null otherwise', () => {
    const f = createUniqueLayoutFactory({
      requestedSlots: N, candidatesFor: (c) => all.filter((x) => x.cityId === c), feedIds: FEEDS, ownedFeedIdsOf: () => OWNED,
    });
    expect(f('syn', { width: 1200, height: 600, seed: 11 })?.tiles).toHaveLength(N);
    expect(f('elsewhere', { width: 1200, height: 600, seed: 11 })).toBeNull();
  });
});

describe('admitAvailableCityLayout (default partial-unique mode)', () => {
  const avail = (cands: RecordingCandidate[], target = N, w = 1200, h = 600) =>
    admitAvailableCityLayout({ cityId: 'syn', targetSlots: target, candidates: cands, feedIds: FEEDS, ownedFeedIds: OWNED, width: w, height: h, seed: 11 });

  it('underfilled city: one real tile per distinct recording, no repeat, no placeholder, deficit reported', () => {
    const r = avail(all.slice(0, 5));
    expect(r.status).toBe('available');
    if (r.status !== 'available') return;
    expect([r.target, r.shown, r.deficit]).toEqual([N, 5, N - 5]);
    const t = r.mosaic.tiles;
    expect(t).toHaveLength(5);
    expect(new Set(t.map((x) => x.id)).size).toBe(5);
    expect(new Set(t.map((x) => x.feedIndex)).size).toBe(5);
    expect(t.every((x) => x.feedIndex >= 1 && OWNED.includes(FEEDS[x.feedIndex]) && x.crop.z === 1)).toBe(true);
    // normal full-target tile scale: every tile is exactly one slot of the full-target partition (not an inflated N-partition)
    const full = generateMosaic({ width: 1200, height: 600, tileCount: N, feedCount: N, seed: 11 }).tiles.map((x) => JSON.stringify(x.rect));
    expect(t.every((x) => full.includes(JSON.stringify(x.rect)))).toBe(true);
    expect(new Set(t.map((x) => JSON.stringify(x.rect))).size).toBe(5);
    expect(t.reduce((a, x) => a + x.rect.w * x.rect.h, 0)).toBeLessThan(r.mosaic.width * r.mosaic.height * 0.8);
    // initial centre tile: the first selected tile sits near the initial viewport centre
    const c = t[0].rect;
    expect(Math.abs(c.x + c.w / 2 - 200)).toBeLessThan(400);
    expect(Math.abs(c.y + c.h / 2 - 300)).toBeLessThan(250);
    for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) {
      const a = t[i].rect; const b = t[j].rect;
      expect(Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) && Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y)).toBe(false);
    }
  });

  it('surplus city is capped at the target; a single-recording city yields one tile', () => {
    const r = avail(all, 4);
    if (r.status !== 'available') throw new Error('not available');
    expect([r.shown, r.deficit]).toEqual([4, 0]);
    const one = avail(all.slice(0, 1));
    if (one.status !== 'available') throw new Error('not available');
    expect(one.mosaic.tiles).toHaveLength(1);
  });

  it('identity is stable under reorder and resize', () => {
    const a = avail(all.slice(0, 7)); const b = avail([...all.slice(0, 7)].reverse()); const c = avail(all.slice(0, 7), N, 2400, 900);
    if (a.status !== 'available' || b.status !== 'available' || c.status !== 'available') throw new Error('not available');
    const map = (m: typeof a) => m.mosaic.tiles.map((x) => [x.id, x.feedIndex]);
    expect(map(b)).toEqual(map(a));
    expect(map(c)).toEqual(map(a));
  });

  it('aliased duplicate recordings collapse to one tile; contradictions and bad bindings still fail closed', () => {
    const sameView = [...all.slice(0, 3), { ...all[0] }];
    const r = avail(sameView);
    if (r.status !== 'available') throw new Error('not available');
    expect(r.mosaic.tiles).toHaveLength(3);
    expect(avail([...all.slice(0, 3), cand(9, { reviewedView: { viewId: 'v0', reviewRef: 'syn-review' }, originalAssetKey: 'k0b' })]).status).toBe('invalid');
    expect(avail([...all.slice(0, 3), cand(9, { originalAssetKey: 'k0' })]).status).toBe('invalid');
    expect(avail([...all.slice(0, 3), cand(9, { feedId: 'nope' })]).status).toBe('invalid');
    expect(avail([...all.slice(0, 3), cand(9, { feedId: 'f0' })]).status).toBe('invalid');
  });

  it('no recordings = empty (null from the factory), never a fallback tile', () => {
    expect(avail([]).status).toBe('empty');
    const f = createAvailableLayoutFactory({ candidatesFor: (c) => all.filter((x) => x.cityId === c), feedIds: FEEDS, ownedFeedIdsOf: () => OWNED });
    expect(f('syn', { width: 1200, height: 600, seed: 11, targetSlots: 6 })?.tiles).toHaveLength(6);
    expect(f('elsewhere', { width: 1200, height: 600, seed: 11, targetSlots: 6 })).toBeNull();
  });

  it('two-feed sparse city is viewport-fit and every other feed is reachable; target never exceeds 78', () => {
    const vw = 1200;
    const r = admitAvailableCityLayout({ cityId: 'syn', targetSlots: 500, candidates: all.slice(0, 2), feedIds: FEEDS, ownedFeedIds: OWNED, width: vw * 3, height: 600, seed: 11, viewportWidth: vw });
    if (r.status !== 'available') throw new Error('not available');
    expect(r.target).toBe(78);
    const tiles = r.mosaic.tiles.map((x) => ({ id: x.id, feedIndex: x.feedIndex, x: x.rect.x, y: x.rect.y, w: x.rect.w, h: x.rect.h }));
    expect(tiles).toHaveLength(2);
    expect(tiles.every((t) => t.w <= vw && t.w >= vw * 0.1)).toBe(true);
    // normal scale: far smaller than a viewport-wide "fullscreen" tile; identical to slots of the full 78-slot partition
    const full = generateMosaic({ width: vw * 3, height: 600, tileCount: 78, feedCount: 78, seed: 11 }).tiles.map((x) => JSON.stringify(x.rect));
    expect(r.mosaic.tiles.every((x) => full.includes(JSON.stringify(x.rect)))).toBe(true);
    expect(tiles.every((t) => t.w <= vw * 0.6 && t.h <= 600 * 0.8)).toBe(true);
    // one tile near the centre (initial view), the other spread into a different screen
    const mid = vw * 0.5;
    expect(Math.abs(tiles[0].x + tiles[0].w / 2 - mid)).toBeLessThan(vw * 0.5);
    expect(Math.abs(tiles[1].x + tiles[1].w / 2 - mid)).toBeGreaterThan(vw * 0.6);
    for (const cur of tiles) {
      const other = tiles.find((t) => t.id !== cur.id)!;
      for (let leg = 0; leg < 6; leg++) {
        const p = planLeg({ tiles, vw, worldW: vw * 3, yearCount: 12, leg, prevYear: 3, currentFeed: cur.feedIndex, currentTile: cur.id, wantFeeds: [other.feedIndex] });
        expect(p?.id).toBe(other.id);
      }
    }
  });

  it('strict admission is unchanged: the same underfilled input is still insufficient with no mosaic', () => {
    const s = run(all.slice(0, 5));
    expect(s.status).toBe('insufficient');
    expect('mosaic' in s).toBe(false);
  });
});
