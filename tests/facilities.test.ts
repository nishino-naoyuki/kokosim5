import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createAbilities } from '../src/core/abilities';
import { FACILITY_ITEMS, MAX_GROWTH_BONUS, ON_GROUND, effectRows, effectText, facilityCare, facilityGrowth, growthBonus, growthPreview } from '../src/core/facilities';
import { MENU_TARGETS } from '../src/core/constants';
import { Rng } from '../src/core/rng';
import { processTrainingDay } from '../src/core/training';
import type { Player, TrainingMenu } from '../src/core/types';
import { areasOf, createCustomSchool, DEFAULT_NEW_UNIFORM } from '../src/core/schools';
import { advanceGame, createNewGame, hireScout, payMonthly, startTrialGame, type GameState } from '../src/game/state';

const make = (over: Partial<Player> = {}): Player => ({
  id: 'p1', name: { family: '宮本', given: '健' }, faceSeed: '0123456789abcdef', grade: 2, position: 'SS', throws: 'R', bats: 'R',
  personality: 'COMPETITIVE', growthType: 'NORMAL', abilities: createAbilities(50), condition: 0, fatigue: 0, injury: null, traits: [], ...over,
});
const train = (p: Player, menu: TrainingMenu, facilities: string[], month = 5, isSunday = false) =>
  processTrainingDay([p], new Map([[p.id, menu]]), { isSunday, facilities, month }, new Rng('same')).gains.get(p.id);
const item = (id: string) => FACILITY_ITEMS.find((x) => x.id === id)!;

describe('道具・設備の効果', () => {
  it('変化球マシンは打撃練習の長打力・ミート力だけを30%伸ばす', () => {
    const a = train(make(), 'BATTING', [])!;
    const b = train(make(), 'BATTING', ['rotor_machine'])!;
    expect(b.power! / a.power!).toBeCloseTo(1.3);
    expect(b.contact! / a.contact!).toBeCloseTo(1.3);
    expect(b.eye! / a.eye!).toBeCloseTo(1);
    expect(train(make(), 'INFIELD', ['rotor_machine'])).toEqual(train(make(), 'INFIELD', []));
  });

  it('全部買っても上乗せは+45%まで、何もなければ変化なし', () => {
    const all = FACILITY_ITEMS.map((x) => x.id);
    for (const menu of ['BATTING', 'INFIELD', 'OUTFIELD', 'PITCHING', 'PHYSICAL'] as const) {
      expect(facilityGrowth([], menu, 1)).toEqual({});
      for (const v of Object.values(facilityGrowth(all, menu, 1))) expect(v).toBeLessThanOrEqual(1 + MAX_GROWTH_BONUS + 1e-9);
    }
  });

  it('ドームは梅雨と冬だけ効く', () => {
    expect(growthBonus(['dome'], 'BATTING', 'power', 1)).toBeCloseTo(0.2);
    expect(growthBonus(['dome'], 'BATTING', 'power', 5)).toBe(0);
  });

  it('酸素カプセルは疲労を25%、ケガを30%減らす', () => {
    const a = make();
    const b = make();
    train(a, 'BATTING', []);
    train(b, 'BATTING', ['o2_capsule']);
    expect(b.fatigue / a.fatigue).toBeCloseTo(0.75);
    let base = 0;
    let care = 0;
    for (let i = 0; i < 150000; i++) {
      for (const owned of [[], ['o2_capsule']]) {
        const p = make({ fatigue: 100 });
        processTrainingDay([p], new Map([['p1', 'BATTING' as const]]), { isSunday: false, facilities: owned }, new Rng(`i${i}`));
        if (p.injury) owned.length ? care++ : base++;
      }
    }
    expect(care / base).toBeGreaterThan(0.64);
    expect(care / base).toBeLessThan(0.76);
  });

  it('アイシングは投手の回復だけを20%速める', () => {
    const rest = (position: Player['position'], owned: string[]) => {
      const p = make({ position, fatigue: 100 });
      train(p, 'REST', owned);
      return 100 - p.fatigue;
    };
    expect(rest('P', ['icing']) / rest('P', [])).toBeCloseTo(1.2);
    expect(rest('SS', ['icing'])).toBeCloseTo(rest('SS', []));
    expect(facilityCare([])).toEqual({ fatigueGain: 1, injuryRate: 1, pitcherRecovery: 1 });
  });

  it('買える道具はすべて効果と説明があり、伸びる能力が実在する', () => {
    for (const it of FACILITY_ITEMS) {
      expect(effectText(it).length).toBeGreaterThan(5);
      if (it.effect?.growth) expect(growthPreview(it, [], 5).every((g) => g.after > g.before)).toBe(true);
    }
    expect(effectText(item('rotor_machine'))).toContain('+30%');
    expect(growthPreview(item('rotor_machine'), ['night_light'], 5).find((g) => g.label === '長打力')!.after).toBeCloseTo(0.45);
  });

  it('全部の道具に画像があり、大きく出す効果の数字は計算と同じ', () => {
    for (const x of FACILITY_ITEMS) {
      expect(existsSync(`public/facility/${x.id}.webp`), x.id).toBe(true);
      const e = x.effect;
      const n = e ? [e.growth, e.fatigueGain, e.injuryRate, e.pitcherRecovery].filter(Boolean).length : 0;
      expect(effectRows(x)).toHaveLength(n);
      for (const r of effectRows(x)) expect(effectText(x)).toContain(r.value);
    }
    expect(effectRows(item('o2_capsule')).map((r) => r.value)).toEqual(['-25%', '-30%']);
    expect(effectRows(item('weight_rack'))[0].value).toBe('+35%');
  });

  it('小さな備品は、全部そろえても1つの能力につき+15%まで。疲れとケガの減り方もひかえめ', () => {
    const small = FACILITY_ITEMS.filter((x) => x.effect && !ON_GROUND.has(x.id)).map((x) => x.id);
    expect(small).toHaveLength(32);
    for (const menu of Object.keys(MENU_TARGETS) as TrainingMenu[]) {
      for (const [k, v] of Object.entries(facilityGrowth(small, menu, 1))) expect(v, `${menu}/${k}`).toBeLessThanOrEqual(1.15 + 1e-9);
    }
    const care = facilityCare(small);
    expect(care.fatigueGain).toBeGreaterThan(0.85);
    expect(care.injuryRate).toBeGreaterThan(0.8);
    expect(care.pitcherRecovery).toBe(1);
    expect(new Set(FACILITY_ITEMS.map((x) => x.id)).size).toBe(FACILITY_ITEMS.length);
  });

  it('スカウト代は毎年引かれる。契約した時に次の入学式の分を払い、足りなくなれば契約は終わる', () => {
    const s = createNewGame(createCustomSchool('青雲', '佐賀県', false, DEFAULT_NEW_UNIFORM, areasOf('佐賀県')[0], 'HARD'), null, 'scout');
    startTrialGame(s);
    const april = (year: number) => {
      s.date = { year, month: 4, day: 7 };
      const before = s.funds;
      return { rep: advanceGame(1), paid: before - s.funds };
    };
    s.funds = 1_000_000;
    expect(hireScout(s, 'NATIONAL')).toBe(false);
    expect([s.scout, s.funds]).toEqual(['NONE', 1_000_000]);

    s.funds = 3_500_000;
    expect(hireScout(s, 'NATIONAL')).toBe(true);
    expect(s.funds).toBe(2_000_000);
    const y = s.startYear;
    expect(april(y + 1).paid).toBe(0); // 契約した時に払ってある
    expect(april(y + 2).paid).toBe(1_500_000);
    expect(s.scout).toBe('NATIONAL');
    const last = april(y + 3);
    expect([s.scout, last.paid]).toEqual(['NONE', 0]);
    expect(last.rep.notices.join()).toContain('更新できませんでした');
    expect(april(y + 4).rep.notices).toEqual([]);

    // やめれば、もう引かれない
    s.funds = 9_000_000;
    hireScout(s, 'ELITE');
    hireScout(s, 'NONE');
    expect([april(y + 5).paid, s.funds]).toEqual([0, 6_000_000]);
  }, 60_000);

  it('月額は毎月引かれ、足りなければ解約になる', () => {
    const s = { funds: 100_000, facilities: ['protein', 'icing'], log: [] } as unknown as GameState;
    const notices: string[] = [];
    payMonthly(s, notices);
    expect(s.funds).toBe(20_000);
    expect(notices).toEqual([]);
    payMonthly(s, notices);
    expect(s.funds).toBe(20_000);
    expect(s.facilities).toEqual(['icing']);
    expect(notices).toHaveLength(1);
  });
});
