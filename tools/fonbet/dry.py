# Проверка вечернего журнала на настоящем ответе источника. Ничего не сохраняет в репозиторий.
import sys, tempfile, datetime as dt, json
sys.path.insert(0, "scripts"); import evening
raw = {b: evening.line(b) for b in ("fonbet", "pinnacle+30")}
P = {b: evening.prices(r) for b, r in raw.items()}
up = [dict(id=i, date=evening.when(v[0]).astimezone(dt.timezone(dt.timedelta(hours=-5))).date().isoformat(), away=k[0], home=k[1], start=v[0]) for i, (k, v) in enumerate(P["fonbet"].items())]
M = []
for g in up:
    p = evening.find(P["pinnacle+30"], g)
    if p: M.append(dict(id=g["id"], p_home=min(.97, 1 / p[0] / (1 / p[0] + 1 / p[1]) + .06)))
log = dict(ok=[], fail=[])
with tempfile.TemporaryDirectory() as d:
    for h in (14, 20):
        evening.run([], dict(games=M, version="проверка"), dict(upcoming=up), dict(games=[]), lambda x: x, log, dt.datetime.now(dt.timezone.utc).replace(hour=h, minute=30), d, lambda b: raw[b])
    J = json.load(open(d + "/history/evening.json"))
print("ПРОВЕРКА матчей у источника", len(up), "с Pinnacle", len(M), log, "| средняя маржа после пересчёта %.3f" % (sum(1 / c["ru"][0] + 1 / c["ru"][1] - 1 for c in J["checked"]) / max(1, len(J["checked"]))))
