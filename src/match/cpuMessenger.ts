/**
 * 相手校の監督の伝令。打席の始まる前（カウント0-0）に呼ぶ。
 *   攻撃：終盤の同点・逆転のチャンス、中盤からの勝ち越しのチャンス、0対0の中盤のチャンス
 *   守備：同じ場面を、守る側から見たピンチ
 * 送るかどうかは場面から決まるので、同じ打席で何度呼んでも結果は変わらない。
 */
import { hash32 } from '../core/hash';
import { stageOf } from '../core/matchRules';
import { sendBatterMessenger, sendMessenger } from './engine';
import type { LiveMatchState, LiveTeam } from './types';

/** COMEBACK＝終盤の同点・逆転、GO_AHEAD＝同点からの勝ち越し、DEADLOCK＝0対0の中盤 */
export type MessengerReason = 'COMEBACK' | 'GO_AHEAD' | 'DEADLOCK';
export interface CpuMessenger { team: LiveTeam; attacking: boolean; reason: MessengerReason; /** 札に出す、場面の説明 */ scene: string }

const MIDDLE = 4;
const LATE = 7;
/** その場面で送る割合 */
const EAGER: Record<MessengerReason, number> = { COMEBACK: 0.92, GO_AHEAD: 0.8, DEADLOCK: 0.88 };

/** 伝令を送りたくなる場面か。得点圏に走者がいて、塁上の走者が還れば同点・勝ち越しになるとき */
export function messengerReason(m: Pick<LiveMatchState, 'inning' | 'rules' | 'isBottom' | 'scoreA' | 'scoreB' | 'bases'>): MessengerReason | null {
  const { b1, b2, b3 } = m.bases;
  if (!b2 && !b3) return null;
  const behind = (m.scoreA - m.scoreB) * (m.isBottom ? 1 : -1);
  if (behind === 0 && stageOf(m) >= MIDDLE) return m.scoreA === 0 && stageOf(m) < LATE ? 'DEADLOCK' : 'GO_AHEAD';
  return stageOf(m) >= LATE && behind > 0 && behind <= [b1, b2, b3].filter(Boolean).length ? 'COMEBACK' : null;
}

function sceneText(m: LiveMatchState, reason: MessengerReason, attacking: boolean): string {
  const { b1, b2, b3 } = m.bases;
  const on = b1 && b2 && b3 ? '満塁' : `${b1 ? '一' : ''}${b2 ? '二' : ''}${b3 ? '三' : ''}塁`;
  const what = reason === 'COMEBACK' ? `${Math.abs(m.scoreA - m.scoreB)}点差` : reason === 'DEADLOCK' ? '0対0' : '同点';
  return `${what}の${m.inning}回${m.isBottom ? '裏' : '表'}、${['無死', '一死', '二死'][m.outs]}${on}の${attacking ? 'チャンス' : 'ピンチ'}`;
}

/** 相手校が伝令を送る。送ったものを返す。自校には何もしない */
export function sendCpuMessengers(m: LiveMatchState): CpuMessenger[] {
  if (m.isGameOver || m.balls > 0 || m.strikes > 0) return [];
  const reason = messengerReason(m);
  if (!reason) return [];
  const [attack, defense] = m.isBottom ? [m.teamB, m.teamA] : [m.teamA, m.teamB];
  const half = m.inning * 2 + Number(m.isBottom);
  const sent: CpuMessenger[] = [];
  for (const [team, attacking] of [[attack, true], [defense, false]] as const) {
    if (team.isPlayerTeam) continue;
    const left = attacking ? team.offenseMessagesLeft : team.messagesLeft;
    // 中盤では、終盤のために1回残す。同じ回に続けて送るのは、9回からだけ
    if (left <= (stageOf(m) < LATE ? 1 : 0) || (team.messengerHalf === half && stageOf(m) < 9)) continue;
    // 代わったばかりの投手には送らない
    if (!attacking && team.pitcher.pitches === 0) continue;
    if ((hash32(`msg/${m.matchId}/${team.id}/${half}/${m.outs}/${attack.currentBatterIndex}`) % 1000) / 1000 >= EAGER[reason]) continue;
    if (!(attacking ? sendBatterMessenger(m) : sendMessenger(m, team.id))) continue;
    team.messengerHalf = half;
    sent.push({ team, attacking, reason, scene: sceneText(m, reason, attacking) });
  }
  return sent;
}
