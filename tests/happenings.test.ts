import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, dateKey, type GameDate } from '../src/core/calendar';
import { schoolsOf } from '../src/core/schools';
import { ABILITY_KEYS } from '../src/core/types';
import { schoolYearOf } from '../src/core/opponents';
import { keepAlumni } from '../src/game/alumni';
import { beginCamp, CAMP_HARD, campMenu, campSpan } from '../src/game/camp';
import { placeOf, planGifts } from '../src/game/donation';
import { ARTS } from '../src/game/happenings/art';
import { answer, beforeAdvance, boostOn, ensureHappen, fireById, happenOn, HAPPENING_BY_ID, yearPlan } from '../src/game/happenings/engine';
import { HAPPENINGS } from '../src/game/happenings/list';
import type { Card, Gift } from '../src/game/happenings/types';
import { drawTickets, PRIZES, TICKET_PRICE } from '../src/game/happenings/visitors';
import { expand } from '../src/game/happenings/words';
import type { Qualifier } from '../src/game/qualifier';
import { advanceGame, createNewGame, game, loadSave, menuFor, setGame, type GameState } from '../src/game/state';

let store: Record<string, string> = {};
beforeEach(() => {
  store = {};
  vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } });
});
const make = (seed = 'happen', date: GameDate = { year: 2026, month: 11, day: 12 }): GameState => {
  const s = createNewGame(schoolsOf('福岡県')[3], null, seed);
  s.date = date;
  s.happen!.upto = dateKey(date);
  return s;
};
const giftOf = (id: string): Partial<Card> => (id.startsWith('GIFT_') ? { gift: { key: id, date: '', kind: 'PREF', title: '秋季福岡大会', place: 4, amount: 100_000 } as Gift } : {});
const overLimit = (s: GameState): number => s.roster.reduce((n, p) => n + ABILITY_KEYS.filter((k) => p.abilities[k] > p.potential![k] + 1e-6).length, 0);

describe('できごとの中身', () => {
  it('記号は重ならず、絵の名前は一覧にあり、文はすべて作れる', () => {
    expect(HAPPENING_BY_ID.size).toBe(HAPPENINGS.length);
    for (const h of HAPPENINGS) {
      expect(ARTS, h.id).toHaveProperty(h.art);
      expect(!!h.choices || !!h.run, h.id).toBe(true);
      for (const line of h.open) for (const t of expand(line)) if (/[[\]{}|]|undefined/.test(t)) throw new Error(`${h.id}: ${t}`);
      // 監督が選ぶものには、部費がなくても選べるものがある
      if (h.choices) expect(h.choices.some((c) => !c.cost), h.id).toBe(true);
    }
  });
  it('どのできごとの、どの選択肢も最後まで進み、能力の限界と部費の0円を破らない', () => {
    for (const h of HAPPENINGS) for (const c of h.choices ?? [null]) for (const seed of ['a', 'b', 'c']) {
      const s = make(seed, { year: 2026, month: h.id === 'CAMP_SUMMER' ? 8 : 12, day: 12 });
      if (h.id === 'LOTTERY_DRAW') s.happen!.lotto = { year: 2026, n: 100 };
      if (h.group === 'TRAIT_WORK' || h.group === 'RICH') s.roster[0].traits = ['RICH', 'FRAIL', s.roster[0].position === 'P' ? 'JAM_DOWN' : 'WHIFF'];
      if (h.id === 'CAMP_END') beginCamp(s, 'WINTER', s.date, addDays(s.date, 4), 'ALL', 'NORMAL');
      expect(fireById(s, h.id, s.date, undefined, giftOf(h.id)), h.id).toBe(true);
      const card = [...s.happen!.waiting, ...s.happen!.news][0];
      if (c && !answer(s, card.key, c.id)) continue; // 今は選べない（覚えられる球種がないなど）
      const text = card.open + card.result!.text + card.result!.chips.map((x) => x.text).join();
      expect(card.result!.text.length, h.id).toBeGreaterThan(5);
      if (/[[\]{}|%]|undefined|NaN/.test(text)) throw new Error(`${h.id}/${c?.id}: ${text}`);
      expect(overLimit(s), `${h.id}/${c?.id}`).toBe(0);
      expect(s.funds).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('できごとの起き方', () => {
  /** 試合のない部で、日付だけを進める */
  const live = (s: GameState, years: number, each: (c: Card) => void) => {
    for (const end = s.date.year + years; s.date.year < end;) {
      s.date = addDays(s.date, 1);
      const { month, day } = s.date;
      const fixed = (month === 12 && day === 25) || (month === 10 && day === 5);
      happenOn(s, s.date, fixed);
      if (fixed) fireById(s, month === 12 ? 'CAMP_WINTER' : 'SPORTS_DAY', s.date);
      for (const c of [...s.happen!.waiting, ...s.happen!.news]) each(c);
      beforeAdvance(s);
      for (const p of s.roster) p.injury = null;
    }
  };
  it('100年続けても、できごとの文は同じものが出ない。12月〜2月は特に多い', () => {
    const s = make('hundred');
    const seen = new Map<string, string>();
    const months = new Map<number, number>();
    const winters = new Map<number, string[]>();
    let count = 0;
    live(s, 100, (c) => {
      const raw = `${c.id}/${c.open}`;
      expect(seen.get(raw), raw).toBeUndefined();
      seen.set(raw, c.date);
      const m = Number(c.date.slice(5, 7));
      months.set(m, (months.get(m) ?? 0) + 1);
      count++;
      if (m === 12 || m <= 2) { const y = schoolYearOf({ year: Number(c.date.slice(0, 4)), month: m, day: 1 }); winters.set(y, [...(winters.get(y) ?? []), c.id]); }
    });
    expect(count / 100).toBeGreaterThan(28);
    expect(count / 100).toBeLessThan(42);
    const winter = [12, 1, 2].reduce((n, m) => n + months.get(m)!, 0) / 100;
    expect(winter).toBeGreaterThan(12);
    expect(winter).toBeLessThan(20);
    // どの冬も、顔ぶれが違う
    expect(new Set([...winters.values()].map((l) => [...l].sort().join())).size).toBe(winters.size);
  }, 60_000);

  it('予定は種と年度だけで決まり、同じ日を2度調べても、読み直しても、同じ結果になる', () => {
    expect(yearPlan('x', 2030)).toEqual(yearPlan('x', 2030));
    const s = make('again');
    const slot = yearPlan('again', 2026).find((p) => p.group === 'LOTTERY')!;
    const [year, month, day] = slot.date.split('-').map(Number);
    s.date = addDays({ year, month, day }, -1);
    const copy = structuredClone(s);
    for (const g of [s, copy]) happenOn(g, { year, month, day }, false);
    expect(s.happen!.waiting).toHaveLength(1);
    expect(copy.happen).toEqual(s.happen);
    expect(happenOn(s, { year, month, day }, false)).toBe(false);
    expect(s.happen!.waiting).toHaveLength(1);
    // 選んだ結果は1度だけ。もう1度選んでも変わらない
    const before = s.funds;
    const { key } = s.happen!.waiting[0];
    answer(s, key, 'BUY100');
    answer(copy, key, 'BUY100');
    expect(s.funds).toBe(before - 100 * TICKET_PRICE);
    expect(answer(s, key, 'BUY10')).toBeNull();
    expect(copy.happen).toEqual(s.happen);
  });

  it('試合や行事の日は先送りし、大会が近いときは、けがや風邪で休ませない', () => {
    const s = make('near', { year: 2026, month: 4, day: 24 });
    for (let i = 0; i < 60; i++) {
      s.happen!.late.push({ key: `t/${i}`, group: i % 2 ? 'COLD' : 'FALL', tries: 0 });
      s.happen!.upto = '2026-04-24';
      happenOn(s, { year: 2026, month: 4, day: 25 }, false);
    }
    expect(s.roster.some((p) => p.injury)).toBe(false);
    s.happen!.news = [];
    s.happen!.late = [{ key: 'z', group: 'HELP', tries: 0 }];
    s.happen!.upto = '2026-04-24';
    happenOn(s, { year: 2026, month: 4, day: 25 }, true);
    expect(s.happen!.news).toHaveLength(0);
    expect(s.happen!.late.some((l) => l.key === 'z')).toBe(true);
  });

  it('日本代表に行っている部員は、出てこない', () => {
    const s = make('japan', { year: 2026, month: 8, day: 26 });
    const stay = s.roster.filter((p) => p.grade < 3).slice(0, 2);
    const from = Object.fromEntries(s.roster.filter((p) => !stay.includes(p)).map((p) => [p.id, { schoolId: s.school.id, school: '', prefecture: '' }]));
    s.national = { year: 2026, status: 'PICKED', by: 'KOSHIEN', games: {}, history: [], team: { from, roster: [], lineup: [], jersey: {}, dh: true } } as unknown as GameState['national'];
    fireById(s, 'FIREWORK', s.date);
    expect(new Set(s.happen!.news[0].who)).toEqual(new Set(stay.map((p) => p.id)));
  });
});

describe('日程とのつながり', () => {
  it('選ぶできごとで止まり、保存され、返事をしないで進めても先へ行ける', () => {
    const s = make('stop', { year: 2026, month: 12, day: 6 });
    s.quota.unlimited = true;
    setGame(s);
    let rep = advanceGame(7);
    for (let i = 0; i < 6 && !game().happen!.waiting.some((c) => c.id === 'LOTTERY'); i++) rep = advanceGame(7);
    expect(rep.result.stopReason).toBe('HAPPENING');
    const saved = loadSave()!;
    expect(saved.happen).toEqual(JSON.parse(JSON.stringify(game().happen)));
    const day = dateKey(game().date);
    advanceGame(1);
    expect(dateKey(game().date) > day).toBe(true);
    // 返事をしなければ、買わなかったことになる
    expect(game().happen!.lotto).toBeUndefined();
  }, 30_000);
  it('できごとがない版のセーブは、今日から先だけが起きる。終わった大会の寄付は、さかのぼって届かない', () => {
    const s = make('old');
    delete s.happen;
    ensureHappen(s);
    expect(s.happen!.upto).toBe('2026-11-12');
    expect(s.happen!.gifts).toHaveLength(0);
  });
});

describe('合宿', () => {
  it('冬は12/25から5日間。夏は、自校の夏が終わるまで日が決まらない', () => {
    const s = make();
    expect(campSpan(s, 'WINTER', 2026)).toEqual({ from: { year: 2026, month: 12, day: 25 }, to: { year: 2026, month: 12, day: 29 } });
    expect(campSpan(s, 'SUMMER', 2026)).toBeNull();
  });
  it('期間中は特別メニューになり、よく伸びて疲れる。終わると元に戻り、まとめが届く', () => {
    const run = (camp: boolean) => {
      const s = make('camp', { year: 2026, month: 12, day: 24 });
      s.quota.unlimited = true;
      setGame(s);
      advanceGame(1);
      expect(s.happen!.waiting.at(-1)!.id).toBe('CAMP_WINTER');
      answer(s, s.happen!.waiting.at(-1)!.key, camp ? 'BAT-HARD' : 'NONE');
      const sum = () => s.roster.reduce((n, p) => n + p.abilities.contact + p.abilities.power + p.abilities.eye, 0);
      const before = sum();
      if (camp) expect(menuFor(s, s.roster.find((p) => p.position !== 'P' && p.fatigue < 60)!)).toBe('CONTACT');
      let ended = false;
      for (let i = 0; i < 8; i++) { advanceGame(1); ended ||= s.happen!.waiting.some((c) => c.id === 'CAMP_END'); }
      expect(ended).toBe(camp);
      expect(s.camp).toBeUndefined();
      return sum() - before;
    };
    expect(run(true)).toBeGreaterThan(run(false) * 1.8);
  }, 30_000);
  it('疲れた部員は、きつさに合わせて休む', () => {
    const s = make();
    const p = s.roster[0];
    for (const load of ['LIGHT', 'NORMAL', 'HARD'] as const) {
      beginCamp(s, 'WINTER', s.date, addDays(s.date, 4), 'RUN', load);
      p.fatigue = CAMP_HARD[load].rest;
      expect(campMenu(s.camp!, p, s.date)).toBe('REST');
      p.fatigue--;
      expect(campMenu(s.camp!, p, s.date)).not.toBe('REST');
    }
  });
  it('練習の効果が上がるできごとは、期間が過ぎると終わる', () => {
    const s = make();
    s.happen!.boosts.push({ from: '2026-11-12', until: '2026-11-20', rate: 1.2, label: '', keys: ['contact'] });
    expect(boostOn(s, s.date)).toEqual({ contact: 1.2 });
    expect(boostOn(s, { year: 2026, month: 11, day: 21 })).toEqual({});
  });
});

describe('お金と卒業生', () => {
  it('宝くじは、買うほど得にはならない。超大当たりはごくまれ', () => {
    const back = PRIZES.reduce((n, p) => n + p.yen * p.rate, 0) / TICKET_PRICE;
    expect(back).toBeGreaterThan(0.7);
    expect(back).toBeLessThan(1);
    expect(PRIZES[0].rate * 100).toBeLessThan(0.01);
    expect(drawTickets(3, () => 0)).toEqual([{ prize: PRIZES[0], count: 3 }]);
    expect(drawTickets(3, () => 0.99)).toEqual([]);
  });
  const cup = (lost: number | null, more: Partial<Qualifier> = {}): Qualifier => ({
    status: lost === null ? 'CHAMPION' : 'OUT', next: null, sim: { bracket: { rounds: 5 } },
    path: Array.from({ length: lost === null ? 5 : lost + 1 }, (_, round) => ({ round, score: { mine: 1, theirs: 0, won: round !== lost } })), ...more,
  }) as unknown as Qualifier;
  it('順位は、負けた回から決まる。予選や、大会の途中では決まらない', () => {
    expect([null, 4, 3, 2, 1].map((l) => placeOf(cup(l)))).toEqual([1, 2, 4, 8, 16]);
    expect(placeOf(cup(3, { stageId: 'PRE' }))).toBeNull();
    expect(placeOf(cup(3, { status: 'ALIVE' }))).toBeNull();
    expect(placeOf(cup(null, { stageId: 'THIRD' }))).toBe(4);
  });
  it('センバツ出場の寄付は1度だけ、3日後に届く', () => {
    const s = make('gift', { year: 2027, month: 1, day: 25 });
    s.season!.senbatsu = { year: 2026, own: true, ids: [] } as unknown as NonNullable<GameState['season']>['senbatsu'];
    planGifts(s);
    planGifts(s);
    expect(s.happen!.gifts).toHaveLength(1);
    expect(s.happen!.gifts[0].date).toBe('2027-01-28');
    const before = s.funds;
    for (let i = 1; i <= 5; i++) happenOn(s, addDays(s.date, i), false);
    expect(s.happen!.waiting.filter((c) => c.id.startsWith('GIFT_'))).toHaveLength(1);
    expect(s.funds - before).toBeGreaterThanOrEqual(500_000);
  });
  it('3月に卒業した部員が控えに入り、OBとして名前と守備位置のまま訪ねてくる', () => {
    const s = make('ob', { year: 2027, month: 1, day: 12 });
    s.lastGraduates = s.roster.filter((p) => p.grade === 3);
    s.roster = s.roster.filter((p) => p.grade < 3);
    keepAlumni(s);
    expect(s.alumni).toBeUndefined(); // まだ在学中
    s.date = { year: 2027, month: 3, day: 5 };
    keepAlumni(s);
    keepAlumni(s);
    expect(s.alumni).toHaveLength(s.lastGraduates.length);
    fireById(s, 'OB_PITCHER', s.date);
    const { ob } = s.happen!.waiting[0];
    const real = s.lastGraduates.find((p) => p.id === ob!.id)!;
    expect(real.position).toBe('P');
    expect(ob!.family).toBe(real.name.family);
  });
});
