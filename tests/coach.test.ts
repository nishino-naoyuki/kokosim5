import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, dateKey, type GameDate } from '../src/core/calendar';
import { COACH_CHANGE_RATE, COACH_KEYS, COACH_OPTIONS, coachPartsFromSeed, coachTurnsOver, cpuCoach, validCoachParts } from '../src/core/coach';
import { carryOver } from '../src/core/fame';
import { bracketOf } from '../src/core/tournament';
import type { SimTournament } from '../src/core/tournamentSim';
import { allSchools, findSchool, PREFECTURES, schoolsOf } from '../src/core/schools';
import { coachAt, ownCoachTitle, type OwnCoach } from '../src/game/coach';
import { FAME_TOP, fameHeavy, fameRanking, keepFame, nextTally, tallyDays, tallyFame } from '../src/game/fame';
import { finalDay, noteFame, startSeason, type FameBook } from '../src/game/season';
import { advanceGame, createNewGame, game, loadSave, setGame, type GameState } from '../src/game/state';
import { coachChangeLines } from '../src/ui/coachLines';

const day = (year: number, month: number, d: number): GameDate => ({ year, month, day: d });
const schools = allSchools();
const ids = schools.map((s) => s.id);
const ME: OwnCoach = { family: '山田', given: '太郎', face: coachPartsFromSeed('me') };
const fresh = (seed = 'coach'): GameState => createNewGame(schoolsOf('福岡県')[0], ME, seed);
/** 全国の大会を計算しないですむように、その日までの大会を「数え終えた」ことにした控え */
function counted(s: GameState, fall: Record<string, number>, carry: Record<string, number> = {}, points: Record<string, number> = {}): FameBook {
  const all = { includes: () => true, push: () => 0 } as unknown as string[];
  return (s.season!.fame = { carry: { year: 2027, points: carry }, years: { 2027: { cups: all, points, fall, own: {} } } });
}
const replacedIn = (s: GameState, year: number, own = s.school.id) => ids.filter((id) => id !== own && coachTurnsOver(s, id, year));

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

describe('相手校の監督', () => {
  it('どの学校にも1人いて、同じゲームなら、いつも同じ名前と顔になる', () => {
    const w = { worldSeed: 'a', coachSince: 2027 };
    for (const s of schools) {
      const c = cpuCoach(w, s, 2026);
      expect(c.name.family && c.name.given, s.id).toBeTruthy();
      expect(c.generation).toBe(0);
    }
    expect(cpuCoach(w, schools[5], 2040)).toEqual(cpuCoach(w, schools[5], 2040));
    const names = schools.slice(0, 200).map((s) => JSON.stringify(cpuCoach(w, s, 2026).name));
    expect(names).not.toEqual(schools.slice(0, 200).map((s) => JSON.stringify(cpuCoach({ ...w, worldSeed: 'b' }, s, 2026).name)));
  });
  it('毎年およそ3%が交代し、最初の年より前には交代しない', () => {
    const w = { worldSeed: 'rate', coachSince: 2027 };
    expect(COACH_CHANGE_RATE).toBe(0.03);
    let n = 0;
    for (let y = 2027; y < 2037; y++) n += ids.filter((id) => coachTurnsOver(w, id, y)).length;
    const rate = n / (ids.length * 10);
    expect(rate).toBeGreaterThan(0.026);
    expect(rate).toBeLessThan(0.034);
    expect(ids.some((id) => coachTurnsOver(w, id, 2026))).toBe(false);
  });
  it('交代すると名前と顔が変わり、前の年の記録には、当時の監督が出る', () => {
    const s = fresh();
    const id = replacedIn(s, 2028).find((x) => !coachTurnsOver(s, x, 2027))!;
    const [before, after] = [coachAt(s, id, day(2028, 3, 31))!, coachAt(s, id, day(2028, 4, 1))!];
    expect(after.name).not.toBe(before.name);
    expect(after.face).not.toEqual(before.face);
    expect(coachAt(s, id, day(2027, 8, 23))).toEqual(before);
  });
  it('自分の名前と顔は、何年たっても変わらない', () => {
    const s = fresh();
    for (let y = 2026; y < 2060; y++) expect(coachAt(s, s.school.id, day(y, 4, 1))).toEqual({ name: '山田太郎', face: ME.face, mine: true });
    expect(ownCoachTitle(s)).toBe('山田監督');
  });
  it('顔の部品は、選べる番号だけになる', () => {
    for (let i = 0; i < 300; i++) for (const k of COACH_KEYS) expect(COACH_OPTIONS[k][coachPartsFromSeed(`f${i}`)[k]]).toBeTruthy();
    const fixed = validCoachParts({ hair: 999, beard: 3 }, 'x');
    expect(fixed).toEqual({ ...coachPartsFromSeed('x'), beard: 3 });
  });
});

describe('4月1日の交代と名声度', () => {
  it('選抜は、交代の日より前に終わる', () => {
    for (let y = 2026; y < 2060; y++) expect(dateKey(finalDay('SENBATSU', y)) < `${y + 1}-04-01`).toBe(true);
  });

  it('交代した監督は、持ちこしも4月より前の大会の点も0になる。自分は変わらない', () => {
    const s = fresh();
    const gone = replacedIn(s, 2027);
    const all = Object.fromEntries(ids.map((id) => [id, 50]));
    counted(s, all, all);
    s.date = day(2027, 3, 31);
    tallyFame(s, day(2027, 4, 1));
    s.date = day(2027, 4, 1);
    const { points } = s.season!.fame!.table!;
    for (const id of gone) expect(points[id]).toBeUndefined();
    expect(points[s.school.id]).toBe(100);
    expect(Object.keys(points)).toHaveLength(ids.length - gone.length);
  });

  it('あとから控えに入る選抜の点は新しい監督に足されず、春からの点だけが入る。9月の持ちこしも同じ', () => {
    const s = fresh();
    const gone = replacedIn(s, 2027)[0];
    const stays = ids.find((id) => id !== s.school.id && !coachTurnsOver(s, id, 2027))!;
    const team = (id: string) => ({ id, name: id });
    const final = (winner: string, loser: string): SimTournament => {
      const b = bracketOf([team(winner), team(loser)]);
      b.matches[0][0].winner = b.matches[0][0].a;
      return { bracket: b } as SimTournament;
    };
    // 交代は済んでいて、選抜（gone が優勝）と春の県大会（gone が優勝）は、8月になって控えに入る
    s.date = day(2027, 8, 2);
    noteFame(s, 'SENBATSU', '', 2026, [{ main: true, sim: final(gone, stays) }]);
    noteFame(s, 'SPRING', 'x', 2027, [{ main: true, sim: final(gone, stays) }]);
    s.date = day(2027, 9, 1);
    keepFame(s);
    expect(s.season!.fame!.carry).toEqual({ year: 2028, points: { [gone]: carryOver(1 + 25), [stays]: carryOver(70 + 15) } });
  });

  it('TOP100だった監督の交代だけを、交代の前の順位で知らせる', () => {
    const s = fresh();
    const gone = replacedIn(s, 2027);
    const rest = ids.filter((id) => !gone.includes(id) && id !== s.school.id);
    // 1位と100位が交代する。101位も交代するが、知らせない
    const order = [gone[0], ...rest.slice(0, 98), gone[1], gone[2], s.school.id];
    expect(FAME_TOP).toBe(100);
    counted(s, Object.fromEntries(order.map((id, i) => [id, 500 - i])));
    expect(tallyFame(s, day(2027, 4, 1))).toEqual([{ schoolId: gone[0], place: 1, points: 500 }, { schoolId: gone[1], place: 100, points: 401 }]);
    // 交代した監督が抜けた分、順位は上がる
    expect(fameRanking(s)!.rows[0]).toEqual({ id: rest[0], place: 1, points: 499 });
  });

  it('30日まとめて進めても、4月1日に1度だけ止まり、まとめて知らせる', () => {
    const s = fresh();
    s.quota.unlimited = true;
    s.assignments = Object.fromEntries(s.roster.map((p) => [p.id, 'REST' as const]));
    s.date = day(2027, 3, 20);
    s.season = startSeason(day(2026, 4, 8));
    s.season.senbatsu = { year: 2026, ids: PREFECTURES.slice(0, 32).map((p) => schoolsOf(p.name)[0].id), own: false };
    s.champions = [{ year: 2027, cup: 'SENBATSU' }, { year: 2026, cup: 'JINGU' }] as never;
    const gone = replacedIn(s, 2027).slice(0, 3);
    counted(s, Object.fromEntries(gone.map((id, i) => [id, 300 - i])));
    setGame(s);
    let told = 0;
    let stops = 0;
    for (let i = 0; i < 12 && dateKey(game().date) < '2027-04-08'; i++) {
      const rep = advanceGame('MONTH');
      if (!rep.coachChanges) continue;
      told++;
      stops += Number(dateKey(rep.result.date) === '2027-04-01' && rep.event?.kind === 'COACH_CHANGE');
      expect(rep.coachChanges.map((c) => c.schoolId)).toEqual(gone);
      const text = coachChangeLines(game(), rep.coachChanges).map((l) => (typeof l === 'string' ? l : l[0])).join('\n');
      expect(text).toContain('3人変わったみたいですよ');
      for (const id of gone) expect(text).toContain(coachAt(game(), id, day(2027, 4, 1))!.name);
    }
    expect([told, stops]).toEqual([1, 1]);
    expect(dateKey(game().date)).toBe('2027-04-08');
    expect(game().log.filter((l) => l.startsWith('🔁'))).toHaveLength(3);
  });
  it('1人だけなら、その高校の名前で知らせる', () => {
    const s = fresh();
    s.date = day(2027, 4, 1);
    const [id] = replacedIn(s, 2027);
    const [[first]] = coachChangeLines(s, [{ schoolId: id, place: 12, points: 90 }]);
    expect(first).toMatch(/高校<\/b>（.+）の監督が変わったみたいですよ。$/);
  });
});

describe('集計の日', () => {
  it('6つの日だけで、次の日が分かる', () => {
    expect(tallyDays(2026).map(dateKey)).toEqual(['2026-04-01', '2026-06-01', '2026-08-02', '2026-08-23', '2026-09-01', dateKey(addDays(finalDay('JINGU', 2026), 1))]);
    expect(dateKey(nextTally(day(2026, 4, 8)))).toBe('2026-06-01');
    expect(dateKey(nextTally(day(2026, 12, 20)))).toBe('2027-04-01');
    expect(fameHeavy(day(2026, 5, 20), 11)).toBe(false);
    expect(fameHeavy(day(2026, 5, 20), 12)).toBe(true);
  });
  it('ランキングを見ても、セーブは変わらず、集計の前は出さない。同じ点は同じ順位', () => {
    const s = fresh();
    expect(fameRanking(s)).toBeNull();
    s.season!.fame = { years: {}, table: { date: day(2026, 6, 1), points: { [ids[0]]: 9, [ids[1]]: 20, [ids[2]]: 9, [ids[3]]: 1 } } };
    const before = JSON.stringify(s);
    expect(fameRanking(s)!.rows.map((r) => r.place)).toEqual([1, 2, 2, 4]);
    const pref = findSchool(ids[0])!.prefecture;
    expect(fameRanking(s, pref)!.rows.every((r) => findSchool(r.id)!.prefecture === pref)).toBe(true);
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('前の版のセーブ', () => {
  const old = (date: GameDate): GameState => {
    const s = fresh('old') as Partial<GameState> & GameState;
    delete s.coach;
    delete s.coachSince;
    Object.assign(s, { managerName: '監督', date });
    s.season!.fame = { years: { 2027: { cups: ['AUTUMN/2026/福岡県'], points: { [ids[0]]: 40 }, own: {} } } };
    store.set('kokosim5.save.v1', JSON.stringify(s));
    return loadSave()!;
  };
  it('次の4月1日から交代が始まり、それより前の点は、交代で消える分になる', () => {
    const s = old(day(2026, 12, 1));
    expect(s.coachSince).toBe(2027);
    expect(s.season!.fame!.years[2027]).toMatchObject({ fall: { [ids[0]]: 40 }, points: {} });
    store.set('kokosim5.save.v1', JSON.stringify(s));
    expect(loadSave()).toEqual(s);
  });
  it('4月1日を過ぎていれば、さかのぼって交代させない', () => {
    const s = old(day(2027, 5, 1));
    expect(s.coachSince).toBe(2028);
    expect(s.season!.fame!.years[2027].points).toEqual({ [ids[0]]: 40 });
  });
  it('名前と顔がなくても、「監督監督」にならない', () => {
    const s = old(day(2026, 12, 1));
    expect(ownCoachTitle(s)).toBe('監督');
    expect(coachAt(s, s.school.id, s.date)!.name).toBe('あなた');
  });
});
