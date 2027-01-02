# Цены «победа с ОТ» на ближайшие матчи в один момент: Фонбет (пересчёт на российскую маржу) и Pinnacle. Для сверки с другими конторами.
import sys, time, datetime as dt
sys.path.insert(0, "scripts"); import evening
P = {}
for b in ("fonbet", "pinnacle+30"):
    P[b] = evening.prices(evening.line(b)); time.sleep(1)
print("ЗАМЕР", dt.datetime.now(dt.timezone.utc).strftime("%H:%M"))
for k, (s, f) in sorted(P["fonbet"].items(), key=lambda x: x[1][0]):
    p = P["pinnacle+30"].get(k); m = (1 / f[0] + 1 / f[1]) / (1 + evening.MARGIN)
    print("ЦЕНА", k[1], k[0], s[:16], "ФОН", round(f[0] * m, 3), round(f[1] * m, 3), "ПИН", *(p[1] if p else ("-", "-")))
