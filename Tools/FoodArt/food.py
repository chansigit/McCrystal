"""Pictures of the roast meats, the white deer's meat, the better wood and the spices, for the web client.

    python3 Tools/FoodArt/food.py [--data Build/Client/Debug/Data]

1.76 has pictures of raw meat only. These are its own chicken and haunch turned over a fire, and a
rack of ribs drawn from nothing, at the size of the game's item pictures.
Written to Client.Web/wwwroot/food; src/item-icon.js says which item has which.
"""
import argparse
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "Tools/SpriteHD"))
from mirlib import Library  # noqa: E402

ROAST = [(0, (30, 12, 6)), (0.3, (98, 42, 14)), (0.6, (176, 88, 26)), (0.85, (232, 158, 62)), (1, (255, 226, 150))]
CRISP = [(0, (38, 14, 4)), (0.3, (128, 54, 10)), (0.6, (218, 118, 22)), (0.85, (255, 190, 72)), (1, (255, 244, 190))]


def ramp(light, stops):
    at = [s[0] for s in stops]
    return np.stack([np.interp(light, at, [s[1][c] for s in stops]) for c in range(3)], -1)


def roasted(rgba, stops, marks):
    """The same shape in the colours of a roast, with the marks of the grill across it."""
    a = np.asarray(rgba).astype(float)
    light = a[..., :3] @ (0.3, 0.59, 0.11)
    inside = a[..., 3] > 0
    low, high = np.percentile(light[inside], (3, 98))
    light = np.clip((light - low) / (high - low), 0, 1)
    y, x = np.mgrid[: a.shape[0], : a.shape[1]]
    light = np.where((x + y * 2) % marks < 2, light * 0.45, light) if marks else light
    return Image.fromarray(np.dstack([ramp(light, stops), a[..., 3]]).astype(np.uint8), "RGBA")


def pale(rgba):
    """The haunch in the white deer's coat: the hide turns silver, the cut stays red."""
    a = np.asarray(rgba).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    hide = np.clip(1.6 - (r - g) / 40, 0, 1)[..., None]
    light = np.clip((a[..., :3] @ (0.3, 0.59, 0.11)) * 1.45 + 14, 0, 255)
    silver = np.stack([light * 0.95, light * 0.98, np.clip(light * 1.06, 0, 255)], -1)
    return Image.fromarray(np.dstack([a[..., :3] * (1 - hide) + silver * hide, a[..., 3]]).astype(np.uint8), "RGBA")


def on_a_stick(food):
    out = Image.new("RGBA", (36, 32))
    big = Image.new("RGBA", (36 * 4, 32 * 4))
    d = ImageDraw.Draw(big)
    d.line((6, 120, 138, 8), fill=(40, 22, 10, 255), width=13)
    d.line((6, 119, 138, 7), fill=(178, 128, 70, 255), width=6)
    out.alpha_composite(big.resize(out.size, Image.LANCZOS))
    out.alpha_composite(food, ((36 - food.width) // 2, (32 - food.height) // 2))
    return out


def ribs(stops):
    """Four ribs in a rack, the bones standing out of the meat."""
    k = 8
    body = Image.new("L", (36 * k, 32 * k))
    d = ImageDraw.Draw(body)
    d.polygon([(int(x * k), int(y * k)) for x, y in ((2, 19), (5, 14), (13, 11), (24, 9), (32, 11), (34, 17), (32, 24), (24, 28), (11, 29), (4, 26))], fill=255)
    body = body.filter(ImageFilter.GaussianBlur(k)).point(lambda v: 255 if v > 127 else 0)
    shape = np.asarray(body) > 0
    y, x = np.mgrid[: 32 * k, : 36 * k] / k
    light = 0.62 - (y - 18) * 0.03 + 0.2 * np.cos((x - 6 + y * 0.12) / 7.2 * 2 * np.pi)
    light += np.random.default_rng(3).normal(0, 0.05, (32, 36)).repeat(k, 0).repeat(k, 1)
    light = np.where(y > 24.5 - np.abs(x - 18) * 0.08, light * 0.55, light)  # the underside
    light = np.where((x * 1.0 + y * 1.4) % 6.5 < 1.1, light * 0.5, light)
    meat = Image.fromarray(np.dstack([ramp(np.clip(light, 0, 1), stops), shape * 255]).astype(np.uint8), "RGBA")
    out = Image.new("RGBA", meat.size)
    d = ImageDraw.Draw(out)
    for n in range(4):
        foot, top = (7 + n * 7.2, 17), (9.5 + n * 7.2, 3.2 + abs(n - 1.5) * 0.7)
        for width, colour in ((4.4, (44, 30, 20)), (2.8, (226, 210, 176)), (1.1, (255, 248, 226))):
            d.line([(foot[0] * k, foot[1] * k), (top[0] * k, top[1] * k)], fill=colour, width=int(width * k))
            r = width * k * 0.62
            d.ellipse((top[0] * k - r, top[1] * k - r, top[0] * k + r, top[1] * k + r), fill=colour)
    edge = body.filter(ImageFilter.MaxFilter(9))
    out.paste((34, 14, 6), (0, 0), edge)
    out.alpha_composite(meat)
    return out.resize((36, 32), Image.LANCZOS)


def timber(plank, dark, light, ripe=None):
    """Three sticks of the game's plank in the colours of another wood; fruit wood keeps a fruit."""
    a = np.asarray(plank).astype(float)
    tone = np.clip((a[..., :3] @ (0.3, 0.59, 0.11)) / 190, 0, 1)
    stick = Image.fromarray(np.dstack([ramp(tone, [(0, (18, 8, 5)), (0.45, dark), (1, light)]), a[..., 3]]).astype(np.uint8), "RGBA")
    out = Image.new("RGBA", (36, 32))
    small = stick.resize((27, 25), Image.LANCZOS)
    for at in ((9, 0), (4, 3), (0, 7)):
        out.alpha_composite(small, at)
    if ripe:
        big = Image.new("RGBA", (36 * 4, 32 * 4))
        d = ImageDraw.Draw(big)
        for x, y in ((92, 84), (112, 96)):
            d.ellipse((x - 13, y - 13, x + 13, y + 13), fill=(*ripe, 255), outline=(60, 10, 6, 255), width=3)
            d.ellipse((x - 7, y - 8, x - 1, y - 2), fill=(255, 220, 200, 255))
        d.ellipse((94, 60, 120, 74), fill=(56, 120, 40, 255), outline=(18, 46, 14, 255), width=2)
        out.alpha_composite(big.resize(out.size, Image.LANCZOS))
    return out


def pouch(cloth, heap, grains, seed):
    """An open cloth bag of something; grains are the shapes on top: dot, pod, leaf, thread or none."""
    k = 8
    big = Image.new("RGBA", (34 * k, 32 * k))
    d = ImageDraw.Draw(big)
    dice = np.random.default_rng(seed)
    ink = (26, 16, 10, 255)
    at = lambda *p: [v * k for v in p]  # noqa: E731
    shade = lambda c, f: tuple(int(min(255, v * f)) for v in c) + (255,)  # noqa: E731
    d.polygon(at(6, 14, 3, 24, 7, 30, 27, 30, 31, 24, 28, 14), fill=ink)
    d.ellipse(at(3, 18, 31, 31), fill=ink)
    d.polygon(at(7, 15, 4.5, 24, 8, 29, 26, 29, 29.5, 24, 27, 15), fill=shade(cloth, 0.72))
    d.ellipse(at(4.5, 19, 29.5, 30), fill=shade(cloth, 0.72))
    d.polygon(at(8, 15, 6.5, 24, 9, 28, 17, 28.6, 17, 15), fill=shade(cloth, 1.0))
    for x in (11, 17, 22.5):
        d.line(at(x, 18, x - (17 - x) * 0.12, 27), fill=shade(cloth, 0.55), width=k // 2)
    d.ellipse(at(4.5, 8.5, 29.5, 19), fill=ink)
    d.ellipse(at(5.3, 9.3, 28.7, 18.2), fill=shade(cloth, 1.2))
    d.ellipse(at(7, 6.5, 27, 17), fill=shade(heap, 0.6))
    d.ellipse(at(7.6, 5.4, 26.4, 15.4), fill=shade(heap, 1.0))
    d.ellipse(at(9.5, 5.8, 20, 11.5), fill=shade(heap, 1.22))
    spots = [(17 + math.cos(a) * r * 8.2, 10.6 + math.sin(a) * r * 4.3) for a, r in zip(dice.uniform(0, 6.28, 60), np.sqrt(dice.uniform(0, 1, 60)))]
    spots.sort(key=lambda p: p[1])
    for n, (x, y) in enumerate(spots):
        c = shade(heap, dice.uniform(0.55, 1.5))
        if grains == "dot":
            d.ellipse(at(x - 1.1, y - 1.1, x + 1.1, y + 1.1), fill=c, outline=ink, width=2)
        elif grains == "thread" or grains == "seed":
            w = 2.4 if grains == "thread" else 1.3
            d.line(at(x - w, y + 0.8, x + w, y - dice.uniform(-1, 1.2)), fill=c, width=int(k * 0.6))
        elif grains == "salt" and n % 2:
            d.rectangle(at(x - 0.7, y - 0.7, x + 0.7, y + 0.7), fill=shade(heap, dice.uniform(0.85, 1.3)))
        elif grains == "pod" and n % 6 == 0:
            d.line(at(x - 3.4, y + 1.4, x, y - 0.8, x + 3.4, y - 1.6), fill=ink, width=int(k * 2.9), joint="curve")
            d.line(at(x - 3.2, y + 1.3, x, y - 0.8, x + 3.2, y - 1.5), fill=shade((222, 40, 24), dice.uniform(0.8, 1.15)), width=int(k * 2.0), joint="curve")
            d.line(at(x + 3.2, y - 1.5, x + 4.8, y - 2.8), fill=(70, 130, 40, 255), width=int(k * 0.9))
        elif grains == "leaf" and n % 5 == 0:
            d.polygon(at(x - 3.6, y + 0.6, x - 1, y - 2.1, x + 3.6, y - 1.0, x + 0.8, y + 1.7), fill=shade(heap, dice.uniform(0.7, 1.35)), outline=(16, 40, 18, 255), width=3)
            d.line(at(x - 3, y + 0.4, x + 3, y - 0.8), fill=(190, 230, 180, 255), width=2)
    return big.resize((34, 32), Image.LANCZOS)


def farm_tool(rake):
    """A wooden shaft with an iron head: three hooks, or the bar of a rake with its teeth."""
    k = 8
    big = Image.new("RGBA", (36 * k, 32 * k))
    d = ImageDraw.Draw(big)
    ink, iron, shine = (20, 14, 12, 255), (120, 122, 130, 255), (206, 210, 218, 255)

    def line(points, width, colour):
        d.line([v * k for p in points for v in p], fill=colour, width=int(width * k), joint="curve")
        for x, y in (points[0], points[-1]):
            r = width / 2
            d.ellipse([(x - r) * k, (y - r) * k, (x + r) * k, (y + r) * k], fill=colour)

    shaft = [(4, 28), (24, 9)]
    line(shaft, 4.4, ink)
    line(shaft, 2.8, (112, 70, 36, 255))
    line([(4.4, 27), (23.4, 8.8)], 0.9, (176, 120, 66, 255))
    if rake:
        bar = [(16.5, 4), (31, 17.5)]
        teeth = [[(16.5 + t * 14.5, 4 + t * 13.5), (20 + t * 14.5 - 8.5, 4 + t * 13.5 + 5.5)] for t in (0, .25, .5, .75, 1)]
        parts = teeth + [bar]
    else:
        parts = [[(24, 9), (30, 3), (34, 5), (33, 10), (29.5, 11.5)], [(24, 9), (20, 3.4), (14.5, 3), (12.5, 7), (15, 10)],
                 [(24, 9), (30, 14), (30.5, 20), (26.5, 22.5), (23, 20)]]
    for part in parts:
        line(part, 3.6, ink)
    for part in parts:
        line(part, 2.0, iron)
        line([(x - 0.3, y - 0.4) for x, y in part], 0.7, shine)
    return big.resize((36, 32), Image.LANCZOS)


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--data", type=Path, default=ROOT / "Build/Client/Debug/Data")
    items = Library(str(args.parse_args().data / "Items.Lib"))
    chicken, haunch, plank = (Image.fromarray(np.asarray(items.rgba(i)), "RGBA") for i in (13, 1, 368))
    out = ROOT / "Client.Web/wwwroot/food"
    out.mkdir(exist_ok=True)
    pictures = {
        "chicken": on_a_stick(roasted(chicken, CRISP, 0)), "meat": roasted(haunch, ROAST, 9),
        "white-deer-raw": pale(haunch), "white-deer": ribs(CRISP),
        "hardwood": timber(plank, (74, 34, 22), (168, 92, 58)), "fruitwood": timber(plank, (120, 52, 26), (236, 150, 84), (206, 40, 28)),
        "hook": farm_tool(False), "rake": farm_tool(True),
        "salt": pouch((150, 128, 96), (222, 222, 226), "salt", 1), "chili": pouch((150, 128, 96), (170, 30, 18), "pod", 2),
        "mint": pouch((150, 128, 96), (62, 142, 62), "leaf", 3), "pepper": pouch((150, 128, 96), (132, 52, 36), "dot", 4),
        # The rare ones are in red silk.
        "cumin": pouch((164, 40, 44), (150, 108, 52), "seed", 5), "saffron": pouch((164, 40, 44), (226, 74, 20), "thread", 6),
        "lingzhi": pouch((164, 40, 44), (118, 62, 92), "none", 7), "musk": pouch((164, 40, 44), (62, 44, 38), "dot", 8),
    }
    for name, picture in pictures.items():
        picture.save(out / f"{name}.webp", lossless=True)


if __name__ == "__main__":
    main()
