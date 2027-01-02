/** 三振のあとの、打者と投手のしぐさ。見た目だけで、試合の計算には関わらない */
import { stageOf } from '../core/matchRules';
import type { LiveMatchState, PitchOutcome } from './types';

/** 三振した打者のしぐさと、その名前 */
export const GRIEF_NAMES = {
  SKY: '天を仰ぐ', SLUMP: 'うなだれる', REGRET: 'ヘルメットに手をやり、首を振る', BUCKLE: '腰砕けになる', NOD: '納得してうなずく', LEAVE: 'すぐにベンチへ歩いて帰る', DASH: 'すぐにベンチへ走って帰る',
  TAP: 'バットで自分の頭をコツンとたたく', STARE: 'バットを立てて見つめる', BRIM: 'ヘルメットのつばを深く下げる', PRACTICE: 'その場で振って、軌道を確かめる', THIGH: '太ももをたたいて悔しがる',
} as const;
export type BatterGrief = keyof typeof GRIEF_NAMES;
/** 小さく拳を握る／大きくガッツポーズ */
export type PitcherJoy = 'SMALL' | 'BIG';
export interface StrikeoutScene { batter: BatterGrief; pitcher: PitcherJoy | null; /** 打者が帰るベンチ。一塁側が 1 */ bench?: 1 | -1 }

/** 出やすさ。場面に合わないものは入れない */
export const GRIEF_ODDS: Record<'FOOLED' | 'ESCAPED' | 'SWUNG' | 'CALLED', Partial<Record<BatterGrief, number>>> = {
  // 低めの変化球に泳いだ
  FOOLED: { BUCKLE: 7, TAP: 2, THIGH: 2, REGRET: 2, PRACTICE: 2, BRIM: 1, NOD: 1, LEAVE: 1, DASH: 1 },
  // 好機で倒れて、攻撃が終わった
  ESCAPED: { SKY: 4, SLUMP: 5, THIGH: 3, BRIM: 2, TAP: 1, REGRET: 1 },
  SWUNG: { SLUMP: 2, REGRET: 2, SKY: 2, NOD: 2, TAP: 2, STARE: 2, PRACTICE: 2, THIGH: 2, LEAVE: 2, DASH: 2, BRIM: 1 },
  // 見逃しは、バットのせいにはしない
  CALLED: { SKY: 4, NOD: 3, LEAVE: 2, DASH: 2, REGRET: 2, BRIM: 2, TAP: 2, SLUMP: 2 },
};

type Before = Pick<LiveMatchState, 'inning' | 'rules' | 'scoreA' | 'scoreB' | 'bases'>;

/** before は三振の前の場面、ended はその三振で攻撃が終わったか。三振で打者がアウトになったときだけ返す */
export function strikeoutScene(before: Before, out: PitchOutcome, ended: boolean, rand: () => number, last: BatterGrief | null = null): StrikeoutScene | null {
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
  const odds = Object.entries(GRIEF_ODDS[fooled ? 'FOOLED' : escaped ? 'ESCAPED' : swung ? 'SWUNG' : 'CALLED']) as [BatterGrief, number][];
  // 同じ試合で続けて同じしぐさにならないようにする
  const list = odds.filter(([k]) => k !== last);
  let r = rand() * list.reduce((n, [, w]) => n + w, 0);
  return { batter: (list.find(([, w]) => (r -= w) < 0) ?? list[0])[0], pitcher };
}
