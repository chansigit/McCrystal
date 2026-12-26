#!/usr/bin/env python3
"""Opens the tops of Bichon's city walls, and the ramps up to them, to people.

    python3 Tools/MapArt/ramparts.py ORIGINAL/0.map OUT/0.map Packs/mir-176/Envir/Ramparts.txt
    python3 Tools/MapArt/ground.py make ORIGINAL/0.map OUT/0.map Packs/mir-176/MapArt/0.ground

The art always had them: cobbles between two parapets, and a ramp at the west, north and east corners. The map
kept the cells shut. A wall runs along the diagonal of the cells, so one sum gives the lane on it. What touches a
lane is shut, so nobody gets from the ground to the top but by a ramp (or a leap). Towers and gatehouses are
passed by their doors, two ways, which leaves the gates below them as they are.

Ramparts.txt is for the importer (the doors) and for the web client (which cells are high, and the row of the
foot of the wall there, for a person on top is in front of the wall and not behind it).
"""
import struct
import sys
from collections import deque

import numpy as np

HEAD, SIZE = 52, 12
STONE = (2440, 2700), (2950, 2965)  # the pieces of the walls, towers and ramps among the objects
# Columns from, to; the inner edge of the lane: row = slope * column + offset. It is three cells deep.
LANES = [(238, 278, -1, 493), (289, 352, -1, 493), (356, 397, 1, -214), (407, 452, 1, -214),
         (236, 279, 1, 26), (289, 332, 1, 26), (340, 378, -1, 697), (389, 454, -1, 697)]
# Which end of which lane leads to which end of which other: corner towers and gatehouses.
DOORS = [((0, 0), (4, 0)), ((1, 1), (2, 0)), ((3, 1), (7, 1)), ((5, 1), (6, 0)),
         ((0, 1), (1, 0)), ((2, 1), (3, 0)), ((4, 1), (5, 0)), ((6, 1), (7, 0))]
# The corners of each ramp in cells and parts of one, the top edge first, then the foot.
RAMPS = [[(238.6, 257.0), (240.9, 254.0), (245.6, 263.4), (243.4, 265.5)],
         [(356.2, 143.2), (358.9, 145.6), (356.1, 150.4), (353.8, 148.3)],
         [(449.2, 246.2), (452.0, 243.0), (446.4, 242.0), (444.1, 244.6)]]


def lane(i, x):
    _, _, slope, offset = LANES[i]
    row = slope * x + offset
    return [(x, y) for y in range(row - 2, row + 1)]


def inside(corners, x, y):
    signs = [(bx - ax) * (y - ay) - (by - ay) * (x - ax) for (ax, ay), (bx, by) in zip(corners, corners[1:] + corners[:1])]
    return all(s >= 0 for s in signs) or all(s <= 0 for s in signs)


def main(original, changed, listing):
    data = bytearray(open(original, "rb").read())
    w, h = struct.unpack_from("<HH", data)
    cells = np.frombuffer(data, np.uint8, offset=HEAD, count=w * h * SIZE).reshape(w, h, SIZE)
    shut = ((cells[..., 1] | cells[..., 5]) & 0x80) > 0

    lanes = {c for i, (a, b, _, _) in enumerate(LANES) for x in range(a, b + 1) for c in lane(i, x)}
    ramps = {(x, y) for r in RAMPS for x in range(w) if r[0][0] - 9 < x < r[0][0] + 9
             for y in range(int(r[0][1]) - 12, int(r[0][1]) + 14) if inside(r, x + 0.5, y + 0.5)}
    high = lanes | ramps
    around = lambda c: [(c[0] + i, c[1] + j) for i in (-1, 0, 1) for j in (-1, 0, 1) if i or j]

    # A ramp's foot: ground beyond its last edge.
    feet = set()
    for r in RAMPS:
        (ax, ay), (bx, by) = r[2], r[3]
        side = lambda x, y: (bx - ax) * (y - ay) - (by - ay) * (x - ax)
        within = side(*r[0]) > 0
        length = ((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5
        for c in {n for c in ramps if abs(c[0] - r[0][0]) < 12 for n in around(c)} - high:
            x, y = c[0] + 0.5, c[1] + 0.5
            along = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length ** 2
            if (side(x, y) > 0) != within and -0.1 <= along <= 1.1 and not shut[c]:
                feet.add(c)

    # The picture of the wall that covers a cell stands on the next row down that has a piece of it.
    front = (cells[..., 4].astype(int) | cells[..., 5].astype(int) << 8) & 0x7fff
    stone = np.logical_or.reduce([(front >= a) & (front <= b) for a, b in STONE]) & (cells[..., 10] == 0)
    piece = lambda x, y: next((z for z in range(y, y + 30) if stone[x, z]), y)
    foot = {(x, y): max(piece(x + i, y) for i in (-1, 0, 1)) for x, y in high}   # people are wider than a cell
    walls = {n for c in high for n in around(c)} - high - feet
    for x, y in high:
        cells[x, y, 1] &= 0x7f
        cells[x, y, 5] &= 0x7f
    for x, y in walls:
        if not shut[x, y]:
            cells[x, y, 5] |= 0x80
    open(changed, "wb").write(data)

    now = ((cells[..., 1] | cells[..., 5]) & 0x80) == 0
    seen, queue = set(), deque([next(iter(feet))])
    while queue:
        c = queue.popleft()
        for n in around(c):
            if n not in seen and 0 <= n[0] < w and 0 <= n[1] < h and now[n]:
                seen.add(n)
                queue.append(n)
    print(len(high), "cells opened,", sum(not shut[c] for c in walls), "shut;", len(feet), "at the feet of ramps:", sorted(feet))
    for i in range(len(LANES)):
        print("lane", i, "by foot" if lane(i, LANES[i][0])[0] in seen else "by a door only")
    before, start = set(), deque([(300, 260)])      # all who could reach the city still can, but for what was shut
    while start:
        c = start.popleft()
        for n in around(c):
            if n not in before and 0 <= n[0] < w and 0 <= n[1] < h and not shut[n]:
                before.add(n)
                start.append(n)
    lost = before - seen - walls - high
    print("cut off from the city:", len(lost), sorted(lost)[:20])

    with open(listing, "w", encoding="utf-8") as out:
        out.write("; 比奇城墙顶，由 Tools/MapArt/ramparts.py 生成。门：地图 进门 X Y 出来 X Y；顶：地图 X 从Y 到Y 墙脚在哪一行\n")
        for a, b in DOORS:
            for (i, end), (j, other) in ((a, b), (b, a)):
                x, out_x = LANES[i][end], LANES[j][other] + (-2 if other else 2)
                to = lane(j, out_x)[1]
                for c in lane(i, x):
                    out.write(f"门 0 {c[0]} {c[1]} {to[0]} {to[1]}\n")
        for x in sorted({c[0] for c in high}):
            rows = sorted(y for c, y in high if c == x)
            start = 0
            for k in range(1, len(rows) + 1):
                if k == len(rows) or rows[k] != rows[k - 1] + 1 or foot[x, rows[k]] != foot[x, rows[start]]:
                    out.write(f"顶 0 {x} {rows[start]} {rows[k - 1]} {foot[x, rows[start]]}\n")
                    start = k


main(*sys.argv[1:4])
