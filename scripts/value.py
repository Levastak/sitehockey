#!/usr/bin/env python3
"""Кэфы всех контор и пробный журнал сигналов (с 24.12.2026, по «да» Льва). Без денег, на сайт и в канал не выводится.

Правило заморожено, по ходу проверки не менять:
  • линия — Pinnacle без маржи; нет Pinnacle — медиана двухисходных контор без маржи;
  • оценка = среднее логитов модели (p_home) и линии; минимальный кэф = 1,02 / оценка;
  • сигнал, если лучший кэф среди контор не ниже минимального. Только победа с ОТ, ставка всегда 1;
  • матч проверяется один раз: в первом сборе, когда до начала не больше 26 часов. Записанное не правится,
    потом добавляются только линия перед матчем (late) и результат.
Биржи (комиссия), трёхисходные кэфы и явные ошибки в «лучший кэф» не входят. base = true: сигнал был бы и по кэфу
самой Pinnacle, без поиска лучшей цены (так считалась проверка на истории, 2023–2025).

history/odds/<дата матча>.json — кэфы всех контор по каждому сбору: w — победа с ОТ [хозяева, гости],
w3 — основное время [хозяева, ничья, гости], t — тотал [линия, больше, меньше].
history/value.json — signals (сигналы) и checked (все проверенные матчи).
Итог: python3 scripts/value.py
"""
import datetime as dt, json, math, os, statistics

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHARE, EDGE, WINDOW_H = 0.5, 0.02, 26
EXCHANGES = ("betfair", "matchbook", "smarkets")
START = "2026-12-24"


def when(s):
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))


def load(p, default):
    try:
        return json.load(open(p, encoding="utf-8"))
    except FileNotFoundError:
        return default


def save(p, obj):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p + ".tmp", "w", encoding="utf-8") as fh:
        json.dump(obj, fh, ensure_ascii=False, separators=(",", ":"))
    os.replace(p + ".tmp", p)


def parse(ev, now):
    """Событие The Odds API → {"w": {контора: [дома, гости]}, "w3": …, "t": …}. Давно не обновлявшиеся конторы пропускаются."""
    home, away = ev["home_team"], ev["away_team"]
    out = dict(w={}, w3={}, t={})
    for b in ev.get("bookmakers") or []:
        lu = b.get("last_update")
        if lu and now - when(lu) > dt.timedelta(hours=1):
            continue
        for mk in b.get("markets") or []:
            oc = mk.get("outcomes") or []
            pr = {o.get("name"): o.get("price") for o in oc}
            if mk.get("key") == "h2h" and pr.get(home) and pr.get(away):
                if pr.get("Draw"):
                    out["w3"][b["key"]] = [pr[home], pr["Draw"], pr[away]]
                else:
                    out["w"][b["key"]] = [pr[home], pr[away]]
            elif mk.get("key") == "totals" and pr.get("Over") and pr.get("Under"):
                out["t"][b["key"]] = [oc[0].get("point"), pr["Over"], pr["Under"]]
    return out


def view(w):
    """Линия без маржи и лучшие кэфы. None, если контор нет."""
    ok = {k: v for k, v in w.items() if not k.startswith(EXCHANGES) and -0.005 <= 1 / v[0] + 1 / v[1] - 1 <= 0.12}
    if not ok:
        return None
    fair = {k: (1 / v[0]) / (1 / v[0] + 1 / v[1]) for k, v in ok.items()}
    src = "pinnacle" if "pinnacle" in ok else "median"
    p = fair["pinnacle"] if src == "pinnacle" else statistics.median(fair.values())
    best = []
    for i in (0, 1):
        med = statistics.median(v[i] for v in ok.values())
        k = max((k for k, v in ok.items() if v[i] <= med * 1.12), key=lambda k: ok[k][i])
        best.append([ok[k][i], k])
    return dict(p=p, src=src, best=best, ref=ok.get("pinnacle"), n=len(ok))


def blend(pm, pl):
    lg = lambda p: math.log(p / (1 - p))
    return 1 / (1 + math.exp(-(SHARE * lg(pm) + (1 - SHARE) * lg(pl))))


def check(g, m, v, t, mode):
    """Один матч → (запись проверки, сигнал или None)."""
    p = blend(m["p_home"], v["p"])
    row = dict(id=g["id"], date=g["date"], t=t, mode=mode, away=g["away"], home=g["home"], p_model=round(m["p_home"], 4),
               p_line=round(v["p"], 4), p=round(p, 4), src=v["src"], n=v["n"], ref=v["ref"], best=v["best"])
    side = max((0, 1), key=lambda i: (p, 1 - p)[i] * v["best"][i][0])
    q, (price, book) = (p, 1 - p)[side], v["best"][side]
    low = (1 + EDGE) / q
    if price < low:
        return row, None
    ref = v["ref"][side] if v["ref"] else None
    return row, dict(id=g["id"], date=g["date"], start=g["start"], away=g["away"], home=g["home"], side=("home", "away")[side],
                     pick=g[("home", "away")[side]], odds=price, book=book, min=round(low, 3), p=round(q, 4),
                     p_model=round(m["p_home"] if side == 0 else 1 - m["p_home"], 4), p_line=round(v["p"] if side == 0 else 1 - v["p"], 4),
                     src=v["src"], ref=ref, base=bool(ref and ref >= low), t=t, mode=mode, late=None, result=None, score=None)


def run(events, model, data, archive, abbr, mode, log, now=None, root=ROOT):
    now = now or dt.datetime.now(dt.timezone.utc)
    t = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    vp = f"{root}/history/value.json"
    J = load(vp, dict(since=START, rule=dict(share=SHARE, edge=EDGE, window_h=WINDOW_H), signals=[], checked=[]))
    games = {g["id"]: g for k in ("week", "upcoming") for g in data.get(k) or []}
    M = {g["id"]: g for g in model.get("games") or []}
    lines, days = {}, {}
    for ev in events or []:
        a, h = abbr(ev.get("away_team")), abbr(ev.get("home_team"))
        g = next((g for g in games.values() if g["away"] == a and g["home"] == h
                  and abs((when(g["start"]) - when(ev["commence_time"])).total_seconds()) < 8 * 3600), None)
        if not g or when(g["start"]) <= now:
            continue
        b = lines[g["id"]] = parse(ev, now)
        if any(b.values()):
            days.setdefault(g["date"], []).append((g, b))
    for day, rows in days.items():
        p = f"{root}/history/odds/{day}.json"
        D = load(p, {})
        for g, b in rows:
            x = D.setdefault(str(g["id"]), dict(away=g["away"], home=g["home"], start=g["start"], caps=[]))
            x["caps"].append(dict(at=t, mode=mode, **{k: v for k, v in b.items() if v}))
        save(p, D)
    done, new = {c["id"] for c in J["checked"]}, 0
    open_ = {s["id"]: s for s in J["signals"] if s["result"] is None}
    for gid, b in lines.items():
        v, g = view(b["w"]), games[gid]
        if not v:
            continue
        if gid in open_:
            s = open_[gid]; i = 0 if s["side"] == "home" else 1
            s["late"] = dict(t=t, p_line=round(v["p"] if i == 0 else 1 - v["p"], 4), src=v["src"], best=v["best"][i][0], ref=v["ref"][i] if v["ref"] else None)
        elif gid not in done and gid in M and M[gid].get("p_home") and when(g["start"]) - now <= dt.timedelta(hours=WINDOW_H):
            row, s = check(g, M[gid], v, t, mode)
            row["ver"] = model.get("version"); J["checked"].append(row)
            if s:
                s["ver"] = model.get("version"); J["signals"].append(s); new += 1
    res = {g["id"]: g for g in archive.get("games") or [] if g.get("as") is not None}
    for s in J["signals"]:
        g = res.get(s["id"])
        if s["result"] is None and g:
            s["result"] = "hit" if (g["hs"] > g["as"]) == (s["side"] == "home") else "miss"
            s["score"] = f'{g["as"]}:{g["hs"]}' + ("" if g.get("end") in (None, "REG") else " ОТ" if g["end"] == "OT" else " Б")
    save(vp, J)
    log["ok"].append(f"кэфы контор: {len(lines)} матчей, сигналов +{new}")


def report(J):
    out = []
    for name, L in (("все сигналы", J["signals"]), ("из них по кэфу Pinnacle", [s for s in J["signals"] if s["base"]])):
        done = [s for s in L if s["result"]]
        r = [(s["odds"] if name == "все сигналы" else s["ref"]) - 1 if s["result"] == "hit" else -1 for s in done]
        late = [s for s in L if s.get("late") and s["late"]["src"] == s["src"]]
        up = sum(s["late"]["p_line"] > s["p_line"] for s in late); dn = sum(s["late"]["p_line"] < s["p_line"] for s in late)
        n = len(r); m = sum(r) / n if n else 0
        se = (sum((x - m) ** 2 for x in r) / n) ** .5 / n ** .5 if n else 0
        out.append(f"{name}: {len(L)}, сыграно {n}, зашло {sum(x > 0 for x in r)}, доход {m * 100:+.1f}% ± {se * 100:.1f}; "
                   f"линия потом шла к нам {up}, от нас {dn}")
    return "\n".join(out)


if __name__ == "__main__":
    J = load(f"{ROOT}/history/value.json", dict(signals=[], checked=[]))
    print(f"проверено матчей: {len(J['checked'])}"); print(report(J))
