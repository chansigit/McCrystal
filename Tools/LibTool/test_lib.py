"""python3 -m unittest discover -s Tools/LibTool"""
import io
import struct
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from mirlib import ACTIONS, Animation, Frame, Layer, Library, cut_out, pack_pixels, retire_hd, unpack_pixels


def noise(w, h, seed=1):
    pixels = np.random.default_rng(seed).integers(1, 256, (h, w, 4), np.uint8)
    pixels[0, 0] = 0
    return Image.fromarray(pixels)


def sample():
    first = Frame(x=-3, y=-48, shadow_x=2, shadow_y=5, shadow=1, mask=Layer(x=1, y=2))
    first.put(noise(7, 5))
    first.mask.put(noise(7, 5, 2))
    last = Frame(x=9)
    last.put(noise(1, 3, 3))
    return Library([first, Frame(), last], [Animation(9, 0, 6, 4, 100, 1, 2, 3, 4, True, False)])


class LibraryTest(unittest.TestCase):
    def same(self, a, b):
        self.assertEqual(a.describe(), b.describe())
        for f, g in zip(a.frames, b.frames):
            for p, q in ((f, g), (f.mask, g.mask)):
                self.assertEqual(p is None or p.blank, q is None or q.blank)
                if p and not p.blank: self.assertEqual(p.image().tobytes(), q.image().tobytes())

    def test_round_trip(self):
        blob = sample().dump()
        self.assertEqual(Library.parse(blob).dump(), blob)
        self.same(sample(), Library.parse(blob))
        old = Library(sample().frames, [], 2)
        self.assertEqual(Library.parse(old.dump()).version, 2)
        self.same(old, Library.parse(old.dump()))

    def test_pictures_and_back(self):
        library = sample()
        pictures = [(f"{i:05}{tail}.png", layer.image()) for i, f in enumerate(library.frames)
                    for layer, tail in ((f, ""), (f.mask, "-mask")) if layer and not layer.blank]
        self.same(library, Library.build(pictures, library.describe()))

    def test_pixels(self):
        image = Image.fromarray(np.array([[[9, 8, 7, 0], [0, 0, 0, 255], [1, 2, 3, 128]]], np.uint8))
        # Colour under a clear pixel would come out solid in the game.
        self.assertEqual(np.array(unpack_pixels(pack_pixels(image), 3, 1)).tolist(), [[[0, 0, 0, 0], [0, 0, 0, 255], [1, 2, 3, 128]]])

    def test_names_and_places(self):
        dot = noise(2, 2)
        self.assertEqual([f.blank for f in Library.build([("3.png", dot), ("0.jpg", dot)]).frames], [False, True, True, False])
        wide = noise(5, 2)
        self.assertEqual([f.width for f in Library.build([("a10.png", wide), ("a9.png", dot)]).frames], [2, 5])
        for names in (("1.png", "01.jpg"), ("999999.png", "0.png")):
            with self.assertRaises(ValueError): Library.build([(n, dot) for n in names])

    def test_background(self):
        picture = np.full((9, 9, 3), 250, np.uint8)
        picture[2:7, 2:7] = (200, 0, 0)
        picture[4, 4] = 250  # white inside the figure stays
        out = io.BytesIO()
        Image.fromarray(picture).save(out, "JPEG", quality=100, subsampling=0)
        alpha = np.array(cut_out(Image.open(out).convert("RGBA"), "auto"))[..., 3]
        self.assertTrue((alpha[2:7, 2:7] == 255).all() and alpha.sum() == 25 * 255)
        frame = Library.build([("a.jpg", Image.open(out))], key="white", trim=True, x=-10).frames[0]
        self.assertEqual((frame.width, frame.height, frame.x, frame.y), (5, 5, -8, 2))

    def test_bad_files(self):
        blob = sample().dump()
        for bad in (b"", b"junk", blob[:60], struct.pack("<iii", 1, 0, 0), struct.pack("<iii", 3, -1, 0)):
            with self.assertRaises(ValueError): Library.parse(bad)

    def test_backup_and_hd(self):
        with tempfile.TemporaryDirectory() as folder:
            path, hd = Path(folder) / "Data/CArmour/00.Lib", Path(folder) / "Data/HD/CArmour/00"
            hd.mkdir(parents=True)
            for i in (1, 2): (hd / f"{i}.webp").touch()
            self.assertIsNone(sample().write(path))
            first = path.read_bytes()
            self.assertIsNotNone(Library().write(path))
            self.assertIsNone(sample().write(path))
            self.assertEqual(Path(f"{path}.bak").read_bytes(), first)
            self.assertEqual(retire_hd(path, [2, 7]), 1)
            self.assertEqual(sorted(p.name for p in hd.iterdir()), ["1.webp", "2.webp.bak"])

    def test_actions_are_the_game_s(self):
        source = (Path(__file__).resolve().parents[2] / "Shared/Enums.cs").read_text("utf-8-sig")
        body = source.split("enum MirAction : byte")[1].split("}")[0].strip().lstrip("{")
        self.assertEqual([w.strip() for w in body.split(",") if w.strip()], ACTIONS)


if __name__ == "__main__": unittest.main()
