"""Модель 4.5: сверка имён и уровень голов для тоталов."""
import contextlib, io, json, os, sys, tempfile, unittest

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, os.path.join(ROOT, "scripts"))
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
