#!/usr/bin/env python3
"""Lists how much old ground is painted in at the feet of cliffs and houses, for Client.Web/src/footing-art.js.

    python3 Tools/GroundArt/footing.py Packs/mir-176/Maps Build/Client/Debug/Data/Map/WemadeMir2 Client.Web/src/footing-art.js

Things stand in the map as strips 48 pixels wide. In each column of 4 pixels it goes up from the bottom for as
long as the strip looks like the ground tiles that lie around it: the same colour, and no rougher.
"""

import struct
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parents[1] / "SpriteHD"))
from mirlib import Library

STEP = 4
GREY = [0.3, 0.59, 0.11]
# The floor of the stone tombs cannot be told from the rubble and the low walls upon it.
ALIKE = {*range(2500, 2524), *range(2750, 2774)}


def smooth(a, r):
    """Mean over a square of 2r+1, of what is there: returns sum and count."""
    p = np.pad(a, ((r + 1, r), (r + 1, r)) + ((0, 0),) * (a.ndim - 2)).cumsum(0).cumsum(1)
    n = 2 * r + 1
    return p[n:, n:] - p[:-n, n:] - p[n:, :-n] + p[:-n, :-n]


def local(rgb, solid, r):
    """Mean colour and roughness about each pixel."""
    count = np.maximum(smooth(solid.astype(float), r), 1)
    mean = smooth(rgb * solid[..., None], r) / count[..., None]
    grey = rgb @ GREY
    m = smooth(grey * solid, r) / count
    return mean, np.sqrt(np.maximum(smooth(grey ** 2 * solid, r) / count - m ** 2, 0))


def cells_of(path):
    data = path.read_bytes()
    w, h = struct.unpack("<HH", data[:4])
    if (len(data) - 52) // max(1, w * h) != 12:
        return None
    return np.frombuffer(data, np.uint8, offset=52, count=w * h * 12).reshape(w, h, 12).astype(int)


class Grounds:
    """The plain ground tiles, those that look alike together: kinds of ground."""
    def __init__(self, art):
        self.library, self.known, self.kinds = Library(art / "Tiles.Lib"), {}, []

    def kind(self, tile):
        """The number of a tile's kind, None if it is no plain ground."""
        if tile not in self.known:
            self.known[tile] = None
            if tile in ALIKE:
                return None
            try:
                p = self.library.rgba(tile).astype(float)
            except (IndexError, ValueError, AttributeError):
                return None
            if p.shape[:2] != (64, 96):
                return None
            rgb = p[..., :3].reshape(-1, 3)
            parts = p[..., :3].reshape(4, 16, 6, 16, 3).mean((1, 3)).reshape(-1, 3)
            # How rough it gets close up, and over a wider patch.
            solid = np.ones(p.shape[:2], bool)
            colour = rgb.mean(0)
            grain = np.array([np.percentile(local(p[..., :3], solid, r)[1][r:-r, r:-r], 95) for r in (4, 9)])
            if parts.std(0).max() >= 9 or colour[2] >= colour[0] or colour.min() < 8:
                return None
            for number, (other, rough) in enumerate(self.kinds):
                if np.abs(colour / other - 1).max() < 0.07 and np.abs(grain / rough - 1).max() < 0.12:
                    self.known[tile] = number
                    return number
            self.known[tile] = len(self.kinds)
            self.kinds.append((colour, grain))
        return self.known[tile]


class Strip:
    """A picture, and where it looks like which ground."""
    def __init__(self, picture):
        rgb, self.solid = picture[..., :3].astype(float), picture[..., 3] > 0
        self.mean, self.rough = local(rgb, self.solid, 4)
        self.wide, self.rougher = local(rgb, self.solid, 9)

    def footing(self, colour, grain):
        """Height of such ground from the bottom for each column."""
        h, w = self.solid.shape
        grey = max(colour @ GREY, 1)

        def near(m, light, tint):
            level = np.maximum(m @ GREY, 1)
            return (np.abs(level / grey - 1) < light) & (np.abs(m / level[..., None] - colour / grey).max(-1) < tint)
        like = near(self.mean, 0.16, 0.10) & near(self.wide, 0.09, 0.06) & (self.rough < grain[0] * 1.15 + 1) & (self.rougher < grain[1] * 1.08 + 1) & self.solid
        out = []
        for x in range(0, w, STEP):
            ok = like[:, x:x + STEP].mean(1) > 0.5
            there = np.flatnonzero(self.solid[:, x:x + STEP].any(1))
            if not len(there):
                out.append(0)
                continue
            y = bottom = there[-1]
            misses = 0
            while y >= 0 and misses < 5:
                misses = 0 if ok[y] else misses + 1
                y -= 1
            top = y + misses if misses else y           # the last row that is not ground
            out.append(h - 1 - top if bottom - top > 5 else 0)
        # A column that stands out from both its neighbours is a mistake.
        a = np.array(out)
        b = np.pad(a, 1, mode="edge")
        return np.minimum(a, np.maximum(b[:-2], b[2:]))


CODES = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_"


def main():
    maps, art, out = map(Path, sys.argv[1:4])
    grounds, uses, sizes, libraries = Grounds(art), defaultdict(set), {}, {}
    for path in sorted(maps.glob("*.map")):
        cells = cells_of(path)
        if cells is None:
            continue
        w, h = cells.shape[:2]
        tile = ((cells[..., 0] | cells[..., 1] << 8) & 0x7fff) - 1
        front = ((cells[..., 4] | cells[..., 5] << 8) & 0x7fff) - 1
        for x, y in np.argwhere(front >= 0).tolist():
            key = (int(cells[x, y, 10]), int(front[x, y]))
            if key not in sizes:
                if key[0] not in libraries:
                    file = art / f"Objects{key[0] + 1 if key[0] else ''}.Lib"
                    libraries[key[0]] = Library(file) if file.exists() else None
                library = libraries[key[0]]
                frame = library.frames[key[1]] if library and key[1] < len(library) else None
                sizes[key] = (frame.width, frame.height) if frame and frame.height >= 32 and (frame.width, frame.height) != (96, 64) else None
            if not sizes[key]:
                continue
            for i in range((sizes[key][0] + 47) // 48):
                for k in range(3):
                    uses[key].add(grounds.kind(int(tile[min(w - 1, x + i) & ~1, max(0, y - k) & ~1])))
    lines, count, used = defaultdict(list), 0, set()
    for (number, index), kinds in sorted(uses.items()):
        try:
            strip = Strip(libraries[number].rgba(index))
        except (IndexError, ValueError, AttributeError):
            continue
        found = []
        for kind in sorted(kinds - {None}):
            foot = strip.footing(*grounds.kinds[kind])
            if foot.max() >= 2 * STEP:
                used.add(kind)
                found.append(f"{kind}=" + "".join(CODES[min(63, v // STEP)] for v in foot))
        if found:
            lines[number].append(f"{index}:" + ",".join(found))
            count += 1
    text = """// Written by Tools/GroundArt/footing.py. For each strip and kind of ground: how high that ground is
// painted in, for each four pixels across, from the bottom, in fours.
export const FOOTING_ART = {
"""
    for number, items in sorted(lines.items()):
        text += f'  "Map/WemadeMir2/Objects{number + 1 if number else ""}": "{" ".join(items)}",\n'
    text += "};\n// The tiles of each kind of ground.\nexport const GROUND_KINDS = {\n"
    for kind in sorted(used):
        text += f"  {kind}: [{', '.join(str(k) for k, v in sorted(grounds.known.items()) if v == kind)}],\n"
    text += "};\n"
    out.write_text(text)
    print(count, "of", len(uses), "strips")


if __name__ == "__main__":
    main()
