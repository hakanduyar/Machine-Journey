import { describe, it, expect } from 'vitest';
import { advanceGlobeLeg, globeLegClock, globeLegTime, legEase, LOCAL_CLOCK_END } from '../../src/journey/scale';
describe('local half of globe travel', () => {
  it('retains global half timing and shortens only the local half', () => {
    expect(LOCAL_CLOCK_END).toBeLessThan(.5);
    for (const t of [.5,.6,.8,.99]) expect(advanceGlobeLeg(t,.001)-t).toBeCloseTo(.001,10);
  });
  it('accelerates actual spatial ease toward the pane and reverses exactly', () => {
    const speeds = [.49,.4,.3,.2,.1,.01].map(t => (legEase(t)-legEase(advanceGlobeLeg(t,-.00001)))/.00001);
    for(let i=1;i<speeds.length;i++) expect(speeds[i]).toBeGreaterThan(speeds[i-1]);
    for(const t of [.02,.1,.2,.49,.5,.7,.95]) {
      expect(globeLegTime(globeLegClock(t))).toBeCloseTo(t,10);
      expect(advanceGlobeLeg(advanceGlobeLeg(t,.003),-.003)).toBeCloseTo(t,10);
    }
    expect(globeLegTime(0)).toBe(0); expect(globeLegTime(10)).toBe(1);
  });
  it('spatial retreat speed is ~6x the midpoint speed at the pane and joins the normal pace smoothly (exit fast -> normal, entry reverse)', () => {
    const h = 1e-6; // spatial ease advanced per unit of the shared clock: forward = exit direction from the pane
    const speed = (t: number) => (legEase(advanceGlobeLeg(t, h)) - legEase(advanceGlobeLeg(t, -h))) / (2 * h);
    const pane = (legEase(advanceGlobeLeg(0, h)) - 0) / h; const mid = speed(0.5);
    expect(mid).toBeCloseTo(1.325, 2);               // existing normal pace at the midpoint
    expect(pane / mid).toBeGreaterThan(5.8); expect(pane / mid).toBeLessThan(6.2);
    const xs = [0.001, 0.05, 0.1, 0.2, 0.3, 0.4, 0.45, 0.49, 0.499];
    for (let i = 1; i < xs.length; i++) expect(speed(xs[i])).toBeLessThan(speed(xs[i - 1]) + 1e-6); // monotone deceleration towards the midpoint
    expect(Math.abs(speed(0.5 - 1e-3) - speed(0.5 + 1e-3))).toBeLessThan(2e-3);   // first derivative of position continuous
    const slope = (t: number) => (speed(t + 1e-3) - speed(t - 1e-3)) / 2e-3;      // acceleration vanishes on both sides of the join
    expect(Math.abs(slope(0.4995))).toBeLessThan(0.1); expect(Math.abs(slope(0.5005))).toBeLessThan(0.1);
    expect(globeLegClock(0.5)).toBeCloseTo(LOCAL_CLOCK_END, 12); expect(advanceGlobeLeg(0.5, 0.2)).toBeCloseTo(0.7, 12);
    expect(advanceGlobeLeg(advanceGlobeLeg(0.5, -0.01), 0.01)).toBeCloseTo(0.5, 9); // reversible through the midpoint
  });
});
