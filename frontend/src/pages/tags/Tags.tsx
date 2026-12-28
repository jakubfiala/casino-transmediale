import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { marketTagsQuery } from '../../api/setupQueries';
import { tagBoardQuery } from '../../api/tagBoardApi';
import type { BoardAnswer, BoardItem } from '../../api/tagBoardApi';
import { useAuth } from '../../helpers/AuthContent';
import { ChanceGauge, Sparkline, pct } from '../../components/markets/MarketKit';
import { MarketCardSkeleton } from '../../components/markets/MarketCard';
import LoadingSpinner from '../../components/loaders/LoadingSpinner';
import { InlineAlert } from '../../components/trade/TradeFields';
import Icon from '../../components/ui/Icon';
import { useDocumentMeta } from '../../hooks/useDocumentMeta';
import { formatNumber, formatRelative } from '../../utils/format';

const CARD = 'group/card relative flex min-w-0 flex-col rounded-2xl border border-border-subtle bg-surface-1 p-4 hover:border-border-strong';

// The history ends at the last change; carry it on to now, as the market cards do.
const toNow = (a: BoardAnswer) => (a.history.length ? [...a.history, { t: Date.now(), p: a.probability }] : []);
const tone = (p: number) => (p >= 0.5 ? 'rgb(var(--yes))' : 'rgb(var(--no))');

const Footer = ({ item }: { item: BoardItem }) => (
  <p className='mt-auto pt-3 text-caption text-fg-muted'>
    <span className='tabular'>{formatNumber(item.volume, { compact: true })} vol</span>
    <span aria-hidden='true'> · </span>
    {item.isResolved ? `Resolved${item.resolutionResult ? ` · ${item.resolutionResult}` : ''}` : new Date(item.closesAt) > new Date() ? `Closes ${formatRelative(item.closesAt)}` : 'Closed'}
  </p>
);

const Title = ({ item }: { item: BoardItem }) => (
  <Link
    to={item.targetType === 'group' ? `/markets/group/${item.targetId}` : `/markets/${item.targetId}`}
    className='line-clamp-2 min-w-0 flex-1 text-[0.9375rem] font-semibold leading-[1.35] text-fg wrap-anywhere after:absolute after:inset-0 after:rounded-2xl group-hover/card:underline'
  >
    {item.title}
  </Link>
);

const BinaryBoardCard = ({ item }: { item: BoardItem }) => {
  const answer = item.answers[0];
  if (!answer) return null;
  const p = answer.probability;
  return (
    <article className={CARD}>
      <div className='flex items-start gap-3'>
        <Title item={item} />
        <ChanceGauge p={p} />
      </div>
      <div className='mt-2 h-10'><Sparkline history={toNow(answer)} height={40} color={tone(p)} /></div>
      <p className='mt-2 flex justify-between text-body-sm font-semibold tabular-nums'>
        <span className='text-yes'>{item.yesLabel || 'Yes'} {pct(p)}</span>
        <span className='text-no'>{item.noLabel || 'No'} {pct(1 - p)}</span>
      </p>
      <Footer item={item} />
    </article>
  );
};

const GroupBoardCard = ({ item }: { item: BoardItem }) => (
  <article className={CARD}>
    <Title item={item} />
    <ul className='mt-3 space-y-1.5'>
      {[...item.answers].sort((a, b) => b.probability - a.probability).map((a) => (
        <li key={a.marketId} className='flex h-7 items-center gap-2'>
          <span className='min-w-0 flex-1 truncate text-body-sm text-fg-secondary'>{a.label}</span>
          <span className='h-6 w-20 shrink-0'><Sparkline history={toNow(a)} height={24} color={tone(a.probability)} /></span>
          <span className='w-11 text-right text-[0.9375rem] font-bold tabular-nums text-fg'>{pct(a.probability)}</span>
        </li>
      ))}
    </ul>
    <Footer item={item} />
  </article>
);

const LiveBadge = ({ updatedAt }: { updatedAt: number }) => (
  <span className='inline-flex items-center gap-2 text-caption text-fg-muted' role='status'>
    <span className='relative flex h-3 w-3' aria-hidden='true'>
      <span className='absolute inline-flex h-full w-full animate-ping rounded-full bg-[rgb(34_197_94)] opacity-75 motion-reduce:animate-none' />
      <span className='relative inline-flex h-3 w-3 rounded-full bg-[rgb(34_197_94)]' />
    </span>
    <span>Live · updated {new Date(updatedAt).toLocaleTimeString()}</span>
  </span>
);

function Tags() {
  useDocumentMeta({ title: 'Tags | Casino Transmediale' });
  const { token } = useAuth();
  const [params, setParams] = useSearchParams();
  const tag = params.get('tag') || '';
  const [full, setFull] = useState(false);
  const tags = useQuery(marketTagsQuery());
  const board = useQuery(tagBoardQuery(tag, token, full));

  // Leaving the browser's fullscreen (Esc) leaves the fullscreen view too.
  useEffect(() => {
    if (!full) return undefined;
    const onChange = () => !document.fullscreenElement && setFull(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false);
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('keydown', onKey);
    };
  }, [full]);

  const enter = () => {
    setFull(true);
    // Not every browser (e.g. iPhone Safari) has the Fullscreen API; the overlay covers the page anyway.
    document.documentElement.requestFullscreen?.().catch(() => {});
  };
  const exit = () => {
    setFull(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };

  if (tags.isPending) return <LoadingSpinner label='Loading tags' />;

  const allTags = tags.data?.tags || [];
  const tagName = allTags.find((t) => t.slug === tag)?.displayName || tag;
  const items = board.data || [];
  const list = board.isPending ? (
    <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-3'>{[0, 1, 2].map((i) => <MarketCardSkeleton key={i} />)}</div>
  ) : board.isError && !board.data ? (
    <InlineAlert>{board.error.message}</InlineAlert>
  ) : items.length === 0 ? (
    <p className='rounded-2xl border border-border-subtle bg-surface-1 px-4 py-10 text-center text-body-sm text-fg-muted'>No markets have this tag.</p>
  ) : (
    <div className={`grid gap-4 ${full ? 'sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4' : 'sm:grid-cols-2 xl:grid-cols-3'}`}>
      {items.map((item) => (item.targetType === 'group' ? <GroupBoardCard key={`g${item.targetId}`} item={item} /> : <BinaryBoardCard key={`m${item.targetId}`} item={item} />))}
    </div>
  );

  if (full) {
    return (
      <div role='dialog' aria-modal='true' aria-label={`Markets tagged ${tagName}`} className='fixed inset-0 z-dialog overflow-auto bg-canvas p-4 sm:p-8'>
        <div className='mb-6 flex items-center justify-end gap-4'>
          <LiveBadge updatedAt={board.dataUpdatedAt} />
          <button type='button' onClick={exit} className='inline-flex h-10 w-10 items-center justify-center rounded-full text-fg-secondary hover:bg-surface-2 hover:text-fg' autoFocus>
            <Icon name='close' size={20} />
            <span className='sr-only'>Exit full screen</span>
          </button>
        </div>
        {list}
      </div>
    );
  }

  return (
    <div className='space-y-6'>
      <header className='space-y-1'>
        <h1 className='page-title'>Tags</h1>
        <p className='text-body-sm text-fg-muted'>All markets with a given tag, live. Only admins and moderators can see this page.</p>
      </header>

      {tags.isError ? (
        <InlineAlert>{tags.error.message}</InlineAlert>
      ) : !allTags.length ? (
        <p className='text-body-sm text-fg-muted'>No tags yet. <Link to='/admin/markets/tags' className='link'>Create one</Link>, then add it to markets.</p>
      ) : (
        <div className='flex flex-wrap items-end gap-3'>
          <div className='w-full max-w-xs'>
            <label htmlFor='tag-select' className='field-label'>Tag</label>
            <select id='tag-select' className='input' value={tag} onChange={(e) => setParams(e.target.value ? { tag: e.target.value } : {}, { replace: true })}>
              <option value=''>Choose a tag…</option>
              {allTags.map((t) => <option key={t.slug} value={t.slug}>{t.displayName}</option>)}
            </select>
          </div>
          {tag && (
            <button type='button' className='btn btn-secondary' onClick={enter} disabled={!items.length}>
              <Icon name='expand' size={18} /> Full screen
            </button>
          )}
        </div>
      )}

      {tag && list}
    </div>
  );
}

export default Tags;
