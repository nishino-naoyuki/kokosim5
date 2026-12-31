import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STADIUM_ALIAS_TEXT } from '../src/data/stadiumAliases';
import { renameCups } from '../src/game/cupNames';
import { getAllStadiumCatalog, PRACTICE_STADIUMS } from '../src/render/stadium';
import { stadiumName } from '../src/render/stadiumName';
import { findStadiums } from '../src/render/stadiumTour';

const catalog = getAllStadiumCatalog();
const names = [...new Set(catalog.map((e) => e.spec.name))];
const madeUp = new Set<string>(Object.values(PRACTICE_STADIUMS).map((s) => s.name));
const real = names.filter((n) => !madeUp.has(n));

describe('画面に出す球場名', () => {
  it('実在の球場はすべて別の名前になり、ほかの球場と重ならず、本当の名前を含まない', () => {
    expect(real.length).toBeGreaterThan(300);
    for (const n of real) {
      expect(stadiumName(n), n).not.toBe(n);
      expect(real.filter((r) => stadiumName(n).includes(r)), n).toEqual([]);
    }
    expect(new Set(names.map(stadiumName)).size).toBe(names.length);
    for (const n of madeUp) expect(stadiumName(n)).toBe(n);
  });

  it('対応表に、球場の一覧にない名前や、同じ行の繰り返しがない', () => {
    const left = STADIUM_ALIAS_TEXT.trim().split('\n').map((l) => l.split('=')[0]);
    expect(left.filter((n) => !names.includes(n))).toEqual([]);
    expect(new Set(left).size).toBe(left.length);
  });

  it('新しい名前でも、本当の名前でも探せる', () => {
    for (const word of ['大志園', '甲子園']) expect(findStadiums(catalog, '', word).map((i) => catalog[i].spec.name)).toContain('阪神甲子園球場');
  });
});

describe('大会名', () => {
  it('前のセーブの題名と日記は、新しい名前になる。球場をひく名前と校名は変えない', () => {
    expect(renameCups('夏の甲子園 決勝／春の甲子園／阪神甲子園球場／甲子園南')).toBe('夏の大志園 決勝／春の大志園／阪神甲子園球場／甲子園南');
  });

  it('画面に出す文字に「甲子園」が残っていない（球場をひく名前と、コメントを除く）', () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : f.name.endsWith('.ts') ? [join(dir, f.name)] : []));
    const left = ['src/ui', 'src/game', 'src/core', 'src/match', 'src/render/ceremony', 'src/data'].flatMap(files).filter((f) => !/stadiumAliases|cupNames/.test(f)).flatMap((f) =>
      readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, '').replaceAll('阪神甲子園球場', '')).filter((l) => l.includes('甲子園')).map((l) => `${f}: ${l.trim().slice(0, 80)}`));
    expect(left).toEqual([]);
  });
});
