import React, { useMemo } from 'react';
import { Link } from 'react-router';
import { useQueries } from '@tanstack/react-query';
import { API_URL } from '../../config';
import { backgroundJson } from '../../api/backgroundFetch';
import { queryKeys } from '../../api/queryKeys';
import { useMarketFeed } from '../markets/useMarketFeed';
import { isOpen } from '../markets/MarketCard';
import { pct } from '../markets/MarketKit';
import UserName from '../users/UserName';
import { getMarketLabels } from '../../utils/labelMapping';
import { formatRelative } from '../../utils/format';
import type { ReactNode } from 'react';
import type { BinaryCard } from '../markets/useMarketFeed';
import type { MarketBet } from '../../api/types';

// How many of the most-traded markets to read recent trades from. Each is one paced request, cached for a minute.
const TRADE_SOURCES = 4;

const short = (title = '', max = 52) => (title.length > max ? `${title.slice(0, max - 1).trimEnd()}…` : title);

interface Item {
  key: string;
  node: ReactNode;
}

const Sep = () => <span className='px-3 opacity-60' aria-hidden='true'>·</span>;

/**
 * The grey message line under the top bar, as a terminal ticker: a greeting, then the most traded open markets,
 * the latest trades on them, and what closes soonest. Scrolls when it is longer than the screen; pauses on hover or focus.
 */
const MarketTicker = ({ greeting }: { greeting: string }) => {
  const { cards } = useMarketFeed({ status: 'active' });
  const open = useMemo(() => cards.filter((c): c is BinaryCard => c.kind === 'binary' && isOpen(c.market)), [cards]);
  const mostTraded = useMemo(() => [...open].sort((a, b) => b.volume - a.volume), [open]);
  const sources = mostTraded.slice(0, TRADE_SOURCES).filter((c) => c.marketId);

  const trades = useQueries({
    queries: sources.map((card) => ({
      queryKey: queryKeys.market(card.marketId!).concat('bets', 'ticker'),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        backgroundJson<{ result?: MarketBet[] } | MarketBet[]>(`${API_URL}/v0/markets/bets/${card.marketId}`, { signal }).then((body) => (Array.isArray(body) ? body : body?.result || [])),
      staleTime: 60_000,
      retry: false,
    })),
    combine: (results) =>
      results
        .flatMap((r, i) => (r.data || []).map((bet) => ({ bet, card: sources[i] })))
        .sort((a, b) => new Date(b.bet.placedAt).getTime() - new Date(a.bet.placedAt).getTime())
        .slice(0, 6),
  });

  const closing = useMemo(
    () => open.filter((c) => c.closes && new Date(c.closes).getTime() > Date.now()).sort((a, b) => new Date(a.closes!).getTime() - new Date(b.closes!).getTime()).slice(0, 2),
    [open],
  );

  const items: Item[] = [{ key: 'hello', node: greeting }];
  const top = mostTraded.slice(0, 3);
  const link = (card: BinaryCard, children: ReactNode) => (
    <Link to={card.href} className='hover:underline'>
      {children}
    </Link>
  );
  if (top[0]) items.push({ key: `top-${top[0].key}`, node: link(top[0], <>Most traded: {short(top[0].title)} <span className='font-num'>{pct(top[0].p)}</span></>) });
  const trade = ({ bet, card }: { bet: MarketBet; card: BinaryCard }, i: number) => {
    const labels = getMarketLabels(card.market);
    const side = bet.outcome === 'NO' ? labels.no : bet.outcome === 'YES' ? labels.yes : bet.outcome;
    items.push({
      key: `trade-${i}-${bet.placedAt}`,
      node: link(card, <><UserName username={bet.username} /> {bet.amount < 0 ? 'sold' : 'bought'} {Math.abs(bet.amount)} {side} on {short(card.title, 40)}</>),
    });
  };
  trades.slice(0, 3).forEach(trade);
  if (closing[0]) items.push({ key: `close-${closing[0].key}`, node: link(closing[0], <>Closing soon: {short(closing[0].title)} {formatRelative(closing[0].closes!)}</>) });
  top.slice(1).forEach((card) => items.push({ key: `top-${card.key}`, node: link(card, <>{short(card.title)} <span className='font-num'>{pct(card.p)}</span></>) }));
  trades.slice(3).forEach((t, i) => trade(t, i + 3));
  if (closing[1]) items.push({ key: `close-${closing[1].key}`, node: link(closing[1], <>Closing soon: {short(closing[1].title)} {formatRelative(closing[1].closes!)}</>) });

  const run = (copy: boolean) =>
    items.map((item, i) => (
      <React.Fragment key={`${copy ? 'b' : 'a'}-${item.key}`}>
        {i > 0 && <Sep />}
        <span>{item.node}</span>
      </React.Fragment>
    ));

  const moving = items.length > 1;
  return (
    <div role='marquee' className='market-ticker overflow-hidden whitespace-nowrap bg-msg py-0.5 text-body-sm uppercase text-on-msg' aria-label='Market ticker'>
      {moving ? (
        // Two copies side by side; the track moves by half its width so the loop is seamless. The copy is hidden from
        // screen readers and keyboard focus.
        <div className='market-ticker-track flex w-max' style={{ animationDuration: `${Math.max(30, items.length * 9)}s` }}>
          <div className='flex shrink-0 items-center px-4 sm:px-6 lg:px-8'>{run(false)}<Sep /></div>
          <div className='flex shrink-0 items-center px-4 sm:px-6 lg:px-8' aria-hidden='true' inert>{run(true)}<Sep /></div>
        </div>
      ) : (
        <p className='truncate px-4 sm:px-6 lg:px-8'>{greeting}</p>
      )}
    </div>
  );
};

export default MarketTicker;
