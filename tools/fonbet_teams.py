#!/usr/bin/env python3
"""Номера клубов НХЛ в OddsPapi и сверка вечерних цен: печатает номер → клуб и сегодняшнюю победу с ОТ."""
import json, os, sys, time, urllib.parse, urllib.request
K = os.environ["ODDSPAPI_KEY"].strip()


def get(p, **q):
    with urllib.request.urlopen(f"https://api.oddspapi.io/v4/{p}?" + urllib.parse.urlencode({**q, "apiKey": K}), timeout=60) as r:
        return json.load(r)


fx = get("fixtures", tournamentId=234, **{"from": "2026-10-01T00:00:00Z", "to": "2027-01-06T00:00:00Z"})
T = {}
for x in fx:
    T[x["participant1Id"]] = x["participant1Name"]; T[x["participant2Id"]] = x["participant2Name"]
print("КЛУБЫ", json.dumps(T, ensure_ascii=False))
for b in ("fonbet", "pinnacle+30"):
    time.sleep(1)
    for g in get("odds-by-tournaments", tournamentIds=234, bookmaker=b):
        o = next(iter((g.get("bookmakerOdds") or {}).values()), {})
        m = ((o.get("markets") or {}).get("151") or {}).get("outcomes") or {}
        v = [((m.get(i) or {}).get("players") or {}).get("0", {}) for i in ("151", "152")]
        print("ЦЕНА", b, g["startTime"][:16], T.get(g["participant1Id"]), "-", T.get(g["participant2Id"]), [z.get("price") for z in v], [z.get("active") for z in v], o.get("suspended"), v[0].get("changedAt"))
