import datetime as dt, json, os, sys, tempfile, unittest
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scripts"))
import value

NOW = dt.datetime(2026, 12, 26, 6, 0, tzinfo=dt.timezone.utc)
G = dict(id=1, date="2026-12-26", away="VGK", home="SJS", start="2026-12-27T03:00:00Z")


def book(k, h, a, draw=None, lu="2026-12-26T05:59:00Z"):
    oc = [dict(name="SJS", price=h), dict(name="VGK", price=a)] + ([dict(name="Draw", price=draw)] if draw else [])
    return dict(key=k, last_update=lu, markets=[dict(key="h2h", outcomes=oc)])


def ev(*b):
    return [dict(home_team="SJS", away_team="VGK", commence_time="2026-12-27T03:10:00Z", bookmakers=list(b))]


class Value(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.TemporaryDirectory(); self.r = self.d.name; self.log = dict(ok=[], fail=[])

    def tearDown(self):
        self.d.cleanup()

    def go(self, e, p=0.30, now=NOW, mode="am", games=()):
        value.run(e, dict(version=4.6, games=[dict(id=1, p_home=p)]), dict(week=[G], upcoming=[G]), dict(games=list(games)), lambda x: x, mode, self.log, now, self.r)
        return json.load(open(self.r + "/history/value.json"))

    def test_signal_then_frozen_late_and_result(self):
        J = self.go(ev(book("pinnacle", 2.50, 1.60), book("soft", 2.35, 1.66)))
        s = dict(J["signals"][0])
        self.assertEqual((s["pick"], s["odds"], s["book"], s["ref"]), ("VGK", 1.66, "soft", 1.60))
        self.assertGreaterEqual(s["odds"], s["min"]); self.assertEqual(s["base"], s["ref"] >= s["min"])
        J = self.go(ev(book("pinnacle", 2.80, 1.50, lu="2026-12-26T19:59:00Z")), p=0.6, now=NOW + dt.timedelta(hours=14), mode="pm")
        self.assertEqual(len(J["signals"]), 1); t = J["signals"][0]
        self.assertEqual({k: v for k, v in t.items() if k != "late"}, {k: v for k, v in s.items() if k != "late"})
        self.assertGreater(t["late"]["p_line"], t["p_line"])
        J = self.go([], now=NOW + dt.timedelta(days=1), games=[{**G, "as": 4, "hs": 3, "end": "OT"}])
        self.assertEqual((J["signals"][0]["result"], J["signals"][0]["score"]), ("hit", "4:3 ОТ"))
        self.assertIn("+66.0%", value.report(J))
        self.assertEqual(len(json.load(open(self.r + "/history/odds/2026-12-26.json"))["1"]["caps"]), 2)

    def test_no_signal_checked_once(self):
        J = self.go(ev(book("pinnacle", 3.2, 1.36)), p=0.30)
        self.assertEqual((len(J["signals"]), len(J["checked"])), (0, 1))
        J = self.go(ev(book("pinnacle", 2.0, 1.9)), p=0.30)
        self.assertEqual((len(J["signals"]), len(J["checked"])), (0, 1))

    def test_too_early_or_started(self):
        self.assertEqual(self.go(ev(book("pinnacle", 2.5, 1.6)), now=NOW - dt.timedelta(days=2))["checked"], [])
        self.assertEqual(self.go(ev(book("pinnacle", 2.5, 1.6)), now=NOW + dt.timedelta(days=2))["checked"], [])

    def test_bad_prices_ignored(self):
        b = value.parse(ev(book("pinnacle", 2.5, 1.6), book("a", 2.45, 1.62), book("b", 2.4, 1.63), book("swap", 1.6, 2.5), book("betfair_ex_eu", 2.6, 1.7),
                           book("x3", 3.0, 1.9, 4.2), book("old", 2.5, 1.65, lu="2026-12-26T01:00:00Z"))[0], NOW)
        self.assertNotIn("old", b["w"]); self.assertIn("x3", b["w3"])
        v = value.view(b["w"]); self.assertEqual(v["best"][1], [1.63, "b"])


if __name__ == "__main__":
    unittest.main()
