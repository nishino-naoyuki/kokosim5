import { isDeepStrictEqual } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fromGraphJson, toGraphJson } from '../src/core/graphJson';
import { Rng } from '../src/core/rng';
import { schoolsOf } from '../src/core/schools';
import { billingTitles, createFixture, type Fixture } from '../src/game/fixture';
import { film, filmChampion, filmedCount, filmedTape, filmState, resumeFilming, saveFilmed, startFilming } from '../src/game/filming';
import { currentLineup } from '../src/game/lineup';
import { createNewGame, game, setGame } from '../src/game/state';
import { trimFixture } from '../src/game/suspend';
import { makeTape, PatchReader, PatchWriter, Recorder, TapePlayer, type Tape, type TapeOwner } from '../src/game/tape';
import { manageCpuTactics } from '../src/match/cpuTactics';
import { createLiveMatch, pinchHit, stepPitch } from '../src/match/engine';
import type { LiveMatchState, PitchOutcome } from '../src/match/types';
import { PRACTICE_STADIUMS } from '../src/render/stadium';
import { playVideo, renderMatchScreen } from '../src/ui/screens/match';
import { renderRecords } from '../src/ui/screens/records';
import { actions } from '../src/ui/core';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** 見る側で既定の値に戻すもの・残さないもの */
const LEFT_OUT = ['speed', 'pauseOnPinch', 'pauseOnChance', 'autoPauseTrigger', 'playLog', 'cpuShift', 'cpuAlert', 'devDefenseOverride'];
/** そのときの姿を、つながりごと写しておく */
const copyOf = (m: LiveMatchState): LiveMatchState => fromGraphJson(toGraphJson(m)) as LiveMatchState;
const shown = (m: LiveMatchState): object => Object.fromEntries(Object.entries(m).filter(([k]) => !LEFT_OUT.includes(k)));

interface Shot { kind: string; m: LiveMatchState; outcome?: PitchOutcome }
function setUp(seed: string): { m: LiveMatchState; f: Fixture; own: TapeOwner } {
  setGame(createNewGame(schoolsOf('鳥取県')[0], null, seed));
  const s = game();
  const f = createFixture(s, schoolsOf('鳥取県')[1], PRACTICE_STADIUMS.practiceA);
  const m = createLiveMatch({
    matchId: `m-${seed}`, ...billingTitles(f.billing), mercyRule: f.mercyRule, stadium: f.stadium,
    teamA: { id: f.opponent.id, name: f.opponent.name, prefecture: f.opponent.prefecture, isPlayerTeam: false, roster: f.roster, starters: f.starters, tired: f.tired, restAhead: f.restAhead, uniform: f.opponent.uniform },
    teamB: { id: s.school.id, name: s.school.name, prefecture: s.school.prefecture, isPlayerTeam: true, roster: s.roster, starters: currentLineup(), uniform: s.school.uniform },
  });
  return { m, f: trimFixture(f, m), own: { school: s.school, jersey: { [s.roster[0].id]: 1 }, month: 7 } };
}
/** 1試合を録る。cut 球で中断し、読み直した別のデータで続ける */
function record(seed: string, cut = 0): { tape: Tape; shots: Shot[]; slowest: number; mean: number } {
  const made = setUp(seed);
  let { m } = made;
  const { f, own } = made;
  const rng = new Rng(seed);
  let rec = new Recorder(m.matchId);
  const shots: Shot[] = [];
  const times: number[] = [];
  let entries = rec.entries;
  const add = (kind: 'START' | 'BEFORE' | 'PITCH' | 'CHANGE', outcome?: PitchOutcome) => {
    const at = performance.now();
    rec.add(kind, m, f, own, outcome ? { outcome } : {});
    times.push(performance.now() - at);
    shots.push({ kind, m: copyOf(m), outcome: outcome && (fromGraphJson(toGraphJson(outcome)) as PitchOutcome) });
  };
  add('START');
  for (let n = 1; !m.isGameOver && n < 900; n++) {
    if (n === 40) {
      expect(pinchHit(m, m.teamB.id, 0, m.teamB.bench.find((p) => p.position !== 'P')!.id)).toBe(true);
      add('CHANGE');
    }
    if (n === cut) {
      m = copyOf(m);
      rec = new Recorder(m.matchId, entries.length);
      entries = [...entries];
    }
    add('BEFORE');
    manageCpuTactics(m, rng);
    add('PITCH', stepPitch(m, rng));
    if (cut && n >= cut) entries.push(...rec.entries.splice(0));
  }
  return { tape: makeTape(`v-${seed}`, m, f, entries, '2026-05-10', (t) => t), shots, slowest: Math.max(...times), mean: times.reduce((a, b) => a + b) / times.length };
}

describe('変わった所だけを残す書き方', () => {
  it('同じものは同じもののまま、その場で書き変わる', () => {
    const p: Record<string, unknown> = { name: '投手', at: undefined, x: -0, inf: Infinity };
    const src: Record<string, any> = { a: [p], b: [p, null], by: new Map([['k', p]]), set: new Set([1]) };
    src.self = src;
    const w = new PatchWriter();
    const r = new PatchReader();
    const first = r.read(w.write(src)) as any;
    expect(first).toEqual(src);
    expect(Object.is(first.a[0].x, -0)).toBe(true);
    const held = first.a[0];
    p.name = '捕手';
    delete p.at;
    src.b.length = 1;
    src.a.push({ n: 1 });
    src.by.set('z', 2);
    src.set.add('y');
    const second = r.read(w.write(src)) as any;
    expect(second).toBe(first);
    expect(second.a[0]).toBe(held);
    expect(second.by.get('k')).toBe(held);
    expect(second.self).toBe(second);
    expect(second).toEqual(src);
    expect('at' in held).toBe(false);
    expect(w.write(src).length).toBeLessThan(20);
  });
});

describe('試合の録画', () => {
  it('1球ごとの状態と結果が、試合のときと全部同じに戻る', () => {
    const { tape, shots, mean, slowest } = record('tape-a');
    const size = tape.entries.reduce((n, e) => n + e.line.length, 0);
    console.log(`録画 ${tape.head.pitches}球 ${(size / 1024).toFixed(0)}KB、1回の記録 平均${mean.toFixed(2)}ms・最大${slowest.toFixed(1)}ms`);
    expect(size).toBeLessThan(1024 * 1024);
    const player = new TapePlayer({ head: tape.head, entries: JSON.parse(JSON.stringify(tape.entries)) });
    for (const shot of shots) {
      expect(player.upcoming).toBe(shot.kind);
      const frame = player.next();
      expect(isDeepStrictEqual(shown(frame.m), shown(shot.m)), `${shot.m.inning}回`).toBe(true);
      expect(isDeepStrictEqual(frame.outcome, shot.outcome)).toBe(true);
    }
    expect(player.upcoming).toBeNull();
  });

  it('中断をはさんでも、続きまで同じに戻る', () => {
    const { tape, shots } = record('tape-b', 60);
    const player = new TapePlayer(tape);
    expect(tape.entries.length).toBe(shots.length);
    for (const shot of shots) expect(isDeepStrictEqual(shown(player.next().m), shown(shot.m))).toBe(true);
  });

  it('回の頭と名場面へ飛べる。戻ることもできる', () => {
    const { tape, shots } = record('tape-c');
    const { head } = tape;
    expect(head.halves.slice(0, 2).map(([, i, b]) => [i, b])).toEqual([[1, false], [1, true]]);
    expect(head.scenes.length).toBeGreaterThan(0);
    const player = new TapePlayer(tape);
    const last = head.halves.at(-1)!;
    for (const [at, inning, bottom] of [last, head.halves[1], head.halves[0]]) {
      const { m } = player.seek(at);
      expect([m.inning, m.isBottom, m.outs]).toEqual([inning, bottom, 0]);
    }
    for (const [at] of head.scenes) {
      const { m } = player.seek(at);
      const done = shots[player.index];
      expect(player.upcoming).toBe('PITCH');
      expect(done.m.book.plays.length).toBeGreaterThan(m.book.plays.length);
    }
  });

  it('見ても、ゲームの記録は変わらず、終わると記録室へ戻る', () => {
    vi.stubGlobal('location', { hash: '#/records' });
    vi.stubGlobal('document', { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null });
    vi.stubGlobal('window', { innerWidth: 720, innerHeight: 360, addEventListener: () => undefined });
    const { tape } = record('tape-d');
    const before = JSON.stringify(game());
    const btn = { dataset: {} } as unknown as HTMLElement;
    expect(playVideo(tape, tape.head.scenes[0][0])).toBe(true);
    expect(location.hash).toBe('#/match');
    const html = renderMatchScreen();
    expect(html).toContain('録画の操作');
    for (const act of ['call-time', 'toggle-tactics-drawer"', 'suspend-match']) expect(html).not.toContain(`data-act="${act}`);
    actions['video-close'](btn, {} as Event);
    expect(location.hash).toBe('#/records');
    expect(JSON.stringify(game())).toBe(before);
  });

  it('置き場所が使えなくても、試合は続けられる', async () => {
    const { m, f } = setUp('tape-e');
    startFilming(m, f);
    expect(filmedCount(m)).toBe(1);
    expect(filmState()).toBe('NONE');
    film('BEFORE', m);
    film('PITCH', m, { outcome: stepPitch(m, new Rng('x')) });
    m.isGameOver = true;
    expect(filmState()).toBe('READY');
    filmChampion(m, '3年ぶり2回目');
    expect((await filmedTape((t) => t))!.head).toMatchObject({ champion: '3年ぶり2回目', pitches: 1 });
    expect((await filmedTape((t) => t))!.head.from).toBeUndefined();
    expect(await saveFilmed((t) => t)).toBe('FAIL');
    // 前の分が読めないときは、続きだけの録画になる
    resumeFilming(m, f, 9);
    film('PITCH', m, {});
    expect((await filmedTape((t) => t))!.head.from).toBe('1回表');
  });
});

describe('記録室のメニュー', () => {
  it('分類は4つで、分類ごとに最後に見た画面へ戻る', () => {
    vi.stubGlobal('window', { innerWidth: 720, innerHeight: 360 });
    setUp('menu');
    const press = (act: string, v: string) => actions[act]({ dataset: { v } } as unknown as HTMLElement, {} as Event);
    press('rec-group', 'OWN');
    expect(renderRecords()).toContain('data-v="HISTORY"');
    press('rec-tab', 'TEAM');
    renderRecords();
    press('rec-group', 'VIDEO');
    expect(renderRecords()).toContain('録画を読み込んでいます');
    press('rec-group', 'OWN');
    expect(renderRecords()).toContain('class="on" aria-pressed="true" data-act="rec-tab" data-v="TEAM"');
    expect(renderRecords().match(/data-act="rec-group"/g)).toHaveLength(4);
  });
});
