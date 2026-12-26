"""A drift of snow with a ragged edge, many of which lie over each other on the heights: python3 snow.py OUT"""
import sys

import numpy as np
from PIL import Image, ImageFilter

N = 288
rng = np.random.default_rng(4)


def noise(step):
    small = Image.fromarray((rng.random((N // step + 2, N // step + 2)) * 255).astype(np.uint8))
    return np.asarray(small.resize((N, N), Image.BICUBIC), float) / 255


y, x = np.mgrid[:N, :N] / N * 2 - 1
rough = noise(48) * 0.5 + noise(20) * 0.3 + noise(8) * 0.2
alpha = np.clip((0.62 - np.hypot(x, y * 1.45) + (rough - 0.5) * 0.75) * 5, 0, 1)
light = np.gradient(noise(36) * 0.7 + noise(12) * 0.3, axis=0) * 260                     # small swells, lit from above
shade = np.clip(0.93 + light * 0.022 + (rng.random((N, N)) - 0.5) * 0.035, 0.84, 1)
rgb = np.stack([shade * 238, shade * 243, np.clip(shade * 252 + 3, 0, 255)], 2)
picture = Image.fromarray(np.dstack([rgb, alpha * 235]).astype(np.uint8), "RGBA").resize((144, 144), Image.LANCZOS)
picture.save(f"{sys.argv[1]}/d-snow.webp", quality=88, method=6)
