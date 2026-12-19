import { apiRequest, authenticatedApiRequest } from '../../api/httpClient';

export interface GameSettings {
  happyHour: boolean;
}

interface PlayerData {
  displayName: string;
  balance: number;
}

export const settingsKey = ['games', 'settings'];
export const ME_KEY = ['games', 'me'];

export const settingsQuery = {
  queryKey: settingsKey,
  queryFn: () => apiRequest<GameSettings>('/v0/games/settings', { fallbackMessage: 'Unable to load the casino settings.' }),
  // Kiosks pick up happy hour without a reload.
  refetchInterval: 30_000,
};

export const setHappyHour = (happyHour: boolean, token: string | null | undefined) =>
  authenticatedApiRequest<GameSettings>('/v0/games/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ happyHour }),
    authToken: token,
    fallbackMessage: 'Unable to switch happy hour.',
  });

// The second player's requests carry their token next to the browser's own session.
const playerHeaders = (playerToken?: string): Record<string, string> => (playerToken ? { 'X-Game-Player': playerToken } : {});

export const fetchPlayer = (token: string | null | undefined, playerToken?: string) =>
  authenticatedApiRequest<PlayerData & { maxChange: number }>('/v0/games/me', {
    authToken: token,
    headers: playerHeaders(playerToken),
    dedupe: false,
    fallbackMessage: 'Unable to load the balance.',
  });

export const changeBalance = (token: string | null | undefined, gameId: string, amount: number, playerToken?: string) =>
  authenticatedApiRequest<{ balance: number }>('/v0/games/balance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...playerHeaders(playerToken) },
    body: JSON.stringify({ gameId, amount }),
    authToken: token,
    fallbackMessage: 'Unable to update the balance.',
    reasonMessages: {
      INSUFFICIENT_BALANCE: 'Not enough money.',
      RATE_LIMITED: 'Too fast. Wait a moment and try again.',
    },
  });

export const signInPlayer = (token: string | null | undefined, username: string, password: string) =>
  authenticatedApiRequest<PlayerData & { token: string }>('/v0/games/players', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
    authToken: token,
    fallbackMessage: 'Unable to sign in.',
    reasonMessages: {
      AUTHORIZATION_DENIED: 'Wrong username or password.',
      VALIDATION_FAILED: 'Player 2 must be someone else.',
      LOGIN_RATE_LIMITED: 'Too many attempts. Wait a minute and try again.',
    },
  });
