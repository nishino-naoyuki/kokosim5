import { facilityCare, facilityGrowth } from './facilities';
import { baseMenu, type Practice } from './drills';
import { applyDailyGrowth, personalityMultiplier, polishRate, type GrowthContext } from './growth';
import { injuryTriggersSafetyStop, processFatigueDay } from './fatigue';
import { polishPitch, practicePitch } from './pitchTypes';
import { paceOf } from './potential';
import { growthRate, hasTrait, pitchLearnRate, restRate, TEACH_RATE, tiredRate } from './traits';
import type { Rng } from './rng';
import { ABILITY_KEYS, type AbilityKey, type Injury, type Player, type TrainingMenu } from './types';

export interface TrainingDayOptions {
  isSunday: boolean;
  /** 持っている道具・設備のID */
  facilities?: readonly string[];
  /** 月（季節で効く設備用） */
  month?: number;
  groundBonus?: number;
  /** 負けず嫌いのモチベーション状態にある選手ID */
  motivatedPlayerIds?: ReadonlySet<string>;
  /** OB臨時コーチの指定練習（成長率2倍）がこの週有効なメニュー */
  obCoachMenu?: TrainingMenu;
  /** できごとや合宿で、能力ごとに伸びが何倍になるか（省けば1倍） */
  boost?: Partial<Record<AbilityKey, number>>;
  /** 合宿などで、疲れのたまり方が何倍になるか */
  fatigueGain?: number;
}

export interface TrainingDayReport {
  injuries: { playerId: string; injury: Injury }[];
  gains: Map<string, Partial<Record<AbilityKey, number>>>;
  /** 中等度以上のケガ発生 → 日程自動停止 */
  safetyStop: boolean;
  /** 新しい球種を覚えた部員 */
  learned: { playerId: string; pitch: string }[];
  /** 変化球練習で上がった、1つの球種の制球とキレ */
  polished: { playerId: string; type: string; control: number; sharp: number }[];
}

const boosted = (facility: Partial<Record<AbilityKey, number>>, boost?: Partial<Record<AbilityKey, number>>): Partial<Record<AbilityKey, number>> => {
  if (!boost) return facility;
  const out = { ...facility };
  for (const [k, rate] of Object.entries(boost) as [AbilityKey, number][]) out[k] = (out[k] ?? 1) * rate;
  return out;
};

/**
 * 全部員の1日分の練習（成長 → 疲労・ケガ）を処理する。
 * 順序：ケガ判定 → （ケガをしなければ）成長 → 疲労反映。
 * ケガ中の選手は成長せず、強制休養。
 */
export function processTrainingDay(
  roster: Player[],
  assignments: ReadonlyMap<string, Practice>,
  opts: TrainingDayOptions,
  rng: Rng,
): TrainingDayReport {
  const report: TrainingDayReport = { injuries: [], gains: new Map(), safetyStop: false, learned: [], polished: [] };

  // 同じ練習枠にキャプテン肌がいるメニュー（本人以外へオーラ）
  const leadersByMenu = new Map<TrainingMenu, Set<string>>();
  for (const p of roster) {
    if (p.personality !== 'LEADER' || p.injury) continue;
    const menu = baseMenu(assignments.get(p.id) ?? 'REST');
    if (!leadersByMenu.has(menu)) leadersByMenu.set(menu, new Set());
    leadersByMenu.get(menu)!.add(p.id);
  }

  /** 教え上手の部員がいる練習。1年生の伸びが増える（本人には効かない） */
  const taught = (p: Player, base: TrainingMenu): boolean => p.grade === 1 && roster.some((t) => t !== p && t.traits.length > 0 && !t.injury && hasTrait(t, 'TEACHER') && baseMenu(assignments.get(t.id) ?? 'REST') === base);
  const traitBoost = (p: Player, base: TrainingMenu, practice: Practice): Partial<Record<AbilityKey, number>> | undefined => {
    const team = taught(p, base) ? TEACH_RATE : 1;
    if (!p.traits.length && team === 1) return undefined;
    return Object.fromEntries(ABILITY_KEYS.map((k) => [k, team * growthRate(p, base, k, opts.month ?? 0) * (practice === 'POLISH' && k === 'breaking' ? pitchLearnRate(p) : 1)]));
  };

  const owned = opts.facilities ?? [];
  const care = facilityCare(owned);
  care.fatigueGain *= opts.fatigueGain ?? 1;
  for (const player of roster) {
    const menu = assignments.get(player.id) ?? 'REST';
    const wasInjured = player.injury !== null;
    const result = processFatigueDay(player, menu, opts.isSunday, rng.fork(`fatigue/${player.id}`), { ...care, fatigueGain: care.fatigueGain * tiredRate(player, opts.month ?? 0), recovery: restRate(player) });

    if (result.injury) {
      report.injuries.push({ playerId: player.id, injury: result.injury });
      if (injuryTriggersSafetyStop(result.injury)) report.safetyStop = true;
      continue; // 当日発症：成長なし
    }
    if (wasInjured || menu === 'REST') continue;

    const base = baseMenu(menu);
    const leaders = leadersByMenu.get(base);
    const leaderAura = !!leaders && (leaders.size > 1 || !leaders.has(player.id));
    const ctx: GrowthContext = {
      menu,
      facility: boosted(boosted(facilityGrowth(owned, base, opts.month ?? 0), opts.boost), traitBoost(player, base, menu)),
      groundBonus: opts.groundBonus,
      motivated: opts.motivatedPlayerIds?.has(player.id) ?? false,
      leaderAura,
      extraBoost: opts.obCoachMenu === base ? 2.0 : 1.0,
    };
    const gains = applyDailyGrowth(player, ctx);
    report.gains.set(player.id, gains);
    if (menu === 'NEWPITCH') {
      const pitch = practicePitch(player, paceOf(player).rate * personalityMultiplier(player, 'breaking', { menu }) * pitchLearnRate(player) * growthRate(player, base, 'breaking', opts.month ?? 0));
      if (pitch) report.learned.push({ playerId: player.id, pitch });
    }
    if (menu === 'POLISH') {
      const up = polishPitch(player, polishRate(player, ctx));
      if (up) report.polished.push({ playerId: player.id, ...up });
    }
  }
  return report;
}
