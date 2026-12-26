#!/usr/bin/env python3
"""Makes 毒蛇山谷 (map 2) a valley to look for herbs in: turf over most of the cracked flats, and pools with a brook.

    python3 Tools/MapArt/valley.py ORIGINAL/2.map Packs/mir-176/Maps/2.map Build/Client/Debug/Data/Map/WemadeMir2

The ground is changed, two cells by two as it is drawn, and only where nothing stands on it; one low ledge is taken away. Water cannot be
walked on, so no pool is dug that would cut a way: whatever could be reached before still can, but for the pools.
The bare earth beyond the south-west of the valley, where nobody could go, is the sea, with a beach before it.
Some of the heights have a patch of snow to stand on, which no way leads to: only a leap (Footwork.cs) does.
"""
import sys
from collections import deque
from pathlib import Path

import numpy as np

from render import CH, CW, sprite

SAND, MEADOW, DEEP, WATER, CRACKED = 0, 950, 1450, 1800, 2050   # the first of five tiles alike
# Where the pools are: x, y and how far across and down, in cells. A brook joins those of a row.
POOLS = [(62, 232, 11, 9), (88, 296, 14, 10), (112, 172, 10, 8), (122, 340, 9, 7), (455, 352, 15, 10), (438, 420, 9, 7), (476, 318, 8, 6),
         (212, 250, 11, 9), (400, 170, 12, 9), (300, 390, 11, 9), (450, 262, 11, 8)]
BROOKS = [(2, 0, 1, 3), (6, 4, 5)]
EARTH = 350                                                     # what lies where nobody goes
COAST = [(0, 372), (40, 380), (66, 412), (96, 468), (120, 480), (150, 486), (160, 526), (184, 562), (214, 588), (226, 600)]  # the sea keeps below it
LEDGE = np.s_[44:51, 385:393]                                   # what is taken away, where it is lowest,
WAY = (38, 388), (56, 386), 3.2                                 # for the way down to the beach: from, to and how wide to each side
SNOW, THAW, PEAKS, LEAP = 4450, 4550, 10, 20                    # its tiles (every fifth), those where the earth shows, how many heights have it, and the farthest a leap goes
FORD = 22                                                       # cells of brook from one ford to the next


def noise(rng, size, step):
    grid = rng.random((size // step + 3, size // step + 3))
    at = np.arange(size) / step
    i, f = at.astype(int), at % 1
    f = f * f * (3 - 2 * f)
    rows = grid[i] * (1 - f[:, None]) + grid[i + 1] * f[:, None]
    return rows[:, i] * (1 - f) + rows[:, i + 1] * f


def reached(free, start):
    seen = np.zeros_like(free)
    seen[start] = True
    todo = deque([start])
    while todo:
        x, y = todo.popleft()
        for a in (-1, 0, 1):
            for b in (-1, 0, 1):
                p = (x + a, y + b)
                if 0 <= p[0] < free.shape[0] and 0 <= p[1] < free.shape[1] and free[p] and not seen[p]:
                    seen[p] = True
                    todo.append(p)
    return seen


def hidden(words, files, art):
    """The tiles that a picture standing in front covers: a cliff reaches many cells up from the one it stands on."""
    w, h = words.shape[:2]
    over = np.zeros((w // 2, h // 2), bool)
    for x, y in np.argwhere(((words[..., 1] | words[..., 2]) & 0x7FFF) > 0):
        file = files[x, y]
        for word, name in ((words[x, y, 1], "Smtiles"), (words[x, y, 2], f"Objects{file + 1 if file else ''}")):
            picture = sprite(art, name, int(word & 0x7FFF) - 1) if word & 0x7FFF else None
            if picture is None: continue
            rows, columns = np.nonzero(picture[..., 3] > 0.2)
            i, j = (x + columns // CW) // 2, (y + 1 - (picture.shape[0] - rows + CH - 1) // CH) // 2
            inside = (i < w // 2) & (j >= 0) & (j < h // 2)
            over[i[inside], j[inside]] = True
    return over


def main():
    data = bytearray(open(sys.argv[1], "rb").read())
    w, h = data[0] | data[1] << 8, data[2] | data[3] << 8
    cells = np.frombuffer(data, np.uint8, offset=52).reshape(w, h, 12)
    words = np.frombuffer(data, "<u2", offset=52).reshape(w, h, 6)
    rng = np.random.default_rng(1578)                           # the year the book was finished
    back, middle, front = words[..., 0], words[..., 1], words[..., 2]
    free = ((back | middle | front) & 0x8000) == 0
    tile = (back[::2, ::2] & 0x7FFF).astype(int) - 1            # one to every two cells by two
    whole = free[::2, ::2] & free[1::2, ::2] & free[::2, 1::2] & free[1::2, 1::2]
    empty = ((middle | front) & 0x7FFF) == 0
    empty = empty[::2, ::2] & empty[1::2, ::2] & empty[::2, 1::2] & empty[1::2, 1::2]
    n = noise(rng, w, 26) * 0.6 + noise(rng, w, 9) * 0.3 + noise(rng, w, 4) * 0.1
    n = n[::2, ::2]

    # Turf on the flats, bare earth between, and the cracks only here and there.
    flats = (tile >= CRACKED) & (tile < CRACKED + 24)
    fives = rng.integers(0, 5, tile.shape)
    new = tile.copy()
    new[flats & (n > 0.36)] = (SAND + fives)[flats & (n > 0.36)]
    new[flats & (n > 0.47)] = (MEADOW + fives)[flats & (n > 0.47)]
    new[flats & (n > 0.66)] = (DEEP + fives)[flats & (n > 0.66)]

    # The pools, round but not quite, and never beside a cliff, a tree or the way out.
    x, y = np.mgrid[:w // 2, :h // 2] * 2 + 1
    clear = whole & empty
    for a, b in ((0, 1), (1, 0), (0, -1), (-1, 0)):             # a tile of dry ground is left all round
        clear &= np.roll(whole, (a, b), (0, 1))
    pools = []                                                  # each moved to where near by it finds the most room
    for px, py, a, b in POOLS:
        room = lambda c: (clear & (((x - c[0]) / a) ** 2 + ((y - c[1]) / b) ** 2 < 1.1)).sum() - np.hypot(c[0] - px, c[1] - py) * 0.2
        pools.append((*max(((px + i, py + j) for i in range(-24, 25, 2) for j in range(-20, 21, 2)), key=room), a, b))
    wet = np.zeros(tile.shape, bool)
    for px, py, a, b in pools:
        wet |= ((x - px) / a) ** 2 + ((y - py) / b) ** 2 < 0.55 + 0.9 * n
    for row in BROOKS:
        for p, q in zip(row, row[1:]):
            (ax, ay), (bx, by) = pools[p][:2], pools[q][:2]
            length = np.hypot(bx - ax, by - ay)
            for s in np.arange(0, length, 0.5):
                if s % FORD < 5: continue
                t = s / length
                bend = np.sin(s / 9.0) * 5 * np.sin(np.pi * t)
                cx, cy = ax + (bx - ax) * t - (by - ay) / length * bend, ay + (by - ay) * t + (bx - ax) / length * bend
                wet |= (np.abs(x - cx) < 1.9) & (np.abs(y - cy) < 1.9)
    wet &= clear
    # Lone tiles of water look like a mistake.
    for _ in range(3):
        beside = sum(np.roll(wet, s, (0, 1)).astype(int) for s in ((0, 1), (1, 0), (0, -1), (-1, 0)))
        wet &= beside >= 1
        wet |= clear & (beside == 4)

    def lay(wet):
        out = free.copy()
        full = np.repeat(np.repeat(wet, 2, 0), 2, 1)
        out[full] = False
        return out, full

    start = (510, 470)
    before = reached(free, start)
    # Whatever closes a way is filled in again, a tile of water at a time beside the ground it cut off.
    for _ in range(60):
        out, full = lay(wet)
        lost = before & ~full & ~reached(out, start)
        if not lost.any(): break
        near = lost.copy()
        for a, b in ((0, 1), (1, 0), (0, -1), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            near |= np.roll(lost, (a, b), (0, 1))
        wet &= ~(near[::2, ::2] | near[1::2, ::2] | near[::2, 1::2] | near[1::2, 1::2])
    out, full = lay(wet)
    assert not (before & ~full & ~reached(out, start)).any(), "a pool cuts a way"

    # Grass grows greener beside water.
    around = wet.copy()
    for _ in range(2):
        around = around | sum(np.roll(around, s, (0, 1)) for s in ((0, 1), (1, 0), (0, -1), (-1, 0))).astype(bool)
    bank = around & ~wet & ((new < 5) | flats) & (new != -1)
    new[bank] = (MEADOW + fives)[bank]
    new[wet] = (WATER + fives)[wet]

    # The sea, and sand between it and whatever is not bare earth.
    def within(cells, reach):
        found = np.zeros(cells.shape, bool)
        for i, j in zip(*np.nonzero(cells & ~(np.roll(cells, 1, 0) & np.roll(cells, -1, 0) & np.roll(cells, 1, 1) & np.roll(cells, -1, 1)))):
            a, b = max(0, i - 5), max(0, j - 5)
            part = np.s_[a:i + 6, b:j + 6]
            found[part] |= np.hypot(x[part] - x[i, j], y[part] - y[i, j]) < reach[part]
        return found | cells
    middle[LEDGE] = 0
    front[LEDGE] = 0
    empty = ((middle | front) & 0x7FFF) == 0
    empty = empty[::2, ::2] & empty[1::2, ::2] & empty[::2, 1::2] & empty[1::2, 1::2]
    earth = (tile >= EARTH) & (tile < EARTH + 5) & empty
    below = y > np.interp(x, *zip(*COAST)) + (n - 0.5) * 14
    sea = earth & below & ~within(~earth, 5 + 5 * n) & (x < 226)
    for _ in range(3):
        beside = sum(np.roll(sea, s, (0, 1)).astype(int) for s in ((0, 1), (1, 0), (0, -1), (-1, 0)))
        sea &= beside >= 2
    # Bare earth stays under the cliffs, which bring their own, and nobody is let in behind them.
    over = hidden(words, cells[..., 10], Path(sys.argv[3]))
    foot = over | sum(np.roll(over, s, (0, 1)) for s in ((0, 1), (1, 0), (0, -1), (-1, 0))).astype(bool)
    shore = earth & ~sea & within(sea, 5 + 5 * n)
    (ax, ay), (bx, by), wide = WAY
    s = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
    way = (np.hypot(x - ax - s * (bx - ax), y - ay - s * (by - ay)) < wide) & empty & ~over & ~sea & (tile >= 0)
    beach = shore & ~foot | way & earth
    new[beach] = (SAND + fives)[beach]
    new[sea] = (WATER + fives)[sea]
    # The map had a rim of ground there that looked open and was not.
    rim = within(beach, np.full(tile.shape, 9.0)) & (tile >= 0) & (tile < EARTH) & empty & ~wet
    rim |= within(beach, np.full(tile.shape, 9.0)) & (tile >= MEADOW) & (tile < MEADOW + 5) & empty & ~wet
    dry = np.repeat(np.repeat((shore | rim | way) & ~over, 2, 0), 2, 1)
    back[dry] &= 0x7FFF
    out |= dry & (((middle | front) & 0x8000) == 0)

    # Snow on the heights: a patch each, off every way but within a leap of one, and far from the others.
    ways = reached(out, start)
    level = np.argwhere(ways)
    def leaps(px, py):
        """From how many cells of the ways a leap comes down in the middle of a patch."""
        a, b = np.abs(level[:, 0] - px), np.abs(level[:, 1] - py)
        return ((np.maximum(a, b) <= LEAP - 2) & ((a == b) | (a == 0) | (b == 0))).sum()
    bare = earth & ~sea & ~shore & ~foot & ~np.roll(foot, 1, 0) & ~np.roll(foot, -1, 0)
    spots = []
    for i, j in np.argwhere(bare):
        px, py = 2 * i + 1, 2 * j + 1
        if not (12 < px < w - 12 and 14 < py < h - 12): continue
        patch = ((x - px) / 5.2) ** 2 + ((y - py) / 4.6) ** 2 < 1
        if (patch & ~bare).any() or ways[px - 8:px + 9, py - 7:py + 8].any(): continue
        if (from_ := leaps(px, py)) >= 5: spots.append((px, py, from_, patch))
    peaks = [min(spots, key=lambda p: np.hypot(p[0] - 70, p[1] - 260))]       # the first is by the herbalist
    while len(peaks) < PEAKS:
        far = lambda p: min(np.hypot(p[0] - q[0], p[1] - q[1]) for q in peaks)
        best = max(spots, key=far)
        if far(best) < 40: break
        peaks.append(best)
    for _x, _y, _, patch in peaks:
        rag = ((x - _x) / 6.4) ** 2 + ((y - _y) / 5.6) ** 2 + 1.6 * (rng.random(tile.shape) - 0.5)
        patch = patch | (rag < 1.1) & bare
        new[patch] = (THAW + fives)[patch]
        core = patch & (rag < 0.55)
        new[core] = (SNOW + 5 * fives)[core]
        top = np.repeat(np.repeat(patch, 2, 0), 2, 1)
        back[top] &= 0x7FFF
        assert not (((middle | front) & 0x8000) > 0)[top].any()
        out |= top
    print("snow at", [(int(p[0]), int(p[1]), int(p[2])) for p in peaks], "of", len(spots))
    changed = new != tile
    back[::2, ::2][changed] = ((back[::2, ::2] & 0x8000) | (new + 1).astype(np.uint16))[changed]
    back[full] |= 0x8000
    drawn = np.repeat(np.repeat(new, 2, 0), 2, 1)
    assert (back[(drawn >= WATER) & (drawn < WATER + 5)] & 0x8000).all(), "water to walk on"
    open(sys.argv[2], "wb").write(data)
    print(f"{changed.sum()} tiles of ground changed, {wet.sum()} of them pools and {sea.sum()} the sea; {before.sum()} cells to walk on before, {reached(out, start).sum()} now")


main()
