"""Local play-money game events. No player credentials, identities or stakes."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json

import random
import threading
import time

from personalities import CAST, RUNNER, TECH_SUCCESS, OPTIMIST, PESSIMIST, role_of

ORIGIN = "http://127.0.0.1:5173"
ADDRESS = ("127.0.0.1", 18081)


class Game:
    def __init__(self, clients, interval, chance=0.20):
        if not 0 <= chance <= 1:
            raise ValueError("Jump probability must be between 0 and 1")
        self.clients = clients
        self.interval = interval
        self.chance = chance
        self.titles = {}
        self.locks = {}
        self.ready = {}
        self.guard = threading.Lock()

    def update(self, titles):
        for market_id in titles:
            self.locks.setdefault(market_id, threading.Lock())
        self.titles = titles

    def pick(self, role):
        """Specialists share a cooldown across public activity and local player turns."""
        with self.guard:
            now = time.monotonic()
            choices = [name for name in CAST[role] if name in self.clients
                       and now >= self.ready.get(name, 0)]
            if not choices:
                return None
            name = random.choice(choices)
            self.ready[name] = now + self.interval
            return self.clients[name]

    def pairs(self, eligible, available, capacity):
        # Match the tech specialists first so their two questions remain available.
        size = min(len(eligible), len(available), capacity, random.randint(1, 3))
        actors = random.sample(eligible, size)
        tech = [m for m in available if self.titles[m] in TECH_SUCCESS]
        actors.sort(key=lambda actor: role_of(actor) not in (OPTIMIST, PESSIMIST))
        pool = list(available)
        for actor in actors:
            choices = tech if role_of(actor) in (OPTIMIST, PESSIMIST) else pool
            if not choices:
                continue
            market = random.choice(choices)
            pool.remove(market)
            if market in tech:
                tech.remove(market)
            yield actor, market

    def first_turn(self, market, side, play):
        if market not in self.titles or random.random() >= self.chance:
            return {}
        with self.locks[market]:
            actor = self.pick(RUNNER)
            if actor is None:
                return {}
            return play(actor, market, side) or {}


def serve_turns(game, play):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def valid(self):
            return (self.path == "/turn" and self.headers.get("Origin") == ORIGIN
                    and self.headers.get("Host") == "127.0.0.1:18081")

        def reply(self, data):
            body = json.dumps(data).encode()
            self.send_response(200)
            self.send_header("Access-Control-Allow-Origin", ORIGIN)
            self.send_header("Access-Control-Allow-Methods", "POST")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self):
            if not self.valid():
                return self.send_error(403)
            self.reply({})

        def do_POST(self):
            if not self.valid() or self.headers.get_content_type() != "application/json":
                return self.send_error(403)
            try:
                size = int(self.headers.get("Content-Length", 0))
                if not 0 < size <= 128:
                    return self.send_error(400)
                turn = json.loads(self.rfile.read(size))
                if (not isinstance(turn, dict) or set(turn) != {"market", "side"}
                        or type(turn["market"]) is not int or turn["side"] not in ("YES", "NO")):
                    return self.send_error(400)
            except (ValueError, UnicodeError):
                return self.send_error(400)
            try:
                result = game.first_turn(turn["market"], turn["side"], play)
            except Exception as error:
                print(f"First turn skipped ({type(error).__name__})", flush=True)
                result = {}
            self.reply(result)

    server = ThreadingHTTPServer(ADDRESS, Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server
