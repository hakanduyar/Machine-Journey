import { describe, expect, it } from 'vitest';
import { admitAvailableCityLayout, availableTargetSlots } from '../../src/journey/uniqueCityLayout';
import { ACTIVE_RECORDING_MANIFEST } from '../../src/journey/recordingManifest';
import { ALL_FEEDS } from '../../src/journey/feeds';
import { CITIES } from '../../src/journey/globe';
import { cityFeedIds } from '../../src/journey/cityContext';
import { allocateCityRecordings } from '../../src/journey/recordingIdentity';
import { generateMosaic } from '../../src/journey/layout';
import { planLeg, reanchorTile } from '../../src/journey/route';

const IDS = ALL_FEEDS.map((f) => f.id);
const VIEWPORTS = [{ w: 1440, h: 900 }, { w: 390, h: 844 }, { w: 3840, h: 2160 }];

const place = (cityId: string, vw: number, vh: number) => {
  const city = CITIES.find((c) => c.id === cityId)!;
  const target = availableTargetSlots(vw, vh, 3);
  const r = admitAvailableCityLayout({
    cityId, targetSlots: target, candidates: ACTIVE_RECORDING_MANIFEST.filter((c) => c.cityId === cityId),
    feedIds: IDS, ownedFeedIds: cityFeedIds(city), width: vw * 3, height: vh, seed: vw >= vh ? 11 : 23, viewportWidth: vw,
  });
  return { r, target };
};

describe('default available-unique mosaic over the real catalogue', () => {
  for (const { w, h } of VIEWPORTS) {
    it(`${w}x${h}: every active city shows each distinct recording once (min(available, target)), no duplicate feed ids`, () => {
      for (const city of CITIES) {
        const { r, target } = place(city.id, w, h);
        expect(r.status, city.id).toBe('available');
        if (r.status !== 'available') continue;
        const allocation = allocateCityRecordings(city.id, target, ACTIVE_RECORDING_MANIFEST.filter((c) => c.cityId === city.id));
        if (allocation.status === 'invalid') throw new Error(city.id);
        const available = allocation.available;
        const t = r.mosaic.tiles;
        expect(t.length, city.id).toBe(Math.min(available, target));
        expect(r.deficit, city.id).toBe(Math.max(0, target - available));
        expect(new Set(t.map((x) => x.feedIndex)).size, city.id).toBe(t.length);
        expect(new Set(t.map((x) => x.id)).size, city.id).toBe(t.length);
        const owned = new Set(cityFeedIds(city));
        expect(t.every((x) => owned.has(IDS[x.feedIndex]) && x.crop.z === 1 && x.id.startsWith(`${city.id}#`)), city.id).toBe(true);
      }
    });
  }

  it('the real catalogue is still below full capacity somewhere (partial mode, not a pretended 78/city)', () => {
    const shown = CITIES.map((c) => place(c.id, 1440, 900).r).map((r) => (r.status === 'available' ? r.deficit : -1));
    expect(shown.some((d) => d > 0)).toBe(true);
    expect(shown.every((d) => d >= 0)).toBe(true);
  });

  it('sparse mosaics stay viewport-fit, in-world, non-overlapping and distributed across the whole world', () => {
    for (const { w, h } of VIEWPORTS) {
      for (const city of CITIES) {
        const { r, target } = place(city.id, w, h);
        if (r.status !== 'available') throw new Error(city.id);
        expect(target).toBeLessThanOrEqual(78);
        const t = r.mosaic.tiles;
        const full = generateMosaic({width:w*3,height:h,tileCount:target,feedCount:target,seed:w>=h?11:23});
        const normalRects = new Set(full.tiles.map(x=>JSON.stringify(x.rect)));
        expect(t.every(x=>normalRects.has(JSON.stringify(x.rect))), city.id+' normal scale').toBe(true);
        expect(t.some(x=>x.rect.x<w && x.rect.x+x.rect.w>0 && x.rect.y<h && x.rect.y+x.rect.h>0),city.id+' initial viewport').toBe(true);
        expect(t.length).toBeLessThanOrEqual(78);
        for (const x of t) {
          expect(x.rect.w, city.id + ' ' + w).toBeLessThanOrEqual(w);
          expect(x.rect.x).toBeGreaterThanOrEqual(0);
          expect(x.rect.x + x.rect.w).toBeLessThanOrEqual(w * 3);
        }
        for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) {
          const a = t[i].rect; const b = t[j].rect;
          const overlap = Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) && Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y);
          expect(overlap, city.id + ' ' + t[i].id + '/' + t[j].id).toBe(false);
        }
        if (t.length >= 2 && t.length <= 4) {
          const left = Math.min(...t.map((x) => x.rect.x)); const right = Math.max(...t.map((x) => x.rect.x + x.rect.w));
          expect(left, city.id).toBeLessThan(w * 0.75);
          expect(right, city.id).toBeGreaterThan(w * 2.25);
        }
      }
    }
  });

  it('tile targets and back/zoom-out return resolve to the one existing tile of a feed, never a missing or duplicate slot', () => {
    for (const city of CITIES) {
      const { r } = place(city.id, 1440, 900);
      if (r.status !== 'available') throw new Error(city.id);
      const vw = 1440; const worldW = vw * 3;
      const tiles = r.mosaic.tiles.map((x) => ({ id: x.id, feedIndex: x.feedIndex, x: x.rect.x, w: x.rect.w, y: x.rect.y, h: x.rect.h }));
      for (const t of tiles) {
        const back = reanchorTile({ tiles, feedIndex: t.feedIndex, vw, worldW, yearCount: 12, year: 5 });
        expect(back?.id, `${city.id}/${t.id}`).toBe(t.id);
      }
      expect(reanchorTile({ tiles, feedIndex: -1, vw, worldW, yearCount: 12, year: 5 })).toBeNull();
      // every OTHER feed of the city must be reachable by a non-null camera leg to an existing tile of that feed
      const reach = new Set<number>();
      for (let leg = 0; leg < 12; leg++) {
        for (const cur of tiles) {
          const p = planLeg({ tiles, vw, worldW, yearCount: 12, leg, prevYear: 3, currentFeed: cur.feedIndex, currentTile: cur.id, wantFeeds: tiles.filter(t => t.feedIndex !== cur.feedIndex).map(t => t.feedIndex) });
          if (tiles.length > 1) {
            expect(p, `${city.id} leg ${leg} from ${cur.id}`).not.toBeNull();
            const dest = tiles.find((t) => t.id === p!.id)!;
            expect(dest.feedIndex).not.toBe(cur.feedIndex);
            reach.add(dest.feedIndex);
          }
        }
      }
      if (tiles.length > 1) {
        expect(reach.size, city.id).toBeGreaterThanOrEqual(2);
        for (const target of tiles) {
          const current=tiles.find(t=>t.id!==target.id)!;
          const planned=planLeg({tiles,vw,worldW,yearCount:12,leg:1,prevYear:3,currentFeed:current.feedIndex,currentTile:current.id,wantFeeds:[target.feedIndex]});
          expect(planned?.id,city.id+' every real tile reachable '+target.id).toBe(target.id);
        }
      }
    }
  });
});
