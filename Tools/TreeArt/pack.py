#!/usr/bin/env python3
"""Trims what grow.py rendered and writes it where the web client looks for it.

    python3 Tools/TreeArt/pack.py RENDERS [Client.Web/wwwroot/trees]
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image


def trim(image, threshold):
    ys, xs = np.nonzero(np.array(image)[..., 3] > threshold)
    box = (max(0, int(xs.min()) - 4), max(0, int(ys.min()) - 4), int(xs.max()) + 5, int(ys.max()) + 5)
    return image.crop(box), box


def main():
    source = Path(sys.argv[1])
    out = Path(sys.argv[2] if len(sys.argv) > 2 else Path(__file__).parents[2] / "Client.Web/wwwroot/trees")
    out.mkdir(parents=True, exist_ok=True)
    trees = {}
    for name, place in sorted(json.loads((source / "trees.json").read_text()).items()):
        tree, box = trim(Image.open(source / f"{name}.png").convert("RGBA"), 6)
        tree.save(out / f"{name}.webp", quality=88, alpha_quality=95, method=6)
        shade, under = trim(Image.open(source / f"{name}-shadow.png").convert("RGBA"), 10)
        # A shadow has no detail to lose, so it is kept at the game's own size.
        shade = shade.resize((round(shade.width / 2), round(shade.height / 2)), Image.LANCZOS)
        shade.save(out / f"{name}-shadow.webp", quality=70, alpha_quality=70, method=6)
        # Everything in the game's pixels, measured from the foot of the trunk.
        def rect(b):
            return [(b[0] - place["footX"]) / 2, (b[1] - place["footY"]) / 2, (b[2] - b[0]) / 2, (b[3] - b[1]) / 2]
        trees[name] = {"tree": rect(box), "shadow": rect(under)}
    (out / "trees.json").write_text(json.dumps(trees, indent=1) + "\n")


main()
