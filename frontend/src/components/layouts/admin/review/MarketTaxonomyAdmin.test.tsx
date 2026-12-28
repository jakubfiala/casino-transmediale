// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MarketTaxonomyAdmin } from './MarketTaxonomyAdmin';

vi.mock('../../../../helpers/AuthContent', () => ({ useAuth: () => ({ token: 't' }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('changes a tag’s colour without losing its other fields', async () => {
  const tag = { id: 1, slug: 'stage', displayName: 'Stage', description: 'About', colorKey: 'sky', sortOrder: 3, isActive: true };
  let sent: unknown;
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.body) sent = JSON.parse(String(init.body));
    return new Response(JSON.stringify({ ok: true, result: init?.body ? { ...tag, colorKey: 'rose' } : { tags: [tag], total: 1 } }), { status: 200 });
  }));

  render(<QueryClientProvider client={new QueryClient()}><MarketTaxonomyAdmin /></QueryClientProvider>);
  fireEvent.click(await screen.findByLabelText('Colour of Stage: Sky'));
  fireEvent.click(screen.getByRole('option', { name: /rose/i }));
  await screen.findByLabelText('Colour of Stage: Rose');
  expect(sent).toMatchObject({ displayName: 'Stage', description: 'About', colorKey: 'rose', sortOrder: 3 });
});

test('renames a tag without losing its other fields, then deletes it once confirmed', async () => {
  const tag = { id: 1, slug: 'stage', displayName: 'Stage', description: 'About', colorKey: 'sky', sortOrder: 3, isActive: true };
  const sent: Array<{ method: string; url: string; body: unknown }> = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (init?.method) sent.push({ method: init.method, url, body });
    const result = init?.method === 'PATCH' ? { ...tag, ...body } : init?.method === 'DELETE' ? { slug: 'stage' } : { tags: [tag], total: 1 };
    return new Response(JSON.stringify({ ok: true, result }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }));
  const confirm = vi.fn(() => false);
  vi.stubGlobal('confirm', confirm);

  render(<QueryClientProvider client={new QueryClient()}><MarketTaxonomyAdmin /></QueryClientProvider>);
  fireEvent.click(await screen.findByText('Rename'));
  fireEvent.change(screen.getByLabelText('New name for Stage'), { target: { value: ' Main stage ' } });
  fireEvent.click(screen.getByText('Save'));
  await screen.findByText('Renamed Stage to Main stage.');
  expect(sent[0]).toMatchObject({ method: 'PATCH', body: { displayName: 'Main stage', description: 'About', colorKey: 'sky', sortOrder: 3 } });

  fireEvent.click(screen.getByText('Delete'));
  expect(sent).toHaveLength(1);
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByText('Delete'));
  await waitFor(() => expect(screen.queryByText('Main stage')).toBeNull());
  expect(sent[1].method).toBe('DELETE');
  expect(sent[1].url.endsWith('/v0/admin/market-tags/stage')).toBe(true);
});
