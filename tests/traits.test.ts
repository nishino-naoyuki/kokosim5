import { beforeEach, describe, expect, it } from 'vitest';
import { createAbilities } from '../src/core/abilities';
import { generateFreshmen } from '../src/core/newcomers';
import { createOpponentRoster } from '../src/core/opponents';
import { callWeights, mixOf } from '../src/core/pitchCall';
import { pitchSkill, pitchTypesOf, polishPitch, POLISH_MAX, polishTarget, type BreakingPitch } from '../src/core/pitchTypes';
import { Rng } from '../src/core/rng';
import { allSchools, schoolsOf } from '../src/core/schools';
import { batterUp, benchCheer, buntUp, canAdd, growthRate, pitchCost, restRate, tiredControl, tiredRate, tiredWild, contactOnPitch, launchTrait, pitcherUp, quickSec, rollTraits, stealStartSec, TRAIT_IDS, traitDef, traitPool, traitsOf, type AtBat, type TraitId } from '../src/core/traits';
import type { Player, Position } from '../src/core/types';
import { labCount, labGame, type LabCount, type LabSetup } from '../src/dev/traitLabLogic';
import { createNewGame, game, loadSave, setGame, setPolish } from '../src/game/state';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k),
  };
});
const man = (over: Partial<Player> = {}): Player => ({
  id: 'p1', name: { family: '山', given: '田' }, faceSeed: '0', grade: 2, position: 'P', throws: 'R', bats: 'R', personality: 'COOL', growthType: 'NORMAL',
  condition: 0, fatigue: 0, injury: null, traits: [], abilities: createAbilities(60), ...over,
});

describe('特性の一覧と付け方', () => {
  it('どの特性にも名前と説明があり、反対の特性は互いに指し合う', () => {
    expect(new Set(TRAIT_IDS.map((id) => traitDef(id).name)).size).toBe(TRAIT_IDS.length);
    for (const id of TRAIT_IDS) {
      const t = traitDef(id);
      expect(t.when && t.what && t.roles.length, id).toBeTruthy();
      if (t.against) {
        expect(traitDef(t.against as TraitId).against, id).toBe(id);
        expect(canAdd([id], t.against as TraitId)).toBe(false);
      }
      expect(t.name, id).not.toMatch(/〇|◯/);
    }
  });

  it('5人に1人ほどに付き、役に合わないもの・反対どうし・同じものは付かない', () => {
    const rng = new Rng('traits');
    let some = 0;
    const N = 20_000;
    for (let i = 0; i < N; i++) {
      const position = (['P', 'C', 'SS', 'CF'] as Position[])[i % 4];
      const ids = rollTraits(position, rng);
      some += Number(ids.length > 0);
      ids.forEach((id, k) => {
        expect(canAdd(ids.slice(0, k), id)).toBe(true);
        expect(traitPool(position).some(([x]) => x === id)).toBe(true);
        if (id === 'LEAD_PLUS') expect(position).toBe('C');
      });
    }
    expect(some / N).toBeGreaterThan(0.18);
    expect(some / N).toBeLessThan(0.22);
    for (const [id] of traitPool('P')) expect(traitDef(id).roles.some((r) => r === 'PIT' || r === 'LIFE' || traitDef(id).pit > 0)).toBe(true);
  });

  it('自校も相手校も同じ割合で付き、能力の高い選手に偏らない', () => {
    const men = allSchools().filter((_, i) => i % 60 === 0).flatMap((s) => createOpponentRoster('t', s, 2026));
    const [yes, no] = [men.filter((p) => p.traits.length), men.filter((p) => !p.traits.length)];
    expect(yes.length / men.length).toBeGreaterThan(0.16);
    expect(yes.length / men.length).toBeLessThan(0.25);
    const mean = (l: Player[]) => l.reduce((n, p) => n + p.abilities.contact + p.abilities.speed, 0) / l.length / 2;
    expect(Math.abs(mean(yes) - mean(no))).toBeLessThan(3);
    const own = Array.from({ length: 200 }, (_, i) => generateFreshmen({ id: 'a', prefecture: '福岡県', baseRating: 50, stability: 60 }, 2000 + i, 'w')).flat();
    expect(own.filter((p) => p.traits.length).length / own.length).toBeGreaterThan(0.16);
  });

  it('前の版の名前は、今の特性に読み替える', () => {
    expect(traitsOf({ traits: ['怪童', 'ドクターK', 'マウンドの威圧感', '知らない名前'] })).toEqual(['MONSTER_P', 'DR_K', 'PRESENCE']);
  });
});

describe('特性の効果', () => {
  const at = (over: Partial<AtBat> = {}): AtBat => ({ scoring: false, loaded: false, lead: 0, pinchHit: false, thrown: 50, ...over });
  const has = (...traits: TraitId[]) => man({ traits });
  it('決まった場面だけで効く', () => {
    expect(batterUp(has('CHANCE_UP'), man(), at()).contact).toBe(0);
    expect(batterUp(has('CHANCE_UP'), man(), at({ scoring: true })).contact).toBeGreaterThan(0);
    expect(batterUp(has('CHANCE_DOWN'), man(), at({ scoring: true })).contact).toBeLessThan(0);
    expect(batterUp(has('LOADED'), man(), at({ scoring: true })).power).toBe(0);
    expect(batterUp(has('LOADED'), man(), at({ scoring: true, loaded: true })).power).toBeGreaterThan(0);
    expect(batterUp(has('PINCH_HIT'), man(), at({ pinchHit: true })).contact).toBeGreaterThan(0);
    expect(batterUp(has('BEHIND'), man(), at({ lead: -1 })).contact).toBeGreaterThan(0);
    expect(batterUp(has('BEHIND'), man(), at({ lead: 1 })).contact).toBe(0);
    expect(batterUp(has('VS_LEFT'), man({ throws: 'L' }), at()).contact).toBeGreaterThan(batterUp(has('VS_LEFT'), man(), at()).contact);
    expect(batterUp(man(), has('PRESENCE'), at()).contact).toBeLessThan(0);
    expect(pitcherUp(has('OPENING_DOWN'), man(), null, at({ thrown: 29 })).control).toBeLessThan(0);
    expect(pitcherUp(has('OPENING_UP'), man(), null, at({ thrown: 30 })).control).toBe(0);
    expect(pitcherUp(man(), man(), has('LEAD_PLUS'), at()).control).toBeGreaterThan(0);
    expect(pitcherUp(has('BEHIND'), man(), null, at({ lead: 2 })).breaking).toBeGreaterThan(0);
    expect(contactOnPitch(has('HIGH_BALL'), { balls: 1, strikes: 1, plateZ: 1, away: false })).toBeGreaterThan(contactOnPitch(has('HIGH_BALL'), { balls: 1, strikes: 1, plateZ: 0.7, away: false }));
    expect(contactOnPitch(has('LOW_BALL'), { balls: 1, strikes: 1, plateZ: 0.5, away: false })).toBeGreaterThan(0);
    expect(stealStartSec(has('STEAL_UP'))).toBeLessThan(0);
    expect(stealStartSec(has('STEAL_DOWN'))).toBeGreaterThan(0);
    expect(quickSec(has('QUICK_UP'))).toBeLessThan(0);
    expect(launchTrait(man(), has('HEAVY'), { away: false, middle: false }).speed).toBeLessThan(1);
  });

  it('足した特性も、決まった場面だけで効く', () => {
    const bat = (id: TraitId, on: Partial<AtBat>, off: Partial<AtBat>, pitcher = man()) => {
      const sum = (x: Partial<AtBat>) => Object.values(batterUp(has(id), pitcher, at(x))).reduce((a, b) => a + b, 0);
      expect(sum(off), id).toBe(0);
      expect(sum(on) * (traitDef(id).tone === 'PLUS' ? 1 : -1), id).toBeGreaterThan(0);
    };
    const pit = (id: TraitId, on: Partial<AtBat>, off: Partial<AtBat>) => {
      const sum = (x: Partial<AtBat>) => Object.values(pitcherUp(has(id), man(), null, at(x))).reduce((a, b) => a + b, 0);
      expect(sum(off), id).toBe(0);
      expect(sum(on) * (traitDef(id).tone === 'PLUS' ? 1 : -1), id).toBeGreaterThan(0);
    };
    bat('LEADOFF', { outs: 0, empty: true }, { outs: 1, empty: true });
    bat('TWO_OUT', { outs: 2 }, { outs: 1 });
    bat('WALKOFF', { bottom: true, inning: 9 }, { bottom: false, inning: 9 });
    bat('ADAPT', { turn: 3 }, { turn: 2 });
    bat('FIRST_PA', { turn: 1 }, { turn: 2 });
    bat('LINK', { first: true }, { first: false });
    bat('SHARP_EYE', { balls: 3 }, { balls: 2 });
    for (const f of [bat, pit]) {
      f('NERVE', { inning: 8, lead: 1 }, { inning: 8, lead: 5 });
      f('TIMID', { inning: 8, lead: 1 }, { inning: 3, lead: 1 });
      f('HOLY', { koshien: true }, { koshien: false });
    }
    pit('CLOSER', { inning: 9, lead: -1 }, { inning: 9, lead: 1 });
    pit('RELIEF', { relief: true }, { relief: false });
    pit('HEAD_UP', { outs: 0, empty: true }, { outs: 0, empty: false });
    pit('HEAD_DOWN', { outs: 0, empty: true }, { outs: 2, empty: true });
    pit('FULL_UP', { balls: 3 }, { balls: 1 });
    pit('FULL_DOWN', { balls: 3 }, { balls: 1 });
    expect(pitcherUp(man(), man(), has('LEAD_MINUS'), at()).control).toBeLessThan(0);
    expect(pitcherUp(has('VS_LEFTY'), man({ bats: 'L' }), null, at()).control).toBeGreaterThan(pitcherUp(has('VS_LEFTY'), man({ bats: 'R' }), null, at()).control);
    expect(buntUp(has('BUNT_ACE'))).toBeGreaterThan(0);
  });

  it('ムードメーカーは、ベンチにいて負けているときだけ全員に効き、逆境○と重なる', () => {
    const batBench = benchCheer([man(), has('MOODMAKER')]);
    expect(benchCheer([man()]).mood).toBe(false);
    const mood = batterUp(man(), man(), at({ lead: -1, batBench })).contact;
    const behind = batterUp(has('BEHIND'), man(), at({ lead: -1 })).contact;
    expect(mood).toBeGreaterThan(0);
    expect(mood).toBeLessThan(behind);
    expect(batterUp(has('BEHIND'), man(), at({ lead: -1, batBench })).contact).toBe(mood + behind);
    expect(batterUp(man(), man(), at({ lead: 0, batBench })).contact).toBe(0);
    // lead は攻撃側から見た差。守る側は、相手がリードしているときに効く
    expect(pitcherUp(has('BEHIND'), man(), null, at({ lead: 2, pitBench: batBench })).control).toBe(mood + behind);
    expect(pitcherUp(man(), man(), null, at({ lead: -2, pitBench: batBench })).control).toBe(0);
  });

  it('しり上がりは疲れても制球が乱れず、ガス欠は疲れるほど下がる。練習と体の特性', () => {
    expect(tiredWild(has('LATE_RISE'))).toBe(0);
    expect(tiredWild(man())).toBe(1);
    expect(tiredControl(has('GAS'), 1)).toBeCloseTo(0);
    expect(tiredControl(has('GAS'), 0)).toBeLessThan(tiredControl(has('GAS'), 0.5));
    expect(tiredControl(man(), 0)).toBe(0);
    expect(pitchCost(has('SAVER'))).toBeLessThan(1);
    expect(growthRate(has('PRACTICE_BUG'), 'BATTING', 'contact', 5)).toBeGreaterThan(1);
    expect(growthRate(has('PRACTICE_BUG'), 'BATTING', 'contact', 5)).toBeLessThanOrEqual(1.15);
    expect(growthRate(has('LAZY'), 'BATTING', 'contact', 5)).toBeLessThan(1);
    expect(growthRate(has('WINTER'), 'BATTING', 'contact', 1)).toBeGreaterThan(growthRate(has('WINTER'), 'BATTING', 'contact', 5));
    expect(tiredRate(has('SUMMER_BAD'), 8)).toBeGreaterThan(tiredRate(has('SUMMER_BAD'), 4));
    expect(restRate(has('RECOVER'))).toBeGreaterThan(1);
  });

  const count = (o: LabSetup, games = 40): LabCount => {
    const c = labCount();
    for (let g = 0; g < games; g++) labGame(o, g, c);
    return c;
  };
  it('打球の向き・角度・速さと空振りが、試合の計算で実際に変わる', () => {
    const base = count({});
    const share = (c: LabCount, k: 'pull' | 'arch' | 'kmh' | 'misses') => c[k] / (k === 'arch' ? c.fly : k === 'misses' ? c.swings : c.balls);
    expect(share(count({ bat: ['PULL'] }), 'pull')).toBeGreaterThan(share(base, 'pull') + 0.05);
    expect(share(count({ bat: ['ARTIST'] }), 'arch')).toBeGreaterThan(share(base, 'arch') + 0.12);
    expect(share(count({ pit: ['HEAVY'] }), 'kmh')).toBeLessThan(share(base, 'kmh') - 1);
    expect(share(count({ pit: ['LIGHT'] }), 'kmh')).toBeGreaterThan(share(base, 'kmh') + 1);
    expect(share(count({ pitcher: { breaking: 85 } }), 'misses')).toBeGreaterThan(share(count({ pitcher: { breaking: 35 } }), 'misses') + 0.1);
  }, 120_000);
});

describe('球種ごとの制球とキレ', () => {
  it('球種で差があり、平均は能力の値のまま', () => {
    const diffs = Array.from({ length: 1500 }, (_, i) => mixOf(man({ id: `x${i}` }), 55)).map((m) => [m.control - 60, m.breaking - 60]);
    const mean = (k: 0 | 1) => diffs.reduce((n, d) => n + d[k], 0) / diffs.length;
    expect(Math.abs(mean(0))).toBeLessThan(1);
    expect(Math.abs(mean(1))).toBeLessThan(1);
    const p = man();
    expect(new Set(pitchTypesOf(p).map((t) => Math.round(pitchSkill(p, t).sharp))).size).toBeGreaterThan(1);
  });

  it('変化球練習は、選んだ球種だけを、上限まで伸ばす', () => {
    const p = man({ polishing: 'カーブ' });
    const before = Object.fromEntries(pitchTypesOf(p).map((t) => [t, pitchSkill(p, t)]));
    expect(polishTarget(p)).toBe('カーブ');
    for (let i = 0; i < 20; i++) polishPitch(p, 0.2);
    expect(pitchSkill(p, 'カーブ').sharp).toBeGreaterThan(before['カーブ'].sharp + 1);
    expect(pitchSkill(p, 'カーブ').control).toBeGreaterThan(before['カーブ'].control);
    expect(pitchSkill(p, 'スライダー')).toEqual(before['スライダー']);
    for (let i = 0; i < 5000; i++) polishPitch(p, 0.2);
    expect(p.polish!['カーブ'].sharp).toBeLessThanOrEqual(POLISH_MAX);
  });

  it('同じ部員の能力が伸びたら、簡易計算の値も変わる', () => {
    const p = man();
    const was = mixOf(p, 55).breaking;
    p.abilities.breaking += 10;
    expect(mixOf(p, 55).breaking).toBeGreaterThan(was + 5);
  });
});

describe('捕手のリード', () => {
  it('高いほど、いい球を多く要求し、同じ球を続けない', () => {
    let [high, low, again, againLow] = [0, 0, 0, 0];
    for (let i = 0; i < 300; i++) {
      const p = man({ id: `y${i}` });
      const best = pitchTypesOf(p).reduce((a, b) => (pitchSkill(p, b).sharp > pitchSkill(p, a).sharp ? b : a));
      const share = (lead: number, prevType: string | null, type: string) => callWeights(p, lead, { balls: 0, strikes: 0, prevType }).find(([t]) => t === type)![1];
      high += share(90, null, best);
      low += share(20, null, best);
      again += share(90, 'ストレート', 'ストレート');
      againLow += share(20, 'ストレート', 'ストレート');
    }
    expect(high).toBeGreaterThan(low);
    expect(again).toBeLessThan(againLow);
  });
});

describe('前の版のセーブ', () => {
  it('リード・特性・球種の値を補い、読み直しても変わらない', () => {
    setGame(createNewGame(schoolsOf('福岡県')[0], null, 'old'));
    const raw = JSON.parse(store.get('kokosim5.save.v1')!);
    delete raw.traitsGiven;
    for (const p of raw.roster) {
      delete p.abilities.lead;
      delete p.potential.lead;
      p.traits = [];
    }
    raw.roster[0].traits = ['怪力アーチスト'];
    store.set('kokosim5.save.v1', JSON.stringify(raw));
    const [a, b] = [loadSave()!, loadSave()!];
    expect(a.roster).toEqual(b.roster);
    for (const p of a.roster) {
      expect(p.abilities.lead).toBeGreaterThan(0);
      expect(p.potential!.lead).toBeGreaterThanOrEqual(p.abilities.lead);
      expect(traitsOf(p)).toEqual(p.traits);
    }
    expect(a.roster[0].traits).toContain('ARTIST');
    // 保存してから読んでも、特性は増えない
    store.set('kokosim5.save.v1', JSON.stringify(a));
    expect(loadSave()!.roster.map((p) => p.traits)).toEqual(a.roster.map((p) => p.traits));
  });

  it('みがく球種は、投げられる球だけを選べる', () => {
    setGame(createNewGame(schoolsOf('福岡県')[0], null, 'polish'));
    const p = game().roster.find((x) => x.position === 'P')!;
    const known = pitchTypesOf(p)[1] as BreakingPitch;
    setPolish(p.id, known);
    expect(p.polishing).toBe(known);
    p.abilities.breaking = 30;
    p.learned = [];
    setPolish(p.id, 'フォーク');
    expect(p.polishing).toBe(known);
  });
});
