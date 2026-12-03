/**
 * Pure unique-city layout admission (R51 B). NOT used by the default runtime.
 *
 * `admitCityLayout` runs the allocator (allocateCityRecordings) for a city and requested slot count. Only when every slot is
 * filled by a DISTINCT reviewed view bound to exactly one existing playable feed does it return a renderable mosaic: the
 * existing weighted geometry (generateMosaic) with each leaf mapped ONE-to-ONE to a canonical view -> its ALL_FEEDS index,
 * tile id = stable city+view id, full recorded image crop. No modulo/reuse, no crop variety, no placeholder tiles, and no
 * partial mosaic: insufficient / invalid never carry tiles.
 *
 * Identity is stable under input reorder and resize: slots follow canonical view order, so only the geometry (rects) moves.
 */
import type { CropParams } from './geometry';
import { generateMosaic, tileCountFor, type Mosaic, type Tile } from './layout';
import { allocateCityRecordings, type AllocationResult, type RecordingCandidate, type RecordingIssue } from './recordingIdentity';

export const FULL_CROP: CropParams = { z: 1, cx: 0.5, cy: 0.5 };

export interface AdmitOptions {
  cityId: string;
  requestedSlots: number;
  candidates: readonly RecordingCandidate[];
  /** Index space the tiles' `feedIndex` lives in (ALL_FEEDS ids, in order). */
  feedIds: readonly string[];
  /** Feeds the city owns; a view bound to anything else is invalid. */
  ownedFeedIds: readonly string[];
  width: number;
  height: number;
  seed?: number;
}

export type AdmitResult =
  | { status: 'ready'; cityId: string; required: number; available: number; deficit: 0; mosaic: Mosaic; allocation: AllocationResult }
  | { status: 'insufficient'; cityId: string; required: number; available: number; deficit: number; allocation: AllocationResult }
  | { status: 'invalid'; cityId: string; issues: RecordingIssue[] };

const bindingIssue = (reason: string): RecordingIssue => ({ kind: 'provenance', index: -1, reason });

export function admitCityLayout(o: AdmitOptions): AdmitResult {
  const { cityId, requestedSlots: n } = o;
  if (!Number.isInteger(n) || n < 1) return { status: 'invalid', cityId, issues: [{ kind: 'argument', index: -1, reason: 'requestedSlots must be a positive integer' }] };
  const alloc = allocateCityRecordings(cityId, n, o.candidates);
  if (alloc.status === 'invalid') return { status: 'invalid', cityId, issues: alloc.issues };
  if (alloc.status === 'insufficient') {
    return { status: 'insufficient', cityId, required: alloc.required, available: alloc.available, deficit: alloc.deficit, allocation: alloc };
  }

  // Each allocated view must bind to exactly ONE known, city-owned feed, and no feed may serve two views.
  const feedIndexOf: number[] = [];
  const issues: RecordingIssue[] = [];
  const used = new Map<number, string>();
  for (const a of alloc.allocations) {
    const feeds = a.recording.feedIds;
    if (feeds.length !== 1) { issues.push(bindingIssue(`view ${a.recording.viewId} binds ${feeds.length} feeds (exactly 1 required)`)); feedIndexOf.push(-1); continue; }
    const idx = o.feedIds.indexOf(feeds[0]);
    if (idx < 0 || !o.ownedFeedIds.includes(feeds[0])) { issues.push(bindingIssue(`view ${a.recording.viewId} feed ${feeds[0]} is not a known feed of ${cityId}`)); feedIndexOf.push(-1); continue; }
    const prev = used.get(idx);
    if (prev !== undefined) issues.push(bindingIssue(`feed ${feeds[0]} bound to both ${prev} and ${a.recording.viewId}`));
    used.set(idx, a.recording.viewId);
    feedIndexOf.push(idx);
  }
  if (issues.length) return { status: 'invalid', cityId, issues };

  const geometry = generateMosaic({ width: o.width, height: o.height, tileCount: n, feedCount: n, seed: o.seed });
  const tiles = geometry.tiles.map((t, i) => ({
    ...t,
    id: alloc.allocations[i].tileId,
    feedIndex: feedIndexOf[i],
    crop: { ...FULL_CROP },
  }));
  return { status: 'ready', cityId, required: n, available: alloc.available, deficit: 0, mosaic: { ...geometry, tiles }, allocation: alloc };
}

/**
 * Layout factory for Journey's opt-in unique mode: (city, geometry) -> mosaic or null. Slots are fixed at gate time so the
 * layout always matches the capacity that was admitted; a city that is not ready yields null (no tiles, never a fallback).
 */
export type UniqueLayoutFactory = (cityId: string, g: { width: number; height: number; seed: number }) => Mosaic | null;

export function createUniqueLayoutFactory(o: {
  requestedSlots: number;
  candidatesFor: (cityId: string) => readonly RecordingCandidate[];
  feedIds: readonly string[];
  ownedFeedIdsOf: (cityId: string) => readonly string[];
}): UniqueLayoutFactory {
  return (cityId, g) => {
    const r = admitCityLayout({
      cityId, requestedSlots: o.requestedSlots, candidates: o.candidatesFor(cityId), feedIds: o.feedIds,
      ownedFeedIds: o.ownedFeedIdsOf(cityId), width: g.width, height: g.height, seed: g.seed,
    });
    return r.status === 'ready' ? r.mosaic : null;
  };
}

/**
 * Default production presentation (R349): one tile per AVAILABLE distinct reviewed recording of the city, at most `targetSlots`.
 * Uses the same allocator, one-to-one binding validation, stable tile ids and full crop as the strict `admitCityLayout`, but an
 * underfilled city is shown with fewer real tiles instead of failing. It never repeats a feed, crops one twice or adds a
 * placeholder. The full-capacity goal is NOT met by this mode and `admitCityLayout`/the strict gate are unchanged:
 * `deficit` reports how far the city is from `targetSlots`.
 */
export type AvailableResult =
  | { status: 'available'; cityId: string; target: number; shown: number; deficit: number; mosaic: Mosaic; allocation: AllocationResult }
  | { status: 'empty'; cityId: string; target: number }
  | { status: 'invalid'; cityId: string; issues: RecordingIssue[] };

/** Hard ceiling of the default mosaic (the 78-per-city goal); large viewports are capped, never exceed it. */
export const MAX_AVAILABLE_TILES = 78;
export const availableTargetSlots = (vw: number, vh: number, screens: number): number => Math.min(MAX_AVAILABLE_TILES, tileCountFor(vw, vh, screens));

/**
 * Safety net only: a slot wider than one viewport cannot be a camera leg target (route requires w <= vw), so it is capped to the
 * viewport width and centred inside its own slot. Selection prefers routable slots, so this rarely applies. Never overlaps.
 */
function fitToViewport(m: Mosaic, vw: number): Mosaic {
  const cap = Math.max(1, Math.round(vw));
  return { ...m, tiles: m.tiles.map((t) => {
    if (t.rect.w <= cap) return t;
    return { ...t, rect: { ...t.rect, x: t.rect.x + Math.floor((t.rect.w - cap) / 2), w: cap } };
  }) };
}

/**
 * Picks `count` representative slots out of the full-target partition (normal tile scale: no inflation). Deterministic: the first
 * is a useful (not tiny) routable slot nearest the initial viewport centre (worldX starts at zero); each next one is the slot farthest from those
 * already chosen (farthest-point sampling in viewport units). Routable slots
 * (0.1 vw <= w <= vw) are used before any other. Returns slots in selection order.
 */
export function selectRepresentativeSlots(tiles: readonly Tile[], count: number, _world: { width: number; height: number }, vw: number, vh: number): Tile[] {
  if (count >= tiles.length) return [...tiles];
  const routable = (t: Tile) => t.rect.w >= vw * 0.1 && t.rect.w <= vw;
  const cx = (t: Tile) => (t.rect.x + t.rect.w / 2) / vw;
  const cy = (t: Tile) => (t.rect.y + t.rect.h / 2) / vh;
  const d2 = (a: Tile, b: Tile) => (cx(a) - cx(b)) ** 2 + (cy(a) - cy(b)) ** 2;
  const meanArea = tiles.reduce((a, t) => a + t.rect.w * t.rect.h, 0) / tiles.length;
  const distMid = (t: Tile) => (cx(t) - 0.5) ** 2 + (cy(t) - 0.5) ** 2;
  const useful = tiles.filter((t) => routable(t) && t.rect.w * t.rect.h >= meanArea * 0.5);
  const centreSlot = tiles.filter(t => routable(t) && t.rect.x <= vw / 2 && t.rect.x + t.rect.w >= vw / 2 && t.rect.y <= vh / 2 && t.rect.y + t.rect.h >= vh / 2);
  const firstPool = centreSlot.length ? centreSlot : useful.length ? useful : tiles;
  const chosen: Tile[] = [firstPool.reduce((best, t) => (distMid(t) < distMid(best) ? t : best))];
  while (chosen.length < count) {
    const left = tiles.filter((t) => !chosen.includes(t));
    const anyRoutable = left.some(routable);
    let best: Tile | null = null; let bestD = -1;
    for (const t of left) {
      if (anyRoutable && !routable(t)) continue;
      const d = Math.min(...chosen.map((c) => d2(t, c)));
      if (d > bestD) { bestD = d; best = t; }
    }
    chosen.push(best!);
  }
  return chosen;
}

export function admitAvailableCityLayout(o: Omit<AdmitOptions, 'requestedSlots'> & { targetSlots: number; viewportWidth?: number }): AvailableResult {
  const { cityId } = o;
  const n = Math.min(o.targetSlots, MAX_AVAILABLE_TILES);
  if (!Number.isInteger(n) || n < 1) return { status: 'invalid', cityId, issues: [{ kind: 'argument', index: -1, reason: 'targetSlots must be a positive integer' }] };
  const alloc = allocateCityRecordings(cityId, n, o.candidates);
  if (alloc.status === 'invalid') return { status: 'invalid', cityId, issues: alloc.issues };
  const shown = alloc.allocations.length;
  if (shown === 0) return { status: 'empty', cityId, target: n };

  const feedIndexOf: number[] = [];
  const issues: RecordingIssue[] = [];
  const used = new Map<number, string>();
  for (const a of alloc.allocations) {
    const feeds = a.recording.feedIds;
    if (feeds.length !== 1) { issues.push(bindingIssue(`view ${a.recording.viewId} binds ${feeds.length} feeds (exactly 1 required)`)); feedIndexOf.push(-1); continue; }
    const idx = o.feedIds.indexOf(feeds[0]);
    if (idx < 0 || !o.ownedFeedIds.includes(feeds[0])) { issues.push(bindingIssue(`view ${a.recording.viewId} feed ${feeds[0]} is not a known feed of ${cityId}`)); feedIndexOf.push(-1); continue; }
    const prev = used.get(idx);
    if (prev !== undefined) issues.push(bindingIssue(`feed ${feeds[0]} bound to both ${prev} and ${a.recording.viewId}`));
    used.set(idx, a.recording.viewId);
    feedIndexOf.push(idx);
  }
  if (issues.length) return { status: 'invalid', cityId, issues };

  // Normal full-target geometry (the ~78-slot scale), then only `shown` representative slots carry a recording: no inflation, no
  // placeholder, no unused slot in the result. Selection order = allocation order, so identity is stable under resize.
  const full = generateMosaic({ width: o.width, height: o.height, tileCount: Math.max(n, shown), feedCount: Math.max(n, shown), seed: o.seed });
  const picked = selectRepresentativeSlots(full.tiles, shown, full, o.viewportWidth ?? o.width / 3, o.height);
  const tiles = picked.map((t, i) => ({ ...t, index: i, id: alloc.allocations[i].tileId, feedIndex: feedIndexOf[i], crop: { ...FULL_CROP } }));
  const laid = { ...full, tiles };
  return { status: 'available', cityId, target: n, shown, deficit: Math.max(0, n - shown), mosaic: o.viewportWidth ? fitToViewport(laid, o.viewportWidth) : laid, allocation: alloc };
}

/** (city, geometry + whole-world target) -> mosaic of the city's available distinct recordings, or null (nothing renderable: never a fallback). */
export type AvailableLayoutFactory = (cityId: string, g: { width: number; height: number; seed: number; targetSlots: number; viewportWidth?: number }) => Mosaic | null;

export function createAvailableLayoutFactory(o: {
  candidatesFor: (cityId: string) => readonly RecordingCandidate[];
  feedIds: readonly string[];
  ownedFeedIdsOf: (cityId: string) => readonly string[];
}): AvailableLayoutFactory {
  return (cityId, g) => {
    const r = admitAvailableCityLayout({
      cityId, targetSlots: g.targetSlots, candidates: o.candidatesFor(cityId), feedIds: o.feedIds,
      ownedFeedIds: o.ownedFeedIdsOf(cityId), width: g.width, height: g.height, seed: g.seed, viewportWidth: g.viewportWidth,
    });
    return r.status === 'available' ? r.mosaic : null;
  };
}
