import React, { useId, useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export const SERIES = ['rgb(var(--series-1))', 'rgb(var(--series-2))', 'rgb(var(--series-3))', 'rgb(var(--series-4))'];

export interface ChartPoint {
  t: number;
  p: number;
}

export interface ChartSeries {
  label: string;
  history: ChartPoint[];
}

// One row per timestamp: `t` plus each series' price under `s0`, `s1`, ...
interface ChartRow {
  t: number;
  [seriesKey: string]: number | undefined;
}

// What recharts passes to a custom tooltip; only the fields read here.
interface ChartTipProps {
  active?: boolean;
  payload?: Array<{ dataKey: string; stroke: string; value: number }>;
  label?: number;
  series?: ChartSeries[];
}

interface ProbabilityChartProps {
  series?: ChartSeries[];
  height?: number;
  accent?: string;
  rangeClass?: string;
  label?: string;
}

const RANGES = [
  { id: '1D', ms: 86400000 },
  { id: '1W', ms: 7 * 86400000 },
  { id: '1M', ms: 30 * 86400000 },
  { id: 'All', ms: Infinity },
];

const ChartTip = ({ active, payload, label, series }: ChartTipProps) => {
  if (!active || !payload?.length) return null;
  return (
    <div className='border border-border-strong bg-surface-1 px-3 py-2 text-caption shadow-overlay'>
      <p className='mb-1 text-fg-muted'>{new Date(label!).toLocaleString('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>
      {payload.map((p, i) => (
        <p key={p.dataKey} className='flex items-center gap-2 text-fg'>
          <span className='h-2 w-2' style={{ background: p.stroke }} />
          {series?.[i]?.label ? `${series[i].label} ` : ''}
          {Math.round(p.value * 100)}%
        </p>
      ))}
    </div>
  );
};

// The current price as a white tag on the right edge of the plot, like a terminal's last-trade marker.
const PriceTag = ({ value, viewBox }: { value: number; viewBox?: { x: number; y: number; width: number } }) => {
  if (!viewBox) return null;
  // Inside the plot's right edge, so it never covers the axis numbers.
  const x = viewBox.x + viewBox.width - 42;
  return (
    <g>
      <rect x={x} y={viewBox.y - 11} width={40} height={22} style={{ fill: 'rgb(var(--fg))' }} />
      <text x={x + 20} y={viewBox.y + 1} textAnchor='middle' dominantBaseline='middle' style={{ fill: 'rgb(var(--canvas))', fontFamily: "'PC VGA', monospace", fontSize: '0.875rem' }}>
        {Math.round(value * 100)}
      </text>
    </g>
  );
};

// Probability over time. `series` is [{ label, history: [{t,p}] }]; one series renders as a filled area.
const ProbabilityChart = ({ series = [], height = 320, accent = 'rgb(var(--fg))', rangeClass = '', label = 'Chance over time' }: ProbabilityChartProps) => {
  const [range, setRange] = useState('All');
  const gid = useId().replace(/:/g, '');
  const data = useMemo(() => {
    const cutoff = Date.now() - RANGES.find((r) => r.id === range)!.ms;
    const times = [...new Set(series.flatMap((s) => s.history.map((h) => h.t)))].sort((a, b) => a - b);
    const inRange = times.filter((t) => t >= cutoff);
    // Each series at time t holds its last value at or before t, so the line starts at the price in effect at the cutoff.
    const at = (t: number) => {
      const row: ChartRow = { t };
      series.forEach((s, i) => {
        const last = [...s.history].reverse().find((h) => h.t <= t);
        row[`s${i}`] = last ? last.p : s.history[0]?.p;
      });
      return row;
    };
    const rows = (inRange.length ? inRange : times.slice(-1)).map(at);
    if (rows.length) rows.push({ ...rows[rows.length - 1], t: Date.now() });
    if (rows.length && Number.isFinite(cutoff) && rows[0].t > cutoff) rows.unshift(at(cutoff));
    return rows;
  }, [series, range]);
  const single = series.length === 1;
  const axisTick = { fill: 'rgb(var(--fg-muted))', fontSize: '0.8125rem', fontFamily: "'PC VGA', monospace" };
  const last = single ? data[data.length - 1]?.s0 : undefined;
  const grid = <CartesianGrid vertical={false} stroke='rgb(var(--border-subtle))' strokeDasharray='2 4' />;
  const fmtX = (t: number) => (range === '1D' ? new Date(t).toLocaleTimeString('en', { hour: 'numeric' }) : new Date(t).toLocaleDateString('en', { month: 'short', day: 'numeric' }));
  return (
    <div>
      <div style={{ height }} role='img' aria-label={`${label}: ${series.map((s) => `${s.label} ${Math.round((s.history[s.history.length - 1]?.p ?? 0) * 100)}%`).join(', ')}`}>
        <ResponsiveContainer>
          {single ? (
            <AreaChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={gid} x1='0' x2='0' y1='0' y2='1'>
                  <stop offset='0%' stopColor='rgb(var(--ring-pie))' stopOpacity={0.9} />
                  <stop offset='100%' stopColor='rgb(var(--strip))' stopOpacity={0.12} />
                </linearGradient>
              </defs>
              {grid}
              <XAxis dataKey='t' type='number' scale='time' domain={['dataMin', 'dataMax']} tickFormatter={fmtX} tick={axisTick} axisLine={{ stroke: 'rgb(var(--border-strong))' }} tickLine={false} minTickGap={48} />
              <YAxis orientation='right' domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tickFormatter={(v) => `${v * 100}`} tick={axisTick} axisLine={{ stroke: 'rgb(var(--border-strong))' }} tickLine={false} width={48} />
              <Tooltip content={<ChartTip />} cursor={{ stroke: 'rgb(var(--border-strong))', strokeDasharray: '3 3' }} />
              <Area type='stepAfter' dataKey='s0' stroke={accent} strokeWidth={2} fill={`url(#${gid})`} isAnimationActive={false} />
              {last !== undefined && <ReferenceLine y={last} stroke='none' ifOverflow='visible' label={<PriceTag value={last} />} />}
            </AreaChart>
          ) : (
            <LineChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
              {grid}
              <XAxis dataKey='t' type='number' scale='time' domain={['dataMin', 'dataMax']} tickFormatter={fmtX} tick={axisTick} axisLine={{ stroke: 'rgb(var(--border-strong))' }} tickLine={false} minTickGap={48} />
              <YAxis orientation='right' domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tickFormatter={(v) => `${v * 100}`} tick={axisTick} axisLine={{ stroke: 'rgb(var(--border-strong))' }} tickLine={false} width={48} />
              <Tooltip content={<ChartTip series={series} />} cursor={{ stroke: 'rgb(var(--border-strong))', strokeDasharray: '3 3' }} />
              {series.map((s, i) => <Line key={s.label} type='stepAfter' dataKey={`s${i}`} stroke={SERIES[i % 4]} strokeWidth={2.25} dot={false} isAnimationActive={false} />)}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
      <div className={`mt-3 flex gap-1 ${rangeClass}`} role='group' aria-label='Chart range'>
        {RANGES.map((r) => (
          <button key={r.id} type='button' onClick={() => setRange(r.id)} aria-pressed={range === r.id} className={`px-2.5 py-0.5 text-caption transition-colors ${range === r.id ? 'bg-fg text-canvas' : 'text-fg-muted hover:bg-surface-2 hover:text-fg'}`}>
            {r.id}
          </button>
        ))}
      </div>
    </div>
  );
};

export default ProbabilityChart;
