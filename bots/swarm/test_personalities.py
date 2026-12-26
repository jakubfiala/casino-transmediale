from collections import Counter
from datetime import datetime, timezone
import unittest
from unittest.mock import Mock, patch

from bot import funded, play
from personalities import (CAST, COIN, OPTIMIST, PESSIMIST, RIVAL, RUNNER, STABLE,
                           TECH_SUCCESS, pending_reply, preference, role_of)
from rehearsal import Game


def purchase(name, when, side="YES", amount=1):
    return {"username": name, "outcome": side, "amount": amount, "probability": 0.5,
            "placedAt": datetime.fromtimestamp(when, timezone.utc).isoformat()}


def trader(name, history=()):
    api = Mock(username=name)
    def respond(path, body=None):
        if path.startswith("/markets/bets/"):
            return list(history)
        if path == "/privateprofile":
            return {"accountBalance": 80, "initialAccountBalance": 100}
        if "/projection?" in path:
            return {"currentProbability": 0.5,
                    "projectedProbability": 0.51 if "YES" in path else 0.49}
        if path == "/bet":
            return body
        raise AssertionError(path)
    api.request.side_effect = respond
    return api


class PersonalityTests(unittest.TestCase):
    def test_cast_is_complete_and_disjoint(self):
        names = {"bot" + a + b
                 for a in "acid amber blue chrome coral echo frost lilac neon solar".split()
                 for b in "bass bit cipher drum flux loop pixel pulse synth wave".split()}
        self.assertEqual(Counter(map(role_of, names)),
                         {STABLE: 77, COIN: 6, OPTIMIST: 5, PESSIMIST: 5, RIVAL: 4, RUNNER: 3})

    def test_tech_bots_have_opposite_views_and_skip_unmapped_topics(self):
        for title in TECH_SUCCESS:
            expected = "NO" if "outage" in title else "YES"
            self.assertEqual(preference(OPTIMIST, title), expected)
            self.assertNotEqual(preference(PESSIMIST, title), expected)
        self.assertIsNone(preference(OPTIMIST, "Question about an exhibition"))
        tech = CAST[OPTIMIST][0]
        game = Game({}, 30)
        game.update({1: "Other", 2: next(iter(TECH_SUCCESS))})
        self.assertEqual(list(game.pairs([tech], [1, 2], 3)), [(tech, 2)])
        self.assertEqual(list(game.pairs([tech], [1], 3)), [])

    def test_coin_draw_is_unweighted(self):
        with patch("personalities.random.choice", return_value="NO") as choose:
            self.assertEqual(preference(COIN, "Other"), "NO")
            choose.assert_called_once_with(("YES", "NO"))

    def test_four_rivals_share_one_reply_per_visitor_purchase(self):
        names = CAST[RIVAL]
        history = [purchase("visitor", 30, "NO", -1), purchase("visitor", 20, "NO"),
                   purchase("visitor", 10)]
        self.assertIsNone(pending_reply(history, names, 189, 180))
        self.assertEqual(pending_reply(history, names, 190, 180), "NO")
        history.insert(0, purchase(names[0], 201, "NO"))
        self.assertEqual(pending_reply(history, names, 202, 180), "YES")
        history.insert(0, purchase(names[2], 202, "YES"))
        self.assertIsNone(pending_reply(history, names, 203, 180))

    @patch("bot.time.time", return_value=200)
    def test_due_rival_replaces_a_normal_turn(self, _):
        crowd = trader("bot1", [purchase("visitor", 20)])
        rival = trader(CAST[RIVAL][0])
        game = Game({a.username: a for a in (crowd, rival)}, 30)
        game.update({1: "Question"})
        receipt = play(game, crowd, 1)
        self.assertEqual(receipt["side"], "NO")
        rival.request.assert_called_with("/bet", {"marketId": 1, "amount": 1, "outcome": "NO"})
        crowd.request.assert_called_once_with("/markets/bets/1")

    def test_first_turn_probability_cooldown_and_receipt(self):
        runner = trader(CAST[RUNNER][0])
        game = Game({runner.username: runner}, 30, 0.2)
        game.update({1: "Question"})
        def go(api, market, side):
            return play(game, api, market, side)
        with patch("rehearsal.random.random", return_value=0.21):
            self.assertEqual(game.first_turn(1, "NO", go), {})
        with patch("rehearsal.random.random", return_value=0.1):
            self.assertEqual(game.first_turn(99, "NO", go), {})
            receipt = game.first_turn(1, "NO", go)
            self.assertEqual((receipt["side"], receipt["before"], receipt["after"]), ("NO", .5, .49))
            runner.request.assert_called_with("/bet", {"marketId": 1, "amount": 1, "outcome": "NO"})
            self.assertEqual(game.first_turn(1, "NO", go), {})

    def test_no_debt_and_reserve(self):
        for balance in (0, 1, 20, 21):
            self.assertFalse(funded({"accountBalance": balance, "initialAccountBalance": 100}, reserve=.2))
        self.assertTrue(funded({"accountBalance": 22, "initialAccountBalance": 100}, reserve=.2))


if __name__ == "__main__":
    unittest.main()
