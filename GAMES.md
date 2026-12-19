# Casino Transmediale games: authoring guide

This file is for AI agents (and people) adding games to the casino at `/games`. Read it fully before writing a game.

## What the casino is

- `/games` is a public, full-page kiosk app, separate from the prediction market's layout and not linked from its menus. Its code is in `frontend/src/pages/games/`. You normally don't touch it.
- Logged-out visitors see a splash screen with **Scan your card** (reserved for an NFC reader, does nothing yet) and **Sign in**.
- Signed-in players see a grid of game cards. A card opens `/games/<id>`, which renders the game **full-page** inside a host frame. The frame:
  - always shows a **Home** button, fixed at the top left (keep the top-left 160×70 px clear);
  - signs the player out after **5 minutes** without pointer or keyboard input, and returns to the splash;
  - catches crashes and shows a "This game crashed" screen.
- Players bet the **play money** on their market account. There is no separate casino wallet. A player's `balance` is their **credit**: account balance plus the debt the market allows (500 by default), the same number the site header shows. So it can be positive while the account itself is in debt.
- **Happy hour** is a global switch staff (admins and active moderators) flip on the `/games` page. Games with `happyHour: true` are only listed and playable while it's on.

## Adding a game

Create one folder per game in `frontend/src/games/<id>/`. The folder name is the game id: lowercase letters, digits and dashes, at most 40 characters, starting with a letter or digit. The registry (`frontend/src/games/registry.ts`) finds games automatically; there is nothing to register.

| File | Required | Purpose |
|---|---|---|
| `manifest.ts` | yes | Default-exports a `GameManifest`. |
| `index.tsx` | yes | Default-exports the game component, which receives `GameProps`. Loaded lazily. |
| `cover.webp` | yes | Card image, shown at 4:3 (make it 800×600). |
| anything else | no | Your own assets, styles, logic and tests: images, short sounds, `*.css`, `logic.ts`, `logic.test.ts`. |

```ts
// frontend/src/games/my-game/manifest.ts
import type { GameManifest } from '../sdk';

const manifest: GameManifest = {
  id: 'my-game',              // must equal the folder name
  name: 'My Game',
  description: 'One or two sentences. The card cuts it to two lines.',
  happyHour: false,           // true: only during happy hour
};

export default manifest;
```

```tsx
// frontend/src/games/my-game/index.tsx
import type { GameProps } from '../sdk';
import './my-game.css';

const MyGame = ({ api }: GameProps) => <div className='my-game'>{api.player.displayName}: {api.player.balance}</div>;

export default MyGame;
```

### Assets

Import assets from your folder and Vite bundles them with hashed URLs:

```ts
import coinSound from './coin.wav';   // string URL; play with new Audio(coinSound) or <audio src>
import table from './table.webp';     // string URL for <img src> or CSS backgrounds
```

Keep audio short and small (well under 100 kB each), and prefer `.webp` for images. Don't load assets from other websites.

### Styling

- The host page is always dark, whatever the site theme. Your component fills the page (`min-height: 100dvh`); paint your own background.
- Put styles in your own CSS file, every class prefixed with your game id (`.my-game-…`), so games can't break each other. The site's Tailwind classes work too, but its colour names are remapped to the site theme, so use your own colours.
- Leave about 5rem of space at the top for the Home button.
- Target big kiosk screens and touch: buttons at least 44 px, readable from a step back. Support Space or Enter for the main action where it makes sense.
- Respect `prefers-reduced-motion`, give buttons visible focus styles, and give dice, reels and similar visual-only state an accessible label.

## The Game API

Everything a game may do with money goes through the `api` prop (types in `frontend/src/games/sdk.ts`). Never call the server yourself.

```ts
interface GameApi {
  gameId: string;
  player: Player;                 // the signed-in user (slot 1)
  opponent: Player | null;        // the second player (slot 2), once signed in
  maxChange: number;              // largest amount one change() may move (100)
  change(slot: 1 | 2, amount: number): Promise<number>; // + adds, - removes; resolves to the new balance
  refresh(): Promise<void>;       // reload both balances
  addOpponent(): Promise<Player | null>; // opens the host's "Add player 2" sign-in; null if cancelled
  removeOpponent(): void;
}

interface Player { slot: 1 | 2; displayName: string; balance: number }
```

- `api.player` and `api.opponent` re-render with fresh balances after every `change()`. Read balances from them; don't keep your own copy except to hide a result until an animation ends (see Neon Slots).
- Show **display names** only. Games never learn usernames.
- `formatCoins(amount)` from `sdk.ts` formats money the same way everywhere.

### Server rules (enforced, not advisory)

The game runs in the player's browser, so the server can't know whether a win was real. It limits the damage instead:

| Rule | Value | Error `reason` |
|---|---|---|
| One `change()` moves at most | ±100 (`api.maxChange`) | `VALIDATION_FAILED` |
| Changes per player per minute | 60 | `RATE_LIMITED` |
| Removing money never takes credit (`balance`) below | 0 | `INSUFFICIENT_BALANCE` |
| Amount must be a whole number, not 0 | | `VALIDATION_FAILED` |

Every change is logged with the player, the game id, the amount and the new balance, so staff can audit wins.

Design within these limits:

- Choose stakes and payouts so **one settlement is ≤ 100**. With a top payout of 20× a bet, the maximum bet is 5.
- Settle with **as few calls as possible**: one net `change()` per round (`bet × (multiple − 1)`) rather than "take bet, then pay win".
- **Settle before revealing the result.** Decide the outcome, call `change()`, and only animate when it succeeds. If it throws, show `err.message` (already human-readable) and don't play the round. That way a refused bet never shows a win.
- Check `player.balance >= stake` before enabling the play button.
- Keep the house edge modest and **test it**: put the maths in `logic.ts` and assert the expected return in `logic.test.ts` (see `slots/logic.test.ts`). Aim for 85–97% return to player.

`change()` rejects with a `GameApiError` (`message`, `reason`, `status`). Always catch it.

### Multiplayer

The signed-in user is always player 1. For a two-player game:

1. Show an **Add player 2** button that calls `await api.addOpponent()`. The host asks for player 2's username and password. The browser's own login doesn't change, and player 2's sign-in only works inside this game session; it lasts at most two hours and ends when the page reloads.
2. Once `api.opponent` is set, show both display names and balances.
3. Move player 2's money with `api.change(2, amount)`. The same limits apply per player.
4. Let players swap opponent between games with `api.removeOpponent()`.

For a shared pot (see Five Dice): take both stakes when the game starts, and roll back player 1's stake if player 2's fails. At the end pay the whole pot (≤ 100) to the winner, or return both stakes on a tie. Tell players that leaving mid-game forfeits the pot; the Home button and the idle logout can end a game at any time.

## Examples to copy

- `frontend/src/games/slots/`: **Neon Slots**, single player. Weighted reels, a tested paytable (≈92% return), one net settlement per spin, a sound asset, and reel animation via CSS custom properties.
- `frontend/src/games/five-dice/`: **Five Dice**, two players taking turns. Shared pot, holding dice between rolls, and tested scoring.

## Checklist before you finish

- [ ] Folder name = `manifest.id`; `manifest.ts`, `index.tsx` and `cover.webp` exist.
- [ ] No single `change()` can exceed 100; stakes are checked against balances first.
- [ ] Settlement happens before the result is shown, and errors are displayed.
- [ ] Game maths lives in `logic.ts` with a `logic.test.ts`.
- [ ] Only display names are shown; nothing calls the server directly.
- [ ] Styles are prefixed with the game id; the top-left corner is clear for Home.
- [ ] `npx tsc --noEmit`, `npx vitest run src/games` and `npx vite build` pass in `frontend/`.

## Server endpoints (for reference)

The host calls these; games use `api` instead. Full schemas are in `backend/docs/openapi.yaml` under the `Games` tag.

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/v0/games/settings` | anyone | `{ happyHour }` |
| PUT | `/v0/games/settings` | admins, active moderators | switch happy hour |
| GET | `/v0/games/me` | signed in | acting player's `{ displayName, balance, maxChange }` |
| POST | `/v0/games/balance` | signed in | `{ gameId, amount }` → `{ balance }` |
| POST | `/v0/games/players` | signed in | `{ username, password }` of player 2 → `{ token, displayName, balance }` |

Requests act for the signed-in user. Sending the second player's token in the `X-Game-Player` header makes them act for player 2. That token is only accepted alongside the session it was issued to.
