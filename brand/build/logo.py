"""CharWeave's logo files, outlined (plain filled shapes), and the web and app icons.

    python logo.py -> logo/*.svg, icons/app/*.svg, build/jobs/logo.json, build/manifest/logo.json

The symbol is plain weave cut to Chartaab's card: four indigo warps, four orange wefts, over and under. Where a thread
lies on top, the one beneath stops a gap short on both sides, so the crossing reads without shading. The threads run off
the card's edges, so it reads as cloth, not as a hash sign. On dark grounds the card stays paper: the same card in a
dark room, as Chartaab's own dark mode puts it.
"""
from __future__ import annotations

import re

from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

from cw import CHARTAAB, ENDORSE, INDIGO, INK, NIGHT, PAPER, WEFT, Manifest, Renders, n, svg, write
from letters import CAP, DESC, H, W, word
from outline import shape_d, stroke_shape
from shape import Word

GUIDE = "#7C93C9"


def path(geom, fill, extra=""):
    return f'<path d="{shape_d(geom)}" fill="{fill}" fill-rule="evenodd"{extra}/>'


# ---------------------------------------------------------------- the card and the cloth

def card_poly(S=1024, x=0, y=0, steps=10):
    """Chartaab's card: corners rounded with quadratic curves, the top right clipped square."""
    r, c = S * .06, S * .22

    def quad(p0, p1, p2):
        return [((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1])
                for t in (i / steps for i in range(1, steps + 1))]
    pts = [(x + r, y), (x + S - c, y), (x + S, y + c), (x + S, y + S - r)]
    pts += quad((x + S, y + S - r), (x + S, y + S), (x + S - r, y + S))
    pts += [(x + r, y + S)]
    pts += quad((x + r, y + S), (x, y + S), (x, y + S - r))
    pts += [(x, y + r)]
    pts += quad((x, y + r), (x, y), (x + r, y))
    return Polygon(pts)


def cloth(S=1024, x0=0, y0=0, count=4):
    """The threads as shapes, already clipped to the card: (warps, wefts)."""
    pitch = S / count
    bw, g, e = pitch * .66, pitch * .07, S * .002
    xs = [x0 + pitch * (i + .5) for i in range(count)]
    ys = [y0 + pitch * (j + .5) for j in range(count)]
    card = card_poly(S, x0, y0)
    warps, wefts = [], []
    for i, x in enumerate(xs):
        t = box(x - bw / 2, y0 - pitch, x + bw / 2, y0 + S + pitch)
        cuts = [box(x - bw / 2 - e, y - bw / 2 - g, x + bw / 2 + e, y + bw / 2 + g) for j, y in enumerate(ys) if (i + j) % 2]
        warps.append(t.difference(unary_union(cuts)).intersection(card))
    for j, y in enumerate(ys):
        t = box(x0 - pitch, y - bw / 2, x0 + S + pitch, y + bw / 2)
        cuts = [box(x - bw / 2 - g, y - bw / 2 - e, x + bw / 2 + g, y + bw / 2 + e) for i, x in enumerate(xs) if (i + j) % 2 == 0]
        wefts.append(t.difference(unary_union(cuts)).intersection(card))
    return clean(unary_union(warps), pitch), clean(unary_union(wefts), pitch), card


def clean(geom, pitch):
    """Drop slivers the card's clipped corner leaves behind: they read as dust at small sizes."""
    from shapely.geometry import MultiPolygon
    parts = geom.geoms if isinstance(geom, MultiPolygon) else [geom]
    return unary_union([p for p in parts if p.area > pitch * pitch * .03])


def symbol(S=1024, mode="color", small=False, x0=0, y0=0):
    """mode: color (paper card, indigo warp, orange weft) | mono (ink threads) | mono-white | indigo (one colour, indigo)."""
    warp, weft, card = cloth(S, x0, y0, 2 if small else 4)
    if mode == "color":
        return path(card, PAPER) + path(warp, INDIGO) + path(weft, WEFT)
    c = {"mono": INK, "mono-white": PAPER, "indigo": INDIGO}[mode]
    return path(unary_union([warp, weft]), c)


# ---------------------------------------------------------------- the word and lockups

def word_shape():
    wd = word()
    parts = []
    for ch, strokes, dots, lo, ro in wd["letters"]:
        g = stroke_shape(strokes, W)
        for cx, cy in dots:
            g = unary_union([g, Point(cx, cy).buffer(W / 2 + 4, quad_segs=24)])
        parts.append(g)
    return unary_union(parts), wd


SIDE = CAP + 120        # the card is the cap height plus a thread's pitch each way
GAP = 76


def card_at(x, y, mode="color", side=SIDE):
    return symbol(side, mode, x0=x, y0=y)


def horizontal(mode="color"):
    """mode: color (ink word) | white (white word, the card stays paper) | mono | mono-white."""
    g, wd = word_shape()
    y = -CAP / 2 - SIDE / 2 + 2
    card_mode = {"color": "color", "white": "color", "mono": "mono", "mono-white": "mono-white"}[mode]
    word_col = PAPER if mode in ("white", "mono-white") else INK
    body = card_at(-SIDE - GAP, y, card_mode) + path(g, word_col)
    b = g.bounds
    return body, (-SIDE - GAP, y, b[2], max(DESC, y + SIDE))


def stacked(mode="color"):
    g, wd = word_shape()
    b = g.bounds
    side = SIDE * 1.5
    x = (b[0] + b[2]) / 2 - side / 2
    y = -H - 90 - side
    body = card_at(x, y, "color", side) + path(g, PAPER if mode == "white" else INK)
    return body, (b[0], y, b[2], DESC)


def wordmark(color=INK):
    g, wd = word_shape()
    b = g.bounds
    return path(g, color), (b[0], -H, b[2], DESC)


def chartaab_symbol():
    s = (CHARTAAB / "logo" / "chartaab-symbol-plain.svg").read_text(encoding="utf-8")
    return re.sub(r"<title>.*?</title>", "", s.split(">", 1)[1].rsplit("</svg>", 1)[0])


def endorsement(color=INK, size=58):
    w = Word("Estedad[wght].ttf", ENDORSE, size, {"wght": 500}, keep_dots=True)
    sym = size * 1.08
    gap = size * .42
    y = sym / 2 + size * .72 / 2
    return (f'<g transform="scale({n(sym / 512)})">{chartaab_symbol()}</g>'
            f'<path transform="translate({n(sym + gap)} {n(y)})" d="{w.d}" fill="{color}"/>'), sym + gap + w.width, sym


def endorsed(mode="color"):
    body, (x0, y0, x1, y1) = horizontal(mode)
    eb, ew, eh = endorsement(PAPER if mode == "white" else INK)
    body += f'<g transform="translate({n(x0)} {n(y1 + 80)})">{eb}</g>'
    return body, (x0, y0, max(x1, x0 + ew), y1 + 80 + eh)


def clear_space():
    body, (x0, y0, x1, y1) = horizontal()
    c = SIDE / 4   # one thread's pitch
    g = (f'<rect x="{n(x0 - c)}" y="{n(y0 - c)}" width="{n(x1 - x0 + 2 * c)}" height="{n(y1 - y0 + 2 * c)}" fill="none" stroke="{GUIDE}" stroke-width="3" stroke-dasharray="12 8"/>'
         f'<rect x="{n(x0 - c)}" y="{n(y0)}" width="{n(c)}" height="{n(c)}" fill="{GUIDE}" fill-opacity=".2"/>')
    return body + g, (x0 - c - 20, y0 - c - 20, x1 + c + 20, y1 + c + 20)


# ---------------------------------------------------------------- app and web icons

def tile(S=512, scale=.7, small=False, bg=INK, radius=None):
    """An ink square with the paper card on it (touch icon, web app). radius None: full bleed (the platform rounds it)."""
    side = S * scale
    o = (S - side) / 2
    r = f' rx="{n(radius)}"' if radius else ""
    return f'<rect width="{S}" height="{S}" fill="{bg}"{r}/>' + symbol(side, small=small, x0=o, y0=o)


def main():
    m, r = Manifest("logo"), Renders("logo")

    def save(rel, body, b, label="CharWeave", w=1200, pad=40):
        x0, y0, x1, y1 = b
        vb = (x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad)
        write(rel, svg(w, w * vb[3] / vb[2], body, label, vb=" ".join(n(v) for v in vb)))

    def out(coll, rel, slug, name, desc, tags, png_w=None, bg=None):
        m.add(coll, rel, slug, name, desc, tags)
        if png_w:
            pr = rel.replace(".svg", ".png")
            r.add(rel, pr, png_w, bg)
            m.add(coll + "-png", pr, slug + "-png", name + ", PNG", f"{png_w} px wide" + (", transparent." if bg is None else "."), tags)

    for mode, slug, name, desc, bg in [
        ("color", "logo", "Card and word", "The logo: the woven card beside the word drawn in Chartaab's pen.", None),
        ("white", "logo-white", "Card and word, on dark", "On dark grounds the word turns white and the card stays paper.", NIGHT),
        ("mono", "logo-mono", "Card and word, one colour", "One colour, for stamps and engraving: the gaps carry the weave.", None),
        ("mono-white", "logo-mono-white", "Card and word, one colour, white", "White on a dark or photographic ground.", NIGHT)]:
        body, b = horizontal(mode)
        rel = f"logo/charweave{'' if mode == 'color' else '-' + mode}.svg"
        save(rel, body, b)
        out("logo", rel, slug, name, desc, ["logo", mode], 1600, bg)
    for mode, bg in (("color", None), ("white", NIGHT)):
        body, b = stacked(mode)
        rel = f"logo/charweave-stacked{'' if mode == 'color' else '-white'}.svg"
        save(rel, body, b)
        out("logo", rel, f"stacked{'' if mode == 'color' else '-white'}", "Stacked" + ("" if mode == "color" else ", on dark"), "The card above the word, for square spaces.", ["logo", "stacked"], 1200, bg)
    for mode, color, bg in (("ink", INK, None), ("white", PAPER, NIGHT), ("indigo", INDIGO, None)):
        body, b = wordmark(color)
        save(f"logo/charweave-wordmark-{mode}.svg", body, b)
        out("logo", f"logo/charweave-wordmark-{mode}.svg", f"wordmark-{mode}", f"Wordmark, {mode}", "The word alone: Char is Chartaab's own four letters, the W and the v are threads.", ["logo", "wordmark"], 1600, bg)
    for mode, bg in (("color", None), ("white", NIGHT)):
        body, b = endorsed(mode)
        rel = f"logo/charweave-endorsed{'' if mode == 'color' else '-white'}.svg"
        save(rel, body, b, "CharWeave, a Chartaab product", pad=50)
        out("logo", rel, f"endorsed{'' if mode == 'color' else '-white'}", "With the Chartaab line" + ("" if mode == "color" else ", on dark"),
            "For the sign-in page, the README, the download page and documents.", ["logo", "endorsed"], 1600, bg)
    body, b = clear_space()
    save("logo/charweave-clear-space.svg", body, b, "Clear space", pad=0)
    out("logo", "logo/charweave-clear-space.svg", "clear-space", "Clear space", "Keep one thread's pitch, a quarter of the card, clear on every side.", ["logo", "rules"], 1600, "#FFFFFF")

    for slug, mode, small, name, desc, bg in [
        ("symbol", "color", False, "Symbol", "Plain weave cut to Chartaab's card: four indigo warps, four orange wefts, over and under.", None),
        ("symbol-small", "color", True, "Symbol, small", "Two threads each way, for 32 px and under.", None),
        ("symbol-on-dark", "color", False, "Symbol, on dark", "The same paper card on a dark ground.", NIGHT),
        ("symbol-mono", "mono", False, "Symbol, one colour", "Ink threads; the gaps carry the weave.", None),
        ("symbol-mono-white", "mono-white", False, "Symbol, one colour, white", "White threads for dark grounds.", NIGHT),
        ("symbol-indigo", "indigo", False, "Symbol, indigo", "One colour in the warp's indigo.", None)]:
        write(f"logo/charweave-{slug}.svg", svg(512, 512, symbol(1024, mode, small), "CharWeave", vb="0 0 1024 1024"))
        out("logo", f"logo/charweave-{slug}.svg", slug, name, desc, ["logo", "symbol"], 1024, bg)

    # app and web icons
    write("icons/app/symbol.svg", svg(512, 512, symbol(1024), "CharWeave", vb="0 0 1024 1024"))
    write("icons/app/favicon.svg", svg(32, 32, symbol(1024, small=True), "CharWeave", vb="0 0 1024 1024"))
    write("icons/app/apple-touch-icon.svg", svg(180, 180, tile(180, .7), "CharWeave"))
    write("icons/app/icon-512.svg", svg(512, 512, tile(512, .7), "CharWeave"))
    write("icons/app/maskable-512.svg", svg(512, 512, tile(512, .54), "CharWeave"))
    write("icons/app/favicon-small.svg", svg(16, 16, symbol(1024, small=True), "CharWeave", vb="0 0 1024 1024"))
    for src, png, px in [("icons/app/apple-touch-icon.svg", "icons/app/apple-touch-icon.png", 180), ("icons/app/icon-512.svg", "icons/app/icon-512.png", 512),
                         ("icons/app/icon-512.svg", "icons/app/icon-192.png", 192), ("icons/app/maskable-512.svg", "icons/app/maskable-512.png", 512),
                         ("icons/app/favicon-small.svg", "icons/app/favicon-16.png", 16), ("icons/app/favicon-small.svg", "icons/app/favicon-32.png", 32),
                         ("icons/app/favicon-small.svg", "icons/app/favicon-48.png", 48), ("icons/app/symbol.svg", "icons/app/symbol-256.png", 256)]:
        r.add(src, png, px, None)
    for rel, slug, name, desc in [("icons/app/symbol.svg", "app-symbol", "In-app symbol", "The card the app shows beside its name (public/brand/symbol.svg)."),
                                  ("icons/app/favicon.svg", "favicon-svg", "Favicon, SVG", "Two threads each way, so it reads at 16 px."),
                                  ("icons/app/favicon.ico", "favicon-ico", "Favicon, ICO", "16, 32 and 48 px in one file, for older browsers."),
                                  ("icons/app/apple-touch-icon.png", "apple-touch-icon", "Apple touch icon", "180 px: the paper card on ink."),
                                  ("icons/app/icon-512.png", "pwa-512", "Web app icon, 512", "For the web app manifest."),
                                  ("icons/app/icon-192.png", "pwa-192", "Web app icon, 192", "For the web app manifest."),
                                  ("icons/app/maskable-512.png", "maskable-512", "Maskable icon, 512", "Everything inside the safe zone."),
                                  ("icons/app/site.webmanifest", "webmanifest", "Web app manifest", "Name, colours and icons, for public/.")]:
        m.add("app-icons", rel, slug, name, desc, ["icon"])
    import json
    write("icons/app/site.webmanifest", json.dumps({
        "name": "CharWeave", "short_name": "CharWeave", "description": "Chartaab's self-hosted project and issue tracker.",
        "start_url": "/", "display": "standalone", "background_color": "#ffffff", "theme_color": "#16171b",
        "icons": [{"src": "/brand/icon-192.png", "sizes": "192x192", "type": "image/png"},
                  {"src": "/brand/icon-512.png", "sizes": "512x512", "type": "image/png"},
                  {"src": "/brand/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}]}, indent=2) + "\n")
    m.save()
    r.save()


def pack_ico():
    """favicon.ico from the rendered 16/32/48 PNGs (run after render.mjs)."""
    from PIL import Image
    from cw import ROOT
    big = Image.open(ROOT / "icons/app/favicon-48.png").convert("RGBA")
    imgs = [Image.open(ROOT / f"icons/app/favicon-{px}.png").convert("RGBA") for px in (16, 32)]
    big.save(ROOT / "icons/app/favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)], append_images=imgs)
    print("icons/app/favicon.ico")


if __name__ == "__main__":
    import sys
    pack_ico() if sys.argv[1:] == ["ico"] else main()
