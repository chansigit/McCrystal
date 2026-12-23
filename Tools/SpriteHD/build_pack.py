"""Build the 2x art for exactly the frames the mir-176 pack draws.

`mir-176.json` lists them: every tile and object its 386 maps place, and the monsters, NPCs,
armour and weapons in its database. That is about 2% of the whole art set's frames, so it
takes minutes and a couple of gigabytes instead of the 30 GB of everything.

    npm install --prefix Tools/SpriteHD
    python3 Tools/SpriteHD/build_pack.py            # run again to resume
    rm -r Build/Client/Debug/Data/HD                # back to the original art

Sprites and scenery go through xBRZ like build.py. Ground tiles do not: they are noise that
has to meet its neighbours, and xBRZ draws worms in it and a line at every seam. They get a
plain cubic enlargement.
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


def work(data, name, indices):
    library = _open.get(name)
    if library is None:
        _open.clear()
        library = _open[name] = Library(Path(data) / f"{name}.Lib")
    out = Path(data) / "HD" / name
    out.mkdir(parents=True, exist_ok=True)
    chosen = [i for i in indices if i < len(library.frames) and library.frames[i] is not None
              and not library.frames[i].has_mask and not (out / f"{i}.png").exists()]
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
        frames = xbrz.scale([dedither_shadows(f)[0] for f in frames], 2)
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
    args = parser.parse_args()
    tasks = []
    for name, ranges in json.loads(Path(args.list).read_text()).items():
        path = Path(args.data) / f"{name}.Lib"
        if not path.exists():
            print(f"missing {path}", file=sys.stderr)
            continue
        indices = [i for low, high in ranges for i in range(low, high + 1)] if ranges \
            else range(len(Library(path).frames))
        tasks += [(name, list(indices[k:k + BATCH])) for k in range(0, len(indices), BATCH)]
    started, shown, frames, size = time.time(), 0, 0, 0
    with ProcessPoolExecutor(args.jobs) as pool:
        jobs = [pool.submit(work, args.data, *task) for task in tasks]
        for done, job in enumerate(as_completed(jobs), 1):
            count, written = job.result()
            frames, size = frames + count, size + written
            if time.time() - shown > 5 or done == len(jobs):
                shown = time.time()
                print(f"{done}/{len(jobs)} batches, {frames} frames, {size / 1e9:.2f} GB, {shown - started:.0f}s", flush=True)


if __name__ == "__main__":
    main()
