// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { EditMarketButton } from './MarketEdits';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test.each([
  ['market', '/v0/admin/markets/7/tags'],
  ['group', '/v0/admin/market-groups/7/tags'],
] as const)('a moderator swaps the tags of a %s', async (type, path) => {
  const saved: Array<{ url: string; body: unknown }> = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') saved.push({ url, body: JSON.parse(String(init.body)) });
    const result = init?.method === 'PATCH' ? {} : { tags: [{ slug: 'stage', displayName: 'Stage' }], total: 1 };
    return new Response(JSON.stringify({ ok: true, result }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <EditMarketButton type={type} id={7} title='Q' description='' tags={[{ slug: 'retired', displayName: 'Retired' }]} token='t' canEditText={false} canTag />
      </MemoryRouter>
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByText('Edit tags', { selector: 'span' }));
  fireEvent.click(await screen.findByText('Stage'));
  // Deactivated since it was added, so only the market itself still lists it.
  fireEvent.click(screen.getByText('Retired'));
  fireEvent.click(screen.getByText('Save changes'));

  await waitFor(() => expect(saved).toHaveLength(1));
  expect(saved[0].url.endsWith(path)).toBe(true);
  expect(saved[0].body).toEqual({ tagSlugs: ['stage'] });
});
