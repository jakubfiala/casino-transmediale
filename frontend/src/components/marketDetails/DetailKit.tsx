import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router';
import Icon from '../ui/Icon';
import { toast } from '../ui/Toast';
import { Avatar, CHIP_CLASS } from '../ui/Market';
import type { statusFor } from '../ui/Market';
import StewardTag from '../markets/StewardTag';
import { getJson } from '../../api/queryFetch';
import { queryKeys } from '../../api/queryKeys';
import { formatDate, formatDateTime, formatNumber, formatRelative } from '../../utils/format';
import RayRing from '../markets/RayRing';
import { pct } from '../markets/MarketKit';
import { cardFromRow } from '../markets/useMarketFeed';
import type { ReactNode } from 'react';
import type { BinaryCard } from '../markets/useMarketFeed';
import type { Topic } from '../markets/topics';
import type { MarketDiscoveryReadModel } from '../../api/types';
import UserName from '../users/UserName';

type Status = ReturnType<typeof statusFor>;

interface DetailHeaderProps {
  topic: Topic;
  title: string;
  status?: Status | null;
  tags?: Array<{ slug?: string; displayName?: string }>;
  volume?: number;
  traders?: number;
  closes?: string | null;
  isOpen?: boolean;
  isResolved?: boolean;
  creator?: string;
  creatorEmoji?: string | null;
  creatorDisplayName?: string | null;
  steward?: string | null;
  // Extra buttons beside Share, e.g. the creator's edit button.
  actions?: ReactNode;
}

export const PANEL = 'border border-border-subtle bg-surface-1';

// `?side=yes|no` and `?answer=<marketId>` come from the trade shortcuts on market cards.
export const useTradeIntent = () => {
  const { search } = useLocation();
  return useMemo((): { side: 'YES' | 'NO' | null; answer: number | null } => {
    const params = new URLSearchParams(search);
    const side = String(params.get('side') || '').toUpperCase();
    const answer = Number(params.get('answer')) || null;
    return { side: side === 'YES' || side === 'NO' ? side : null, answer };
  }, [search]);
};

const ShareButton = ({ title }: { title: string }) => {
  const share = async () => {
    const url = window.location.href.split('?')[0];
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast('Link copied');
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') toast('Could not copy the link', { tone: 'error' });
    }
  };
  return (
    <button type='button' onClick={share} className='inline-flex h-10 w-10 shrink-0 items-center justify-center text-fg-secondary hover:bg-surface-2 hover:text-fg'>
      <Icon name='share' size={18} />
      <span className='sr-only'>Share market</span>
    </button>
  );
};

export const DetailHeader = ({ topic, title, status, tags = [], volume, traders, closes, isOpen, isResolved, creator, creatorEmoji, creatorDisplayName, steward, actions }: DetailHeaderProps) => (
  <header>
    <nav aria-label='Breadcrumb' className='mb-4'>
      <ol className='flex items-center gap-1.5 text-body-sm text-fg-muted'>
        <li><Link to='/markets' className='rounded-sm hover:text-fg'>Markets</Link></li>
        {topic.slug && (
          <>
            <li aria-hidden='true'><Icon name='chevronRight' size={14} /></li>
            <li><Link to={`/markets/topic/${topic.slug}`} className='rounded-sm hover:text-fg'>{topic.label}</Link></li>
          </>
        )}
      </ol>
    </nav>
    <div className='flex items-start gap-4'>
      <div className='min-w-0 flex-1'>
        {(status || tags.length > 0) && (
          <div className='mb-2 flex flex-wrap items-center gap-1.5'>
            {status && <span className={CHIP_CLASS[status.tone] || CHIP_CLASS.neutral}><span className='truncate'>{status.label}</span></span>}
            {tags.filter((t) => t.slug && t.slug !== topic.slug).slice(0, 3).map((t) => (
              <Link key={t.slug} to={`/markets/topic/${t.slug}`} className='rounded-full bg-surface-2 px-2.5 py-0.5 text-caption font-medium text-fg-secondary hover:text-fg'>
                {t.displayName || t.slug}
              </Link>
            ))}
          </div>
        )}
        {/* The one-bet screen is the one place the question is set in gothic, large enough to read. */}
        <h1 className='font-gothic text-[2.125rem] leading-[1.08] text-fg wrap-anywhere sm:text-[2.75rem]'>{title}</h1>
        <div className='mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 text-body text-fg-muted'>
          <span><span className='tabular'>{formatNumber(Math.round(volume || 0), { compact: true })}</span> vol</span>
          <span><span className='tabular'>{formatNumber(traders || 0)}</span> {traders === 1 ? 'trader' : 'traders'}</span>
          {closes && (
            <span title={formatDateTime(closes)}>
              {isResolved ? `resolved · closed ${formatDate(closes)}` : isOpen ? `closes ${formatRelative(closes)}` : `closed ${formatDate(closes)}`}
            </span>
          )}
          <Link to={`/user/${creator}`} className='inline-flex items-center gap-1.5 hover:text-fg'>
            by
            <Avatar emoji={creatorEmoji} name={creatorDisplayName ?? undefined} size={22} />
            <span className='username text-fg-secondary'>{creatorDisplayName || <UserName username={creator} />}</span>
          </Link>
          <StewardTag username={steward} creatorUsername={creator} />
        </div>
      </div>
      <div className='flex shrink-0 items-start gap-1'>
        {actions}
        <ShareButton title={title} />
      </div>
    </div>
  </header>
);

export const TicketCard = ({ topic, title, subtitle, children, className = '' }: { topic: Topic; title: ReactNode; subtitle: ReactNode; children?: ReactNode; className?: string }) => (
  <section aria-label='Trade' className={`${PANEL} ${className}`}>
    {/* The question is already the page title, so the strip carries the outcomes and the topic. */}
    <p className='strip' title={typeof title === 'string' ? title : undefined}>
      <span className='min-w-0 truncate'>{subtitle}</span>
      {topic.label && <span className='shrink-0'>{topic.label}</span>}
    </p>
    <div className='p-5'>{children}</div>
  </section>
);

export const ClosedTicket = ({ status, children }: { status?: Status | null; children?: ReactNode }) => (
  <div className='space-y-2 py-2 text-center'>
    {status && <span className={CHIP_CLASS[status.tone] || CHIP_CLASS.neutral}><span className='truncate'>{status.label}</span></span>}
    <p className='text-body-sm text-fg-secondary'>{children}</p>
  </div>
);

// Up to four other open markets that share the topic tag.
// Keyed on the topic only, so markets in the same topic share one request.
export const useRelated = (tagSlug: string, excludeKey: string | undefined) => {
  const { data: cards } = useQuery({
    queryKey: queryKeys.related(tagSlug),
    queryFn: ({ signal }) =>
      getJson<MarketDiscoveryReadModel>(`/v0/read/market-discovery/markets?status=active&limit=12&tagSlug=${encodeURIComponent(tagSlug)}`, { signal })
        .then((body) => (body?.markets || []).filter((r) => r?.market && !r.market.isMarketGroupAggregate).map(cardFromRow) as BinaryCard[]), // group aggregates are filtered out
    enabled: Boolean(tagSlug),
  });
  return useMemo(() => (tagSlug && cards ? cards.filter((c) => c.key !== excludeKey).slice(0, 4) : []), [tagSlug, cards, excludeKey]);
};

export const RelatedMarkets = ({ topic, cards }: { topic: Topic; cards: BinaryCard[] }) => {
  if (!cards.length) return null;
  return (
    <section className={PANEL}>
      <h2 className='strip'><span className='truncate'>More in {topic.label}</span></h2>
      <ol className='px-3 py-2'>
        {cards.map((c, k) => (
          <li key={c.key}>
            <Link to={c.href} className='flex items-center gap-3 px-2 py-2 hover:bg-surface-2'>
              <span className='w-4 text-caption tabular-nums text-fg-muted'>{k + 1}</span>
              <RayRing p={c.p} size={44} />
              <span className='line-clamp-2 min-w-0 flex-1 text-body-sm leading-snug text-fg'>{c.title}</span>
              <span className='font-num text-num-lg text-fg'>{pct(c.p)}</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
};

// Fixed above the phone tab bar; on tablets it sits at the bottom edge. Hidden once the ticket is in the rail.
export const TradeBarShell = ({ children }: { children?: ReactNode }) => (
  <div data-trade-zone className='fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-sticky border-t border-border-subtle bg-canvas/95 px-4 py-3 backdrop-blur md:bottom-0 md:pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden'>
    <div className='mx-auto max-w-xl'>{children}</div>
  </div>
);
