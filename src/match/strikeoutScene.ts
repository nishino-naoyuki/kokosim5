/** 三振のあとの、打者と投手のしぐさ。見た目だけで、試合の計算には関わらない */
import { stageOf } from '../core/matchRules';
import type { LiveMatchState, PitchOutcome } from './types';

/** 天を仰ぐ／がっくりうなだれる／残念がる（ヘルメットに手をやり首を振る）／腰砕けになる */
export type BatterGrief = 'SKY' | 'SLUMP' | 'REGRET' | 'BUCKLE';
/** 小さく拳を握る／大きくガッツポーズ */
export type PitcherJoy = 'SMALL' | 'BIG';
export interface StrikeoutScene { batter: BatterGrief; pitcher: PitcherJoy | null }

type Before = Pick<LiveMatchState, 'inning' | 'rules' | 'scoreA' | 'scoreB' | 'bases'>;

/** before は三振の前の場面、ended はその三振で攻撃が終わったか。三振で打者がアウトになったときだけ返す */
export function strikeoutScene(before: Before, out: PitchOutcome, ended: boolean, rand: () => number): StrikeoutScene | null {
  const swung = out.ballResult === 'SWINGING_STRIKE';
  const t = out.tracking;
  if ((!swung && out.ballResult !== 'CALLED_STRIKE') || out.outsAdded !== 1 || !out.description.includes('三振') || t.steal || t.loose?.length) return null;
  const { b1, b2, b3 } = before.bases;
  const risp = Boolean(b2 || b3);
  const close = stageOf(before) >= 7 && Math.abs(before.scoreA - before.scoreB) <= 2;
  // ピンチをしのいだとき：得点圏に走者を置いて、または終盤の接戦で走者を背負って、攻撃を終わらせた
  const escaped = ended && (risp || (close && Boolean(b1)));
  const pitcher = escaped ? 'BIG' : ended || risp || rand() < 0.45 ? 'SMALL' : null;
  const fooled = swung && !t.isBunt && out.pitchType !== 'ストレート' && (t.plateZ ?? 1) < 0.55;
  const list: [BatterGrief, number][] = fooled ? [['BUCKLE', 5], ['SLUMP', 2], ['REGRET', 2], ['SKY', 1]]
    : escaped ? [['SKY', 4], ['SLUMP', 5], ['REGRET', 1]]
      : swung ? [['SLUMP', 3], ['REGRET', 4], ['SKY', 3]] : [['SKY', 5], ['REGRET', 3], ['SLUMP', 2]];
  let r = rand() * list.reduce((n, [, w]) => n + w, 0);
  return { batter: (list.find(([, w]) => (r -= w) < 0) ?? list[0])[0], pitcher };
}
