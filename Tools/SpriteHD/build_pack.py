"""Build the 2x art for exactly the frames the mir-176 pack draws.

`mir-176.json` lists them: every tile and object its 386 maps place, and the monsters, NPCs,
armour and weapons in its database. That is about 2% of the whole art set's frames, so it
takes minutes and a couple of gigabytes instead of the 30 GB of everything.

    npm install --prefix Tools/SpriteHD
    python3 Tools/SpriteHD/build_pack.py            # run again to resume
    python3 Tools/SpriteHD/build_pack.py --redo Monster/   # build these again, over what is there
    rm -r Build/Client/Debug/Data/HD                # back to the original art

Sprites and scenery go through xBRZ like build.py. Ground tiles do not: they are noise that
has to meet its neighbours, and xBRZ draws worms in it and a line at every seam. They get a
plain cubic enlargement. Monsters are sharpened after xBRZ, which takes the small lights and
folds out of them along with the jagged edges.
"""

import argparse
import json
import sys
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import xbrz
from mirlib import Library
from prepass import dedither_shadows, zero_transparent

BATCH = 128
_open = {}


def smooth(rgba):
    """Cubic 2x of an opaque tile, reflected at its edges."""
    height, width = rgba.shape[:2]
    padded = np.pad(rgba, ((4, 4), (4, 4), (0, 0)), mode="edge")
    large = Image.fromarray(padded, "RGBA").resize((2 * width + 16, 2 * height + 16), Image.BICUBIC)
    return np.asarray(large)[8:-8, 8:-8].copy()


def around(a):
    """Each pixel blended with the eight around it."""
    p = np.pad(a, ((1, 1), (1, 1), (0, 0)), mode="edge")
    rows = (p[:-2] + 2 * p[1:-1] + p[2:]) / 4
    return (rows[:, :-2] + 2 * rows[:, 1:-1] + rows[:, 2:]) / 4


def crisp(large, source, amount=1.0):
    """Puts back what xBRZ smoothed away. Each 2x2 block gets the colour of the pixel it came
    from again, then the picture is sharpened. The outline and the shadow stay as they were."""
    alpha, colour = large[..., 3:] / np.float32(255), large[..., :3] / np.float32(255)
    height, width = source.shape[:2]
    blocks = lambda a: a.reshape(height, 2, width, 2, -1).mean((1, 3))
    solid = (blocks(alpha) == 1) & (source[..., 3:] == 255)
    lost = np.where(solid, source[..., :3] / np.float32(255) - blocks(colour), 0)
    colour = colour + lost.repeat(2, 0).repeat(2, 1)
    mean = around(colour * alpha) / np.maximum(around(alpha), 1e-4)
    sharp = np.clip(colour + amount * (colour - mean), 0, 1) * 255 + 0.5
    out = large.copy()
    out[..., :3] = np.where(large[..., 3:] == 255, sharp.astype(np.uint8), large[..., :3])
    return out


def work(data, name, indices, redo=False):
    library = _open.get(name)
    if library is None:
        _open.clear()
        library = _open[name] = Library(Path(data) / f"{name}.Lib")
    out = Path(data) / "HD" / name
    out.mkdir(parents=True, exist_ok=True)
    chosen = [i for i in indices if i < len(library.frames) and library.frames[i] is not None
              and not library.frames[i].has_mask and (redo or not (out / f"{i}.png").exists())]
    if not chosen:
        return 0, 0
    frames = [zero_transparent(library.rgba(i)) for i in chosen]
    ground = "tiles" in name.lower()
    if ground:
        frames = [smooth(f) if (f[..., 3] == 255).all() else None for f in frames]
        rest = [(k, zero_transparent(library.rgba(chosen[k]))) for k, f in enumerate(frames) if f is None]
        for (k, _), scaled in zip(rest, xbrz.scale([f for _, f in rest], 2)):
            frames[k] = scaled
    else:
        sources = [dedither_shadows(f)[0] for f in frames]
        frames = xbrz.scale(sources, 2)
        if name.startswith("Monster/"):
            frames = [crisp(f, s) for f, s in zip(frames, sources)]
    size = 0
    for index, frame in zip(chosen, frames):
        part = out / f"{index}.part"
        Image.fromarray(frame, "RGBA").save(part, "PNG", compress_level=6)
        size += part.stat().st_size
        part.replace(out / f"{index}.png")  # a run stopped half way leaves no half image
    return len(chosen), size


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data", default=str(HERE.parents[1] / "Build/Client/Debug/Data"))
    parser.add_argument("--list", default=str(HERE / "mir-176.json"))
    parser.add_argument("--jobs", type=int, default=5)
    parser.add_argument("--redo", metavar="PREFIX", help="only the libraries whose name starts so, built again")
    args = parser.parse_args()
    tasks = []
    for name, ranges in json.loads(Path(args.list).read_text()).items():
        if args.redo and not name.startswith(args.redo):
            continue
        path = Path(args.data) / f"{name}.Lib"
        if not path.exists():
            print(f"missing {path}", file=sys.stderr)
            continue
        indices = [i for low, high in ranges for i in range(low, high + 1)] if ranges \
            else range(len(Library(path).frames))
        tasks += [(name, list(indices[k:k + BATCH])) for k in range(0, len(indices), BATCH)]
    started, shown, frames, size = time.time(), 0, 0, 0
    with ProcessPoolExecutor(args.jobs) as pool:
        jobs = [pool.submit(work, args.data, *task, bool(args.redo)) for task in tasks]
        for done, job in enumerate(as_completed(jobs), 1):
            count, written = job.result()
            frames, size = frames + count, size + written
            if time.time() - shown > 5 or done == len(jobs):
                shown = time.time()
                print(f"{done}/{len(jobs)} batches, {frames} frames, {size / 1e9:.2f} GB, {shown - started:.0f}s", flush=True)


if __name__ == "__main__":
    main()
