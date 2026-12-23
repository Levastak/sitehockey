#!/usr/bin/env python3
"""Давление команд с дальних и средних позиций (модель 4.6, model.py п. 19).

xG с неопасных (lowDanger) и средних (mediumDanger) позиций по матчам сезона → сила атаки и обороны каждой команды
с поправкой на соперника и площадку. Свежие матчи весят больше (полураспад 45 дней), в начале сезона оценка держится
за прошлый сезон (prior.json → danger). MoneyPuck отдаёт только суммы за сезон, поэтому матчи получаются вычитанием:
сумма сегодня минус сумма в прошлый сбор. Без сети и без сторонних библиотек.

history/danger.json: {"season", "games": [[id, дата, команда, соперник, дома 1/0, ld, md], …], "cum": {команда: [матчей, ld, md]}}
"""
import datetime as dt

HALF_LIFE = 45.0   # дней
LAM = 10.0         # притяжение к прошлому сезону, в матчах
CARRY = 0.6        # доля прошлогоднего отличия
LAM_HOME = 200.0
MU_K = 20.0        # средний уровень лиги: запас прошлого сезона, в строках «команда × матч»


def update(store, archive, team_xg):
    """Дописать новые матчи. Возвращает (сколько добавлено, у скольких команд матчи пока не разнесены)."""
    games, cum = store.setdefault("games", []), store.setdefault("cum", {})
    done = {(r[0], r[2]) for r in games}
    sched = {}
    for g in sorted(archive.get("games", []), key=lambda g: (g["date"], g["id"])):
        if g.get("as") is None:
            continue
        for t, o, h in ((g["away"], g["home"], 0), (g["home"], g["away"], 1)):
            if (g["id"], t) not in done:
                sched.setdefault(t, []).append((g["id"], g["date"], t, o, h))
    added = wait = 0
    for t, x in (team_xg or {}).items():
        if None in (x.get("gp"), x.get("ld_xgf"), x.get("md_xgf")):
            continue
        gp0, ld0, md0 = cum.get(t, [0, 0.0, 0.0])
        n = x["gp"] - gp0
        if n <= 0:
            continue
        new = sched.get(t, [])[:n]
        if len(new) < n:      # MoneyPuck впереди архива: подождём следующего сбора
            wait += 1
            continue
        ld, md = max(0.0, (x["ld_xgf"] - ld0) / n), max(0.0, (x["md_xgf"] - md0) / n)
        for r in new:
            games.append([*r, round(ld, 3), round(md, 3)])
        cum[t] = [x["gp"], x["ld_xgf"], x["md_xgf"]]
        added += n
    games.sort(key=lambda r: (r[1], r[0], r[2]))
    return added, wait


def solve(A, B):
    """Метод Гаусса с выбором главного элемента; B — несколько правых частей."""
    n = len(A)
    M = [list(a) + list(b) for a, b in zip(A, B)]
    for i in range(n):
        p = max(range(i, n), key=lambda r: abs(M[r][i]))
        M[i], M[p] = M[p], M[i]
        piv = M[i][i]
        for r in range(i + 1, n):
            k = M[r][i] / piv
            if k:
                row, src = M[r], M[i]
                for c in range(i, len(row)):
                    row[c] -= k * src[c]
    m = len(M[0]) - n
    X = [[0.0] * m for _ in range(n)]
    for i in range(n - 1, -1, -1):
        for q in range(m):
            X[i][q] = (M[i][n + q] - sum(M[i][c] * X[c][q] for c in range(i + 1, n))) / M[i][i]
    return X


def fit(rows, day, prior, final=False):
    """Рейтинги на дату по матчам до неё: {"mu", "home", "att": {t: [ld, md]}, "def": {t: [ld, md]}}. final — конец сезона, без затухания."""
    prior = prior or {}
    rows = [r for r in rows if r[1] < day]
    pa, pd = prior.get("att") or {}, prior.get("def") or {}
    teams = sorted(set(pa) | {r[2] for r in rows} | {r[3] for r in rows})
    ix = {t: i for i, t in enumerate(teams)}
    n = len(teams)
    P = 2 * n + 1
    lg = [sum(r[5 + q] for r in rows) / len(rows) if rows else 0.0 for q in (0, 1)]
    mu0, home0 = prior.get("mu") or lg, prior.get("home") or [0.0, 0.0]
    zero = [0.0, 0.0]
    r0 = [[CARRY * v for v in pa.get(t, zero)] for t in teams] + [[CARRY * v for v in pd.get(t, zero)] for t in teams] + [list(home0)]
    reg = [LAM] * (2 * n) + [LAM_HOME]
    A = [[0.0] * P for _ in range(P)]
    B = [[0.0, 0.0] for _ in range(P)]
    X1, sw, sy = [0.0] * P, 0.0, [0.0, 0.0]
    ref = dt.date.fromisoformat(rows[-1][1] if final and rows else day)
    for _, d, t, o, h, ld, md in rows:
        w = 0.5 ** ((ref - dt.date.fromisoformat(d)).days / HALF_LIFE)
        i, j, s = ix[t], n + ix[o], 1.0 if h else -1.0
        for a, va in ((i, 1.0), (j, 1.0), (2 * n, s)):
            X1[a] += w * va
            B[a][0] += w * va * ld
            B[a][1] += w * va * md
            for b, vb in ((i, 1.0), (j, 1.0), (2 * n, s)):
                A[a][b] += w * va * vb
        sw += w
        sy[0] += w * ld
        sy[1] += w * md
    mu = [(sy[q] + MU_K * mu0[q]) / (sw + MU_K) for q in (0, 1)]
    for a in range(P):
        A[a][a] += reg[a]
        for q in (0, 1):
            B[a][q] += reg[a] * r0[a][q] - X1[a] * mu[q]
    R = solve(A, B)
    return dict(mu=mu, home=R[2 * n], att={t: R[ix[t]] for t in teams}, **{"def": {t: R[n + ix[t]] for t in teams}})


def strength(rows, day, prior):
    """Для модели: команда → [ld, md], атака минус пропускаемое. Разница двух команд — ожидаемый перевес на нейтральном льду."""
    f = fit(rows, day, prior)
    return {t: [round(f["att"][t][q] - f["def"][t][q], 4) for q in (0, 1)] for t in f["att"]}
