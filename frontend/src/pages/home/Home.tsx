import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { getJson } from '../../api/queryFetch';
import { queryKeys } from '../../api/queryKeys';
import Icon from '../../components/ui/Icon';
import MarketCard, { MarketCardSkeleton, isOpen } from '../../components/markets/MarketCard';
import { RailList } from '../../components/markets/FeaturedHero';
import StonksBanner from '../../components/home/StonksBanner';
import type { TickerItem } from '../../components/home/StonksBanner';
import { useMarketFeed } from '../../components/markets/useMarketFeed';
import { TopicTile, pct } from '../../components/markets/MarketKit';
import { formatRelative } from '../../utils/format';
import type { QueryFunctionContext } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { HomeContent } from '../../api/types';
import type { Topic } from '../../components/markets/topics';
import Ad from '../../components/ad/Ad';

export const homeContentQuery = {
  queryKey: queryKeys.homeContent(),
  queryFn: ({ signal }: QueryFunctionContext) => getJson<HomeContent>('/v0/content/home', { signal, fallbackMessage: 'Failed to load homepage content.' }),
  staleTime: 5 * 60_000,
};

// Optional admin content; none (or a failed load) shows nothing.
const useHomeContent = () => {
  const { data } = useQuery(homeContentQuery);
  return { html: data?.html || '' };
};

const SectionHead = ({ id, title, to, linkLabel }: { id: string; title: ReactNode; to?: string; linkLabel?: ReactNode }) => (
  <div className='mb-4 flex items-end justify-between gap-4'>
    <h2 id={id} className='text-[1.375rem] font-bold tracking-[-0.02em] text-fg'>{title}</h2>
    {to && (
      <Link to={to} className='inline-flex items-center gap-1 rounded-sm text-body-sm font-semibold text-fg-secondary hover:text-fg'>
        {linkLabel}
        <Icon name='chevronRight' size={16} />
      </Link>
    )}
  </div>
);

function Home() {
  const content = useHomeContent();
  const feed = useMarketFeed({ status: 'active' });
  const open = useMemo(() => feed.cards.filter((c) => isOpen(c.market)), [feed.cards]);
  const trending = useMemo(() => [...open].sort((a, b) => b.volume - a.volume), [open]);
  const closing = useMemo(
    // The filter keeps only cards with a close date.
    () => open.filter((c) => c.closes).sort((a, b) => new Date(a.closes!).getTime() - new Date(b.closes!).getTime()).slice(0, 4).map((card) => ({ card, value: formatRelative(card.closes!) })),
    [open]
  );
  // The banner's ticker tape: the trending markets, shortened, with their odds.
  const tickers = useMemo<TickerItem[]>(
    () => trending.slice(0, 12).map((card) => {
      const title = card.title || 'Market';
      const label = title.length > 32 ? `${title.slice(0, 31)}…` : title;
      return card.kind === 'group'
        ? { label, value: `${card.answerCount} answers`, up: true }
        : { label, value: pct(card.p), up: card.p >= 0.5 };
    }),
    [trending]
  );
  const topics = useMemo(() => {
    const counts = new Map<string, { topic: Topic; count: number }>();
    open.forEach((c) => {
      if (!c.topic.slug) return;
      const entry = counts.get(c.topic.slug) || { topic: c.topic, count: 0 };
      entry.count += 1;
      counts.set(c.topic.slug, entry);
    });
    return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 8);
  }, [open]);

  return (
    <div className='space-y-12'>
      <StonksBanner tickers={tickers} />
      <div className='grid gap-8 lg:grid-cols-[minmax(0,1fr)_22.5rem] lg:items-start'>
        <section aria-labelledby='home-trending' className='min-w-0'>
          <SectionHead id='home-trending' title='Trending markets' to='/markets' linkLabel='All markets' />
          <div className='grid gap-4 sm:grid-cols-2'>
            {feed.loading
              ? Array.from({ length: 4 }, (_, k) => <MarketCardSkeleton key={k} />)
              : trending.slice(0, 8).map((card) => <MarketCard key={card.key} card={card} />)}
          </div>
        </section>
        <aside className='space-y-5' aria-label='Live markets'>
          <RailList
            title='Most traded'
            icon='flame'
            rows={trending.slice(0, 5).map((card) => ({ card, value: card.kind === 'group' ? `${card.answerCount} answers` : pct(card.p) }))}
            empty={feed.loading ? 'Loading markets…' : 'No open markets yet.'}
          />
          <RailList title='Closing soon' icon='clock' rows={closing} empty={feed.loading ? 'Loading markets…' : 'No open markets with a close date.'} />
        </aside>
      </div>

      {/* Optional content from Admin → CMS → Home Page. HTML is sanitised server-side by the CMS editor. */}
      {content.html && <div className='cms-content min-w-0' dangerouslySetInnerHTML={{ __html: content.html }} />}

      {topics.length > 0 && (
        <section aria-labelledby='home-topics'>
          <SectionHead id='home-topics' title='Browse by topic' />
          <ul className='grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'>
            {topics.map(({ topic, count }) => (
              <li key={topic.slug}>
                <Link to={`/markets/topic/${topic.slug}`} className='flex items-center gap-3 rounded-2xl border border-border-subtle bg-surface-1 p-3 transition-colors hover:border-border-strong'>
                  <TopicTile topic={topic} size={40} />
                  <span className='min-w-0'>
                    <span className='block truncate text-body-sm font-semibold text-fg'>{topic.label}</span>
                    <span className='text-caption text-fg-muted'>{count === 1 ? '1 open market' : `${count} open markets`}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Ad snippet={`
        <script>
          atOptions = {
            'key' : '3a30671dc57a4e44653cc1646e819ac3',
            'format' : 'iframe',
            'height' : 90,
            'width' : 728,
            'params' : {}
          };
        </script>
        <script data-cfasync="false" src="https://bicea.org/22/3a30671dc57a4e44653cc1646e819ac3"></script>
          `}
        width={728}
        height={90}
      />
    </div>
  );
}

export default Home;
