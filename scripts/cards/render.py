"""Карточки для Telegram-канала: HTML → PNG через Playwright (Chromium).

Стиль — как у сайта после редизайна 24–31.12: белый лёд, Piazzolla для заголовков и цифр, Golos для подписей,
цвета клубов только мягкими бликами и линиями. Квадрат 1080×1080 (рендер ×2).
Порядок команд везде: хозяева слева, гости справа.
Смысл цветов тот же, что на сайте: зелёный — угадан, красный — мимо, жёлтый — против рынка, синий — уверенный фаворит.
Логотипы — SVG НХЛ (светлая версия), фото игроков — assets.nhle.com (вырезанные портреты);
не загрузилось — кружок с аббревиатурой в цвете клуба. Шрифты общие с сайтом: site/f.
"""
import html
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SITE = os.path.join(ROOT, "site")
W, H, SCALE = 1080, 1080, 2

RU = {"ANA": "Анахайм", "BOS": "Бостон", "BUF": "Баффало", "CAR": "Каролина", "CBJ": "Коламбус", "CGY": "Калгари",
      "CHI": "Чикаго", "COL": "Колорадо", "DAL": "Даллас", "DET": "Детройт", "EDM": "Эдмонтон", "FLA": "Флорида",
      "LAK": "Лос-Анджелес", "MIN": "Миннесота", "MTL": "Монреаль", "NJD": "Нью-Джерси", "NSH": "Нэшвилл",
      "NYI": "Айлендерс", "NYR": "Рейнджерс", "OTT": "Оттава", "PHI": "Филадельфия", "PIT": "Питтсбург",
      "SEA": "Сиэтл", "SJS": "Сан-Хосе", "STL": "Сент-Луис", "TBL": "Тампа", "TOR": "Торонто", "UTA": "Юта",
      "VAN": "Ванкувер", "VGK": "Вегас", "WPG": "Виннипег", "WSH": "Вашингтон"}


def _const(name):
    """Палитры клубов живут в site/core.js — карточки берут их оттуда, чтобы цвета не расходились с сайтом."""
    try:
        s = open(os.path.join(SITE, "core.js"), encoding="utf-8").read()
        m = re.search(r"const " + name + r"=(\{.*?\});", s)
        return json.loads(re.sub(r"([A-Z]{3}):", r'"\1":', m.group(1)))
    except Exception:
        return {}


COLORS, ICEC = _const("COLORS"), _const("ICEC")


def e(s):
    return html.escape(str(s if s is not None else ""))


def nb(s):
    """Число не отрывается от слова, короткий предлог — от следующего слова."""
    s = re.sub(r"(\d) (?=[а-яё])", "\\1\u00a0", str(s or ""))
    return e(re.sub(r"(^|[\s«(])([А-Яа-яЁё]{1,2}) (?=\S)", "\\1\\2\u00a0", s))


def _rgb(c):
    c = c.lstrip("#")
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))


def _lum(c):
    f = lambda v: v / 12.92 if v <= .03928 else ((v + .055) / 1.055) ** 2.4
    r, g, b = (f(x / 255) for x in _rgb(c))
    return .2126 * r + .7152 * g + .0722 * b


def _dist(a, b):
    return sum((x - y) ** 2 for x, y in zip(_rgb(a), _rgb(b))) ** .5


def main_c(abbr):
    return ICEC.get(abbr) or (COLORS.get(abbr) or ["#5A6B80"])[0]


def jersey_c(abbr):
    """Тёмный цвет формы для портретов и второй цвет для номера."""
    c = COLORS.get(abbr) or ["#2A2E35", "#C6E4F6"]
    a = c[0] if _lum(c[0]) < .5 else c[1] if len(c) > 1 and _lum(c[1]) < .5 else "#2A2E35"
    rest = [x for x in c if x != a and _dist(x, a) > 90] or ["#FFFFFF"]
    return a, max(rest, key=lambda x: abs(_lum(x) - _lum(a)))


def num_c(a, b):
    """Номер белый, если второй цвет клуба плохо виден на первом (синий с красным у «Рейнджерс»)."""
    hi, lo = sorted((_lum(a), _lum(b)), reverse=True)
    return b if (hi + .05) / (lo + .05) >= 2.6 else "#FFFFFF"


def pair(h, a):
    """Два различимых цвета для линий и бликов (как icePair на сайте)."""
    hc, ac = main_c(h), main_c(a)
    if _dist(hc, ac) >= 110:
        return hc, ac
    for x in COLORS.get(a) or []:
        if x != ac and _lum(x) < .7 and _dist(hc, x) >= 110:
            return hc, x
    for x in COLORS.get(h) or []:
        if x != hc and _lum(x) < .7 and _dist(x, ac) >= 110:
            return x, ac
    return hc, "#3B444C" if _lum(hc) > .18 else "#8E9BAA"


def pp2(p):
    """Пара процентов в сумме 100: округляется фаворит."""
    if p >= .5:
        x = round(p * 100)
        return x, 100 - x
    y = round((1 - p) * 100)
    return 100 - y, y


def logo(abbr, logos, size):
    u = (logos.get(abbr) or f"https://assets.nhle.com/logos/nhl/svg/{abbr}_light.svg").replace("_dark.svg", "_light.svg")
    return (f'<span class="lg" style="width:{size}px;height:{size}px;--c:{main_c(abbr)}"><img src="{e(u)}" onerror="this.remove()">'
            f'<i style="font-size:{max(12, int(size * .28))}px">{e(abbr)}</i></span>')


def mug(path):
    return f"https://assets.nhle.com/mugs/nhl/{path}.png" if path else ""


def head(path, abbr, size):
    img = f'<img src="{e(mug(path))}" onerror="this.remove()">' if path else ""
    return f'<span class="hs" style="width:{size}px;height:{size}px;--c:{jersey_c(abbr)[0]}">{img}</span>'


def bar(p, ch, ca, h=14):
    """Линия шансов: закрашен только фаворит."""
    x = max(4, min(96, p * 100))
    return (f'<span class="wl" style="height:{h}px"><i style="width:calc({x:.1f}% - 3px);{f"background:{ch}" if p >= .5 else ""}"></i>'
            f'<i style="flex:1;{f"background:{ca}" if p < .5 else ""}"></i></span>')


MARK = ('<svg viewBox="0 -4 70 68"><path d="M12.5 44.2V35.6Q12.5 34 14.1 34H18.1Q19.7 34 19.7 35.6V44.2ZM22.5 44.2V26.6Q22.5 25 24.1 25H28.1Q29.7 25 29.7 26.6V44.2Z" fill="#0A1B33"/>'
        '<path d="M32.5 44.2V16.1Q32.5 14.5 34.1 14.5H38.1Q39.7 14.5 39.7 16.1V44.2Z" fill="#CF1232"/>'
        '<path d="M11.2 46.6L42 46.6L62.2 6C63.1 3.8 67.93 5.81 67.03 8.41L45.54 51.6C44.54 54.8 42.94 55.2 40.34 55.2L13.5 55.2C7.4 55.2 3.6 53.6 3.2 50.6C2.9 48.2 4.8 46.6 7.4 46.6Z" fill="#0A1B33"/>'
        '<path d="M30 46.6V55.2M34 46.6V55.2" stroke="#fff" stroke-width="1.1"/></svg>')

CSS = """
@font-face{font-family:P;src:url(../../site/f/piazzolla-cyrillic-opsz-normal.woff2);font-weight:100 900;unicode-range:U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116}
@font-face{font-family:P;src:url(../../site/f/piazzolla-latin-opsz-normal.woff2);font-weight:100 900;unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+2000-206F,U+20AC,U+2122,U+2212}
@font-face{font-family:G;src:url(../../site/f/golos-text-cyrillic-wght-normal.woff2);font-weight:400 900;unicode-range:U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116}
@font-face{font-family:G;src:url(../../site/f/golos-text-latin-wght-normal.woff2);font-weight:400 900;unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+2000-206F,U+20AC,U+2122,U+2212}
:root{--ink:#0A1B33;--mute:#56687F;--line:#D5DFE9;--ice:#EDF5FA;--ice2:#DCEAF4;--rest:#CFDAE5;--blue:#1446B8;--red:#CF1232;--ok:#0B7F4C;--gold:#FBE8B4;--goldi:#6B4700}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1080px;overflow:hidden}
body{font-family:G,sans-serif;font-size:28px;line-height:1.3;color:var(--ink);background:#fff;position:relative;font-variant-numeric:lining-nums tabular-nums;-webkit-font-smoothing:antialiased}
b,h1,h2,h3,.d{font-family:P,serif;font-weight:800;letter-spacing:-.012em;word-spacing:.05em}
i,em{font-style:normal}small{color:var(--mute)}
.bg{position:absolute;inset:0}
.bg.t{background:linear-gradient(180deg,transparent 0,rgba(255,255,255,.35) 42%,#fff 74%),linear-gradient(90deg,color-mix(in srgb,var(--h) 30%,#fff) 0,#fff 42%,#fff 58%,color-mix(in srgb,var(--a) 30%,#fff) 100%)}
.top{position:absolute;left:64px;right:64px;top:50px;height:64px;display:flex;align-items:center;gap:20px}
.top h1{font-size:54px;line-height:1}.top h1 b{font-weight:inherit}.date{margin-left:auto;font-size:28px;color:var(--mute);white-space:nowrap}
.foot{position:absolute;left:64px;right:64px;bottom:40px;padding-top:24px;border-top:2px solid var(--line);display:flex;align-items:center;gap:14px}
.foot svg{width:54px;height:52px;fill:none}.foot b{font-size:32px;line-height:1}.foot b em{color:var(--red)}.foot span{margin-left:auto;font-size:26px;color:var(--mute)}
.body{position:absolute;left:64px;right:64px;top:146px;bottom:152px}
.lg{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none}
.lg img{width:100%;height:100%;object-fit:contain;transform:scale(1.5)}
.lg i{position:absolute;inset:6%;border-radius:50%;background:var(--c);display:flex;align-items:center;justify-content:center;font-family:P;font-weight:800;color:#fff}.lg img+i{display:none}
.hs{position:relative;display:inline-block;border-radius:50%;overflow:hidden;background:var(--c);flex:none}.hs img{width:100%;height:100%;object-fit:cover;object-position:50% 0}
.chip{font-size:25px;font-weight:600;line-height:1.2;padding:5px 14px 7px;border-radius:9px;background:var(--gold);color:var(--goldi);white-space:nowrap}.chip.b{background:var(--ice2);color:var(--ink)}
.wl{display:flex;gap:6px}.wl i{border-radius:8px;background:var(--rest);display:block}
.rows{height:100%;display:flex;flex-direction:column;border-top:2px solid var(--line)}.rows>*{flex:1 1 0;max-height:var(--mx,130px);border-bottom:2px solid var(--line);min-height:0}
.rows.last>:last-child,.rows.flush>:last-child{border-bottom:0}
/* итоги ночи */
.two{display:grid;grid-template-columns:1fr 1fr;gap:0 52px;height:100%}
.sc{display:grid;grid-template-columns:var(--l) minmax(0,1fr) auto minmax(0,1fr) var(--l);gap:0 var(--g,24px);align-items:center;font-size:var(--fs)}
.sc span.n{color:var(--mute);white-space:nowrap}.sc span.n.r{text-align:right}.sc span.w{color:var(--ink);font-weight:700}
.sc b{font-weight:900;font-size:calc(var(--fs)*1.42);line-height:1;text-align:center;min-width:3em;white-space:nowrap;position:relative}.sc b small{position:absolute;left:100%;bottom:.1em;margin-left:-.3em;font:500 .46em/1 G;color:var(--mute)}
.s2{position:relative;display:flex;flex-direction:column;justify-content:center;gap:3px;font-size:28px;line-height:1.25}.s2 div{display:grid;grid-template-columns:34px minmax(0,1fr) 40px;gap:14px;align-items:center;color:var(--mute)}.s2 .w{color:var(--ink);font-weight:700}.s2 b{font-weight:500;font-size:34px;line-height:1;text-align:right}.s2 .w b{font-weight:900}.s2 small{position:absolute;right:58px;top:50%;transform:translateY(-50%);font-size:21px}
/* герои: спина свитера */
.st{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:26px;height:100%}
.st>div{display:flex;flex-direction:column;min-width:0}
.jb{position:relative;height:404px;border-radius:40px 40px 0 0;background:var(--c);overflow:hidden;flex:none;border-bottom:16px solid var(--c2)}
.jb .no{position:absolute;left:0;right:0;top:26px;text-align:center;font:900 var(--nf,216px)/.84 P;letter-spacing:.02em;color:var(--cn)}
.jb>img{position:absolute;bottom:0;left:50%;height:306px;transform:translateX(-50%)}.jb>.lg{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)}
.st .pl{font-size:24px;color:var(--mute);margin-top:22px}.st .nm{margin-top:4px}.st .nm small{display:block;font:500 27px/1.1 P;color:var(--mute)}.st .nm b{display:block;font-size:var(--nm,42px);line-height:1.04;white-space:nowrap}
.st .tm{display:flex;align-items:center;gap:12px;margin-top:10px;font-size:25px;font-weight:600}
.st .sx{margin-top:auto;padding-top:16px;border-top:2px solid var(--line)}.st .sx b{display:block;font-size:var(--sf,36px);line-height:1.08}.st .sx em{display:block;font-weight:600;font-size:25px}.st .sx small{display:block;font-size:22px;line-height:1.3;margin-top:8px;min-height:58px}
/* игроки строками */
.pr{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:22px;align-items:center}.pr.k{grid-template-columns:44px auto minmax(0,1fr) auto auto}
.pr .n{font:500 32px/1 P;color:var(--mute)}.pr .w{min-width:0}.pr .w b{display:block;font:700 var(--fs)/1.12 G;letter-spacing:-.01em;word-spacing:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pr .w span{display:flex;align-items:center;gap:10px;font-size:calc(var(--fs)*.68);color:var(--mute);margin-top:3px;white-space:nowrap}
.pr .v{display:flex;align-items:center;gap:22px}.pr .v strong{font:900 calc(var(--fs)*1.5)/1 P;min-width:2em;text-align:right;white-space:nowrap}.pr .v i{font:500 .7em/1 P;color:var(--mute)}
.pr>small{font-size:24px;white-space:nowrap}.pr>strong{font:900 calc(var(--fs)*1.45)/1 P;min-width:2.1em;text-align:right}
.rest{flex:none!important;border:0!important;padding-top:16px;font-size:24px;line-height:1.35;color:var(--mute)}
.lead{font:500 34px/1.35 P;margin-bottom:20px}
/* цифра дня */
.num{height:100%;display:flex;flex-direction:column;justify-content:center}
.num .big{font:900 var(--f)/.8 P;letter-spacing:-.02em;white-space:nowrap}.num .big small{font:900 .36em/1 P;color:var(--ink);vertical-align:1.05em;margin-left:.08em}
.num .sub{font-size:34px;color:var(--mute);margin-top:34px}.num h2{font-size:64px;line-height:1.04;text-wrap:balance;margin-top:44px;padding-top:44px;border-top:5px solid var(--red)}
.num .who{display:flex;align-items:center;gap:22px;margin-top:36px;font-size:32px;font-weight:600}.num .who small{display:block;font-weight:400;font-size:27px}
/* матч */
.mt{height:100%;display:flex;flex-direction:column;justify-content:space-between}
.vs{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:10px}
.vs>div{text-align:center}.vs .sd b{display:block;font-size:50px;line-height:1.05;margin-top:22px;white-space:nowrap}.vs .sd small{display:block;font-size:25px;margin-top:8px;white-space:nowrap}
.vs .c b{display:block;font-weight:900;font-size:98px;line-height:.9}.vs .c small{display:block;margin-top:14px;font-size:27px}
.lines{border-top:2px solid var(--line);padding-top:34px;display:grid;gap:22px}.ln{display:grid;grid-template-columns:112px 112px minmax(0,1fr) 112px;gap:12px;align-items:center}.ln>small{font-size:28px}
.ln b{font-weight:500;font-size:36px;line-height:1;color:var(--mute)}.ln b.on{font-weight:900;font-size:50px;color:var(--ink)}.ln b:last-child{text-align:right}
.ld{border-top:2px solid var(--line);padding-top:28px;display:grid;grid-template-columns:1fr 1fr;gap:24px}.ld div{display:flex;align-items:center;gap:18px;min-width:0}.ld div:last-child{flex-direction:row-reverse;text-align:right}.ld b{display:block;font-size:31px;line-height:1.08;white-space:nowrap}.ld small{font-size:24px;display:block;margin-top:3px}
/* колонка */
.cv{position:absolute;left:0;right:0;top:0;height:600px;background-size:cover;background-position:50% 22%}.cr{position:absolute;right:0;top:562px;background:#fff;color:var(--mute);font-size:21px;line-height:1;padding:9px 22px 9px 18px;border-radius:14px 0 0 0}
.cp{position:absolute;left:64px;right:64px;top:634px;bottom:150px;display:flex;flex-direction:column;justify-content:center}.cp small{font-size:27px}.cp h1{line-height:1.05;text-wrap:balance;margin-top:12px}
.cn{height:100%;display:flex;flex-direction:column;justify-content:center;gap:56px}.cn h1{line-height:1.03;text-wrap:balance}.cn div{display:flex;gap:60px;padding-left:24px}
/* матчи строками */
.gm{display:flex;flex-direction:column;justify-content:center;gap:var(--gg,16px)}.gm .hd{display:flex;align-items:center;gap:16px}.gm .hd b{font-size:var(--hf,40px);line-height:1}.gm .hd .chip,.gm .hd strong{margin-left:auto}.gm .hd strong{font:900 48px/1 P}.gm p{font-size:28px;color:var(--mute)}.gm p.new{font:700 var(--np,34px)/1.2 P;color:var(--ink)}
.gm .ln{grid-template-columns:112px 96px minmax(0,1fr) 96px;gap:12px}.gm .ln b{font-size:31px}.gm .ln b.on{font-size:42px}.gm .lg+.lg{margin-left:6px}.gm .ab{display:flex;justify-content:space-between;padding-left:124px;font-size:25px;color:var(--mute)}
.tl{display:grid;grid-template-columns:repeat(var(--n),auto);justify-content:space-between;gap:30px;padding-bottom:34px}.tl b{display:block;font-weight:900;font-size:92px;line-height:.95}.tl b i{font-weight:500;font-size:46px;color:var(--mute)}.tl small{display:block;font-size:26px;margin-top:10px;max-width:10.5em;line-height:1.25}
h3{font-size:36px;margin:6px 0 18px}
/* закреп */
.pin{height:100%;display:flex;flex-direction:column;justify-content:center}.pin svg{width:190px;height:184px;fill:none;margin-left:-8px}.pin h1{font-size:124px;font-weight:900;line-height:1;letter-spacing:-.025em;margin-top:26px}.pin h1 em{color:var(--red)}.pin p{font:500 46px/1.3 P;color:var(--mute);margin-top:14px}
.pin ul{list-style:none;display:grid;grid-template-columns:1fr 1fr;gap:0 50px;margin-top:58px;border-top:5px solid var(--blue)}.pin li{padding:20px 0;border-bottom:2px solid var(--line);font-weight:600;font-size:34px}
"""


def page(body, title, date="", h=None, a=None, chips="", bare=False):
    tint = h is not None
    top = "" if bare else f'<div class="top"><h1>{title}</h1>{chips}<span class="date">{e(date)}</span></div>'
    return (f'<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head>'
            f'<body style="--h:{h or "#fff"};--a:{a or h or "#fff"}"><div class="bg{" t" if tint else ""}"></div>{top}'
            f'<div class="body">{body}</div>'
            f'<div class="foot">{MARK}<b>NHL-STATS<em>.RU</em></b><span>@nhlstatsru</span></div></body></html>')


def card_scores(spec, logos):
    gs = spec["games"]
    n = len(gs)
    title = "Итог матча" if spec.get("single") else "Итоги ночи"

    def row(g):
        hw = g["hs"] > g["as"]
        end = {"OT": "ОТ", "SO": "Б"}.get(g.get("end"), "")
        return (f'<div class="sc">{logo(g["home"], logos, lsz)}<span class="n {"w" if hw else ""}">{e(RU.get(g["home"]))}</span>'
                f'<b>{g["hs"]}:{g["as"]}{f"<small>{end}</small>" if end else ""}</b>'
                f'<span class="n r {"" if hw else "w"}">{e(RU.get(g["away"]))}</span>{logo(g["away"], logos, lsz)}</div>')
    if n == 1:
        g = gs[0]
        ch, ca = pair(g["home"], g["away"])
        end = {"OT": "в овертайме", "SO": "по буллитам"}.get(g.get("end"), "")
        s = lambda t: f'<div class="sd">{logo(t, logos, 230)}<b>{e(RU.get(t))}</b></div>'
        return page(f'<div class="mt" style="justify-content:center"><div class="vs">{s(g["home"])}<div class="c"><b style="font-size:150px">{g["hs"]}:{g["as"]}</b>'
                    f'<small>{end}</small></div>{s(g["away"])}</div></div>', title, spec.get("date", ""), ch, ca)
    if n <= 12:
        fs, lsz, mx = (40, 74, 150) if n <= 5 else (37, 64, 130) if n <= 8 else (33, 54, 100) if n <= 10 else (31, 48, 90)
        return page(f'<div class="rows flush" style="--fs:{fs}px;--l:{lsz}px;--mx:{mx}px;{"justify-content:center" if n <= 4 else ""}">{"".join(map(row, gs))}</div>', title, spec.get("date", ""))
    def cell(g):
        hw = g["hs"] > g["as"]
        end = {"OT": "ОТ", "SO": "Б"}.get(g.get("end"), "")
        ln = lambda t, v, w: f'<div class="{"w" if w else ""}">{logo(t, logos, 34)}<span>{e(RU.get(t))}</span><b>{v}</b></div>'
        return f'<div class="s2">{ln(g["home"], g["hs"], hw)}{ln(g["away"], g["as"], not hw)}{f"<small>{end}</small>" if end else ""}</div>'
    half = -(-n // 2)
    cols = "".join(f'<div class="rows flush" style="--mx:{782 // half}px">{"".join(map(cell, x))}</div>' for x in (gs[:half], gs[half:]))
    return page(f'<div class="two">{cols}</div>', title, spec.get("date", ""))


def card_stars(spec, logos, kicker="Три звезды ночи"):
    stars = spec["stars"][:3]
    n = len(stars)
    rk = {1: "Первая звезда", 2: "Вторая звезда", 3: "Третья звезда"}
    out = []
    for i, s in enumerate(stars):
        t = s.get("team")
        c, c2 = jersey_c(t)
        num = s.get("num")
        pic = (f'<img src="{e(mug(s["head_path"]))}" onerror="this.remove()">' if s.get("head_path") else logo(t, logos, 200))
        nm = s.get("name") or ""
        first, _, last = nm.partition(" ")
        if not last:
            first, last = "", nm
        size = 42 if len(last) <= 11 else 36 if len(last) <= 13 else 30
        r = s.get("rank", i + 1)
        out.append(f'<div style="--nm:{size}px;--sf:{38 if len(s.get("stat") or "") <= 13 else 31}px"><div class="jb" style="--c:{c};--c2:{c2};--cn:{num_c(c, c2)}">{f"<span class=no>{e(num)}</span>" if num else ""}{pic}</div>'
                   f'{f"<div class=pl>{rk.get(r, chr(8203))}</div>" if n > 1 or s.get("rank") else ""}<div class="nm"><small>{e(first) or "&nbsp;"}</small><b>{e(last)}</b></div>'
                   f'<div class="tm">{logo(t, logos, 38)}{e(RU.get(t, t))}</div>'
                   f'<div class="sx"><b>{e(s.get("stat") or "")}</b><em>{e(s.get("stat2") or "") or "&nbsp;"}</em><small>{e(s.get("note") or "")}</small></div></div>')
    return page(f'<div class="st" style="--n:{n};{"max-width:460px;margin:0 auto" if n == 1 else ""}">{"".join(out)}</div>', kicker, spec.get("date", ""))


def card_number(spec, logos):
    t = (spec.get("teams") or [None])[0]
    big, unit = str(spec["big"]), str(spec.get("unit") or "")
    w = len(big) + .4 * len(unit)
    fs = 320 if w <= 4 else 270 if w <= 5 else 225 if w <= 6.5 else 170 if w <= 8.5 else 130
    who = ""
    if spec.get("player"):
        who = f'<div class="who">{head(spec.get("head_path"), t, 104)}<span>{e(spec["player"])}<small>{e(RU.get(t, ""))}</small></span></div>'
    elif t:
        who = f'<div class="who">{logo(t, logos, 84)}<span>{e(RU.get(t, t))}</span></div>'
    title = spec.get("head") or ""
    return page(f'<div class="num"><div class="big" style="--f:{fs}px">{e(big)}{f"<small>{e(unit)}</small>" if unit else ""}</div>'
                f'<div class="sub">{e(spec.get("sub") or "")}</div><h2 style="font-size:{64 if len(title) <= 52 else 52 if len(title) <= 80 else 44}px">{nb(title)}</h2>{who}</div>',
                "Цифра дня", spec.get("date", ""), *((main_c(t), "#FFFFFF") if t else ()))


def _n_pts(v):
    return "очко" if v % 10 == 1 and v % 100 != 11 else "очка" if 2 <= v % 10 <= 4 and not 12 <= v % 100 <= 14 else "очков"


def _line(label, p, ch, ca, h=14):
    x, y = pp2(p)
    return (f'<div class="ln"><small>{label}</small><b class="{"on" if p >= .5 else ""}">{x}%</b>{bar(p, ch, ca, h)}'
            f'<b class="{"on" if p < .5 else ""}">{y}%</b></div>')


def card_match(spec, logos):
    """Превью матча — как афиша «Матч дня» на сайте: блики клубов, время, линии модели и рынка, лучшие за пять матчей."""
    a, h = spec["away"], spec["home"]
    ch, ca = pair(h, a)

    def side(t, s):
        sub = ", ".join(x for x in (spec.get(f"rec_{s}"), spec.get(f"place_{s}")) if x)
        nm = RU.get(t)
        return f'<div class="sd">{logo(t, logos, 216)}<b style="{"font-size:42px" if len(nm) > 10 else ""}">{e(nm)}</b><small>{e(sub)}</small></div>'
    lines = ""
    if spec.get("p_home") is not None:
        lines = f'<div class="lines">{_line("Модель", spec["p_home"], ch, ca)}{_line("Рынок", spec["mkt_home"], ch, ca) if spec.get("mkt_home") is not None else ""}</div>'
    lead, pls = spec.get("leaders") or {}, ""
    if lead.get("h") and lead.get("a"):
        def pl(s, t):
            x = lead[s]
            v = x.get("value") or 0
            return f'<div>{head(x.get("head_path"), t, 92)}<span><b style="{"font-size:26px" if len(x["name"]) > 18 else ""}">{e(x["name"])}</b><small>{v} {_n_pts(v)} за 5 матчей</small></span></div>'
        pls = f'<div class="ld">{pl("h", h)}{pl("a", a)}</div>'
    chips = '<span class="chip b">уверенный фаворит</span>' if spec.get("sure") else ""
    body = f'<div class="mt"><div class="vs" style="flex:1">{side(h, "h")}<div class="c"><b>{e(spec["time"])}</b><small>по Москве</small></div>{side(a, "a")}</div>{lines}<div style="height:34px"></div>{pls}</div>'
    return page(body, "Матч дня" if spec.get("motd") else "Превью", spec.get("date", ""), ch, ca, chips)


def card_column(spec, logos):
    ts, title, kick = spec.get("teams") or [], spec["title"], spec.get("kicker", "Колонка")
    if spec.get("photo"):
        fs = 66 if len(title) <= 45 else 56 if len(title) <= 75 else 47 if len(title) <= 105 else 40
        doc = page("", "", bare=True)
        return doc.replace('<div class="body"></div>', f'<div class="cv" style="background-image:url(\'{e(spec.get("photo_big") or spec["photo"])}\'),url(\'{e(spec["photo"])}\')"></div>'
                           f'<div class="cr">Фото: {e(spec.get("credit") or "NHL.com")}</div><div class="cp"><small>{e(kick)}{", " + e(spec["date"]) if spec.get("date") else ""}</small>'
                           f'<h1 style="font-size:{fs}px">{nb(title)}</h1></div>', 1)
    fs = 88 if len(title) <= 50 else 74 if len(title) <= 80 else 60
    c = [main_c(t) for t in ts[:2]]
    return page(f'<div class="cn"><h1 style="font-size:{fs}px">{nb(title)}</h1><div>{"".join(logo(t, logos, 150) for t in ts[:2])}</div></div>',
                e(kick), spec.get("date", ""), *((c + ["#FFFFFF"])[:2] if c else ()))


def _teams(h, a, logos, size):
    return f'{logo(h, logos, size)}<b>{e(RU.get(h))} — {e(RU.get(a))}</b>{logo(a, logos, size)}'


def _duel(h, a, logos, mid=""):
    """Пара клубов крупно: для карточек с единственным матчем."""
    s = lambda t: f'<div class="sd">{logo(t, logos, 200)}<b style="{"font-size:42px" if len(RU.get(t, "")) > 10 else ""}">{e(RU.get(t))}</b></div>'
    return f'<div class="vs" style="flex:1">{s(h)}<div class="c">{mid}</div>{s(a)}</div>'


def card_changes(spec, logos):
    if len(spec["items"]) == 1:
        x = spec["items"][0]
        return page(f'<div class="mt">{_duel(x["home"], x["away"], logos)}<div class="lines" style="text-align:center;padding:44px 0 60px"><small style="font-size:30px">Новый прогноз модели</small>'
                    f'<b style="font-size:60px;line-height:1.08">{e(x["new"])}</b></div></div>', "Вечером передумали", spec.get("date", ""), *pair(x["home"], x["away"]))
    items = "".join(f'<div class="gm"><div class="hd">{_teams(x["home"], x["away"], logos, 54)}</div><p class="new">{e(x["new"])}</p></div>' for x in spec["items"][:5])
    return page(f'<div class="rows flush" style="--mx:{782 // len(spec["items"])}px;--hf:{54 if len(spec["items"]) == 2 else 44}px;--np:{44 if len(spec["items"]) == 2 else 34}px;--gg:{26 if len(spec["items"]) == 2 else 14}px">{items}</div>', "Вечером передумали", spec.get("date", ""))


def card_russians(spec, logos):
    rows = spec["rows"][:9]
    n = max(len(rows), 4)
    fs, hsz = (36, 88) if n <= 5 else (33, 80) if n <= 7 else (30, 64)
    out = []
    for r in rows:
        t = r.get("team")
        if r.get("pos") == "G":
            sv, sh = r.get("saves") or 0, r.get("shots") or 0
            cells = f'<strong>{sv}<i> из {sh}</i></strong>'
        else:
            cells = f'<strong>{r.get("g") or 0}+{r.get("a") or 0}</strong>'
        tag = f'<span class="chip b">{e(r["tag"].lower())}</span>' if r.get("tag") else ""
        out.append(f'<div class="pr">{head(r.get("head_path"), t, hsz)}<div class="w"><b>{e(r["name"])}</b>'
                   f'<span>{logo(t, logos, int(fs * .8))}{e(RU.get(t, t))}, {e(r.get("vs") or "")}</span></div><div class="v">{tag}{cells}</div></div>')
    rest = f'<div class="rest">{e(spec["rest"])}</div>' if spec.get("rest") else ""
    return page(f'<div class="rows" style="--fs:{fs}px;--mx:134px">{"".join(out)}{rest}</div>', "Наши в НХЛ", spec.get("date", ""))


def card_modelweek(spec, logos):
    """Счёт модели за неделю: победители, голы, против рынка и самые обидные промахи."""
    T = [(spec.get(k) or {}, l) for k, l in (("win", "победителей угадано"), ("total", "прогнозов на голы угадано"), ("vs", "раз права против рынка"))]
    T = [(x, l) for x, l in T if x.get("n")]
    tl = "".join(f'<div><b>{x.get("hit", 0)}<i> из {x["n"]}</i></b><small>{l}</small></div>' for x, l in T)
    ms = "".join(f'<div class="gm" style="gap:8px"><div class="hd">{_teams(m["home"], m["away"], logos, 46)}<strong>{e(m["score"])}</strong></div><p style="font-size:26px">{e(m["pick"])}</p></div>'
                 for m in (spec.get("misses") or [])[:4])
    body = (f'<div style="height:100%;display:flex;flex-direction:column;{"" if ms else "justify-content:center"}"><div class="tl" style="--n:{len(T)}">{tl}</div>'
            + (f'<h3>Где ошиблась</h3><div class="rows flush" style="flex:1;height:auto;--hf:33px;--mx:130px">{ms}</div>' if ms else "") + '</div>')
    return page(body, "Счёт модели", spec.get("date", ""))


def card_vsmarket(spec, logos):
    """Матчи вечера, где модель спорит с рынком: две линии друг под другом, спор виден по закрашенной стороне."""
    rows, solo = (spec.get("rows") or [])[:3], None
    out = []
    for r in rows:
        h, a = r["home"], r["away"]
        if r["kind"] == "тотал":
            t = r.get("total") or {}
            over = lambda s, p: (p if s == "over" else 1 - p) if p else None
            pm, pk = over(t.get("side"), t.get("p")), over(t.get("mkt_side"), t.get("mkt_p"))
            ln, chip, c1, c2 = str(t.get("line")).removesuffix(".0").replace(".", ","), "спор о голах", "#1446B8", "#1446B8"
            ab = f'<div class="ab"><span>больше {ln}</span><span>меньше {ln}</span></div>'
        else:
            pm, pk = r["p_home"], r["mkt_home"]
            chip, (c1, c2) = "спор о победителе", pair(h, a)
            ab = f'<div class="ab"><span>{e(RU.get(h))}</span><span>{e(RU.get(a))}</span></div>'
        lines = "".join(_line(l, p, c1, c2, 12) for l, p in (("Модель", pm), ("Рынок", pk)) if p is not None)
        if len(rows) == 1:
            solo = (f'<div class="mt">{_duel(h, a, logos, f"<span class=chip>{chip}</span>")}<div class="lines gm" style="display:grid;justify-content:stretch;padding-bottom:36px">{ab}{lines.replace("height:12px", "height:16px")}</div>', pair(h, a))
        out.append(f'<div class="gm"><div class="hd">{_teams(h, a, logos, 54)}<span class="chip">{chip}</span></div>{ab}{lines}</div>')
    rec = spec.get("rec")
    lead = f'<div class="lead">В спорах с рынком в этом сезоне модель права {rec[0]} раз из {rec[1]}</div>' if rec and rec[1] else ""
    lead = re.sub(r"(\d+) раз из", lambda m: f'{m[1]} {"раза" if 2 <= int(m[1]) % 10 <= 4 and not 12 <= int(m[1]) % 100 <= 14 else "раз"} из', lead)
    if solo:
        return page(solo[0] + lead.replace('class="lead"', 'class="lead" style="margin:0;padding-top:28px;border-top:2px solid var(--line);font-size:31px"') + "</div>", "Модель против рынка", spec.get("date", ""), *solo[1])
    return page(f'<div style="height:100%;display:flex;flex-direction:column">{lead}<div class="rows flush" style="flex:1;height:auto;--mx:{230 if len(rows) > 2 else 330}px;--hf:{36 if len(rows) > 2 else 40}px;--gg:{8 if len(rows) > 2 else 18}px">{"".join(out)}</div></div>',
                "Модель против рынка", spec.get("date", ""))


def card_top(spec, logos):
    """Список сезона: место, фото или логотипы пары, имя, главная цифра. До 11 строк."""
    rows = spec["rows"][:11]
    n = max(len(rows), 1)
    hh = min(120, int((700 if spec.get("lead") else 770) / n))
    fs = 34 if hh >= 90 else 31 if hh >= 74 else 27
    out = []
    for i, r in enumerate(rows):
        if r.get("logos"):
            out.append(f'<div class="gm"><div class="hd" style="--hf:{fs + 2}px">{"".join(logo(t, logos, int(hh * .56)) for t in r["logos"])}<b>{e(r["name"])}</b>'
                       f'<small style="margin-left:auto;font-size:25px">{e(r["small"])}</small><strong style="margin-left:22px;font-size:44px">{e(r["big"])}</strong></div></div>')
        else:
            out.append(f'<div class="pr k"><i class="n">{i + 1}</i>{head(r.get("head_path"), r["team"], int(hh * .8))}<div class="w"><b>{e(r["name"])}</b>'
                       f'<span>{logo(r["team"], logos, int(fs * .78))}{e(RU.get(r["team"], r["team"]))}</span></div><small>{e(r["small"])}</small><strong>{e(r["big"])}</strong></div>')
    few = bool(spec.get("lead")) and n <= 4
    lead = f'<div class="lead" style="{"font-size:76px;font-weight:800;line-height:1.05;margin:auto 0 46px;text-wrap:balance" if few else ""}">{nb(spec["lead"])}</div>' if spec.get("lead") else ""
    return page(f'<div style="height:100%;display:flex;flex-direction:column">{lead}<div class="rows flush" style="{"flex:none;margin-bottom:auto" if few else "flex:1"};height:{hh * n if few else 0}px;--fs:{fs}px;--mx:{hh}px">{"".join(out)}</div></div>', spec["title"], spec.get("date", ""))


def card_pin(spec, logos):
    """Закреплённая карточка канала (tg/pin.png): что здесь выходит и адрес сайта."""
    li = "".join(f"<li>{x}</li>" for x in ("Итоги каждой ночи", "Три звезды", "Россияне", "Голы на видео", "Новости и обмены", "Прогнозы модели"))
    doc = page(f'<div class="pin">{MARK}<h1>NHL-STATS<em>.RU</em></h1><p>НХЛ по-русски каждый день</p><ul>{li}</ul></div>', "", bare=True, h="#1446B8", a="#CF1232")
    doc = re.sub(r'<div class="foot">.*?</div>', '<div class="foot"><b>nhl-stats.online</b><span>@nhlstatsru</span></div>', doc, flags=re.S)
    return doc.replace('<div class="body">', '<div class="body" style="top:60px">', 1)


KINDS = {"top": card_top, "russians": card_russians, "scores": card_scores, "stars": card_stars, "number": card_number, "match": card_match,
         "column": card_column, "changes": card_changes, "modelweek": card_modelweek, "vsmarket": card_vsmarket, "pin": card_pin}


def render(specs, outdir, logos=None):
    """specs: [dict(kind=…, …)] → список путей PNG (None, где не вышло)."""
    from playwright.sync_api import sync_playwright
    logos = logos or {}
    os.makedirs(outdir, exist_ok=True)
    out = []
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": W, "height": H}, device_scale_factor=SCALE)
        for i, s in enumerate(specs):
            try:
                doc = KINDS[s["kind"]](s, logos)
                fn = os.path.join(HERE, f"_card{i}.html")
                with open(fn, "w", encoding="utf-8") as fh:
                    fh.write(doc)
                pg.goto("file://" + fn, wait_until="networkidle", timeout=30000)
                pg.evaluate("document.fonts.ready")
                pg.wait_for_timeout(300)
                png = os.path.join(outdir, f"card{i}_{s['kind']}.png")
                pg.screenshot(path=png)
                os.remove(fn)
                out.append(png)
            except Exception as ex:
                print("card fail", s.get("kind"), repr(ex)[:200])
                out.append(None)
        b.close()
    return out
