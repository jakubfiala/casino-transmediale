import React, { useId } from 'react';

interface RayRingProps {
  /** Chance from 0 to 1. */
  p: number;
  /** Width and height in px at a 16px root (it scales with the root); omit to fill the parent's width. */
  size?: number;
  /** Shows the 0/25/50/75 scale and ticks inside the rays. */
  scale?: boolean;
  /** Large figure in the middle; defaults to the percentage. Pass null for none. */
  value?: React.ReactNode;
  label?: React.ReactNode;
  sub?: React.ReactNode;
  className?: string;
  /** Font size of the middle figure, relative to the ring's own font size. */
  valueScale?: number;
  ariaLabel?: string;
}

// Rays are lit up to the chance, with a dithered edge so the boundary reads like a lamp array.
// The dither is seeded by the ray index and the chance, so the same value always draws the same ring.
const dither = (i: number, p: number) => {
  const x = Math.sin(i * 12.9898 + p * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const at = (i: number, r: number) => {
  const a = (i * 3.6 * Math.PI) / 180;
  return [50 + r * Math.sin(a), 50 - r * Math.cos(a)].map((n) => n.toFixed(1));
};

/** A ring of a hundred rays with a red hand at the current chance and a halftone pie behind the figure. */
const RayRing = ({ p, size, scale = false, value, label, sub, className = '', valueScale, ariaLabel }: RayRingProps) => {
  const id = useId().replace(/:/g, '');
  // Small rings carry a relatively larger figure so it stays legible.
  const figureScale = valueScale ?? (size && size < 80 ? 1.45 : 1);
  const pc = Math.round(Math.min(1, Math.max(0, Number(p) || 0)) * 100);
  const hand = Math.min(99, pc);
  const w = Math.round((1 - Math.abs(pc - 50) / 50) * 14);
  const lit = (i: number) => i < pc - w || (i < pc + w && dither(i, pc) < (pc + w - i) / (2 * w + 1));

  const rays = [];
  for (let i = 0; i < 100; i += 1) {
    const isHand = i === hand;
    const on = lit(i);
    const [x1, y1] = at(i, isHand ? 36 : 42);
    const [x2, y2] = at(i, isHand ? 49.5 : on ? 48 : 45);
    rays.push(
      <line
        key={i}
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        style={{ stroke: `rgb(var(${isHand ? '--ring-hand' : on ? '--ring-lit' : '--ring-dim'}))` }}
        strokeWidth={isHand ? 1.9 : on ? 1.05 : 0.7}
      />,
    );
  }
  const ticks = [];
  if (scale) {
    for (let i = 0; i < 100; i += 5) {
      const [x1, y1] = at(i, 41);
      const [x2, y2] = at(i, i % 25 ? 39.5 : 38.5);
      ticks.push(<line key={`t${i}`} x1={x1} y1={y1} x2={x2} y2={y2} style={{ stroke: 'rgb(var(--fg-muted))' }} strokeWidth={0.5} />);
      if (i % 25 === 0) {
        const [x, y] = at(i, 34.5);
        ticks.push(
          <text key={`s${i}`} x={x} y={y} textAnchor='middle' dominantBaseline='central' style={{ fill: 'rgb(var(--fg-muted))', font: "5px 'PC VGA', monospace" }}>
            {i}
          </text>,
        );
      }
    }
  }
  const ang = (Math.min(pc, 99.9) * 3.6 * Math.PI) / 180;
  const pie = pc > 0 ? `M50 50L50 18A32 32 0 ${pc > 50 ? 1 : 0} 1 ${(50 + 32 * Math.sin(ang)).toFixed(1)} ${(50 - 32 * Math.cos(ang)).toFixed(1)}Z` : null;
  const figure = value === undefined ? pc : value;

  return (
    <div
      className={`relative aspect-square shrink-0 ${className}`}
      style={size ? { width: `${size / 16}rem`, height: `${size / 16}rem`, fontSize: `${size / 16 / 5.2}rem` } : { containerType: 'inline-size' }}
      role='img'
      aria-label={ariaLabel ?? `${pc}% chance`}
    >
      <svg viewBox='0 -3 100 106' className='block h-full w-full' aria-hidden='true'>
        <pattern id={id} width='2.6' height='2.6' patternUnits='userSpaceOnUse'>
          <circle cx='1.3' cy='1.3' r='0.75' style={{ fill: 'rgb(var(--ring-pie))' }} opacity='0.38' />
        </pattern>
        {pie && <path d={pie} fill={`url(#${id})`} />}
        {rays}
        {ticks}
        <path d='M50 .7L47.5-2.8H52.5Z' style={{ fill: 'rgb(var(--fg-muted))' }} />
      </svg>
      {(figure !== null || label || sub) && (
        <div className={`absolute flex flex-col items-center justify-center text-center ${scale ? 'inset-[22%]' : 'inset-0'}`} style={size ? undefined : { fontSize: '19.2cqw' }} aria-hidden='true'>
          {figure !== null && (
            <span className='font-num leading-[0.9] text-fg [text-shadow:0_0_0.25em_rgb(var(--canvas)),0_0_0.25em_rgb(var(--canvas))]' style={{ fontSize: `${figureScale}em` }}>
              {figure}
            </span>
          )}
          {label && <span className='mt-[0.1em] font-gothic text-[0.62em] leading-none text-label'>{label}</span>}
          {sub && <span className='mt-[0.15em] text-[0.36em] leading-none text-accent-fg'>{sub}</span>}
        </div>
      )}
    </div>
  );
};

export default RayRing;
