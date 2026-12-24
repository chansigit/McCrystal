#!/usr/bin/env python3
"""Trims what grow.py rendered and writes it where the web client looks for it.

    python3 Tools/TreeArt/pack.py RENDERS [Client.Web/wwwroot/trees]
"""

import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image


GRAIN = 3  # pixels here to one of the game's: PIXELS in grow.py over 48


def trim(image, threshold):
    ys, xs = np.nonzero(np.array(image)[..., 3] > threshold)
    box = (max(0, int(xs.min()) - 4), max(0, int(ys.min()) - 4), int(xs.max()) + 5, int(ys.max()) + 5)
    return image.crop(box), box


def crisp(image):
    """Lifts each leaf off the ones behind it, as the game's own hard-edged art does.

    Colours are weighed by alpha, so the nothing around the tree does not count as black."""
    a = np.asarray(image).astype(np.float32) / 255
    alpha, colour = a[..., 3:], a[..., :3]

    def blur(plane, radius):
        reach = math.ceil(radius * 3)
        bell = np.exp(-0.5 * (np.arange(-reach, reach + 1) / radius) ** 2)
        for axis in (0, 1):
            plane = np.apply_along_axis(np.convolve, axis, plane, bell / bell.sum(), "same")
        return plane

    out = colour
    for radius, amount in ((1.0, 0.7), (4.5, 0.55)):
        weight = np.maximum(blur(alpha[..., 0], radius), 1e-3)[..., None]
        mean = np.stack([blur((colour * alpha)[..., i], radius) for i in range(3)], -1) / weight
        # By brightness alone: channel by channel it would shift the greens.
        out = out + amount * (colour - mean).mean(-1, keepdims=True)
    out = np.clip(out, 0, 1) * 255 + 0.5
    return Image.fromarray(np.concatenate([out, alpha * 255], -1).astype(np.uint8), "RGBA")


def main():
    source = Path(sys.argv[1])
    out = Path(sys.argv[2] if len(sys.argv) > 2 else Path(__file__).parents[2] / "Client.Web/wwwroot/trees")
    out.mkdir(parents=True, exist_ok=True)
    trees = {}
    for name, place in sorted(json.loads((source / "trees.json").read_text()).items()):
        tree, box = trim(Image.open(source / f"{name}.png").convert("RGBA"), 6)
        tree = crisp(tree)
        tree.save(out / f"{name}.webp", quality=92, alpha_quality=95, method=6)
        shade, under = trim(Image.open(source / f"{name}-shadow.png").convert("RGBA"), 10)
        # A shadow has no detail to lose, so it is kept at the game's own size.
        shade = shade.resize((round(shade.width / GRAIN), round(shade.height / GRAIN)), Image.LANCZOS)
        shade.save(out / f"{name}-shadow.webp", quality=70, alpha_quality=70, method=6)
        # Everything in the game's pixels, measured from the foot of the trunk.
        def rect(b):
            return [(b[0] - place["footX"]) / GRAIN, (b[1] - place["footY"]) / GRAIN, (b[2] - b[0]) / GRAIN, (b[3] - b[1]) / GRAIN]
        trees[name] = {"tree": rect(box), "shadow": rect(under)}
    (out / "trees.json").write_text(json.dumps(trees, indent=1) + "\n")


main()
