"""CharWeave's tokens (DTCG 2025.10) and the drop-in token file for the repo.

    python tokens.py ->
      tokens/charweave.{foundations,light,dark}.tokens.json   for Specimen (modes)
      tokens/chartaab.css                                      drop-in for packages/ui/tokens/chartaab.css: every variable the
                                                               current one defines, with CharWeave's values, plus a few new ones
      tokens/manifest.json                                     drop-in for the same folder, with the new SHA-256
      tokens/contrast.txt

What changes against Chartaab's snapshot:
  - the accent is the warp's indigo (white on it); in dark mode a light indigo with ink on it
  - "info" is indigo too, so In progress reads as the warp
  - new: --color-accent-hover, --color-selected, --color-weft, --color-weft-text, --color-thread-{todo,progress,review,done}
  - type: IBM Plex Sans for the interface and titles (Estedad follows it in the stack, for Persian names; the design
    test looks for "Estedad" in --cw-font-body); IBM Plex Mono for issue keys and codes (--font-mono)
  - the canvas stays exactly #ffffff and #121316, as tests/design.spec.ts expects
"""
from __future__ import annotations

import hashlib
import json

from cw import (FAINT, GREEN, INDIGO, INDIGO_DEEP, INDIGO_LIGHT, INDIGO_SOFT, INK, LINE, MUTED, NIGHT, NIGHT_RAISED, NIGHT_SURFACE, PAPER,
                RAISED, SAFFRON, WEFT, WEFT_INK, WEFT_LIGHT, Manifest, write)

AMBER, AMBER_SOFT, AMBER_INK = "#F2A100", "#FFF3D6", "#855700"
RED, RED_SOFT, RED_INK = "#D92D3A", "#FCE5E7", "#A91E2A"
GREEN_SOFT, GREEN_INK = "#E1F5EA", "#13703F"
BLUE, BLUE_SOFT, BLUE_INK = "#2F6FDB", "#E4EDFC", "#1F55B5"


def colour(hexv, desc=None):
    h = hexv.lstrip("#").lower()
    v = {"colorSpace": "srgb", "components": [round(int(h[i:i + 2], 16) / 255, 4) for i in (0, 2, 4)], "hex": "#" + h[:6]}
    t = {"$type": "color", "$value": v}
    if desc:
        t["$description"] = desc
    return t


def px(v, d=None):
    t = {"$type": "dimension", "$value": {"value": v, "unit": "px"}}
    if d:
        t["$description"] = d
    return t


def ms(v, d=None):
    t = {"$type": "duration", "$value": {"value": v, "unit": "ms"}}
    if d:
        t["$description"] = d
    return t


def num(v, d=None):
    t = {"$type": "number", "$value": v}
    if d:
        t["$description"] = d
    return t


def bez(p, d=None):
    t = {"$type": "cubicBezier", "$value": p}
    if d:
        t["$description"] = d
    return t


def shadow(a, y, blur, d=None):
    t = {"$type": "shadow", "$value": {"color": {"colorSpace": "srgb", "components": [0, 0, 0], "alpha": a, "hex": "#000000"},
                                       "offsetX": {"value": 0, "unit": "px"}, "offsetY": {"value": y, "unit": "px"},
                                       "blur": {"value": blur, "unit": "px"}, "spread": {"value": 0, "unit": "px"}}}
    if d:
        t["$description"] = d
    return t


foundations = {
    "$description": "CharWeave, a Chartaab product: warp and weft. Four indigo warps and four orange wefts, woven plain, cut to Chartaab's card.",
    "palette": {
        "indigo": {"base": colour(INDIGO, "The warp: New issue, links, the selected card, In progress. White on it."),
                   "deep": colour(INDIGO_DEEP, "Indigo under the pointer and pressed."), "soft": colour(INDIGO_SOFT, "Selected rows, quiet fills."),
                   "light": colour(INDIGO_LIGHT, "The warp on dark grounds. Ink on it.")},
        "orange": {"base": colour(WEFT, "The weft: Chartaab's orange. In the mark, and for the one thread that just moved."),
                   "soft": colour("#FFE6DC"), "print": colour("#FF8A5E"),
                   "ink": colour(WEFT_INK, "Orange as text on white."), "light": colour(WEFT_LIGHT, "Orange on dark.")},
        "saffron": colour(SAFFRON, "The Review thread."),
        "ink": colour(INK, "Text."), "paper": colour(PAPER, "Surfaces."), "raised": colour(RAISED, "Columns, the sidebar."),
        "line": colour(LINE, "Dividers."), "muted": colour(MUTED, "Secondary text."), "faint": colour(FAINT, "The To do thread, disabled marks. Not for text."),
        "steel": colour("#2E3036"),
        "green": {"base": colour(GREEN), "soft": colour(GREEN_SOFT), "ink": colour(GREEN_INK)},
        "amber": {"base": colour(AMBER), "soft": colour(AMBER_SOFT), "ink": colour(AMBER_INK)},
        "red": {"base": colour(RED), "soft": colour(RED_SOFT), "ink": colour(RED_INK)},
        "blue": {"base": colour(BLUE), "soft": colour(BLUE_SOFT), "ink": colour(BLUE_INK)},
        "series": {f"{i + 1}": colour(c) for i, c in enumerate(["#2A3A8C", "#FF5B23", "#1A9C8C", "#E3A42B", "#8A63D2", "#16171B"])},
        "night": {"ground": colour(NIGHT), "raised": colour(NIGHT_SURFACE), "line": colour("#2C2E33"), "text": colour("#F1F1F3"), "muted": colour("#A4A6AD")},
    },
    "font": {
        "display": {"$type": "fontFamily", "$value": ["IBM Plex Sans", "Estedad", "Tahoma", "sans-serif"], "$description": "Titles, at 600."},
        "text": {"$type": "fontFamily", "$value": ["IBM Plex Sans", "Estedad", "Tahoma", "sans-serif"], "$description": "The interface. Estedad sets Persian names."},
        "mono": {"$type": "fontFamily", "$value": ["IBM Plex Mono", "ui-monospace", "Cascadia Mono", "Consolas", "monospace"], "$description": "Issue keys (CP-17), tokens, commands."},
        "weight": {"regular": {"$type": "fontWeight", "$value": 400}, "medium": {"$type": "fontWeight", "$value": 500},
                   "semibold": {"$type": "fontWeight", "$value": 600}, "bold": {"$type": "fontWeight", "$value": 700}},
    },
    "size": {"caption": px(12), "small": px(13), "body": px(15), "body-large": px(17), "title-4": px(19), "title-3": px(23),
             "title-2": px(29), "title-1": px(37), "display": px(54), "hero": px(76)},
    "leading": {"tight": num(1.2), "ui": num(1.5), "long": num(1.7, "Descriptions.")},
    "space": {f"{k}": px(v) for k, v in {1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64, 24: 96}.items()},
    "radius": {"small": px(6), "medium": px(10), "large": px(14), "pill": px(999)},
    "cut": {"$description": "Chartaab's clipped corner: on the card mark, the sign-in card and empty states only.", "small": px(10), "medium": px(16), "large": px(28)},
    "hole": {"small": px(8), "medium": px(12), "large": px(18), "gap": px(6)},
    "thread": {"$description": "The thread down a card's edge and under a column's name.", "width": px(4), "gap": px(3, "The gap where one thread passes under another.")},
    "layout": {"page": px(1240), "measure": px(700), "sidebar": px(264), "top-bar": px(60), "row": px(48), "target": px(44),
               "column": px(272, "A board column: four fit beside the sidebar at 1440 px."), "drawer": px(520, "The issue drawer.")},
    "shadow": {"card": shadow(.10, 10, 24), "menu": shadow(.14, 8, 24), "dialog": shadow(.22, 20, 48)},
    "breakpoint": {"compact": px(720), "wide": px(1024), "page": px(1240)},
    "layer": {"bar": num(20), "menu": num(40), "scrim": num(49), "dialog": num(50), "toast": num(60)},
    "icon": {"small": px(16), "medium": px(20), "large": px(24), "feature": px(40)},
    "motion": {"fast": ms(120), "base": ms(180), "punch": ms(260), "stagger": ms(200), "slide": ms(320),
               "pass": ms(240, "A card crossing to another column: one pass of the weft."),
               "ease": bez([0.2, 0.8, 0.2, 1]), "ease-punch": bez([0.3, 1.6, 0.5, 1])},
}

SEM = {
    "light": dict(bg=PAPER, surface=PAPER, raised=RAISED, sunken="#ECECEF", line=LINE, text=INK, muted=MUTED, faint=FAINT,
                  accent=INDIGO, on_accent=PAPER, accent_hover=INDIGO_DEEP, accent_soft=INDIGO_SOFT, link=INDIGO, focus=INDIGO,
                  selected=INDIGO_SOFT, hole="#2E3036", chad=WEFT, weft=WEFT, weft_text=WEFT_INK,
                  thread_todo=FAINT, thread_progress=INDIGO, thread_review=SAFFRON, thread_done=GREEN,
                  ok_bg=GREEN_SOFT, ok_mark=GREEN, ok_text=GREEN_INK, wait_bg=AMBER_SOFT, wait_mark=AMBER, wait_text=AMBER_INK,
                  bad_bg=RED_SOFT, bad_mark=RED, bad_text=RED_INK, info_bg=INDIGO_SOFT, info_mark="#4A5BC4", info_text=INDIGO),
    "dark": dict(bg=NIGHT, surface=NIGHT_SURFACE, raised=NIGHT_RAISED, sunken="#0D0E10", line="#2C2E33", text="#F1F1F3",
                 muted="#A4A6AD", faint="#55575E", accent=INDIGO_LIGHT, on_accent=INK, accent_hover="#BEC6F8", accent_soft="#20264A",
                 link="#B6BFF8", focus="#B6BFF8", selected="#232849", hole="#08090A", chad=WEFT, weft=WEFT, weft_text=WEFT_LIGHT,
                 thread_todo="#6B6E76", thread_progress=INDIGO_LIGHT, thread_review=SAFFRON, thread_done="#3DBE76",
                 ok_bg="#15301F", ok_mark="#3DBE76", ok_text="#86E0AA", wait_bg="#33280F", wait_mark=AMBER, wait_text="#FFCF66",
                 bad_bg="#3A171B", bad_mark="#F0545F", bad_text="#FF9AA1", info_bg="#20264A", info_mark="#7C8BEE", info_text="#B6BFF8"),
}
DESC = dict(accent="The warp's indigo: the one primary action per screen.", accent_hover="The accent under the pointer.",
            selected="A selected row or card's ground.", weft="Chartaab's orange: the thread that just moved, the Chartaab line.",
            thread_todo="The To do thread.", thread_progress="The In progress thread.", thread_review="The Review thread.", thread_done="The Done thread.")


def mode(name):
    c = SEM[name]
    col = {k.replace("_", "-"): colour(v, DESC.get(k)) for k, v in c.items() if k.split("_")[0] not in ("ok", "wait", "bad", "info", "thread")}
    col["thread"] = {s: colour(c[f"thread_{s}"], DESC.get(f"thread_{s}")) for s in ("todo", "progress", "review", "done")}
    col["status"] = {s: {"bg": colour(c[f"{s}_bg"]), "mark": colour(c[f"{s}_mark"]), "text": colour(c[f"{s}_text"])} for s in ("ok", "wait", "bad", "info")}
    return {"$description": f"CharWeave, {name} mode.", "color": col}


def flatten(prefix, node, out):
    for k, v in node.items():
        if k.startswith("$"):
            continue
        if isinstance(v, dict) and "$value" in v:
            out.append((f"{prefix}-{k}", v))
        elif isinstance(v, dict):
            flatten(f"{prefix}-{k}", v, out)


def css_value(t):
    v, typ = t["$value"], t.get("$type")
    if typ == "color":
        return v["hex"]
    if typ in ("dimension", "duration"):
        return f'{v["value"]:g}{v["unit"]}'
    if typ == "fontFamily":
        return ", ".join(f'"{f}"' if " " in f or f[0].isupper() else f for f in v)
    if typ == "cubicBezier":
        return f"cubic-bezier({', '.join(f'{x:g}' for x in v)})"
    if typ == "shadow":
        return f'0px {v["offsetY"]["value"]}px {v["blur"]["value"]}px 0px #000000{round(v["color"]["alpha"] * 255):02x}'
    return f"{v:g}" if isinstance(v, (int, float)) else str(v)


def color_block(name, ind="  "):
    out = []
    flatten("--color", mode(name)["color"], out)
    return "\n".join(f"{ind}{k}: {css_value(v)};" for k, v in out)


def build_css():
    out = []
    for g in ("palette", "font", "size", "leading", "space", "radius", "cut", "hole", "thread", "layout", "shadow", "breakpoint", "layer", "icon", "motion"):
        flatten(f"--{g}", foundations[g], out)
    root = "\n".join(f"  {k}: {css_value(v)};" for k, v in out)
    return f"""/*
 * CharWeave design tokens, version 2: Chartaab's tokens, woven for CharWeave (a Chartaab product).
 * Generated by brand/build/tokens.py; edit there. Every variable of Chartaab's version 1 is still defined.
 * Modes: light (the default), dark. Switch with data-theme="dark" on any element; the dark mode also follows the system setting.
 */
:root {{
{root}
{color_block("light")}
}}

[data-theme="light"] {{
{color_block("light")}
}}

[data-theme="dark"] {{
{color_block("dark")}
}}

@media (prefers-color-scheme: dark) {{
  :root:not([data-theme]) {{
{color_block("dark", "    ")}
  }}
}}
"""


def lum(h):
    h = h.lstrip("#")[:6]
    v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    v = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in v]
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]


def ratio(a, b):
    x, y = sorted((lum(a), lum(b)), reverse=True)
    return (x + 0.05) / (y + 0.05)


def contrast():
    lines, failed = [], 0
    for name, c in SEM.items():
        pairs = [("text", "bg", 4.5), ("text", "raised", 4.5), ("text", "surface", 4.5), ("text", "selected", 4.5), ("text", "sunken", 4.5),
                 ("muted", "bg", 4.5), ("muted", "raised", 4.5), ("muted", "surface", 4.5), ("muted", "selected", 4.5),
                 ("link", "surface", 4.5), ("link", "raised", 4.5), ("link", "selected", 4.5), ("focus", "surface", 3), ("focus", "raised", 3),
                 ("on_accent", "accent", 4.5), ("on_accent", "accent_hover", 4.5), ("text", "accent_soft", 4.5), ("weft_text", "surface", 4.5),
                 ("ok_text", "ok_bg", 4.5), ("wait_text", "wait_bg", 4.5), ("bad_text", "bad_bg", 4.5), ("info_text", "info_bg", 4.5),
                 ("ok_text", "surface", 4.5), ("wait_text", "surface", 4.5), ("bad_text", "surface", 4.5), ("info_text", "surface", 4.5),
                 ("accent", "surface", 3), ("thread_progress", "surface", 3), ("thread_done", "surface", 3)]
        for fg, bg, need in pairs:
            r = ratio(c[fg], c[bg])
            ok = r >= need
            failed += not ok
            lines.append(f"{name:5} {fg:15} on {bg:13} {r:5.2f}:1  needs {need}  {'pass' if ok else 'FAIL'}")
    lines.append("Threads for To do and Review sit beside their column's name and a status shape, so they are marks, not text.")
    return lines, failed


def main():
    docs = {"foundations": foundations, "light": mode("light"), "dark": mode("dark")}
    for k, d in docs.items():
        write(f"tokens/charweave.{k}.tokens.json", json.dumps(d, indent=1, ensure_ascii=False) + "\n")
    css = build_css()
    write("tokens/chartaab.css", css)
    digest = hashlib.sha256(css.encode("utf-8")).hexdigest()
    write("tokens/manifest.json", json.dumps({"brand": "chartaab", "product": "charweave", "version": 2, "sha256": digest}, indent=2) + "\n")
    lines, failed = contrast()
    write("tokens/contrast.txt", "\n".join(lines) + "\n")
    print("\n".join(l for l in lines if "FAIL" in l) or "contrast: all pass")
    if failed:
        raise SystemExit(f"{failed} pairs fail")
    m = Manifest("tokens")
    for k in docs:
        m.add("data", f"tokens/charweave.{k}.tokens.json", f"tokens-{k}", f"charweave.{k}.tokens.json", "DTCG 2025.10. Also published as Specimen tokens.", ["tokens"])
    m.add("data", "tokens/chartaab.css", "tokens-css", "chartaab.css (CharWeave)", "A drop-in for packages/ui/tokens/chartaab.css: every variable the app reads, light and dark.", ["tokens", "css"])
    m.add("data", "tokens/manifest.json", "tokens-manifest", "manifest.json", "A drop-in for packages/ui/tokens/manifest.json, with the new file's SHA-256.", ["tokens"])
    m.add("data", "tokens/contrast.txt", "contrast", "contrast.txt", "Every promised colour pair, measured, light and dark.", ["accessibility"])
    m.save()


if __name__ == "__main__":
    main()
