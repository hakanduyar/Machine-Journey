import { mulberry32 } from './layout';
/** Fresh destinations only: peek/prewarm/retry and history never consume a slot. */
export class CityBag {
  private remaining: string[] = [];
  private last: string | null = null;
  private failed = new Set<string>();
  private rng: () => number;
  constructor(private readonly ids: readonly string[], seed: number) { this.rng = mulberry32(seed ^ 0x43a9b17); }
  peek(available: ReadonlySet<string>, current: string | null, avoid: ReadonlySet<string> = new Set()): string | null {
    if (!this.remaining.length) {
      this.remaining = this.ids.filter(id => !this.failed.has(id));
      for (let i = this.remaining.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [this.remaining[i], this.remaining[j]] = [this.remaining[j], this.remaining[i]]; }
      if (this.remaining[0] === this.last && this.remaining.length > 1) [this.remaining[0], this.remaining[1]] = [this.remaining[1], this.remaining[0]];
    }
    const candidates = this.remaining.filter(id => available.has(id));
    return candidates.find(id => id !== current && id !== this.last && !avoid.has(id)) ?? candidates.find(id => id !== current && id !== this.last) ?? candidates.find(id => id !== current) ?? candidates[0] ?? null;
  }
  /** A confirmed session failure retires its slot; temporary availability and peeks never do. */
  excludeFailed(id: string) { this.failed.add(id); this.remaining = this.remaining.filter(candidate => candidate !== id); }
  arrive(id: string) { if (!this.ids.includes(id)) return; if (!this.remaining.length) this.peek(new Set(this.ids), null); const i = this.remaining.indexOf(id); if (i >= 0) { this.remaining.splice(i, 1); this.last = id; } }
}

/** Opening and later destinations use the same seeded bag. */
export function openingCity(ids: readonly string[], seed: number): string {
  const id = new CityBag(ids, seed).peek(new Set(ids), null);
  if (!id) throw new Error("Journey needs an active city");
  return id;
}
