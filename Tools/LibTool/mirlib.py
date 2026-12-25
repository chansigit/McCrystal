"""Reads and writes the .Lib picture libraries of the game (versions 2 and 3).

  int version, int count, [v3: int where the animations are], count * int where each frame is
  a frame:      short width, height, x, y, shadow x, shadow y, byte shadow, int length, gzip of BGRA
  second layer: when the shadow's top bit is set: short width, height, x, y, int length, gzip of BGRA
  animations:   int count, then for each: byte action, 8 ints, 2 bools (Client/MirObjects/Frames.cs)

The clients show a pixel with colour and no alpha as solid (MLibrary.cs), so it is read as solid, and on
writing the colour that editors leave under transparent pixels is taken out.
"""
import gzip
import os
import re
import shutil
import struct
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from PIL import Image

# Shared/Enums.cs, MirAction
ACTIONS = """Standing Walking Running Pushed DashL DashR DashFail Stance Stance2 Attack1 Attack2 Attack3 Attack4 Attack5
AttackRange1 AttackRange2 AttackRange3 Special Struck Harvest Spell Die Dead Skeleton Show Hide Stoned Appear Revive SitDown
Mine Sneek DashAttack Lunge WalkingBow RunningBow Jump MountStanding MountWalking MountRunning MountStruck MountAttack
FishingCast FishingWait FishingReel""".split()
MOST_FRAMES, MOST_PIXELS = 200_000, 4096  # what the web gateway takes (Client.Web/GameAssets.cs)
PICTURES = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif"}


def pack_pixels(image):
    rgba = np.array(image.convert("RGBA"))
    rgba[rgba[..., 3] == 0] = 0
    return gzip.compress(rgba[..., [2, 1, 0, 3]].tobytes(), 6, mtime=0)


def unpack_pixels(data, width, height):
    raw = gzip.decompress(data)
    if len(raw) < width * height * 4: raise ValueError(f"{len(raw)} bytes are too few for {width}x{height}")
    bgra = np.frombuffer(raw, np.uint8, width * height * 4).reshape(height, width, 4).copy()
    bgra[(bgra[..., 3] == 0) & bgra[..., :3].any(axis=2), 3] = 255
    return Image.fromarray(bgra[..., [2, 1, 0, 3]])


def check_size(image):
    if not (0 < image.width <= MOST_PIXELS and 0 < image.height <= MOST_PIXELS):
        raise ValueError(f"{image.width}x{image.height}: a picture has 1 to {MOST_PIXELS} pixels a side")


@dataclass
class Layer:
    width: int = 0
    height: int = 0
    x: int = 0
    y: int = 0
    data: bytes = b""

    @property
    def blank(self): return self.width <= 0 or self.height <= 0 or not self.data

    def image(self): return None if self.blank else unpack_pixels(self.data, self.width, self.height)

    def put(self, image):
        check_size(image)
        self.width, self.height, self.data = image.width, image.height, pack_pixels(image)


@dataclass
class Frame(Layer):
    shadow_x: int = 0
    shadow_y: int = 0
    shadow: int = 0
    mask: Layer | None = None  # the second layer


@dataclass
class Animation:
    action: int
    start: int
    count: int
    skip: int
    interval: int
    effect_start: int = 0
    effect_count: int = 0
    effect_skip: int = 0
    effect_interval: int = 0
    reverse: bool = False
    blend: bool = False

    @property
    def name(self): return ACTIONS[self.action] if self.action < len(ACTIONS) else str(self.action)


@dataclass
class Library:
    frames: list = field(default_factory=list)
    animations: list = field(default_factory=list)
    version: int = 3

    @classmethod
    def read(cls, path): return cls.parse(Path(path).read_bytes())

    @classmethod
    def parse(cls, blob):
        try:
            version, count = struct.unpack_from("<ii", blob, 0)
            if version not in (2, 3): raise ValueError(f"version {version}: only 2 and 3 are known")
            if not 0 <= count <= MOST_FRAMES: raise ValueError(f"{count} frames cannot be right")
            seek = struct.unpack_from("<i", blob, 8)[0] if version == 3 else 0
            library = cls(version=version)
            for at in struct.unpack_from(f"<{count}i", blob, 12 if version == 3 else 8):
                if at <= 0:
                    library.frames.append(Frame())
                    continue
                w, h, x, y, sx, sy, shadow, length = struct.unpack_from("<6hBi", blob, at)
                frame = Frame(w, h, x, y, cls._cut(blob, at + 17, length), sx, sy, shadow & 0x7F)
                if shadow & 0x80:
                    at += 17 + length
                    w, h, x, y, length = struct.unpack_from("<4hi", blob, at)
                    frame.mask = Layer(w, h, x, y, cls._cut(blob, at + 12, length))
                library.frames.append(frame)
            if seek > 0:
                for i in range(struct.unpack_from("<i", blob, seek)[0]):
                    library.animations.append(Animation(*struct.unpack_from("<B8i2?", blob, seek + 4 + i * 35)))
            return library
        except struct.error as e:
            raise ValueError(f"not a whole library: {e}") from None

    @staticmethod
    def _cut(blob, at, length):
        if length < 0 or at + length > len(blob): raise ValueError("a frame reaches past the end of the file")
        return blob[at:at + length]

    def dump(self):
        if len(self.frames) > MOST_FRAMES: raise ValueError(f"more than {MOST_FRAMES} frames")
        version = 3 if self.animations else self.version
        at = (12 if version == 3 else 8) + 4 * len(self.frames)
        positions, body = [], []
        for f in self.frames:
            positions.append(at)
            for n in (f.x, f.y, *((f.mask.x, f.mask.y) if f.mask else ())):
                if not -32768 <= n <= 32767: raise ValueError(f"offset {n} is out of range")
            parts = [struct.pack("<6hBi", f.width, f.height, f.x, f.y, f.shadow_x, f.shadow_y, f.shadow | (0x80 if f.mask else 0), len(f.data)), f.data]
            if f.mask: parts += [struct.pack("<4hi", f.mask.width, f.mask.height, f.mask.x, f.mask.y, len(f.mask.data)), f.mask.data]
            body += parts
            at += sum(map(len, parts))
        if at > 0x7FFFFFFF: raise ValueError("a library cannot be larger than 2 GB")
        head = struct.pack("<ii", version, len(self.frames)) + (struct.pack("<i", at) if version == 3 else b"")
        tail = b"" if version == 2 else struct.pack("<i", len(self.animations)) + b"".join(
            struct.pack("<B8i2?", a.action, a.start, a.count, a.skip, a.interval, a.effect_start, a.effect_count,
                        a.effect_skip, a.effect_interval, a.reverse, a.blend) for a in self.animations)
        return b"".join([head, struct.pack(f"<{len(positions)}i", *positions), *body, tail])

    def write(self, path):
        """Puts the file in place in one go. What was there first is kept beside it as .bak, once. Returns the new backup or None."""
        path, blob = Path(path), self.dump()
        path.parent.mkdir(parents=True, exist_ok=True)
        backup, made = Path(f"{path}.bak"), None
        if path.exists() and not backup.exists():
            shutil.copy2(path, backup)
            made = backup
        handle, name = tempfile.mkstemp(dir=path.parent, prefix=".lib-")
        try:
            with os.fdopen(handle, "wb") as file: file.write(blob)
            os.chmod(name, path.stat().st_mode & 0o777 if path.exists() else 0o644)
            os.replace(name, path)
        except BaseException:
            Path(name).unlink(missing_ok=True)
            raise
        return made

    # ---- a folder of pictures with library.json, which says what a picture cannot ----

    def describe(self):
        frames = []
        for i, f in enumerate(self.frames):
            entry = {"index": i, "x": f.x, "y": f.y}
            if f.shadow_x or f.shadow_y or f.shadow: entry |= {"shadow": [f.shadow_x, f.shadow_y, f.shadow]}
            if f.mask: entry |= {"mask": [f.mask.x, f.mask.y]}
            frames.append(entry)
        return {"version": self.version, "frames": frames, "animations": [
            {"action": a.name, "start": a.start, "count": a.count, "skip": a.skip, "interval": a.interval,
             "effect": [a.effect_start, a.effect_count, a.effect_skip, a.effect_interval], "reverse": a.reverse, "blend": a.blend}
            for a in self.animations]}

    @classmethod
    def build(cls, pictures, about=None, key=None, tolerance=40, trim=False, x=0, y=0):
        """A library of (name, opened picture) pairs. Names that are all numbers are the frames' places, with blanks
        between; other names are put in order. `about` is what describe() gave."""
        about = about or {}
        library = cls(version=about.get("version", 3))
        masks = {int(Path(n).stem[:-5]): p for n, p in pictures if re.fullmatch(r"\d+-mask", Path(n).stem)}
        rest = [(n, p) for n, p in pictures if not re.fullmatch(r"\d+-mask", Path(n).stem)]
        if all(re.fullmatch(r"\d+", Path(n).stem) for n, _ in rest): places = {}
        else: places = None
        rest.sort(key=lambda item: [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", Path(item[0]).name)])
        for order, (name, picture) in enumerate(rest):
            place = int(Path(name).stem) if places is not None else order
            if places is not None and place in places: raise ValueError(f"two pictures for frame {place}: {places[place]} and {name}")
            if place >= MOST_FRAMES: raise ValueError(f"{name}: a library has no more than {MOST_FRAMES} frames")
            if places is not None: places[place] = name
            while len(library.frames) <= place: library.frames.append(Frame())
            image, left, top = prepare(picture, key, tolerance, trim)
            frame = library.frames[place]
            if image: frame.put(image)
            frame.x, frame.y = x + left, y + top
        for entry in about.get("frames", []):
            i = entry["index"]
            while len(library.frames) <= i < MOST_FRAMES: library.frames.append(Frame())
            frame = library.frames[i]
            if trim: frame.x, frame.y = frame.x - x + entry["x"], frame.y - y + entry["y"]
            else: frame.x, frame.y = entry["x"], entry["y"]
            frame.shadow_x, frame.shadow_y, frame.shadow = entry.get("shadow", (0, 0, 0))
            if "mask" in entry: frame.mask = Layer(x=entry["mask"][0], y=entry["mask"][1])
        for i, picture in masks.items():
            if i >= len(library.frames): raise ValueError(f"a second layer for frame {i}, which is not there")
            layer = library.frames[i].mask = library.frames[i].mask or Layer()
            layer.put(picture.convert("RGBA"))
        for a in about.get("animations", []):
            action = ACTIONS.index(a["action"]) if a["action"] in ACTIONS else int(a["action"])
            library.animations.append(Animation(action, a["start"], a["count"], a["skip"], a["interval"], *a.get("effect", (0, 0, 0, 0)),
                                                a.get("reverse", False), a.get("blend", False)))
        return library


def prepare(picture, key=None, tolerance=40, trim=False):
    """A picture ready for a library, and how far its corner moved. None for one with nothing in it.
    `key`: the background to take out: "auto" (the colour of the corners), "black", "white" or "#rrggbb"."""
    image = picture.convert("RGBA")
    if key and key != "none": image = cut_out(image, key, tolerance)
    if not trim: return image, 0, 0
    box = image.getchannel("A").getbbox()
    return (image.crop(box), box[0], box[1]) if box else (None, 0, 0)


def cut_out(image, key, tolerance=40):
    """Makes the background clear, from the edges inwards: the same colour inside the figure stays."""
    rgba = np.array(image)
    rgb = rgba[..., :3].astype(np.int32)
    if key == "auto": colour = np.median([rgb[0, 0], rgb[0, -1], rgb[-1, 0], rgb[-1, -1]], axis=0)
    else:
        named = {"black": "#000000", "white": "#ffffff"}.get(key, key)
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", named): raise ValueError(f"{key}: a background is auto, black, white or #rrggbb")
        colour = np.array([int(named[i:i + 2], 16) for i in (1, 3, 5)])
    like = np.abs(rgb - colour).max(axis=2) <= tolerance
    # Spread along whole runs of a row or column at a time.
    out = np.zeros_like(like)
    out[0], out[-1], out[:, 0], out[:, -1] = like[0], like[-1], like[:, 0], like[:, -1]
    while True:
        before = out.sum()
        for seen, may in ((out, like), (out.T, like.T)):
            for line in range(seen.shape[0]):
                if seen[line].any():
                    runs = np.cumsum(~may[line])
                    seen[line] |= may[line] & np.isin(runs, runs[seen[line]])
        if out.sum() == before: break
    rgba[out] = 0
    return Image.fromarray(rgba)


def retire_hd(path, indices):
    """The web client prefers Data/HD/<library>/<frame>.webp to the library, so those of changed frames step aside.
    Returns how many were renamed to .bak."""
    path, moved = Path(path).resolve(), 0
    data = next((p for p in path.parents if p.name == "Data"), None)
    if not data: return 0
    folder = data / "HD" / path.relative_to(data).with_suffix("")
    for i in indices:
        for old in (folder / f"{i}.webp", folder / f"{i}.png"):
            if old.exists():
                old.replace(f"{old}.bak")
                moved += 1
    return moved
