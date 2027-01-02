import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildLineup } from '../src/core/lineup';
import { simulateGame, type TeamProfile } from '../src/core/matchSim';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { schoolsOf } from '../src/core/schools';
import type { Player } from '../src/core/types';
import { cupsToDraft, makeDraft, refreshFame, type CupDraft } from '../src/game/fame';
import type { FameJob } from '../src/game/fame.worker';
import { matchToday } from '../src/game/qualifier';
import { advanceGame, createNewGame, finishOfficialMatch, game, setGame } from '../src/game/state';
import { keepFameReady } from '../src/ui/fameKeeper';

/** 裏の計算の代わり。頼まれた大会を、あとで1つずつ返す */
class SlowWorker {
  static jobs = 0;
  onmessage: ((e: { data: CupDraft }) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(job: FameJob): void {
    SlowWorker.jobs++;
    const data = makeDraft(structuredClone(job.world), job.cup);
    setTimeout(() => this.onmessage?.({ data }), 0);
  }
  terminate(): void {}
}
beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.stubGlobal('Worker', SlowWorker);
});
afterEach(() => vi.unstubAllGlobals());

/** アプリを開き直して夏の大会の試合をすると、最後の1球の映像の前に、全国の大会を計算して何十秒も止まっていた */
it('自校の試合のあとは、よその大会の計算を待たない。名声度の順位は、裏の計算が済んでから同じ中身で作る', async () => {
  const g = createNewGame(schoolsOf('鳥取県')[0], null, 'fame-soon');
  g.quota.unlimited = true;
  g.assignments = Object.fromEntries(g.roster.map((p) => [p.id, 'REST' as const]));
  g.date = { year: 2026, month: 7, day: 1 };
  setGame(g);
  while (!matchToday(game())) advanceGame(1);
  // 開き直したあと：裏で計算しておいた大会は、別のゲームを開くと捨てられる
  const s = structuredClone(game());
  s.worldSeed = `${s.worldSeed}-again`;
  delete s.season!.fame;
  setGame(s);
  const now = game();
  const { match } = matchToday(now)!;
  expect(cupsToDraft(now, 0).length).toBeGreaterThan(20);

  const side = (id: string, roster: Player[]): TeamProfile => ({ id, name: id, lineup: buildLineup(roster).map((l) => roster.find((p) => p.id === l.playerId)!), pitchers: roster.filter((p) => p.position === 'P') });
  const result = simulateGame(side(match.opponent.id, createOpponentRoster(now.worldSeed, match.opponent, 2026)), side(now.school.id, now.roster), new Rng('soon'));
  expect(finishOfficialMatch(result)).toBe(true);
  // 計算は1つも進んでいない
  const left = cupsToDraft(now, 0).length;
  expect(left).toBeGreaterThan(20);
  expect(now.season!.fame!.due).toBe(true);
  expect(now.season!.fame!.table).toBeUndefined();

  // 試合の画面の間は休み、ふつうの画面に戻ってから進める
  keepFameReady('match');
  expect(SlowWorker.jobs).toBe(0);
  keepFameReady('main');
  await vi.waitFor(() => expect(now.season!.fame!.due).toBeUndefined(), { timeout: 100_000, interval: 20 });
  const later = structuredClone(now.season!.fame!.table);
  refreshFame(now);
  expect(later).toEqual(now.season!.fame!.table);
  keepFameReady('match');
}, 120_000);
