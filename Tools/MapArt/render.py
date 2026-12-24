#!/usr/bin/env python3
"""Draws each map of a pack from its own cells, for the radar and the large map.

    python3 Tools/MapArt/render.py Packs/mir-176/Maps Build/Client/Debug/Data/Map/WemadeMir2 OUT [map ...]

The client's own pictures (mmap.Lib) come from another edition of the game, and many were made
from other maps. A picture here has 1.5 x 1 pixels to a cell, as those do, or more on a small map.
"""

import struct
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parents[1] / "SpriteHD"))
from mirlib import Library

CW, CH = 6, 4  # pixels to a cell while drawing: an eighth of the game's 48 x 32
LARGEST = 1500  # pixels, the longer side of a finished picture
libraries, sprites = {}, {}


def sprite(art, name, index):
    """A picture at an eighth of its size, colours multiplied by alpha, or None."""
    key = (name, index)
    if key not in sprites:
        sprites[key] = None
        if name not in libraries:
            path = art / f"{name}.Lib"
            libraries[name] = Library(path) if path.exists() else None
        library = libraries[name]
        try:
            picture = library.rgba(index) if library else None
        except (IndexError, ValueError, AttributeError):
            picture = None
        if picture is not None and picture.shape[0] >= 8 and picture.shape[1] >= 8:
            h, w = -(-picture.shape[0] // 8) * 8, -(-picture.shape[1] // 8) * 8
            full = np.zeros((h, w, 4), np.float32)
            full[h - picture.shape[0]:, :picture.shape[1]] = picture    # they stand on their bottom edge
            alpha = full[..., 3:] / 255
            full = np.concatenate([full[..., :3] * alpha, alpha], 2)
            small = full.reshape(h // 8, 8, w // 8, 8, 4).mean((1, 3))
            sprites[key] = small if small[..., 3].any() else None
    return sprites[key]


def put(canvas, picture, x, bottom):
    h, w = picture.shape[:2]
    top = bottom - h
    y0, x1, y1 = max(0, top), min(canvas.shape[1], x + w), min(canvas.shape[0], bottom)
    if y0 >= y1 or x >= x1:
        return
    part = picture[y0 - top:y1 - top, :x1 - x]
    place = canvas[y0:y1, x:x1]
    place *= 1 - part[..., 3:]
    place += part[..., :3]


def cells_of(path):
    data = path.read_bytes()
    w, h = struct.unpack("<HH", data[:4])
    size = (len(data) - 52) // max(1, w * h)
    if size not in (12, 14):
        return None
    return np.frombuffer(data, np.uint8, offset=52, count=w * h * size).reshape(w, h, size).astype(int)


def render(job):
    path, art, out = job
    cells = cells_of(path)
    if cells is None:
        return path.stem, None
    w, h = cells.shape[:2]
    word = lambda i: (cells[..., i] | cells[..., i + 1] << 8) & 0x7fff
    back, middle, front, file = word(0), word(2), word(4), cells[..., 10]
    glow = cells[..., 8] & 0x80 > 0                              # light laid over the scene
    canvas = np.zeros((h * CH, w * CW, 3), np.float32)
    for x, y in np.argwhere(back[::2, ::2] > 0) * 2:
        picture = sprite(art, "Tiles", back[x, y] - 1)
        if picture is not None:
            put(canvas, picture, x * CW, y * CH + picture.shape[0])
    for y, x in np.argwhere(((middle > 0) | (front > 0)).T):      # row by row, as the game stacks them
        for index, name in ((middle[x, y], "Smtiles"), (front[x, y], f"Objects{file[x, y] + 1 if file[x, y] else ''}")):
            if index and not (name != "Smtiles" and glow[x, y]):
                picture = sprite(art, name, index - 1)
                if picture is not None:
                    put(canvas, picture, x * CW, (y + 1) * CH)
    scale = min(1.0, max(0.25, 400 / max(w * 6, h * 4)), LARGEST / (w * 6))
    image = Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8))
    image = image.resize((max(1, round(w * 6 * scale)), max(1, round(h * 4 * scale))), Image.LANCZOS)
    image.save(out / f"{path.stem}.webp", quality=80, method=4)
    return path.stem, (w, h, image.size)


def main():
    maps, art, out = map(Path, sys.argv[1:4])
    out.mkdir(parents=True, exist_ok=True)
    paths = [p for p in maps.glob("*.map") if not sys.argv[4:] or p.stem in sys.argv[4:]]
    paths.sort(key=lambda p: -p.stat().st_size)
    with ProcessPoolExecutor(6) as pool:
        done = dict(pool.map(render, [(p, art, out) for p in paths], chunksize=1))
    print(f"{sum(v is not None for v in done.values())} maps drawn; not read: {[k for k, v in done.items() if v is None]}")


if __name__ == "__main__":
    main()
