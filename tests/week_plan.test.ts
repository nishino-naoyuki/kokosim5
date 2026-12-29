import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, dateKey, toUtc } from '../src/core/calendar';
import { WEEK_PRESETS, defaultPlan, forecastWeek, menuOn, plannedWeek, themeMenu, weekdayOf } from '../src/core/weekPlan';
import { schoolsOf } from '../src/core/schools';
import { advanceGame, copyTeamWeek, createNewGame, ensureTraining, game, loadSave, menuFor, setAutoRest, setGame, setPitcherDay, setPitcherWeek, setPlanMode, setPlayerDays, setTeamDay, setTeamWeek } from '../src/game/state';
import { champion, type Bracket } from '../src/core/tournament';
import { drawBracket } from '../src/core/tournamentSim';
import { bracketPageSvg } from '../src/ui/bracketView';
import type { GameResult } from '../src/core/matchSim';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  setGame(createNewGame(schoolsOf('福岡県')[0], '監督', 'week-plan'));
});

const pitcher = () => game().roster.find((p) => p.position === 'P')!;
const fielder = () => game().roster.find((p) => p.position === 'SS')!;

describe('1週間の練習メニュー', () => {
  it('曜日は月曜から数える', () => {
    expect(weekdayOf({ year: 2026, month: 4, day: 6 })).toBe(0); // 月曜
    expect(weekdayOf({ year: 2026, month: 4, day: 12 })).toBe(6); // 日曜
  });

  it('初めから休養日が入っていて、何もしなくても1か月けが人が出ず、疲れもたまらない', () => {
    expect(defaultPlan().week.filter((t) => t === 'REST')).toHaveLength(2);
    for (let i = 0; i < 22; i++) {
      const rep = advanceGame(1);
      expect(rep.injuries).toEqual([]);
    }
    expect(Math.max(...game().roster.map((p) => p.fatigue))).toBeLessThan(80);
  });

  it('チームの練習は、守る位置に合わせて部員の練習に変わる', () => {
    expect(themeMenu('BATTING', { position: 'P' }, 'PITCHING')).toBe('PITCHING');
    expect(themeMenu('DEFENSE', { position: 'SS' }, 'BATTING')).toBe('INFIELD');
    expect(themeMenu('DEFENSE', { position: 'CF' }, 'BATTING')).toBe('OUTFIELD');
    expect(themeMenu('AUTO', { position: 'SS' }, 'BATTING')).toBe('BATTING');
  });

  it('曜日ごとに決めた練習が、その日に行われる', () => {
    setTeamWeek(WEEK_PRESETS.find((p) => p.id === 'BALANCE')!.week);
    setTeamDay(2, 'REST'); // 水曜（4/8）
    expect(game().roster.every((p) => menuFor(game(), p) === 'REST')).toBe(true);
    const before = fielder().abilities.contact;
    advanceGame(1);
    expect(fielder().abilities.contact).toBe(before);
    advanceGame(1); // 木曜は休養
    advanceGame(1); // 金曜は打撃
    expect(fielder().abilities.contact).toBeGreaterThan(before);
  });

  it('野手と投手は別々に決められ、片方を変えても、もう片方は変わらない', () => {
    setTeamDay(2, 'BATTING', 'F');
    setPitcherDay(2, 'PHYSICAL');
    expect(menuFor(game(), pitcher())).toBe('PHYSICAL');
    expect(menuFor(game(), fielder())).toBe('BATTING');
    setTeamDay(2, 'REST', 'F');
    expect(menuFor(game(), pitcher())).toBe('PHYSICAL');
    expect(menuFor(game(), fielder())).toBe('REST');
    setPitcherWeek(Array(7).fill('REST'));
    setTeamDay(2, 'BATTING', 'F');
    expect(menuFor(game(), pitcher())).toBe('REST');
    expect(menuFor(game(), fielder())).toBe('BATTING');
  });

  it('投手の予定がない前からのセーブでは、これまでと同じ練習になる', () => {
    const plan = ensureTraining(game());
    const before = [...plan.pitchers];
    delete (plan as { pitchers?: unknown }).pitchers;
    expect(ensureTraining(game()).pitchers).toEqual(before);
  });

  it('疲れた部員だけが自動で休み、切れば休まない', () => {
    setTeamDay(2, 'BATTING');
    fielder().fatigue = 60;
    expect(menuFor(game(), fielder())).toBe('REST');
    expect(menuFor(game(), pitcher())).toBe('PITCHING');
    setAutoRest(false);
    expect(menuFor(game(), fielder())).toBe('BATTING');
  });

  it('細かく：かんたんの予定から始まり、部員ごと・曜日ごとに変えられ、保存される', () => {
    const [a, b] = [fielder(), pitcher()];
    const simple = plannedWeek(ensureTraining(game()), a, game().assignments[a.id]);
    setPlanMode('DETAIL');
    expect(ensureTraining(game()).each[a.id]).toEqual(simple);
    setPlayerDays([a.id], [2, 3], 'OUTFIELD');
    expect(menuFor(game(), a)).toBe('OUTFIELD');
    expect(menuFor(game(), b)).toBe('PHYSICAL');
    const saved = loadSave()!;
    expect(saved.training!.each[a.id].slice(2, 4)).toEqual(['OUTFIELD', 'OUTFIELD']);
    setPlanMode('SIMPLE');
    expect(menuFor(game(), a)).toBe('PHYSICAL');
    setPlanMode('DETAIL');
    expect(menuFor(game(), a)).toBe('OUTFIELD'); // 切り替えても、決めた予定は残る
    copyTeamWeek();
    expect(menuFor(game(), a)).toBe('PHYSICAL');
  });

  it('予定に無い部員（新入部員）は、チームの予定に従う', () => {
    setPlanMode('DETAIL');
    delete ensureTraining(game()).each[pitcher().id];
    expect(menuFor(game(), pitcher())).toBe('PHYSICAL');
  });

  it('週間メニューができる前のセーブも、標準の予定で続けられる', () => {
    const old = structuredClone(game());
    delete old.training;
    delete old.growthBase;
    for (const p of old.roster) old.assignments[p.id] = 'REST';
    store.set('kokosim5.save.v1', JSON.stringify(old));
    setGame(loadSave());
    advanceGame(1);
    expect(game().training).toEqual(defaultPlan());
    expect(game().assignments[pitcher().id]).toBe('PITCHING');
    expect(Object.keys(game().growthBase!)).toHaveLength(game().roster.length);
  });

  it('見こみは、実際に7日進めた伸びとだいたい同じで、部員は変わらない', () => {
    const s = game();
    const before = structuredClone(s.roster);
    const f = forecastWeek(s.roster, ensureTraining(s), s.assignments, s.date, s.facilities);
    expect(s.roster).toEqual(before);
    advanceGame(7);
    for (const p of s.roster) {
      const was = before.find((x) => x.id === p.id)!;
      expect(p.abilities.contact - was.abilities.contact).toBeCloseTo(f.gains.get(p.id)!.contact ?? 0, 1);
      expect(Math.abs(p.fatigue - f.fatigue.get(p.id)!)).toBeLessThan(25);
    }
  });

  it('menuOn：けが人は、どの予定でも休む', () => {
    const p = { ...fielder(), injury: { severity: 'MINOR' as const, daysRemaining: 3, totalDays: 3 } };
    expect(menuOn(ensureTraining(game()), p, 'BATTING', game().date)).toBe('REST');
  });
});

describe('日数を決めて進める', () => {
  it('選んだ日まで進み、とちゅうの行事で止まる', () => {
    const from = game().date;
    const rep = advanceGame(10);
    expect(rep.result.daysAdvanced).toBe(10);
    expect(dateKey(game().date)).toBe(dateKey(addDays(from, 10)));
    const far = Math.round((toUtc({ year: 2026, month: 6, day: 20 }) - toUtc(game().date)) / 86_400_000);
    const stopped = advanceGame(far);
    expect(stopped.result.daysAdvanced).toBeLessThan(far);
    expect(stopped.result.stopReason).not.toBeNull();
  });

  it('ランクが上がった能力を知らせる', () => {
    setTeamDay(2, 'BATTING');
    // 画面の数字（四捨五入）が50になると C
    fielder().abilities.contact = 49.49;
    expect(advanceGame(1).rankUps).toContainEqual({ name: fielder().name.family, ability: 'contact', rank: 'C' });
  });
});

describe('トーナメント表の線とスコア', () => {
  const teams = schoolsOf('福岡県').slice(0, 4);
  const draw = (): { b: Bracket; results: Map<string, GameResult> } => {
    const b = drawBracket(teams, 'line', 0);
    const results = new Map<string, GameResult>();
    // 1回戦だけ終わっていて、どちらも上の学校が 5-2 で勝った
    for (const m of b.matches[0]) {
      m.winner = m.a;
      results.set(`0-${m.index}`, { scoreA: 5, scoreB: 2 } as GameResult);
      b.matches[1][0][m.index === 0 ? 'a' : 'b'] = m.a;
    }
    return { b, results };
  };
  const svg = (b: Bracket, results: Map<string, GameResult>) => bracketPageSvg({ bracket: b, results, pageKey: 'ALL', mineId: null, activeKey: null, label: (t) => t.name, prize: '優勝', width: 640 });
  const red = (html: string) => /<path d="([^"]*)" class="rb-win"/.exec(html)![1];

  it('勝った学校は横・縦・横の赤い線になり、上下にスコアが出て、押すと詳細が開く', () => {
    const { b, results } = draw();
    const html = svg(b, results);
    const nodes = [...html.matchAll(/data-act="bk-match" data-key="([^"]+)" transform="translate\(([\d.]+) ([\d.]+)\)"[\s\S]*?y="-6" class="rb-score w">(\d+)<[\s\S]*?y="19" class="rb-score ">(\d+)</g)];
    expect(nodes.map((n) => [n[1], n[4], n[5]])).toEqual([['0-0', '5', '2'], ['0-1', '5', '2']]);
    expect(champion(b)).toBeNull();
    // 決勝がまだでも、勝った2校は横・縦のあと、決勝の縦線の手前まで横に赤くなる
    expect(red(html).match(/M[\d.]+ [\d.]+H[\d.]+V[\d.]+/g)).toHaveLength(2);
    expect(red(html).match(/M[\d.]+ [\d.]+H[\d.]+(?=M|$)/g)).toHaveLength(2);
  });

  it('次の試合で負けた学校も、勝ち上がった横の線までは赤いまま', () => {
    const { b, results } = draw();
    b.matches[1][0].winner = b.matches[1][0].a;
    results.set('1-0', { scoreA: 1, scoreB: 0 } as GameResult);
    const html = svg(b, results);
    const [, , y] = /data-key="0-1" transform="translate\(([\d.]+) ([\d.]+)\)/.exec(html)!;
    expect(red(html)).toMatch(new RegExp(`M[\\d.]+ ${y.replace('.', '\\.')}H[\\d.]+(M|$)`));
  });
});
