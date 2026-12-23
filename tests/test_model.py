"""Модель 4.5: сверка имён и уровень голов для тоталов."""
import contextlib, io, json, os, sys, tempfile, unittest

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import danger
import model


def run(data):
    with tempfile.TemporaryDirectory() as td:
        p = os.path.join(td, "d.json")
        json.dump(data, open(p, "w", encoding="utf-8"))
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            model.main(f"{ROOT}/site/archive.json", p, f"{ROOT}/scripts/prior.json")
        return json.loads(out.getvalue())["games"]


class Names(unittest.TestCase):
    def test_same_player(self):
        for a, b in (("Matthew Savoie", "Matt Savoie"), ("Gabriel Perreault", "Gabe Perreault"), ("Zack Bolduc", "Zachary Bolduc"),
                     ("Leevi Meriläinen (подтв.)", "Leevi Merilainen"), ("Tim Stützle", "Tim Stutzle"), ("P.O Joseph", "Pierre-Olivier Joseph")):
            self.assertEqual(model.nkey(a), model.nkey(b))

    def test_different_players(self):
        for a, b in (("Elias Nils Pettersson", "Elias Pettersson"), ("Miles Wood", "Matthew Wood"), ("Albert Johansson", "Anton Johansson"),
                     ("Martin Jones", "Max Jones"), ("Anders Lee", "Andre Lee"), ("Cole Smith", "Craig Smith")):
            self.assertNotEqual(model.nkey(a), model.nkey(b))

    def test_no_false_merges(self):
        """В одной команде разные игроки не должны получить один ключ (кроме полных тёзок)."""
        d = json.load(open(f"{ROOT}/site/data.json", encoding="utf-8")); seen = {}
        for s in d["skaters"]:
            k = (s["team"], model.nkey(s["name"]))
            self.assertIn(seen.setdefault(k, s["name"]), (s["name"],))


class Danger(unittest.TestCase):
    """Модель 4.6: слой давления (scripts/danger.py, model.py п. 19)."""
    def store(self):
        return json.load(open(f"{ROOT}/history/danger.json", encoding="utf-8"))

    def test_layer(self):
        d = json.load(open(f"{ROOT}/site/data.json", encoding="utf-8")); ts = d["danger"]["teams"]
        self.assertGreaterEqual(len(ts), 32)
        if not d.get("upcoming"):
            self.skipTest("нет ближайших матчей")
        a = run(d); u = d["upcoming"][0]
        e = json.loads(json.dumps(d)); e["danger"]["teams"][u["home"]] = [v + 0.2 for v in ts[u["home"]]]
        b = run(e)
        self.assertGreater(b[0]["p_home"], a[0]["p_home"]); self.assertEqual(b[0]["p_over"], a[0]["p_over"])
        for g in a:
            self.assertAlmostEqual(g["p_home_reg"] + g["p_away_reg"] + g["p_ot"], 1, delta=0.003)
        e["danger"] = {}   # нет данных — прогноз без слоя и метка
        c = run(e)
        self.assertAlmostEqual(c[0]["p_home"], a[0]["p_home_base"], delta=0.001); self.assertIn("danger", c[0]["missing"])

    def test_update_splits_totals(self):
        s = self.store(); n = len(s["games"])
        arc = dict(games=[dict(id=9, date="2026-12-26", away="TOR", home="MTL", hs=1, **{"as": 2}), dict(id=10, date="2026-12-27", away="TOR", home="BOS", hs=1, **{"as": 2})])
        gp, ld, md = s["cum"]["TOR"]
        self.assertEqual(danger.update(s, arc, dict(TOR=dict(gp=gp + 2, ld_xgf=ld + 2.0, md_xgf=md + 1.0))), (2, 0))
        self.assertEqual([r[5:] for r in s["games"] if r[0] in (9, 10)], [[1.0, 0.5], [1.0, 0.5]])
        self.assertEqual(danger.update(s, arc, dict(TOR=dict(gp=gp + 2, ld_xgf=ld + 2.0, md_xgf=md + 1.0))), (0, 0))
        self.assertEqual(danger.update(s, arc, dict(TOR=dict(gp=gp + 3, ld_xgf=ld + 3.0, md_xgf=md + 1.0))), (0, 1))
        self.assertEqual(len(s["games"]), n + 2)

    def test_future_games_do_not_leak(self):
        s = self.store(); pr = json.load(open(f"{ROOT}/scripts/prior.json", encoding="utf-8"))["danger"]
        cut = [r for r in s["games"] if r[1] < "2026-12-01"]
        self.assertEqual(danger.strength(s["games"], "2026-12-01", pr), danger.strength(cut, "2026-12-01", pr))


class Level(unittest.TestCase):
    def test_level_moves_totals_only(self):
        d = json.load(open(f"{ROOT}/site/data.json", encoding="utf-8"))
        d["tot_level"] = {}
        a = run(d)
        d["tot_level"] = dict(n=600, goals=3500, exp=3720)
        b = run(d)
        self.assertTrue(a)
        for x, y in zip(a, b):
            self.assertEqual((x["p_home"], x["p_home_reg"], x["p_ot"]), (y["p_home"], y["p_home_reg"], y["p_ot"]))
            self.assertLess(y["p_over"], x["p_over"]); self.assertLess(y["exp_total"], x["exp_total"])
            self.assertEqual(x["exp_total_raw"], y["exp_total_raw"]); self.assertEqual(x["tot_level"], 1.0)


if __name__ == "__main__":
    unittest.main()
