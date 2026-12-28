// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { authStorage } from '../api/authStorage';
import { authenticatedApiRequest } from '../api/httpClient';
import { createQueryClient } from '../api/queryClient';
import { AuthProvider, useAuth } from './AuthContent';

const tokenFor = (secondsLeft: number) =>
  `h.${btoa(JSON.stringify({ username: 'ada', exp: Math.floor(Date.now() / 1000) + secondsLeft }))}.s`;

const Status = () => <p>{useAuth().isLoggedIn ? 'in' : 'out'}</p>;

const open = async (token: string) => {
  authStorage.saveLogin({ token, username: 'ada', usertype: 'REGULAR', moderatorStatus: null });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <AuthProvider><Status /></AuthProvider>
    </QueryClientProvider>,
  );
  await act(async () => {});
};

const respond = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

beforeEach(() => {
  vi.useFakeTimers();
  respond(200, { ok: true, result: { username: 'ada' } });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('a login that expired while the app was closed starts logged out', async () => {
  await open(tokenFor(-1));
  expect(screen.getByText('out')).toBeTruthy();
  expect(authStorage.getToken()).toBeFalsy();
});

test('logs out when the token expires while the app is open', async () => {
  await open(tokenFor(60));
  await act(async () => { vi.advanceTimersByTime(55_000); });
  expect(screen.getByText('in')).toBeTruthy();
  await act(async () => { vi.advanceTimersByTime(7_000); });
  expect(screen.getByText('out')).toBeTruthy();
  expect(authStorage.getToken()).toBeFalsy();
});

test('logs out when the server rejects the token, but not on other refusals or for an older token', async () => {
  await open(tokenFor(3600));
  const request = (authToken?: string) => act(async () => { await authenticatedApiRequest('/v0/x', { authToken }).catch(() => {}); });

  respond(403, { ok: false, reason: 'AUTHORIZATION_DENIED' });
  await request();
  respond(401, { ok: false, reason: 'INVALID_TOKEN' });
  await request('older-token');
  expect(screen.getByText('in')).toBeTruthy();

  await request();
  expect(screen.getByText('out')).toBeTruthy();
});

test('an expired tab keeps the newer login another tab stored', async () => {
  await open(tokenFor(60));
  const newer = tokenFor(3600);
  authStorage.saveLogin({ token: newer, username: 'ada', usertype: 'REGULAR', moderatorStatus: null });
  await act(async () => { vi.advanceTimersByTime(62_000); });
  expect(screen.getByText('in')).toBeTruthy();
  expect(authStorage.getToken()).toBe(newer);
});
