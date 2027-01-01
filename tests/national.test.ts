import { linesOf, patternOf } from '../src/core/uniformLines';
import { nationUniform } from '../src/data/nationKits';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toUtc } from '../src/core/calendar';
import { overall, validStarters } from '../src/core/lineup';
import { codeOf, gapOf, isNationName, nationRoster } from '../src/core/nationTeam';
import { gameResultOf } from '../src/match/book';
import { autoPick, pickProblem } from '../src/core/nationPick';
import { Rng } from '../src/core/rng';
import { schoolsOf, allSchools } from '../src/core/schools';
import type { TournamentSquad } from '../src/core/tournamentSim';
import { playU18, squadLevel, stageOfMatch, standingsOf, u18Dates, u18Groups, u18KindOf, U18_FORMAT } from '../src/core/u18Cup';
import { pitchesAllowed, restDaysOf, u18RulesOf } from '../src/core/u18Rules';
import { NATION, NATIONS } from '../src/data/nations';
import { createCupFixture } from '../src/game/cupMatch';
import { currentLineup } from '../src/game/lineup';
import { candidatesOf, decidePick, FUKUOKA_DOME, nationalCup, nationalRun, nationalToday, nationalVenue, TOKYO_DOME, trialNational, u18Number } from '../src/game/national';
import { createNewGame, finishOfficialMatch, game, isNationalView, setGame, setNationalView } from '../src/game/state';
import { setSuspendStore, suspendedInfo, suspendedNational, writeSuspended } from '../src/game/suspend';
import { createLiveMatch, stepPitch } from '../src/match/engine';
import { MLB_PARKS } from '../src/render/mlb';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  setNationalView(false);
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});

const fresh = (prefecture = '愛知県', seed = 'national') => {
  const s = createNewGame(schoolsOf(prefecture)[0], null, seed);
  s.quota.unlimited = true;
  s.assignments = Object.fromEntries(s.roster.map((p) => [p.id, 'REST' as const]));
  setGame(s);
  return s;
};
let japanMade: TournamentSquad | null = null;
/** 自動で選んだ日本代表 */
function japanSquad(): TournamentSquad {
  if (japanMade) return japanMade;
  const s = fresh();
  s.date = { year: 2026, month: 8, day: 23 };
  trialNational(s);
  const { roster, lineup } = s.national!.team!;
  return (japanMade = { roster, starters: lineup! });
}

describe('規則', () => {
  it('9回制・10回からタイブレーク・5回10点差（アジアは4回15点差も）・105球', () => {
    expect(u18RulesOf('WORLD')).toMatchObject({ innings: 9, tiebreak: 10, mercy: [[5, 10]], pitchMax: 105 });
    expect(u18RulesOf('ASIA')).toMatchObject({ innings: 9, tiebreak: 10, mercy: [[5, 10], [4, 15]], pitchMax: 105 });
  });
  it('投げた球数に応じて休み、連投の合計が41球以上なら休む', () => {
    expect([40, 41, 55, 56, 75, 76, 90, 91, 105].map(restDaysOf)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
    const on = (...p: [number, number][]) => p.map(([day, pitches]) => ({ day, pitches }));
    expect(pitchesAllowed(undefined, 5)).toBe(105);
    expect(pitchesAllowed(on([1, 95]), 5)).toBe(0);
    expect(pitchesAllowed(on([1, 95]), 6)).toBe(105);
    expect(pitchesAllowed(on([3, 20], [4, 20]), 5)).toBe(65);
    expect(pitchesAllowed(on([3, 20], [4, 21]), 5)).toBe(0);
    expect(pitchesAllowed(on([2, 10], [3, 10], [4, 10]), 5)).toBe(0);
  });
});

describe('大会の形', () => {
  it('偶数の年はアジア大会、奇数の年は世界大会で、1年目が第1回', () => {
    expect([2026, 2027, 2028, 2029].map((y) => [u18KindOf(y), u18Number(y)])).toEqual([['ASIA', 1], ['WORLD', 1], ['ASIA', 2], ['WORLD', 2]]);
  });
  it('出場国と組：アジアは決まった8か国、世界は大陸ごとの枠で12か国', () => {
    expect(u18Groups('w', 'ASIA', 2026).flat().sort()).toEqual(['HKG', 'JPN', 'KOR', 'PHI', 'SGP', 'SRI', 'THA', 'TPE']);
    for (const y of [2027, 2029, 2031]) {
      const codes = u18Groups('w', 'WORLD', y).flat();
      expect(new Set(codes).size).toBe(12);
      const zones = codes.map((c) => NATION.get(c)!.zone);
      expect(['ASIA', 'AMERICAS', 'EUROPE', 'OCEANIA', 'AFRICA'].map((z) => zones.filter((x) => x === z).length)).toEqual([4, 4, 2, 1, 1]);
      expect(codes).toContain('JPN');
    }
  });
  it.each([2026, 2027])('%i年：総当たり→スーパーラウンド（別の組とだけ対戦）→決勝・3位決定戦と進み、同じ種なら同じ結果になる', (year) => {
    const kind = u18KindOf(year);
    const { size, through } = U18_FORMAT[kind];
    const days = u18Dates(kind, year).map((d) => toUtc(d) / 86_400_000);
    const japan = japanSquad();
    const run = playU18('w', year, japan, days);
    expect(run.order).toHaveLength(size * 2);
    const count = (stage: string) => run.bracket.matches.flat().filter((m) => stageOfMatch(kind, m) === stage).length;
    expect([count('GROUP'), count('SUPER'), count('LOWER'), count('FINAL'), count('THIRD')]).toEqual([size * (size - 1), through * through, kind === 'WORLD' ? 9 : 0, 1, 1]);
    const groupOf = (id: string) => run.groups.findIndex((g) => g.some((r) => r.id === id));
    for (const m of run.bracket.matches.flat()) if (['SUPER', 'LOWER'].includes(stageOfMatch(kind, m))) expect(groupOf(m.a!.id)).not.toBe(groupOf(m.b!.id));
    const [final] = run.bracket.matches.at(-1)!;
    expect(run.super.slice(0, 2).map((r) => r.id).sort()).toEqual([final.a!.id, final.b!.id].sort());
    expect(final.winner!.id).toBe(run.order[0]);
    // 球数制限と休みを守る
    for (const [, list] of run.mound) for (const o of list) {
      expect(o.pitches).toBeLessThan(120);
      expect(pitchesAllowed(list.filter((x) => x.day < o.day), o.day)).toBeGreaterThan(0);
    }
    expect(playU18('w', year, japan, days).order).toEqual(run.order);
    expect(playU18('w', year, japan, days, { rounds: 2 }).results.size).toBe(size * 2);
  });
  it('順位：勝ち数が並んだら直接対決、三すくみなら1回あたりの得失点差', () => {
    const g = (a: string, b: string, sa: number, sb: number) => {
      const box = (er: number) => ({ bat: [], pit: [['p', { outs: 27, er }]] });
      return { a, b, g: { scoreA: sa, scoreB: sb, winnerId: sa > sb ? a : b, boxA: box(sb), boxB: box(sa) } as never };
    };
    expect(standingsOf(['A', 'B', 'C'], [g('A', 'B', 1, 2), g('A', 'C', 9, 0), g('B', 'C', 0, 0.5)], 's').at(0)!.w).toBe(1);
    const three = [g('A', 'B', 5, 0), g('B', 'C', 2, 0), g('C', 'A', 1, 0)];
    expect(standingsOf(['A', 'B', 'C'], three, 's').map((r) => r.id)).toEqual(['A', 'C', 'B']);
    const two = [g('A', 'B', 0, 1), g('A', 'C', 9, 0), g('B', 'D', 0, 9), g('C', 'D', 1, 2), g('B', 'C', 5, 4), g('A', 'D', 3, 2)];
    expect(standingsOf(['A', 'B', 'C', 'D'], two, 's').slice(0, 3).map((r) => r.w)).toEqual([2, 2, 2]);
  });
  it('球場：アジアは東京ドームとPayPayドーム、世界は東京ドームのあとMLBの球場（試合ごとに変わり、開き直しても同じ）', () => {
    expect([nationalVenue('w', 2026, { round: 0, index: 0 }), nationalVenue('w', 2026, { round: 0, index: 2 }), nationalVenue('w', 2026, { round: 3, index: 0 }), nationalVenue('w', 2026, { round: 5, index: 0 })].map((v) => v.name)).toEqual([TOKYO_DOME, FUKUOKA_DOME, FUKUOKA_DOME, FUKUOKA_DOME]);
    expect(nationalVenue('w', 2027, { round: 4, index: 5 }).name).toBe(TOKYO_DOME);
    const parks = [5, 6, 7].flatMap((round) => [0, 1, 2].map((index) => nationalVenue('w', 2027, { round, index }).name));
    expect(parks.every((n) => MLB_PARKS.some((p) => p.spec.name === n))).toBe(true);
    expect(new Set(parks).size).toBeGreaterThan(3);
    expect(nationalVenue('w', 2027, { round: 5, index: 0 }).name).toBe(parks[0]);
  });
});

describe('国の強さ', () => {
  it('選手の能力で表す：アメリカ＞日本＝韓国＞台湾＞…、名簿は20人で毎回同じ', () => {
    expect(gapOf(NATION.get('USA')!.edge)).toBeGreaterThan(0);
    expect(gapOf(NATION.get('KOR')!.edge)).toBeCloseTo(gapOf(0));
    const level = (code: string) => [2026, 2027, 2028, 2029].reduce((n, y) => n + nationRoster('w', code, y).reduce((m, p) => m + overall(p), 0), 0) / 80;
    const [usa, jpn, kor, tpe, phi, sri] = ['USA', 'JPN', 'KOR', 'TPE', 'PHI', 'SRI'].map((c) => (c === 'JPN' ? squadLevel(japanSquad().roster.filter((p) => !p.monster)) : level(c)));
    // 日本は、5年に1人の怪物がいる年だけ強くなるので、怪物を除いて比べる
    expect(usa).toBeGreaterThan(jpn);
    expect(Math.abs(kor - jpn)).toBeLessThan(2.5);
    expect(jpn).toBeGreaterThan(tpe);
    expect(tpe).toBeGreaterThan(phi + 5);
    expect(phi).toBeGreaterThan(sri);
  });
  it('どの国も20人そろい、投手が足り、校名の「高校」を付けない', () => {
    for (const n of NATIONS) {
      expect(isNationName(n.name)).toBe(true);
      if (n.code === 'JPN') continue;
      const men = nationRoster('w', n.code, 2026);
      expect(men).toHaveLength(20);
      expect(new Set(men.map((p) => p.id)).size).toBe(20);
      expect(men.filter((p) => p.position === 'P').length).toBeGreaterThanOrEqual(7);
    }
    expect(allSchools().some((s) => isNationName(s.name))).toBe(false);
  });
});

describe('代表の試合', () => {
  const ready = (year: number, month: number, day: number) => {
    const s = fresh('愛知県', `live-${year}`);
    s.date = { year, month, day };
    trialNational(s);
    return s;
  };
  it('中断して学校の画面に戻っても、代表の試合として続けられる', () => {
    setSuspendStore('test.suspend');
    const s = ready(2026, 8, 27);
    setNationalView(true);
    const f = createCupFixture(game())!;
    const rng = new Rng('x');
    const team = (own: boolean) => own
      ? { id: game().school.id, name: '日本', prefecture: '', isPlayerTeam: true, roster: game().roster, starters: currentLineup(), allowed: f.allowed, uniform: game().school.uniform }
      : { id: f.opponent.id, name: f.opponent.name, prefecture: '', isPlayerTeam: false, roster: f.roster, starters: f.starters, allowed: f.allowed, uniform: f.opponent.uniform };
    const match = createLiveMatch({ matchId: 'm', tournamentTitle: 'x', roundName: 'y', mercyRule: f.mercyRule, rules: f.rules, stadium: f.stadium, teamA: team(false), teamB: team(true) } as never);
    for (let i = 0; i < 30; i++) stepPitch(match, rng);
    expect(writeSuspended({ match, fixture: f, rng: rng.save(), started: true, moves: [], seen: null, announced: [] })).toBe(true);
    setNationalView(false);
    expect(isNationalView()).toBe(false);
    expect(suspendedInfo(s)?.opponent).toBe(f.opponent.name);
    expect(suspendedNational(s)).toBe(true);
    // 別の日になれば、捨てる
    s.date = { year: 2026, month: 8, day: 28 };
    expect(suspendedInfo(s)).toBeNull();
  }, 60_000);
  it('途中から始めた大会は、前の日までの結果が埋まっていて、今日の相手が決まっている', () => {
    for (const [y, m, d, played] of [[2026, 8, 31, 3], [2027, 9, 1, 5], [2027, 9, 4, 8]] as const) {
      const s = ready(y, m, d);
      expect(nationalRun(s)!.played).toBe(played);
      expect(nationalCup(s)!.path.filter((x) => x.score)).toHaveLength(played);
      if (d !== 4) expect(nationalToday(s)).not.toBeNull();
    }
  }, 60_000);
  it.each([['投手7人（最少）', 7], ['全員が投手', 20]] as const)('投手の最低人数のほかは自由：%sでも、球数制限を守って最後まで戦える', (_, arms) => {
    const s = fresh();
    s.date = { year: 2026, month: 8, day: 23 };
    s.national = { year: 2026, status: 'ACCEPTED', by: 'KOSHIEN', games: {}, history: [] };
    const { list } = candidatesOf(s);
    const ids = [...list.filter((c) => c.player.position === 'P').slice(0, arms), ...list.filter((c) => c.player.position !== 'P').slice(0, 20 - arms)].map((c) => c.player.id);
    const arm = (x: string) => list.find((c) => c.player.id === x)!.player.position === 'P';
    const spare = list.find((c) => c.player.position !== 'P' && !ids.includes(c.player.id))!.player.id;
    if (arms === 7) expect(decidePick(s, ids.map((x) => (x === ids.find(arm) ? spare : x)))).toBe('投手は7人以上選んでください');
    expect(decidePick(s, ids)).toBeNull();
    let days = 0;
    for (const date of u18Dates('ASIA', 2026)) {
      s.date = date;
      if (!nationalToday(s)) continue;
      setNationalView(true);
      const f = createCupFixture(game())!;
      const own = currentLineup();
      const starter = own.find((l) => l.pos === 'P')!.playerId;
      expect(validStarters(own)).toBe(true);
      expect(f.allowed![starter]).toBeGreaterThan(0);
      const side = (x: { id: string; name: string; uniform: unknown }, isPlayerTeam: boolean, roster: unknown, starters: unknown) => ({ id: x.id, name: x.name, prefecture: '', isPlayerTeam, roster, starters, allowed: f.allowed, uniform: x.uniform });
      const m = createLiveMatch({ matchId: 'm', tournamentTitle: 'x', roundName: 'y', mercyRule: f.mercyRule, rules: f.rules, stadium: f.stadium, teamA: side(f.opponent, false, f.roster, f.starters), teamB: side(game().school, true, game().roster, own) } as never);
      const rng = new Rng(`free/${arms}/${days}`);
      for (let i = 0; i < 3000 && !m.isGameOver; i++) stepPitch(m, rng);
      expect(m.isGameOver).toBe(true);
      expect(finishOfficialMatch(gameResultOf(m))).toBe(true);
      setNationalView(false);
      days++;
    }
    expect(days).toBeGreaterThanOrEqual(5);
    // 投げすぎた投手がいない（打者の途中で上限に届いたときの、その打者の分だけは越えられる）
    for (const p of s.national.team!.roster) for (const o of nationalRun(s)!.mound.get(p.id) ?? []) expect(o.pitches).toBeLessThan(120);
  }, 60_000);
  it('どの国もホームとビジターを持ち、日本と相手は違うほうを着る', () => {
    for (const { code } of NATIONS) {
      const [home, away] = [nationUniform(code), nationUniform(code, 'AWAY')];
      expect(home.shirtColor).not.toBe(away.shirtColor);
      for (const u of [home, away]) {
        const l = linesOf(u.style);
        expect(l.kit?.chest).toBeTruthy();
        expect(patternOf(l)).toBe(u.style);
      }
    }
    const s = fresh();
    s.date = { year: 2026, month: 8, day: 27 };
    trialNational(s);
    for (const wear of [undefined, 'AWAY'] as const) {
      s.national!.wear = wear;
      setNationalView(true);
      expect(game().school.uniform).toEqual(nationUniform('JPN', wear));
      const f = createCupFixture(game())!;
      expect(f.opponent.uniform).toEqual(nationUniform(codeOf(f.opponent.id), wear ? 'HOME' : 'AWAY'));
      setNationalView(false);
    }
  });
  it('自動で選んだ20人は、決まりに合う', () => {
    const s = fresh();
    s.date = { year: 2026, month: 8, day: 23 };
    const { list } = candidatesOf(s);
    const men = list.filter((c) => autoPick(list).includes(c.player.id)).map((c) => c.player);
    expect(pickProblem(men)).toBeNull();
  }, 60_000);
});
