import { beforeEach, describe, expect, it } from 'vitest';
import { AUTO_IDS, autoDrill, baseMenu, DRILL_IDS, DRILLS } from '../src/core/drills';
import { menuMultiplier } from '../src/core/growth';
import { learnablePitches, learningPitch, LEARN_GOAL, pitchTypesOf, practicePitch } from '../src/core/pitchTypes';
import { schoolsOf } from '../src/core/schools';
import type { AbilityKey, Player } from '../src/core/types';
import { autoWeek } from '../src/core/weekPlan';
import { advanceGame, createNewGame, game, loadSave, menuFor, setGame, setLearning, setPitcherWeek, setTeamDay, setTeamWeek } from '../src/game/state';
import { ALL_GROUPS, MENU_LOOK, menusIn } from '../src/ui/practiceMenu';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k),
  };
  setGame(createNewGame(schoolsOf('福岡県')[0], null, 'drills'));
});
const pitcher = (): Player => game().roster.find((p) => p.position === 'P')!;
const fielder = (): Player => game().roster.find((p) => p.position === 'SS')!;

describe('細かい練習', () => {
  it('ねらった能力は、広い練習の約2倍伸びる', () => {
    expect(menuMultiplier('CONTACT', 'contact')).toBeGreaterThan(menuMultiplier('BATTING', 'contact') * 1.8);
    expect(menuMultiplier('POWER', 'power')).toBeGreaterThan(menuMultiplier('CONTACT', 'power'));
    for (const id of DRILL_IDS) expect(baseMenu(id)).toBe(DRILLS[id].base);
  });

  it('どの練習も、画面のどこかで選べて、名前と説明がある', () => {
    const shown = new Set(ALL_GROUPS.flatMap(menusIn));
    for (const id of [...DRILL_IDS, ...AUTO_IDS]) {
      expect(shown.has(id), id).toBe(true);
      expect(MENU_LOOK[id].title && MENU_LOOK[id].sub, id).toBeTruthy();
    }
  });

  it('曜日に入れた練習が、その日に行われる', () => {
    setTeamDay(2, 'CONTACT'); // 4月8日は水曜
    expect(menuFor(game(), fielder())).toBe('CONTACT');
    const before = fielder().abilities.contact;
    advanceGame(1);
    expect(fielder().abilities.contact).toBeGreaterThan(before);
  });
});

describe('おまかせ', () => {
  const p = (abilities: Partial<Record<AbilityKey, number>>): Player => {
    const base = structuredClone(fielder());
    delete base.potential;
    for (const k of Object.keys(base.abilities) as AbilityKey[]) base.abilities[k] = 50;
    Object.assign(base.abilities, abilities);
    return base;
  };
  const week = (policy: (typeof AUTO_IDS)[number], who: Player) => new Set(Array.from({ length: 24 }, (_, d) => autoDrill(policy, who, d)));

  it('長所は高い能力、短所は低い能力、まんべんなくは全部を練習する', () => {
    const who = p({ contact: 80, power: 78, speed: 76, arm: 20, eye: 22, fielding: 24 });
    expect(week('AUTO_GOOD', who)).toEqual(new Set(['CONTACT', 'POWER', 'SPRINT']));
    expect(week('AUTO_WEAK', who)).toEqual(new Set(['ARM', 'EYE', 'CATCH']));
    expect(week('AUTO_EVEN', who).size).toBe(8);
  });

  it('1週間まるごと任せられ、木曜と日曜は休む', () => {
    setTeamWeek(autoWeek('AUTO_WEAK'));
    expect(autoWeek('AUTO_WEAK').filter((m) => m === 'REST')).toHaveLength(2);
    expect(DRILL_IDS as readonly string[]).toContain(menuFor(game(), fielder()));
  });
});

describe('新しい球種', () => {
  it('練習を続けると覚え、持ち球に加わる', () => {
    const p = pitcher();
    const type = learningPitch(p)!;
    let days = 0;
    while (!practicePitch(p, 1) && days < 200) days++;
    expect(days).toBeGreaterThan(20);
    expect(days).toBeLessThan(60);
    expect(pitchTypesOf(p)).toContain(type);
    expect(learnablePitches(p)).not.toContain(type);
  });

  it('日を進めると覚え、知らせが出て、保存しても残る', () => {
    const weak = game().roster.filter((p) => p.position === 'P').sort((a, b) => a.abilities.breaking - b.abilities.breaking)[0];
    const type = learnablePitches(weak).at(-1)!;
    setLearning(weak.id, type);
    weak.learning = { type, progress: LEARN_GOAL - 1 };
    setPitcherWeek(['NEWPITCH', 'NEWPITCH', 'NEWPITCH', 'REST', 'NEWPITCH', 'NEWPITCH', 'REST']);
    const rep = advanceGame(1);
    expect(rep.learned.join()).toContain(type);
    expect(pitchTypesOf(loadSave()!.roster.find((p) => p.id === weak.id)!)).toContain(type);
  });

  it('途中で覚える球種を変えると、進み具合は半分になる', () => {
    const p = game().roster.find((x) => x.position === 'P' && learnablePitches(x).length >= 2)!;
    const [a, b] = learnablePitches(p);
    p.learning = { type: a, progress: 40 };
    setLearning(p.id, b);
    expect(p.learning).toEqual({ type: b, progress: 20 });
  });
});
