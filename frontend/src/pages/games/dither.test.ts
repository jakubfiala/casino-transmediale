import { describe, expect, it } from 'vitest';
import { rippleLit } from './dither';

const W = 112;
const H = 63;
const frame = (t: number) => Array.from({ length: W * H }, (_, i) => rippleLit(i % W, Math.floor(i / W), W, H, t));
const share = (cells: boolean[]) => cells.filter(Boolean).length / cells.length;

describe('rippleLit', () => {
  it('mixes both colours and moves', () => {
    const now = frame(0);
    expect(share(now)).toBeGreaterThan(0.2);
    expect(share(now)).toBeLessThan(0.6);
    expect(frame(1)).not.toEqual(now);
  });

  it('stays dimmer behind the title than at the edges', () => {
    const times = Array.from({ length: 20 }, (_, i) => i / 4);
    const cells = times.flatMap((t) => frame(t).map((lit, i) => ({ lit, r: Math.hypot((i % W) - W / 2, Math.floor(i / W) - H / 2) })));
    const near = share(cells.filter((c) => c.r < 12).map((c) => c.lit));
    const far = share(cells.filter((c) => c.r > 40).map((c) => c.lit));
    expect(near).toBeLessThan(far);
  });
});
