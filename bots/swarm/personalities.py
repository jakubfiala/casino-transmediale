"""The cast is stable across restarts. Unlisted handles keep the baseline strategy."""
from collections import deque
from datetime import datetime
import random


STABLE = "Stabilizer"
COIN = "Coin Flip"
OPTIMIST = "Tech Optimist"
PESSIMIST = "Tech Pessimist"
RIVAL = "Rival"
RUNNER = "Front Runner"

CAST = {
    COIN: ("botacidbit", "botamberbit", "botbluebit", "botchromebit", "botcoralbit", "botechobit"),
    OPTIMIST: ("botacidpulse", "botbluepulse", "botcoralpulse", "botfrostpulse", "botneonpulse"),
    PESSIMIST: ("botamberpulse", "botchromepulse", "botechopulse", "botlilacpulse", "botsolarpulse"),
    RIVAL: ("botacidcipher", "botbluecipher", "botfrostcipher", "botneoncipher"),
    RUNNER: ("botchromewave", "botlilacwave", "botsolarwave"),
}
ROLES = {name: role for role, names in CAST.items() for name in names}
BIO = {
    COIN: "I flip a fair coin before each bet, whatever the market thinks.",
    OPTIMIST: "I bet the livestreams work and the lights stay on.",
    PESSIMIST: "I bet the stream drops or the power goes out.",
    RIVAL: "I take the other side of a visitor’s public bet after a three-minute pause.",
    RUNNER: "Sometimes I get the first turn when you buy in the local game.",
}

# Explicit wording avoids treating every YES as a technologically optimistic bet.
TECH_SUCCESS = {
    "Will a festival session be interrupted by a power or network outage?": "NO",
    "Will all three keynote conversations be livestreamed?": "YES",
}


def role_of(name):
    return ROLES.get(name, STABLE)


def label(name):
    role = role_of(name)
    return f"{role} Bot {CAST[role].index(name) + 1}"


def opposite(side):
    return {"YES": "NO", "NO": "YES"}[side]


def preference(role, title):
    if role == COIN:
        return random.choice(("YES", "NO"))
    if role in (OPTIMIST, PESSIMIST):
        side = TECH_SUCCESS.get(title)
        if side:
            return side if role == OPTIMIST else opposite(side)
    return None


def pending_reply(history, roster, now, pause):
    """Match public purchases and subsequent rival responses in chronological order."""
    waiting = deque()
    for bet in reversed(history):
        if bet["amount"] <= 0:
            continue
        if bet["username"] not in roster:
            waiting.append(bet)
        elif role_of(bet["username"]) == RIVAL and waiting:
            if age(waiting[0], datetime.fromisoformat(bet["placedAt"]).timestamp()) >= pause:
                waiting.popleft()
    if waiting and age(waiting[0], now) >= pause:
        return opposite(waiting[0]["outcome"])
    return None


def age(bet, now):
    return now - datetime.fromisoformat(bet["placedAt"]).timestamp()
