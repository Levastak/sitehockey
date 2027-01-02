#!/usr/bin/env python3
"""Вечерний пробный журнал (со 02.01.2027, по «да» Льва). Без денег, на сайт и в канал не выводится.

Чем отличается от value.py: сигнал даётся в последнем сборе перед матчем, когда известны вратари и травмы,
и по цене российской конторы, а не по лучшей из европейских.

Правило заморожено, по ходу проверки не менять:
  • линия — Pinnacle без маржи из этого же сбора; нет Pinnacle — матч пропускаем;
  • оценка = среднее логитов модели (p_home) и линии; минимальный кэф = 1,02 / оценка;
  • цена = кэф Фонбета «победа с ОТ» из OddsPapi, пересчитанный на российскую маржу 5,3%. Там международный Фонбет: шансы те же,
    а маржа за сезон выросла с 5,3% до 8,2%. 02.01.2027 сверено на 14 матчах НХЛ (28 кэфов), ошибка пересчёта 0,8%.
    У Винлайна те же кэфы, что у российского Фонбета;
  • новые сигналы — матчи по 07.03.2027 включительно. Итог смотрим отдельно по фаворитам линии (fav) и андердогам.

Запросов к OddsPapi: один за сбор, второй, только если в общей ленте у какого-то матча нет Pinnacle (лимит 250 в месяц).
history/evening.json — signals и checked. Итог: python3 scripts/evening.py
"""
import datetime as dt, json, math, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
START, END = "2027-01-02", "2027-03-07"
SHARE, EDGE, MARGIN = 0.5, 0.02, 0.053
LATE_RUN = dt.time(21, 30)   # поздний сбор стоит на 20:19 UTC, но GitHub бывает опаздывает на час
TEAMS = {3675: "ANA", 3676: "WPG", 3677: "BOS", 3678: "BUF", 3679: "CGY", 3680: "CAR", 3681: "CHI", 3682: "COL", 3683: "CBJ", 3684: "DAL",
         3685: "DET", 3686: "EDM", 3687: "FLA", 3688: "LAK", 3689: "MIN", 3690: "MTL", 3691: "WSH", 3692: "VAN", 3693: "TOR", 3694: "TBL",
         3695: "STL", 3696: "SJS", 3697: "PIT", 3699: "PHI", 3700: "OTT", 3701: "NYR", 3703: "NYI", 3704: "NJD", 3705: "NSH",
         344158: "VGK", 794340: "SEA", 1148725: "UTA"}


def when(s):
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))


def load(p, default):
    try:
        with open(p, encoding="utf-8") as fh:
            return json.load(fh)
    except FileNotFoundError:
        return default


def line(book):
    """Вся линия НХЛ одной конторы. Ключ в ошибки не попадает: наружу уходит только тип ошибки."""
    key = (os.environ.get("ODDSPAPI_KEY") or "").strip()
    if not key:
        raise RuntimeError("нет ключа ODDSPAPI_KEY")
    u = "https://api.oddspapi.io/v4/odds-by-tournaments?" + urllib.parse.urlencode(dict(tournamentIds=234, bookmaker=book, apiKey=key))
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "sitehockey/1.0"}), timeout=45) as r:
                return json.load(r)
        except Exception as e:
            err = f"{type(e).__name__} {getattr(e, 'code', '')}".strip()
            if getattr(e, "code", None) in (401, 403, 404):
                break
            time.sleep(3)
    raise RuntimeError(f"OddsPapi: {err}")


def prices(rows):
    """Ответ OddsPapi → {(гости, хозяева): (начало, [хозяева, гости])}, только победа с ОТ и только открытые рынки."""
    out = {}
    for g in rows or []:
        a, h = TEAMS.get(g.get("participant2Id")), TEAMS.get(g.get("participant1Id"))
        o = next(iter((g.get("bookmakerOdds") or {}).values()), {})
        m = (o.get("markets") or {}).get("151") or {}
        v = [(((m.get("outcomes") or {}).get(i) or {}).get("players") or {}).get("0") or {} for i in ("151", "152")]
        if a and h and not o.get("suspended") and all(x.get("price") and x.get("active") for x in v):
            out[(a, h)] = (g["startTime"], [v[0]["price"], v[1]["price"]])
    return out


def find(P, g):
    x = P.get((g["away"], g["home"]))
    return x[1] if x and abs((when(x[0]) - when(g["start"])).total_seconds()) < 8 * 3600 else None


def check(g, pm, pin, fon, t):
    """Один матч → (запись проверки, сигнал или None)."""
    lg = lambda p: math.log(p / (1 - p))
    pl = (1 / pin[0]) / (1 / pin[0] + 1 / pin[1])
    p = 1 / (1 + math.exp(-(SHARE * lg(pm) + (1 - SHARE) * lg(pl))))
    k = (1 / fon[0] + 1 / fon[1]) / (1 + MARGIN)
    ru = [math.floor(x * k * 100 + 1e-6) / 100 for x in fon]
    row = dict(id=g["id"], date=g["date"], t=t, away=g["away"], home=g["home"], p_model=round(pm, 4), p_line=round(pl, 4), p=round(p, 4), pin=pin, ru=ru)
    i = max((0, 1), key=lambda i: (p, 1 - p)[i] * ru[i])
    q = (p, 1 - p)[i]
    low = (1 + EDGE) / q
    if ru[i] < low:
        return row, None
    return row, dict(id=g["id"], date=g["date"], start=g["start"], away=g["away"], home=g["home"], side=("home", "away")[i], pick=g[("home", "away")[i]],
                     odds=ru[i], min=round(low, 3), p=round(q, 4), p_model=round((pm, 1 - pm)[i], 4), p_line=round((pl, 1 - pl)[i], 4), pin=pin[i],
                     fav=(pl, 1 - pl)[i] >= 0.5, t=t, result=None, score=None)


def run(events, model, data, archive, abbr, log, now=None, root=ROOT, fetch=line):
    now = now or dt.datetime.now(dt.timezone.utc)
    t = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    path = f"{root}/history/evening.json"
    J = load(path, dict(since=START, until=END, rule=dict(share=SHARE, edge=EDGE, margin=MARGIN), signals=[], checked=[]))
    res = {g["id"]: g for g in archive.get("games") or [] if g.get("as") is not None}
    for s in J["signals"]:
        g = res.get(s["id"])
        if s["result"] is None and g:
            s["result"] = "hit" if (g["hs"] > g["as"]) == (s["side"] == "home") else "miss"
            s["score"] = f'{g["as"]}:{g["hs"]}' + ("" if g.get("end") in (None, "REG") else " ОТ" if g["end"] == "OT" else " Б")
    done, M = {c["id"] for c in J["checked"]}, {g["id"]: g for g in model.get("games") or []}
    # ранний сбор (17:20) берёт только матчи, до которых поздний может не успеть
    limit = now + dt.timedelta(hours=14) if now.time() >= dt.time(19, 30) or now.time() < dt.time(6) else dt.datetime.combine(now.date(), LATE_RUN, dt.timezone.utc)
    todo = [g for g in data.get("upcoming") or [] if START <= g["date"] <= END and g["id"] not in done and (M.get(g["id"]) or {}).get("p_home") and now < when(g["start"]) < limit]
    new = miss = 0
    try:
        if todo:
            pin = {}
            for e in events or []:
                a, h = abbr(e.get("away_team")), abbr(e.get("home_team"))
                b = next((b for b in e.get("bookmakers") or [] if b.get("key") == "pinnacle"), None)
                m = next((m for m in (b or {}).get("markets") or [] if m.get("key") == "h2h"), None)
                v = {o.get("name"): o.get("price") for o in (m or {}).get("outcomes") or []}
                if a and h and len(v) == 2 and v.get(e["home_team"]) and v.get(e["away_team"]):
                    pin[(a, h)] = (e["commence_time"], [v[e["home_team"]], v[e["away_team"]]])
            fon = prices(fetch("fonbet"))
            if any(find(fon, g) and not find(pin, g) for g in todo):
                pin = {**prices(fetch("pinnacle+30")), **pin}
            for g in todo:
                f, p = find(fon, g), find(pin, g)
                if not f or not p:
                    miss += 1
                    continue
                row, s = check(g, M[g["id"]]["p_home"], p, f, t)
                row["ver"] = model.get("version"); J["checked"].append(row)
                if s:
                    J["signals"].append(s); new += 1
    finally:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path + ".tmp", "w", encoding="utf-8") as fh:
            json.dump(J, fh, ensure_ascii=False, separators=(",", ":"))
        os.replace(path + ".tmp", path)
    log["ok"].append(f"вечерний журнал: матчей {len(todo)}, сигналов +{new}" + (f", без кэфов {miss}" if miss else ""))


def report(J):
    out = [f"проверено матчей: {len(J['checked'])}"]
    for name, L in (("фавориты", [s for s in J["signals"] if s["fav"]]), ("андердоги", [s for s in J["signals"] if not s["fav"]]), ("все", J["signals"])):
        r = [s["odds"] - 1 if s["result"] == "hit" else -1 for s in L if s["result"]]
        n = len(r); m = sum(r) / n if n else 0
        se = (sum((x - m) ** 2 for x in r) / (n - 1)) ** .5 / n ** .5 if n > 1 else 0
        out.append(f"{name}: сигналов {len(L)}, сыграно {n}, зашло {sum(x > 0 for x in r)}, доход {m * 100:+.1f}% ± {se * 100:.1f}")
    return "\n".join(out)


if __name__ == "__main__":
    print(report(load(f"{ROOT}/history/evening.json", dict(signals=[], checked=[]))))
