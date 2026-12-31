/** 打球・投球のテスト（/ball-lab.html）の計算。どちらも、試合と同じ計算をそのまま使う */
import { simulateBattedBall } from '../core/battedBallPhysics';
import { breakVector, type PitchType } from '../core/pitch';
import type { PitchingFormId } from '../core/pitchingForm';
import { BREAKING_PITCHES } from '../core/pitchTypes';
import { Rng } from '../core/rng';
import type { Player } from '../core/types';
import { createTestPitcher, stepPitch } from '../match/engine';
import type { LiveMatchState, PitchOutcome } from '../match/types';
import type { StadiumSpec } from '../render/stadium';

export const PITCH_LABELS = ['ストレート', ...BREAKING_PITCHES] as const;
export type PitchLabel = (typeof PITCH_LABELS)[number];
const PITCH_KEYS: Record<PitchLabel, PitchType> = { ストレート: 'FOUR_SEAM', スライダー: 'SLIDER', カーブ: 'CURVE', チェンジアップ: 'CHANGEUP', フォーク: 'FORK', シンカー: 'SINKER' };

export interface PitchTest {
  /** 投げ方。見た目と球の出る高さだけが変わる */
  form: PitchingFormId;
  throws: 'R' | 'L';
  type: PitchLabel;
  bats: 'R' | 'L';
  /** 能力（0〜100）。formSkill は能力の「フォーム」 */
  arm: number;
  formSkill: number;
  control: number;
  breaking: number;
}

/** 入力した能力の投手。顔は who のまま */
export function testPitcher(t: PitchTest, who: Player): Player {
  const made = createTestPitcher({ arm: t.arm, form: t.formSkill, control: t.control, breaking: t.breaking, stamina: 60, guts: 50, condition: 0, throws: t.throws });
  return { ...made, faceSeed: who.faceSeed, name: who.name, learned: t.type === 'ストレート' ? [] : [t.type], forms: { pitching: { form: t.form, edits: {} } } };
}

/** 投げる前の状態。先攻が打ち、後攻のマウンドにテストの投手が立つ。match は書き換えない */
export function pitchReady(match: LiveMatchState, t: PitchTest): LiveMatchState {
  const m = structuredClone(match);
  Object.assign(m, { isBottom: false, outs: 0, balls: 0, strikes: 0, bases: { b1: null, b2: null, b3: null }, prevPitch: null });
  m.teamB.pitcher.player = testPitcher(t, m.teamB.pitcher.player);
  const at = m.teamA.currentBatterIndex % m.teamA.lineup.length;
  m.teamA.lineup[at] = { ...m.teamA.lineup[at], bats: t.bats };
  return m;
}

/** 打者が見送ったときの1球。球種は投手が選ぶので、選んだ球種を投げるまで種を変える */
export function throwPitch(ready: LiveMatchState, t: PitchTest, seed: string): PitchOutcome {
  for (let i = 0; i < 400; i++) {
    const m = structuredClone(ready);
    m.offenseTactic = 'PATIENCE';
    const o = stepPitch(m, new Rng(`pitch-lab/${seed}/${i}`));
    if (o.pitchType === t.type) return o;
  }
  throw new Error(`「${t.type}」を投げませんでした`);
}

/** 変化の大きさ（cm）。横は一塁側が正、縦は上が正。まっすぐ放った球との差 */
export function breakCm(t: PitchTest): { x: number; z: number } {
  const { dx, dz } = breakVector({ type: PITCH_KEYS[t.type], breaking: t.breaking, throws: t.throws });
  return { x: Math.round(dx * 100), z: Math.round(dz * 100) };
}

export interface BatTest {
  /** 初速 km/h */
  exit: number;
  /** 方向（度）。0がセンター、マイナスが左翼側、プラスが右翼側。45度をこえるとファウル */
  spray: number;
  /** 仰角（度） */
  launch: number;
  bats: 'R' | 'L';
  speed: number;
}

/** 野手がいないときの、打球の飛び方。入力を変えるたびに出す */
export function flightOf(t: BatTest, stadium: StadiumSpec): { carryM: number; apexM: number; hangSec: number; result: '本塁打' | 'ファウル' | 'フェンス直撃' | 'フェンスまで転がる' | 'グラウンドの中' } {
  const s = simulateBattedBall({ exitVelocityKmh: t.exit, launchAngleDeg: t.launch, sprayAngleDeg: t.spray, stadium, startPos: { x: 0, y: 0.9, z: 0.2 } });
  // 直撃なら、地面に落ちる前にはね返って、落ちた所が最も遠い所より手前になる
  const reach = Math.max(...s.samples.filter((p) => p.t <= s.firstImpactTimeSec).map((p) => Math.hypot(p.x, p.z)));
  const direct = reach > s.carryDistanceM + 0.05;
  return {
    carryM: s.carryDistanceM, apexM: s.apexHeightM, hangSec: s.firstImpactTimeSec,
    result: s.isFoulDirection ? 'ファウル' : s.clearedFenceHR ? '本塁打' : s.hitFenceWall ? (direct ? 'フェンス直撃' : 'フェンスまで転がる') : 'グラウンドの中',
  };
}
