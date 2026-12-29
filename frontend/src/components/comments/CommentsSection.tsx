import React, { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteComment, editComment, listComments, postComment, voteOnComment } from '../../api/commentsApi';
import type { CommentTargetType, MarketComment } from '../../api/commentsApi';
import { queryKeys } from '../../api/queryKeys';
import { useAuth } from '../../helpers/AuthContent';
import { formatDateTime, formatRelative } from '../../utils/format';
import { openLogin } from '../modals/login/LoginModal';
import { Avatar } from '../ui/Market';
import Icon from '../ui/Icon';
import { toast } from '../ui/Toast';

const MAX_LENGTH = 2000;
// Deeper replies indent less so long threads stay readable on phones.
const MAX_INDENT = 4;

type Ctx = {
  type: CommentTargetType;
  targetId: number | string;
  token: string | null | undefined;
  isLoggedIn: boolean;
  viewer: string | null | undefined;
  queryKey: readonly unknown[];
  isExpanded: (id: number) => boolean;
  expand: (id: number) => void;
  collapse: (id: number) => void;
};

const replaceComment = (prev: MarketComment[] | undefined, updated: MarketComment) => (prev || []).map((c) => (c.id === updated.id ? updated : c));

// Top-level comments by score, then newest; replies stay in conversation order.
export const buildThreads = (comments: MarketComment[]) => {
  const children = new Map<number | null, MarketComment[]>();
  const ids = new Set(comments.map((c) => c.id));
  for (const c of comments) {
    const parent = c.parentId != null && ids.has(c.parentId) ? c.parentId : null;
    children.set(parent, [...(children.get(parent) || []), c]);
  }
  const roots = [...(children.get(null) || [])].sort((a, b) => b.score - a.score || b.id - a.id);
  const childrenOf = (id: number) => children.get(id) || [];
  const counts = new Map<number, number>();
  // Every reply below a comment, at any depth: what a collapsed thread shows.
  const replyCount = (id: number): number => {
    if (!counts.has(id)) counts.set(id, childrenOf(id).reduce((sum, c) => sum + 1 + replyCount(c.id), 0));
    return counts.get(id)!;
  };
  return { roots, childrenOf, replyCount };
};

// Threads start collapsed. Expanding opens the comment and its direct replies, so exactly
// two levels appear, forgetting what was open further down; collapsing closes only the one comment.
export const expandThread = (expanded: Set<number>, id: number, childrenOf: (id: number) => MarketComment[]) => {
  const next = new Set(expanded);
  const forget = (parent: number) => childrenOf(parent).forEach((c) => { next.delete(c.id); forget(c.id); });
  forget(id);
  next.add(id);
  childrenOf(id).forEach((c) => next.add(c.id));
  return next;
};

export const collapseThread = (expanded: Set<number>, id: number) => {
  const next = new Set(expanded);
  next.delete(id);
  return next;
};

// The comments above one, nearest first; opening them reveals it.
export const ancestorsOf = (comments: MarketComment[], id: number) => {
  const parents = new Map(comments.map((c) => [c.id, c.parentId]));
  const chain: number[] = [];
  for (let p = parents.get(id); p != null && !chain.includes(p); p = parents.get(p)) chain.push(p);
  return chain;
};

type ComposerProps = { ctx: Ctx; parentId?: number | null; editing?: MarketComment; onDone?: () => void; autoFocus?: boolean };

// Posts a new comment or reply, or edits an existing comment when `editing` is set.
const Composer = ({ ctx, parentId = null, editing, onDone, autoFocus = false }: ComposerProps) => {
  const queryClient = useQueryClient();
  const [body, setBody] = useState(editing?.body ?? '');
  const mutation = useMutation({
    mutationFn: () => (editing ? editComment(editing.id, ctx.token, body.trim()) : postComment(ctx.type, ctx.targetId, ctx.token, body.trim(), parentId)),
    onSuccess: (saved) => {
      queryClient.setQueryData<MarketComment[]>(ctx.queryKey, (prev) => (editing ? replaceComment(prev, saved) : [...(prev || []), saved]));
      setBody('');
      onDone?.();
    },
    onError: (error) => toast(error.message, { tone: 'error' }),
  });

  if (!ctx.isLoggedIn) {
    return (
      <p className='text-body-sm text-fg-muted'>
        <button type='button' className='link' onClick={openLogin}>Log in</button> to join the discussion.
      </p>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (body.trim()) mutation.mutate();
  };
  const label = editing ? 'Edit your comment' : parentId ? 'Write a reply' : 'Write a comment';
  const inputId = `comment-input-${editing ? `edit-${editing.id}` : parentId ?? 'root'}`;

  return (
    <form onSubmit={submit} className='space-y-2'>
      <label className='sr-only' htmlFor={inputId}>{label}</label>
      <textarea
        id={inputId}
        className='input min-h-20 w-full resize-y'
        placeholder={parentId ? 'Write a reply…' : 'Share your thoughts…'}
        value={body}
        maxLength={MAX_LENGTH}
        onChange={(e) => setBody(e.target.value)}
        autoFocus={autoFocus}
      />
      <div className='flex items-center justify-end gap-2'>
        {body.length > MAX_LENGTH - 200 && <span className='mr-auto text-caption text-fg-muted tabular'>{body.length}/{MAX_LENGTH}</span>}
        {onDone && <button type='button' className='btn btn-ghost btn-sm' onClick={onDone}>Cancel</button>}
        <button type='submit' className='btn btn-primary btn-sm' disabled={!body.trim() || mutation.isPending || (editing && body.trim() === editing.body)}>
          {mutation.isPending ? 'Saving…' : editing ? 'Save' : parentId ? 'Reply' : 'Post'}
        </button>
      </div>
    </form>
  );
};

const VoteButtons = ({ ctx, comment }: { ctx: Ctx; comment: MarketComment }) => {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (value: -1 | 0 | 1) => voteOnComment(comment.id, ctx.token, value),
    onSuccess: (updated) => {
      queryClient.setQueryData<MarketComment[]>(ctx.queryKey, (prev) => replaceComment(prev, updated));
    },
    onError: (error) => toast(error.message, { tone: 'error' }),
  });
  const vote = (value: -1 | 1) => {
    if (!ctx.isLoggedIn) return openLogin();
    mutation.mutate(comment.myVote === value ? 0 : value);
  };
  const button = (value: -1 | 1) => {
    const active = comment.myVote === value;
    const name = value === 1 ? 'Upvote' : 'Downvote';
    return (
      <button
        type='button'
        className={`inline-flex size-7 items-center justify-center rounded-full hover:bg-surface-2 ${active ? (value === 1 ? 'text-yes' : 'text-no') : 'text-fg-muted'}`}
        aria-label={ctx.isLoggedIn ? name : `Log in to ${name.toLowerCase()}`}
        aria-pressed={active}
        disabled={mutation.isPending}
        onClick={() => vote(value)}
      >
        <Icon name='chevron' size={16} strokeWidth={2.25} className={value === 1 ? 'rotate-180' : ''} />
      </button>
    );
  };

  return (
    <span className='inline-flex items-center gap-0.5'>
      {button(1)}
      <span className='min-w-5 text-center text-caption font-semibold tabular text-fg-secondary' title={`${comment.upvotes} up · ${comment.downvotes} down`}>
        {comment.score}
      </span>
      {button(-1)}
    </span>
  );
};

type Threads = ReturnType<typeof buildThreads>;

const CommentItem = ({ ctx, comment, threads, depth }: { ctx: Ctx; comment: MarketComment; threads: Threads; depth: number }) => {
  const queryClient = useQueryClient();
  const [replying, setReplying] = useState(false);
  const [editing, setEditing] = useState(false);
  const replies = threads.childrenOf(comment.id);
  const total = threads.replyCount(comment.id);
  const open = ctx.isExpanded(comment.id);
  const repliesLabel = `${total} ${total === 1 ? 'reply' : 'replies'}`;
  const name = comment.displayName || comment.username;
  const removed = comment.hidden || comment.deleted;
  const isOwn = Boolean(ctx.isLoggedIn && ctx.viewer && ctx.viewer === comment.username && !removed);
  const remove = useMutation({
    mutationFn: () => deleteComment(comment.id, ctx.token),
    onSuccess: (updated) => {
      queryClient.setQueryData<MarketComment[]>(ctx.queryKey, (prev) => replaceComment(prev, updated));
      toast('Comment deleted.');
    },
    onError: (error) => toast(error.message, { tone: 'error' }),
  });
  const actionClass = 'inline-flex items-center gap-1 rounded-full px-2 py-1 text-caption font-medium text-fg-muted hover:bg-surface-2 hover:text-fg';

  return (
    <li id={`comment-${comment.id}`} className='scroll-mt-28 space-y-3'>
      <article aria-label={removed ? 'Removed comment' : `Comment by ${name}`} className='space-y-1.5'>
        {removed ? (
          <p className='text-body-sm italic text-fg-muted'>{comment.hidden ? 'Comment removed by a moderator.' : 'Comment deleted by its author.'}</p>
        ) : editing ? (
          <Composer ctx={ctx} editing={comment} onDone={() => setEditing(false)} autoFocus />
        ) : (
          <>
            <header className='flex flex-wrap items-center gap-x-2 gap-y-1 text-body-sm'>
              <Link to={`/user/${comment.username}`} className='inline-flex items-center gap-2 font-semibold text-fg hover:underline'>
                <Avatar emoji={comment.personalEmoji} name={name} size={24} />
                {name}
              </Link>
              <time className='text-caption text-fg-muted' dateTime={comment.createdAt} title={formatDateTime(comment.createdAt)}>
                {formatRelative(comment.createdAt)}
              </time>
              {comment.editedAt && <span className='text-caption text-fg-muted' title={`Edited ${formatDateTime(comment.editedAt)}`}>(edited)</span>}
            </header>
            <p className='whitespace-pre-wrap text-body text-fg-secondary wrap-anywhere'>{comment.body}</p>
            <div className='-ml-1.5 flex items-center gap-2'>
              <VoteButtons ctx={ctx} comment={comment} />
              <button
                type='button'
                className={actionClass}
                onClick={() => (ctx.isLoggedIn ? setReplying((r) => !r) : openLogin())}
                aria-expanded={replying}
              >
                <Icon name='message' size={14} /> Reply
              </button>
              {isOwn && (
                <>
                  <button type='button' className={actionClass} onClick={() => setEditing(true)}>
                    <Icon name='edit' size={14} /> Edit
                  </button>
                  <button
                    type='button'
                    className={actionClass}
                    disabled={remove.isPending}
                    onClick={() => window.confirm('Delete this comment? Replies to it stay visible.') && remove.mutate()}
                  >
                    {remove.isPending ? 'Deleting…' : 'Delete'}
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </article>
      {replying && (
        <Composer
          ctx={ctx}
          parentId={comment.id}
          autoFocus
          onDone={() => {
            setReplying(false);
            if (!open) ctx.expand(comment.id); // show the reply just posted
          }}
        />
      )}
      {replies.length > 0 && !open && (
        <button
          type='button'
          className='-ml-2 inline-flex items-center gap-1 rounded-full px-2 py-1 text-caption font-semibold text-accent hover:bg-accent-subtle'
          aria-expanded={false}
          onClick={() => ctx.expand(comment.id)}
        >
          <Icon name='chevron' size={14} strokeWidth={2.25} />
          {repliesLabel}
        </button>
      )}
      {replies.length > 0 && open && (
        <div className={`relative ${depth < MAX_INDENT ? 'pl-5 sm:pl-6' : 'pl-3'}`}>
          {/* The thread line: a wide hit area around a 1px rule, like Reddit's. */}
          <button
            type='button'
            className='group absolute inset-y-0 left-0 flex w-4 justify-center'
            aria-expanded
            aria-label={`Hide ${repliesLabel}`}
            title={`Hide ${repliesLabel}`}
            onClick={() => ctx.collapse(comment.id)}
          >
            <span className='h-full w-px bg-border-subtle transition-colors group-hover:w-0.5 group-hover:bg-accent group-focus-visible:w-0.5 group-focus-visible:bg-accent' />
          </button>
          <ul className='space-y-4'>
            {replies.map((reply) => (
              <CommentItem key={reply.id} ctx={ctx} comment={reply} threads={threads} depth={depth + 1} />
            ))}
          </ul>
        </div>
      )}
    </li>
  );
};

const CommentsSection = ({ type, targetId, className = '' }: { type: CommentTargetType; targetId: number | string; className?: string }) => {
  const { token, isLoggedIn, username } = useAuth();
  const queryKey = queryKeys.comments(type, targetId, username);
  const query = useQuery({
    queryKey,
    queryFn: () => listComments(type, targetId, token),
  });
  const comments = query.data;
  const threads = useMemo(() => buildThreads(comments || []), [comments]);
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const ctx: Ctx = {
    type, targetId, token, isLoggedIn: Boolean(isLoggedIn && token), viewer: username, queryKey,
    isExpanded: (id) => expanded.has(id),
    expand: (id) => setExpanded((prev) => expandThread(prev, id, threads.childrenOf)),
    collapse: (id) => setExpanded((prev) => collapseThread(prev, id)),
  };
  const count = (comments || []).filter((c) => !c.hidden && !c.deleted).length;

  // Notification links point at #comment-<id>, which may sit inside collapsed threads:
  // open its ancestors first, then scroll once that render has committed.
  const { hash } = useLocation();
  const loaded = Boolean(comments);
  const [scrollTarget, setScrollTarget] = useState<string | null>(null);
  useEffect(() => {
    if (!comments || !hash.startsWith('#comment-')) return;
    const ancestors = ancestorsOf(comments, Number(hash.slice('#comment-'.length)));
    setExpanded((prev) => new Set([...prev, ...ancestors]));
    setScrollTarget(hash.slice(1));
    // Only on arrival or a new hash, not on every comments refetch.
  }, [loaded, hash]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!scrollTarget) return;
    document.getElementById(scrollTarget)?.scrollIntoView({ block: 'center' });
    setScrollTarget(null);
  }, [scrollTarget]);

  return (
    <section aria-labelledby='comments-heading' className={`space-y-5 ${className}`}>
      {/* A header strip bleeding to the panel edges; both callers pad the panel p-5 sm:p-6. */}
      <h2 id='comments-heading' className='strip -mx-5 -mt-5 sm:-mx-6 sm:-mt-6'>
        <span>Comments</span>{count > 0 && <span className='tabular'>{count}</span>}
      </h2>
      <Composer ctx={ctx} />
      {query.isPending ? (
        <p className='text-body-sm text-fg-muted'>Loading comments…</p>
      ) : query.isError ? (
        <p className='text-body-sm text-no'>{query.error.message}</p>
      ) : threads.roots.length === 0 ? (
        <p className='text-body-sm text-fg-muted'>No comments yet.</p>
      ) : (
        <ul className='space-y-6'>
          {threads.roots.map((c) => (
            <CommentItem key={c.id} ctx={ctx} comment={c} threads={threads} depth={1} />
          ))}
        </ul>
      )}
    </section>
  );
};

export default CommentsSection;
