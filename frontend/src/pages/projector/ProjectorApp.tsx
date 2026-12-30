import React, { useEffect, useId, useState } from 'react';
import { useSearchParams } from 'react-router';
import { usePublicName } from '../../components/users/UserName';
import { useWall } from './useWall';
import type { Lot, Trade, Wall } from './useWall';
import './projector.css';

// /projector: the HQ wall from the terminal mockup, arrangement A (the projection between four screens), with live
// market data. By default all five screens share one picture that fills the projector. ?screen=lots, session,
// projection, chart or tape shows one of them alone, for a wall that drives each screen separately.

const SCREENS = ['lots', 'session', 'projection', 'chart', 'tape'] as const;
type Screen = (typeof SCREENS)[number];

const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// The same seeded dither as the app's RayRing; with motion allowed, the undecided rays flicker on every tick instead.
const dither = (i: number, p: number) => {
  const x = Math.sin(i * 12.9898 + p * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const at = (i: number, r: number) => {
  const a = (i * 3.6 * Math.PI) / 180;
  return [(50 + r * Math.sin(a)).toFixed(1), (50 - r * Math.cos(a)).toFixed(1)];
};

interface RingProps {
  c: number;
  label?: React.ReactNode;
  sub?: React.ReactNode;
  scale?: boolean;
  className?: string;
}

/** The mockup's ring: a hundred rays lit up to the chance, a red hand on it and a halftone pie inside. */
const Ring = ({ c, label, sub, scale = false, className = '' }: RingProps) => {
  const id = useId().replace(/:/g, '');
  const p = Math.max(0, Math.min(100, c));
  const hand = Math.min(99, p);
  const w = Math.round((1 - Math.abs(p - 50) / 50) * 14);
  const lit = (i: number) => i < p - w || (i < p + w && (reduceMotion ? dither(i, p) : Math.random()) < (p + w - i) / (2 * w + 1));
  const rays = [];
  for (let i = 0; i < 100; i += 1) {
    const on = lit(i);
    const [x1, y1] = at(i, i === hand ? 36 : 42);
    const [x2, y2] = at(i, i === hand ? 49.5 : on ? 48 : 45);
    rays.push(<line key={i} className={i === hand ? 'r-hand' : on ? 'r-lit' : 'r-dim'} x1={x1} y1={y1} x2={x2} y2={y2} />);
  }
  if (scale) {
    for (let i = 0; i < 100; i += 5) {
      const [x1, y1] = at(i, 41);
      const [x2, y2] = at(i, i % 25 ? 39.5 : 38.5);
      rays.push(<line key={`t${i}`} className='tk' x1={x1} y1={y1} x2={x2} y2={y2} />);
      if (i % 25 === 0) {
        const [x, y] = at(i, 34.5);
        rays.push(<text key={`s${i}`} className='sc' x={x} y={y}>{i}</text>);
      }
    }
  }
  const ang = (Math.min(p, 99.9) * 3.6 * Math.PI) / 180;
  const pie = p > 0 ? `M50 50L50 18A32 32 0 ${p > 50 ? 1 : 0} 1 ${(50 + 32 * Math.sin(ang)).toFixed(1)} ${(50 - 32 * Math.cos(ang)).toFixed(1)}Z` : null;
  return (
    <div className={`clk ${scale ? '' : 'bare'} ${className}`}>
      <svg viewBox='0 -3 100 106' aria-hidden='true'>
        <pattern id={id} width='2.6' height='2.6' patternUnits='userSpaceOnUse'>
          <circle className='pd' cx='1.3' cy='1.3' r='.75' />
        </pattern>
        {pie && <path d={pie} fill={`url(#${id})`} />}
        {rays}
        <path className='north' d='M50 .7L47.5-2.8H52.5Z' />
      </svg>
      <div className='mid'>
        <b>{p}</b>
        {label && <span>{label}</span>}
        {sub && <em>{sub}</em>}
      </div>
    </div>
  );
};

/** A guest's chosen name, never their username (which is their login). */
const Who = ({ username }: { username: string }) => {
  const { data } = usePublicName(username);
  return <span className='nm'>{data?.displayName || '…'}</span>;
};

const sign = (d: number) => (d > 0 ? '+' : '') + d;
const dir = (d: number) => (d < 0 ? 'dn' : 'up');
const side = (lot: Lot | undefined, t: Trade) => (t.outcome === 'NO' ? lot?.no : t.outcome === 'YES' ? lot?.yes : t.outcome) || t.outcome;
const verb = (t: Trade) => (t.amount < 0 ? 'sold' : 'bought');

/** Points of chance moved over the last eight trades. */
const change = (lot: Lot, trades: Trade[] = []) => {
  if (!trades.length) return 0;
  const ref = trades.length > 8 ? trades[trades.length - 9].probability : trades[0].probability;
  return lot.c - Math.round(ref * 100);
};

const Head = ({ a, b }: { a: React.ReactNode; b: React.ReactNode }) => (
  <div className='ph'>
    <b>{a}</b>
    <span>{b}</span>
  </div>
);

const Bought = ({ t, wall }: { t: Trade; wall: Wall }) => (
  <>
    <Who username={t.username} /> {verb(t)} {side(wall.byId.get(t.marketId), t)}
  </>
);

const Log = ({ wall, n }: { wall: Wall; n: number }) => (
  <div className='log'>
    {wall.log.slice(0, n).map((t) => {
      const up = (t.outcome === 'YES') === t.amount >= 0;
      return (
        <span key={`${t.marketId}-${t.t}-${t.username}`}>
          <span className={up ? 'up' : 'dn'}>{up ? '▲' : '▼'}</span> <Bought t={t} wall={wall} /> {Math.abs(t.amount)} · {wall.byId.get(t.marketId)?.code}
        </span>
      );
    })}
  </div>
);

const hitId = (wall: Wall) => wall.log[0]?.marketId;

const Lots = ({ wall }: { wall: Wall }) => {
  const total = wall.open.reduce((s, l) => s + l.volume, 0);
  // As many as the screen holds; the rest are cut at the bottom.
  const rows = [...wall.open].sort((a, b) => b.volume - a.volume || a.id - b.id).slice(0, 24);
  const hit = hitId(wall);
  return (
    <>
      <Head a='Lots' b={`vol ${total}`} />
      <div className='tbl wtbl'>
        <span className='h'>Lot</span>
        <span className='h'>Bet</span>
        <span className='h n'>Yes</span>
        <span className='h n'>No</span>
        <span className='h n'>Chg</span>
        {rows.map((l) => {
          const d = change(l, wall.trades.get(l.id));
          return (
            <React.Fragment key={l.id}>
              <span>{l.code}</span>
              <span>{l.title}</span>
              <span className={`n num${l.id === hit ? ' hit' : ''}`}>{l.c}</span>
              <span className='n num o'>{100 - l.c}</span>
              <span className={`n num ${dir(d)}`}>{sign(d)}</span>
            </React.Fragment>
          );
        })}
      </div>
    </>
  );
};

const Session = ({ wall }: { wall: Wall }) => {
  const hit = hitId(wall);
  return (
    <>
      <Head a='Session' b='newest trade on top' />
      <div className='sess'>
        {wall.wall.slice(0, 8).map((l) => {
          const recent = (wall.trades.get(l.id) || []).slice(-4).reverse();
          return (
            <div key={l.id} className={`trk${l.id === hit ? ' hit' : ''}`}>
              <b>{l.code}</b>
              {[0, 1, 2, 3].map((j) =>
                recent[j] ? (
                  <span key={j} className={`clip ${recent[j].outcome === 'YES' ? 'yes' : 'no'}`}>{Math.abs(recent[j].amount)}</span>
                ) : (
                  <span key={j} className='clip' />
                ),
              )}
              <div className='meter'>
                <i style={{ height: `${l.c}%` }} />
              </div>
              <span className='num'>{l.c}</span>
            </div>
          );
        })}
      </div>
    </>
  );
};

// Places for up to ten rings on the net, from the mockup.
const SPOT = [[20, 22], [47, 17], [76, 22], [87, 52], [62, 48], [36, 52], [13, 70], [31, 84], [59, 82], [84, 84]];

const Projection = ({ wall }: { wall: Wall }) => {
  const place = new Map(wall.wall.map((l, i) => [l.id, SPOT[i]]));
  const hit = hitId(wall);
  const last = wall.log[0];
  const lot = last ? wall.byId.get(last.marketId) : wall.wall[0];
  return (
    <>
      <Head a='A line joins bets one guest traded' b={`${wall.links.length} lines`} />
      <div className='split'>
        <div className='net'>
          <svg viewBox='0 0 100 100' preserveAspectRatio='none' aria-hidden='true'>
            {wall.links.map(([a, b]) => {
              const pa = place.get(a);
              const pb = place.get(b);
              return pa && pb ? <line key={`${a}-${b}`} x1={pa[0]} y1={pa[1]} x2={pb[0]} y2={pb[1]} vectorEffect='non-scaling-stroke' /> : null;
            })}
          </svg>
          {wall.wall.map((l) => {
            const [x, y] = place.get(l.id)!;
            return (
              <div key={l.id} className={`node${l.id === hit ? ' hit' : ''}`} style={{ left: `${x}%`, top: `${y}%` }}>
                <Ring c={l.c} />
                <span>{l.code}</span>
              </div>
            );
          })}
        </div>
        <div className='pside'>
          {lot ? <Ring c={lot.c} scale label={lot.title} sub={last ? <Bought t={last} wall={wall} /> : 'no trades yet'} /> : null}
          <Log wall={wall} n={10} />
        </div>
      </div>
    </>
  );
};

const Chart = ({ wall }: { wall: Wall }) => {
  const id = useId().replace(/:/g, '');
  const lot = (wall.log[0] && wall.byId.get(wall.log[0].marketId)) || wall.wall[0];
  if (!lot) return <Head a='GP' b='last 30 trades' />;
  const trades = (wall.trades.get(lot.id) || []).slice(-30);
  const h = trades.length ? trades.map((t) => t.probability) : [lot.c / 100];
  const va = trades.map((t) => Math.abs(t.amount));
  const n = h.length;
  const x = (i: number) => ((i / Math.max(1, n - 1)) * 100).toFixed(2);
  const y = (v: number) => (100 - v * 100).toFixed(2);
  const pts = n === 1 ? `0,${y(h[0])} 100,${y(h[0])}` : h.map((v, i) => (i ? `${x(i)},${y(h[i - 1])} ` : '') + `${x(i)},${y(v)}`).join(' ');
  const vmax = Math.max(...va, 1);
  const bw = 100 / Math.max(1, va.length);
  const d = change(lot, wall.trades.get(lot.id));
  return (
    <>
      <Head a={`${lot.code} GP`} b='last 30 trades' />
      <div className='gp'>
        <div className='q2'>
          <span>{lot.title}</span>
          <span className={`num ${dir(d)}`}>{lot.c}% {sign(d)}</span>
        </div>
        <div className='plot'>
          <i style={{ top: 0 }}>100</i>
          <i style={{ top: '50%' }}>50</i>
          <i style={{ top: '100%' }}>0</i>
          <i className='now' style={{ top: `${100 - lot.c}%` }}>{lot.c}</i>
          <svg viewBox='0 0 100 100' preserveAspectRatio='none' aria-hidden='true'>
            <defs>
              <linearGradient id={id} x1='0' x2='0' y1='0' y2='1'>
                <stop offset='0' stopColor='var(--gfill)' />
                <stop offset='1' stopColor='var(--gfill2)' stopOpacity='.2' />
              </linearGradient>
            </defs>
            {[25, 50, 75].map((g) => <line key={g} className='gl' x1='0' x2='100' y1={g} y2={g} vectorEffect='non-scaling-stroke' />)}
            <polygon fill={`url(#${id})`} points={`0,100 ${pts} 100,100`} />
            <polyline className='ln' points={pts} vectorEffect='non-scaling-stroke' />
          </svg>
        </div>
        <div className='plot'>
          <i style={{ top: 0 }}>{vmax}</i>
          <svg viewBox='0 0 100 100' preserveAspectRatio='none' aria-hidden='true'>
            {trades.map((t, i) => (
              <rect key={i} className={`vb${t.outcome === 'YES' ? ' y' : ''}`} x={(i * bw + bw * 0.2).toFixed(2)} width={(bw * 0.6).toFixed(2)} y={(100 - (va[i] / vmax) * 100).toFixed(2)} height={((va[i] / vmax) * 100).toFixed(2)} />
            ))}
          </svg>
        </div>
      </div>
    </>
  );
};

const berlin = (now: number) => new Date(now).toLocaleTimeString('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', second: '2-digit' });

const Tape = ({ wall, now }: { wall: Wall; now: number }) => (
  <>
    <Head a='Hall time, Berlin' b={`${wall.open.length} lots open`} />
    <div className='time'>{berlin(now)}</div>
    <Log wall={wall} n={30} />
  </>
);

const ProjectorApp = () => {
  const wall = useWall();
  const [now, setNow] = useState(Date.now());
  const [params] = useSearchParams();
  const only = SCREENS.find((s) => s === params.get('screen')) as Screen | undefined;

  // Once a second: the hall clock, and a fresh flicker on the undecided rays.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const before = document.title;
    document.title = 'Casino Transmediale · HQ wall';
    return () => {
      document.title = before;
    };
  }, []);

  // Double-click toggles full screen; there is nothing else to click.
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const body = (s: Screen) => {
    if (!wall.ready) return <div className='empty'>{wall.error ? 'Waiting for the market…' : 'Loading the market…'}</div>;
    if (!wall.open.length) return <div className='empty'>No open markets</div>;
    if (s === 'lots') return <Lots wall={wall} />;
    if (s === 'session') return <Session wall={wall} />;
    if (s === 'projection') return <Projection wall={wall} />;
    if (s === 'chart') return <Chart wall={wall} />;
    return <Tape wall={wall} now={now} />;
  };
  const screen = (s: Screen) => (
    <div key={s} className={`scr ${s === 'projection' ? 'proj' : 'lcd'}`} aria-label={s}>
      <div className='in'>{body(s)}</div>
    </div>
  );

  return (
    // Always the dark terminal, whatever the site theme.
    <div data-theme='dark' className={`pj ${only ? 'one' : 'wall'}`} onDoubleClick={toggleFullscreen}>
      {only ? (
        screen(only)
      ) : (
        <>
          <div className='col'>
            {screen('lots')}
            {screen('session')}
          </div>
          {screen('projection')}
          <div className='col'>
            {screen('chart')}
            {screen('tape')}
          </div>
        </>
      )}
    </div>
  );
};

export default ProjectorApp;
