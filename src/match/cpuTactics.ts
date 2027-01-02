/**
 * 相手校の監督の作戦。1球ごとに、投げる前に呼ぶ。
 * 送りバント・スクイズ・エンドラン・盗塁と、三塁走者への指示を決める。自校の攻撃では、相手の守備隊形と、盗塁を警戒するかを決める。
 */
import { hash32 } from '../core/hash';
import { stageOf } from '../core/matchRules';
import { clamp, type Rng } from '../core/rng';
import type { Player } from '../core/types';
import { buntUp } from '../core/traits';
import { bunts, buntSkill, tightness } from './batting';
import { canSteal, stealChance } from './engine';
import type { DefenseShift, LiveMatchState, LiveTeam, OffenseTactic, ThirdRunnerOrder } from './types';

const batting = (p: Player) => p.abilities.contact * 0.5 + p.abilities.power * 0.35 + p.abilities.eye * 0.15;
/** その学校の監督の、手堅さ（0〜1）。バントや機動力を使う多さが、学校ごとに違う */
const smallBall = (teamId: string): number => (hash32(`tactics/${teamId}`) % 1000) / 999;

/** 打席の頭で決める、バントの作戦 */
function buntPlan(m: LiveMatchState, batter: Player, slot: number, diff: number, style: number, rng: Rng): OffenseTactic {
  const { b1, b2, b3 } = m.bases;
  const { outs } = m;
  const inning = stageOf(m);
  const skill = buntSkill(m, batter.abilities, buntUp(batter));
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

function thirdOrder(m: LiveMatchState, diff: number, style: number, rng: Rng): ThirdRunnerOrder {
  if (!m.bases.b3 || m.outs >= 2) return 'NORMAL';
  // 大きく負けているときは、走者をためる。1点がほしい場面では、思いきって走らせる
  if (diff <= -4) return 'CAREFUL';
  if (diff > 4) return 'NORMAL';
  const r = rng.next();
  const tight = tightness(m);
  // 無死なら、まだ2人の打者がいるので、終盤の接戦だけ。リードが広がるほど、危ない橋は渡らない
  const push = (m.outs === 0 ? tight * 0.35 : 0.14 + style * 0.22 + tight * 0.4) * (diff > 2 ? 0.4 : 1);
  if (r < push * (m.outs === 0 ? 0.15 : 0.35)) return 'GAMBLE';
  return r < push * 1.25 ? 'GROUND_GO' : 'NORMAL';
}

/** エンドランで、その球に走らせる見込み。空振りの少ない打者に、ストライクを取りにくるカウントで出す */
function runAndHit(m: LiveMatchState, batter: Player, slot: number, diff: number, style: number): number {
  if (m.outs >= 2 || m.balls >= 3 || m.strikes >= 2 || m.bases.b3 || diff < -3 || diff > 5) return 0;
  const { contact, power } = batter.abilities;
  if (contact < 45) return 0;
  // 同じ数のカウントでは外されやすい。追い込まれる前の、ボールが先行した球がいちばんよい
  const count = m.balls > m.strikes ? 1 : m.balls === m.strikes ? 0.25 : 0.1;
  const swinger = slot >= 2 && slot <= 4 && power >= 60 ? 0.5 : 1;
  return clamp((0.17 + style * 0.26 + (contact - 50) / 180) * count * swinger, 0, 0.42);
}

const chance = (key: string): number => (hash32(key) % 1000) / 1000;

/**
 * 相手校が守るときの隊形。点差・回・アウト・走者で決める。打者1人の間は、走者とアウトが変わらなければ変えない（試合の乱数は使わない）
 *  - 1点もやれない終盤とサヨナラの場面では前進守備。序盤や点差のあるときは、1点より併殺とアウトを取りにいく
 *  - 二死二塁で、その走者がかえるとサヨナラか勝ち越しの場面では、長打力のない打者に外野前進をしく（単打で本塁へ返さない）
 *  - 終盤にリードしていて走者がいなければ、外野を下げて長打を防ぐ
 */
export function planCpuShift(m: LiveMatchState, defense: LiveTeam, batter: Player): DefenseShift {
  const { b1, b2, b3 } = m.bases;
  const lead = (m.scoreA - m.scoreB) * (m.isBottom ? 1 : -1);
  const { outs } = m;
  const inning = stageOf(m);
  const lastChance = m.isBottom && inning >= 9;
  const r = chance(`shift/${m.matchId}/${m.inning}/${m.isBottom}/${m.isBottom ? m.teamB.currentBatterIndex : m.teamA.currentBatterIndex}/${outs}`);
  const bold = smallBall(defense.id);
  if (b3 && outs < 2) {
    if (lastChance && lead <= 0) return 'FORWARD';
    const late = inning >= 7;
    // 一・三塁や満塁の一死は、併殺で終われる。1点リードまでなら守りきるほうを選ぶ
    if (b1 && outs === 1) return lead >= 2 || r < (late ? 0.45 : 0.75) ? 'DOUBLE_PLAY' : lead >= -1 && lead <= 1 && late ? 'FORWARD' : 'NORMAL';
    if (lead >= -2 && lead <= 1) {
      const p = late ? 0.85 : inning >= 4 ? 0.25 + bold * 0.3 : 0.05 + bold * 0.1;
      if (r < (outs === 0 ? p * 0.6 : p)) return 'FORWARD';
    }
    return b1 && lead >= 3 ? 'DOUBLE_PLAY' : 'NORMAL';
  }
  if (b1 && outs < 2) {
    // 足の遅い打者や、点差のあるときは、二遊間をもっと詰めて併殺を狙う
    const p = 0.2 + (lead >= 2 ? 0.25 : 0) + (inning >= 7 ? 0.15 : 0) + (50 - batter.abilities.speed) / 100;
    return r < p ? 'DOUBLE_PLAY' : 'NORMAL';
  }
  const slugger = batter.abilities.power >= 58;
  if (b2 && !b3 && outs === 2 && lead === 0 && inning >= 9 && !slugger && r < (lastChance ? 0.9 : 0.5)) return 'SHALLOW_OUTFIELD';
  if (inning >= 8 && lead >= 0 && lead <= 2 && !b2 && !b3 && (outs === 2 || !b1) && (slugger ? r < 0.8 : r < 0.3)) return 'DEEP_OUTFIELD';
  return 'NORMAL';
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

/** いまの場面での、相手校の守備隊形。自校が守るときは無し（自校の指示 defenseShift だけが効く） */
export function cpuShiftOf(m: LiveMatchState): DefenseShift | undefined {
  const [attack, defense] = m.isBottom ? [m.teamB, m.teamA] : [m.teamA, m.teamB];
  return defense.isPlayerTeam ? undefined : planCpuShift(m, defense, attack.lineup[attack.currentBatterIndex % attack.lineup.length]);
}

/** 次の1球の作戦を決める。画面が持っている試合の状態に、そのまま書き込む */
export function manageCpuTactics(m: LiveMatchState, rng: Rng): void {
  const [attack, defense] = m.isBottom ? [m.teamB, m.teamA] : [m.teamA, m.teamB];
  if (m.isGameOver) return;
  m.cpuAlert = wary(m, attack, defense);
  m.cpuShift = cpuShiftOf(m);
  if (attack.isPlayerTeam) return;
  const slot = attack.currentBatterIndex % attack.lineup.length;
  const batter = attack.lineup[slot];
  const diff = (m.scoreA - m.scoreB) * (m.isBottom ? -1 : 1);
  const style = smallBall(attack.id);
  const { b1, b2, b3 } = m.bases;

  if (m.balls === 0 && m.strikes === 0) {
    m.offenseTactic = buntPlan(m, batter, slot, diff, style, rng);
    m.thirdRunner = thirdOrder(m, diff, style, rng);
  } else if (bunts(m.offenseTactic)) {
    // 追い込まれたら、うまい選手だけが続ける。走者がいなくなったときもやめる
    const skill = buntSkill(m, batter.abilities, buntUp(batter));
    const pointless = m.offenseTactic === 'SAFETY_BUNT' ? false : m.offenseTactic === 'BUNT' ? !b1 && !b2 : !b3;
    if (pointless || (m.strikes === 2 && skill < 78) || (m.balls === 3 && m.strikes < 2)) m.offenseTactic = 'NORMAL';
  } else m.offenseTactic = 'NORMAL';
  if (m.offenseTactic !== 'NORMAL') return;

  if (b1 && !b2 && diff >= -4 && diff <= 6) {
    const safe = stealChance(m, defense, b1);
    // 五分より分が悪ければ走らず、決まりそうなほどよく走る
    const eager = clamp((safe - 0.5) * 0.4, 0, 0.2) * (0.6 + style * 0.8) * (m.outs === 2 ? 1.4 : 1);
    if (!b3 && m.strikes < 2 && rng.chance(eager)) {
      m.offenseTactic = 'STEAL';
      return;
    }
    if (rng.chance(runAndHit(m, batter, slot, diff, style))) m.offenseTactic = 'HIT_AND_RUN';
  } else if (b2 && !b3 && m.outs === 1 && m.strikes < 2 && stealChance(m, defense, b2) > 0.74 && rng.chance(0.03)) m.offenseTactic = 'STEAL';
}
