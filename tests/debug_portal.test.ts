import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { allSchools } from '../src/core/schools';
import { DEBUG_GROUPS } from '../src/dev/debugPages';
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
