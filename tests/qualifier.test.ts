import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, dateKey, type AdvanceUnit, type GameDate } from '../src/core/calendar';
import { calledText, mercyLead, simulateGame, type GameResult, type TeamProfile } from '../src/core/matchSim';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { areasOf, createCustomSchool, DEFAULT_NEW_UNIFORM, PREFECTURES, schoolsOf, type SchoolEntry } from '../src/core/schools';
import { battingAverage, squadOf, tournamentRecords } from '../src/core/tournamentSim';
import { buildLineup } from '../src/core/lineup';
import { createCupFixture } from '../src/game/cupMatch';
import { cupInProgress, currentCup, currentKoshien, currentQualifier, drawDate, drawKoshien, drawWaits, homeArea, homeDays, matchToday, nationalKoshien, nextOfficial, otherQualifier, prepareKoshien, roundDates, schoolEvents, summerAreas } from '../src/game/qualifier';
import { advanceGame, createNewGame, finishOfficialMatch, game, joinKoshienDraw, loadSave, setGame, type GameState } from '../src/game/state';
import { gameResultOf } from '../src/match/book';
import { createLiveMatch, stepPitch } from '../src/match/engine';
import { STADIUMS } from '../src/render/stadium';

const SAVE = 'kokosim5.save.v1';
let store: Map<string, string>;

beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

const TOTTORI = schoolsOf('鳥取県');

/** ケガや進行可能日数で止まらないゲーム。種はいつも同じ */
function start(school: SchoolEntry = TOTTORI[0], date?: GameDate): GameState {
  const s = createNewGame(school, null);
  s.worldSeed = 'cup-test';
  s.roster = createOpponentRoster('mine', school, 2026).map((p, i) => ({ ...p, id: `me${i}` }));
  s.assignments = Object.fromEntries(s.roster.map((p) => [p.id, 'REST' as const]));
  s.jersey = {};
  s.quota.unlimited = true;
  if (date) s.date = date;
  setGame(s);
  return s;
}

/** 今日の公式戦が、夏の大会（県大会か甲子園）のものか */
const summerToday = (): boolean => ['SUMMER', 'KOSHIEN'].includes(matchToday(game())?.cup.kind ?? '');

/** 止まりながら、条件がそろうまで進める。止まった日を返す。途中の春季・秋季の試合は、戦って（敗れて）先へ進む */
function advanceUntil(done: () => boolean, unit: AdvanceUnit = 'MONTH'): string[] {
  const stops: string[] = [];
  for (let i = 0; i < 80 && !done(); i++) {
    if (matchToday(game()) && !summerToday()) playToday(false);
    advanceGame(unit);
    stops.push(dateKey(game().date));
  }
  expect(done()).toBe(true);
  return stops;
}
const toMatch = () => advanceUntil(summerToday);

/** 今日の試合を、勝つ（負ける）まで計算し直して結果にする。相手が先攻、自校が後攻 */
function playToday(win: boolean): GameResult {
  const s = game();
  const { match } = matchToday(s)!;
  const profile = (id: string, roster: GameState['roster']): TeamProfile => {
    const lineup = buildLineup(roster).map((l) => roster.find((p) => p.id === l.playerId)!);
    const ace = lineup[8];
    return { id, name: id, lineup, pitchers: [ace, ...roster.filter((p) => p.position === 'P' && p.id !== ace.id)] };
  };
  const rival = profile(match.opponent.id, createOpponentRoster(s.worldSeed, match.opponent, 2026));
  const mine = profile(s.school.id, s.roster);
  for (let i = 0; ; i++) {
    const g = simulateGame(rival, mine, new Rng(`play/${match.round}/${i}`));
    if ((g.winnerId === s.school.id) !== win) continue;
    expect(finishOfficialMatch(g)).toBe(true);
    return g;
  }
}

describe('夏の地方大会の日程', () => {
  it('49の大会すべてで、抽選会のあとに開幕し、1日以上あけて決勝まで進み、甲子園の前に終わる', () => {
    const areas = PREFECTURES.flatMap((p) => summerAreas(p.name));
    expect(areas).toHaveLength(49);
    for (const a of areas) {
      const rounds = Math.ceil(Math.log2(a.schools.length));
      const days = roundDates(rounds, 2026, a.id);
      const keys = days.map(dateKey);
      expect(dateKey(drawDate(2026, a.id)) < keys[0]).toBe(true);
      expect(keys[0]).toBe({ 沖縄県: '2026-06-14', '北海道/南北海道': '2026-06-20', '北海道/北北海道': '2026-06-25' }[a.id] ?? '2026-07-13');
      for (let i = 1; i < days.length; i++) expect(keys[i] > dateKey(addDays(days[i - 1], 1))).toBe(true);
      expect(keys.at(-1)! < '2026-08-05').toBe(true);
    }
  });

  it('抽選会の日に組み合わせが決まり、自校の試合の前日と当日に必ず止まる', () => {
    start();
    expect(currentQualifier(game())).toBeNull();
    expect(nextOfficial(game()).label).toBe('春季県大会');
    const stops = toMatch();
    expect(stops).toContain('2026-06-25');
    const { cup, match } = matchToday(game())!;
    expect(dateKey(game().date)).toBe(dateKey(match.date));
    expect(stops).toContain(dateKey(addDays(match.date, -1)));
    expect(cup.title).toBe('夏の鳥取大会');
    expect(cup.sim.bracket.slots.filter(Boolean)).toHaveLength(TOTTORI.length);
    expect(nextOfficial(game())).toMatchObject({ label: `夏の鳥取大会 ${match.name}`, daysLeft: 0 });
  });

  it('試合の当日は、戦い終えるまでどの進め方でも日付が進まない', () => {
    start();
    toMatch();
    const day = dateKey(game().date);
    const fatigue = game().roster.map((p) => p.fatigue);
    for (const unit of ['DAY', 'WEEK', 'MONTH'] as const) {
      const rep = advanceGame(unit);
      expect(rep.result).toMatchObject({ daysAdvanced: 0, stopReason: 'OFFICIAL_MATCH' });
    }
    expect(dateKey(game().date)).toBe(day);
    expect(game().roster.map((p) => p.fatigue)).toEqual(fatigue);
    playToday(true);
    expect(advanceGame('DAY').result.daysAdvanced).toBe(1);
  });

  it('沖縄は6月5日に抽選、6月14日に開幕する', () => {
    start(schoolsOf('沖縄県')[0]);
    const stops = toMatch();
    expect(stops).toContain('2026-06-05');
    expect(stops).not.toContain('2026-06-25');
    expect(dateKey(currentQualifier(game())!.dates[0])).toBe('2026-06-14');
  });

  it('北海道は、南が6月20日、北が6月25日に開幕し、3回戦は7月に入ってから行う', () => {
    for (const [district, draw, days] of [
      ['南北海道', '2026-06-10', ['06-20', '06-27', '07-08', '07-11', '07-14', '07-19', '07-21']],
      ['北北海道', '2026-06-11', ['06-25', '06-27', '07-07', '07-10', '07-13', '07-18', '07-20']],
    ] as const) {
      start(schoolsOf('北海道').find((s) => s.district === district)!);
      const stops = toMatch();
      expect(stops).toContain(draw);
      expect(schoolEvents(game()).filter((e) => e.kind === 'DRAW_CEREMONY').map((e) => `2026-${String(e.month).padStart(2, '0')}-${String(e.day).padStart(2, '0')}`)).toEqual([draw]);
      expect(currentQualifier(game())!.dates.map(dateKey)).toEqual(days.map((d) => `2026-${d}`));
      expect(matchToday(game())!.cup.kind).toBe('SUMMER');
    }
  });

  it('北海道の前のセーブは、7月13日に開幕する日程のまま続き、翌年から新しい日程になる', () => {
    const school = schoolsOf('北海道').find((s) => s.district === '南北海道')!;
    // 抽選が済んでいるセーブ
    start(school);
    toMatch();
    const s = game();
    delete s.qualifier!.v;
    s.date = { year: 2026, month: 7, day: 1 };
    expect(currentQualifier(s)!.dates.map(dateKey)[0]).toBe('2026-07-13');
    expect(matchToday(s)).toBeNull();
    // 今の開幕の日は過ぎたが、前の抽選の日はまだのセーブ
    start(school);
    const t = game();
    t.date = { year: 2026, month: 6, day: 23 };
    delete t.qualifier;
    const stops = toMatch();
    expect(stops).toContain('2026-06-25');
    expect(currentQualifier(t)!.dates.map(dateKey)[0]).toBe('2026-07-13');
    expect(dateKey(drawDate(2027, homeDays({ ...t, date: { year: 2027, month: 4, day: 10 } })))).toBe('2027-06-10');
  });

  it('新規高校は、選んだ地区の大会に出る', () => {
    for (const [pref, area, label] of [['東京都', '西東京', '西東京大会'], ['東京都', '東東京', '東東京大会'], ['北海道', '旭川', '北北海道大会'], ['北海道', '函館', '南北海道大会']]) {
      const s = createCustomSchool('青空', pref, true, DEFAULT_NEW_UNIFORM, area);
      expect(s.area).toBe(area);
      expect(homeArea(s).label).toBe(label);
      expect(homeArea(s).schools).toContain(s);
    }
    // どの県にも選べる地区があり、地区ごとに出る大会が1つに決まる
    for (const p of PREFECTURES) {
      expect(areasOf(p.name).length).toBeGreaterThan(1);
      for (const a of areasOf(p.name)) expect(new Set(schoolsOf(p.name).filter((s) => s.area === a).map((s) => s.district)).size).toBe(1);
    }
  });

  it('北海道と東京は地区ごとの大会に、自分で作った高校は地元の大会に出る', () => {
    const north = schoolsOf('北海道').find((s) => s.district === '北北海道')!;
    start(north, { year: 2026, month: 6, day: 25 });
    advanceGame('DAY');
    expect(currentQualifier(game())!.title).toBe('夏の北北海道大会');
    start(createCustomSchool('青空', '鳥取県', true, DEFAULT_NEW_UNIFORM, ''), { year: 2026, month: 6, day: 25 });
    advanceGame('DAY');
    const cup = currentQualifier(game())!;
    expect(cup.sim.bracket.slots.filter(Boolean)).toHaveLength(TOTTORI.length + 1);
    expect(cup.next).not.toBeNull();
  });
});

describe('勝ち上がりと敗退', () => {
  it('勝てば次の回へ進み、決勝まで勝つと優勝になる。相手には、その試合の前の回までの成績が付いている', () => {
    start();
    let last = -1;
    const fought = new Set<string>();
    while (currentQualifier(game())?.status !== 'CHAMPION') {
      toMatch();
      const { cup, match } = matchToday(game())!;
      expect(match.round).toBeGreaterThan(last);
      last = match.round;
      expect(fought.has(match.opponent.id)).toBe(false);
      fought.add(match.opponent.id);
      // まだ戦っていない回の結果は、どこにも出ていない
      expect(cup.sim.played).toBe(match.round);
      expect([...cup.sim.results.keys()].every((k) => Number(k.split('-')[0]) < match.round)).toBe(true);
      expect(cup.sim.bracket.matches.slice(match.round).flat().every((m) => m.isBye || !m.winner)).toBe(true);

      const fx = createCupFixture(game())!;
      expect(fx.billing).toEqual({ kind: 'TOURNAMENT', tournament: '夏の鳥取大会', round: match.name });
      expect(fx.national).toBe(false);
      if (match.name === '決勝') expect(fx.crowd).toBeCloseTo(0.8);
      else expect(fx.crowd).toBeLessThan(0.6);
      const wins = cup.sim.bracket.matches.flat().filter((m) => cup.sim.results.has(`${m.round}-${m.index}`) && m.winner!.id === match.opponent.id).length;
      // 投手は、疲れをためないように交代で投げる
      for (const l of fx.starters) if (l.pos !== 'P') expect(fx.records!.get(l.playerId)?.bat.games ?? 0).toBe(wins);
      const avgs = fx.starters.map((l) => battingAverage(fx.records!.get(l.playerId)?.bat ?? { h: 0, ab: 0 }));
      if (match.name === '決勝') {
        expect(wins).toBeGreaterThanOrEqual(3);
        expect(new Set(avgs).size).toBeGreaterThan(4);
        expect(avgs.reduce((a: number, b) => a + b!, 0) / 9).toBeGreaterThan(0.15);
      }

      const g = playToday(true);
      const after = currentQualifier(game())!;
      expect(after.path[match.round].score).toEqual({ mine: g.scoreB, theirs: g.scoreA, won: true });
      expect(after.sim.played).toBe(match.round + 1);
      // 自校と相手の、今日の成績も大会の記録に入る
      const records = tournamentRecords(after.sim);
      const [id, line] = g.boxA.bat[0];
      expect(records.get(id)!.bat.pa).toBe((fx.records!.get(id)?.bat.pa ?? 0) + line.pa);
      expect(records.get(g.boxB.bat[0][0])!.bat.games).toBe(fought.size);
    }
    const cup = currentQualifier(game())!;
    expect(cup.next).toBeNull();
    expect(cup.sim.bracket.matches.at(-1)![0].winner!.id).toBe(TOTTORI[0].id);
    expect(game().log.some((l) => l.includes('夏の甲陽園への出場'))).toBe(true);
    // 決勝のあとは、3日後に商店街の寄付が届き、その次は甲子園の抽選会で止まる
    expect(advanceGame('WEEK').result).toMatchObject({ daysAdvanced: 3, stopReason: 'HAPPENING' });
    expect(game().happen!.waiting.some((c) => c.id === 'GIFT_KOSHIEN_ENTRY')).toBe(true);
    expect(advanceGame('WEEK').result).toMatchObject({ daysAdvanced: 2, stopReason: 'SCHOOL_EVENT', stopEvent: { kind: 'KOSHIEN_DRAW' } });
  });

  it('抽選会に参加するまで甲子園の組み合わせは決まらず、先に少しずつ計算しても同じ組み合わせになる', () => {
    start();
    while (currentQualifier(game())?.status !== 'CHAMPION') {
      toMatch();
      playToday(true);
    }
    while (advanceGame('WEEK', true).result.stopEvent?.kind !== 'KOSHIEN_DRAW');
    const s = game();
    expect(drawWaits(s)).toBe(true);
    expect(currentKoshien(s)).toBeNull();
    expect(nationalKoshien(s)).toBeNull();
    expect(s.koshienFields ?? []).toEqual([]);
    const straight = drawKoshien(s);
    const steps = [...prepareKoshien(s)];
    expect(steps).toHaveLength(49);
    expect(steps.at(-1)).toBe(1);
    joinKoshienDraw();
    expect(drawWaits(s)).toBe(false);
    expect(s.koshien!.slots).toEqual(straight.slots);
    expect(s.koshienFields).toHaveLength(1);
    const { slots } = s.koshien!;
    joinKoshienDraw();
    expect(s.koshien!.slots).toBe(slots);
  });

  it('県予選で優勝すると、8月2日の抽選で甲子園に出て、49代表と決勝まで戦える', () => {
    start();
    // 夏だけの優勝で代表の監督に選ばれるかは、ほかの監督の成績しだい。最後に「届かない」ほうを確かめるので、上に別の監督がいる世界にする
    game().worldSeed = 'a';
    while (currentQualifier(game())?.status !== 'CHAMPION') {
      toMatch();
      playToday(true);
    }
    expect(currentKoshien(game())).toBeNull();
    expect(nextOfficial(game()).label).toBe('夏の甲陽園');
    expect(nationalKoshien(game())).toBeNull();
    const stops = toMatch();
    expect(stops).toContain('2026-08-02');
    const home = currentQualifier(game())!;
    const fought = new Set<string>();
    for (;;) {
      const cup = currentCup(game())!;
      expect(cup.kind).toBe('KOSHIEN');
      expect(cup.title).toBe('夏の甲陽園');
      if (cup.status === 'CHAMPION') break;
      if (!matchToday(game())) toMatch();
      const { match } = matchToday(game())!;
      const teams = matchToday(game())!.cup.sim.bracket.slots.filter((t) => !!t);
      expect(teams).toHaveLength(49);
      expect(new Set(teams.map((t) => t!.id)).size).toBe(49);
      expect(match.opponent.prefecture).not.toBe('鳥取県');
      expect(matchToday(game())!.cup.sim.played).toBe(match.round);
      fought.add(match.opponent.id);
      const fx = createCupFixture(game())!;
      expect(fx.stadium.name).toBe('阪神甲子園球場');
      expect(fx.mercyRule).toBe(false);
      expect(fx.billing).toEqual({ kind: 'TOURNAMENT', tournament: '夏の甲陽園', round: match.name });
      expect(fx.national).toBe(true);
      expect(fx.crowd).toBeGreaterThanOrEqual(0.5);
      if (match.name === '決勝') expect(fx.crowd).toBe(1);
      playToday(true);
    }
    expect(fought.size).toBeGreaterThanOrEqual(5);
    expect(dateKey(game().date)).toBe('2026-08-22');
    expect(game().log.some((l) => l.includes('全国制覇'))).toBe(true);
    // 県予選の結果はそのまま残り、読み直しても同じ
    expect(currentQualifier(game())!.path).toEqual(home.path);
    const path = currentCup(game())!.path;
    const raw = store.get(SAVE)!;
    setGame(null);
    store.set(SAVE, raw);
    expect(currentCup(game())!.path).toEqual(path);
    // 翌日に日本代表の監督が決まる。春に負けていて夏だけの優勝なので、名声度でほかの監督に届かず、依頼は来ない
    advanceGame('DAY');
    const { status, fame } = game().national!;
    expect(status).toBe('CPU');
    expect(fame!.find(([id]) => id === game().school.id)![2]).toBe(1);
    expect(fame![0][0]).not.toBe(game().school.id);
    // 9月の引退や翌年の大会には影響しない
    advanceUntil(() => game().date.month === 9);
    advanceUntil(() => game().date.year === 2027 && game().date.month === 7);
    expect(currentCup(game())!.kind).toBe('SUMMER');
  }, 60_000);

  it('甲子園で負けたら終わり。出ない年も、抽選の日から実際の大会が日付どおりに進む', () => {
    start();
    toMatch();
    playToday(false);
    advanceUntil(() => dateKey(game().date) >= '2026-08-03', 'DAY');
    expect(currentKoshien(game())).toBeNull();
    expect(game().koshien).toBeUndefined();
    const winner = currentQualifier(game())!.sim.bracket.matches.at(-1)![0].winner!.id;
    const early = nationalKoshien(game())!;
    expect(early.played).toBe(0);
    expect(early.bracket.slots.filter(Boolean).map((t) => t!.id)).toContain(winner);
    const at = (day: number) => nationalKoshien({ ...game(), date: { year: 2026, month: 8, day } })!;
    expect(at(8).played).toBe(2);
    expect(at(22).played).toBe(6);
    for (const [k, g] of at(8).results) expect(at(22).results.get(k)).toEqual(g);
  }, 60_000);

  it('負けたら大会は終わり、残りの日程では止まらない。ほかの学校の試合は日付どおりに進む', () => {
    start();
    toMatch();
    const { match } = matchToday(game())!;
    playToday(false);
    const out = currentQualifier(game())!;
    expect(out.status).toBe('OUT');
    expect(out.next).toBeNull();
    expect(out.path.at(-1)!.score!.won).toBe(false);
    for (let r = match.round + 1; r < out.dates.length; r++) {
      expect(currentQualifier(game())!.sim.played).toBe(r);
      advanceUntil(() => dateKey(game().date) >= dateKey(out.dates[r]), 'DAY');
      expect(matchToday(game())).toBeNull();
    }
    const end = currentQualifier(game())!;
    expect(end.sim.played).toBe(end.dates.length);
    expect(end.sim.bracket.matches.at(-1)![0].winner!.id).not.toBe(game().school.id);
    // 相手は、自校に勝った分も成績に入っている。playToday の相手はDHなしの打順なので、必ず出るエースで見る
    const rival = end.sim.squads.get(match.opponent.id)!;
    expect(tournamentRecords(end.sim, match.round + 1).get(rival.starters.find((l) => l.pos === 'P')!.playerId)!.bat.games).toBeGreaterThan(0);
  });

  it('自校が表の上下どちらにいても、勝った学校と得点が正しく残る', () => {
    const seen = new Set<boolean>();
    for (const school of TOTTORI) {
      start(school, { year: 2026, month: 6, day: 25 });
      toMatch();
      const { cup, match } = matchToday(game())!;
      const m = cup.sim.bracket.matches[match.round].find((x) => x.a?.id === school.id || x.b?.id === school.id)!;
      const isA = m.a!.id === school.id;
      const g = playToday(true);
      const saved = currentQualifier(game())!.sim.results.get(`${m.round}-${m.index}`)!;
      expect([isA ? saved.scoreA : saved.scoreB, isA ? saved.scoreB : saved.scoreA]).toEqual([g.scoreB, g.scoreA]);
      expect(!!saved.aBatsLast).toBe(isA);
      expect((isA ? saved.boxA : saved.boxB).bat[0][0]).toMatch(/^me/);
      seen.add(isA);
    }
    expect(seen.size).toBe(2);
  });

  it('同じ試合の結果を2回つけることはできない。試合のない日も同じ', () => {
    start();
    toMatch();
    const g = playToday(true);
    expect(finishOfficialMatch(g)).toBe(false);
    expect(Object.keys(game().qualifier!.games)).toHaveLength(1);
  });

  it('翌年は、新しい組み合わせで大会がまた始まる', () => {
    start();
    toMatch();
    playToday(false);
    const old = game().qualifier!;
    advanceUntil(() => game().date.year === 2027 && game().date.month >= 5);
    expect(currentQualifier(game())).toBeNull();
    toMatch();
    expect(game().qualifier!.year).toBe(2027);
    expect(game().qualifier!.slots).not.toEqual(old.slots);
    expect(game().qualifier!.games).toEqual({});
  });
});

describe('保存と再開・再現性', () => {
  /** 画面を開き直したのと同じように、保存から読み直す */
  const reload = () => {
    const raw = store.get(SAVE)!;
    setGame(null);
    store.set(SAVE, raw);
    const s = loadSave()!;
    setGame(s);
    return s;
  };

  it('大会の途中で保存して再開しても、組み合わせ・結果・成績・次の相手が同じ', () => {
    start();
    toMatch();
    playToday(true);
    toMatch();
    const before = currentQualifier(game())!;
    const fx = createCupFixture(game())!;
    const snapshot = JSON.parse(JSON.stringify([before.path, before.sim.bracket, [...before.sim.results], [...fx.records!]]));
    const raw = store.get(SAVE)!;
    // 別のゲームを開いて、計算の控えを捨てさせてから、元の保存を開き直す
    start(schoolsOf('島根県')[0], { year: 2026, month: 7, day: 1 });
    expect(currentQualifier(game())).toBeNull();
    advanceGame('DAY');
    expect(currentQualifier(game())!.title).toBe('夏の島根大会');
    store.set(SAVE, raw);
    reload();
    const after = currentQualifier(game())!;
    const again = createCupFixture(game())!;
    expect(JSON.parse(JSON.stringify([after.path, after.sim.bracket, [...after.sim.results], [...again.records!]]))).toEqual(snapshot);
    expect(again.roster).toEqual(fx.roster);
    expect(again.stadium).toEqual(fx.stadium);
  });

  it('保存するのは枠と自校の試合だけで、他校の選手や試合は保存しない', () => {
    const school = schoolsOf('福岡県')[0];
    start(school);
    toMatch();
    const { opponent } = matchToday(game())!.match;
    const bare = JSON.stringify(game().qualifier).length;
    expect(bare).toBeLessThan(8_000);
    playToday(true);
    expect(JSON.stringify(game().qualifier).length - bare).toBeLessThan(5_000);
    const ids = JSON.stringify(game().qualifier).match(/opp_[^"]+?_20\d\d/g)!;
    expect(ids.every((id) => id.startsWith(`opp_${opponent.id}_`))).toBe(true);
  });

  it('大会のないころの古いセーブも開け、抽選会のあとなら組み合わせが決まる', () => {
    const old = (date: GameDate) => {
      const s = start(TOTTORI[0], date);
      delete s.qualifier;
      store.set(SAVE, JSON.stringify(s));
      const raw = store.get(SAVE)!;
      setGame(null);
      store.set(SAVE, raw);
      return game();
    };
    expect(old({ year: 2026, month: 5, day: 1 }).qualifier).toBeUndefined();
    expect(old({ year: 2026, month: 7, day: 1 }).qualifier!.year).toBe(2026);
    toMatch();
    // もう開幕していたら、今年は出ずにそのまま続けられる
    expect(old({ year: 2026, month: 7, day: 20 }).qualifier).toBeUndefined();
    expect(advanceGame('WEEK').result.daysAdvanced).toBe(7);
  });

  it('よその大会も、終わった回だけが見え、進めても前の回の結果は変わらない', () => {
    const area = summerAreas('島根県')[0];
    const at = (month: number, day: number) => otherQualifier({ ...game(), date: { year: 2026, month, day } }, area);
    start();
    expect(at(7, 12).results.size).toBe(0);
    const early = at(7, 16);
    expect(early.played).toBeGreaterThan(0);
    expect(early.played).toBeLessThan(early.bracket.rounds);
    const late = at(8, 1);
    expect(late.played).toBe(late.bracket.rounds);
    for (const [k, g] of early.results) expect(late.results.get(k)).toEqual(g);
  });
});

describe('3Dの試合の記録', () => {
  const [a, b] = schoolsOf('福岡県');
  const side = (s: SchoolEntry, mine: boolean) => {
    const { roster, starters } = squadOf({ worldSeed: 'w', schoolYear: 2026 }, s);
    return { id: s.id, name: s.name, prefecture: s.prefecture, isPlayerTeam: mine, roster, starters, uniform: s.uniform };
  };

  /** 強い学校と弱い学校を戦わせる。strongFirst は強い学校が先攻 */
  const play = (i: number, strongFirst: boolean, mercyRule: boolean) => {
    const change = (s: ReturnType<typeof side>, v: number) => ({ ...s, roster: s.roster.map((p) => ({ ...p, abilities: Object.fromEntries(Object.keys(p.abilities).map((k) => [k, v])) as unknown as typeof p.abilities })) });
    const [strong, weak] = [change(side(a, strongFirst), 85), change(side(b, !strongFirst), 15)];
    const m = createLiveMatch({ matchId: 'x', tournamentTitle: 't', roundName: 'r', stadium: { ...STADIUMS.koshien }, mercyRule, teamA: strongFirst ? strong : weak, teamB: strongFirst ? weak : strong });
    const rng = new Rng(`mercy/${i}`);
    for (let n = 0; n < 6000 && !m.isGameOver; n++) stepPitch(m, rng);
    expect(m.isGameOver).toBe(true);
    return gameResultOf(m);
  };
  /** 終わり方がコールドの規則どおりか */
  const checkCalled = (g: GameResult) => {
    const sum = (line: number[]) => line.reduce((s, r) => s + Math.max(0, r), 0);
    const [endA, endB] = [g.lineScoreA, g.lineScoreB];
    expect([sum(endA), sum(endB)]).toEqual([g.scoreA, g.scoreB]);
    const gap = Math.abs(g.scoreA - g.scoreB);
    if (g.innings < 9) expect(gap).toBeGreaterThanOrEqual(mercyLead(g.innings));
    expect(g.innings).toBeGreaterThanOrEqual(5);
    // その前の回が終わったときには、まだ点差がついていない
    for (let n = 5; n < Math.min(9, g.innings); n++) expect(Math.abs(sum(endA.slice(0, n)) - sum(endB.slice(0, n)))).toBeLessThan(mercyLead(n));
  };

  it('コールドゲームは5・6回の10点差、7・8回の7点差で終わり、規則のない試合は9回まで行う', () => {
    expect([4, 5, 6, 7, 8].map(mercyLead)).toEqual([Infinity, 10, 10, 7, 7]);
    expect([calledText(5), calledText(9), calledText(11)]).toEqual(['5回コールド', '', '']);
    let called = 0;
    for (let i = 0; i < 8; i++) {
      for (const first of [true, false]) {
        const g = play(i, first, true);
        checkCalled(g);
        if (g.innings < 9) called++;
        expect([...g.boxA.pit, ...g.boxB.pit].reduce((s, [, l]) => s + l.win + l.loss, 0)).toBe(2);
        expect(play(i, first, false).innings).toBeGreaterThanOrEqual(9);
      }
    }
    expect(called).toBeGreaterThan(4);
  });

  it('他校同士の県予選にもコールドゲームがあり、決勝と甲子園は9回まで行う', () => {
    start(TOTTORI[0], { year: 2026, month: 8, day: 23 });
    let called = 0;
    for (const pref of ['福岡県', '大阪府', '島根県']) {
      const sim = otherQualifier(game(), summerAreas(pref)[0]);
      for (const [k, g] of sim.results) {
        if (Number(k.split('-')[0]) === sim.bracket.rounds - 1) {
          expect(g.innings).toBeGreaterThanOrEqual(9);
          continue;
        }
        checkCalled(g);
        if (g.innings < 9) called++;
      }
    }
    expect(called).toBeGreaterThan(5);
    for (const g of nationalKoshien(game())!.results.values()) expect(g.innings).toBeGreaterThanOrEqual(9);
  }, 60_000);

  it('選手の成績を足すと試合のスコアになり、勝ち投手と負け投手が1人ずつ決まる', () => {
    for (let i = 0; i < 12; i++) {
      const m = createLiveMatch({ matchId: 'x', tournamentTitle: 't', roundName: 'r', stadium: { ...STADIUMS.koshien }, teamA: side(a, false), teamB: side(b, true) });
      const rng = new Rng(`live/${i}`);
      for (let n = 0; n < 4000 && !m.isGameOver; n++) {
        if (n % 9 === 0) m.offenseTactic = n % 18 ? 'STEAL' : 'BUNT';
        stepPitch(m, rng);
      }
      expect(m.isGameOver).toBe(true);
      const g = gameResultOf(m);
      for (const [bat, pit, runs, hits] of [[g.boxA, g.boxB, g.scoreA, g.hitsA], [g.boxB, g.boxA, g.scoreB, g.hitsB]] as const) {
        const pitched = (k: 'r' | 'er' | 'h' | 'k' | 'hr' | 'bb') => pit.pit.reduce((s, [, l]) => s + l[k], 0);
        const batted = (k: 'h' | 'k' | 'hr' | 'bb') => bat.bat.reduce((s, [, l]) => s + l[k], 0);
        expect(pitched('r')).toBe(runs);
        expect(pitched('er')).toBeLessThanOrEqual(runs);
        expect(pitched('h')).toBe(hits);
        for (const k of ['h', 'k', 'hr', 'bb'] as const) expect(pitched(k)).toBe(batted(k));
        for (const [, l] of bat.bat) expect(l.ab + l.bb).toBeLessThanOrEqual(l.pa);
      }
      const outs = (box: typeof g.boxA) => box.pit.reduce((s, [, l]) => s + l.outs, 0);
      const halves = g.lineScoreB.at(-1) === -1 ? g.innings - 1 : g.innings;
      expect(outs(g.boxB)).toBe(g.innings * 3);
      expect(outs(g.boxA)).toBeLessThanOrEqual(halves * 3);
      expect(outs(g.boxA)).toBeGreaterThanOrEqual((halves - 1) * 3);
      const all = [...g.boxA.pit, ...g.boxB.pit].map(([, l]) => l);
      expect(all.reduce((s, l) => s + l.win, 0)).toBe(1);
      expect(all.reduce((s, l) => s + l.loss, 0)).toBe(1);
      expect((g.scoreA > g.scoreB ? g.boxA : g.boxB).pit.some(([, l]) => l.win)).toBe(true);
    }
  });
});

describe('大会の期間中の練習試合', () => {
  it('開幕の日から、自校の最後の試合が終わるまで組めない', () => {
    const s = start();
    expect(cupInProgress(s)).toBeNull();
    toMatch();
    const cup = matchToday(s)!.cup;
    expect(cupInProgress(s)?.kind).toBe('SUMMER');
    // 開幕の前の日は、まだ組める
    expect(cupInProgress({ ...s, date: addDays(cup.dates[0], -1) })).toBeNull();
    expect(cupInProgress({ ...s, date: cup.dates[0] })?.kind).toBe('SUMMER');
    playToday(false);
    expect(cupInProgress(s)).toBeNull();
  });
});
