"""What every CharWeave generator shares: colour, type, files.

The idea, "Warp and weft": four indigo warps and four orange wefts, woven plain (char is four). The board is the loom:
its columns are the warp that stays put, and every issue is a weft carried across, one pass at a time. The Jacquard
loom wove from punched cards, the ancestors of Chartaab's card, so the cloth is cut to Chartaab's card.
"""
from __future__ import annotations

import json
import pathlib

from pen import n  # noqa: F401

HERE = pathlib.Path(__file__).parent
ROOT = HERE.parent
REPO = ROOT.parent / "repo"
# Chartaab's own kit, wherever this product's folder sits under Projects
CHARTAAB = next((p / "Chartaab" / "brand" for p in ROOT.parents if (p / "Chartaab" / "brand").is_dir()), ROOT.parent.parent / "Chartaab" / "brand")

# ---------------------------------------------------------------- colour
INDIGO = "#2A3A8C"        # the warp: the accent, New issue, in progress. White on it.
INDIGO_DEEP = "#1F2B6B"   # pressed and hovered indigo
INDIGO_SOFT = "#E8EAF5"   # selected rows, quiet indigo fills
INDIGO_LIGHT = "#A3AEF5"  # the warp on dark grounds; ink on it
WEFT = "#FF5B23"          # the weft: Chartaab's orange. In the mark, and for the one thread that moved.
WEFT_INK = "#B83A0C"      # orange as text on white
WEFT_LIGHT = "#FF8A5E"    # orange on dark
SAFFRON = "#E3A42B"       # the Review thread
GREEN = "#1E9E5A"         # the Done thread
INK = "#16171B"
PAPER = "#FFFFFF"
RAISED = "#F4F4F6"
LINE = "#E4E4E8"
MUTED = "#62646C"
FAINT = "#B8BAC1"         # the To do thread; never text
NIGHT = "#121316"         # the dark canvas (tests/design.spec.ts expects it exactly)
NIGHT_SURFACE = "#1B1C20"
NIGHT_RAISED = "#24262B"

DISPLAY = "IBM Plex Sans"
UI = "IBM Plex Sans"
MONO = "IBM Plex Mono"
NAME = "CharWeave"
ENDORSE = "A Chartaab product"


def svg(w, h, body, title, vb=None, defs="", extra=""):
    vb = vb or f"0 0 {n(w)} {n(h)}"
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="{n(w)}" height="{n(h)}" role="img" aria-label="{title}"{extra}>'
            f"<title>{title}</title>{'<defs>' + defs + '</defs>' if defs else ''}{body}</svg>\n")


def write(rel, content):
    p = ROOT / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(content, bytes):
        p.write_bytes(content)
    else:
        p.write_text(content, encoding="utf-8", newline="\n")
    return p


class Manifest:
    def __init__(self, name):
        self.name, self.items = name, []

    def add(self, collection, file, slug, name, description="", tags=()):
        self.items.append(dict(collection=collection, file=file, slug=slug, name=name, description=description, tags=list(tags)))

    def save(self):
        write(f"build/manifest/{self.name}.json", json.dumps(self.items, indent=1, ensure_ascii=False))
        print(f"{self.name}: {len(self.items)} assets")


class Renders:
    def __init__(self, name):
        self.name, self.jobs = name, []

    def add(self, svg_rel, png_rel, width, background=None):
        self.jobs.append(dict(svg=svg_rel, png=png_rel, width=width, background=background))

    def save(self):
        write(f"build/jobs/{self.name}.json", json.dumps(self.jobs, indent=0))
