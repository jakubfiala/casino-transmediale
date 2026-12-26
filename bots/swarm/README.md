# Festival swarm

One scheduler runs 100 independent play-money accounts against the local Casino Transmediale API. The cast, strategies, tests and optional browser build live here. The only shared setup change is an opt-in service in the bot Compose file.

## Live cast

The rehearsal assigns the 23 specialists by username in `personalities.py`. All other accounts are stabilizers. The local test accounts have matching profile names and bios. The site's trader count includes all the bots.

| Count | Role | Behavior |
| ---: | --- | --- |
| 77 | Stabilizers | Bet YES with the current market probability. Near the drift limit, push back toward the most recent visitor price. |
| 6 | Coin flips | Draw YES or NO with equal probability. |
| 5 | Tech optimists | Back uninterrupted power and internet, and livestreaming of all three keynotes. |
| 5 | Tech pessimists | Take the opposite side on those same two questions. |
| 4 | Rivals | Answer each public visitor purchase once on the opposite side, after the market has been quiet for three minutes. |
| 3 | Front-runners | Occasionally get the first turn on the same side as a player using the local game form. |

Tech bots only trade exact question titles in `TECH_SUCCESS`. New or edited questions need an explicit mapping. Rival replies use public trade history, oldest unanswered purchase first. A sale does not create a reply. A visitor is anyone outside the supplied roster.

### Local game turn

The optional preview build shows the rule on the buy form. When a player submits a purchase, the form sends only the question number and side to a loopback game service. It sends no player identity, login or stake. The draw probability defaults to 20% and can be adjusted with `BOT_JUMP_CHANCE` between 0 and 1. A successful draw gives one eligible front-runner a one-credit turn. The original form then submits the player's purchase through the existing app API.

The receipt shows the bot name and projected odds before and after its play. The market calculates shares and payouts separately, so this change in probability does not imply an extra fee. These are separate game actions. The bot's turn can stand if the player purchase subsequently fails. If the local service is offline the player can still submit. Standard builds, direct API purchases and sales do not trigger this mechanic.

## Run a rehearsal

Use Python 3.11 or newer. Start a local development API at `http://127.0.0.1:18080` with funded test accounts and active binary questions tagged `transmediale`. The current rehearsal uses the questions in `scripts/example_transmediale_markets.sql`, a 50% baseline, a starting weight of 50 and 100 play credits per trader. The repository defaults of zero balance and starting weight 10 can cause all bets to be skipped. The dedicated local API allows 5 logins and 30 general requests per second with bursts of 10 and 50.

An administrator supplies bot accounts as described in [the bot setup guide](../README.md). Keep each account in its own directory under the roster with a private `.env` containing unquoted `BOT_USERNAME` and `BOT_PASSWORD` lines. Keep the roster outside version control. Start a single scheduler from the repository root.

```sh
python3 bots/swarm/bot.py /path/to/roster --live
```

The browser build uses the existing frontend dependencies. Run the following commands from the repository root with a Node version supported by the frontend. The build writes only to the ignored rehearsal directory. The stock Vite configuration and frontend sources stay unchanged.

```sh
node bots/swarm/preview.mjs
cd frontend
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5173 --strictPort --outDir ../.codex-tmp/rehearsal/web
```

Open [the local market](http://127.0.0.1:5173/markets). The preview polls visible feeds and market details every 2.5 seconds. Only the local build connects to the first-turn service at `127.0.0.1:18081`.

## Limits and slower modes

- Each second the live scheduler draws one to three eligible bots and different questions. Each bot waits at least 30 seconds between turns. Slow logins, market eligibility, price checks and cooldowns can reduce actual activity.
- Scheduled trading pauses on a question for three minutes after outside activity. A new player-triggered first turn is independent of this pause. All roles observe the 48-trade rolling five-minute limit per question.
- Each bot spends one play credit plus any first-trade fee. It checks the price projection, skips moves above 1.5 percentage points and stays within six percentage points of the latest visitor price or the opening 50%. A concurrent order can still change the price between projection and purchase.
- The live rehearsal reserves 20% of starting funds. The slower baseline reserves 80%. Neither mode borrows, sells or tops up accounts. Activity slows as balances run down.
- Without `--live`, the scheduler runs the original stabilizing strategy for all supplied accounts, one turn across the roster every 30 seconds. Each question retires after 48 total trades. `--opening-round` staggers one early turn per untouched account before this slower schedule. Increase `BOT_INTERVAL_SECONDS` to lengthen the cooldown or slow the baseline. Stop the foreground process with Ctrl-C.

For optional development Compose use, place the accounts under `bots/swarm/roster/`. This profile mounts the roster read-only and runs the slower baseline.

```sh
docker compose -f bots/compose.yaml --profile swarm up -d --build swarm
docker compose -f bots/compose.yaml --profile swarm stop swarm
```

## Checks

```sh
python3 -m unittest discover -s bots/swarm
docker compose -f bots/compose.yaml --profile swarm config --quiet
```
