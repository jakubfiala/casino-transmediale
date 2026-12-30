import { useEffect, useMemo, useRef, useState } from 'react';
import { API_URL } from '../../config';
import { backgroundJson } from '../../api/backgroundFetch';
import { isOpen } from '../../components/markets/MarketCard';
import { getMarketLabels } from '../../utils/labelMapping';
import type { ListMarketsResponse, MarketBet, MarketOverview } from '../../api/types';

// The wall reads the market the way any guest's browser does, through the public API. The API allows about one
// request a second per IP, and the projector may share its IP with the HQ screens and the guests on the venue
// wifi, so it stays well under that: the market list every 10 s, and a market's trades only when its volume
// moved, plus one slow round-robin refresh so nothing goes stale.
const MARKETS_EVERY = 10_000;
const SWEEP_EVERY = 7_000;
const WALL_SIZE = 10;
const LINKS_KEPT = 11;

export interface Lot {
  id: number;
  title: string;
  code: string;
  yes: string;
  no: string;
  /** Chance of the first outcome, 0..100. */
  c: number;
  volume: number;
  traders: number;
}

export interface Trade extends MarketBet {
  marketId: number;
  t: number;
}

export interface Wall {
  ready: boolean;
  error: boolean;
  /** Every open binary market. */
  open: Lot[];
  /** The ten most traded open markets, in a stable order (by id) so their places on the wall do not jump. */
  wall: Lot[];
  byId: Map<number, Lot>;
  /** Trades per market, oldest first. */
  trades: Map<number, Trade[]>;
  /** All known trades on wall markets, newest first. */
  log: Trade[];
  /** Pairs of wall markets that one guest traded one after the other. */
  links: Array<[number, number]>;
}

const STOP = new Set(
  'will the a an be at in on of to for by and or is are does do did any its it this that with from more than before after into over under all three two one first final full new next least most same as get have has their there what who which whose when where how'.split(' '),
);

/** A short ticker code from the question, like HITO for "Will Hito Steyerl appear…". Duplicates get a digit. */
const codesFor = (markets: Array<{ id: number; title: string }>) => {
  const taken = new Set<string>();
  const out = new Map<number, string>();
  for (const { id, title } of [...markets].sort((a, b) => a.id - b.id)) {
    const words = title
      .normalize('NFKD')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter(Boolean);
    const word = words.find((w) => !STOP.has(w.toLowerCase()) && w.length > 1) || words[0] || `M${id}`;
    const base = word.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || `M${id}`;
    let code = base;
    for (let n = 2; taken.has(code); n += 1) code = `${base.slice(0, 3)}${n}`;
    taken.add(code);
    out.set(id, code);
  }
  return out;
};

const lotsFrom = (rows: MarketOverview[]): Lot[] => {
  const binary = rows.filter((r) => r?.market && r.market.outcomeType === 'BINARY' && !(r.market as { isMarketGroupAggregate?: boolean }).isMarketGroupAggregate && isOpen(r.market));
  const codes = codesFor(binary.map((r) => ({ id: r.market.id, title: r.market.questionTitle })));
  return binary.map((r) => {
    const labels = getMarketLabels(r.market);
    return {
      id: r.market.id,
      title: r.market.questionTitle,
      code: codes.get(r.market.id)!,
      yes: labels.yes,
      no: labels.no,
      c: Math.round((Number(r.lastProbability) || 0) * 100),
      volume: Math.round(Number(r.totalVolume) || 0),
      traders: Number(r.numUsers) || 0,
    };
  });
};

export const useWall = (): Wall => {
  const [open, setOpen] = useState<Lot[]>([]);
  const [trades, setTrades] = useState<Map<number, Trade[]>>(new Map());
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const seenVolume = useRef(new Map<number, number>());
  const due = useRef<number[]>([]);
  const wallIds = useRef<number[]>([]);

  const wall = useMemo(() => [...open].sort((a, b) => b.volume - a.volume || a.id - b.id).slice(0, WALL_SIZE).sort((a, b) => a.id - b.id), [open]);
  wallIds.current = wall.map((l) => l.id);

  useEffect(() => {
    const ctl = new AbortController();
    let sweep = 0;
    let busy = false;

    const loadTrades = async (id: number) => {
      const body = await backgroundJson<{ result?: MarketBet[] } | MarketBet[]>(`${API_URL}/v0/markets/bets/${id}`, { signal: ctl.signal });
      const list = (Array.isArray(body) ? body : body?.result || [])
        .map((b) => ({ ...b, marketId: id, t: new Date(b.placedAt).getTime() }))
        .sort((a, b) => a.t - b.t);
      setTrades((prev) => new Map(prev).set(id, list));
    };

    // One trade request at a time: markets whose volume moved first, otherwise the next one in the sweep.
    const pump = async () => {
      if (busy || ctl.signal.aborted) return;
      const ids = wallIds.current;
      if (!ids.length) return;
      let id = due.current.shift();
      if (id === undefined) {
        id = ids[sweep % ids.length];
        sweep += 1;
      }
      busy = true;
      try {
        await loadTrades(id);
      } catch {
        // Kept from the last good read; the sweep comes back to it.
      } finally {
        busy = false;
      }
      // Spaced out, so a burst of moved markets does not use up the shared rate limit.
      if (due.current.length) window.setTimeout(pump, 700);
    };

    const loadMarkets = async () => {
      try {
        const body = await backgroundJson<ListMarketsResponse>(`${API_URL}/v0/markets/active`, { signal: ctl.signal });
        const lots = lotsFrom(body?.markets || []);
        for (const lot of lots) {
          if (seenVolume.current.get(lot.id) !== lot.volume && !due.current.includes(lot.id)) due.current.push(lot.id);
          seenVolume.current.set(lot.id, lot.volume);
        }
        setOpen(lots);
        setReady(true);
        setError(false);
      } catch (e) {
        if (!ctl.signal.aborted) setError(true);
      }
    };

    loadMarkets().then(() => {
      // Only wall markets need trades; drop the rest from the queue once the wall is known.
      setTimeout(() => {
        due.current = due.current.filter((id) => wallIds.current.includes(id));
        pump();
      }, 0);
    });
    const marketsTimer = window.setInterval(() => {
      loadMarkets().then(() => {
        due.current = due.current.filter((id) => wallIds.current.includes(id));
        pump();
      });
    }, MARKETS_EVERY);
    const sweepTimer = window.setInterval(pump, SWEEP_EVERY);
    return () => {
      ctl.abort();
      window.clearInterval(marketsTimer);
      window.clearInterval(sweepTimer);
    };
  }, []);

  const byId = useMemo(() => new Map(open.map((l) => [l.id, l])), [open]);

  const log = useMemo(() => {
    const ids = new Set(wall.map((l) => l.id));
    return [...trades.values()].flat().filter((t) => ids.has(t.marketId)).sort((a, b) => b.t - a.t);
  }, [trades, wall]);

  const links = useMemo(() => {
    const out: Array<[number, number]> = [];
    const last = new Map<string, number>();
    for (const t of [...log].reverse()) {
      const prev = last.get(t.username);
      if (prev !== undefined && prev !== t.marketId) {
        const i = out.findIndex(([a, b]) => (a === prev && b === t.marketId) || (a === t.marketId && b === prev));
        if (i !== -1) out.splice(i, 1);
        out.push([prev, t.marketId]);
      }
      last.set(t.username, t.marketId);
    }
    return out.slice(-LINKS_KEPT);
  }, [log]);

  return { ready, error, open, wall, byId, trades, log, links };
};
