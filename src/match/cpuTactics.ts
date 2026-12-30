/**
 * 相手校の監督の作戦。1球ごとに、投げる前に呼ぶ。
 * 送りバント・スクイズ・エンドラン・盗塁と、三塁走者への指示を決める。自校の攻撃では、相手の守備が盗塁を警戒するかだけを決める。
 */
import { hash32 } from '../core/hash';
import { clamp, type Rng } from '../core/rng';
import type { Player } from '../core/types';
import { bunts, buntSkill, tightness } from './batting';
import { canSteal, stealChance } from './engine';
import type { LiveMatchState, LiveTeam, OffenseTactic, ThirdRunnerOrder } from './types';

const batting = (p: Player) => p.abilities.contact * 0.5 + p.abilities.power * 0.35 + p.abilities.eye * 0.15;
/** その学校の監督の、手堅さ（0〜1）。バントや機動力を使う多さが、学校ごとに違う */
const smallBall = (teamId: string): number => (hash32(`tactics/${teamId}`) % 1000) / 999;

/** 打席の頭で決める、バントの作戦 */
function buntPlan(m: LiveMatchState, batter: Player, slot: number, diff: number, style: number, rng: Rng): OffenseTactic {
  const { b1, b2, b3 } = m.bases;
  const { outs, inning } = m;
  const skill = buntSkill(m, batter.abilities);
  const weak = (50 - batting(batter)) / 70;
  const close = tightness(m);
  const core = slot >= 2 && slot <= 4 ? 0.32 : 0;
  if (b3 && outs < 2 && inning >= 4 && diff >= -1 && diff <= 2) {
    const p = 0.09 + style * 0.12 + close * 0.14 + weak * 0.3 + (skill - 55) / 250 - core * 0.6 + (outs === 1 ? 0.04 : 0);
    if (rng.chance(clamp(p, 0, 0.45))) return !(b1 && b2) && rng.chance(0.5) ? 'SAFETY_SQUEEZE' : 'SQUEEZE';
  }
  if (b1 && !b3 && diff >= -3 && diff <= 4) {
    const pitcher = m.isBottom ? m.teamB.pitcher.player.id : m.teamA.pitcher.player.id;
    const base = outs === 0 ? 0.58 + style * 0.35 + close * 0.2 : outs === 1 && batter.id === pitcher ? 0.25 : -1;
    if (rng.chance(clamp(base + weak + (skill - 55) / 200 - core, 0, 0.92))) return 'BUNT';
  }
  if (!b1 && !b2 && !b3 && batter.abilities.speed >= 68 && skill >= 55 && rng.chance(0.03 + style * 0.05)) return 'SAFETY_BUNT';
  return 'NORMAL';
}

function thirdOrder(m: LiveMatchState, diff: number, rng: Rng): ThirdRunnerOrder {
  if (!m.bases.b3 || m.outs >= 2) return 'NORMAL';
  // 大きく負けているときは、走者をためる。1点がほしい終盤の一死では、思いきって走らせる
  if (diff <= -4) return 'CAREFUL';
  if (m.outs === 0 || diff > 2) return 'NORMAL';
  const r = rng.next();
  const push = 0.15 + tightness(m) * 0.35;
  return r < push * 0.5 ? 'GAMBLE' : r < push * 1.4 ? 'GROUND_GO' : 'NORMAL';
}

/**
 * 相手校の守備で、盗塁を警戒するか。走られそうな走者がいるときほど、よく警戒する。
 * 打者1人の間は変えない（試合の乱数は使わない）
 */
function wary(m: LiveMatchState, attack: LiveTeam, defense: LiveTeam): boolean {
  if (defense.isPlayerTeam || !canSteal(m.bases)) return false;
  const runner = m.bases.b2 && !m.bases.b3 ? m.bases.b2 : m.bases.b1!;
  const odds = stealChance(m, defense, runner, false);
  return (hash32(`wary/${m.matchId}/${m.inning}/${m.isBottom}/${attack.currentBatterIndex}/${m.outs}`) % 1000) / 1000 < clamp((odds - 0.35) * 0.9, 0, 0.55);
}

/** 次の1球の作戦を決める。画面が持っている試合の状態に、そのまま書き込む */
export function manageCpuTactics(m: LiveMatchState, rng: Rng): void {
  const [attack, defense] = m.isBottom ? [m.teamB, m.teamA] : [m.teamA, m.teamB];
  if (m.isGameOver) return;
  m.cpuAlert = wary(m, attack, defense);
  if (attack.isPlayerTeam) return;
  const slot = attack.currentBatterIndex % attack.lineup.length;
  const batter = attack.lineup[slot];
  const diff = (m.scoreA - m.scoreB) * (m.isBottom ? -1 : 1);
  const style = smallBall(attack.id);
  const { b1, b2, b3 } = m.bases;

  if (m.balls === 0 && m.strikes === 0) {
    m.offenseTactic = buntPlan(m, batter, slot, diff, style, rng);
    m.thirdRunner = thirdOrder(m, diff, rng);
  } else if (bunts(m.offenseTactic)) {
    // 追い込まれたら、うまい選手だけが続ける。走者がいなくなったときもやめる
    const skill = buntSkill(m, batter.abilities);
    const pointless = m.offenseTactic === 'SAFETY_BUNT' ? false : m.offenseTactic === 'BUNT' ? !b1 && !b2 : !b3;
    if (pointless || (m.strikes === 2 && skill < 78) || (m.balls === 3 && m.strikes < 2)) m.offenseTactic = 'NORMAL';
  } else m.offenseTactic = 'NORMAL';
  if (m.offenseTactic !== 'NORMAL') return;

  if (b1 && !b2 && diff >= -4 && diff <= 6) {
    const safe = stealChance(m, defense, b1);
    const eager = clamp((safe - 0.55) * 0.5, 0, 0.12) * (0.6 + style * 0.8) * (m.outs === 2 ? 1.4 : 1);
    if (!b3 && m.strikes < 2 && rng.chance(eager)) {
      m.offenseTactic = 'STEAL';
      return;
    }
    // ストライクを取りにくる、打者に有利なカウントで走らせる
    const count = m.balls > m.strikes && m.balls < 3 && m.strikes < 2;
    if (m.outs < 2 && count && batter.abilities.contact >= 52 && rng.chance(0.12 + style * 0.16)) m.offenseTactic = 'HIT_AND_RUN';
  } else if (b2 && !b3 && m.outs === 1 && m.strikes < 2 && stealChance(m, defense, b2) > 0.74 && rng.chance(0.03)) m.offenseTactic = 'STEAL';
}
