"""Решает, нужен ли плановый запуск. Лишние запуски заканчиваются за секунды."""
import json, sys
from datetime import datetime, time, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
from game_day import day_complete

SITE = Path(__file__).resolve().parents[1] / "site"
MSK = ZoneInfo("Europe/Moscow")
ET = ZoneInfo("America/New_York")
DIRECT = ("am", "pm", "auto", "week", "weekly", "hist", "deploy", "feed", "skip")


def plan(mode, data, archive, box, now):
    start = [datetime.fromisoformat(u["start"].replace("Z", "+00:00")) for u in data.get("upcoming") or []]
    if mode == "second":
        yesterday = (now.astimezone(ET).date() - timedelta(days=1)).isoformat()
        fetch = data.get("fetch") or {}
        fresh = fetch.get("mode") == "am" and str(fetch.get("t"))[:10] == now.date().isoformat() and "model" in (fetch.get("ok") or [])
        if not fresh or data.get("results_date") != yesterday or not day_complete(data, archive, yesterday, box):
            return "am"
        waiting = any(not u.get("pick_side") and s > now for u, s in zip(data.get("upcoming") or [], start))
        return "auto" if waiting or (data.get("daily") or {}).get("date") != yesterday else "skip"
    if mode == "early":
        late = datetime.combine(now.astimezone(MSK).date(), time(23, 30), MSK)
        return "pm" if any(now < s < late for s in start) else "feed"
    return mode if mode in DIRECT else "skip"


if __name__ == "__main__":
    load = lambda n: json.loads((SITE / n).read_text(encoding="utf-8"))
    print(plan(sys.argv[1], load("data.json"), load("archive.json"), load("box.json"), datetime.now(timezone.utc)))
