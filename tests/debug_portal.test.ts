import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { allSchools } from '../src/core/schools';
import { DEBUG_GROUPS } from '../src/dev/debugPages';
import { takesStadium, withStadium } from '../src/dev/debugStadium';
import { stadiumByName } from '../src/dev/stadiumMatch';
import { getAllStadiumCatalog } from '../src/render/stadium';
import { createNewGame, game, setGame, startTrialGame, touch } from '../src/game/state';
import { CHEER_SCENES } from '../src/ui/cheerScenes';

const pages = DEBUG_GROUPS.flatMap((g) => g.pages);
const at = (url: string) => new URL(url, 'http://x');

describe('デバッグ用ポータル', () => {
  it('並べたページのファイルがあり、同じ番地は2つない', () => {
    for (const p of pages) {
      const file = at(p.url).pathname;
      if (file !== '/') expect(existsSync(`.${file}`), p.url).toBe(true);
    }
    expect(new Set(pages.map((p) => p.url)).size).toBe(pages.length);
  });
  it('場面の名前が、本体にあるものと合っている', () => {
    const source = readFileSync('src/ui/screens/match.ts', 'utf8');
    for (const p of pages) {
      const play = at(p.url).searchParams.get('play');
      if (play) expect(CHEER_SCENES, p.url).toHaveProperty(play);
      const act = at(p.url).searchParams.get('debug');
      if (act?.includes('-')) expect(source, p.url).toContain(`'${act}':`);
    }
  });
  it('試合の場面は、1つ残らず並んでいる', () => {
    const plays = new Set(pages.map((p) => at(p.url).searchParams.get('play')));
    expect(Object.keys(CHEER_SCENES).filter((id) => !plays.has(id))).toEqual([]);
  });
});

describe('球場の選択', () => {
  it('どの球場を選んでも、番地からその球場が開く', () => {
    const list = getAllStadiumCatalog();
    for (const { spec } of list) {
      const name = at(withStadium('/tv-view.html?play=double', spec.name)).searchParams.get('name')!;
      expect(stadiumByName(list, name).name).toBe(spec.name);
    }
  });
  it('試合の場面だけに入り、ほかの値と#は変わらない', () => {
    for (const p of pages) {
      const [from, to] = [at(p.url), at(withStadium(p.url, '明治神宮野球場'))];
      expect(to.searchParams.get('name'), p.url).toBe(takesStadium(p.url) ? '明治神宮野球場' : from.searchParams.get('name'));
      for (const u of [from, to]) u.searchParams.delete('name');
      expect(to.href).toBe(from.href);
      expect(withStadium(p.url, '')).toBe(p.url);
    }
    expect(takesStadium('/?debug=screen#/main')).toBe(false);
    expect(takesStadium('/?debug=test-tactic&want=homer')).toBe(true);
  });
});

describe('確認用のゲーム', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('セーブデータを書きも消しもしない', () => {
    const store = { getItem: vi.fn(() => null), setItem: vi.fn(), removeItem: vi.fn() };
    vi.stubGlobal('localStorage', store);
    const made = createNewGame(allSchools()[0], '監督', 'debug');
    startTrialGame(made);
    expect(game()).toBe(made);
    touch();
    setGame(made);
    setGame(null);
    expect(store.setItem).not.toHaveBeenCalled();
    expect(store.removeItem).not.toHaveBeenCalled();
  });
});
