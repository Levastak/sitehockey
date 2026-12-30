"""Карточки канала: каждый вид собирается без ошибок, данные экранируются, пары процентов дают 100."""
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts", "cards"))
import render  # noqa: E402

G = [dict(home="TBL", away="NSH", hs=4, **{"as": 5}, end="SO"), dict(home="NYR", away="DET", hs=5, **{"as": 4}, end="REG")]
W = dict(kind="исход", home="VAN", away="SEA", p_home=.48, p_away=.52, mkt_home=.53, mkt_away=.47)
T = dict(kind="тотал", home="NYI", away="WSH", total=dict(line=6.0, side="over", p=.56, mkt_side="under", mkt_p=.51))


class Cards(unittest.TestCase):
    def html(self, **s):
        return render.KINDS[s["kind"]](s, {})

    def test_all_kinds(self):
        for n in (1, 2, 8, 12, 16):
            self.assertIn("Итоги ночи", self.html(kind="scores", games=(G * 8)[:n], date="30 декабря"))
        self.assertIn("Итог матча", self.html(kind="scores", games=G[:1], single=True))
        self.assertIn(">91<", self.html(kind="stars", stars=[dict(name="Владимир Тарасенко", team="NYR", num=91, stat="Дубль", head_path="x/NYR/1")]))
        self.html(kind="stars", stars=[dict(name="Ким", team="NYR", stat="Гол")])
        self.assertIn("км/ч", self.html(kind="number", big="39,6", unit="км/ч", head="Быстрее всех", teams=["TBL"]))
        self.html(kind="number", big=7, head="Без клуба")
        self.html(kind="match", home="LAK", away="TOR", time="06:00", p_home=None)
        self.html(kind="match", home="LAK", away="TOR", time="06:00", p_home=.63, p_away=.37, sure=True, motd=True)
        self.html(kind="column", title="Заголовок", teams=["CAR"])
        self.html(kind="column", title="Заголовок", photo="https://x/y.jpg")
        for n in (1, 2):
            self.html(kind="changes", items=[dict(home="BOS", away="EDM", new="меньше 6,5")] * n)
        self.html(kind="modelweek", win=dict(hit=3, n=5), total=None, vs=None, misses=[])
        self.html(kind="russians", rows=[dict(name="А Б", team="TBL", g=2, a=1), dict(name="В Г", team="DET", pos="G", saves=21, shots=26)])
        self.html(kind="top", title="Пауза", lead="Возвращаемся 27 декабря", rows=[dict(logos=["DET", "NYR"], name="Детройт — Рейнджерс", small="", big="02:00")])

    def test_market(self):
        h = self.html(kind="vsmarket", rows=[W, T], rec=[110, 219])
        for x in ("48%", "52%", "53%", "47%", "56%", "44%", "49%", "51%", "больше 6<", "110 раз из 219"):
            self.assertIn(x, h)
        self.html(kind="vsmarket", rows=[T])
        for p in (.005, .485, .5, .515, .995):
            self.assertEqual(sum(render.pp2(p)), 100)

    def test_escape(self):
        self.assertNotIn("<script>", self.html(kind="column", title="<script>x</script>", teams=[]))

    def test_fonts_exist(self):
        import re
        for f in re.findall(r"url\(\.\./\.\./(site/f/[^)]+)\)", render.CSS):
            self.assertTrue(os.path.exists(os.path.join(ROOT, f)), f)


if __name__ == "__main__":
    unittest.main()
