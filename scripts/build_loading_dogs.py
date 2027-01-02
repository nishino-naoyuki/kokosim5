"""ロード画面の犬の絵を作る。GIF（440×440）から同じコマを省き、8コマずつ並べた1枚の WebP にする。

  python3 scripts/build_loading_dogs.py GIFのあるフォルダー

puppy_jump.gif・puppy_rest.gif・puppy_tumble.gif → public/loading/dog_jump.webp など。
出てくる順に番号を付けるので、src/ui/loadingWalk.ts のコマの番号と合う。走りの8コマは、どの絵も 0〜7。
"""
import hashlib
import os
import sys
from PIL import Image

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'loading')
# 元の絵の中で使う範囲（左・上・右・下）。下はどれも地面。cell は1コマの大きさ（画面の大きさの1.5倍）
SHEETS = {
    'jump': ((34, 1, 418, 403), (204, 213)),
    'rest': ((34, 59, 418, 403), (204, 183)),
    'tumble': ((23, 59, 424, 403), (213, 183)),
}
COLS = 8

for name, (box, cell) in SHEETS.items():
    gif = Image.open(os.path.join(sys.argv[1], f'puppy_{name}.gif'))
    seen, frames = set(), []
    for i in range(gif.n_frames):
        gif.seek(i)
        f = gif.convert('RGBA')
        key = hashlib.md5(f.tobytes()).hexdigest()
        if key not in seen:
            seen.add(key)
            # 足が地面より下に出るコマは、切れないように、出た分だけ上げる
            sink = max(0, f.getchannel('A').getbbox()[3] - box[3])
            frames.append(f.crop((box[0], box[1] + sink, box[2], box[3] + sink)).resize(cell, Image.LANCZOS))
    sheet = Image.new('RGBA', (cell[0] * COLS, cell[1] * ((len(frames) + COLS - 1) // COLS)))
    for i, f in enumerate(frames):
        sheet.paste(f, (i % COLS * cell[0], i // COLS * cell[1]))
    path = os.path.join(OUT, f'dog_{name}.webp')
    sheet.save(path, quality=80, method=6)
    print(name, len(frames), sheet.size, os.path.getsize(path))
