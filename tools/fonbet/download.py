#!/usr/bin/env python3
"""Разовая выгрузка: вся история цены «победа с ОТ» (рынок 151) до начала матча, Фонбет и Pinnacle, из OddsPapi.

python3 tools/fonbet/download.py <с даты> <по дату> <файл.json> [каждый N-й матч]
В журнал запуска печатаются только счётчики. Файл остаётся в кэше GitHub Actions и никуда не выкладывается (условия источника: данные не раздавать).
"""
import datetime as dt, json, os, sys, time, urllib.error, urllib.parse, urllib.request

KEY = (os.environ.get("ODDSPAPI_KEY") or "").strip()
BOOKS = {"fonbet": "f", "pinnacle+30": "p"}
PAUSE = 3.3


def get(path, **q):
    for i in range(6):
        try:
            u = f"https://api.oddspapi.io/v4/{path}?" + urllib.parse.urlencode({**q, "apiKey": KEY})
            with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "sitehockey/1.0"}), timeout=60) as r:
                return json.load(r), 200
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(4 + 3 * i); continue
            return None, e.code
        except Exception:
            time.sleep(5)
    return None, 0


def main(a, b, out, step=1):
    fx, code = get("fixtures", tournamentId=234, **{"from": a, "to": b})
    if not fx:
        sys.exit(f"список матчей не получен: {code}")
    fx = sorted((x for x in fx if x.get("statusId") == 2), key=lambda x: x["startTime"], reverse=True)[::int(step)]
    R, bad = [], {}
    for n, x in enumerate(fx):
        time.sleep(PAUSE)
        h, code = get("historical-odds", fixtureId=x["fixtureId"], bookmakers=",".join(BOOKS))
        g = dict(id=x["fixtureId"], start=x["startTime"], real=x.get("trueStartTime"), home=x.get("participant1Name"), away=x.get("participant2Name"))
        if not h:
            bad[code] = bad.get(code, 0) + 1
        for k, s in BOOKS.items():
            o = ((((h or {}).get("bookmakers") or {}).get(k) or {}).get("markets") or {}).get("151") or {}
            for i, side in (("151", "h"), ("152", "a")):
                r = (((o.get("outcomes") or {}).get(i) or {}).get("players") or {}).get("0") or []
                r = sorted((z["createdAt"], z["price"], 1 if z.get("active") else 0) for z in r)
                pre = [z for z in r if z[0] < x["startTime"]]
                g[s + side] = pre
        R.append(g)
        if n % 50 == 49 or n == len(fx) - 1:
            print(n + 1, "из", len(fx), x["startTime"][:10], "с Фонбетом", sum(1 for z in R if z["fh"]), "с Pinnacle", sum(1 for z in R if z["ph"]), "ошибки", bad, flush=True)
    json.dump(R, open(out, "w"), separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:5])
