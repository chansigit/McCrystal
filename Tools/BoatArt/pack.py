#!/usr/bin/env python3
"""Puts what boat.py rendered on sheets for the web client, eight headings to a row.

    python3 Tools/BoatArt/pack.py RENDERS [Client.Web/wwwroot/boat]
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

PIXELS, ABOVE, BELOW, SIDE = 144, 5.75, 3.25, 2.75   # as in boat.py
SHARP, SOFT = 96, 48                                 # pixels to a cell across: the boat, and its reflection
ACROSS = 8


def scaled(image, size):
    """Shrinks with the colours weighed by alpha, so that no dark rim is left."""
    a = np.asarray(image).astype(np.float32)
    a[..., :3] *= a[..., 3:] / 255
    planes = [np.asarray(Image.fromarray(a[..., i]).resize(size, Image.LANCZOS)) for i in range(4)]
    alpha = np.clip(planes[3], 0, 255)
    colour = np.stack(planes[:3], -1) * 255 / np.maximum(alpha, 1)[..., None]
    return np.concatenate([np.clip(colour, 0, 255), alpha[..., None]], -1)


def main():
    source = Path(sys.argv[1])
    out = Path(sys.argv[2] if len(sys.argv) > 2 else Path(__file__).parents[2] / "Client.Web/wwwroot/boat")
    out.mkdir(parents=True, exist_ok=True)
    count = len(list(source.glob("[0-9][0-9].png")))
    for name, pixels in (("boat", SHARP), ("front", SHARP), ("mirror", SOFT)):
        sheet = None
        for n in range(count):
            whole = Image.open(source / f"{n:02}.png").convert("RGBA")
            size = tuple(round(s * pixels / PIXELS) for s in whole.size)
            picture = scaled(Image.open(source / f"{n:02}-mirror.png").convert("RGBA") if name == "mirror" else whole, size)
            if name == "front":
                mask = Image.open(source / f"{n:02}-front.png").convert("L").resize(size, Image.LANCZOS)
                picture[..., 3] *= np.asarray(mask).astype(np.float32) / 255
            if name == "mirror":     # it ends at the edge of the picture, so it fades towards it
                fade = np.clip((size[1] - np.arange(size[1])) / (size[1] * 0.16), 0, 1)
                picture[..., 3] *= fade[:, None]
            if name != "mirror":     # a little more light and dark, and warmth, as the game's own art has
                grey = picture[..., :3].mean(-1, keepdims=True)
                picture[..., :3] = np.clip(grey + (picture[..., :3] - grey) * 1.22, 0, 255)
                part = picture[..., :3] / 255
                picture[..., :3] = 255 * np.clip(part + 0.42 * (part - 0.40) * part * (1.6 - part), 0, 1)
            picture[picture[..., 3] < 1] = 0
            if sheet is None:
                sheet = Image.new("RGBA", (size[0] * ACROSS, size[1] * -(-count // ACROSS)))
            sheet.paste(Image.fromarray((picture + 0.5).clip(0, 255).astype(np.uint8), "RGBA"),
                        (n % ACROSS * size[0], n // ACROSS * size[1]))
        file = out / f"{name}.webp"
        sheet.save(file, quality=88, alpha_quality=92, method=6)
        print(file.name, sheet.size, file.stat().st_size // 1024, "KB")
    (out / "boat.json").write_text(json.dumps({"headings": count, "across": ACROSS,
        "x": -SIDE * 48, "y": -ABOVE * 32, "width": 2 * SIDE * 48, "height": (ABOVE + BELOW) * 32}) + "\n")


if __name__ == "__main__":
    main()
