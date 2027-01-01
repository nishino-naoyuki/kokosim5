import { beforeEach, expect, it, vi } from 'vitest';
import { dateKey, type GameDate } from '../src/core/calendar';
import { buildLineup } from '../src/core/lineup';
import { simulateGame, type TeamProfile } from '../src/core/matchSim';
import { Rng } from '../src/core/rng';
import { schoolsOf } from '../src/core/schools';
import type { Player } from '../src/core/types';
import { benchOf } from '../src/game/bench';
import { drawShowOf, openingShowOf } from '../src/game/ceremony';
import { createCupFixture } from '../src/game/cupMatch';
import { currentCup, currentQualifier, matchToday } from '../src/game/qualifier';
import { answerOffer } from '../src/game/national';
import { pruneSeason, runCup } from '../src/game/season';
import { advanceGame, createNewGame, finishOfficialMatch, game, loadSave, setGame } from '../src/game/state';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});

const start = (prefecture: string, at = 0) => {
  const s = createNewGame(schoolsOf(prefecture)[at], null, `year-${prefecture}`);
  s.quota.unlimited = true;
  s.assignments = Object.fromEntries(s.roster.map((p) => [p.id, 'REST' as const]));
  setGame(s);
};
const side = (id: string, roster: Player[], strong: boolean): TeamProfile => {
  const list = strong ? roster.map((q) => ({ ...q, abilities: Object.fromEntries(Object.keys(q.abilities).map((k) => [k, 95])) as never })) : roster;
  return { id, name: id, lineup: buildLineup(list).map((l) => list.find((p) => p.id === l.playerId)!), pitchers: list.filter((p) => p.position === 'P') };
};
interface Game { kind: string; date: GameDate; name: string }
const shown = new Map<string, number>();
/** 抽選会と開会式の中身が、実際の組み合わせと合っているか。出場校の数を返す */
function checkFilms(): number {
  const cup = currentCup(game())!;
  const draw = drawShowOf(game(), String)!;
  const open = openingShowOf(game(), String)!;
  const teams = draw.slots.filter((t) => t);
  expect(draw.own.name).toBe(game().school.name);
  expect(draw.foe?.name).toBe(cup.path[0].bye ? undefined : cup.path[0].opponent?.name ?? cup.next!.opponent!.name);
  expect(teams.map((t) => t!.number)).toEqual(teams.map((_, i) => i + 1));
  expect(open.teams[open.ownIndex].name).toBe(game().school.name);
  expect(open.teams).toHaveLength(teams.length);
  expect(open.members).toHaveLength(20);
  expect(open.members.every((p) => !benchOf(game()) || benchOf(game())!.includes(p.id))).toBe(true);
  return teams.length;
}
/** 今日の試合を、思いどおりの勝ち負けになるまで計算して終える */
function play(win: boolean): Game {
  const { cup, match } = matchToday(game())!;
  const { roster } = createCupFixture(game())!;
  // 相手はいつも20人。抽選会と開会式は、甲子園の大会だけ
  expect(roster).toHaveLength(20);
  const grand = ['KOSHIEN', 'SENBATSU'].includes(cup.kind);
  expect([!!drawShowOf(game(), String), !!openingShowOf(game(), String)]).toEqual([grand, grand]);
  if (grand && !shown.has(cup.kind)) shown.set(cup.kind, checkFilms());
  // 秋からは新チーム（2学年）どうし、春と夏は3学年
  expect(roster.some((p) => p.grade === 3)).toBe(['SPRING', 'SPRING_AREA', 'SUMMER', 'KOSHIEN'].includes(cup.kind));
  for (let n = 0; ; n++) {
    const g = simulateGame(side(match.opponent.id, roster, !win), side(game().school.id, game().roster, win), new Rng(`${dateKey(match.date)}/${n}`));
    if ((g.winnerId === game().school.id) !== win) continue;
    expect(finishOfficialMatch(g)).toBe(true);
    return { kind: cup.kind, date: match.date, name: match.name };
  }
}
/** 日程を進める。甲子園で優勝して来る日本代表監督の依頼は、断る（返事をするまで進まない） */
function step(): void {
  answerOffer(game(), false);
  advanceGame('MONTH');
}
/** end の日まで進める。勝ち負けは win が決める */
function season(end: string, win: (kind: string) => boolean): Game[] {
  const out: Game[] = [];
  while (dateKey(game().date) < end) {
    const due = matchToday(game());
    if (due) out.push(play(win(due.cup.kind)));
    else step();
  }
  return out;
}

it('全勝すると1年に8段階の大会を正しい月に戦い、途中で保存を読み直しても続けられる（愛知）', () => {
  start('愛知県');
  const games = season('2026-09-20', () => true);
  const before = currentCup(game())!;
  setGame(loadSave());
  expect(currentCup(game())!.path.map((m) => m.score)).toEqual(before.path.map((m) => m.score));
  expect(currentCup(game())!.stage).toBe(before.stage);
  games.push(...season('2027-03-31', () => true), play(true));
  advanceGame('DAY');

  const months: Record<string, number[]> = {};
  for (const g of games) if (!(months[g.kind] ??= []).includes(g.date.month)) months[g.kind].push(g.date.month);
  expect(months).toEqual({ SPRING: [5], SPRING_AREA: [5], SUMMER: [7], KOSHIEN: [8], AUTUMN: [9], AUTUMN_AREA: [10], JINGU: [11], SENBATSU: [3] });
  expect([...shown]).toEqual([['KOSHIEN', 49], ['SENBATSU', 32]]);
  // 春の優勝校は、夏の県大会にスーパーシードで3回戦から出る
  expect(games.find((g) => g.kind === 'SUMMER')!.name).toBe('3回戦');
  expect(currentCup(game())).toMatchObject({ kind: 'SENBATSU', status: 'CHAMPION' });
  expect(game().champions?.map((c) => c.cup ?? 'SUMMER').sort()).toEqual(['JINGU', 'SENBATSU', 'SUMMER']);

  // 秋の優勝校は翌年の春のシードで、2年目もつながる
  const next = season('2027-05-10', () => true);
  expect(next[0]).toMatchObject({ kind: 'SPRING', name: '2回戦' });
}, 60_000);

it('近畿の3位校は出場校決定戦を戦い、勝てば近畿大会、負ければ終わり（滋賀）', () => {
  for (const win of [true, false]) {
    start('滋賀県');
    season('2026-09-05', () => false);
    // 準決勝だけ負けて、3位決定戦に勝つ
    const names: string[] = [];
    while (dateKey(game().date) < '2026-10-01') {
      const due = matchToday(game());
      if (due) names.push(play(due.match.name !== '準決勝').name);
      else step();
    }
    expect(names.slice(-2)).toEqual(['準決勝', '3位決定戦']);
    const rest = season('2026-10-25', (k) => k === 'AUTUMN_AREA' && win);
    expect(rest[0]).toMatchObject({ name: '出場校決定戦', date: { month: 10, day: 10 } });
    expect(rest.length > 1).toBe(win);
  }
}, 60_000);

it('予選で負けても敗者復活から県大会へ、リーグ戦は負けても次の試合がある（秋田・岡山）', () => {
  start('秋田県');
  season('2026-09-05', () => false);
  const akita: Game[] = [];
  let lost = false;
  while (dateKey(game().date) < '2026-10-01') {
    if (!matchToday(game())) { step(); continue; }
    const final = matchToday(game())!.match.name.includes('ブロック決勝');
    akita.push(play(!final));
    lost ||= final;
  }
  expect(lost).toBe(true);
  expect(akita.some((g) => g.name === '敗者復活戦')).toBe(true);
  expect(akita.at(-1)!.name).toBe('決勝');

  start('岡山県');
  season('2026-09-05', () => false);
  const okayama = season('2026-10-01', () => false);
  expect(okayama.length).toBeGreaterThanOrEqual(2);
  expect(okayama.every((g) => g.name.includes('戦'))).toBe(true);
  expect(currentCup(game())!.status).toBe('OUT');
}, 60_000);

it('季節の大会がない前からのセーブは、夏をそのまま続け、秋から新しい大会に入る', () => {
  start('愛知県');
  season('2026-07-10', () => false);
  const old = JSON.parse(store.get('kokosim5.save.v1')!);
  const slots = JSON.stringify(currentQualifier(game())!.sim.bracket.slots);
  delete old.season;
  store.set('kokosim5.save.v1', JSON.stringify(old));
  setGame(loadSave());
  expect(JSON.stringify(currentQualifier(game())!.sim.bracket.slots)).toBe(slots);
  const games = season('2027-05-10', () => false);
  expect(games.map((g) => g.kind).filter((k, i, a) => a.indexOf(k) === i)).toEqual(['SUMMER', 'AUTUMN', 'SPRING']);
  expect(game().season!.since).toBe(2027);
}, 60_000);

it('前の年度より古い上位校の記録は捨て、保存が増え続けない', () => {
  start('鳥取県');
  const s = game();
  s.season!.tops = { 'AUTUMN/2024/鳥取県': 'a', 'AUTUMN/2025/鳥取県': 'b', 'SPRING/2026/鳥取県': 'c' };
  pruneSeason(s);
  expect(Object.keys(s.season!.tops)).toEqual(['AUTUMN/2025/鳥取県', 'SPRING/2026/鳥取県']);
  expect(runCup(s, 'AUTUMN', '鳥取県', 2026)).toBeNull();
});
