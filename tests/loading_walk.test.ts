import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COLS, lapCss, pickLaps, WALK_NAMES, WALKS, walkTimeline } from '../src/ui/loadingWalk';

/** WebP（VP8X）の幅と高さ */
const sizeOf = (file: string): [number, number] => {
  const b = readFileSync(file);
  expect(b.toString('latin1', 12, 16)).toBe('VP8X');
  return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
};

describe('ロード画面の犬', () => {
  it('現れるたびに動きが替わる。4つとも出て、同じものは続かない', () => {
    let seed = 1;
    const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const orders = new Set<string>();
    for (let k = 0; k < 400; k++) {
      const last = WALK_NAMES[k % 4];
      const { first, loop } = pickLaps(WALK_NAMES, last, dice);
      const seen = [last, first, ...loop, ...loop];
      for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]);
      expect([...loop].sort()).toEqual([...WALK_NAMES].sort());
      orders.add([first, ...loop].join());
    }
    expect(orders.size).toBe(4 * 3 * 6);
  });
  it('使える絵が少ないときは、その中だけで回す', () => {
    expect(pickLaps(['rest'], 'rest', () => 0.5)).toEqual({ first: 'rest', loop: ['rest'] });
    expect(pickLaps(['run', 'jump'], null, () => 0)).toEqual({ first: 'run', loop: ['jump', 'run'] });
  });
  it('絵の大きさがコマの数と合い、どれも250KBより軽い', () => {
    for (const n of WALK_NAMES) {
      const { file, frames, cell } = WALKS[n];
      const path = `public/loading/${file}`;
      expect(existsSync(path), path).toBe(true);
      expect(statSync(path).size).toBeLessThan(250_000);
      const [w, h] = sizeOf(path);
      expect(w / COLS / (h / Math.ceil(frames / COLS)), n).toBeCloseTo(cell[0] / cell[1], 1);
    }
  });
  it('右から左へ渡りきり、戻らない。表にあるコマだけを使い、見せ場は全部のコマを見せる', () => {
    for (const n of WALK_NAMES) for (const first of [true, false]) {
      const { art, go } = walkTimeline(n, first);
      expect(go[0]).toEqual({ at: 0, moved: 0, lead: 0 });
      expect(go.at(-1)!.at).toBeCloseTo(1, 6);
      expect(go.at(-1)!.moved).toBeCloseTo(1, 6);
      for (let i = 1; i < go.length; i++) {
        expect(go[i].at).toBeGreaterThan(go[i - 1].at);
        expect(go[i].moved).toBeGreaterThanOrEqual(go[i - 1].moved);
      }
      expect(new Set(art.map((a) => a.frame))).toEqual(new Set(Array.from({ length: WALKS[n].frames }, (_, i) => i)));
      expect(lapCss(n, 'k', first ? 0 : 3, first ? 0 : 20)).not.toMatch(/NaN|undefined/);
    }
  });
  it('ボールは、犬が止まっている間も同じ速さで進む', () => {
    for (const n of WALK_NAMES) for (const first of [true, false]) {
      const { go } = walkTimeline(n, first);
      const speeds = go.slice(1).map((g, i) => (g.moved + g.lead - go[i].moved - go[i].lead) / (g.at - go[i].at));
      for (const v of speeds) expect(v).toBeCloseTo(speeds[0], 6);
      if (n === 'run' || n === 'jump') expect(go.at(-1)!.lead).toBeCloseTo(0, 9);
      else expect(go.at(-1)!.lead).toBeGreaterThan(0.2);
    }
  });
  it('コケたとき・休むときは止まり、走るとき・跳ぶときは止まらない。見せ場は1秒以内に始まる', () => {
    for (const n of WALK_NAMES) {
      const { sec, art, go } = walkTimeline(n, true);
      const still = go.slice(1).reduce((s, g, i) => s + (g.moved - go[i].moved < 1e-9 ? g.at - go[i].at : 0), 0) * sec;
      if (n === 'run' || n === 'jump') expect(still).toBe(0);
      else expect(still).toBeGreaterThan(1);
      const act = art.find((a) => a.frame >= COLS);
      if (act) expect(act.at * sec).toBeLessThan(1);
      // ふせているコマ・おすわりのコマの間は、横へ動かない
      if (n === 'tumble' || n === 'rest') for (const a of art.filter((x) => (n === 'tumble' ? x.frame >= 12 && x.frame <= 16 : x.frame >= 9 && x.frame <= 21))) {
        const i = go.findIndex((g) => g.at > a.at + 1e-9);
        expect(go[i].moved - go[i - 1].moved).toBeLessThan(1e-9);
      }
    }
  });
});
