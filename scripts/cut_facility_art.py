"""備品の絵（背景がマゼンタの PNG）を切り抜き、public/facility/<名前>.webp（640×640、透明な背景）にする。
使い方：python scripts/cut_facility_art.py PNGのフォルダー public/facility
要るもの：Pillow・numpy
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SIZE, FILL = 640, 0.97  # できあがりの大きさと、物の長い辺が占める割合


def cut(path: Path) -> Image.Image:
    c = np.asarray(Image.open(path).convert('RGB')).astype(float)
    edge = np.concatenate([c[:6].reshape(-1, 3), c[-6:].reshape(-1, 3), c[:, :6].reshape(-1, 3), c[:, -6:].reshape(-1, 3)])
    bg = np.median(edge, axis=0)
    # マゼンタらしさ＝赤と青の低いほうが、緑をどれだけ上回るか。網の目やコップの向こうの背景も抜ける
    pink = np.minimum(c[..., 0], c[..., 2]) - c[..., 1]
    a = 1 - np.clip(pink / (min(bg[0], bg[2]) - bg[1]), 0, 1)
    a = np.clip((a - 0.08) / 0.84, 0, 1)
    # 混ざった背景の色を引いて、物だけの色に戻す
    rgb = np.clip((c - (1 - a[..., None]) * bg) / np.maximum(a, 0.05)[..., None], 0, 255)
    spill = np.clip(np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1], 0, None) * (a < 0.98)
    rgb[..., 0] -= spill
    rgb[..., 2] -= spill
    im = Image.fromarray(np.dstack([rgb, a * 255]).round().astype(np.uint8), 'RGBA')
    ys, xs = np.where(a > 0.1)
    im = im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    k = SIZE * FILL / max(im.size)
    # 透明な所の色がにじまないよう、色に濃さを掛けてから縮める
    im = im.convert('RGBa').resize((round(im.width * k), round(im.height * k)), Image.LANCZOS).convert('RGBA')
    out = Image.new('RGBA', (SIZE, SIZE))
    out.paste(im, ((SIZE - im.width) // 2, (SIZE - im.height) // 2))
    return out


if __name__ == '__main__':
    src, dst = Path(sys.argv[1]), Path(sys.argv[2])
    for f in sorted(src.glob('*.png')):
        cut(f).save(dst / f'{f.stem}.webp', quality=88, method=6)
        print(f.stem)
