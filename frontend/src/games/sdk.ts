// The contract between a casino game and the /games host. Games import types from here only;
// the host (src/pages/games) implements GameApi and renders the game full-page.

/** What every game's manifest.ts default-exports. */
export interface GameManifest {
  /** Must match the game's folder name: lowercase letters, digits and dashes. */
  id: string;
  name: string;
  /** Shown on the game card, cut to two lines. */
  description: string;
  /** Only listed (and playable) while staff have happy hour switched on. */
  happyHour: boolean;
}

/** 1 is the signed-in user; 2 is the second player of a multiplayer game. */
export type PlayerSlot = 1 | 2;

export interface Player {
  slot: PlayerSlot;
  /** Public display name. Never show usernames. */
  displayName: string;
  balance: number;
}

/** Thrown by GameApi calls. `reason` is the server's code, e.g. INSUFFICIENT_BALANCE or RATE_LIMITED. */
export interface GameApiError extends Error {
  reason?: string;
  status?: number;
}

export interface GameApi {
  gameId: string;
  /** The signed-in user. */
  player: Player;
  /** The second player, once signed in with addOpponent(). */
  opponent: Player | null;
  /** The largest amount one change() may add or remove. */
  maxChange: number;
  /** Adds (positive) or removes (negative) money and resolves to the new balance. Removing more than the player has fails with INSUFFICIENT_BALANCE and changes nothing. */
  change: (slot: PlayerSlot, amount: number) => Promise<number>;
  /** Reloads both players' balances from the server. */
  refresh: () => Promise<void>;
  /** Asks the second player to sign in with their username and password. Resolves to them, or null if cancelled. The browser's own login is unchanged. */
  addOpponent: () => Promise<Player | null>;
  /** Forgets the second player. */
  removeOpponent: () => void;
}

/** Props of every game's default-exported component (index.tsx). */
export interface GameProps {
  api: GameApi;
}

export const formatCoins = (amount: number) => `${amount.toLocaleString()} 🪙`;
