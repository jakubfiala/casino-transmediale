import unittest
from unittest.mock import Mock, patch
import urllib.error

import bot
from rehearsal import Game


def trade(username, probability, when="2026-12-21T12:00:00Z"):
    return {"username": username, "probability": probability, "placedAt": when}


def account(history=None, current=0.5, projected=0.51, balance=100):
    api = Mock()
    api.request.side_effect = [
        {"initialAccountBalance": 100, "accountBalance": balance},
        history or [],
        {"currentProbability": current, "projectedProbability": projected},
        {"amount": 1},
    ]
    return api


class SwarmTests(unittest.TestCase):
    @patch("bot.random.randint", return_value=3)
    def test_live_draw_has_distinct_actors_and_markets(self, _):
        game = Game({}, 30)
        game.update(dict.fromkeys(range(1, 5), "Sample"))
        pairs = list(game.pairs(["a", "b", "c", "d"], [1, 2, 3, 4], 6))
        self.assertEqual(len(pairs), 3)
        self.assertEqual(len({actor for actor, _ in pairs}), 3)
        self.assertEqual(len({market for _, market in pairs}), 3)
        self.assertEqual(len(list(game.pairs(["a", "b"], [1], 2))), 1)
        self.assertEqual(list(game.pairs(["a"], [1], 0)), [])

    def test_live_market_limit_recovers_after_five_minutes(self):
        history = [trade("bot1", 0.5)] * bot.MAX_MARKET_TRADES
        when = bot.datetime.fromisoformat(history[0]["placedAt"]).timestamp()
        self.assertIsNone(bot.choose_trade(history, {"bot1"}, when + 299, live=True))
        self.assertIsNotNone(bot.choose_trade(history, {"bot1"}, when + 300, live=True))

    def test_live_history_is_read_oldest_first(self):
        history = [trade("bot1", 0.51), trade("bot2", 0.52)]
        api = account(history=history, current=0.52, projected=0.53)
        bot.tick(api, 2, {"bot1", "bot2"}, live=True)
        self.assertEqual(api.request.call_args_list[1].args, ("/markets/bets/2",))
        self.assertEqual(api.request.call_args.args[0], "/bet")

    def test_festival_markets_only(self):
        market = {"id": 7, "status": "active", "outcomeType": "BINARY",
                  "tags": [{"slug": "transmediale"}]}
        rows = [{"market": dict(market, **change)} for change in [
            {}, {"id": 1, "status": "closed"}, {"id": 2, "tags": None},
            {"id": 3, "outcomeType": "OTHER"}, {"id": 4, "tags": [{"slug": "sports"}]},
        ]]
        self.assertEqual(bot.festival_markets(rows), [7])

    @patch("bot.random.random", return_value=0.2)
    def test_one_point_order_with_projection(self, _):
        api = account()
        bot.tick(api, 2, {"bot1"})
        self.assertEqual(api.request.call_args_list[-2].args,
                         ("/markets/2/projection?amount=1&outcome=YES",))
        api.request.assert_called_with("/bet", {"marketId": 2, "amount": 1, "outcome": "YES"})

    def test_price_impact_stale_history_and_drift_block_orders(self):
        for api in [account(projected=0.545), account(current=0.53, projected=0.54),
                    account([trade("bot1", 0.559)], current=0.559, projected=0.57)]:
            bot.tick(api, 2, {"bot1"})
            self.assertEqual(api.request.call_count, 3)

    def test_preserves_funds_and_skips_opened_account(self):
        for balance, opening in [(81, False), (98, True)]:
            api = account(balance=balance)
            bot.tick(api, 2, {"bot1"}, opening)
            api.request.assert_called_once_with("/privateprofile")

    def test_visitor_pause_and_new_anchor(self):
        visitor = trade("visitor", 0.7)
        when = bot.datetime.fromisoformat(visitor["placedAt"]).timestamp()
        history = [trade("bot1", 0.71), visitor]
        self.assertIsNone(bot.choose_trade(history, {"bot1"}, when + 179))
        with patch("bot.random.random", return_value=0.68):
            self.assertEqual(bot.choose_trade(history, {"bot1"}, when + 181), ("YES", 0.7, 0.71))

    def test_full_market_skipped(self):
        self.assertIsNone(bot.choose_trade([trade("bot1", 0.5)] * bot.MAX_MARKET_TRADES,
                                           {"bot1"}, 0))

    def test_session_refresh_and_no_replay_on_rate_limit(self):
        api = bot.Client("bot1", "")
        api.token = "expired"
        login = {"token": "fresh", "usertype": "REGULAR", "mustChangePassword": False}
        unauthorized = urllib.error.HTTPError("", 401, "", {}, None)
        with patch.object(api, "_send", side_effect=[unauthorized, login, []]) as send:
            self.assertEqual(api.request("/markets"), [])
            self.assertEqual(send.call_count, 3)
            self.assertEqual(api.token, "fresh")
        limited = urllib.error.HTTPError("", 429, "", {}, None)
        with patch.object(api, "_send", side_effect=limited) as send:
            with self.assertRaises(urllib.error.HTTPError):
                api.request("/bet", {"amount": 1})
            send.assert_called_once()


if __name__ == "__main__":
    unittest.main()
