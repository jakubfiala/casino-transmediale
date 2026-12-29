// 8x8 Bayer matrix: the threshold each cell of the ordered dither compares against, between 0 and 1.
const BAYER = (() => {
  let m = [[0]];
  while (m.length < 8) {
    const quad = (add: number) => m.map((row) => row.map((v) => v * 4 + add));
    const [a, b, c, d] = [quad(0), quad(2), quad(3), quad(1)];
    m = [...a.map((row, y) => [...row, ...b[y]]), ...c.map((row, y) => [...row, ...d[y]])];
  }
  return m.map((row) => row.map((v) => (v + 0.5) / 64));
})();

const smoothstep = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Whether a cell is lit: ripples from the middle at `t` seconds, dimmer in the centre so text on top stays readable. */
export const rippleLit = (x: number, y: number, w: number, h: number, t: number) => {
  // Scaled for a 112x63 grid; other sizes show more or less of the same round ripples.
  const dx = (x - w / 2) / 112;
  const dy = (y - h / 2) / 63;
  const wave = 0.5 + 0.5 * Math.sin(Math.hypot(dx * 1.6, dy) * 22 - t * 2.4 + Math.sin(Math.atan2(dy, dx) * 3 + t * 0.4) * 0.7);
  return wave * (0.3 + 0.55 * smoothstep(0.05, 0.5, Math.hypot(dx * 1.4, dy))) > BAYER[y & 7][x & 7];
};
