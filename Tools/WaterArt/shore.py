#!/usr/bin/env python3
"""Lists the shore pictures with water painted into them, for Client.Web/src/shore-art.js.

    python3 Tools/WaterArt/shore.py Packs/mir-176/Maps Build/Client/Debug/Data/Map/WemadeMir2 Client.Web/src/shore-art.js
"""

import struct
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parents[1] / "SpriteHD"))
from mirlib import Library


def main():
    maps, art, out = map(Path, sys.argv[1:4])
    used = set()
    for path in maps.glob("*.map"):
        data = path.read_bytes()
        w, h = struct.unpack("<HH", data[:4])
        if (len(data) - 52) // (w * h) != 12:
            continue
        cells = np.frombuffer(data, np.uint8, offset=52, count=w * h * 12).reshape(w, h, 12).astype(int)
        tile = ((cells[..., 0] | cells[..., 1] << 8) & 0x7fff)[np.arange(w) & ~1][:, np.arange(h) & ~1]
        sea = (tile >= 1801) & (tile <= 1824) | (tile >= 3001) & (tile <= 3024) | (tile >= 6231) & (tile <= 7900)
        near = np.zeros_like(sea)
        for x, y in np.argwhere(sea):
            near[max(0, x - 3):x + 4, max(0, y - 4):y + 5] = True
        front = (cells[..., 4] | cells[..., 5] << 8) & 0x7fff
        pick = near & (front > 0)
        used |= set(zip(cells[..., 10][pick].tolist(), (front[pick] - 1).tolist()))
    lines = []
    for number in sorted({n for n, _ in used}):
        path = art / f"Objects{number + 1 if number else ''}.Lib"
        if not path.exists():
            continue
        library, wet = Library(path), []
        for index in sorted(i for n, i in used if n == number):
            try:
                picture = library.rgba(index).astype(int)
            except (IndexError, ValueError, AttributeError):
                continue
            solid = picture[..., 3] > 0
            blue = solid & (picture[..., 2] - picture[..., 0] > 45) & (picture[..., 2] >= picture[..., 1] - 10)
            if solid.any() and blue.sum() > max(40, 0.05 * solid.sum()):
                wet.append(index)
        runs = []
        for index in wet:
            if runs and index == runs[-1][1] + 1:
                runs[-1][1] = index
            else:
                runs.append([index, index])
        if runs:
            lines.append(f'  "Map/WemadeMir2/{path.stem}": {str(runs).replace(" ", "")},')
    out.write_text("// Written by Tools/WaterArt/shore.py: the pictures with water painted in, as first and last index.\n"
                   "export const SHORE_ART = {\n" + "\n".join(lines) + "\n};\n")


main()
