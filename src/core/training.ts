import { facilityCare, facilityGrowth } from './facilities';
import { baseMenu, type Practice } from './drills';
import { applyDailyGrowth, personalityMultiplier } from './growth';
import { injuryTriggersSafetyStop, processFatigueDay } from './fatigue';
import { practicePitch } from './pitchTypes';
import { paceOf } from './potential';
import type { Rng } from './rng';
import type { AbilityKey, Injury, Player, TrainingMenu } from './types';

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
}

export interface TrainingDayReport {
  injuries: { playerId: string; injury: Injury }[];
  gains: Map<string, Partial<Record<AbilityKey, number>>>;
  /** 中等度以上のケガ発生 → 日程自動停止 */
  safetyStop: boolean;
  /** 新しい球種を覚えた部員 */
  learned: { playerId: string; pitch: string }[];
}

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
  const report: TrainingDayReport = { injuries: [], gains: new Map(), safetyStop: false, learned: [] };

  // 同じ練習枠にキャプテン肌がいるメニュー（本人以外へオーラ）
  const leadersByMenu = new Map<TrainingMenu, Set<string>>();
  for (const p of roster) {
    if (p.personality !== 'LEADER' || p.injury) continue;
    const menu = baseMenu(assignments.get(p.id) ?? 'REST');
    if (!leadersByMenu.has(menu)) leadersByMenu.set(menu, new Set());
    leadersByMenu.get(menu)!.add(p.id);
  }

  const owned = opts.facilities ?? [];
  const care = facilityCare(owned);
  for (const player of roster) {
    const menu = assignments.get(player.id) ?? 'REST';
    const wasInjured = player.injury !== null;
    const result = processFatigueDay(player, menu, opts.isSunday, rng.fork(`fatigue/${player.id}`), care);

    if (result.injury) {
      report.injuries.push({ playerId: player.id, injury: result.injury });
      if (injuryTriggersSafetyStop(result.injury)) report.safetyStop = true;
      continue; // 当日発症：成長なし
    }
    if (wasInjured || menu === 'REST') continue;

    const base = baseMenu(menu);
    const leaders = leadersByMenu.get(base);
    const leaderAura = !!leaders && (leaders.size > 1 || !leaders.has(player.id));
    const gains = applyDailyGrowth(player, {
      menu,
      facility: facilityGrowth(owned, base, opts.month ?? 0),
      groundBonus: opts.groundBonus,
      motivated: opts.motivatedPlayerIds?.has(player.id) ?? false,
      leaderAura,
      extraBoost: opts.obCoachMenu === base ? 2.0 : 1.0,
    });
    report.gains.set(player.id, gains);
    if (menu === 'NEWPITCH') {
      const pitch = practicePitch(player, paceOf(player).rate * personalityMultiplier(player, 'breaking', { menu }));
      if (pitch) report.learned.push({ playerId: player.id, pitch });
    }
  }
  return report;
}
