#!/usr/bin/env python3
"""Проба источника кэфов Фонбета (OddsPapi). Печатает только устройство ответа и несколько цен. Ключ не печатается."""
import json, os, sys, time, urllib.error, urllib.parse, urllib.request

KEY = (os.environ.get("ODDSPAPI_KEY") or "").strip()
BASE = "https://api.oddspapi.io/v4/"


def get(path, **q):
    url = BASE + path + "?" + urllib.parse.urlencode({**q, "apiKey": KEY})
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "sitehockey/1.0"}), timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        print("  ошибка", path, e.code, e.read().decode("utf-8", "replace").replace(KEY, "***")[:400])
    except Exception as e:
        print("  ошибка", path, type(e).__name__)
    return None


def short(x, n=900):
    return json.dumps(x, ensure_ascii=False).replace(KEY, "***")[:n]


if not KEY:
    sys.exit("Секрета ODDSPAPI_KEY нет или он пустой")
a = get("account") or {}
print("СЧЁТ", short({k: v for k, v in a.items() if not any(w in k.lower() for w in ("key", "mail", "name", "user", "id"))}, 3000))
time.sleep(1)
m = get("markets", sportId=15) or []
m = m if isinstance(m, list) else m.get("markets", [])
print("РЫНКОВ", len(m))
for x in m:
    s = json.dumps(x, ensure_ascii=False)
    if any(w in s.lower() for w in ("incl", "overtime", "winner", "result", "moneyline")):
        print("  рынок", short(x, 420))
time.sleep(1)
for bk in ("fonbet", "pinnacle+30"):
    f = get("odds-by-tournaments", tournamentIds=234, bookmaker=bk) or []
    print("ЛИНИЯ", bk, "матчей", len(f))
    for g in f[:2]:
        print("  матч", short({k: v for k, v in g.items() if k != "bookmakerOdds"}, 900))
        for b, o in (g.get("bookmakerOdds") or {}).items():
            print("   контора", b, short({k: v for k, v in o.items() if k != "markets"}, 500))
            mk = o.get("markets") or {}
            print("   рынки", len(mk), list(mk)[:60])
            for i in list(mk)[:3]:
                print("    ", i, short(mk[i], 700))
    time.sleep(1)
fx = get("fixtures", tournamentId=234, **{"from": "2026-01-01T00:00:00Z", "to": "2027-01-04T00:00:00Z"}) or []
done = [x for x in fx if x.get("statusId") == 2]
print("МАТЧЕЙ", len(fx), "завершено", len(done), min((x["startTime"] for x in fx), default=None), max((x["startTime"] for x in fx), default=None))
by = {}
for x in done:
    by[x["startTime"][:7]] = by.get(x["startTime"][:7], 0) + 1
print("  по месяцам", dict(sorted(by.items())))
done.sort(key=lambda x: x["startTime"])
for x in ([done[-1], done[len(done) // 2], done[0]] if done else []):
    time.sleep(6)
    h = get("historical-odds", fixtureId=x["fixtureId"], bookmakers="fonbet,pinnacle+30") or get("historical-odds", fixtureId=x["fixtureId"], bookmakers="fonbet,pinnacle") or {}
    print("ИСТОРИЯ", x["startTime"], x.get("participant1Name"), "-", x.get("participant2Name"), list(h))
    for b, o in (h.get("bookmakers") or {}).items():
        mk = o.get("markets") or {}
        print("  ", b, "рынков", len(mk), list(mk)[:40])
        for i, v in list(mk.items())[:60]:
            for oc, w in (v.get("outcomes") or {}).items():
                for pl, r in (w.get("players") or {}).items():
                    if i in ("101", "151", "153") or len(mk) < 6:
                        print("     рынок", i, "исход", oc, pl, "записей", len(r), short(r[:1] + r[-1:], 400))
