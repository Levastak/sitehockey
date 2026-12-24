"""Посты канала на паузе между матчами (с 24.12.2026, по просьбе Льва): канал не молчит, когда игровых дней нет.

Пауза — два и больше календарных дня (по дате матча) без игр между последней игровой ночью (played) и upcoming_date. В день два поста:
  1-й день — объявление паузы и лучшие бомбардиры; 2-й — россияне и новички; 3-й — вратари и снайперы; 4-й — защитники.
Цифры и карточки считаются из data.json. Подводку пишет дневная задача: tg/pause.json = {"rd": played(data), "texts": {имя поста: текст}};
нет её — выходит короткий текст-шаблон. Новичок считается по правилу НХЛ, статус хранится в tg/rookies.json.
"""
import datetime as dt
import json
import os
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLAN = (("break", 0, 10, 0), ("scorers", 0, 16, 0), ("russians", 1, 11, 0), ("rookies", 1, 16, 0),
        ("goalies", 2, 11, 0), ("snipers", 2, 14, 0), ("defense", 3, 12, 0))
WD = ("в понедельник", "во вторник", "в среду", "в четверг", "в пятницу", "в субботу", "в воскресенье")


def load(p, d):
    try:
        return json.load(open(p, encoding="utf-8"))
    except (OSError, ValueError):
        return d


def is_rookie(seasons, birth, season):
    """seasons — seasonTotals из api-web НХЛ, season — 20262027. Не старше 25 на 15 сентября, раньше не больше 25 матчей
    за сезон и не больше одного сезона с шестью и более матчами из двух последних."""
    y = season // 10000
    if birth and birth <= f"{y - 26}-09-15":
        return False
    gp = {}
    for s in seasons:
        if s.get("leagueAbbrev") == "NHL" and s.get("gameTypeId") == 2 and s["season"] < season:
            gp[s["season"]] = gp.get(s["season"], 0) + (s.get("gamesPlayed") or 0)
    if any(v > 25 for v in gp.values()):
        return False
    prev = [(y - k) * 10000 + y - k + 1 for k in (1, 2)]
    return not all(gp.get(s, 0) >= 6 for s in prev)


def rookies(D, season, want=10):
    """Лучшие новички по очкам. Проверяются по одному, с головы списка, пока не наберётся want."""
    p = f"{ROOT}/tg/rookies.json"
    C = load(p, {})
    if C.get("season") != season:
        C = dict(season=season, players={})
    out, bio, heads = [], D.get("bio") or {}, D.get("heads") or {}
    young = f"{season // 10000 - 26}-09-15"
    for s in top(D, "pts"):
        n = s["name"]
        birth = (bio.get(n) or [None] * 3)[2]
        if not birth or birth <= young:
            continue
        if n not in C["players"]:
            pid = str(heads.get(n) or "").rsplit("/", 1)[-1].split(".")[0]
            if not pid.isdigit():
                continue
            req = urllib.request.Request(f"https://api-web.nhle.com/v1/player/{pid}/landing", headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=20) as r:
                C["players"][n] = is_rookie(json.load(r).get("seasonTotals") or [], birth, season)
        if C["players"][n]:
            out.append(s)
            if len(out) == want:
                break
    with open(p, "w", encoding="utf-8") as fh:
        json.dump(C, fh, ensure_ascii=False)
    return out


def top(D, key):
    return sorted(D.get("skaters") or [], key=lambda s: (-s[key], -s["g"], s["gp"], s["name"]))


def played(D, games=None):
    """Дата последней ночи, когда играли. results_date уходит вперёд и в дни без матчей, от него паузу считать нельзя."""
    rd, s = D.get("results_date"), D.get("results_status") or {}
    if not rd or s.get("date") != rd or s.get("scheduled_ids"):
        return rd
    games = games if games is not None else load(f"{ROOT}/site/archive.json", {}).get("games") or []
    return max((g["date"] for g in games if g["date"] <= rd), default=rd)


def gap(D):
    """(первый день паузы, число дней без игр) или None."""
    rd, ud = played(D), D.get("upcoming_date")
    if not rd or not ud:
        return None
    n = (dt.date.fromisoformat(ud) - dt.date.fromisoformat(rd)).days - 1
    return (dt.date.fromisoformat(rd) + dt.timedelta(days=1), n) if n >= 2 else None


def to_site(D):
    """Новички и подводки для блока паузы на главной: data.pause."""
    s = max((str(u["id"])[:4] for u in D.get("week") or D.get("upcoming") or []), default="")
    if not s:
        return
    own = load(f"{ROOT}/tg/pause.json", {})
    D["pause"] = dict(rookies=[x["name"] for x in rookies(D, int(s) * 10000 + int(s) + 1)], rd=own.get("rd"), texts=own.get("texts") or {})


def posts(D, N, tz, url, now, h):
    """h — помощники tg.py: e, T, plural, ru_date, head_path."""
    g = gap(D)
    if not g:
        return []
    first, n = g
    rd = played(D)
    own = load(f"{ROOT}/tg/pause.json", {})
    own = own.get("texts") or {} if own.get("rd") == rd else {}
    ups = sorted((u for u in D.get("upcoming") or [] if u.get("date") == D["upcoming_date"]), key=lambda u: u["start"])
    if not ups:
        return []
    start = dt.datetime.fromisoformat(ups[0]["start"].replace("Z", "+00:00")).astimezone(tz)
    season = int(str(ups[0]["id"])[:4]); season = season * 10000 + season + 1
    pl, e, out = h["plural"], h["e"], []
    rus = {x.get("name") for x in D.get("russians") or []}

    def rows(L, big, small):
        return [dict(name=N.full(s["name"]), team=s["team"], head_path=h["head_path"](D, s["name"]), big=big(s), small=small(s)) for s in L]

    ga = lambda s: f"{s['g']}+{s['a']} · {s['gp']} {pl(s['gp'], 'матч', 'матча', 'матчей')}"
    pts = lambda s: str(s["pts"])
    for name, k, hh, mm in PLAN:
        day = first + dt.timedelta(days=1 + k)      # утро по Москве после ночи без игр
        due = dt.datetime.combine(day, dt.time(hh, mm), tz)
        if k >= n or not (due - dt.timedelta(hours=3) <= now <= due + dt.timedelta(hours=11)):
            continue
        if name == "break":
            when = f"{WD[start.weekday()]}, {h['ru_date'](start.date().isoformat())}, в {start:%H:%M} мск"
            m = f"{len(ups)} {pl(len(ups), 'матч', 'матча', 'матчей')}"
            head_, tab = f"В НХЛ пауза до {h['ru_date'](start.date().isoformat())}", "games"
            spec = dict(kind="top", title="Пауза в <b>НХЛ</b>", lead=f"Возвращаемся {when}", rows=[
                dict(name=f"{h['T'](u['home'])} — {h['T'](u['away'])}", logos=[u["home"], u["away"]],
                     big=dt.datetime.fromisoformat(u["start"].replace("Z", "+00:00")).astimezone(tz).strftime("%H:%M"), small="мск") for u in ups[:11]])
            body, link = f"Лига отдыхает. Игры вернутся {when}: в этот вечер {m}. А пока вспомним, кто как провёл первую часть сезона.", "Расписание и прогнозы"
        else:
            if name == "scorers":
                L, t, head_ = top(D, "pts")[:10], "Лучшие <b>бомбардиры</b>", "Лучшие бомбардиры к паузе"
            elif name == "russians":
                L, t, head_ = [s for s in top(D, "pts") if s["name"] in rus][:10], "Наши <b>бомбардиры</b>", "Россияне: кто набрал больше всех"
            elif name == "rookies":
                L, t, head_ = rookies(D, season), "Лучшие <b>новички</b>", "Лучшие новички сезона"
            elif name == "snipers":
                L, t, head_ = top(D, "g")[:10], "Лучшие <b>снайперы</b>", "Кто забивает чаще всех"
            elif name == "defense":
                L, t, head_ = [s for s in top(D, "pts") if s.get("pos") == "D"][:10], "Лучшие <b>защитники</b>", "Самые результативные защитники"
            else:
                m = max((s["gp"] for s in D.get("goalies") or []), default=0) // 2
                L = sorted((s for s in D.get("goalies") or [] if s["gp"] >= m), key=lambda s: (-s["sv"], s["gaa"]))[:10]
                t, head_ = "Лучшие <b>вратари</b>", "Кто надёжнее всех в воротах"
            if len(L) < 5:
                continue
            if name == "goalies":
                R = rows(L, lambda s: f"{s['sv'] * 100:.1f}%".replace(".", ","), lambda s: f"{s['w']} {pl(s['w'], 'победа', 'победы', 'побед')} · {s['gp']} {pl(s['gp'], 'матч', 'матча', 'матчей')}")
            elif name == "snipers":
                R = rows(L, lambda s: str(s["g"]), lambda s: f"{s['gp']} {pl(s['gp'], 'матч', 'матча', 'матчей')}")
            else:
                R = rows(L, pts, ga)
            spec = dict(kind="top", title=t, rows=R, date=f"на {h['ru_date'](day.isoformat())}")
            what = {"goalies": "отражённых бросков"}.get(name)
            unit = lambda r: f" {what}" if what else f" {pl(int(r['big']), 'гол', 'гола', 'голов') if name == 'snipers' else pl(int(r['big']), 'очко', 'очка', 'очков')}"
            a, b, c = R[:3]
            body = f"Первый — {a['name']} («{h['RU'].get(a['team'])}»), {a['big']}{unit(a)}. Дальше {b['name']}, {b['big']}, и {c['name']}, {c['big']}."
            tab, link = ("rus", "Все россияне в НХЛ") if name == "russians" else ("lead", "Лидеры сезона")
        txt = f"<b>{e(head_)}</b>\n\n{e(own.get(name) or body)}\n\n👉 <b><a href=\"{url}#{tab}\">{link}</a></b>"
        out.append(dict(key=f"pause:{rd}:{name}", due=due, expires=min(due + dt.timedelta(hours=11), start), text=txt, specs=[spec], hot=name == "break"))
    return out


if __name__ == "__main__":      # дневная задача: перенести подводки из tg/pause.json на сайт
    p = f"{ROOT}/site/data.json"
    data = load(p, {})
    if data:
        to_site(data)
        with open(p, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
        print("пауза на сайте:", len(data["pause"]["rookies"]), "новичков, подводок", len(data["pause"]["texts"]))
