"""Без линии (нет ключа кэфов) прогноз на исход пишется и попадает в журнал до матча, ничего не падает."""
import copy, datetime as dt, gzip, json, sys, unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import texts

NOW = dt.datetime(2026, 12, 22, 12, 0, tzinfo=dt.timezone.utc)


def game(gid, odds=False):
    v = dict(fav="home", p_fav=.6, level="noodds")
    g = dict(id=gid, p_home=.6, p_away=.4, p_over=.55, p_under=.45, lam_home=3.2, lam_away=2.8, exp_total=6.0, verdict=v)
    u = dict(id=gid, away="STL", home="TBL", start="2026-12-23T00:00:00Z", date="2026-12-22", goalies=[])
    if odds:
        v.update(level="pass", mkt_fav="home", vs_market=False, total=dict(side="over", line=5.5, p=.55, mkt_side="over", vs_market=False, value=None))
        g.update(mkt_home=.58, mkt_away=.42)
        u["odds"] = dict(home=1.7, away=2.2, total=5.5, over=1.9, under=1.95)
    return u, g


class NoOdds(unittest.TestCase):
    def run_both(self, odds):
        u, g = game(1, odds)
        data = dict(results_date="2026-12-21", upcoming_date="2026-12-22", upcoming=[u], journal=[], daily={})
        model = dict(games=[g])
        with mock.patch.object(texts, "now", return_value=NOW):
            self.assertTrue(texts.fallback(data, model, dict(games=[]), {}))
            morning = copy.deepcopy(data["journal"])
            texts.final(data, model)
        return data, morning

    def test_win_forecast_without_line(self):
        data, morning = self.run_both(False)
        self.assertEqual([(j["type"], j["pick"], j["odds"]) for j in morning], [("win", "TBL", None)])
        self.assertEqual(len(data["journal"]), 1)
        self.assertTrue(data["journal"][0]["final"])
        self.assertEqual(data["upcoming"][0]["pick"], "TBL")
        self.assertNotIn("total_pick", data["upcoming"][0])
        self.assertNotIn("None", json.dumps(data["model_tab"], ensure_ascii=False))

    def test_line_still_gives_total(self):
        data, morning = self.run_both(True)
        self.assertEqual([j["type"] for j in morning], ["win", "total"])
        self.assertEqual(data["upcoming"][0]["total_pick"]["line"], 5.5)

    def test_started_game_is_never_added(self):
        u, g = game(1)
        data = dict(upcoming_date="2026-12-22", upcoming=[u], journal=[])
        with mock.patch.object(texts, "now", return_value=dt.datetime(2026, 12, 23, 0, 1, tzinfo=dt.timezone.utc)):
            texts.journal_add(data, u, g, "2026-12-22")
        self.assertEqual(data["journal"], [])


if __name__ == "__main__":
    unittest.main()
