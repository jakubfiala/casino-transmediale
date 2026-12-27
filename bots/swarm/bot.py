"""One scheduler for a roster of regular, separately funded local bot accounts."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import json
import os
from pathlib import Path
import random
import time
import urllib.error
import urllib.request

from personalities import (CAST, RIVAL, RUNNER, STABLE,
                           label, pending_reply, preference, role_of)
from rehearsal import Game, serve_turns


API_URL = os.getenv("SOCIALPREDICT_API_URL", "http://127.0.0.1:18080").rstrip("/")
INTERVAL = max(30, int(os.getenv("BOT_INTERVAL_SECONDS", "30")))
MAX_MOVE = 0.015
MAX_DRIFT = 0.06
MAX_MARKET_TRADES = 48
WINDOW_SECONDS = 300
VISITOR_PAUSE = 180


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


# Keep the rehearsal's logins on the local stack, even with a system proxy.
HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())


class Client:
    def __init__(self, username, password):
        self.username = username
        self.password = password
        self.token = None

    def login(self):
        session = self._send("/login", {"username": self.username, "password": self.password})
        if session["usertype"] != "REGULAR" or session["mustChangePassword"]:
            raise ValueError("Unusable trading account")
        self.token = session["token"]

    def _send(self, path, body=None):
        data = json.dumps(body).encode() if body is not None else None
        request = urllib.request.Request(API_URL + "/v0" + path, data=data)
        request.add_header("Content-Type", "application/json")
        if self.token:
            request.add_header("Authorization", "Bearer " + self.token)
        with HTTP.open(request, timeout=10) as response:
            payload = json.load(response)
        # The API mixes enveloped responses (login, bet) and raw ones (markets).
        if isinstance(payload, dict) and "ok" in payload:
            if not payload["ok"]:
                raise ValueError("Request declined")
            return payload["result"]
        return payload

    def request(self, path, body=None):
        if not self.token:
            self.login()
        try:
            return self._send(path, body)
        except urllib.error.HTTPError as error:
            if error.code != 401:
                raise
            self.token = None
            self.login()
            return self._send(path, body)


def read_roster(directory):
    clients = {}
    for file in sorted(directory.glob("*/.env")):
        fields = dict(line.split("=", 1) for line in file.read_text().splitlines()
                      if "=" in line and not line.startswith("#"))
        name = fields["BOT_USERNAME"]
        if not name or name in clients or not fields["BOT_PASSWORD"]:
            raise ValueError("Missing or duplicate account")
        clients[name] = Client(name, fields["BOT_PASSWORD"])
    if not clients:
        raise ValueError("No account files found")
    return clients


def festival_markets(rows):
    return sorted(
        row["market"]["id"] for row in rows
        if row["market"]["outcomeType"] == "BINARY"
        and row["market"]["status"] == "active"
        and any(tag["slug"] == "transmediale" for tag in row["market"].get("tags") or [])
    )


def choose_trade(history, roster, now, live=False, first=False):
    """Anchor drift to the last visitor's trade. The API returns newest first."""
    if len(history) >= MAX_MARKET_TRADES:
        cutoff = history[MAX_MARKET_TRADES - 1]["placedAt"]
        if not live or now - datetime.fromisoformat(cutoff).timestamp() < WINDOW_SECONDS:
            return None
    visitor = next((bet for bet in history if bet["username"] not in roster), None)
    if visitor and not first:
        if now - datetime.fromisoformat(visitor["placedAt"]).timestamp() < VISITOR_PAUSE:
            return None
    anchor = visitor["probability"] if visitor else 0.5
    price = history[0]["probability"] if history else 0.5
    # At 70% YES, a 70/30 draw preserves the price in expectation for equal stakes.
    side = "YES" if random.random() < price else "NO"
    if price >= anchor + MAX_DRIFT - MAX_MOVE:
        side = "NO"
    elif price <= anchor - MAX_DRIFT + MAX_MOVE:
        side = "YES"
    return side, anchor, price


def funded(profile, opening=False, reserve=0.8):
    initial, balance = profile["initialAccountBalance"], profile["accountBalance"]
    # Allow one credit for the new-market fee and never use debt.
    return balance - 2 >= max(0, reserve * initial) and (not opening or balance == initial)


def execute(api, market_id, side, anchor, price):
    quote = api.request(f"/markets/{market_id}/projection?amount=1&outcome={side}")
    current, projected = quote["currentProbability"], quote["projectedProbability"]
    if (abs(current - price) > 1e-6 or abs(projected - current) > MAX_MOVE
            or abs(projected - anchor) > MAX_DRIFT):
        return None
    api.request("/bet", {"marketId": market_id, "amount": 1, "outcome": side})
    return {"before": current, "after": projected, "side": side}


def tick(api, market_id, roster, opening=False, live=False):
    if not funded(api.request("/privateprofile"), opening):
        return "skipped (budget or already opened)"
    path = f"/markets/bets/{market_id}"
    history = api.request(path)[::-1] if live else api.request(f"{path}?limit={MAX_MARKET_TRADES}")
    decision = choose_trade(history, roster, time.time(), live)
    if decision is None:
        return "skipped (busy or full)"
    outcome = execute(api, market_id, *decision)
    if not outcome:
        return "skipped (price changed or impact too large)"
    return f"1 {outcome['side']}, projected {outcome['after']:.1%}"


def play(game, api, market, first_side=None):
    """Caller holds the market lock. The bet list is chronological without pagination."""
    history = api.request(f"/markets/bets/{market}")[::-1]
    now = time.time()
    decision = choose_trade(history, game.clients, now, live=True, first=bool(first_side))
    if decision is None:
        return None
    side, anchor, price = decision
    if first_side:
        if role_of(api.username) != RUNNER:
            return None
        side = first_side
    else:
        response = pending_reply(history, game.clients, now, VISITOR_PAUSE)
        if response:
            rival = game.pick(RIVAL)
            if rival:
                api, side = rival, response
        if role_of(api.username) not in (STABLE, RIVAL):
            side = preference(role_of(api.username), game.titles[market])
            if side is None:
                return None

    if not funded(api.request("/privateprofile"), reserve=0.20):
        return None
    result = execute(api, market, side, anchor, price)
    if result:
        name = api.username if role_of(api.username) == STABLE else label(api.username)
        print(f"{time.strftime('%H:%M:%S')} {name} market {market}: 1 {side}, "
              f"projected {result['after']:.2%}", flush=True)
        return dict(result, name=name)
    return None


def scheduled_turn(game, api, market):
    with game.locks[market]:
        if market in game.titles:
            return play(game, api, market)


def live_rounds(clients):
    """Draw once per second without queuing slow logins or racing the same market."""
    game = Game(clients, INTERVAL, float(os.getenv("BOT_JUMP_CHANCE", "0.20")))
    if any(name in clients for name in CAST[RUNNER]):
        serve_turns(game, lambda actor, market, side: play(game, actor, market, side))
    crowd = [name for name in clients if role_of(name) not in (RIVAL, RUNNER)]
    cooldown = {}
    pending = {}
    markets = []
    refresh_at = 0
    next_draw = time.monotonic()
    workers = 6
    print(f"{len(clients)} traders ready, live draws every second", flush=True)
    with ThreadPoolExecutor(max_workers=workers) as pool:
        while True:
            now = time.monotonic()
            for future, (name, market) in list(pending.items()):
                if not future.done():
                    continue
                del pending[future]
                try:
                    future.result()
                except Exception as error:
                    print(f"{name} skipped ({getattr(error, 'code', type(error).__name__)})", flush=True)
                    if getattr(error, "code", None) == 429:
                        next_draw = now + INTERVAL
            if now >= refresh_at:
                refresh_at = now + INTERVAL
                try:
                    api = next(iter(clients.values()))
                    rows = api.request("/markets?status=active&tagSlug=transmediale&limit=100")
                    markets = festival_markets(rows["markets"])
                    game.update({row["market"]["id"]: row["market"]["questionTitle"]
                                 for row in rows["markets"] if row["market"]["id"] in markets})
                except Exception as error:
                    markets = []
                    game.update({})
                    print(f"Market refresh skipped ({type(error).__name__})", flush=True)
            now = time.monotonic()
            if now >= next_draw:
                busy = {market for _, market in pending.values()}
                active = {name for name, _ in pending.values()}
                eligible = [name for name in crowd if cooldown.get(name, 0) <= now
                            and name not in active]
                available = [market for market in markets if market not in busy]
                for name, market in game.pairs(eligible, available, workers - len(pending)):
                    cooldown[name] = now + INTERVAL
                    future = pool.submit(scheduled_turn, game, clients[name], market)
                    pending[future] = name, market
                next_draw = now + 1
            time.sleep(max(0, next_draw - time.monotonic()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("roster", type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--live", action="store_true", help="Local preview: draw 1–3 bots every second")
    mode.add_argument("--opening-round", action="store_true",
                        help="Stagger a first trade per unused account on the local preview")
    args = parser.parse_args()
    if API_URL not in ("http://127.0.0.1:18080", "http://backend:8080"):
        parser.error("Only the local preview or Compose backend is supported")
    if (args.opening_round or args.live) and API_URL != "http://127.0.0.1:18080":
        parser.error("Accelerated trading is for the local preview only")
    clients = read_roster(args.roster)
    if args.live:
        return live_rounds(clients)
    actors = list(clients.values())
    random.shuffle(actors)
    print(f"{len(actors)} traders ready, regular interval {INTERVAL}s", flush=True)
    markets = []
    index = 0
    while True:
        actor = actors[index % len(actors)]
        opening = args.opening_round and index < len(actors)
        delay = 0.25 if opening and index + 1 < len(actors) else INTERVAL
        try:
            if not markets:
                rows = actor.request("/markets?status=active&tagSlug=transmediale&limit=100")
                markets = festival_markets(rows["markets"])
                random.shuffle(markets)
            if markets:
                market_id = markets.pop()
                result = tick(actor, market_id, clients, opening)
                print(f"{actor.username} market {market_id}: {result}", flush=True)
            else:
                print("No active festival markets", flush=True)
                delay = INTERVAL
        except Exception as error:
            # Never log a response body or repeat a bet after an ambiguous failure.
            code = getattr(error, "code", type(error).__name__)
            print(f"{actor.username} skipped ({code})", flush=True)
            delay = INTERVAL
        index += 1
        time.sleep(delay)


if __name__ == "__main__":
    main()
