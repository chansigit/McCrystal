"""Packs what herbs.py drew, under the number each has in Envir/Herbal.txt: python3 pack.py IN OUT"""
import sys
from pathlib import Path

from PIL import Image

book = Path(__file__).resolve().parents[2] / "Packs/mir-176/Envir/Herbal.txt"
number = {p[1]: p[0] for p in (line.split("|") for line in book.read_text().splitlines()) if len(p) > 2}
out = Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
for path in sorted(Path(sys.argv[1]).glob("*.png")):
    picture = Image.open(path).convert("RGBA")
    picture.save(out / f"{path.stem if path.stem[:2] in ('d-', 'm-') else path.stem[:2] + number[path.stem[2:]] if path.stem[:2] in ('p-', 't-', 'c-') else number.get(path.stem, 'gall')}.webp", quality=88, method=6)
