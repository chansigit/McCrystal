"""Makes the item pictures of what icons.py drew, herbs under their number in Envir/Herbal.txt: python3 pack.py IN OUT"""
import sys
from pathlib import Path

from PIL import Image, ImageEnhance, ImageFilter

SIZE = 96
book = Path(__file__).resolve().parents[2] / "Packs/mir-176/Envir/Herbal.txt"
number = {p[1]: p[0] for p in (line.split("|") for line in book.read_text().splitlines()) if len(p) > 2} | {"蛇胆": "gall"}
out = Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
for path in sorted(Path(sys.argv[1]).glob("*.png")):
    kind, name = (path.stem[:2], path.stem[2:]) if path.stem[:2] in ("p-", "t-", "c-") else ("", path.stem)
    big = Image.open(path).convert("RGBA")
    # A dark edge, so that it stands out from any ground when it is a third of this size.
    edge = big.getchannel("A").filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(1.5)).point(lambda v: v * 3 // 4)
    picture = Image.new("RGBA", big.size, (22, 13, 8, 0))
    picture.putalpha(edge)
    colour = ImageEnhance.Contrast(ImageEnhance.Color(big.convert("RGB")).enhance(1.12)).enhance(1.08).convert("RGBA")
    colour.putalpha(big.getchannel("A"))
    picture.alpha_composite(colour)
    picture.resize((SIZE, SIZE), Image.LANCZOS).save(out / f"{kind}{number.get(name, name)}.webp", quality=90, method=6)
