"""Проверка сайта перед публикацией. Плохие данные не выкладываются: на сайте остаётся прошлая версия.

python check_site.py            сравнить новые данные с последним коммитом
python check_site.py _public    проверить и собрать публичную папку без служебных полей
"""
import json, re, shutil, subprocess, sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"

TYPES = {".html", ".js", ".css", ".json", ".svg", ".png", ".txt", ".webmanifest", ".woff2"}
PRIVATE = ("tg", "notes", "odds_remaining")               # служебные поля data.json
SKIP_DIRS = {"next"}                                       # черновики
SECRET = re.compile(rb"(?:\b[0-9]{8,12}:[A-Za-z0-9_-]{35}\b|gh[pousr]_[A-Za-z0-9]{36}|glpat-[\w-]{20}|-----BEGIN [A-Z ]*PRIVATE KEY)")


class Refused(RuntimeError):
    pass


def when(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def build(site=SITE):
    """Все публичные файлы сайта: {путь: содержимое}."""
    files = {}
    for path in sorted(site.rglob("*")):
        rel = path.relative_to(site)
        if path.is_symlink() or not path.is_file() or rel.parts[0] in SKIP_DIRS or any(p.startswith(".") for p in rel.parts):
            continue
        if path.suffix not in TYPES or str(rel) == "version.txt":
            continue
        files[rel.as_posix()] = path.read_bytes()
    data = json.loads(files["data.json"])
    for key in PRIVATE:
        data.pop(key, None)
    if "fetch" in data:
        data["fetch"] = {k: data["fetch"].get(k) for k in ("mode", "t")}
    files["data.json"] = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    return files


def verify(files, prev, now=None):
    now = now or datetime.now(timezone.utc)
    for need in ("index.html", "core.js", "views.js", "live.js", "style.css", "data.json", "archive.json", "model.json", "names_ru.json"):
        if not files.get(need):
            raise Refused(f"нет файла {need}")
    parsed = {}
    for rel, body in files.items():
        if rel.endswith(".json"):
            try:
                parsed[rel] = json.loads(body)
            except ValueError:
                raise Refused(f"битый JSON: {rel}")
        if SECRET.search(body):
            raise Refused(f"похоже на секрет: {rel}")
    d, a, m = parsed["data.json"], parsed["archive.json"], parsed["model.json"]
    ids = [g["id"] for g in a["games"]]
    if len(ids) != len(set(ids)):
        raise Refused("в архиве повторяются матчи")
    if len(d.get("standings") or []) != 32:
        raise Refused("в таблице не 32 клуба")
    forecast = {g["id"] for g in m["games"]}
    missing = [u["id"] for u in d.get("upcoming") or [] if when(u["start"]) > now and u["id"] not in forecast]
    if missing:
        raise Refused(f"нет прогноза модели на матчи: {missing[:5]}")
    marks = dict(results_date=d.get("results_date") or "", games=len(ids), generated=d.get("generated") or "",
                 journal=len(d.get("journal") or []))
    for key, value in marks.items():
        if prev.get(key) and value < prev[key]:
            raise Refused(f"данные старее опубликованных: {key} {value} < {prev[key]}")
    return marks


def committed():
    """Отметки последнего коммита: новые данные не должны быть старее."""
    def show(name):
        r = subprocess.run(["git", "show", f"HEAD:site/{name}"], cwd=ROOT, capture_output=True)
        return json.loads(r.stdout) if r.returncode == 0 else {}
    d, a = show("data.json"), show("archive.json")
    return dict(results_date=d.get("results_date") or "", games=len(a.get("games") or []), generated=d.get("generated") or "",
                journal=len(d.get("journal") or []))


def main():
    files = build()
    print(json.dumps(verify(files, committed()), ensure_ascii=False), "файлов:", len(files))
    if len(sys.argv) > 1:
        out = ROOT / sys.argv[1]
        shutil.rmtree(out, ignore_errors=True)
        for rel, body in files.items():
            (out / rel).parent.mkdir(parents=True, exist_ok=True)
            (out / rel).write_bytes(body)


if __name__ == "__main__":
    try:
        main()
    except Refused as ex:
        sys.exit(f"Публикация отменена: {ex}")
