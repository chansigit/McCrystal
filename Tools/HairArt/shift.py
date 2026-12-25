"""Where a woman's head is, seen from a man's, in every frame of the player's animations.

A body is drawn with a bald head on it, and hair is a picture of its own made for one gender's body. Someone in
clothes cut for the other gender has that body and their own hair, which has to move to where the head is there.
The bald heads are the same picture, so each is found by looking for the one in the other.

  python3 Tools/HairArt/shift.py http://localhost:5080

writes Client.Web/src/hair-shift.js and Client/MirObjects/HairShift.cs.
"""
import io, json, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image

BASE, FEMALE, REACH, W, H, OX, OY = sys.argv[1], 808, 14, 220, 220, 90, 150
BODIES = [f"CArmour/{i:02}" for i in range(6)]
get = lambda path: urllib.request.urlopen(f"{BASE}/assets/{path}").read()
frames = {name: json.loads(get(f"library?library={name}"))["frames"] for name in BODIES + ["CHair/01"]}


def picture(name, index):
    """A frame on a sheet where every frame has its feet at the same place."""
    sheet = np.zeros((H, W, 4), np.int16)
    f = frames[name][index] if index < len(frames[name]) else None
    if not f or not f["width"]: return sheet
    image = Image.open(io.BytesIO(get(f"frame?library={name}&index={index}"))).convert("RGBA").resize((f["width"], f["height"]))
    x, y = f["x"] + OX, f["y"] + OY
    sheet[y:y + f["height"], x:x + f["width"]] = np.asarray(image)[:H - y, :W - x]
    return sheet


def head(index):
    """The usual look of a body, so that clothes blur and the head stays, and the middle of the hair."""
    body = np.median([picture(name, index) for name in BODIES], 0)
    ys, xs = np.nonzero(picture("CHair/01", index)[..., 3])
    return body, (int(ys.min() + 6), int(round(xs.mean()))) if len(ys) else None


def shift(index):
    (man, at), (woman, there) = head(index), head(index + FEMALE)
    if not at or not there: return None
    r = 6
    y, x = at
    patch = man[y - r:y + r + 1, x - r:x + r + 1]
    skin = (patch[..., 3] > 200) & (patch[..., 0] > 100) & (patch[..., 0] > patch[..., 2] + 15)
    weight = np.where(skin, 1.0, 0.25)
    best = None
    for dy in range(-REACH, REACH + 1):
        for dx in range(-REACH, REACH + 1):
            Y, X = there[0] + dy, there[1] + dx
            other = woman[Y - r:Y + r + 1, X - r:X + r + 1]
            if other.shape != patch.shape: continue
            score = (np.abs(other - patch).sum(2) * weight).sum() / weight.sum() + 1.5 * (abs(dx) + abs(dy))
            if best is None or score < best[0]: best = (score, X - x, Y - y)
    return best


with ThreadPoolExecutor(12) as pool: found = list(pool.map(shift, range(FEMALE)))
scores = [f[0] for f in found if f]
print(f"{len(scores)} frames, difference median {np.median(scores):.0f}, worst {sorted(zip(((f[0] if f else 0) for f in found), range(FEMALE)))[-8:]}", file=sys.stderr)
flat = [f"{f[1]},{f[2]}" if f else "0,0" for f in found]
note = "// Written by Tools/HairArt/shift.py: how far right and down a woman's head is from a man's, frame by frame.\n"
rows = lambda indent: "".join(indent + ",".join(flat[i:i + 24]) + ",\n" for i in range(0, FEMALE, 24))
root = Path(__file__).resolve().parents[2]
(root / "Client.Web/src/hair-shift.js").write_text(note + "// prettier-ignore\nexport const HAIR_SHIFT = [\n" + rows("  ") + "];\n")
(root / "Client/MirObjects/HairShift.cs").write_text(note + "namespace Client.MirObjects\n{\n    internal static class HairShift\n    {\n"
    "        public static readonly sbyte[] By =\n        {\n" + rows("            ") + "        };\n    }\n}\n")
