#!/usr/bin/env python3
"""Puts what rail.py rendered into the web client, and paints the bed of the track.

    python3 Tools/RailArt/pack.py RENDERS [Client.Web/wwwroot/rail]
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parents[1] / "BoatArt"))
from pack import scaled

PIXELS, SHARP, ACROSS, PHASES = 144, 96, 4, 6
SIDE, ABOVE, BELOW = 1.75, 3.7, 1.6      # as in rail.py


def warm(picture, power=1.15):
    grey = picture[..., :3].mean(-1, keepdims=True)
    picture[..., :3] = np.clip(grey + (picture[..., :3] - grey) * power, 0, 255)
    part = picture[..., :3] / 255
    picture[..., :3] = 255 * np.clip(part + 0.42 * (part - 0.42) * part * (1.6 - part), 0, 1) * 0.86
    picture[picture[..., 3] < 1] = 0
    return picture


def save(picture, file):
    Image.fromarray((picture + 0.5).clip(0, 255).astype(np.uint8), "RGBA").save(file, quality=88, alpha_quality=92, method=6)
    print(file.name, picture.shape[1], picture.shape[0], file.stat().st_size // 1024, "KB")


def bed(size):
    """Two cells of trodden stones that melt into the ground on both sides, and meet at their ends."""
    dice = np.random.default_rng(5)
    y, x = np.mgrid[0:size, 0:size]
    out = np.zeros((size, size, 4), np.float32)
    out[..., :3] = (74, 62, 47)
    soft = sum(np.sin(x * k * 2 * np.pi / size + p) * a for k, a, p in ((1, .03, 1), (3, .025, 2), (7, .02, 5), (13, .012, 3)))
    away = np.abs(y / size - 0.5) * 2
    out[..., 3] = 165 * np.clip((0.86 + soft - away) / 0.30, 0, 1)
    for _ in range(2600):
        r = dice.uniform(1.6, 4.4)
        cx, cy = dice.uniform(0, size), size / 2 + dice.normal(0, 0.25) * size
        off = abs(cy / size - 0.5) * 2
        if off > 0.86 or cy < 6 or cy > size - 6: continue
        tone = dice.uniform(70, 142) * np.array((1.0, 0.92, 0.80))
        flat, turn = dice.uniform(0.6, 1), dice.uniform(0, np.pi)
        for wrap in (-size, 0, size):
            x0, x1 = int(max(0, cx + wrap - 7)), int(min(size, cx + wrap + 8))
            if x0 >= x1: continue
            y0, y1 = int(max(0, cy - 7)), int(min(size, cy + 8))
            dx, dy = x[y0:y1, x0:x1] - cx - wrap, y[y0:y1, x0:x1] - cy
            u, v = dx * np.cos(turn) + dy * np.sin(turn), (dy * np.cos(turn) - dx * np.sin(turn)) / flat
            far = np.hypot(u, v) / r
            part = np.clip((1.12 - far) * r * 0.8, 0, 1)[..., None]
            light = (1 - 0.30 * (dx + dy) / r).clip(0.55, 1.35)[..., None]
            place = out[y0:y1, x0:x1]
            place[..., :3] = place[..., :3] * (1 - part) + tone * light * part
            place[..., 3:] = np.maximum(place[..., 3:], part * 255)
    return out


def main():
    source = Path(sys.argv[1])
    out = Path(sys.argv[2] if len(sys.argv) > 2 else Path(__file__).parents[2] / "Client.Web/wwwroot/rail")
    out.mkdir(parents=True, exist_ok=True)
    count = len(list(source.glob("[0-9][0-9].png")))
    for name in ("cart", "front"):
        sheet = None
        for n in range(count):
            whole = Image.open(source / f"{n:02}.png").convert("RGBA")
            size = tuple(round(s * SHARP / PIXELS) for s in whole.size)
            picture = warm(scaled(whole, size))
            if name == "front":
                mask = Image.open(source / f"{n:02}-front.png").convert("L").resize(size, Image.LANCZOS)
                picture[..., 3] *= np.asarray(mask).astype(np.float32) / 255
            if sheet is None: sheet = np.zeros((size[1] * -(-count // ACROSS), size[0] * ACROSS, 4), np.float32)
            top, left = n // ACROSS * size[1], n % ACROSS * size[0]
            sheet[top:top + size[1], left:left + size[0]] = picture
        save(sheet, out / f"{name}.webp")

    # The wheels, one heading to a row: only as much of the height as they take.
    turns = [[warm(scaled(Image.open(source / f"{n:02}-w{k}.png").convert("RGBA"), size)) for k in range(PHASES)] for n in range(count)]
    rows = np.flatnonzero(np.max([t[..., 3].max(1) for row in turns for t in row], 0) > 1)
    first, last = rows[0] // 2 * 2, -(-(rows[-1] + 1) // 2) * 2
    save(np.concatenate([np.concatenate([t[first:last] for t in turns[n] + turns[n + count // 2]], 1) for n in range(count // 2)]), out / "wheels.webp")

    size = 256
    track = warm(scaled(Image.open(source / "track.png").convert("RGBA"), (size, size)), 1.05)
    ground, part = bed(size), track[..., 3:] / 255
    # The sleepers sit in the stones: their edges are a little dark.
    shade = np.asarray(Image.fromarray(track[..., 3]).resize((size // 8, size // 8), Image.BOX).resize((size, size), Image.BICUBIC))[..., None] / 255
    ground[..., :3] *= 1 - 0.30 * shade.clip(0, 1)
    whole = np.concatenate([ground[..., :3] * (1 - part) + track[..., :3] * part, np.maximum(ground[..., 3:], track[..., 3:])], -1)
    save(whole, out / "track.webp")
    deck = Image.open(source / "bridge.png").convert("RGBA")
    save(warm(scaled(deck, tuple(round(s * SHARP / PIXELS) for s in deck.size))), out / "bridge.webp")
    (out / "rail.json").write_text(json.dumps({"headings": count, "across": ACROSS,
        "cart": {"x": -SIDE * 48, "y": -ABOVE * 32, "width": 2 * SIDE * 48, "height": (ABOVE + BELOW) * 32},
        "wheels": {"phases": PHASES, "across": 2 * PHASES, "y": int(first) * 48 / SHARP - ABOVE * 32, "height": int(last - first) * 48 / SHARP},
        "bridge": {"y": -2.0 * 32, "width": 96, "height": 6.0 * 32}}) + "\n")


if __name__ == "__main__":
    main()
