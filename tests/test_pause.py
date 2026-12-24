import datetime as dt, json, os, sys, unittest
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import pause, tg

H = dict(e=tg.e, T=tg.T, RU=tg.RU, plural=tg.plural, ru_date=tg.ru_date, head_path=tg.head_path)


def data(rd, ud):
    sk = [dict(name=f"P{i}", team="EDM", pos="D" if i % 2 else "C", gp=30, g=30 - i, a=20, pts=50 - i) for i in range(24)]
    return dict(results_date=rd, upcoming_date=ud, skaters=sk, russians=[dict(name=f"P{i}") for i in range(12)],
                goalies=[dict(name=f"G{i}", team="BOS", gp=20, w=10, sv=.92 - i / 1000, gaa=2) for i in range(12)],
                upcoming=[dict(id=2026020610, date=ud, away="TBL", home="FLA", start=ud + "T23:00:00Z")])


def keys(D, *now):
    return [x["key"].split(":")[-1] for x in pause.posts(D, tg.Names(), tg.MSK, tg.URL, dt.datetime(*now, tzinfo=tg.MSK), H)]


class Pause(unittest.TestCase):
    def test_days(self):
        D = data("2026-12-22", "2026-12-26")
        self.assertEqual(keys(D, 2026, 12, 24, 14), ["break", "scorers"])
        self.assertEqual(keys(D, 2026, 12, 26, 13), ["goalies", "snipers"])
        self.assertEqual(keys(D, 2026, 12, 27, 13), [])

    def test_no_pause(self):
        self.assertEqual(keys(data("2026-12-22", "2026-12-23"), 2026, 12, 23, 14), [])
        self.assertEqual(keys(data("2026-12-22", "2026-12-24"), 2026, 12, 24, 14), [])

    def test_empty_days_keep_the_pause(self):
        # 24.12.2026: дневной сбор сдвинул results_date на день без игр, и пауза началась бы заново
        for rd in ("2026-12-23", "2026-12-24", "2026-12-25"):
            D = dict(data(rd, "2026-12-26"), results_status=dict(date=rd, scheduled_ids=[], finished_ids=[]))
            G = [dict(date="2026-12-21"), dict(date="2026-12-22")]
            self.assertEqual(pause.played(D, G), "2026-12-22")
        D = dict(data("2026-12-23", "2026-12-26"), results_status=dict(date="2026-12-23", scheduled_ids=[1], finished_ids=[]))
        self.assertEqual(pause.played(D, [dict(date="2026-12-22")]), "2026-12-23")

    def test_text(self):
        x = pause.posts(data("2027-02-01", "2027-02-05"), tg.Names(), tg.MSK, tg.URL, dt.datetime(2027, 2, 3, 14, tzinfo=tg.MSK), H)
        self.assertIn("в субботу, 6 февраля, в 02:00 мск", x[0]["text"]); self.assertIn("1 матч", x[0]["text"]); self.assertIn("50 очков", x[1]["text"])

    def test_rookie(self):
        S = lambda s, n, t=2: dict(season=s, gamesPlayed=n, gameTypeId=t, leagueAbbrev="NHL")
        r = lambda L, b="2005-01-01": pause.is_rookie(L, b, 20262027)
        self.assertTrue(r([S(20252026, 25), S(20252026, 20, 3)])); self.assertFalse(r([S(20252026, 26)]))
        self.assertFalse(r([S(20252026, 6), S(20242025, 6)])); self.assertTrue(r([S(20252026, 6), S(20242025, 5)]))
        self.assertFalse(r([], "2000-09-15")); self.assertTrue(r([], "2000-09-16"))


if __name__ == "__main__":
    unittest.main()
