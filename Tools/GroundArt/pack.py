"""Turns the grass picture and three photographs into what the ground shader lays over the old tiles.

    python3 Tools/GroundArt/pack.py GRASS.png PHOTOS Client.Web/wwwroot/ground

PHOTOS holds gravelly_sand.jpg, brown_mud_dry.jpg and rock_08.jpg: the 1k "diff" pictures of those
names from polyhaven.com, which are in the public domain (CC0). Each result holds no colour of its own but how
much lighter or darker, and redder or greener, every spot is than its surroundings, a third of the
range being "the same". The shader multiplies the old tiles' colour by it.
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image


def surroundings(a, part):
    """The picture blurred over a part of its width, as if it went on beyond its edges."""
    y, x = np.fft.fftfreq(a.shape[0])[:, None] * a.shape[0], np.fft.fftfreq(a.shape[1])[None] * a.shape[1]
    keep = np.exp(-2 * (np.pi * part) ** 2 * (x * x + y * y))
    return np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * keep[..., None], axes=(0, 1)).real


def pack(source, target, colour, force, part=0.06):
    a = np.asarray(Image.open(source).convert("RGB")).astype(float) + 2
    grey = a.mean(2, keepdims=True).repeat(3, 2)
    ratio = (grey / surroundings(grey, part)) * (a / grey / surroundings(a / grey, part)) ** colour
    ratio = np.maximum(1 + (ratio - 1) * force, 0)
    ratio /= ratio.mean((0, 1))
    Image.fromarray(np.clip(ratio * 85 + 0.5, 0, 255).astype(np.uint8)).save(target, quality=86, method=6)
    print(target.name, a.shape, f"spread {ratio.std():.2f}", target.stat().st_size // 1024, "KB")


grass, photos, out = map(Path, sys.argv[1:4])
out.mkdir(parents=True, exist_ok=True)
pack(grass, out / "grass.webp", 0.6, 1.0, 0.1)
pack(photos / "gravelly_sand.jpg", out / "sand.webp", 0.5, 1.0)
pack(photos / "brown_mud_dry.jpg", out / "earth.webp", 0.5, 0.9)
pack(photos / "rock_08.jpg", out / "stone.webp", 0.4, 1.3)
