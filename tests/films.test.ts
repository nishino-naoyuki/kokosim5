import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, dateKey, toUtc, type GameDate } from '../src/core/calendar';
import { buildLineup } from '../src/core/lineup';
import { simulateGame, type TeamProfile } from '../src/core/matchSim';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { schoolsOf } from '../src/core/schools';
import type { Player } from '../src/core/types';
import { filmAfterMatch } from '../src/game/afterMatch';
import { managerOf } from '../src/core/manager';
import { farewellEvent, newManagerEvent } from '../src/game/farewell';
import { addFilm, addSaid, endFilm, entranceDue, entranceKey, filmSeen, huddlePattern, huddleReason, nextFilm, retireKey } from '../src/game/films';
import { freshmenShowOf, interviewShowOf, retireShowOf, sandShowOf } from '../src/game/filmShows';
import { FRESHMAN_ODD_WORDS, FRESHMAN_ROLE_WORDS, FRESHMAN_WORDS, freshmanWords, HUDDLE_PATTERNS, huddleWords } from '../src/game/filmWords';
import { heroRanking, heroTalk, type HeroNote, type HeroRows } from '../src/game/hero';
import { createVoice, poolOf, type Said } from '../src/game/wordPool';
import { sampleHero } from '../src/dev/filmSamples';
import { currentCup, currentQualifier, matchToday, schoolEvents, type Qualifier } from '../src/game/qualifier';
import { advanceGame, createNewGame, finishOfficialMatch, game, loadSave, setGame, touch } from '../src/game/state';
import { DIVE_REACH_M, headSlides, planBatterRunner } from '../src/render/playDirector';
import { introSec } from '../src/render/ceremony/freshmenWorld';

const SAVE = 'kokosim5.save.v1';
let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

const school = schoolsOf('鳥取県')[0];
function start(date?: GameDate) {
  const g = createNewGame(school, null, 'films');
  g.quota.unlimited = true;
  g.assignments = Object.fromEntries(g.roster.map((p) => [p.id, 'REST' as const]));
  if (date) g.date = date;
  setGame(g);
  return game();
}
/** 今日の公式戦に敗れる（相手が先攻、自校が後攻） */
function loseToday(): void {
  const s = game();
  const { match } = matchToday(s)!;
  const side = (id: string, roster: Player[]): TeamProfile => ({ id, name: id, lineup: buildLineup(roster).map((l) => roster.find((p) => p.id === l.playerId)!), pitchers: roster.filter((p) => p.position === 'P') });
  for (let i = 0; ; i++) {
    const g = simulateGame(side(match.opponent.id, createOpponentRoster(s.worldSeed, match.opponent, 2026)), side(s.school.id, s.roster), new Rng(`lose/${i}`));
    if (g.winnerId === s.school.id) continue;
    expect(finishOfficialMatch(g)).toBe(true);
    return;
  }
}

describe('映像の控え', () => {
  it('控えた映像は、見終えるまで残り、同じものは2度入らない。保存しても変わらない', () => {
    const s = start();
    addFilm(s, { kind: 'RETIRE', key: 'a' });
    addFilm(s, { kind: 'RETIRE', key: 'a' });
    expect(s.films!.waiting).toHaveLength(1);
    touch();
    setGame(loadSave()!);
    expect(nextFilm(game())?.key).toBe('a');
    endFilm(game(), 'a');
    addFilm(game(), { kind: 'RETIRE', key: 'a' });
    expect(nextFilm(game())).toBeNull();
    expect(filmSeen(game(), 'a')).toBe(true);
  });
  it('映像の控えが無い古いセーブも読み込めて、入学式は年に1回だけ', () => {
    const s = start();
    touch();
    const raw = JSON.parse(store.get(SAVE)!);
    expect(JSON.stringify(raw)).not.toContain('"films":');
    setGame(loadSave()!);
    expect(nextFilm(game())).toBeNull();
    // 始めた日は出さない。次の年からは、入部の日に出る
    expect(entranceDue(game())).toBe(false);
    game().entranceShown = false;
    expect(entranceDue(game())).toBe(true);
    endFilm(game(), entranceKey(game()));
    expect(entranceDue(game())).toBe(false);
    expect(entranceDue({ ...s, entranceShown: false, films: undefined, date: { year: 2026, month: 4, day: 9 } })).toBe(false);
  });
});

describe('円陣を組む試合', () => {
  const cup = (kind: Qualifier['kind'], rounds: number, over: object = {}) => ({ kind, stageId: 'MAIN', path: [], sim: { bracket: { rounds } }, ...over }) as unknown as Qualifier;
  it('夏は県の決勝だけ。県の大きさで回の数が違っても、決勝で判定する', () => {
    for (const rounds of [5, 7, 8]) for (let round = 0; round < rounds; round++) expect(huddleReason('鳥取県', cup('SUMMER', rounds), { round })).toBe(round === rounds - 1 ? 'KOSHIEN' : null);
  });
  it('甲子園は初戦と決勝。2回戦から出る学校も、最初の試合で組む', () => {
    const played = [{ score: { mine: 1, theirs: 0, won: true } }];
    for (const kind of ['KOSHIEN', 'SENBATSU'] as const) {
      expect(huddleReason('東京都', cup(kind, 6), { round: 1 })).toBe('FIRST');
      expect(huddleReason('東京都', cup(kind, 6, { path: played }), { round: 2 })).toBeNull();
      expect(huddleReason('東京都', cup(kind, 6, { path: played }), { round: 5 })).toBe('FINAL');
    }
  });
  it('秋は地区大会で、勝つと選抜の一般枠の数に入る試合だけ', () => {
    const rounds = (pref: string) => [0, 1, 2, 3].filter((round) => huddleReason(pref, cup('AUTUMN_AREA', 4), { round }));
    expect(rounds('鳥取県')).toHaveLength(1); // 中国
    expect(rounds('大阪府')[0]).toBeLessThan(rounds('北海道')[0]); // 枠の多い近畿は早い回、北海道は決勝
    expect(rounds('北海道')).toEqual([3]);
    expect(huddleReason('鳥取県', cup('AUTUMN_AREA', 4, { stageId: 'PRE' }), { round: 3 })).toBeNull();
    expect(huddleReason('鳥取県', cup('SPRING' as Qualifier['kind'], 4), { round: 3 })).toBeNull();
  });
  it('同じ形は続けず、形ごとに言葉がそろっている', () => {
    const s = start();
    for (const huddle of HUDDLE_PATTERNS) for (let day = 1; day < 20; day++) expect(huddlePattern({ ...s, films: { waiting: [], seen: [], huddle }, date: { year: 2026, month: 8, day } })).not.toBe(huddle);
    for (const reason of ['KOSHIEN', 'SENBATSU', 'FIRST', 'FINAL'] as const) for (const p of HUDDLE_PATTERNS) expect(Object.values(huddleWords(reason, p, createVoice(undefined, 'x'), 'x')).every((t) => t.length > 1)).toBe(true);
  });
});

describe('3年生の引退式', () => {
  it('県大会で敗れた3日後に止まり、1回だけ控えに入る。9月1日には繰り返さない', () => {
    start({ year: 2026, month: 7, day: 1 });
    for (let i = 0; i < 40 && !(currentQualifier(game())?.path.some((m) => m.score)); i++) {
      expect(farewellEvent(game())).toEqual([]);
      if (matchToday(game())) loseToday();
      else advanceGame('MONTH');
    }
    const lost = game().date;
    const [ev] = farewellEvent(game());
    expect(toUtc({ year: 2026, month: ev.month, day: ev.day })).toBeGreaterThanOrEqual(toUtc(addDays(lost, 3)));
    expect(schoolEvents(game()).some((e) => e.month === ev.month && e.day === ev.day)).toBe(false);
    let hits = 0;
    for (let i = 0; i < 40 && game().date.month < 9; i++) {
      const rep = advanceGame('MONTH');
      if (rep.event?.kind !== 'FAREWELL') continue;
      hits++;
      expect(dateKey(game().date)).toBe(dateKey({ year: 2026, month: ev.month, day: ev.day }));
      expect(nextFilm(game())).toEqual({ kind: 'RETIRE', key: retireKey(2026) });
      const show = retireShowOf(game(), (n) => n)!;
      expect(show.seniors).toHaveLength(game().roster.filter((p) => p.grade === 3).length);
      expect(show.seniors.at(-1)!.leader).toBe(true);
      endFilm(game(), retireKey(2026));
      expect(farewellEvent(game())).toEqual([]);
    }
    expect(hits).toBe(1);
    expect([game().date.month, game().date.day]).toEqual([9, 1]);
    expect(nextFilm(game())).toBeNull();
    expect(game().roster.some((p) => p.grade === 3)).toBe(false);
  });
  it('8月に行えなかった年は、9月1日に行う', () => {
    start({ year: 2026, month: 8, day: 31 });
    for (let i = 0; i < 5 && game().date.month < 9; i++) advanceGame('MONTH');
    expect(nextFilm(game())).toEqual({ kind: 'RETIRE', key: retireKey(2026) });
    expect(retireShowOf(game(), (n) => n)!.seniors.length).toBe(game().lastGraduates.length);
  });
  it('マネージャーが3年生の年は、いっしょに引退し、次の日に新しいマネージャーがあいさつに来る', () => {
    const s = start({ year: 2026, month: 7, day: 1 });
    s.startYear = 2024;
    const old = managerOf(s);
    expect(old).toMatchObject({ generation: 0, grade: 3 });
    let farewell = '';
    for (let i = 0; i < 80 && !farewell; i++) {
      expect(newManagerEvent(game())).toEqual([]);
      if (matchToday(game())) loseToday();
      else {
        const rep = advanceGame('MONTH');
        expect(rep.newManager).toBeUndefined();
        if (rep.event?.kind === 'FAREWELL') farewell = dateKey(game().date);
      }
    }
    expect(retireShowOf(game(), (n) => n)!.manager).toMatchObject({ family: old.name.family, leaving: expect.stringContaining('「') });
    endFilm(game(), retireKey(2026));
    const rep = advanceGame('MONTH');
    expect(rep).toMatchObject({ newManager: true, result: { daysAdvanced: 1 } });
    expect(managerOf(game())).toMatchObject({ generation: 1, grade: 1 });
    expect(managerOf(game()).name).not.toEqual(old.name);
    expect(newManagerEvent(game())).toEqual([]);
    expect(advanceGame(1).newManager).toBeUndefined();
  });
  it('マネージャーが1・2年生の年は、式を見送る側にいて、替わらない', () => {
    const s = start({ year: 2026, month: 8, day: 31 });
    expect(retireShowOf(s, (n) => n)!.manager.leaving).toBeNull();
    for (let i = 0; i < 10; i++) expect(advanceGame(1).newManager).toBeUndefined();
  });
});

describe('入学式の言葉', () => {
  const add = (said: Said, used: Said) => { const s = { films: { waiting: [], seen: [], said } }; addSaid(s, used); return s.films.said; };
  it('100年続けても、だれとも言葉が重ならない', () => {
    for (const seed of ['a', 'b']) {
      const heard = new Set<string>();
      let [said, total]: [Said, number] = [{}, 0];
      for (let year = 2026; year < 2126; year++) {
        const men = createOpponentRoster(`${seed}${year}`, school, year).filter((p) => p.grade === 1);
        const voice = createVoice(said, seed);
        const words = freshmanWords(men, voice, `${seed}/${year}`);
        said = add(said, voice.used);
        total += words.length;
        for (const w of words) {
          heard.add(w);
          expect(w).not.toMatch(/[{}]|undefined/);
          expect(w.length).toBeLessThanOrEqual(38);
        }
      }
      expect(total).toBeGreaterThanOrEqual(1000);
      expect(heard.size).toBe(total);
    }
  });
  it('どの性格も、毎年4人が100年入っても足りる。別の蔵に、同じ言葉は無い', () => {
    const all = [...Object.entries(FRESHMAN_WORDS), ...Object.entries(FRESHMAN_ROLE_WORDS), ['ODD', FRESHMAN_ODD_WORDS] as const].map(([k, lines]) => poolOf(lines, `t/${k}`));
    for (const pool of all.slice(0, 10)) expect(pool.length).toBeGreaterThanOrEqual(400);
    for (const pool of all) expect(pool.length).toBeGreaterThanOrEqual(200);
    expect(new Set(all.flat()).size).toBe(all.flat().length);
  });
  it('見終えるまでは同じ言葉のまま。見終えると、次の言葉へ進む', () => {
    const s = start();
    const words = () => freshmenShowOf(s, (n) => n, () => '')!.men.map((m) => m.word);
    const first = freshmenShowOf(s, (n) => n, () => '')!;
    expect(words()).toEqual(first.men.map((m) => m.word));
    addSaid(s, first.said);
    expect(words().some((w) => first.men.some((m) => m.word === w))).toBe(false);
  });
  it('インタビューの答えも、毎年11勝を100年続けて重ならない。お調子者は冗談を言う', () => {
    const s = start();
    const people = s.roster.slice(0, 10).map((p, i) => ({ ...p, personality: Object.keys(FRESHMAN_WORDS)[i] as keyof typeof FRESHMAN_WORDS }));
    const heard = new Set<string>();
    let [said, total]: [Said, number] = [{}, 0];
    for (let i = 0; i < 1100; i++) {
      const p = people[i % 10];
      const base = sampleHero(s, i % 3 === 0, i % 11 === 10);
      const note: HeroNote = { ...base, hero: { ...base.hero, id: p.id } };
      const voice = createVoice(said, 'w');
      const talk = heroTalk(note, note.hero, p, `w/${i}`, 'HERO', voice);
      said = add(said, voice.used);
      for (const t of talk) expect(t.text).not.toMatch(/[{}]|undefined/);
      for (const t of talk.filter((x) => x.who === 'HERO')) {
        total++;
        heard.add(t.text);
        expect(t.text.length).toBeLessThanOrEqual(85);
      }
      for (const t of talk.filter((x) => x.who === 'ASK')) expect(t.text.length, t.text).toBeLessThanOrEqual(70);
      expect(Object.keys(voice.used).filter((k) => k.startsWith('HERO/')).every((k) => k.endsWith('/JOKE'))).toBe(p.personality === 'SHOWOFF');
    }
    expect(heard.size).toBe(total);
  });
  it('新入生の全員が1人ずつ出て、人数が多くても1分に収まる', () => {
    const s = start();
    const show = freshmenShowOf(s, (n) => n, () => '')!;
    expect(show.men).toHaveLength(s.roster.filter((p) => p.grade === 1).length);
    for (const n of [5, 10, 16, 20]) expect(introSec(n) * n).toBeLessThanOrEqual(50);
  });
});

describe('甲子園の試合のあと', () => {
  const cupOf = (won: boolean, last = false) => ({ kind: 'KOSHIEN', year: 2026, title: '夏の甲陽園', next: won && !last ? { name: '3回戦' } : null, sim: { bracket: { rounds: 6 } }, path: [{ round: last ? 5 : 1, name: last ? '決勝' : '2回戦', opponent: { name: '青葉台' }, score: { mine: won ? 5 : 2, theirs: 3, won } }] }) as unknown as Qualifier;
  function rowsOf(s: ReturnType<typeof start>) {
    const [ace] = s.roster.filter((p) => p.position === 'P');
    const [star, other] = s.roster.filter((p) => p.position !== 'P');
    const turn = (inning: number, label: string, hit: boolean, rbi: number) => ({ inning, label, hit, rbi });
    const rows = {
      bat: [
        { player: other, line: { ab: 4, h: 0, hr: 0, rbi: 0 }, turns: [turn(1, '三振', false, 0)] },
        { player: star, line: { ab: 4, h: 3, hr: 1, rbi: 4 }, turns: [turn(2, '左本', true, 3), turn(5, '中安', true, 1), turn(7, '右安', true, 0), turn(8, '二ゴ', false, 0)] },
      ],
      pit: [{ player: ace, faced: 40, line: { outs: 27, pitches: 140, h: 9, k: 4, bb: 4, r: 3, er: 3, win: 1 } }],
    } as unknown as HeroRows;
    return { rows, ace, star };
  }
  it('勝てば、いちばん活躍した選手のインタビュー。テロップは記録のとおり', () => {
    const s = start();
    const { rows, star } = rowsOf(s);
    const film = filmAfterMatch(s, cupOf(true), { rows, plays: [], bottom: true, tilesOf: () => [] })!;
    if (film.kind !== 'INTERVIEW') throw new Error('INTERVIEW でない');
    expect(film.note.hero.id).toBe(star.id);
    expect(film.note.next).toBe('3回戦');
    const show = interviewShowOf(s, film.note, (n) => n)!;
    expect(show.hero.telop.bat!.map((b) => [b.hit, b.rbi])).toEqual([[true, 3], [true, 1], [true, 0], [false, 0]]);
    expect(show.hero.telop.family).toBe(star.name.family);
    expect(show.hero.talk[0].text).toContain('4打数3安打4打点');
    expect(show.second).toBeUndefined();
  });
  it('優勝なら屋外で、主将も並ぶ。敗れれば土を集める', () => {
    const s = start();
    const { rows } = rowsOf(s);
    const at = { rows, plays: [], bottom: true, tilesOf: () => [] };
    const film = filmAfterMatch(s, cupOf(true, true), at)!;
    if (film.kind !== 'INTERVIEW') throw new Error('INTERVIEW でない');
    const show = interviewShowOf(s, film.note, (n) => n)!;
    expect(show.final).toBe(true);
    expect(show.second && show.second.player.id !== show.hero.player.id).toBe(true);
    expect(film.note.feat).toBeUndefined();
    // 続けて優勝したら、聞き手がその名前を出してたたえる
    const again = interviewShowOf(s, { ...film.note, feat: '春夏連覇' }, (n) => n)!;
    expect(again.feat).toBe('春夏連覇');
    expect(again.hero.talk.filter((t) => t.who === 'ASK' && t.text.includes('春夏連覇'))).toHaveLength(1);
    expect(again.hero.talk.length).toBe(show.hero.talk.length + 2);
    expect([...again.hero.talk, ...again.second!.talk].some((t) => /%|undefined/.test(t.text))).toBe(false);
    const lost = filmAfterMatch(s, cupOf(false), at)!;
    if (lost.kind !== 'SAND') throw new Error('SAND でない');
    expect(sandShowOf(s, lost.note, (n) => n)!.speakers.length).toBeGreaterThan(0);
    expect(filmAfterMatch(s, { ...cupOf(true), kind: 'SUMMER' }, at)).toBeNull();
  });
  it('活躍の順は、同じ記録なら同じになる', () => {
    const { rows } = rowsOf(start());
    expect(heroRanking(rows, [], true, () => [])).toEqual(heroRanking(rows, [], true, () => []));
    expect(currentCup(game())?.kind).not.toBe('KOSHIEN');
  });
});

describe('一塁へのヘッドスライディング', () => {
  const at = { inning: 9, outsBefore: 2, lead: -1, grounder: true, toFirst: true, firstBaseArrivalSec: 4.3, throwEndSec: 3.9 };
  it('9回以降の二死で、負けている側の内野ゴロだけ。セーフになる当たりでも同じように滑る', () => {
    expect(headSlides(at)).toBe(true);
    expect(headSlides({ ...at, inning: 11 })).toBe(true);
    expect(headSlides({ ...at, throwEndSec: 4.5 })).toBe(true);
    for (const over of [{ inning: 8 }, { outsBefore: 1 }, { lead: 1 }, { lead: 0, throwEndSec: 3.5 }, { grounder: false }, { toFirst: false }, { throwEndSec: undefined }, { throwEndSec: 2.5 }]) expect(headSlides({ ...at, ...over })).toBe(false);
  });
  it('手が塁に着く時刻は、判定に使った到達時刻と同じ', () => {
    for (const bats of ['R', 'L'] as const) for (const sec of [3.9, 4.4, 4.9]) for (const out of [true, false]) {
      const ctx = { outcome: 'GROUNDOUT' as const, isFoul: false, bats, firstBaseArrivalSec: sec, interceptSec: 1.8, firstImpactSec: 0.4, hasInfieldThrow: true, ballAtBase: { 1: 4 }, outsBefore: 2, isAirBall: false };
      const move = { from: 0 as const, to: 1 as const, out, speed: 60, accel: 60, reaction: 60 };
      const dive = planBatterRunner({ ...ctx, headFirst: true }, move);
      expect(dive.arriveSec).toBeCloseTo(sec, 6);
      expect(dive.arriveSec).toBeCloseTo(planBatterRunner(ctx, move).arriveSec, 6);
      const s = dive.sample(sec);
      expect(s.posture).toBe('HEAD_SLIDE');
      const hand = { x: s.x + s.dirX * DIVE_REACH_M, z: s.z + s.dirZ * DIVE_REACH_M };
      expect(Math.hypot(hand.x - 27.431 * Math.SQRT1_2, hand.z + 27.431 * Math.SQRT1_2)).toBeLessThan(0.75);
    }
  });
});
