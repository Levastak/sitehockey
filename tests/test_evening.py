import datetime as dt, json, os, sys, tempfile, unittest
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scripts"))
import evening

U = dt.timezone.utc
NOW = dt.datetime(2027, 1, 3, 21, 15, tzinfo=U)
G = dict(id=1, date="2027-01-03", away="CGY", home="WPG", start="2027-01-04T00:00:00Z")


def papi(h, a, active=True, suspended=False, hid=3676, aid=3679, start="2027-01-04T00:00:00.000Z"):
    p = lambda x: dict(players={"0": dict(price=x, active=active)})
    return [dict(participant1Id=hid, participant2Id=aid, startTime=start,
                 bookmakerOdds=dict(x=dict(suspended=suspended, markets={"151": dict(outcomes={"151": p(h), "152": p(a)})})))]


def events(h, a):
    return [dict(home_team="WPG", away_team="CGY", commence_time="2027-01-04T00:07:00Z",
                 bookmakers=[dict(key="pinnacle", markets=[dict(key="h2h", outcomes=[dict(name="WPG", price=h), dict(name="CGY", price=a)])])])]


class Evening(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.TemporaryDirectory(); self.log = dict(ok=[], fail=[]); self.asked = []

    def tearDown(self):
        self.d.cleanup()

    def go(self, ev=(), p=0.66, now=NOW, games=(), g=G, **books):
        def fetch(b):
            self.asked.append(b)
            return books.get("pin" if b.startswith("pin") else "fon", [])
        evening.run(ev, dict(version=4.6, games=[dict(id=1, p_home=p)]), dict(upcoming=[g]), dict(games=list(games)), lambda x: x, self.log, now, self.d.name, fetch)
        return json.load(open(self.d.name + "/history/evening.json"))

    def test_favourite_signal_uses_russian_price(self):
        J = self.go(events(1.63, 2.42), fon=papi(1.60, 2.20))
        s = J["signals"][0]
        self.assertEqual((s["pick"], s["odds"], s["fav"], s["pin"]), ("WPG", 1.64, True, 1.63))
        self.assertEqual(self.asked, ["fonbet"])

    def test_price_follows_margin_of_source(self):
        row = self.go(events(1.63, 2.42), p=0.60, fon=papi(1.65, 2.25))["checked"][0]
        self.assertEqual(row["ru"], [1.64, 2.24])      # маржа источника уже почти российская: кэф не завышаем
        self.assertAlmostEqual(1 / row["ru"][0] + 1 / row["ru"][1], 1.053, delta=0.006)

    def test_no_edge_no_signal_but_checked_once(self):
        J = self.go(events(1.63, 2.42), p=0.60, fon=papi(1.60, 2.20))
        self.assertEqual((len(J["signals"]), len(J["checked"])), (0, 1))
        J = self.go(events(1.63, 2.42), p=0.90, fon=papi(1.60, 2.20))
        self.assertEqual((len(J["signals"]), len(J["checked"])), (0, 1))

    def test_result_is_filled_and_signal_frozen(self):
        self.go(events(1.63, 2.42), fon=papi(1.60, 2.20))
        J = self.go(now=NOW + dt.timedelta(hours=14), games=[dict(id=1, hs=3, **{"as": 2}, end="OT")])
        s = J["signals"][0]
        self.assertEqual((s["result"], s["score"], s["odds"]), ("hit", "2:3 ОТ", 1.64))

    def test_early_run_leaves_late_games_to_evening(self):
        early = dt.datetime(2027, 1, 3, 14, 25, tzinfo=U)
        self.assertEqual(self.go(events(1.63, 2.42), now=early, fon=papi(1.60, 2.20))["checked"], [])
        self.assertEqual(self.asked, [])
        g = {**G, "start": "2027-01-03T18:00:00Z"}
        self.assertEqual(len(self.go(events(1.63, 2.42), now=early, g=g, fon=papi(1.60, 2.20, start="2027-01-03T18:00:00.000Z"))["checked"]), 1)

    def test_delayed_late_run_after_midnight_still_works(self):
        g = {**G, "start": "2027-01-04T03:00:00Z"}
        J = self.go(events(1.63, 2.42), now=dt.datetime(2027, 1, 4, 0, 40, tzinfo=U), g=g, fon=papi(1.60, 2.20, start="2027-01-04T03:00:00.000Z"))
        self.assertEqual(len(J["checked"]), 1)

    def test_pinnacle_from_second_source_only_when_missing(self):
        J = self.go((), fon=papi(1.60, 2.20), pin=papi(1.63, 2.42))
        self.assertEqual((self.asked, len(J["signals"])), (["fonbet", "pinnacle+30"], 1))

    def test_closed_market_and_started_game_are_skipped(self):
        self.assertEqual(self.go(events(1.63, 2.42), fon=papi(1.60, 2.20, active=False))["checked"], [])
        self.assertEqual(self.go(events(1.63, 2.42), now=dt.datetime(2027, 1, 4, 0, 1, tzinfo=U), fon=papi(1.60, 2.20))["checked"], [])

    def test_stops_after_march_7(self):
        g = {**G, "date": "2027-03-08", "start": "2027-03-09T00:00:00Z"}
        self.assertEqual(self.go(events(1.63, 2.42), now=dt.datetime(2027, 3, 8, 21, 0, tzinfo=U), g=g, fon=papi(1.60, 2.20))["checked"], [])

    def test_source_failure_keeps_results(self):
        self.go(events(1.63, 2.42), fon=papi(1.60, 2.20))

        def boom(_):
            raise RuntimeError("OddsPapi: HTTPError 500")
        with self.assertRaises(RuntimeError):
            evening.run([], dict(games=[dict(id=2, p_home=.5)]), dict(upcoming=[{**G, "id": 2}]), dict(games=[dict(id=1, hs=1, **{"as": 4})]), lambda x: x, self.log, NOW, self.d.name, boom)
        self.assertEqual(json.load(open(self.d.name + "/history/evening.json"))["signals"][0]["result"], "miss")

    def test_all_32_clubs(self):
        self.assertEqual(len(set(evening.TEAMS.values())), 32)


if __name__ == "__main__":
    unittest.main()
