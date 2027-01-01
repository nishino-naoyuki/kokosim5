import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** public/ のうち、開発用のページだけが使うもの。ゲームは使わないので、本番のビルドには入れない */
const DEV_ONLY = ['batting', 'batting_storyboard.html', 'sprite_viewer.html'];

/** 本番のビルドから、開発用の絵とページを外す（元のファイルは public/ に残る） */
export function trimBuildPlugin(): Plugin {
  let [root, out] = ['', ''];
  return {
    name: 'trim-build',
    apply: 'build',
    configResolved(c) {
      root = c.root;
      out = join(c.root, c.build.outDir);
    },
    closeBundle() {
      // public/assets は、ビルドしたプログラムと同じ assets に入るので、元からあるものだけを消す
      const art = readdirSync(join(root, 'public/assets')).map((f) => `assets/${f}`);
      for (const f of [...DEV_ONLY, ...art]) rmSync(join(out, f), { recursive: true, force: true });
    },
  };
}
