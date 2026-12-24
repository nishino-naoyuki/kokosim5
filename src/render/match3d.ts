import * as THREE from 'three';
import { getStadiumLook } from './stadiumLook';
import { backstopTexture } from './stadiumScenery';
import { buildInfieldDirt, buildTracks, buildTurf } from './groundMesh';
import { groundProfileOf, isOnDirt } from './groundShape';
import { buildSky, buildStadiumSurroundings, type ScoreboardData, type ScoreboardPainter } from './stadiumParts';
import { sfx } from '../audio/sfx';
import {
  BASE_DISTANCE,
  MOUND_DISTANCE,
  fenceDistance,
  fenceHeightAt,
  foulWallAt,
  computeStadiumBoundaryMetrics,
  clampFieldPositionToWalls,
  FIELDER_CLEARANCE_CATCH_M,
  FIELDER_CLEARANCE_BACKUP_M,
  type StadiumSpec,
} from './stadium';
import type { DefenseShift, PitchOutcome, RunnerMove } from '../match/types';
import { PitchType, PitchParams, pitchPosition, flightTime } from '../core/pitch';
import {
  buildRunnerSprintProfile,
  solveSprintTimeForDistance,
  buildFielderMoveProfile,
  type FielderRunAttributes,
} from '../core/abilities';
import {
  buildEffectiveFielderProfile,
  calcFielderThrowMetrics,
  calcThrowFlightTimeSec,
  computeDefenseAlignmentPositions,
  DEFAULT_FIELDER_FULL_ATTRS,
  planOutfieldReturnThrow,
  resolvePhysicalBattedBall,
  type DefenseRole,
  type FielderFullAttributes,
} from '../core/fieldingPhysics';
import { Rng } from '../core/rng';
import {
  simulateBattedBall,
  sampleBattedBallAtTime,
  sampleSpeedScaledTrail,
  type BattedBallSimResult,
} from '../core/battedBallPhysics';
import {
  createAnimatedPitcher,
  createAnimatedBatter,
  createRealisticOfficial,
  type AnimatedPitcher3D,
  type AnimatedBatter3D,
  type PitchingFormType,
  type PitchFormModifiers,
  type PlayerStyleOptions,
  type UmpirePose,
} from './matchPlayers';
import {
  LEAD_POINTS,
  RunnerTimeline,
  linePath,
  planBaseRunner,
  planBatterRunner,
  planSprint,
  planStealRunner,
  scatteredGoal,
  throwPosition,
  type PlayRunContext,
  type RunnerSample,
} from './playDirector';
import { PITCH_RELEASE_MS, PITCH_TOTAL_MS, pitcherPhaseAtMs } from './pitcherMotion';
import {
  createFielderAssetPool,
  aimGloveAt,
  applyFielderRigMotion,
  calcHumanRunCadenceRadPerSec,
  type AnimatedFielder3D,
  type FielderMotionParams,
} from './fielderRig';
import {
  computeBroadcastRigPositions,
  evaluateInPlayCameraByStyle,
  createBroadcastCameraController,
  type InPlayCameraStyle,
} from './broadcastCamera';
import {
  approachAngle,
  batterCloseUpPlacement,
  BATTER_INTRO_SEC,
  resolveGaze,
  spectatorGaze,
  spectatorPlacement,
  tvPitchPlacement,
  type CameraPlacement,
  type FirstPersonRole,
  type SpectatorSeat,
} from './cameraViews';
export type { InPlayCameraStyle, FirstPersonRole, SpectatorSeat };

export type CameraViewMode =
  | 'PITCH_VIEW'
  | 'SIDE_3B_VIEW'
  | 'FRONT_SUB_VIEW'
  | 'IN_PLAY_WIDE'
  | 'INFIELD_CLOSEUP'
  | 'FIRST_BASE_CRUCIAL'
  | 'BATTER_FOCUS_VIEW'
  | 'BATTER_SIDE_VIEW'
  | 'RUNNER_SIDE_VIEW';

export interface CrucialCameraContext {
  inPlayOutcome?: PitchOutcome['inPlayOutcome'];
  hasInfieldThrow: boolean;
  isDoublePlay: boolean;
  isFinalOut?: boolean;
  closePlayMarginSec?: number;
}

/**
 * 重要場面（併殺打・最終アウト・一塁際どい接戦 ±0.16s）のみ一塁クローズアップを発動するか判定。
 * 通常のゴロや単打等では発動せず、俯瞰カメラ（IN_PLAY_WIDE）を維持する。
 */
export function shouldTriggerFirstBaseCrucialCamera(ctx: CrucialCameraContext): boolean {
  if (!ctx.hasInfieldThrow) return false;
  if (ctx.isDoublePlay || ctx.inPlayOutcome === 'DOUBLE_PLAY') return true;
  if (ctx.isFinalOut) return true;
  if (typeof ctx.closePlayMarginSec === 'number' && ctx.closePlayMarginSec <= 0.16) return true;
  return false;
}

export type FielderActionRole =
  | 'FIELDING'
  | 'INTERCEPT_ATTEMPT'
  | 'BASE_COVER'
  | 'CUTOFF'
  | 'THROW_BACKUP'
  | 'BALL_BACKUP'
  | 'HOLD';

export interface FielderActionPlan {
  role: string;
  action: FielderActionRole;
  targetPos: { x: number; y: number; z: number };
  speedMultiplier: number;
}

export interface InfieldFielderActionContext {
  interceptPos: { x: number; y: number; z: number };
  nearestFielderRole: string;
  hasInfieldThrow: boolean;
  isDoublePlay: boolean;
  baseDiag?: number;
  inPlayOutcome?: PitchOutcome['inPlayOutcome'];
  runners?: { b1?: boolean; b2?: boolean; b3?: boolean };
  stadium?: StadiumSpec;
  diveFielderRole?: string;
  divePos?: { x: number; z: number };
}

/**
 * 目標塁と打球位置からカットマン（中継）の位置を算出（一直線内分モデル）
 */
function computeCutoffTarget(
  targetBase: { x: number; y: number; z: number },
  ballPos: { x: number; y: number; z: number },
  distFromBase: number = 26.0
): { x: number; y: number; z: number } {
  const dx = ballPos.x - targetBase.x;
  const dz = ballPos.z - targetBase.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 1.0) return { ...targetBase };
  const d = Math.min(distFromBase, dist * 0.55);
  return {
    x: targetBase.x + (dx / dist) * d,
    y: 0.02,
    z: targetBase.z + (dz / dist) * d,
  };
}

/**
 * 内野ゴロ・外野安打・長打処理時における全9ポジションのオフ・ザ・ボール目標位置と役割を計算。
 * 捕球野手（FIELDING）、一塁・二塁等のベースカバー（BASE_COVER）、カットマン・中継（CUTOFF）、
 * 送球バックアップ（THROW_BACKUP）、打球後逸カバー（BALL_BACKUP）へ各野手を自然に連動させる。
 */
export function computeInfieldFielderActions(
  ctx: InfieldFielderActionContext,
  initialPositions: Record<string, [number, number, number]>
): Record<string, FielderActionPlan> {
  const BASE_DIAG = ctx.baseDiag ?? (27.431 / Math.SQRT2); // 19.397m
  const firstBaseCover = { x: BASE_DIAG - 0.25, y: 0.02, z: -(BASE_DIAG - 0.25) };
  const secondBaseCover = { x: 0.0, y: 0.02, z: -(BASE_DIAG * 2 - 0.5) };
  const thirdBaseCover = { x: -(BASE_DIAG - 0.25), y: 0.02, z: -(BASE_DIAG - 0.25) };
  const homeBaseCover = { x: 0.0, y: 0.02, z: 0.25 };

  const plans: Record<string, FielderActionPlan> = {};
  const roles = ['P', 'C', '1B', '2B', 'SS', '3B', 'LF', 'CF', 'RF'];

  for (const role of roles) {
    const init = initialPositions[role] ?? [0, 0, 0];
    plans[role] = {
      role,
      action: 'HOLD',
      targetPos: { x: init[0], y: init[1], z: init[2] },
      speedMultiplier: 1.0,
    };
  }

  // 1. 捕球野手
  const fieldingRole = ctx.nearestFielderRole;
  if (plans[fieldingRole]) {
    plans[fieldingRole] = {
      role: fieldingRole,
      action: 'FIELDING',
      targetPos: { x: ctx.interceptPos.x, y: 0.02, z: ctx.interceptPos.z },
      speedMultiplier: 1.0,
    };
  }

  // A. 内野送球がある場合（内野ゴロ・併殺等）
  if (ctx.hasInfieldThrow) {
    // 2. 一塁手（1B）＆投手（P）
    if (fieldingRole === '1B') {
      // 1B自身が捕球に向かった場合：Pが一塁カバー（Pベースラン）へ走る
      plans['P'] = {
        role: 'P',
        action: 'BASE_COVER',
        targetPos: { x: BASE_DIAG - 1.2, y: 0.02, z: -(BASE_DIAG - 0.6) },
        speedMultiplier: 1.0,
      };
      // SSが二塁カバー
      plans['SS'] = {
        role: 'SS',
        action: 'BASE_COVER',
        targetPos: secondBaseCover,
        speedMultiplier: 0.95,
      };
    } else {
      // 1B以外のゴロ：1Bは一塁ベースカバーへ
      plans['1B'] = {
        role: '1B',
        action: 'BASE_COVER',
        targetPos: firstBaseCover,
        speedMultiplier: 1.0,
      };

      // 投手（P）自身が捕球しない場合は一塁悪送球バックアップへ走る
      if (fieldingRole !== 'P') {
        plans['P'] = {
          role: 'P',
          action: 'THROW_BACKUP',
          targetPos: { x: BASE_DIAG + 10.5, y: 0.02, z: -(BASE_DIAG - 3.5) },
          speedMultiplier: 0.88,
        };
      }
    }

    // 3. 二遊間（2B / SS）の二塁カバー
    if (ctx.isDoublePlay) {
      const pivotRole = fieldingRole === 'SS' || fieldingRole === '3B' ? '2B' : 'SS';
      plans[pivotRole] = {
        role: pivotRole,
        action: 'BASE_COVER',
        targetPos: secondBaseCover,
        speedMultiplier: 1.0,
      };
    } else {
      if (fieldingRole === 'SS' || fieldingRole === '3B' || fieldingRole === 'P' || fieldingRole === 'C') {
        plans['2B'] = {
          role: '2B',
          action: 'BASE_COVER',
          targetPos: secondBaseCover,
          speedMultiplier: 0.95,
        };
      } else if (fieldingRole === '2B') {
        plans['SS'] = {
          role: 'SS',
          action: 'BASE_COVER',
          targetPos: secondBaseCover,
          speedMultiplier: 0.95,
        };
      }
    }

    // 4. 捕手（C）：打者走者追走バックアップ
    if (fieldingRole !== 'C') {
      plans['C'] = {
        role: 'C',
        action: 'THROW_BACKUP',
        targetPos: { x: BASE_DIAG * 0.45, y: 0.02, z: -(BASE_DIAG * 0.45) + 3.2 },
        speedMultiplier: 0.80,
      };
    }

    // 5. 右翼手（RF）：一塁悪送球バックアップ（ライト定位置から一塁ファウル後方へ）
    plans['RF'] = {
      role: 'RF',
      action: 'THROW_BACKUP',
      targetPos: { x: BASE_DIAG + 14.0, y: 0.02, z: -(BASE_DIAG + 6.0) },
      speedMultiplier: 0.92,
    };

    // 6. 中堅手（CF）：二塁ベース後方カバー
    plans['CF'] = {
      role: 'CF',
      action: 'BALL_BACKUP',
      targetPos: { x: 0.0, y: 0.02, z: -(BASE_DIAG * 2 + 12.0) },
      speedMultiplier: 0.85,
    };

    // 7. 左翼手（LF）：三塁後方カバー
    plans['LF'] = {
      role: 'LF',
      action: 'BALL_BACKUP',
      targetPos: { x: -(BASE_DIAG + 8.0), y: 0.02, z: -(BASE_DIAG + 10.0) },
      speedMultiplier: 0.85,
    };

    // 8. 三塁手（3B）：自身が捕球しない場合は三塁ベースへ寄る
    if (fieldingRole !== '3B') {
      plans['3B'] = {
        role: '3B',
        action: 'BASE_COVER',
        targetPos: thirdBaseCover,
        speedMultiplier: 0.90,
      };
    }
  } else {
    // B. 外野打球時（外野安打・長打・外野フライ・カットオフ＆リレー）
    const isExtraBase = ctx.inPlayOutcome === '2B' || ctx.inPlayOutcome === '3B';
    const isLeftHit = fieldingRole === 'LF' || ctx.interceptPos.x < -8.0;
    const isRightHit = fieldingRole === 'RF' || ctx.interceptPos.x > 8.0;

    // 1. 各塁ベースカバーの基本配置
    plans['1B'] = {
      role: '1B',
      action: 'BASE_COVER',
      targetPos: firstBaseCover,
      speedMultiplier: 0.90,
    };
    plans['3B'] = {
      role: '3B',
      action: 'BASE_COVER',
      targetPos: thirdBaseCover,
      speedMultiplier: 0.92,
    };
    plans['C'] = {
      role: 'C',
      action: 'BASE_COVER',
      targetPos: homeBaseCover,
      speedMultiplier: 0.88,
    };

    if (isLeftHit) {
      // ■ 左翼（レフト・左中間）打球
      // カットマン：遊撃手（SS）が中継ラインへ飛び出す
      const targetBase = isExtraBase ? thirdBaseCover : secondBaseCover;
      const cutoffPos = computeCutoffTarget(targetBase, ctx.interceptPos, isExtraBase ? 28.0 : 22.0);
      plans['SS'] = {
        role: 'SS',
        action: 'CUTOFF',
        targetPos: cutoffPos,
        speedMultiplier: 0.98,
      };

      // 二塁手（2B）が二塁ベースカバー
      plans['2B'] = {
        role: '2B',
        action: 'BASE_COVER',
        targetPos: secondBaseCover,
        speedMultiplier: 0.95,
      };

      // 外野打球後逸・クッションボールカバー：深めの打球はフェンス跳ね返り側（内野寄り）へ回り込む
      const leftDist = Math.hypot(ctx.interceptPos.x, ctx.interceptPos.z);
      const cfBackupZ = leftDist > 75.0 ? ctx.interceptPos.z + 4.2 : ctx.interceptPos.z - 3.5;
      plans['CF'] = {
        role: 'CF',
        action: 'BALL_BACKUP',
        targetPos: { x: ctx.interceptPos.x + 8.0, y: 0.02, z: cfBackupZ },
        speedMultiplier: 0.92,
      };

      // 逆サイド外野手（RF）：二塁送球バックアップへ前進
      plans['RF'] = {
        role: 'RF',
        action: 'THROW_BACKUP',
        targetPos: { x: 18.0, y: 0.02, z: -(BASE_DIAG * 2 - 8.0) },
        speedMultiplier: 0.85,
      };

      // 投手（P）：長打時は三塁後方ファウルゾーン、単打時は二塁送球後方へバックアップ
      if (isExtraBase) {
        plans['P'] = {
          role: 'P',
          action: 'THROW_BACKUP',
          targetPos: { x: -(BASE_DIAG + 13.0), y: 0.02, z: -(BASE_DIAG + 6.0) },
          speedMultiplier: 0.90,
        };
      } else {
        plans['P'] = {
          role: 'P',
          action: 'THROW_BACKUP',
          targetPos: { x: -5.0, y: 0.02, z: -26.0 },
          speedMultiplier: 0.85,
        };
      }
    } else if (isRightHit) {
      // ■ 右翼（ライト・右中間）打球
      // カットマン：二塁手（2B）が第1中継へ飛び出す
      const targetBase = isExtraBase ? secondBaseCover : secondBaseCover;
      const cutoffPos = computeCutoffTarget(targetBase, ctx.interceptPos, isExtraBase ? 26.0 : 22.0);
      plans['2B'] = {
        role: '2B',
        action: 'CUTOFF',
        targetPos: cutoffPos,
        speedMultiplier: 0.98,
      };

      // 遊撃手（SS）が二塁ベースカバー
      plans['SS'] = {
        role: 'SS',
        action: 'BASE_COVER',
        targetPos: secondBaseCover,
        speedMultiplier: 0.95,
      };

      // 一塁手（1B）：本塁送球ライン（マウンドと1Bの間）で第2カットマン待機
      plans['1B'] = {
        role: '1B',
        action: 'CUTOFF',
        targetPos: { x: 8.5, y: 0.02, z: -10.5 },
        speedMultiplier: 0.90,
      };

      // 外野打球後逸・クッションボールカバー：深めの打球はフェンス跳ね返り側（内野寄り）へ回り込む
      const rightDist = Math.hypot(ctx.interceptPos.x, ctx.interceptPos.z);
      const cfRightBackupZ = rightDist > 75.0 ? ctx.interceptPos.z + 4.2 : ctx.interceptPos.z - 3.5;
      plans['CF'] = {
        role: 'CF',
        action: 'BALL_BACKUP',
        targetPos: { x: ctx.interceptPos.x - 8.0, y: 0.02, z: cfRightBackupZ },
        speedMultiplier: 0.92,
      };

      // 逆サイド外野手（LF）：三塁送球バックアップへ前進
      plans['LF'] = {
        role: 'LF',
        action: 'THROW_BACKUP',
        targetPos: { x: -18.0, y: 0.02, z: -(BASE_DIAG + 6.0) },
        speedMultiplier: 0.85,
      };

      // 投手（P）：長打時は本塁後方または三塁後方へ、単打時は二塁送球後方へ
      if (isExtraBase) {
        plans['P'] = {
          role: 'P',
          action: 'THROW_BACKUP',
          targetPos: { x: 2.0, y: 0.02, z: 12.5 },
          speedMultiplier: 0.90,
        };
      } else {
        plans['P'] = {
          role: 'P',
          action: 'THROW_BACKUP',
          targetPos: { x: 5.0, y: 0.02, z: -26.0 },
          speedMultiplier: 0.85,
        };
      }
    } else {
      // ■ 中堅（センター）打球
      // 打球がやや左ならSS、右なら2Bがカットマン
      const isCenterLeft = ctx.interceptPos.x < 0;
      const targetBase = secondBaseCover;
      const cutoffPos = computeCutoffTarget(targetBase, ctx.interceptPos, isExtraBase ? 26.0 : 22.0);

      if (isCenterLeft) {
        plans['SS'] = {
          role: 'SS',
          action: 'CUTOFF',
          targetPos: cutoffPos,
          speedMultiplier: 0.98,
        };
        plans['2B'] = {
          role: '2B',
          action: 'BASE_COVER',
          targetPos: secondBaseCover,
          speedMultiplier: 0.95,
        };
      } else {
        plans['2B'] = {
          role: '2B',
          action: 'CUTOFF',
          targetPos: cutoffPos,
          speedMultiplier: 0.98,
        };
        plans['SS'] = {
          role: 'SS',
          action: 'BASE_COVER',
          targetPos: secondBaseCover,
          speedMultiplier: 0.95,
        };
      }

      // 両翼（LF・RF）がセンター後方／クッション跳ね返り側へ挟み込みダッシュ
      const centerDist = Math.hypot(ctx.interceptPos.x, ctx.interceptPos.z);
      const wingBackupZ = centerDist > 75.0 ? ctx.interceptPos.z + 4.0 : ctx.interceptPos.z - 3.0;
      plans['LF'] = {
        role: 'LF',
        action: 'BALL_BACKUP',
        targetPos: { x: ctx.interceptPos.x - 8.5, y: 0.02, z: wingBackupZ },
        speedMultiplier: 0.88,
      };
      plans['RF'] = {
        role: 'RF',
        action: 'BALL_BACKUP',
        targetPos: { x: ctx.interceptPos.x + 8.5, y: 0.02, z: wingBackupZ },
        speedMultiplier: 0.88,
      };

      // 投手（P）：三塁または二塁後方へ
      plans['P'] = {
        role: 'P',
        action: 'THROW_BACKUP',
        targetPos: isExtraBase
          ? { x: -(BASE_DIAG + 12.0), y: 0.02, z: -(BASE_DIAG + 4.0) }
          : { x: 0.0, y: 0.02, z: -28.0 },
        speedMultiplier: 0.88,
      };
    }
  }

  // 内野を抜けたゴロ等に対し、惜しくも届かなかった最寄り内野手が打球コースへ全力横っ飛び・チャージする
  if (ctx.diveFielderRole && ctx.divePos && ctx.diveFielderRole !== fieldingRole && plans[ctx.diveFielderRole]) {
    plans[ctx.diveFielderRole] = {
      role: ctx.diveFielderRole,
      action: 'INTERCEPT_ATTEMPT',
      targetPos: { x: ctx.divePos.x, y: 0.02, z: ctx.divePos.z },
      speedMultiplier: 1.06,
    };
  }

  // ★最重要：内野フライ・ライナーや左中間/右中間のCF捕球などでオフ・ザ・ボール配置が捕球役を上書きしないよう確実に復元
  if (plans[fieldingRole]) {
    plans[fieldingRole] = {
      role: fieldingRole,
      action: 'FIELDING',
      targetPos: { x: ctx.interceptPos.x, y: 0.02, z: ctx.interceptPos.z },
      speedMultiplier: 1.0,
    };
  }

  // 球場の実寸フェンス・ファウル側壁・バックネットに応じた役割別クリアランスクランプ
  if (ctx.stadium) {
    for (const r of roles) {
      const p = plans[r];
      if (!p) continue;
      const clearance = p.action === 'FIELDING' ? FIELDER_CLEARANCE_CATCH_M : FIELDER_CLEARANCE_BACKUP_M;
      const clamped = clampFieldPositionToWalls(p.targetPos.x, p.targetPos.z, ctx.stadium, clearance);
      p.targetPos.x = clamped.x;
      p.targetPos.z = clamped.z;
    }
  }

  return plans;
}

export interface PitchAnimationOptions {
  isFinalOut?: boolean;
  /** 打球結果（捕球アウト・送球アウト・安打・柵越え・ファウル着弾）または投球判定（ミット捕球後の審判の間）が実際に確定した瞬間のコールバック */
  onPlayResolved?: (outcome: PitchOutcome) => void;
}

export interface BatterRunParams {
  speed: number;
  accel: number;
  reaction: number;
  bats: 'R' | 'L';
}

export interface CustomBattedBallSummary {
  carryDistanceM: number;
  finalDistanceM: number;
  apexHeightM: number;
  hangTimeSec: number;
  firstBaseArrivalSec: number;
  throwEndSec?: number;
  inPlayOutcome?: string;
  primaryFielderRole?: string;
  description?: string;
  throwScatter?: {
    sideM: number;
    vertM: number;
    isOneHop: boolean;
    isWildError: boolean;
  };
  outfieldRelay?: {
    useRelay: boolean;
    relayRole: 'SS' | '2B';
  };
  clearedFenceHR: boolean;
  hitFenceWall: boolean;
  bounces: number;
  usedCrucialCamera?: boolean;
}

export interface CustomBattedBallTestOptions {
  exitVelocityKmh: number;
  launchAngleDeg: number;
  sprayAngleDeg: number;
  runnerSpeed: number;
  runnerAccel: number;
  runnerReaction: number;
  bats: 'R' | 'L';
  isFinalOut?: boolean;
  onComplete?: (summary: CustomBattedBallSummary) => void;
  onRunProgress?: (state: LiveRunProgress) => void;
}

export interface LiveRunProgress {
  active: boolean;
  /** 打者走者の進塁位置 (0.0 = Home, 1.0 = 1B, 2.0 = 2B, 3.0 = 3B, 4.0 = Home) */
  batterBaseProgress: number;
  /** 打者走者の現在状態 */
  batterState: 'RUNNING' | 'SAFE' | 'OUT' | 'FOUL_RETURN';
  /** プレーアニメーション進捗 (0..1) */
  playProgress: number;
  /** 実測経過秒 / 一塁到達秒 */
  elapsedSec?: number;
  firstBaseArrivalSec?: number;
  inPlayOutcome?: PitchOutcome['inPlayOutcome'];
  ballResult: PitchOutcome['ballResult'];
  crucialCameraActive?: boolean;
}

/** 投球画面から打球の再生へ渡す情報（時刻 0 = インパクト） */
interface ImpactHandover {
  /** インパクトの瞬間（performance.now の値） */
  startTime: number;
  contactPos: THREE.Vector3;
  /** 投手の投げ終わりの動きを続ける（インパクトからの秒） */
  continuePitcher: (tSec: number) => void;
}

/** 球種ごとの回転（ワールド座標の回転軸と速さ）。投球は +Z 方向へ進む */
const PITCH_SPIN: Record<PitchType, { x: number; y: number; z: number; radPerSec: number }> = {
  FOUR_SEAM: { x: -1, y: 0.15, z: 0, radPerSec: 230 },
  SLIDER: { x: 0.2, y: 0.8, z: 0.6, radPerSec: 240 },
  CURVE: { x: 0.95, y: 0.35, z: 0, radPerSec: 250 },
  FORK: { x: -1, y: 0.1, z: 0, radPerSec: 75 },
  CHANGEUP: { x: -0.8, y: -0.5, z: 0, radPerSec: 150 },
  SINKER: { x: -0.6, y: -0.8, z: 0, radPerSec: 200 },
};

export interface Match3DScene {
  container: HTMLElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  ball: THREE.Mesh;
  pitcher: AnimatedPitcher3D;
  pitcherMesh: THREE.Group;
  batter: AnimatedBatter3D;
  batterMesh: THREE.Group;
  catcherMesh: THREE.Group;
  umpireMesh: THREE.Group;
  setCameraMode: (mode: CameraViewMode) => void;
  getCameraMode: () => CameraViewMode;
  setPitcherForm: (form: PitchingFormType) => void;
  setPitcherThrows: (throws: 'R' | 'L') => void;
  setPitcherPhase: (phase: number) => void;
  setPitcherModifiers: (mods: Partial<PitchFormModifiers>) => void;
  setPitcherUniform: (opts: Partial<PlayerStyleOptions>) => void;
  setPitcherColorMaskMode: (enabled: boolean) => void;
  setBatterPhase: (phase: number) => void;
  setBatterHandedness: (hands: 'R' | 'L') => void;
  setBatterUniform: (opts: Partial<PlayerStyleOptions>) => void;
  setBatterSwingTarget: (plateX: number, plateY: number) => void;
  setBaseRunners: (bases: { b1: boolean; b2: boolean; b3: boolean }) => void;
  setPlaybackSpeed: (speed: number) => void;
  playContinuousFormPreview: (
    onPhaseUpdate?: (phase: number, stageLabel: string) => void,
    onComplete?: () => void
  ) => void;
  playBatterSwingPreview: (
    speed?: number,
    onPhaseUpdate?: (phase: number, stageLabel: string) => void,
    onComplete?: () => void
  ) => void;
  playPitchAnimation: (
    outcome: PitchOutcome,
    onComplete?: () => void,
    onImpact?: (outcome: PitchOutcome) => void,
    onRunProgress?: (state: LiveRunProgress) => void,
    playOpts?: PitchAnimationOptions
  ) => void;
  playDemoPitch: (
    pitchType: 'FOUR_SEAM' | 'SLIDER' | 'CURVE' | 'FORK',
    isHit?: boolean,
    onComplete?: () => void,
    onImpact?: (outcome: PitchOutcome) => void,
    isFoul?: boolean,
    onRunProgress?: (state: LiveRunProgress) => void,
    playOpts?: PitchAnimationOptions
  ) => void;
  setBatterRunParams: (params: Partial<BatterRunParams>) => void;
  setFielderRunParams: (
    attrsByRole: Partial<Record<string, FielderRunAttributes & Partial<FielderFullAttributes>>>
  ) => void;
  setDefenseShift: (shift: DefenseShift) => void;
  setStadium: (spec: StadiumSpec) => void;
  /** 球場のスコアボードに試合の経過を出す */
  setScoreboard: (data: ScoreboardData) => void;
  getStadium: () => StadiumSpec;
  playCustomBattedBallTest: (opts: CustomBattedBallTestOptions) => void;
  playRunnerFormPreview: (angleMode?: 'SIDE' | 'FRONT_DIAG', onComplete?: () => void) => void;
  setRealisticPitchEasing: (enabled: boolean) => void;
  isRealisticPitchEasing: () => boolean;
  /** カメラモード・一人称の相手・観客席の変更を、今の画面へすぐ反映する */
  refreshCameraView: () => void;
  /** 試合のカメラの代わりに使うカメラ（球場を見るモード）。null で試合のカメラに戻す */
  setFreeCamera: (cam: THREE.PerspectiveCamera | null) => void;
  /** 打者アップ（TV中継）。終わったとき・投球で打ち切られたときに onEnd を呼ぶ */
  playBatterIntro: (onEnd: () => void) => void;
  isBatterIntroActive: () => boolean;
  dispose: () => void;
  resize: () => void;
}

// 選手・審判の描画処理は matchPlayers.ts に集約

/**
 * 球種名称を PitchType にマッピング
 */
function mapPitchType(typeStr: string): PitchType {
  const upper = (typeStr || '').toUpperCase();
  const has = (...names: string[]) => names.some((n) => upper.includes(n));
  if (has('SLIDER', 'スライダー', 'カット')) return 'SLIDER';
  if (has('CURVE', 'カーブ')) return 'CURVE';
  if (has('FORK', 'フォーク', 'スプリット', 'SFF')) return 'FORK';
  if (has('CHANGEUP', 'チェンジアップ')) return 'CHANGEUP';
  if (has('SINKER', 'シンカー', 'スクリュー', 'シュート', 'ツーシーム')) return 'SINKER';
  return 'FOUR_SEAM';
}

/**
 * 甲子園球場 リアルな観客席スタンド ＆ 観客テクスチャ生成
 * （整然とした座席列、通路階段、手すり、何万人ものファンの熱気を緻密に描画）
 */
function createGrandstandCrowdTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // 1. スタンド基礎コンクリート（日差しを受ける明るいスタジアムグレー）
  ctx.fillStyle = '#6b778d';
  ctx.fillRect(0, 0, 1024, 512);

  const rows = 18;
  const rowHeight = 512 / rows;
  const crowdShirtColors = [
    '#ffffff', '#f1f5f9', '#1e3a8a', '#2563eb', '#3b82f6',
    '#eab308', '#f59e0b', '#dc2626', '#ef4444', '#334155',
    '#ffffff', '#f8fafc', '#10b981', '#059669', '#475569'
  ];
  const capColors = ['#1e3a8a', '#dc2626', '#18181b', '#ffffff', '#eab308'];
  const skinTones = ['#fed7aa', '#fde047', '#ffedd5', '#fcd34d'];

  // 2. 段ごとの座席列と観客の描画
  for (let r = 0; r < rows; r++) {
    const y = r * rowHeight;

    // 段差の影（段の下部）
    ctx.fillStyle = '#3a4454';
    ctx.fillRect(0, y + rowHeight - 4, 1024, 4);

    // 段差のエッジ（太陽光が反射するコンクリート縁）
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, y, 1024, 2.5);

    // 座席ベース（スタジアムのグリーン／ネイビー座席）
    ctx.fillStyle = r % 2 === 0 ? '#27384e' : '#1e2c3d';
    ctx.fillRect(0, y + 2.5, 1024, rowHeight - 6.5);

    // 観客の描画（座席ごとに整然と並ぶ）
    const seatWidth = 14;
    const numSeats = Math.floor(1024 / seatWidth);

    for (let s = 0; s < numSeats; s++) {
      const x = s * seatWidth + 1;

      // 通路（一定間隔で階段通路を配置）
      if (s % 18 === 0 || s % 18 === 1) {
        // 通路階段（明るいコンクリート＋黄色安全ライン）
        ctx.fillStyle = '#78869c';
        ctx.fillRect(x, y + 2, seatWidth, rowHeight - 4);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(x + 2, y + rowHeight - 3, seatWidth - 4, 1.5);
        continue;
      }

      // 観客（85%の着席率でランダム性を持ちつつ密集）
      const hash = (r * 137 + s * 89) % 100;
      if (hash < 12) continue; // 空席

      const shirtCol = crowdShirtColors[(r * 7 + s * 13) % crowdShirtColors.length];
      const capCol = capColors[(r * 5 + s * 11) % capColors.length];
      const skinCol = skinTones[(r * 3 + s * 17) % skinTones.length];

      // 胴体・シャツ
      ctx.fillStyle = shirtCol;
      ctx.beginPath();
      ctx.roundRect(x + 1.5, y + 8, seatWidth - 3, rowHeight - 9, [3, 3, 0, 0]);
      ctx.fill();

      // 頭部・顔
      ctx.fillStyle = skinCol;
      ctx.beginPath();
      ctx.arc(x + seatWidth / 2, y + 6.5, 3.2, 0, Math.PI * 2);
      ctx.fill();

      // 帽子・キャップ
      ctx.fillStyle = capCol;
      ctx.beginPath();
      ctx.arc(x + seatWidth / 2, y + 5.5, 3.4, Math.PI, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. 通路の手すり・フェンスライン
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.lineWidth = 1.2;
  for (let s = 0; s < 1024; s += 18 * 14) {
    ctx.beginPath();
    ctx.moveTo(s, 0);
    ctx.lineTo(s, 512);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(8, 1);
  return tex;
}

function hexToRgbTuple(hex: number): [number, number, number] {
  return [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
}

function rgbOffsetCss(hex: number, delta: number): string {
  const [r, g, b] = hexToRgbTuple(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clamp(r + delta)}, ${clamp(g + delta)}, ${clamp(b + delta)})`;
}

export function resolveBackstopRadius(spec: StadiumSpec): number {
  if (typeof spec.backstopDistanceMeters === 'number') {
    return Math.max(14.0, Math.min(26.0, spec.backstopDistanceMeters));
  }
  if (spec.backstopDepthSize === 'WIDE') return 21.0;
  if (spec.backstopDepthSize === 'NARROW') return 15.8;
  return 18.5;
}

/**
 * 球場ごとのフェンス／バックネットパッド壁テクスチャ
 * （水平・垂直のパッドシーム・ステッチ・立体陰影）
 */
function createPaddedWallTexture(baseHex: number = 0x1d472a): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = rgbOffsetCss(baseHex, 0);
  ctx.fillRect(0, 0, 512, 128);

  const padH = 64;
  for (let p = 0; p < 2; p++) {
    const py = p * padH;
    ctx.fillStyle = rgbOffsetCss(baseHex, 18);
    ctx.fillRect(0, py + 1, 512, 3);
    ctx.fillStyle = rgbOffsetCss(baseHex, -22);
    ctx.fillRect(0, py + padH - 3, 512, 3);
  }

  ctx.fillStyle = rgbOffsetCss(baseHex, -22);
  for (let x = 0; x < 512; x += 42) {
    ctx.fillRect(x, 0, 2, 128);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(x + 2, 0, 1.5, 128);
    ctx.fillStyle = rgbOffsetCss(baseHex, -22);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(12, 1);
  return tex;
}

/**
 * バックネット裏のスタンド＆パッド壁（球場の実測バックネット距離・フェンスカラー・ファウル広さに連動）
 */
function buildBackstopGrandstand(stadiumSpec: StadiumSpec): THREE.Group {
  const group = new THREE.Group();
  const bm = computeStadiumBoundaryMetrics(stadiumSpec);

  // 1. バックネット壁（一・三塁ファウル側壁と隙間なく接合する円筒パッド壁）
  const wallRadius = bm.backstopRadius;
  const wallArc = bm.backstopHalfArc * 2;
  const fenceBaseHex = stadiumSpec.fenceColor ?? 0x1d472a;
  const wallGeo = new THREE.CylinderGeometry(
    wallRadius,
    wallRadius,
    bm.backstopWallHeight,
    64,
    1,
    true,
    -wallArc / 2,
    wallArc,
  );
  const look = getStadiumLook(stadiumSpec);
  const wallTex = look ? backstopTexture(look, fenceBaseHex, wallArc * wallRadius) : createPaddedWallTexture(fenceBaseHex);
  const wallMat = look ? measuredWallMaterial(wallTex) : new THREE.MeshStandardMaterial({
    map: wallTex,
    roughness: 0.7,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const wall = new THREE.Mesh(wallGeo, wallMat);
  wall.position.set(0, bm.backstopWallHeight * 0.5, 0);
  group.add(wall);

  // 壁上部のパッドトップレール
  const topRailGeo = new THREE.CylinderGeometry(
    wallRadius + 0.08,
    wallRadius + 0.08,
    0.16,
    64,
    1,
    true,
    -wallArc / 2,
    wallArc,
  );
  const topRailMat = new THREE.MeshStandardMaterial({
    color: look?.backstop.frame ?? look?.backstop.color ?? fenceBaseHex,
    roughness: 0.5,
  });
  const topRail = new THREE.Mesh(topRailGeo, topRailMat);
  topRail.position.set(0, bm.backstopWallHeight + 0.08, 0);
  group.add(topRail);

  // 2. 防球ネット（細やかなダークワイヤーネット：3.4m〜15.4m）
  const netGeo = new THREE.CylinderGeometry(
    wallRadius,
    wallRadius + 2.2,
    bm.backstopNetHeight,
    48,
    1,
    true,
    -wallArc / 2,
    wallArc,
  );
  const netMat = look ? meshNetMaterial() : new THREE.MeshBasicMaterial({
    color: 0x1f2937,
    wireframe: true,
    transparent: true,
    opacity: 0.24,
  });
  if (look) netMat.map!.repeat.set((wallArc * wallRadius) / NET_TILE_M, bm.backstopNetHeight / NET_TILE_M);
  const net = new THREE.Mesh(netGeo, netMat);
  net.position.set(0, bm.backstopWallHeight + bm.backstopNetHeight * 0.5, 0);
  group.add(net);

  // 客席・屋根は球場ごとの外観データで作る（学校の球場とレア球場だけ従来の形）
  if (look) return group;

  // 3. すり鉢状バックネット裏スタンド（各段が一・三塁側スタンド斜面とマイター接合）
  const tiers = stadiumSpec.isSchoolGround ? 2 : 7;
  const crowdTex = createGrandstandCrowdTexture();
  const tierDepthStep = 3.7;
  const tierHeightStep = 2.57;

  const halfArcAtDepth = (d: number): number => {
    const r = wallRadius + d;
    const p = bm.foulWallOffset + d;
    const sJoin = Math.sqrt(Math.max(0, r * r - p * p));
    const xJ = (sJoin + p) * Math.SQRT1_2;
    const zJ = (-sJoin + p) * Math.SQRT1_2;
    return Math.atan2(xJ, zJ) + 0.018;
  };

  for (let t = 0; t < tiers; t++) {
    const d1 = 0.25 + t * tierDepthStep;
    const d2 = 0.25 + (t + 1) * tierDepthStep;
    const r1 = wallRadius + d1;
    const r2 = wallRadius + d2;
    const y1 = 3.45 + t * tierHeightStep;
    const y2 = 3.45 + (t + 1) * tierHeightStep;
    const tierArc = halfArcAtDepth((d1 + d2) * 0.5) * 2;

    const standGeo = new THREE.CylinderGeometry(
      r2,
      r1,
      y2 - y1,
      64,
      1,
      true,
      -tierArc / 2,
      tierArc,
    );

    const standMat = new THREE.MeshStandardMaterial({
      map: crowdTex,
      roughness: 0.85,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const stand = new THREE.Mesh(standGeo, standMat);
    stand.position.set(0, (y1 + y2) / 2, 0);
    group.add(stand);
  }

  // 4. 大屋根（大球場のみ、学校グラウンドでは屋根なし）
  if (!stadiumSpec.isSchoolGround) {
    const roofHalf = halfArcAtDepth(26.0);
    const roofArc = roofHalf * 2;
    const roofR1 = wallRadius + 30;
    const roofR2 = wallRadius + 24;
    const roofGeo = new THREE.CylinderGeometry(
      roofR1,
      roofR2,
      4.2,
      64,
      1,
      true,
      -roofArc / 2,
      roofArc,
    );
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x5a6878,
      roughness: 0.6,
      metalness: 0.2,
      side: THREE.DoubleSide,
    });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(0, 24.5, 0);
    group.add(roof);
  }

  return group;
}

/**
 * 太く鮮明な白線リボンメッシュを生成（DirectXの1px制限を回避）
 */
function createChalkRibbon(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  width: number = 0.08,
  y: number = 0.03,
): THREE.Mesh {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz);

  const geo = new THREE.PlaneGeometry(width, len);
  const mat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = angle;
  mesh.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
  return mesh;
}

function createCurvedOutfieldStrip(
  spec: StadiumSpec,
  segments: number,
  minPhi: number,
  maxPhi: number,
  yBottom: number,
  yTop: number | ((phi: number) => number),
  bottomOffset = 0,
  topOffset = 0,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const phi = minPhi + (maxPhi - minPhi) * u;
    const clampedPhi = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi));
    const baseR = fenceDistance(spec, clampedPhi);
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);

    const rBot = baseR + bottomOffset;
    const rTop = baseR + topOffset;

    positions.push(rBot * sinP, yBottom, -rBot * cosP);
    positions.push(rTop * sinP, typeof yTop === 'number' ? yTop : yTop(clampedPhi), -rTop * cosP);
    uvs.push(u * 6, 0);
    uvs.push(u * 6, 1);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    indices.push(a, c, b);
    indices.push(b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** 高さの変わる外野フェンスの、上端の帯 */
function buildFenceRail(spec: StadiumSpec, minPhi: number, maxPhi: number, mat: THREE.Material): THREE.Mesh {
  const geo = createCurvedOutfieldStrip(spec, 64, minPhi, maxPhi, 0, 0.2, -0.05, -0.05);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const phi = Math.atan2(pos.getX(i), -pos.getZ(i));
    pos.setY(i, pos.getY(i) + fenceHeightAt(spec, Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi))));
  }
  return new THREE.Mesh(geo, mat);
}

/** 動画から拾った壁の色を、そのままの色で出す */
const measuredWallMaterial = (map: THREE.Texture) => new THREE.MeshBasicMaterial({ map, toneMapped: false, side: THREE.DoubleSide });

/** 網の模様1枚の大きさ m（網目は約 4cm） */
const NET_TILE_M = 0.45;

/** 細い糸の網。離れて見ると薄い灰色の膜に見える */
function meshNetMaterial(): THREE.MeshBasicMaterial {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.strokeStyle = 'rgba(22, 30, 30, 0.36)';
  ctx.lineWidth = 1.7;
  for (let i = -8; i <= 16; i++) {
    for (const dir of [1, -1]) {
      ctx.beginPath();
      ctx.moveTo(i * 32, 0);
      ctx.lineTo(i * 32 + dir * 256, 256);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false });
}

/**
 * 外野スタンド観客席ストリップ（一・三塁アルプススタンドと下端〜上端まで隙間なくマイター接合）
 */
function createOutfieldGrandstandStrip(
  spec: StadiumSpec,
  bm: ReturnType<typeof computeStadiumBoundaryMetrics>,
  segments: number,
  yBottom: number,
  yTop: number,
  dBottom: number,
  dTop: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const joinPhiAtDepth = (sign: -1 | 1, d: number): number => {
    const lineLen = sign < 0 ? bm.leftLineLen : bm.rightLineLen;
    const r = lineLen + d;
    const p = bm.foulWallOffset + d;
    const sJoin = Math.sqrt(Math.max(16, r * r - p * p));
    const xJ = sign * (sJoin + p) * Math.SQRT1_2;
    const zJ = (-sJoin + p) * Math.SQRT1_2;
    return Math.atan2(xJ, -zJ);
  };

  const minPhiBot = joinPhiAtDepth(-1, dBottom);
  const maxPhiBot = joinPhiAtDepth(1, dBottom);
  const minPhiTop = joinPhiAtDepth(-1, dTop);
  const maxPhiTop = joinPhiAtDepth(1, dTop);

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const phiBot = minPhiBot + (maxPhiBot - minPhiBot) * u;
    const phiTop = minPhiTop + (maxPhiTop - minPhiTop) * u;
    const clampedBot = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phiBot));
    const clampedTop = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phiTop));

    const rBot = fenceDistance(spec, clampedBot) + dBottom;
    const rTop = fenceDistance(spec, clampedTop) + dTop;

    positions.push(rBot * Math.sin(phiBot), yBottom, -rBot * Math.cos(phiBot));
    positions.push(rTop * Math.sin(phiTop), yTop, -rTop * Math.cos(phiTop));
    uvs.push(u * 4.5, 0);
    uvs.push(u * 4.5, 2.2);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    indices.push(a, c, b);
    indices.push(b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 一・三塁ファウルグラウンド観客席（内野席〜アルプス席）の連続多段ボウルメッシュを生成。
 * バックネット裏ボウル（u=0）および外野スタンド（u=1）とマイター接合し、
 * ダグアウト区間（s=9.5..26.5m）ではダグアウト屋根後方から立ち上げて内部干渉を防ぐ。
 */
function createFoulSideGrandstandGeometry(
  spec: StadiumSpec,
  bm: ReturnType<typeof computeStadiumBoundaryMetrics>,
  sign: -1 | 1,
): { standGeo: THREE.BufferGeometry; backWallGeo: THREE.BufferGeometry } {
  const segU = 28;
  const segV = 6;
  const lineLen = sign < 0 ? bm.leftLineLen : bm.rightLineLen;
  const fh = spec.fenceHeight;
  const isSchool = Boolean(spec.isSchoolGround);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const backWallPos: number[] = [];
  const backWallIndices: number[] = [];

  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU;
    // 外野ポール近傍での奥行き・高さテーパー率（u=0.78..1.0 で外野席高さへ滑らかに収束）
    const outTaper = Math.max(0, Math.min(1, (u - 0.78) / 0.22));
    // バックネット接合近傍での高さブレンド率（u=0..0.10）
    const bsBlend = Math.max(0, Math.min(1, 1 - u / 0.10));

    const dMax = isSchool
      ? 10.5 - outTaper * 2.5
      : 26.15 - outTaper * (26.15 - 19.0);

    // 基準線上の s を仮算出してダグアウト区間かを判定
    const sBaseStart = bm.sideWallStartS;
    const sBaseEnd = sign < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS;
    const sApprox = sBaseStart + (sBaseEnd - sBaseStart) * u;
    const inDugoutSpan = sApprox >= 9.2 && sApprox <= 26.8;
    const dugoutBlend = inDugoutSpan
      ? Math.min(1, Math.min((sApprox - 9.2) / 1.4, (26.8 - sApprox) / 1.4))
      : 0;

    const dMin = 0.25 + dugoutBlend * 2.55 + outTaper * 0.10;

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const d = dMin + (dMax - dMin) * v;
      const p = bm.foulWallOffset + d;

      // この深さ d におけるバックネット円筒とのマイター交点 sStart(d) と外野円弧との交点 sEnd(d)
      const rBs = bm.backstopRadius + d;
      const sStartD = Math.sqrt(Math.max(0, rBs * rBs - p * p));
      const rOut = lineLen + d;
      const sEndD = Math.sqrt(Math.max(sStartD + 4, rOut * rOut - p * p));
      const s = sStartD + (sEndD - sStartD) * u;

      let y: number;
      if (isSchool) {
        // 学校グラウンド：芝生土手・簡易観覧斜面
        y = 0.25 + dugoutBlend * 2.25 + (d - dMin) * 0.34;
      } else {
        // 一般・甲子園・都市型球場：内野席〜アルプススタンド（中段コンコース段差ニュアンス付き）
        const concourseStep = v > 0.48 ? 0.55 : 0.0;
        const yMid = 1.45 + d * 0.64 + concourseStep;
        const yBs = 3.45 + ((d - 0.25) / 25.9) * 18.0;
        const yOut = (fh + 0.15) + ((d - 0.35) / Math.max(1, 19.0 - 0.35)) * 8.35;
        const yInfieldToBs = yMid * (1 - bsBlend) + yBs * bsBlend;
        y = yInfieldToBs * (1 - outTaper) + yOut * outTaper;
        if (dugoutBlend > 0 && v === 0) {
          y = Math.max(y, 2.58);
        }
      }

      const wx = sign * (s + p) * Math.SQRT1_2;
      const wz = (-s + p) * Math.SQRT1_2;
      positions.push(wx, y, wz);
      uvs.push(u * 2.8, v * 3.0);

      if (iv === segV) {
        backWallPos.push(wx, 0, wz);
        backWallPos.push(wx, y, wz);
      }
    }
  }

  const stride = segV + 1;
  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = iu * stride + iv;
      const b = a + 1;
      const c = (iu + 1) * stride + iv;
      const d = c + 1;
      if (sign > 0) {
        indices.push(a, b, c);
        indices.push(b, d, c);
      } else {
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    const wa = iu * 2;
    const wb = wa + 1;
    const wc = (iu + 1) * 2;
    const wd = wc + 1;
    backWallIndices.push(wa, wb, wc);
    backWallIndices.push(wb, wd, wc);
  }

  const standGeo = new THREE.BufferGeometry();
  standGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  standGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  standGeo.setIndex(indices);
  standGeo.computeVertexNormals();

  const backWallGeo = new THREE.BufferGeometry();
  backWallGeo.setAttribute('position', new THREE.Float32BufferAttribute(backWallPos, 3));
  backWallGeo.setIndex(backWallIndices);
  backWallGeo.computeVertexNormals();

  return { standGeo, backWallGeo };
}

function disposeObjectGroup(grp: THREE.Group) {
  grp.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material;
    for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) {
      (m as THREE.MeshBasicMaterial).map?.dispose();
      m.dispose();
    }
    if ((obj as THREE.InstancedMesh).isInstancedMesh) (obj as THREE.InstancedMesh).dispose();
  });
}

function createDirtPathRibbon(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  width: number,
  y: number,
  mat: THREE.Material,
): THREE.Mesh {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz);
  const geo = new THREE.PlaneGeometry(width, len);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = angle;
  mesh.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
  return mesh;
}

/**
 * 球場フィールド（実寸 1unit = 1m：塁間 27.431m、stadiumSpec 準拠の両翼・センター・フェンス高・色・内野地面・ファウル幅対応）
 */
function buildBaseballField(stadiumSpec: StadiumSpec): THREE.Group {
  const g = new THREE.Group();
  const look = getStadiumLook(stadiumSpec);
  const BASE_DIAG = BASE_DISTANCE / Math.SQRT2;
  const leftLen = stadiumSpec.leftFoulLine ?? stadiumSpec.foulLine;
  const rightLen = stadiumSpec.rightFoulLine ?? stadiumSpec.foulLine;
  const surfType = stadiumSpec.infieldSurface ?? 'DIRT';
  const ground = groundProfileOf(stadiumSpec);
  const baseDirtHex = ground?.dirt ?? stadiumSpec.dirtColor
    ?? (stadiumSpec.name.includes('甲子園') || Boolean(stadiumSpec.isPrison) ? 0x4b3b2f : 0x7b5c3f);

  // 1. 全面ベース芝（人工芝は鮮やか・天然芝は自然な濃淡ストライプ、センター150m級でも切れない 380m×380m）
  const turfCanvas = document.createElement('canvas');
  turfCanvas.width = 512;
  turfCanvas.height = 512;
  const tCtx = turfCanvas.getContext('2d')!;
  const isArtTurf = surfType === 'ARTIFICIAL_TURF';
  for (let i = 0; i < 8; i++) {
    tCtx.fillStyle = isArtTurf
      ? (i % 2 === 0 ? '#2f8a48' : '#3a9b53')
      : (i % 2 === 0 ? '#3f843c' : '#489144');
    tCtx.fillRect(0, i * 64, 512, 64);
  }
  for (let i = 0; i < 2000; i++) {
    tCtx.fillStyle = isArtTurf
      ? (i % 2 === 0 ? '#27773d' : '#45a85e')
      : (i % 2 === 0 ? '#367534' : '#529e4e');
    tCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  const turfTex = new THREE.CanvasTexture(turfCanvas);
  turfTex.colorSpace = THREE.SRGBColorSpace;
  turfTex.wrapS = THREE.RepeatWrapping;
  turfTex.wrapT = THREE.RepeatWrapping;
  turfTex.repeat.set(32, 32);

  const turfGeo = new THREE.PlaneGeometry(380, 380);
  const turfMat = new THREE.MeshBasicMaterial({ map: turfTex });
  if (ground) {
    g.add(buildTurf(stadiumSpec, ground, isArtTurf));
    g.add(buildTracks(stadiumSpec, ground.track));
    g.add(buildInfieldDirt(stadiumSpec, baseDirtHex));
  } else {
    const turf = new THREE.Mesh(turfGeo, turfMat);
    turf.rotation.x = -Math.PI / 2;
    turf.position.set(0, 0.002, -65);
    g.add(turf);
  }

  // 2. 土・アンツーカーテクスチャ（指定 dirtColor から明暗グラデを動的生成）
  const dirtCanvas = document.createElement('canvas');
  dirtCanvas.width = 1024;
  dirtCanvas.height = 1024;
  const dCtx = dirtCanvas.getContext('2d')!;

  const grad = dCtx.createRadialGradient(512, 540, 60, 512, 540, 520);
  grad.addColorStop(0.0, rgbOffsetCss(baseDirtHex, 34));
  grad.addColorStop(0.55, rgbOffsetCss(baseDirtHex, 14));
  grad.addColorStop(1.0, rgbOffsetCss(baseDirtHex, -6));
  dCtx.fillStyle = grad;
  dCtx.fillRect(0, 0, 1024, 1024);

  const grainLight = rgbOffsetCss(baseDirtHex, 48);
  const grainDark = rgbOffsetCss(baseDirtHex, -28);
  const grain = { count: 6000, size: 3, alpha: 0.28 };
  for (let i = 0; i < grain.count; i++) {
    dCtx.fillStyle = i % 2 === 0 ? grainLight : grainDark;
    dCtx.globalAlpha = grain.alpha;
    dCtx.fillRect(Math.random() * 1024, Math.random() * 1024, grain.size, grain.size);
  }
  dCtx.globalAlpha = 1.0;

  const dirtTex = new THREE.CanvasTexture(dirtCanvas);
  dirtTex.colorSpace = THREE.SRGBColorSpace;
  const dirtMat = new THREE.MeshBasicMaterial({ map: dirtTex, side: THREE.DoubleSide });

  if (look) {
    // 公式戦球場の土は、上で判定と同じ式から描いてある
  } else if (surfType === 'DIRT') {
    // 全面土の内野（甲子園・地方球場・学校等）
    const dirtGeo = new THREE.CircleGeometry(23.0, 96);
    const dirt = new THREE.Mesh(dirtGeo, dirtMat);
    dirt.rotation.x = -Math.PI / 2;
    dirt.scale.set(1.08, 1.0, 1.0);
    dirt.position.set(0, 0.01, -18.5);
    g.add(dirt);
  } else {
    // 天然芝／人工芝の内野（本塁円・マウンド・1/2/3塁ベース周りのみ土＋塁間走路）
    const homeDirt = new THREE.Mesh(new THREE.CircleGeometry(4.2, 48), dirtMat);
    homeDirt.rotation.x = -Math.PI / 2;
    homeDirt.position.set(0, 0.01, 0.2);
    g.add(homeDirt);

    const b1Cut = new THREE.Mesh(new THREE.CircleGeometry(3.15, 36), dirtMat);
    b1Cut.rotation.x = -Math.PI / 2;
    b1Cut.position.set(BASE_DIAG, 0.01, -BASE_DIAG);
    g.add(b1Cut);

    const b3Cut = new THREE.Mesh(new THREE.CircleGeometry(3.15, 36), dirtMat);
    b3Cut.rotation.x = -Math.PI / 2;
    b3Cut.position.set(-BASE_DIAG, 0.01, -BASE_DIAG);
    g.add(b3Cut);

    const moundApron = new THREE.Mesh(new THREE.CircleGeometry(2.95, 36), dirtMat);
    moundApron.rotation.x = -Math.PI / 2;
    moundApron.position.set(0, 0.01, -MOUND_DISTANCE);
    g.add(moundApron);

    // 塁間走路（天然芝・人工芝でも走塁経路を明確視認）
    const pathW = 1.55;
    g.add(createDirtPathRibbon(0, 0, BASE_DIAG, -BASE_DIAG, pathW, 0.009, dirtMat));
    g.add(createDirtPathRibbon(BASE_DIAG, -BASE_DIAG, 0, -BASE_DIAG * 2, pathW, 0.009, dirtMat));
    g.add(createDirtPathRibbon(0, -BASE_DIAG * 2, -BASE_DIAG, -BASE_DIAG, pathW, 0.009, dirtMat));
    g.add(createDirtPathRibbon(-BASE_DIAG, -BASE_DIAG, 0, 0, pathW, 0.009, dirtMat));
  }

  // 外野フェンス際のウォーニングトラック（幅 3.8m）
  const trackStripGeo = createCurvedOutfieldStrip(
    stadiumSpec,
    64,
    -Math.PI * 0.265,
    Math.PI * 0.265,
    0.008,
    0.008,
    -3.8,
    0.0,
  );
  if (!look) g.add(new THREE.Mesh(trackStripGeo, dirtMat));

  // 3. 投手マウンド（本塁から 18.44m 実寸）
  const moundCanvas = document.createElement('canvas');
  moundCanvas.width = 512;
  moundCanvas.height = 512;
  const mCtx = moundCanvas.getContext('2d')!;
  const mGrad = mCtx.createRadialGradient(240, 240, 20, 256, 256, 256);
  mGrad.addColorStop(0.0, rgbOffsetCss(baseDirtHex, 42));
  mGrad.addColorStop(0.7, rgbOffsetCss(baseDirtHex, 18));
  mGrad.addColorStop(0.95, rgbOffsetCss(baseDirtHex, -10));
  mGrad.addColorStop(1.0, rgbOffsetCss(baseDirtHex, 4));
  mCtx.fillStyle = mGrad;
  mCtx.fillRect(0, 0, 512, 512);

  // 投手が踏み荒らした跡（縁のぼけた薄い土色。くっきり描くと穴や影に見える）
  mCtx.save();
  mCtx.translate(195, 250);
  mCtx.rotate(-0.15);
  mCtx.scale(1, 0.42);
  const scuff = mCtx.createRadialGradient(0, 0, 4, 0, 0, 82);
  scuff.addColorStop(0, 'rgba(40, 26, 14, 0.24)');
  scuff.addColorStop(0.55, 'rgba(40, 26, 14, 0.13)');
  scuff.addColorStop(1, 'rgba(40, 26, 14, 0)');
  mCtx.fillStyle = scuff;
  mCtx.beginPath();
  mCtx.arc(0, 0, 82, 0, Math.PI * 2);
  mCtx.fill();
  mCtx.restore();

  const moundTex = new THREE.CanvasTexture(moundCanvas);
  moundTex.colorSpace = THREE.SRGBColorSpace;

  const moundGeo = new THREE.CylinderGeometry(2.75, 3.05, 0.24, 48);
  const moundMat = new THREE.MeshBasicMaterial({ map: moundTex, toneMapped: !ground });
  const mound = new THREE.Mesh(moundGeo, moundMat);
  mound.position.set(0, 0.12, -MOUND_DISTANCE);
  g.add(mound);

  const plateMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.04, 0.16), plateMat);
  plate.position.set(0.12, 0.25, -MOUND_DISTANCE - 0.15);
  g.add(plate);

  const stepCanvas = document.createElement('canvas');
  stepCanvas.width = 128;
  stepCanvas.height = 128;
  const stCtx = stepCanvas.getContext('2d')!;
  stCtx.fillStyle = '#ddd6cc';
  stCtx.fillRect(0, 0, 128, 128);
  stCtx.fillStyle = '#4a3f35';
  for (let r = 16; r < 112; r += 22) {
    stCtx.fillRect(18, r, 36, 8);
    stCtx.fillRect(74, r, 36, 8);
  }
  const stepTex = new THREE.CanvasTexture(stepCanvas);
  stepTex.colorSpace = THREE.SRGBColorSpace;
  const stepPatch = new THREE.Mesh(
    new THREE.PlaneGeometry(0.38, 0.56),
    new THREE.MeshBasicMaterial({ map: stepTex }),
  );
  stepPatch.rotation.x = -Math.PI / 2;
  stepPatch.position.set(-0.22, 0.245, -MOUND_DISTANCE + 0.72);
  g.add(stepPatch);

  // 4. ホームベース（五角形）
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });
  const homeShape = new THREE.Shape();
  homeShape.moveTo(-0.215, 0);
  homeShape.lineTo(0.215, 0);
  homeShape.lineTo(0.215, 0.215);
  homeShape.lineTo(0, 0.43);
  homeShape.lineTo(-0.215, 0.215);
  homeShape.closePath();
  const homeMesh = new THREE.Mesh(new THREE.ShapeGeometry(homeShape), lineMat);
  homeMesh.rotation.x = -Math.PI / 2;
  homeMesh.position.set(0, 0.03, 0);
  g.add(homeMesh);

  // 5. 一塁・三塁ファウルライン（stadiumSpec の両翼ポールまで実寸直進）
  const rightPoleX = rightLen * Math.SQRT1_2;
  const rightPoleZ = -rightLen * Math.SQRT1_2;
  const leftPoleX = -leftLen * Math.SQRT1_2;
  const leftPoleZ = -leftLen * Math.SQRT1_2;
  g.add(createChalkRibbon(0.45, -0.02, rightPoleX, rightPoleZ, 0.11, 0.028));
  g.add(createChalkRibbon(-0.45, -0.02, leftPoleX, leftPoleZ, 0.11, 0.028));

  // スリーフィートライン（一塁側スリーフットレーン）
  g.add(
    createChalkRibbon(
      BASE_DIAG * 0.5 + 0.914,
      -BASE_DIAG * 0.5 + 0.914,
      BASE_DIAG + 0.914,
      -BASE_DIAG + 0.914,
      0.07,
      0.028
    )
  );

  // 塁間ライン（1塁〜2塁、2塁〜3塁：実寸 BASE_DISTANCE = 27.431m）
  // 実際の球場に塁間の白線はない。学校とレア球場だけ従来どおり描く
  if (!look) {
    g.add(createChalkRibbon(BASE_DIAG, -BASE_DIAG, 0.0, -BASE_DIAG * 2, 0.06, 0.025));
    g.add(createChalkRibbon(-BASE_DIAG, -BASE_DIAG, 0.0, -BASE_DIAG * 2, 0.06, 0.025));
  } else {
    for (const sign of [-1, 1] as const) {
      // コーチスボックス（ラインから 4.57m 離れた、本塁側と外側だけの線）
      const at = (s: number, p: number): [number, number] => [sign * (s + p) * Math.SQRT1_2, (-s + p) * Math.SQRT1_2];
      const [a, b, c, d] = [at(BASE_DISTANCE - 6.1, 7.6), at(BASE_DISTANCE - 6.1, 4.57), at(BASE_DISTANCE, 4.57), at(BASE_DISTANCE, 7.6)];
      g.add(createChalkRibbon(...a, ...b, 0.07, 0.028));
      g.add(createChalkRibbon(...b, ...c, 0.07, 0.028));
      g.add(createChalkRibbon(...c, ...d, 0.07, 0.028));
      // 次打者席の円
      const deck = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.8, 40), lineMat);
      deck.rotation.x = -Math.PI / 2;
      deck.position.set(sign * 11.3, 0.026, 4.2);
      g.add(deck);
    }
    if (ground?.infield.k === 'CUTOUT') {
      // 土の弧の代わりに引かれた白線（投手板から 28.96m）
      const half = Math.asin((MOUND_DISTANCE * Math.SQRT1_2) / 28.96) + Math.PI / 4;
      const line = new THREE.Mesh(new THREE.RingGeometry(28.91, 29.01, 96, 1, Math.PI / 2 - half, half * 2), lineMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(0, 0.026, -MOUND_DISTANCE);
      g.add(line);
    }
  }

  // 6. ホームベース周囲の白いダートサークル円弧
  const circleArcGeo = new THREE.RingGeometry(4.05, 4.14, 64);
  const circleArc = new THREE.Mesh(circleArcGeo, lineMat);
  circleArc.rotation.x = -Math.PI / 2;
  circleArc.position.set(0, 0.026, 0.2);
  // 土の内野の球場では、本塁のまわりに石灰で円を引く
  if (!look || ground?.infield.k === 'ROUND' || ground?.infield.k === 'FULL') g.add(circleArc);

  // 7. 左右バッターボックス ＆ キャッチャーボックス
  for (const sign of [-1, 1]) {
    const xIn = sign * 0.45;
    const xOut = sign * 1.35;
    const zFront = -0.45;
    const zBack = 0.85;
    g.add(createChalkRibbon(xIn, zFront, xOut, zFront, 0.06, 0.03));
    g.add(createChalkRibbon(xOut, zFront, xOut, zBack, 0.06, 0.03));
    g.add(createChalkRibbon(xOut, zBack, xIn, zBack, 0.06, 0.03));
    g.add(createChalkRibbon(xIn, zBack, xIn, zFront, 0.06, 0.03));
  }
  g.add(createChalkRibbon(-0.65, 0.85, -0.65, 1.95, 0.06, 0.03));
  g.add(createChalkRibbon(0.65, 0.85, 0.65, 1.95, 0.06, 0.03));
  g.add(createChalkRibbon(-0.65, 1.95, 0.65, 1.95, 0.06, 0.03));

  // 8. ベースバッグ（1塁・2塁・3塁の実寸配置）
  const baseBagGeo = new THREE.BoxGeometry(0.38, 0.06, 0.38);
  const baseBagMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });

  const b1Mesh = new THREE.Mesh(baseBagGeo, baseBagMat);
  b1Mesh.position.set(BASE_DIAG, 0.04, -BASE_DIAG);
  b1Mesh.rotation.y = Math.PI / 4;
  g.add(b1Mesh);

  const b2Mesh = new THREE.Mesh(baseBagGeo, baseBagMat);
  b2Mesh.position.set(0.0, 0.04, -BASE_DIAG * 2);
  b2Mesh.rotation.y = Math.PI / 4;
  g.add(b2Mesh);

  const b3Mesh = new THREE.Mesh(baseBagGeo, baseBagMat);
  b3Mesh.position.set(-BASE_DIAG, 0.04, -BASE_DIAG);
  b3Mesh.rotation.y = Math.PI / 4;
  g.add(b3Mesh);

  const base2DirtGeo = new THREE.CircleGeometry(3.8, 32);
  const base2Dirt = new THREE.Mesh(base2DirtGeo, dirtMat);
  base2Dirt.rotation.x = -Math.PI / 2;
  base2Dirt.position.set(0, 0.012, -BASE_DIAG * 2);
  if (!look) g.add(base2Dirt);

  // 9. 実寸外野フェンス・一三塁ファウル側壁・ダグアウト・防球金網・全周連続スタンド
  const bm = computeStadiumBoundaryMetrics(stadiumSpec);
  const fh = stadiumSpec.fenceHeight;
  const minPhi = bm.outfieldMinPhi;
  const maxPhi = bm.outfieldMaxPhi;
  const fenceColor = stadiumSpec.fenceColor ?? 0x165b32;
  const paddedWallTex = createPaddedWallTexture(fenceColor);
  const topAt = (phi: number) => Math.min(stadiumSpec.fenceSolid ?? Infinity, fenceHeightAt(stadiumSpec, phi));

  const fenceGeo = createCurvedOutfieldStrip(stadiumSpec, 64, minPhi, maxPhi, 0, topAt, 0, 0);
  const fenceMat = ground ? measuredWallMaterial(paddedWallTex) : new THREE.MeshStandardMaterial({
    map: paddedWallTex,
    roughness: 0.72,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  g.add(new THREE.Mesh(fenceGeo, fenceMat));

  if (stadiumSpec.fenceSolid) {
    // フェンスの上側の網と支柱
    const netGeo = createCurvedOutfieldStrip(stadiumSpec, 64, minPhi, maxPhi, stadiumSpec.fenceSolid, fh, 0, 0);
    const uv = netGeo.getAttribute('uv');
    const across = stadiumSpec.center * (maxPhi - minPhi);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ((uv.getX(i) / 6) * across) / NET_TILE_M, (uv.getY(i) * (fh - stadiumSpec.fenceSolid)) / NET_TILE_M);
    g.add(new THREE.Mesh(netGeo, meshNetMaterial()));
    // 網の奥に見える、客席の前の壁
    g.add(new THREE.Mesh(createCurvedOutfieldStrip(stadiumSpec, 64, minPhi, maxPhi, 0, fh + 0.1, 0.33, 0.33), new THREE.MeshBasicMaterial({ color: 0x6f7880, side: THREE.DoubleSide })));
    const n = Math.round(across / 3);
    const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.045, fh, 6), new THREE.MeshLambertMaterial({ color: 0x2a3440 }), n + 1);
    for (let i = 0; i <= n; i++) {
      const phi = minPhi + ((maxPhi - minPhi) * i) / n;
      const r = fenceDistance(stadiumSpec, Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi))) + 0.08;
      posts.setMatrixAt(i, new THREE.Matrix4().makeTranslation(r * Math.sin(phi), fh / 2, -r * Math.cos(phi)));
    }
    g.add(posts);
  }

  // 上端の帯（色は球場ごと）
  const railMat = new THREE.MeshBasicMaterial({ color: ground?.rail ?? 0xeab308, side: THREE.DoubleSide });
  if (stadiumSpec.fenceHeights) g.add(buildFenceRail(stadiumSpec, minPhi, maxPhi, railMat));
  else g.add(new THREE.Mesh(createCurvedOutfieldStrip(stadiumSpec, 64, minPhi, maxPhi, fh, fh + 0.20, -0.05, -0.05), railMat));

  const sharedCrowdTex = createGrandstandCrowdTexture();
  sharedCrowdTex.wrapS = THREE.RepeatWrapping;
  sharedCrowdTex.wrapT = THREE.RepeatWrapping;
  sharedCrowdTex.repeat.set(1, 1);
  sharedCrowdTex.anisotropy = 16;

  // 外野スタンド／校舎グラウンド背景
  if (stadiumSpec.isSchoolGround) {
    const netGeo = createCurvedOutfieldStrip(stadiumSpec, 48, minPhi, maxPhi, fh, fh + bm.outfieldNetHeight, 0.15, 0.15);
    const netMat = new THREE.MeshBasicMaterial({
      color: 0x334155,
      transparent: true,
      opacity: 0.26,
      wireframe: true,
    });
    g.add(new THREE.Mesh(netGeo, netMat));

    const schoolBldg = new THREE.Mesh(
      new THREE.BoxGeometry(46, 13, 12),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0 })
    );
    schoolBldg.position.set(-28, 6.5, -(stadiumSpec.center + 18));
    g.add(schoolBldg);
    const roofTrim = new THREE.Mesh(
      new THREE.BoxGeometry(47, 1.2, 12.6),
      new THREE.MeshBasicMaterial({ color: 0x475569 })
    );
    roofTrim.position.set(-28, 13.4, -(stadiumSpec.center + 18));
    g.add(roofTrim);
  } else if (!look) {
    const outStandGeo = createOutfieldGrandstandStrip(
      stadiumSpec,
      bm,
      64,
      fh + 0.15,
      fh + 8.5,
      0.35,
      19.0
    );
    const outStandMat = new THREE.MeshStandardMaterial({
      map: sharedCrowdTex,
      roughness: 0.85,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    g.add(new THREE.Mesh(outStandGeo, outStandMat));
  }

  // 左右ファウルポール（stadiumSpec の両翼実寸位置に垂直配置）
  const poleHeight = ground ? 17 : Math.max(14.0, fh + 6.0);
  const poleGeo = new THREE.CylinderGeometry(ground ? 0.24 : 0.14, ground ? 0.24 : 0.14, poleHeight, 14);
  const poleMat = ground
    ? new THREE.MeshLambertMaterial({ color: ground.pole, emissive: ground.pole, emissiveIntensity: 0.35 })
    : new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const leftPole = new THREE.Mesh(poleGeo, poleMat);
  leftPole.position.set(leftPoleX, poleHeight * 0.5, leftPoleZ);
  g.add(leftPole);
  const rightPole = new THREE.Mesh(poleGeo, poleMat);
  rightPole.position.set(rightPoleX, poleHeight * 0.5, rightPoleZ);
  g.add(rightPole);
  if (ground) {
    // ポールのフェア側に張り出した、はしご形の枠
    for (const [px, pz, sign] of [[leftPoleX, leftPoleZ, 1], [rightPoleX, rightPoleZ, -1]]) {
      const frame = new THREE.Group();
      const bar = (y: number, x: number, w: number, h: number) => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.07), poleMat);
        b.position.set(x, y, 0);
        frame.add(b);
      };
      const [lo, hi] = [fh + 2.2, poleHeight - 0.1];
      bar((lo + hi) / 2, sign * 0.95, 0.08, hi - lo);
      for (let y = lo; y <= hi + 0.01; y += (hi - lo) / 9) bar(y, sign * 0.48, 0.95, 0.06);
      frame.position.set(px, 0, pz);
      frame.rotation.y = sign * 0.5;
      g.add(frame);
    }
  }

  // 一・三塁ファウル側壁・ダグアウト（ベンチ）・内野防球金網・一三塁〜アルプス観客席
  const foulOffset = bm.foulWallOffset;
  const sideWallH = bm.sideWallHeight; // 1.35m
  const foulWallMat = ground ? measuredWallMaterial(paddedWallTex) : new THREE.MeshStandardMaterial({
    map: paddedWallTex,
    roughness: 0.72,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const foulRailMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, side: THREE.DoubleSide });
  const sideNetMat = look ? meshNetMaterial() : new THREE.MeshBasicMaterial({
    color: 0x1e293b,
    wireframe: true,
    transparent: true,
    opacity: 0.26,
  });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.35 });
  const dugoutRoofMat = new THREE.MeshStandardMaterial({ color: ground?.dugout ?? 0x64748b, roughness: 0.75 });
  const dugoutInnerMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9, side: THREE.DoubleSide });
  const dugoutBenchMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
  const standExteriorMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.82,
    side: THREE.DoubleSide,
  });
  const foulStandMat = stadiumSpec.isSchoolGround
    ? new THREE.MeshStandardMaterial({ color: 0x2f6b32, roughness: 0.92, side: THREE.DoubleSide })
    : new THREE.MeshStandardMaterial({
        map: sharedCrowdTex,
        roughness: 0.85,
        metalness: 0.05,
        side: THREE.DoubleSide,
      });

  for (const sign of [-1, 1] as const) {
    const dirX = sign * Math.SQRT1_2;
    const dirZ = -Math.SQRT1_2;
    const outX = sign * Math.SQRT1_2;
    const outZ = Math.SQRT1_2;
    const rotY = sign > 0 ? Math.PI * 0.25 : -Math.PI * 0.25;

    const startDist = bm.sideWallStartS;
    const endDist = sign < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS;
    const dugoutStartS = Math.max(startDist + 1.5, 9.5);
    const dugoutEndS = Math.min(endDist - 4.0, 26.5);
    const hasDugout = dugoutEndS - dugoutStartS >= 10.0;

    /** 側壁の線を、まっすぐな小片に分ける（内野の先はポールへ向けて曲がる） */
    const wallPieces = (s0: number, s1: number) => {
      if (s1 - s0 <= 0.1) return [];
      const cuts = [s0];
      if (s1 > bm.foulBendS && bm.foulPoleGap !== foulOffset) {
        for (let s = Math.max(s0, bm.foulBendS); s < s1 - 1; s += 4) if (s > s0) cuts.push(s);
      }
      cuts.push(s1);
      return cuts.slice(1).map((b, i) => {
        const at = (s: number) => {
          const p = foulWallAt(bm, sign, s);
          return [dirX * s + outX * p, dirZ * s + outZ * p];
        };
        const [m, n] = [at(cuts[i]), at(b)];
        return {
          cx: (m[0] + n[0]) / 2, cz: (m[1] + n[1]) / 2, len: Math.hypot(n[0] - m[0], n[1] - m[1]) + 0.02,
          yaw: Math.atan2(-sign * (n[1] - m[1]), sign * (n[0] - m[0])),
        };
      });
    };

    // A. ダグアウト前後のファウルラバー側壁（1.35m高）
    const addSideWallSegment = (s0: number, s1: number, wallH: number) => {
      for (const { cx, cz, len, yaw } of wallPieces(s0, s1)) {
        const segMesh = new THREE.Mesh(new THREE.PlaneGeometry(len, wallH), foulWallMat);
        segMesh.position.set(cx, wallH * 0.5, cz);
        segMesh.rotation.y = yaw;
        g.add(segMesh);

        const railMesh = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.18), foulRailMat);
        railMesh.position.set(cx, wallH + 0.07, cz);
        railMesh.rotation.y = yaw;
        g.add(railMesh);
      }
    };

    if (hasDugout) {
      addSideWallSegment(startDist, dugoutStartS, sideWallH);
      addSideWallSegment(dugoutEndS, endDist, sideWallH);

      // B. 一・三塁ダグアウト（掘り込み内部壁・木製ベンチ・前面安全手すり・コンクリート屋根）
      const dugLen = dugoutEndS - dugoutStartS;
      const dugMid = (dugoutStartS + dugoutEndS) * 0.5;
      const dugDepth = 2.8;
      const dugRoofY = 2.52;

      // 前面防護手すりパッド（高さ 1.05m、上部 1.05〜2.45m は開口）
      addSideWallSegment(dugoutStartS, dugoutEndS, 1.05);

      // 奥壁＆床
      const backP = foulOffset + dugDepth;
      const dugBack = new THREE.Mesh(new THREE.PlaneGeometry(dugLen, dugRoofY), dugoutInnerMat);
      dugBack.position.set(dirX * dugMid + outX * backP, dugRoofY * 0.5, dirZ * dugMid + outZ * backP);
      dugBack.rotation.y = rotY;
      g.add(dugBack);

      // 左右隔壁
      for (const sSide of [dugoutStartS, dugoutEndS]) {
        const sideBulk = new THREE.Mesh(new THREE.BoxGeometry(0.22, dugRoofY, dugDepth), dugoutInnerMat);
        const pMid = foulOffset + dugDepth * 0.5;
        sideBulk.position.set(dirX * sSide + outX * pMid, dugRoofY * 0.5, dirZ * sSide + outZ * pMid);
        sideBulk.rotation.y = rotY;
        g.add(sideBulk);
      }

      // ベンチ座面
      const benchP = foulOffset + dugDepth - 0.65;
      const bench = new THREE.Mesh(new THREE.BoxGeometry(dugLen - 0.8, 0.45, 0.55), dugoutBenchMat);
      bench.position.set(dirX * dugMid + outX * benchP, 0.35, dirZ * dugMid + outZ * benchP);
      bench.rotation.y = rotY;
      g.add(bench);

      // コンクリート屋根スラブ
      const roofP = foulOffset + dugDepth * 0.5 - 0.05;
      const dugRoof = new THREE.Mesh(new THREE.BoxGeometry(dugLen + 0.4, 0.22, dugDepth + 0.35), dugoutRoofMat);
      dugRoof.position.set(dirX * dugMid + outX * roofP, dugRoofY, dirZ * dugMid + outZ * roofP);
      dugRoof.rotation.y = rotY;
      g.add(dugRoof);
    } else {
      addSideWallSegment(startDist, endDist, sideWallH);
    }

    // C. 防球金網フェンス（学校グラウンドはポール際まで 5.55m 高、一般球場は内野 36m まで 3.45m 高）
    const netEndS = stadiumSpec.isSchoolGround ? endDist : Math.min(endDist, ground?.net?.reach ?? 36.0);
    const netTopY = stadiumSpec.isSchoolGround ? sideWallH + 4.2 : ground?.net?.top ?? 3.45;
    if (netEndS > startDist + 1.0) {
      // ダグアウト区間は屋根上（2.55m）から、それ以外は側壁上（1.35m）から金網を張る
      const addNetSpan = (s0: number, s1: number, y0: number, y1: number) => {
        const h = y1 - y0;
        if (s1 - s0 <= 0.2 || h <= 0.15) return;
        for (const { cx, cz, len, yaw } of wallPieces(s0, s1)) {
          const geo = new THREE.PlaneGeometry(len, h, look ? 1 : Math.max(4, Math.round(len / 2)), look ? 1 : 4);
          if (look) {
            const uv = geo.getAttribute('uv');
            for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * len) / NET_TILE_M, (uv.getY(i) * h) / NET_TILE_M);
          }
          const netMesh = new THREE.Mesh(geo, sideNetMat);
          netMesh.position.set(cx, (y0 + y1) * 0.5, cz);
          netMesh.rotation.y = yaw;
          g.add(netMesh);
        }
      };

      if (hasDugout && netEndS > dugoutStartS) {
        addNetSpan(startDist, dugoutStartS, sideWallH, netTopY);
        addNetSpan(dugoutStartS, Math.min(netEndS, dugoutEndS), 2.55, netTopY);
        if (netEndS > dugoutEndS) {
          addNetSpan(dugoutEndS, netEndS, sideWallH, netTopY);
        }
      } else {
        addNetSpan(startDist, netEndS, sideWallH, netTopY);
      }

      // 金網支柱
      for (let sp = startDist; sp <= netEndS + 0.05; sp += 5.5) {
        const clampedS = Math.min(netEndS, sp);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, netTopY, 6), postMat);
        const postP = foulWallAt(bm, sign, clampedS) + 0.06;
        post.position.set(dirX * clampedS + outX * postP, netTopY * 0.5, dirZ * clampedS + outZ * postP);
        g.add(post);
      }
    }

    // D. 一・三塁〜アルプス連続スタンド（学校グラウンドは芝生土手）
    if (look) continue;
    const { standGeo, backWallGeo } = createFoulSideGrandstandGeometry(stadiumSpec, bm, sign);
    g.add(new THREE.Mesh(standGeo, foulStandMat));
    g.add(new THREE.Mesh(backWallGeo, standExteriorMat));
  }

  if (look) {
    const around = buildStadiumSurroundings(stadiumSpec, look);
    g.userData.paintScoreboard = around.userData.paintScoreboard;
    g.add(around);
    return g;
  }

  // バックスクリーン / スコアボード（実寸センター位置 Z = -(center + 0.8)m に設置）
  const centerZ = -(stadiumSpec.center + 0.8);
  const boardH = 9.5;
  const boardCenterY = Math.max(fh + 5.2, 8.8);
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(28.0, boardH, 0.8),
    new THREE.MeshBasicMaterial({ color: 0x091e13 })
  );
  board.position.set(0, boardCenterY, centerZ);
  g.add(board);

  // バックスクリーン看板（現在の球場名＆実寸距離を反映）
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 640;
  signCanvas.height = 160;
  const sCtx = signCanvas.getContext('2d')!;
  sCtx.fillStyle = '#07170e';
  sCtx.fillRect(0, 0, 640, 160);
  sCtx.strokeStyle = '#e2e8f0';
  sCtx.lineWidth = 4;
  sCtx.strokeRect(8, 8, 624, 144);
  sCtx.fillStyle = '#f8fafc';
  const titleFontSize = stadiumSpec.name.length > 16 ? 26 : 34;
  sCtx.font = `bold ${titleFontSize}px sans-serif`;
  sCtx.textAlign = 'center';
  sCtx.textBaseline = 'middle';
  sCtx.fillText(stadiumSpec.name, 320, 56);
  sCtx.font = 'bold 26px monospace';
  sCtx.fillStyle = '#facc15';
  sCtx.fillText(
    `L ${Math.round(leftLen)}m    C ${Math.round(stadiumSpec.center)}m    R ${Math.round(rightLen)}m`,
    320,
    114
  );
  const signTex = new THREE.CanvasTexture(signCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(24.0, 6.0),
    new THREE.MeshBasicMaterial({ map: signTex })
  );
  signMesh.position.set(0, boardCenterY + 0.6, centerZ + 0.45);
  g.add(signMesh);

  return g;
}

// ===========================================================================
// 投球モーションの生体力学（バイオメカニクス）緩急イージング
// - 0.00 〜 0.46: ワインドアップ・足上げ〜頂点タメ（スムーズに立ち上がり、頂点でフワッと静止）
// - 0.46 〜 0.76: ヒップファーストの重心移動・前足ステップ（重力加速）
// - 0.76 〜 0.90: 前足着地〜胸の張り・腕の強烈なしなり（レイトコッキング）
// - 0.90 〜 1.00: 蓄積エネルギー爆発！一瞬で前方へ腕を振り抜く超加速リリース！
// ===========================================================================

/** リアル投球緩急の有効化フラグ（NG時に即座に旧線形動作へ戻せる安全弁） */
export let isRealisticPitchEasingActive = true;

export function setRealisticPitchEasing(enabled: boolean): void {
  isRealisticPitchEasingActive = enabled;
}

/** 試合画面のカメラモードと、その中の選択 */
export let currentInPlayCameraStyle: InPlayCameraStyle = 'TV_BROADCAST';
export let currentFirstPersonRole: FirstPersonRole = 'BATTER';
export let currentSpectatorSeat: SpectatorSeat = 'BACKNET';

export function setCameraSettings(next: {
  style?: InPlayCameraStyle;
  firstPersonRole?: FirstPersonRole;
  spectatorSeat?: SpectatorSeat;
}): void {
  if (next.style) currentInPlayCameraStyle = next.style;
  if (next.firstPersonRole) currentFirstPersonRole = next.firstPersonRole;
  if (next.spectatorSeat) currentSpectatorSeat = next.spectatorSeat;
}

/** フォームプレビュー用（0〜1 で構えから守備姿勢まで） */
export function calcFullPitchSequencePhase(p: number): number {
  return pitcherPhaseAtMs(p * PITCH_TOTAL_MS);
}

/**
 * 3D試合ビューの初期化
 */
export function initMatch3D(
  container: HTMLElement,
  stadiumSpec: StadiumSpec,
  capColorA: string = '#1e3a8a',
  capColorB: string = '#dc2626',
): Match3DScene {
  const width = container.clientWidth || 1376;
  const height = container.clientHeight || 768;

  const scene = new THREE.Scene();
  // 鮮やかな真夏のスタジアムの青空
  scene.background = new THREE.Color(0x6ba4d9);

  // TV中継センター超望遠レンズ画角（koshien_pitch_final.jpg 完全準拠: FOV 18.5°）
  const camera = new THREE.PerspectiveCamera(18.5, width / height, 0.5, 700);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, window.innerHeight < 550 ? 1.35 : 2));
  renderer.shadowMap.enabled = true;
  // ガンマ補正・sRGB色空間・フィルム調トーンマッピング（黒潰れを解消し鮮やかな日光を再現）
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  container.appendChild(renderer.domElement);

  // 1. 球場フィールド（緑の芝生ターフ ＆ 明るい土 ＆ マウンド ＆ ファウルライン白線）
  let currentStadiumSpec: StadiumSpec = stadiumSpec;
  scene.add(buildSky());
  let fieldGroup = buildBaseballField(currentStadiumSpec);
  scene.add(fieldGroup);
  let scoreboardData: ScoreboardData | null = null;
  let scoreboardKey = '';
  function setScoreboard(data: ScoreboardData) {
    const key = JSON.stringify(data);
    if (key === scoreboardKey) return;
    scoreboardKey = key;
    scoreboardData = data;
    (fieldGroup.userData.paintScoreboard as ScoreboardPainter | undefined)?.(data);
  }

  // 2. バックネット裏の超巨大すり鉢状スタンド ＆ 球場銘板
  let grandstand = buildBackstopGrandstand(currentStadiumSpec);
  scene.add(grandstand);

  // 3. ライティング（真夏の強烈な太陽光 ＆ スカイライト環境光）
  const sunLight = new THREE.DirectionalLight(0xfff7e8, 2.5);
  sunLight.position.set(-20, 52, -26);
  scene.add(sunLight);

  const hemiLight = new THREE.HemisphereLight(0x90caf9, 0x4a3f36, 1.25);
  scene.add(hemiLight);

  const ambientLight = new THREE.AmbientLight(0xffffff, 0.45);
  scene.add(ambientLight);

  const capA = parseInt(capColorA.replace('#', '0x'), 16) || 0x1e3a8a;
  const capB = parseInt(capColorB.replace('#', '0x'), 16) || 0xdc2626;

  // 4. 投手（案B：3D骨格ボーン ＋ セルアニメ調トゥーンシェーダー連続11コマエンジン）
  const pitcher = createAnimatedPitcher({
    capColor: capA,
    shirtColor: 0xf8fafc,
    pantsColor: 0xf8fafc,
    undershirtColor: capA,
    jerseyNumber: 1,
    throws: 'R',
    pitchingForm: 'OVERHAND_HIGH',
    uniformPattern: 'ACCENT_LINE',
    accentColor: capA,
  });
  // マウンド頂上プレート位置 (y = 0.25m, z = -MOUND_DISTANCE)
  // 3D骨格モデルでは +Z がホーム方向、-Z（背面）がセンターカメラ方向のため rotation.y = 0
  pitcher.group.position.set(0.12, 0.25, -MOUND_DISTANCE);
  pitcher.group.rotation.y = 0;
  scene.add(pitcher.group);

  // 5. 打者（ChatGPT pose_data_v6.json 骨格準拠 3Dセルアニメ調打者）
  const batter = createAnimatedBatter({
    capColor: capB,
    shirtColor: 0xf8fafc,
    pantsColor: 0xf8fafc,
    undershirtColor: capB,
    jerseyNumber: 4,
  });
  // 右打席（x = -0.92, z = 0.18）に配置。左肩を投手（-Z）に向けて自然に構えるため rotation.y = 0
  batter.group.position.set(-0.92, 0.02, 0.18);
  batter.group.rotation.y = 0;
  scene.add(batter.group);

  // 6. 捕手人形（ホーム後方でしゃがむ）
  const catcherMesh = createRealisticOfficial('CATCHER', {
    capColor: capA,
    shirtColor: 0xf8fafc,
    pantsColor: 0xf8fafc,
    undershirtColor: capA,
    jerseyNumber: 2,
  });
  catcherMesh.position.set(0.05, 0.02, 1.22);
  catcherMesh.rotation.y = Math.PI; // カメラ（-Z）に正対
  scene.add(catcherMesh);

  // 7. 球審人形（捕手後方）
  const umpireMesh = createRealisticOfficial('UMPIRE', {
    capColor: 0x1e293b,
    shirtColor: 0x1e293b,
    pantsColor: 0x334155,
  });
  umpireMesh.position.set(-0.16, 0.02, 1.95);
  umpireMesh.rotation.y = Math.PI; // カメラ（-Z）に正対
  umpireMesh.userData.setPose?.('STAND'); // 初期は直立立ち姿勢
  scene.add(umpireMesh);
  const UMPIRE_RUN = { vMax: 5.6, tau: 0.5, tReact: 0, effectiveFirstBaseDist: 27.431 };

  // 塁審（一塁・二塁・三塁）。umpires[0] は球審
  interface UmpireActor {
    group: THREE.Group;
    home: { x: number; z: number };
    tl: RunnerTimeline | null;
    clock: number;
  }
  const umpires: THREE.Group[] = [umpireMesh];
  const umpireActors: UmpireActor[] = [{ group: umpireMesh, home: { x: -0.16, z: 1.95 }, tl: null, clock: 0 }];
  const UMP_DIAG = BASE_DISTANCE / Math.SQRT2;
  for (const home of [
    { x: UMP_DIAG + 3.9, z: -(UMP_DIAG + 2.4) },
    { x: 4.4, z: -(UMP_DIAG * 2 + 3.8) },
    { x: -(UMP_DIAG + 3.9), z: -(UMP_DIAG + 2.4) },
  ]) {
    const u = createRealisticOfficial('BASE_UMPIRE', { capColor: 0x1e293b, shirtColor: 0x7fb2dd, pantsColor: 0x475569 });
    u.position.set(home.x, 0.02, home.z);
    u.rotation.y = Math.atan2(-home.x, -home.z);
    u.visible = false;
    scene.add(u);
    umpires.push(u);
    umpireActors.push({ group: u, home, tl: null, clock: 0 });
  }

  function resetUmpires() {
    umpireActors.forEach((u, i) => {
      u.tl = null;
      u.group.position.set(u.home.x, 0.02, u.home.z);
      u.group.rotation.set(0, i === 0 ? Math.PI : Math.atan2(-u.home.x, -u.home.z), 0);
      if (i > 0) u.group.userData.resetPose?.();
      u.group.userData.setPose?.(i === 0 ? 'STAND' : 'SET');
    });
  }

  /** 打球が飛んだ瞬間に、4人の審判を判定しやすい位置へ動かす */
  function sendUmpiresToPlay(p: {
    ballX: number;
    ballZ: number;
    isAirBall: boolean;
    hasHomePlay: boolean;
    playBases: number[];
    delaySec: number;
  }) {
    const deep = Math.hypot(p.ballX, p.ballZ) > 48;
    const chaser = !p.isAirBall || !deep ? 0 : p.ballX > 22 ? 1 : p.ballX < -22 ? 3 : 2;
    const goals: Array<{ x: number; z: number }> = [
      // 球審：打者走者と捕手の邪魔にならない横へ出る
      p.hasHomePlay ? { x: -3.1, z: 1.3 } : { x: -1.9, z: 1.2 },
      { x: UMP_DIAG - 0.9, z: -(UMP_DIAG + 4.6) },
      { x: 3.4, z: -(UMP_DIAG * 2 - 3.4) },
      p.playBases.includes(3) ? { x: -(UMP_DIAG + 3.0), z: -(UMP_DIAG - 1.2) } : { x: -(UMP_DIAG + 1.6), z: -(UMP_DIAG + 2.8) },
    ];
    umpireActors.forEach((u, i) => {
      const from = { x: u.group.position.x, z: u.group.position.z };
      let goal = goals[i];
      if (chaser === i) {
        // 外野フライを追って、打球の方へ走り出る
        const dx = p.ballX - from.x;
        const dz = p.ballZ - from.z;
        const d = Math.hypot(dx, dz) || 1;
        const run = Math.min(15, d * 0.4);
        goal = { x: from.x + (dx / d) * run, z: from.z + (dz / d) * run };
      }
      const tl = new RunnerTimeline();
      tl.hold(p.delaySec + 0.22 + i * 0.05, from, -from.x, -from.z || -1, 'STAND');
      const path = linePath(from, goal);
      if (path.length > 0.3) tl.run(path, { ...UMPIRE_RUN, vMax: i === 0 ? 3.2 : 5.6 }, 'STOP');
      tl.hold(60, goal, -goal.x, -goal.z || -1, 'STAND');
      u.tl = tl;
      u.clock = 0;
    });
  }

  function updateUmpires(dtSec: number) {
    for (const u of umpireActors) {
      let speed = 0;
      if (u.tl) {
        u.clock += dtSec;
        const s = u.tl.sample(u.clock);
        speed = s.speedMps;
        u.group.position.set(s.x, 0.02, s.z);
        // 止まっている間はボールへ正対する
        const yaw = speed > 0.6 ? Math.atan2(s.dirX, s.dirZ) : Math.atan2(ball.position.x - s.x, ball.position.z - s.z);
        const cur = u.group.rotation.y;
        const diff = Math.atan2(Math.sin(yaw - cur), Math.cos(yaw - cur));
        u.group.rotation.y = cur + diff * (1 - Math.exp(-dtSec * 8));
        const pose = u.group.userData.getPose?.() as UmpirePose | undefined;
        if (pose === 'STAND' || pose === 'SET' || pose === 'RUN' || pose === 'CROUCH') {
          u.group.userData.setPose?.(speed > 0.6 ? 'RUN' : 'SET');
        }
      }
      u.group.userData.update?.(dtSec, speed);
    }
  }

  // 7.5. 守備陣形フィールド野手（1B, 2B, SS, 3B, LF, CF, RF）
  // カメラ正対リボンメッシュ生成（GPU線幅制限に影響されない高輝度トレーサー帯）
  function updateRibbonGeometry(
    geo: THREE.BufferGeometry,
    points: THREE.Vector3[],
    width: number,
    cameraPos: THREE.Vector3,
    taperTail = false
  ): void {
    if (points.length < 2) {
      geo.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
      geo.setIndex([]);
      return;
    }
    const vertices: number[] = [];
    const baseHalfW = width * 0.5;
    const forward = new THREE.Vector3();
    const toCam = new THREE.Vector3();
    const side = new THREE.Vector3();
    const n = points.length;

    for (let i = 0; i < n; i++) {
      const p = points[i];
      if (i < n - 1) {
        forward.subVectors(points[i + 1], p);
      } else {
        forward.subVectors(p, points[i - 1]);
      }
      if (forward.lengthSq() > 1e-8) forward.normalize();
      else forward.set(0, 0, -1);

      toCam.subVectors(cameraPos, p);
      if (toCam.lengthSq() > 1e-8) toCam.normalize();
      else toCam.set(0, 1, 0);

      side.crossVectors(forward, toCam);
      if (side.lengthSq() > 1e-8) side.normalize();
      else side.set(1, 0, 0);

      const tNorm = n > 1 ? i / (n - 1) : 1;
      const taperScale = taperTail ? 0.08 + 0.92 * Math.pow(tNorm, 0.85) : 1.0;
      side.multiplyScalar(baseHalfW * taperScale);

      vertices.push(p.x - side.x, p.y - side.y, p.z - side.z);
      vertices.push(p.x + side.x, p.y + side.y, p.z + side.z);
    }

    const indices: number[] = [];
    for (let i = 0; i < points.length - 1; i++) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }

    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.setIndex(indices);
  }

  function trimPolylineTail(points: THREE.Vector3[], maxLenM: number): THREE.Vector3[] {
    if (points.length < 2 || maxLenM <= 0.12) return [];
    const reversed: THREE.Vector3[] = [points[points.length - 1].clone()];
    let accum = 0;
    for (let i = points.length - 2; i >= 0; i--) {
      const a = points[i + 1];
      const b = points[i];
      const seg = a.distanceTo(b);
      if (seg < 1e-5) continue;
      if (accum + seg >= maxLenM) {
        const frac = Math.max(0, Math.min(1, (maxLenM - accum) / seg));
        reversed.push(new THREE.Vector3().lerpVectors(a, b, frac));
        break;
      }
      reversed.push(b.clone());
      accum += seg;
    }
    if (reversed.length < 2) return [];
    reversed.reverse();
    return reversed;
  }

  const BASE_DIAG = BASE_DISTANCE / Math.SQRT2;
  interface FielderEntity {
    rig: AnimatedFielder3D;
    group: THREE.Group;
    initialPos: THREE.Vector3;
    initialRotY: number;
    role: string;
  }
  const fielderAssetPool = createFielderAssetPool({
    capColor: capA,
    shirtColor: 0xf8fafc,
    pantsColor: 0xf8fafc,
    undershirtColor: capA,
    accentColor: capA,
    uniformPattern: 'ACCENT_LINE',
  });
  const fielders: FielderEntity[] = [];
  let currentDefenseShift: DefenseShift = 'NORMAL';

  function computeFielderDefaultPositions(
    spec: StadiumSpec,
    shift: DefenseShift = currentDefenseShift
  ): Record<string, [number, number, number]> {
    return computeDefenseAlignmentPositions(spec, shift);
  }
  const initialFieldPositions = computeFielderDefaultPositions(currentStadiumSpec);
  const fielderRoles = ['1B', '2B', 'SS', '3B', 'LF', 'CF', 'RF'];
  for (const role of fielderRoles) {
    const pos = initialFieldPositions[role];
    const fRig = fielderAssetPool.createFielder(role);
    const fMesh = fRig.group;
    const initRotY = Math.atan2(-pos[0], -pos[2]); // 本塁方向へ正対
    fMesh.position.set(pos[0], pos[1], pos[2]);
    fMesh.rotation.set(0, initRotY, 0);
    fMesh.visible = false; // 投球時は非表示、打球画面で出現
    scene.add(fMesh);
    fielders.push({
      rig: fRig,
      group: fMesh,
      initialPos: new THREE.Vector3(...pos),
      initialRotY: initRotY,
      role,
    });
  }
  // インプレー走行・バックアップ・本塁指示用の3D捕手リグ（投球時は非表示、打球画面でしゃがみ捕手と切替）
  const inPlayCatcher = fielderAssetPool.createFielder('C');
  inPlayCatcher.group.position.set(0.05, 0.02, 1.22);
  inPlayCatcher.group.rotation.set(0, Math.PI, 0);
  inPlayCatcher.group.visible = false;
  scene.add(inPlayCatcher.group);

  // 出塁済みランナー（一塁・二塁・三塁）の3D人形（攻撃側チームユニフォームで常駐表示）
  let currentBaseRunners: { b1: boolean; b2: boolean; b3: boolean } = {
    b1: false,
    b2: false,
    b3: false,
  };
  const createBaseRunner = (jerseyNumber: number): AnimatedBatter3D => {
    const rig = createAnimatedBatter({
      capColor: capB, shirtColor: 0xf8fafc, pantsColor: 0xf8fafc, undershirtColor: capB, jerseyNumber,
    });
    rig.setBatVisible(false);
    rig.group.visible = false;
    scene.add(rig.group);
    return rig;
  };
  const baseRunners: Record<'b1' | 'b2' | 'b3', AnimatedBatter3D> = {
    b1: createBaseRunner(6),
    b2: createBaseRunner(8),
    b3: createBaseRunner(9),
  };

  function syncBaseRunnersToLeadPositions() {
    const hideForPreview = currentCameraMode === 'RUNNER_SIDE_VIEW';
    for (const b of [1, 2, 3] as const) {
      const r = baseRunners[`b${b}`];
      const lead = LEAD_POINTS[b];
      r.group.position.set(lead.x, 0.02, lead.z);
      r.group.rotation.set(0, Math.atan2(-lead.x, -lead.z), 0);
      r.setRunnerMotion({ posture: 'LEAD', cycleRad: 0, speedMps: 0, dtSec: 0 });
      r.group.visible = !hideForPreview && currentBaseRunners[`b${b}`];
    }
  }

  function setBaseRunners(bases: { b1: boolean; b2: boolean; b3: boolean }) {
    currentBaseRunners = {
      b1: Boolean(bases.b1),
      b2: Boolean(bases.b2),
      b3: Boolean(bases.b3),
    };
    syncBaseRunnersToLeadPositions();
  }

  function updateFielderDefaultPositions(spec: StadiumSpec, shift: DefenseShift = currentDefenseShift) {
    const nextPos = computeFielderDefaultPositions(spec, shift);
    for (const f of fielders) {
      const p = nextPos[f.role];
      if (p) {
        f.initialPos.set(p[0], p[1], p[2]);
        f.initialRotY = Math.atan2(-p[0], -p[2]);
        f.group.position.copy(f.initialPos);
        f.group.rotation.set(0, f.initialRotY, 0);
      }
    }
  }

  function setDefenseShift(shift: DefenseShift) {
    if (currentDefenseShift === shift) return;
    currentDefenseShift = shift;
    updateFielderDefaultPositions(currentStadiumSpec, shift);
  }

  // 7.8. 打球弾道トレーサー（カメラ正対リボンメッシュ：外側ネオングロー ＋ 内側ホワイトコア）
  const tracerPoints: THREE.Vector3[] = [];
  const tracerRibbonGeo = new THREE.BufferGeometry();
  const tracerRibbonMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff, // 鮮烈シアンネオン（フェア時）
    transparent: true,
    opacity: 0.90,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const tracerRibbonMesh = new THREE.Mesh(tracerRibbonGeo, tracerRibbonMat);
  tracerRibbonMesh.frustumCulled = false;
  tracerRibbonMesh.visible = false;
  scene.add(tracerRibbonMesh);

  const tracerCoreRibbonGeo = new THREE.BufferGeometry();
  const tracerCoreRibbonMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, // コア純白
    transparent: true,
    opacity: 1.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const tracerCoreRibbonMesh = new THREE.Mesh(tracerCoreRibbonGeo, tracerCoreRibbonMat);
  tracerCoreRibbonMesh.frustumCulled = false;
  tracerCoreRibbonMesh.visible = false;
  scene.add(tracerCoreRibbonMesh);

  // 7.9. 内野送球トレーサー（守備→一塁への送球シアン軌道）
  const throwTracerPoints: THREE.Vector3[] = [];
  const throwTracerGeo = new THREE.BufferGeometry();
  const throwTracerMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const throwTracerMesh = new THREE.Mesh(throwTracerGeo, throwTracerMat);
  throwTracerMesh.frustumCulled = false;
  throwTracerMesh.visible = false;
  scene.add(throwTracerMesh);

  const throwCoreGeo = new THREE.BufferGeometry();
  const throwCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const throwCoreMesh = new THREE.Mesh(throwCoreGeo, throwCoreMat);
  throwCoreMesh.frustumCulled = false;
  throwCoreMesh.visible = false;
  scene.add(throwCoreMesh);

  // 7.10. ドロップバット（インパクト直後にバッターボックス付近に落とす金属バット）
  const droppedBatGroup = new THREE.Group();
  {
    const dBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.034, 0.018, 0.58, 16),
      new THREE.MeshLambertMaterial({ color: 0xf59e0b })
    );
    dBarrel.position.y = 0.48;
    const dGrip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.017, 0.017, 0.28, 12),
      new THREE.MeshLambertMaterial({ color: 0xf8fafc })
    );
    dGrip.position.y = 0.14;
    const dKnob = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.028, 12),
      new THREE.MeshLambertMaterial({ color: 0xf59e0b })
    );
    droppedBatGroup.add(dBarrel, dGrip, dKnob);
  }
  droppedBatGroup.visible = false;
  scene.add(droppedBatGroup);

  // 7.11. 土煙パーティクルプール（走塁スパイク＆スライディングの砂塵）
  interface DirtPuff {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    bornAt: number;
    lifeMs: number;
    scale: number;
    vx: number;
    vz: number;
    active: boolean;
  }
  const dirtPuffs: DirtPuff[] = [];
  const dirtPuffGeo = new THREE.SphereGeometry(0.34, 10, 8);
  for (let i = 0; i < 64; i++) {
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xd6b88d,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const pMesh = new THREE.Mesh(dirtPuffGeo, pMat);
    pMesh.visible = false;
    scene.add(pMesh);
    dirtPuffs.push({ mesh: pMesh, mat: pMat, bornAt: 0, lifeMs: 520, scale: 1, vx: 0, vz: 0, active: false });
  }
  let dirtPuffCursor = 0;
  function spawnDirtPuff(x: number, z: number, now: number, scale = 1.0) {
    const p = dirtPuffs[dirtPuffCursor];
    dirtPuffCursor = (dirtPuffCursor + 1) % dirtPuffs.length;
    p.active = true;
    p.bornAt = now;
    // 大きな土煙（滑り込みなど）ほど長く漂う
    p.lifeMs = scale > 0.8 ? 1250 : 480;
    p.scale = scale;
    p.vx = (Math.random() - 0.5) * 0.8;
    p.vz = (Math.random() - 0.5) * 0.8;
    p.mesh.position.set(x + (Math.random() - 0.5) * 0.25, 0.14, z + (Math.random() - 0.5) * 0.25);
    p.mesh.scale.set(0.6 * scale, 0.4 * scale, 0.6 * scale);
    p.mat.opacity = scale > 0.8 ? 0.4 : 0.34;
    p.mesh.visible = true;
  }
  function updateDirtPuffs(now: number) {
    for (const p of dirtPuffs) {
      if (!p.active) continue;
      const age = now - p.bornAt;
      if (age >= p.lifeMs) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const k = age / p.lifeMs;
      p.mesh.position.x += p.vx * 0.016;
      p.mesh.position.y = 0.1 + k * 0.45 * p.scale;
      p.mesh.position.z += p.vz * 0.016;
      const s = (0.5 + Math.sqrt(k) * 1.6) * p.scale;
      p.mesh.scale.set(s, s * 0.68, s);
      p.mat.opacity = (p.scale > 0.8 ? 0.4 : 0.34) * (1 - k) * (1 - k);
    }
  }
  function clearDirtPuffs() {
    for (const p of dirtPuffs) {
      p.active = false;
      p.mesh.visible = false;
    }
  }

  /** 土の上を走っているか（土煙を出す範囲） */
  const isOnInfieldDirt = (x: number, z: number) => isOnDirt(currentStadiumSpec, x, z);

  // 打球着地予測マーカー（ネオンリング）
  const ringGeo = new THREE.RingGeometry(0.7, 0.95, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const landingMarker = new THREE.Mesh(ringGeo, ringMat);
  landingMarker.rotation.x = -Math.PI / 2;
  landingMarker.position.y = 0.04;
  landingMarker.visible = false;
  scene.add(landingMarker);

  // 打球の地面投射シャドウ・マーカー
  const shadowGeo = new THREE.CircleGeometry(0.55, 24);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ballGroundShadow = new THREE.Mesh(shadowGeo, shadowMat);
  ballGroundShadow.rotation.x = -Math.PI / 2;
  ballGroundShadow.position.y = 0.035;
  ballGroundShadow.visible = false;
  scene.add(ballGroundShadow);

  // 8. 投球ボール（硬式野球公認球サイズ：半径0.0375m＝直径7.5cm、打球画面では視認性向上のためスケール拡大）
  const ballGeo = new THREE.SphereGeometry(0.0375, 16, 16);
  const seamCanvas = document.createElement('canvas');
  seamCanvas.width = 256;
  seamCanvas.height = 128;
  {
    const c = seamCanvas.getContext('2d')!;
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 256, 128);
    c.strokeStyle = '#c8322b';
    c.lineWidth = 5;
    for (const sign of [1, -1]) {
      c.beginPath();
      for (let x = 0; x <= 256; x += 4) {
        const y = 64 + sign * (30 + 16 * Math.cos((x / 256) * Math.PI * 4 + (sign > 0 ? 0 : Math.PI)));
        if (x === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.stroke();
    }
  }
  const ballMat = new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(seamCanvas), emissive: 0x333333 });
  const ball = new THREE.Mesh(ballGeo, ballMat);
  ball.position.set(0.18, 1.82, -MOUND_DISTANCE + 1.2);
  ball.visible = false;
  scene.add(ball);

  // -------------------------------------------------------------
  // カメラ視点制御（TV中継センター背面 / 三塁側真横 / 本塁側斜め正面）
  // -------------------------------------------------------------
  let currentCameraMode: CameraViewMode = 'PITCH_VIEW';
  let cameraTarget = new THREE.Vector3(0.35, 0.95, 0.2);
  camera.position.set(-1.85, 3.38, -33.2);
  camera.lookAt(cameraTarget);

  // 観客席：席と画角は固定で、首だけ振って打球を追う
  let seatView: CameraPlacement | null = null;
  let seatGaze: { yaw: number; pitch: number } | null = null;
  let freeCamera: THREE.PerspectiveCamera | null = null;

  function updateSpectator(dtSec: number) {
    if (currentInPlayCameraStyle !== 'SPECTATOR' || !seatView || !isGameViewMode()) {
      seatGaze = null;
      return;
    }
    const want = spectatorGaze(seatView, currentCameraMode === 'IN_PLAY_WIDE' && ball.visible ? ball.position : null);
    seatGaze = seatGaze
      ? {
          yaw: approachAngle(seatGaze.yaw, want.yaw, 4.5, dtSec),
          pitch: approachAngle(seatGaze.pitch, want.pitch, 4.5, dtSec),
        }
      : want;
    const cp = Math.cos(seatGaze.pitch);
    cameraTarget.set(
      seatView.pos.x + Math.sin(seatGaze.yaw) * cp * 10,
      seatView.pos.y + Math.sin(seatGaze.pitch) * 10,
      seatView.pos.z + Math.cos(seatGaze.yaw) * cp * 10,
    );
  }

  function placeCamera(p: CameraPlacement, near = 0.5) {
    camera.near = near;
    camera.fov = p.fov;
    camera.position.set(p.pos.x, p.pos.y, p.pos.z);
    cameraTarget = new THREE.Vector3(p.lookAt.x, p.lookAt.y, p.lookAt.z);
  }

  function setCameraMode(mode: CameraViewMode) {
    currentCameraMode = mode;
    camera.near = 0.5;
    const isGameView = mode === 'PITCH_VIEW' || mode === 'IN_PLAY_WIDE';
    if (isGameView && currentInPlayCameraStyle === 'SPECTATOR') {
      seatView = spectatorPlacement(currentStadiumSpec, currentSpectatorSeat, camera.aspect);
      placeCamera(seatView);
      pitcher.setViewAngle?.('PITCH_VIEW');
    } else if (mode === 'PITCH_VIEW' && currentInPlayCameraStyle === 'TV_BROADCAST') {
      placeCamera(tvPitchPlacement(currentStadiumSpec), 4);
      pitcher.setViewAngle?.('PITCH_VIEW');
    } else if (mode === 'PITCH_VIEW') {
      // koshien_pitch_final.jpg: バックスクリーン横センターからの超望遠画角
      camera.fov = 18.5;
      camera.position.set(-1.85, 3.38, -33.2);
      cameraTarget = new THREE.Vector3(0.35, 0.95, 0.2);
      pitcher.setViewAngle?.('PITCH_VIEW');
    } else if (mode === 'SIDE_3B_VIEW') {
      // 連続写真比較用（今井投手・大勢投手・サイドスロー高校野球の三塁側真横アングル）
      camera.fov = 22;
      camera.position.set(-5.35, 1.32, -MOUND_DISTANCE + 0.52);
      cameraTarget = new THREE.Vector3(0.12, 1.12, -MOUND_DISTANCE + 0.52);
      pitcher.setViewAngle?.('SIDE_3B_VIEW');
    } else if (mode === 'FRONT_SUB_VIEW') {
      // アンダースロー連続写真比較用（ホーム・三塁側斜め前方からマウンドを見るアングル）
      camera.fov = 22;
      camera.position.set(-2.35, 1.05, -MOUND_DISTANCE + 4.85);
      cameraTarget = new THREE.Vector3(0.12, 0.98, -MOUND_DISTANCE + 0.55);
      pitcher.setViewAngle?.('FRONT_SUB_VIEW');
    } else if (mode === 'IN_PLAY_WIDE') {
      // infield_wide_tracking.jpg: バックネット裏スタンド上段からのハイアングル内野〜実寸外野全景俯瞰
      const backstopZ = Math.min(17.5, resolveBackstopRadius(currentStadiumSpec) - 0.85);
      camera.fov = 43;
      camera.position.set(0, 14.5, backstopZ);
      cameraTarget = new THREE.Vector3(0, 0.8, -21.0);
      pitcher.setViewAngle?.('PITCH_VIEW');
    } else if (mode === 'INFIELD_CLOSEUP') {
      // infield_ground_closeup.jpg: ショートの足元ローアングル至近距離クローズアップ
      camera.fov = 22;
      camera.position.set(4.2, 1.15, -13.5);
      cameraTarget = new THREE.Vector3(7.2, 0.45, -18.2);
      pitcher.setViewAngle?.('PITCH_VIEW');
    } else if (mode === 'FIRST_BASE_CRUCIAL') {
      // 一塁側ファウルグラウンド寄りのダイナミッククローズアップ（重要場面専用）
      camera.fov = 28;
      camera.position.set(BASE_DIAG + 5.6, 2.25, -BASE_DIAG + 6.4);
      cameraTarget = new THREE.Vector3(BASE_DIAG - 1.2, 1.05, -BASE_DIAG - 0.5);
      pitcher.setViewAngle?.('PITCH_VIEW');
    } else if (mode === 'RUNNER_SIDE_VIEW') {
      camera.fov = 26;
      camera.position.set(0, 1.05, 0.4);
      cameraTarget = new THREE.Vector3(0, 0.90, -4.5);
      pitcher.setViewAngle?.('PITCH_VIEW');
    } else if (mode === 'BATTER_FOCUS_VIEW') {
      // 打者アニメーション検証用：打者の表情・ヘルメット・バット軌道を斜め前方至近距離から迫力観察
      camera.fov = 30;
      if (currentBatterHandedness === 'R') {
        camera.position.set(0.35, 1.35, -2.1);
        cameraTarget = new THREE.Vector3(-0.92, 1.15, 0.18);
      } else {
        camera.position.set(-0.35, 1.35, -2.1);
        cameraTarget = new THREE.Vector3(0.92, 1.15, 0.18);
      }
      pitcher.setViewAngle?.('PITCH_VIEW');
    } else if (mode === 'BATTER_SIDE_VIEW') {
      // 打者真横（オープンスタンス側）からのスイングプレーン全体観察
      camera.fov = 32;
      if (currentBatterHandedness === 'R') {
        camera.position.set(1.4, 1.20, 0.20);
        cameraTarget = new THREE.Vector3(-0.92, 1.05, 0.18);
      } else {
        camera.position.set(-1.4, 1.20, 0.20);
        cameraTarget = new THREE.Vector3(0.92, 1.05, 0.18);
      }
      pitcher.setViewAngle?.('PITCH_VIEW');
    }
    camera.updateProjectionMatrix();
    camera.lookAt(cameraTarget);

    const showFielders =
      mode === 'IN_PLAY_WIDE' ||
      mode === 'INFIELD_CLOSEUP' ||
      mode === 'FIRST_BASE_CRUCIAL';
    // マウンド背後から撮るダイナミックの投球画面だけは、手前に入る野手を出さない
    const showWholeField = showFielders || (mode === 'PITCH_VIEW' && currentInPlayCameraStyle !== 'DYNAMIC');
    for (const f of fielders) {
      f.group.visible = showWholeField;
    }
    inPlayCatcher.group.visible = showFielders;
    const hideActorsForRunPreview = mode === 'RUNNER_SIDE_VIEW';
    pitcher.group.visible = !hideActorsForRunPreview;
    catcherMesh.visible = !hideActorsForRunPreview && !showFielders;
    umpireMesh.visible = !hideActorsForRunPreview;
    for (const u of umpires.slice(1)) u.visible = showWholeField;
    for (const key of ['b1', 'b2', 'b3'] as const) {
      baseRunners[key].group.visible = !hideActorsForRunPreview && currentBaseRunners[key];
    }
  }

  function getCameraMode(): CameraViewMode {
    return currentCameraMode;
  }

  function isGameViewMode(): boolean {
    return currentCameraMode === 'PITCH_VIEW' || currentCameraMode === 'IN_PLAY_WIDE';
  }

  function refreshCameraView() {
    if (currentInPlayCameraStyle !== 'TV_BROADCAST') endBatterIntro();
    gazeReady = false;
    seatGaze = null;
    if (isGameViewMode()) setCameraMode(currentCameraMode);
  }

  // 球は、引いた画でも見失わない最小限の大きさにだけ拡大する
  function scaleBallForView() {
    const viewH = 2 * camera.position.distanceTo(ball.position) * Math.tan((camera.fov * Math.PI) / 360);
    // 一人称は空だけが背景になることが多いので、少し大きめに見せる
    const [ratio, max] = currentInPlayCameraStyle === 'FIRST_PERSON' ? [0.0042, 5] : [0.0027, 3];
    ball.scale.setScalar(THREE.MathUtils.clamp((viewH * ratio) / 0.0375, 1, max));
  }

  // 投球画面にも守備や走者が写るモードで、待っている間の自然な動き
  //（IDLE＝間合い、ALERT＝投球動作中の構え、PLAY＝打球の再生側が動かす）
  let fieldState: 'IDLE' | 'ALERT' | 'PLAY' = 'IDLE';
  let idleClock = 0;
  function updateWaitingActors(dtSec: number) {
    if (fieldState === 'PLAY' || currentCameraMode !== 'PITCH_VIEW' || currentInPlayCameraStyle === 'DYNAMIC') return;
    idleClock += dtSec;
    fielders.forEach((f, i) => {
      f.rig.setMotion({ mode: fieldState === 'ALERT' ? 'READY' : 'RELAX', cycleRad: idleClock * 1.9 + i * 1.3, dtSec });
    });
    for (const b of [1, 2, 3] as const) {
      if (!currentBaseRunners[`b${b}`]) continue;
      baseRunners[`b${b}`].setRunnerMotion({ posture: 'LEAD', cycleRad: idleClock * 3 + b, speedMps: 0, dtSec });
    }
  }

  // -------------------------------------------------------------
  // 打者アップ（TV中継で打者が替わったとき）
  // -------------------------------------------------------------
  let introSec: number | null = null;
  let introEnd: (() => void) | null = null;
  const introHead = new THREE.Vector3();

  function playBatterIntro(onEnd: () => void) {
    endBatterIntro();
    batter.setPhase(0);
    scene.updateMatrixWorld(true);
    batter.headGroup.getWorldPosition(introHead);
    introSec = 0;
    introEnd = onEnd;
  }

  function endBatterIntro() {
    if (introSec === null) return;
    introSec = null;
    batter.setPhase(0);
    if (isGameViewMode()) setCameraMode(currentCameraMode);
    const cb = introEnd;
    introEnd = null;
    cb?.();
  }

  function updateBatterIntro(dtSec: number) {
    if (introSec === null) return;
    introSec += dtSec;
    if (introSec >= BATTER_INTRO_SEC) {
      endBatterIntro();
      return;
    }
    // 構えたまま、ゆっくり体を揺すって間合いを取る
    batter.setPhase(0.035 * (1 - Math.cos((introSec / 1.7) * Math.PI * 2)) * 0.5);
    placeCamera(batterCloseUpPlacement(introHead, currentBatterHandedness, introSec / BATTER_INTRO_SEC));
    camera.updateProjectionMatrix();
  }

  // -------------------------------------------------------------
  // 一人称：選んだ人の目の位置から、その人が見るはずの方向を見る
  // -------------------------------------------------------------
  let gazeReady = false;
  let gazeYaw = 0;
  let gazePitch = 0;
  let hiddenHead: THREE.Object3D | null = null;
  const eye = new THREE.Vector3();
  const rawEye = new THREE.Vector3();
  const prevRawEye = new THREE.Vector3();
  const bodyVel = new THREE.Vector3();
  const gazeTarget = new THREE.Vector3();

  function firstPersonActor(): { role: FirstPersonRole; body: THREE.Object3D; head: THREE.Object3D } {
    const role = currentFirstPersonRole;
    const official = (g: THREE.Group) => ({ role, body: g, head: g.userData.head as THREE.Object3D });
    if (role === 'RUNNER') {
      const lead = (['b3', 'b2', 'b1'] as const).find((b) => currentBaseRunners[b]);
      if (lead) return { role, body: baseRunners[lead].group, head: baseRunners[lead].headGroup };
    } else if (role === 'P') {
      if (pitcher.rigBones) return { role, body: pitcher.group, head: pitcher.rigBones.headBone };
    } else if (role === 'C') {
      return inPlayCatcher.group.visible
        ? { role, body: inPlayCatcher.group, head: inPlayCatcher.bones.headBone }
        : official(catcherMesh);
    } else if (role.startsWith('UMP_')) {
      return official(umpires[['UMP_HOME', 'UMP_1B', 'UMP_2B', 'UMP_3B'].indexOf(role)]);
    } else {
      const f = fielders.find((x) => x.role === role);
      if (f) return { role, body: f.group, head: f.rig.bones.headBone };
    }
    // 走者がいないときは打者の視点で見る
    return { role: 'BATTER', body: batter.group, head: batter.headGroup };
  }

  function showHiddenHead() {
    if (hiddenHead) hiddenHead.visible = true;
    hiddenHead = null;
  }

  function updateFirstPerson(dtSec: number) {
    const active = currentInPlayCameraStyle === 'FIRST_PERSON' && isGameViewMode() && !freeCamera;
    if (!active) {
      showHiddenHead();
      gazeReady = false;
      return;
    }
    const { role, body, head } = firstPersonActor();
    if (hiddenHead !== head) {
      showHiddenHead();
      head.visible = false;
      hiddenHead = head;
    }
    head.updateWorldMatrix(true, false);
    head.getWorldPosition(rawEye);
    rawEye.y += 0.07;

    const jumped = !gazeReady || rawEye.distanceTo(prevRawEye) > 2.5;
    if (jumped) {
      eye.copy(rawEye);
      bodyVel.set(0, 0, 0);
    } else if (dtSec > 0) {
      const k = 1 - Math.exp(-dtSec * 8);
      bodyVel.x += ((rawEye.x - prevRawEye.x) / dtSec - bodyVel.x) * k;
      bodyVel.z += ((rawEye.z - prevRawEye.z) / dtSec - bodyVel.z) * k;
      // 走りの上下動は、酔わない程度に残す
      const kh = 1 - Math.exp(-dtSec * 22);
      eye.x += (rawEye.x - eye.x) * kh;
      eye.z += (rawEye.z - eye.z) * kh;
      eye.y += (rawEye.y - eye.y) * (1 - Math.exp(-dtSec * 7));
    }
    prevRawEye.copy(rawEye);

    const pitching = currentCameraMode === 'PITCH_VIEW';
    const offense = role === 'BATTER' || role === 'RUNNER';
    // 球が出ていない間は、投手は捕手を、ほかの人は投手を見る
    if (role === 'P') gazeTarget.set(0, 0.95, 0.8);
    else gazeTarget.set(pitcher.group.position.x, 1.55, pitcher.group.position.z);
    if (ball.visible) {
      const nearBall = Math.hypot(ball.position.x - eye.x, ball.position.z - eye.z) < 1.6;
      if (pitching && (role === 'BATTER' || role === 'C' || role === 'UMP_HOME')) {
        // 手元まで来た球は、本塁の前で目線を止めて見送る
        gazeTarget.copy(ball.position);
        gazeTarget.z = Math.min(gazeTarget.z, -1.4);
      } else if (!nearBall) {
        gazeTarget.copy(ball.position);
      } else if (!pitching) {
        // 自分が球を持っている（すぐそばにある）ときは、体の正面を見る
        if (role === 'BATTER') gazeTarget.set(0, 1.2, -14);
        else gazeTarget.set(0, -0.12, 1).applyQuaternion(body.quaternion).multiplyScalar(10).add(eye);
      }
    }
    const speed = Math.hypot(bodyVel.x, bodyVel.z);
    const moveYaw = speed > 2.2 ? Math.atan2(bodyVel.x, bodyVel.z) : null;
    // 走者は走り出しだけ打球を目で追い、速度が乗ったら進む塁を視界に残す。野手は打球を肩越しにも追う
    const neck = offense ? THREE.MathUtils.lerp(2.0, 0.7, THREE.MathUtils.clamp((speed - 3) / 3, 0, 1)) : 2.2;
    const want = resolveGaze(eye, gazeTarget, moveYaw, neck);
    const isOutfielder = role === 'LF' || role === 'CF' || role === 'RF';
    const wantFov = !pitching ? 58 : isOutfielder ? 26 : role === 'P' || role === 'BATTER' ? 33 : 44;
    if (jumped) {
      gazeYaw = want.yaw;
      gazePitch = want.pitch;
      camera.fov = wantFov;
    } else {
      gazeYaw = approachAngle(gazeYaw, want.yaw, 9, dtSec);
      gazePitch += (want.pitch - gazePitch) * (1 - Math.exp(-9 * dtSec));
      camera.fov += (wantFov - camera.fov) * (1 - Math.exp(-4 * dtSec));
    }
    gazeReady = true;
    const cp = Math.cos(gazePitch);
    camera.near = 0.3;
    camera.position.set(eye.x + Math.sin(gazeYaw) * 0.2, eye.y, eye.z + Math.cos(gazeYaw) * 0.2);
    cameraTarget.set(
      camera.position.x + Math.sin(gazeYaw) * cp * 10,
      camera.position.y + Math.sin(gazePitch) * 10,
      camera.position.z + Math.cos(gazeYaw) * cp * 10,
    );
    camera.updateProjectionMatrix();
  }

  let playbackSpeed = 1.0;
  let currentBatterHandedness: 'R' | 'L' = 'R';
  let currentBatterRunParams: BatterRunParams = {
    speed: 50,
    accel: 50,
    reaction: 50,
    bats: 'R',
  };

  const defaultFielderAttr = (): FielderFullAttributes => ({ ...DEFAULT_FIELDER_FULL_ATTRS });
  const currentFielderAttributes: Record<string, FielderFullAttributes> = {
    P: defaultFielderAttr(),
    C: defaultFielderAttr(),
    '1B': defaultFielderAttr(),
    '2B': defaultFielderAttr(),
    SS: defaultFielderAttr(),
    '3B': defaultFielderAttr(),
    LF: defaultFielderAttr(),
    CF: defaultFielderAttr(),
    RF: defaultFielderAttr(),
  };

  function setBatterRunParams(params: Partial<BatterRunParams>) {
    currentBatterRunParams = {
      ...currentBatterRunParams,
      ...params,
    };
    if (params.bats && (params.bats !== currentBatterHandedness || currentTweenId === null)) {
      setBatterHandedness(params.bats);
    }
  }

  function setFielderRunParams(
    attrsByRole: Partial<Record<string, FielderRunAttributes & Partial<FielderFullAttributes>>>
  ) {
    for (const [role, attr] of Object.entries(attrsByRole)) {
      if (attr) {
        const prev = currentFielderAttributes[role] ?? defaultFielderAttr();
        currentFielderAttributes[role] = {
          speed: attr.speed,
          accel: attr.accel,
          reaction: attr.reaction,
          judgment: attr.judgment ?? prev.judgment,
          fielding: attr.fielding ?? prev.fielding,
          arm: attr.arm ?? prev.arm,
          control: attr.control ?? prev.control,
          guts: attr.guts ?? prev.guts,
        };
      }
    }
  }

  function setStadium(spec: StadiumSpec) {
    scene.remove(fieldGroup);
    disposeObjectGroup(fieldGroup);
    scene.remove(grandstand);
    disposeObjectGroup(grandstand);
    currentStadiumSpec = spec;
    fieldGroup = buildBaseballField(spec);
    scene.add(fieldGroup);
    (fieldGroup.userData.paintScoreboard as ScoreboardPainter | undefined)?.(scoreboardData);
    grandstand = buildBackstopGrandstand(spec);
    scene.add(grandstand);
    updateFielderDefaultPositions(spec);
    if (isGameViewMode()) setCameraMode(currentCameraMode);
  }

  function setPitcherForm(form: PitchingFormType) {
    pitcher.setPitchingForm(form);
  }

  function setPitcherThrows(throws: 'R' | 'L') {
    pitcher.setThrows(throws);
  }

  function setPitcherPhase(phase: number) {
    if (currentTweenId !== null) {
      cancelAnimationFrame(currentTweenId);
      currentTweenId = null;
    }
    ball.visible = false;
    pitcher.setPhase(phase);
  }

  function setPitcherModifiers(mods: Partial<PitchFormModifiers>) {
    pitcher.setFormModifiers(mods);
  }

  function setPitcherUniform(opts: Partial<PlayerStyleOptions>) {
    pitcher.setUniform(opts);
    fielderAssetPool.setTeamColors(opts);
    catcherMesh.userData.setUniform?.(opts);
  }

  function setBatterUniform(opts: Partial<PlayerStyleOptions>) {
    batter.setUniform(opts);
    for (const r of Object.values(baseRunners)) r.setUniform({ ...opts, jerseyNumber: undefined });
  }

  function setBatterSwingTarget(plateX: number, plateY: number) {
    batter.setSwingTarget(plateX, plateY);
  }

  function setPitcherColorMaskMode(enabled: boolean) {
    pitcher.setColorMaskMode?.(enabled);
  }

  function setBatterPhase(phase: number) {
    if (currentTweenId !== null) {
      cancelAnimationFrame(currentTweenId);
      currentTweenId = null;
    }
    ball.visible = false;
    batter.setPhase(phase);
  }

  function setBatterHandedness(hands: 'R' | 'L') {
    currentBatterHandedness = hands;
    batter.group.rotation.set(0, 0, 0);
    if (hands === 'L') {
      batter.group.position.set(0.92, 0.02, 0.18);
    } else {
      batter.group.position.set(-0.92, 0.02, 0.18);
    }
    batter.setHandedness(hands);
    if (currentCameraMode === 'BATTER_FOCUS_VIEW' || currentCameraMode === 'BATTER_SIDE_VIEW') {
      setCameraMode(currentCameraMode);
    }
  }

  function setPlaybackSpeed(speed: number) {
    playbackSpeed = Math.max(0.1, Math.min(2.0, speed));
  }

  function getStageLabelForPhase(p: number): string {
    if (p < 0.04) return '① セット構え (軸足プレート接地・静止)';
    if (p < 0.12) return '② 始動・重心移動 (軸足タメ開始)';
    if (p < 0.20) return '③ 足上げ始動 (左膝リフト開始)';
    if (p < 0.28) return '④ 足上げ頂点 (最高到達点タメ)';
    if (p < 0.35) return '⑤ 並進初動 (ヒップファースト始動)';
    if (p < 0.41) return '⑥ 沈み込み並進 (軸足プレート固定・沈み込み)';
    if (p < 0.48) return '⑦ 腕の割れ (軸足地面蹴り・テイクバック)';
    if (p < 0.55) return '⑧ 踏み出し足着地 (左足接地・体幹並進完了)';
    if (p < 0.60) return '⑨ パワーL字トップ (前腕直立・胸の張り)';
    if (p < 0.65) return '⑩ 最大外旋 MER (肘先行・前腕しなり)';
    if (p < 0.71) return '⑪ まさに放球 (腕伸展・指先から白球発射！)';
    if (p < 0.77) return '⑫ 減速・回内 (前腕プロネーション・体幹屈曲)';
    if (p < 0.84) return '⑬ 腕の巻き込み (左脇締め・グラブ密着)';
    if (p < 0.94) return '⑭ ダイナミック蹴り上げ (右脚ハイキック・靴底表示)';
    return '⑮ フィニッシュ・守備復帰 (両足着地・捕球体勢)';
  }

  function getBatterStageLabelForPhase(p: number): string {
    if (p < 0.15) return '① 構え (Stance: 投手凝視・前傾構え)';
    if (p < 0.35) return '② タメ・前足上げ (Load: 軸足股関節への重心乗せ)';
    if (p < 0.48) return '③ トップ形成 (Top: バットヘッド立ち・深い引き)';
    if (p < 0.62) return '④ 踏み込み・割れ (Stride: 下半身先行・手元ステイ)';
    if (p < 0.78) return '⑤ スイング加速 (Swing: コース連動プレーン進入)';
    if (p < 0.86) return '⑥ インパクト一閃！ (Impact: 頭を残してミート)';
    if (p < 0.94) return '⑦ フォロースルー伸展 (Extension: 前方へ大きく押し込み)';
    return '⑧ ハイフィニッシュ (Finish: 前肩外側から背中へ巻き付き)';
  }

  function playContinuousFormPreview(
    onPhaseUpdate?: (phase: number, stageLabel: string) => void,
    onComplete?: () => void
  ) {
    if (currentTweenId !== null) cancelAnimationFrame(currentTweenId);
    ball.visible = false;
    pitcher.setPhase(0);
    const totalDurationMs = PITCH_TOTAL_MS / playbackSpeed;
    const startTime = performance.now();

    function loop(now: number) {
      const elapsed = now - startTime;
      const progress = Math.min(1.0, elapsed / totalDurationMs);
      const effectivePhase = isRealisticPitchEasingActive
        ? calcFullPitchSequencePhase(progress)
        : progress;
      pitcher.setPhase(effectivePhase);
      if (onPhaseUpdate) {
        onPhaseUpdate(effectivePhase, getStageLabelForPhase(effectivePhase));
      }
      if (progress < 1.0) {
        currentTweenId = requestAnimationFrame(loop);
      } else {
        currentTweenId = null;
        if (onComplete) onComplete();
      }
    }
    currentTweenId = requestAnimationFrame(loop);
  }

  function playBatterSwingPreview(
    speed: number = 1.0,
    onPhaseUpdate?: (phase: number, stageLabel: string) => void,
    onComplete?: () => void
  ) {
    if (currentTweenId !== null) cancelAnimationFrame(currentTweenId);
    batter.setPhase(0);
    const totalDurationMs = 1200 / speed;
    const startTime = performance.now();

    function loop(now: number) {
      const elapsed = now - startTime;
      const progress = Math.min(1.0, elapsed / totalDurationMs);

      // 滑らかで力強い人間的スイング加減速（ワープのない連続キネティックチェーン）
      let rawPhase = 0;
      if (progress < 0.34) {
        const t = progress / 0.34;
        const ease = t * t * (3 - 2 * t);
        rawPhase = 0.4316 * ease;
      } else if (progress < 0.48) {
        const t = (progress - 0.34) / 0.14;
        const ease = t * t * (3 - 2 * t);
        rawPhase = 0.4316 + (0.61 - 0.4316) * ease;
      } else if (progress < 0.68) {
        const t = (progress - 0.48) / 0.20;
        const ease = Math.pow(t, 1.55); // 下半身主導の自然な加速で真のインパクト(0.837)へ
        rawPhase = 0.61 + (0.8368 - 0.61) * ease;
      } else if (progress < 0.73) {
        // インパクトの押し込み感
        const t = (progress - 0.68) / 0.05;
        rawPhase = 0.8368 + t * 0.015;
      } else {
        const t = (progress - 0.73) / 0.27;
        const ease = 1 - Math.pow(1 - t, 2.2);
        rawPhase = 0.8518 + (1.0 - 0.8518) * ease;
      }

      batter.setPhase(rawPhase);
      if (onPhaseUpdate) {
        onPhaseUpdate(rawPhase, getBatterStageLabelForPhase(rawPhase));
      }
      if (progress < 1.0) {
        currentTweenId = requestAnimationFrame(loop);
      } else {
        currentTweenId = null;
        if (onComplete) onComplete();
      }
    }
    currentTweenId = requestAnimationFrame(loop);
  }

  // アニメーションループ
  let animId = 0;
  let lastAnimMs = performance.now();
  function animate() {
    animId = requestAnimationFrame(animate);
    const nowMs = performance.now();
    const dtSec = Math.min(0.1, Math.max(0, (nowMs - lastAnimMs) / 1000)) * playbackSpeed;
    updateUmpires(dtSec);
    lastAnimMs = nowMs;
    updateWaitingActors(dtSec);
    updateBatterIntro(dtSec);
    updateFirstPerson(dtSec);
    updateSpectator(dtSec);
    if (ball.visible && isGameViewMode() && (currentInPlayCameraStyle === 'SPECTATOR' || currentInPlayCameraStyle === 'FIRST_PERSON')) {
      scaleBallForView();
    }
    camera.lookAt(cameraTarget);
    renderer.render(scene, freeCamera ?? camera);
  }
  animate();

  // 投球・打球アニメーション再生（Phase 1 物理エンジン pitch.ts ＆ 案B 連続60fpsボーン補間連動）
  let currentTweenId: number | null = null;
  let pendingResetTimer: number | null = null;
  let pendingCallTimer: number | null = null;

  function resetPlaySceneState() {
    endBatterIntro();
    fieldState = 'IDLE';
    if (currentTweenId !== null) {
      cancelAnimationFrame(currentTweenId);
      currentTweenId = null;
    }
    if (pendingResetTimer !== null) {
      clearTimeout(pendingResetTimer);
      pendingResetTimer = null;
    }
    if (pendingCallTimer !== null) {
      clearTimeout(pendingCallTimer);
      pendingCallTimer = null;
    }
    const homeBatterPos = new THREE.Vector3(currentBatterHandedness === 'L' ? 0.92 : -0.92, 0.02, 0.18);
    pitcher.group.position.set(0.12, 0.25, -MOUND_DISTANCE);
    pitcher.group.rotation.set(0, 0, 0);
    pitcher.setPhase(0);

    batter.group.position.copy(homeBatterPos);
    batter.group.rotation.set(0, 0, 0);
    batter.setBatVisible(true);
    batter.setHandedness(currentBatterHandedness);
    batter.setSwingTarget(0, 0.76);
    batter.setPhase(0);
    droppedBatGroup.visible = false;

    catcherMesh.position.set(0.05, 0.02, 1.22);
    catcherMesh.rotation.set(0, Math.PI, 0);
    catcherMesh.userData.resetTarget?.();
    inPlayCatcher.group.position.set(0.05, 0.02, 1.22);
    inPlayCatcher.group.rotation.set(0, Math.PI, 0);
    inPlayCatcher.resetReady();

    for (const f of fielders) {
      f.group.position.copy(f.initialPos);
      f.group.rotation.set(0, f.initialRotY, 0);
      f.rig.resetReady();
    }
    syncBaseRunnersToLeadPositions();
    ball.visible = false;
    ball.scale.set(1.0, 1.0, 1.0);
    ball.position.set(0.18, 1.82, -MOUND_DISTANCE + 1.2);
    tracerRibbonMesh.visible = false;
    tracerCoreRibbonMesh.visible = false;
    throwTracerMesh.visible = false;
    throwCoreMesh.visible = false;
    landingMarker.visible = false;
    ballGroundShadow.visible = false;
    clearDirtPuffs();
    resetUmpires();
  }

  function playPitchAnimation(
    outcome: PitchOutcome,
    onComplete?: () => void,
    onImpact?: (outcome: PitchOutcome) => void,
    onRunProgress?: (state: LiveRunProgress) => void,
    playOpts?: PitchAnimationOptions
  ) {
    if (currentTweenId !== null) {
      cancelAnimationFrame(currentTweenId);
      currentTweenId = null;
    }
    resetPlaySceneState();
    fieldState = 'ALERT';

    let impactFired = false;

    if (
      currentCameraMode === 'IN_PLAY_WIDE' ||
      currentCameraMode === 'INFIELD_CLOSEUP' ||
      currentCameraMode === 'FIRST_BASE_CRUCIAL'
    ) {
      setCameraMode('PITCH_VIEW');
    }

    // 1. 球種判定 ＆ 物理演算パラメータ設定 (src/core/pitch.ts)
    const pType = mapPitchType(outcome.pitchType);
    const velKmh = Math.max(90, Math.min(160, outcome.speedKmh || 142));

    // 物理エンジンが算出したホームベース通過座標があればそのまま使用（見た目と審判判定の100%一致）
    const outSign = currentBatterHandedness === 'L' ? -1 : 1;
    let targetX = 0;
    let targetZ = 0.75; // ストライクゾーン中央の高さ (m)
    if (typeof outcome.tracking.plateX === 'number' && typeof outcome.tracking.plateZ === 'number') {
      targetX = outcome.tracking.plateX;
      targetZ = outcome.tracking.plateZ;
    } else if (outcome.tracking.pitchZone === 'BALL') {
      // フォールバック時でもボール球がど真ん中に行かないようゾーン外へ外す
      if (outcome.ballResult === 'DEADBALL') {
        targetX = -outSign * 0.65;
        targetZ = 0.88;
      } else {
        targetX = outSign * 0.38;
        targetZ = 0.32;
      }
    } else {
      if (outcome.tracking.pitchZone.includes('OUT')) targetX = outSign * 0.19;
      else if (outcome.tracking.pitchZone.includes('IN')) targetX = -outSign * 0.19;

      if (outcome.tracking.pitchZone.includes('HIGH')) targetZ = 0.94;
      else if (outcome.tracking.pitchZone.includes('LOW')) targetZ = 0.52;
    }

    // 物理弾道の初期位置（フォームごとに固定。見た目の手の位置には依存しない）
    const releaseWorld = new THREE.Vector3();
    pitcher.setPhase(0.68);
    scene.updateMatrixWorld(true);
    pitcher.getReleaseWorldPosition(releaseWorld);

    const releaseDistY = Math.max(15.5, Math.min(18.2, 0.2 - releaseWorld.z));
    const pParams: PitchParams = {
      type: pType,
      velocityKmh: velKmh,
      release: {
        x: releaseWorld.x,
        y: releaseDistY,
        z: Math.max(0.32, releaseWorld.y),
      },
      target: { x: targetX, z: targetZ },
      breaking: outcome.tracking.pitchBreaking ?? 80,
      throws: pitcher.getThrows(),
    };

    // 見た目の球は手から出す。計算上の出発点とのずれは、本塁到達までに一定の割合で 0 にする
    //（到達点・到達時刻・変化量は弾道計算のまま変わらない）
    const handOffset = pitcher
      .getHandBallWorldPosition(new THREE.Vector3())
      .sub(new THREE.Vector3(pParams.release.x, pParams.release.z, 0.2 - pParams.release.y));

    const realFlightSec = flightTime(releaseDistY, velKmh);
    const flightMs = (realFlightSec * 1000) / playbackSpeed;
    const plateArrivalPos = pitchPosition(pParams, realFlightSec);

    // 初期化：投手構え(0.0)、打者構え(0.0)＋投球コース高低・内外をスイング軌道へ事前セット
    pitcher.setPhase(0);
    batter.setSwingTarget(plateArrivalPos.x, plateArrivalPos.z);
    batter.setPhase(0);
    ball.visible = false;
    // 審判：投球間は普通に立っている ／ 3D捕手：ゾーン中央低めにミットを構える
    umpireMesh.userData.setPose?.('STAND');
    catcherMesh.userData.resetTarget?.();

    const isBunt = Boolean(outcome.tracking.isBunt);
    const steal = outcome.tracking.steal;
    const isSwing =
      outcome.ballResult === 'IN_PLAY' ||
      outcome.ballResult === 'SWINGING_STRIKE' ||
      outcome.ballResult === 'FOUL';

    const animStart = performance.now();
    const windupDurationMs = PITCH_RELEASE_MS / playbackSpeed; // 構え 〜 リリース
    const flightDurationMs = flightMs;            // 放球 〜 ホームベース到達までの飛行時間
    // 空振り・ファウル・安打時のフォロースルー（インパクト〜背中巻き付きハイフィニッシュ）専用時間
    const followThroughMs = isSwing ? 380 / playbackSpeed : 0;

    function setFollowThrough(elapsed: number) {
      pitcher.setPhase(
        isRealisticPitchEasingActive
          ? pitcherPhaseAtMs(elapsed * playbackSpeed)
          : Math.min(1, 0.68 + ((elapsed - windupDurationMs) / flightDurationMs) * 0.32),
      );
    }

    /** 判定が出た後も、投手が立ち直るまで動かし続ける */
    function pitcherRecoveryLoop(now: number) {
      const elapsed = now - animStart;
      setFollowThrough(elapsed);
      const sinceCatchMs = (elapsed - windupDurationMs - flightDurationMs) * playbackSpeed;
      if (!isSwing) {
        // 見送った打者は、踏み込んだ足を戻しながら構え直す
        const u = Math.max(0, Math.min(1, (sinceCatchMs - 330) / 560));
        batter.setPhase(0.56 * (1 - u * u * (3 - 2 * u)));
      }
      currentTweenId =
        elapsed * playbackSpeed < PITCH_TOTAL_MS || sinceCatchMs < 900 ? requestAnimationFrame(pitcherRecoveryLoop) : null;
    }

    // 球の回転：直球は後ろ回転、カーブは前回転、スライダーは横回転、フォークはほとんど回らない
    const spin = PITCH_SPIN[pType];
    const spinAxis = new THREE.Vector3(spin.x, spin.y * (pitcher.getThrows() === 'L' ? -1 : 1), spin.z).normalize();
    const spinQ = new THREE.Quaternion();
    let prevFlightSec = 0;
    const buntReadyFrac = 0.62;

    const impactMs = windupDurationMs + flightDurationMs;
    const handoverAt = (): ImpactHandover => ({
      startTime: animStart + impactMs,
      contactPos: new THREE.Vector3(plateArrivalPos.x, plateArrivalPos.z, 0.2 - plateArrivalPos.y),
      continuePitcher: (tSec) => setFollowThrough(impactMs + (tSec * 1000) / playbackSpeed),
    });

    function pitchLoop(now: number) {
      const elapsed = now - animStart;

      // -------------------------------------------------------------
      // 1. 投手のワインドアップフェーズ (0 <= elapsed < windupDurationMs)
      // -------------------------------------------------------------
      if (elapsed < windupDurationMs) {
        // 投手：0.00 (①構え) -> 0.68 (⑪放球) まで生体力学緩急または線形補間
        const windupProgress = Math.min(1.0, elapsed / windupDurationMs);
        const pitchPhase = isRealisticPitchEasingActive
          ? pitcherPhaseAtMs(elapsed * playbackSpeed)
          : windupProgress * 0.68;
        pitcher.setPhase(pitchPhase);
        ball.visible = false;

        // 審判：投手がリリースの直前（windupProgress >= 0.72）に腰を落として構える
        if (windupProgress >= 0.72) {
          umpireMesh.userData.setPose?.('CROUCH');
        }

        // 打者：投手の足上げに合わせてトップを作り（0.00 ➔ 0.4316）、リリース直前に前足を踏み出し始める（➔ 0.54）
        if (isBunt && windupProgress >= buntReadyFrac) {
          // 投手が踏み出すころにバットを寝かせる
          batter.setBuntPose(Math.min(1, (windupProgress - buntReadyFrac) / 0.24));
        } else if (windupProgress < 0.74) {
          const u = windupProgress / 0.74;
          const easeLoad = u * u * (3 - 2 * u);
          batter.setPhase(easeLoad * 0.4316);
        } else {
          const u = (windupProgress - 0.74) / 0.26;
          const easeStep = u * u;
          batter.setPhase(0.4316 + easeStep * (0.54 - 0.4316));
        }

        currentTweenId = requestAnimationFrame(pitchLoop);
        return;
      }

      // -------------------------------------------------------------
      // 2. ボール飛行フェーズ (windupDurationMs <= elapsed < windupDurationMs + flightDurationMs)
      // -------------------------------------------------------------
      const flightElapsed = elapsed - windupDurationMs;
      const progress = Math.min(1.0, flightElapsed / flightDurationMs);
      const curT = progress * realFlightSec;

      // 投手：リリース後の振り抜き 〜 守備姿勢
      // 球の飛行時間とは無関係に、投手自身の時間で動き続ける
      setFollowThrough(elapsed);

      // ボール：src/core/pitch.ts の真の物理演算（重力＋マグヌス効果＋球種変化曲線）
      ball.visible = true;
      const pos = pitchPosition(pParams, curT);
      // Three.js 座標系: x = pos.x, y = pos.z (高さ), z = 0.2 - pos.y (距離)
      ball.position.set(pos.x, pos.z, 0.2 - pos.y).addScaledVector(handOffset, 1 - progress);
      ball.quaternion.premultiply(spinQ.setFromAxisAngle(spinAxis, spin.radPerSec * Math.max(0, curT - prevFlightSec)));
      prevFlightSec = curT;

      // 3D捕手：投球リリース後、コース高低・内外へ上体と左腕ミットを滑らかに連動させて捕球体勢（フレーミング）に入る
      const shiftStartFrac = 0.14;
      if (progress <= shiftStartFrac) {
        catcherMesh.userData.setTarget?.(plateArrivalPos.x, plateArrivalPos.z, 0);
      } else {
        const uCatch = Math.min(1.0, (progress - shiftStartFrac) / (1 - shiftStartFrac));
        const easeCatch = 1 - Math.pow(1 - uCatch, 2.6);
        catcherMesh.userData.setTarget?.(plateArrivalPos.x, plateArrivalPos.z, easeCatch);
      }

      // 打者：
      if (isBunt) {
        batter.setBuntPose(1);
      } else if (!isSwing) {
        // 見送り：前足を着地させつつ手元をステイし、球筋を見極めてピタッと止まる人間らしい反応
        if (progress < 0.55) {
          const u = progress / 0.55;
          const ease = 1 - (1 - u) * (1 - u);
          batter.setPhase(0.54 + ease * 0.055);
        } else {
          const u = (progress - 0.55) / 0.45;
          batter.setPhase(0.595 - u * 0.035);
        }
      } else {
        // 自然で力強いキネティックチェーン・スイング（ワープ感のあった u^2.7 を廃止し、目で追える下半身主導加速へ）：
        // progress 0.00 ~ 0.30: 前足着地・腰の割れ（0.54 ➔ 0.63）
        // progress 0.30 ~ 1.00: 腰回転からバットがしなって真のインパクト（Frame 79.5 = 0.8368）で白球を捉える！
        let bPhase = 0.54;
        if (progress < 0.30) {
          const t = progress / 0.30;
          const easePlant = t * (2 - t);
          bPhase = 0.54 + easePlant * (0.63 - 0.54);
        } else {
          const u = (progress - 0.30) / 0.70;
          const easeSwing = Math.pow(u, 1.55);
          bPhase = 0.63 + easeSwing * (0.8368 - 0.63);
        }
        batter.setPhase(bPhase);
      }

      if (progress < 1.0) {
        currentTweenId = requestAnimationFrame(pitchLoop);
        return;
      }

      const isBatted = outcome.ballResult === 'IN_PLAY' || outcome.ballResult === 'FOUL';

      // インパクト（捕球または打撃）瞬間のコールバック発火（バット打撃音・ミット音・球速表示のみ）
      if (!impactFired) {
        impactFired = true;
        onImpact?.(outcome);

        if (!isBatted && !steal) {
          // 見送り・空振り時は、ミットに収まった「パシィン！」の余韻（約0.34秒）を置いてから
          // 球審が右腕を突き上げるのと同時にストライク／ボール／三振／四球コールを発動！
          const isStrike =
            outcome.ballResult === 'CALLED_STRIKE' ||
            outcome.ballResult === 'SWINGING_STRIKE';
          umpireMesh.userData.setPose?.('CROUCH');
          const umpireCallDelayMs = Math.round(340 / playbackSpeed);
          pendingCallTimer = window.setTimeout(() => {
            pendingCallTimer = null;
            umpireMesh.userData.setPose?.(isStrike ? 'STRIKE' : 'STAND');
            playOpts?.onPlayResolved?.(outcome);
          }, umpireCallDelayMs);
        } else {
          umpireMesh.userData.setPose?.('CROUCH');
        }
      }

      // -------------------------------------------------------------
      // 3. ボール到達後・打撃インパクトまたは捕球フェーズ
      // -------------------------------------------------------------
      const finalPos = plateArrivalPos;
      if (isBatted) {
        ball.position.set(finalPos.x, finalPos.z, 0.2 - finalPos.y);
      } else {
        // 見送り・空振り時は3D捕手のミットポケット位置（z=0.83m）に白球が収まる
        catcherMesh.userData.setTarget?.(finalPos.x, finalPos.z, 1.0);
        ball.position.set(finalPos.x, Math.max(0.26, finalPos.z), 0.83);
      }

      // 打った瞬間から打球・野手・走者を1つの時計で動かし、続きはそちらに任せる
      if (isBatted) {
        playBattedBallAnimation(outcome, onComplete, onRunProgress, playOpts, handoverAt());
        return;
      }
      if (steal && currentBaseRunners[`b${steal.from}`]) {
        playStealAnimation(outcome, onComplete, onRunProgress, playOpts, handoverAt());
        return;
      }

      // 見送りまたは空振り時：ホームベース周辺ビューを維持しフォロースルー・判定
      if (isSwing && followThroughMs > 0) {
        const postFlightElapsed = elapsed - (windupDurationMs + flightDurationMs);
        if (postFlightElapsed < followThroughMs) {
          const ftProgress = Math.min(1.0, postFlightElapsed / followThroughMs);
          const easeFT = 1 - Math.pow(1 - ftProgress, 2.5);
          const bPhase = 0.8368 + easeFT * (1.0 - 0.8368);
          batter.setPhase(bPhase);

          currentTweenId = requestAnimationFrame(pitchLoop);
          return;
        } else {
          batter.setPhase(1.0);
        }
      }

      // 4. 見送り・空振りのモーション完了・余韻
      if (isSwing) {
        batter.setPhase(1.0);
      } else {
        batter.setPhase(0.56);
      }

      const finishHoldMs = isSwing ? (920 / playbackSpeed) : (900 / playbackSpeed);
      pendingResetTimer = window.setTimeout(() => {
        pendingResetTimer = null;
        resetPlaySceneState();
        if (onComplete) onComplete();
      }, finishHoldMs);
      currentTweenId = requestAnimationFrame(pitcherRecoveryLoop);
    }

    currentTweenId = requestAnimationFrame(pitchLoop);
  }

  function playDemoPitch(
    pitchType: 'FOUR_SEAM' | 'SLIDER' | 'CURVE' | 'FORK',
    isHit = false,
    onComplete?: () => void,
    onImpact?: (outcome: PitchOutcome) => void,
    isFoul = false,
    onRunProgress?: (state: LiveRunProgress) => void,
    playOpts?: PitchAnimationOptions
  ) {
    const speedMap = {
      FOUR_SEAM: 146,
      SLIDER: 134,
      CURVE: 116,
      FORK: 130,
    };
    const nameMap = {
      FOUR_SEAM: 'ストレート',
      SLIDER: 'スライダー',
      CURVE: 'カーブ',
      FORK: 'フォーク',
    };
    const syntheticOutcome: PitchOutcome = {
      pitchType: nameMap[pitchType],
      speedKmh: speedMap[pitchType],
      ballResult: isFoul ? 'FOUL' : isHit ? 'IN_PLAY' : 'SWINGING_STRIKE',
      runsScored: 0,
      outsAdded: !isHit && !isFoul ? 1 : 0,
      inPlayOutcome: isHit && !isFoul ? '1B' : undefined,
      description: isFoul ? 'スタンドへ切れるファウル' : `${nameMap[pitchType]} (${speedMap[pitchType]} km/h)`,
      tracking: {
        pitchType: nameMap[pitchType],
        pitchSpeedKmh: speedMap[pitchType],
        pitchZone: pitchType === 'FORK' || pitchType === 'CURVE' ? 'LOW_OUT' : pitchType === 'SLIDER' ? 'HIGH_OUT' : 'CENTER',
        exitVelocityKmh: isFoul ? 136 : isHit ? 148 : undefined,
        launchAngleDeg: isFoul ? 26 : isHit ? 14 : undefined,
        trajectoryType: isHit && !isFoul ? 'LINER' : undefined,
      },
    };
    playPitchAnimation(syntheticOutcome, onComplete, onImpact, onRunProgress, playOpts);
  }

  /** インパクトの瞬間を 0 秒とし、打球・送球・野手・走者・審判・カメラを同じ時計で動かす */
  function runBattedBallSequence(opts: {
    sim: BattedBallSimResult;
    outcome: PitchOutcome;
    runParams: BatterRunParams;
    sprintGoal: 'FOUL' | 'FIRST' | 'DOUBLE' | 'TRIPLE' | 'HR';
    hasInfieldThrow: boolean;
    isDoublePlay: boolean;
    isOutOutcome: boolean;
    isFinalOut?: boolean;
    nearestFielder: FielderEntity | null;
    primaryFielderRoleOverride?: string;
    diveFielderRole?: string;
    divePos?: { x: number; z: number };
    ballInterceptSec: number;
    interceptPos: THREE.Vector3;
    /** 投球画面から続けて再生するときの引き継ぎ（無ければ最初から打球画面で始める） */
    handover?: ImpactHandover;
    onComplete?: (meta?: { usedCrucialCamera: boolean }) => void;
    onRunProgress?: (state: LiveRunProgress) => void;
    onPlayResolved?: (outcome: PitchOutcome) => void;
  }) {
    const {
      sim, outcome, runParams, sprintGoal, isDoublePlay, isOutOutcome, isFinalOut, nearestFielder,
      primaryFielderRoleOverride, diveFielderRole, divePos, ballInterceptSec, interceptPos, handover,
      onComplete, onRunProgress, onPlayResolved,
    } = opts;
    fieldState = 'PLAY';
    const trk = outcome.tracking;
    const steal = trk?.steal;
    const hasInfieldThrow = opts.hasInfieldThrow;

    if (trk?.defenseShift) setDefenseShift(trk.defenseShift);

    const inPlay = outcome.inPlayOutcome;
    const isFoul = outcome.ballResult === 'FOUL';
    const isError = inPlay === 'ERROR';
    const isFumbleError = isError && !hasInfieldThrow;
    const isWildThrowError = isError && hasInfieldThrow;
    const isHR = sprintGoal === 'HR';
    const is3B = sprintGoal === 'TRIPLE';
    const is2B = sprintGoal === 'DOUBLE';
    const throwScatter = trk?.throwScatter;
    const isBunt = Boolean(trk?.isBunt);

    const v3 = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);
    const attrsOf = (role: string): FielderFullAttributes => currentFielderAttributes[role] ?? defaultFielderAttr();
    const catchPosOf: Record<1 | 2 | 3 | 4, THREE.Vector3> = {
      1: new THREE.Vector3(BASE_DIAG - 0.25, 1.15, -(BASE_DIAG - 0.25)),
      2: new THREE.Vector3(0.0, 1.1, -(BASE_DIAG * 2 - 0.5)),
      3: new THREE.Vector3(-(BASE_DIAG - 0.25), 1.15, -(BASE_DIAG - 0.25)),
      4: new THREE.Vector3(-0.35, 0.95, -0.25),
    };

    // -----------------------------------------------------------------------
    // 1. 走者の動きの正本（エンジンの記録。デモ再生では結果から組み立てる）
    // -----------------------------------------------------------------------
    const defaultLegs = { speed: 50, accel: 50, reaction: 50 };
    const batterLegs = { speed: runParams.speed, accel: runParams.accel, reaction: runParams.reaction };
    const moves: RunnerMove[] = trk?.runnerMoves
      ? trk.runnerMoves.map((m) => (m.from === 0 ? { ...m, ...batterLegs } : m))
      : (() => {
          const advance = isHR ? 4 : is3B ? 3 : is2B ? 2 : isFoul || (isOutOutcome && !isDoublePlay) || steal ? 0 : 1;
          const list: RunnerMove[] = [
            { from: 0, to: isHR ? 4 : is3B ? 3 : is2B ? 2 : 1, out: isOutOutcome, ...batterLegs },
          ];
          for (const b of [1, 2, 3] as const) {
            if (!currentBaseRunners[`b${b}`]) continue;
            if (isDoublePlay && b === 1) list.push({ from: 1, to: 2, out: true, ...defaultLegs });
            else if (steal && steal.from === b) {
              list.push({ from: b, to: (b + 1) as 2 | 3, out: !steal.success, ...defaultLegs });
            } else {
              list.push({ from: b, to: Math.min(4, b + advance) as 1 | 2 | 3 | 4, out: false, ...defaultLegs });
            }
          }
          return list;
        })();

    // -----------------------------------------------------------------------
    // 2. 守備の配置と役割
    // -----------------------------------------------------------------------
    const initialPosMap: Record<string, [number, number, number]> = {
      P: [0.12, 0.25, -MOUND_DISTANCE],
      C: [0.05, 0.02, 1.22],
    };
    for (const f of fielders) initialPosMap[f.role] = [f.initialPos.x, f.initialPos.y, f.initialPos.z];
    const primaryRole =
      primaryFielderRoleOverride ??
      (isFoul && interceptPos.z > 1.5 && Math.abs(interceptPos.x) < 13.5
        ? 'C'
        : nearestFielder
          ? nearestFielder.role
          : 'SS');
    const plans = computeInfieldFielderActions(
      {
        interceptPos: { x: interceptPos.x, y: interceptPos.y, z: interceptPos.z },
        nearestFielderRole: primaryRole,
        hasInfieldThrow,
        isDoublePlay,
        baseDiag: BASE_DIAG,
        inPlayOutcome: inPlay,
        stadium: currentStadiumSpec,
        diveFielderRole,
        divePos,
      },
      initialPosMap,
    );
    if (steal) {
      for (const [role, p] of Object.entries(initialPosMap)) {
        plans[role] = { role, action: role === 'C' ? 'FIELDING' : 'HOLD', targetPos: { x: p[0], y: p[1], z: p[2] }, speedMultiplier: 1 };
      }
    }
    const coverBase = (role: string, base: 1 | 2 | 3 | 4) => {
      const p = catchPosOf[base];
      plans[role] = { role, action: 'BASE_COVER', targetPos: { x: p.x, y: 0.02, z: p.z }, speedMultiplier: 1.0 };
    };

    const primaryMetrics = calcFielderThrowMetrics(attrsOf(primaryRole));
    const clampedOrigin = clampFieldPositionToWalls(
      interceptPos.x, interceptPos.z, currentStadiumSpec, FIELDER_CLEARANCE_CATCH_M,
    );
    const throwOrigin = new THREE.Vector3(clampedOrigin.x, 1.7, clampedOrigin.z);
    const catchSpot = new THREE.Vector3(clampedOrigin.x, 0.02, clampedOrigin.z);

    // -----------------------------------------------------------------------
    // 3. 送球（だれが・いつ放し・いつどこへ届くか）
    // -----------------------------------------------------------------------
    interface ThrowLeg {
      thrower: string;
      receiver: string;
      base: 1 | 2 | 3 | 4 | null;
      /** 手を離れる時刻・届く時刻・触塁やタッチが済む時刻 */
      t0: number;
      t1: number;
      touchSec: number;
      origin: THREE.Vector3;
      goal: THREE.Vector3;
      idealGoal: THREE.Vector3;
      isOneHop: boolean;
      isWild: boolean;
      vertM: number;
      originFixed: boolean;
    }
    const legs: ThrowLeg[] = [];
    const addLeg = (
      thrower: string, receiver: string, base: ThrowLeg['base'], t0: number, flightSec: number,
      origin: THREE.Vector3, ideal: THREE.Vector3,
      sc?: { sideM: number; vertM: number; isOneHop: boolean; isWildError?: boolean; receiveDelaySec?: number },
    ) => {
      const goal = v3(scatteredGoal(origin, ideal, sc));
      legs.push({
        thrower, receiver, base, t0, t1: t0 + flightSec, touchSec: t0 + flightSec + (sc?.receiveDelaySec ?? 0),
        origin: origin.clone(), goal, idealGoal: ideal.clone(),
        isOneHop: Boolean(sc?.isOneHop), isWild: Boolean(sc?.isWildError), vertM: sc?.vertM ?? 0, originFixed: false,
      });
    };

    const forcedElsewhere = !isDoublePlay ? moves.find((m) => m.from !== 0 && m.out) : undefined;
    const is1BUnassisted =
      hasInfieldThrow && !isDoublePlay && !forcedElsewhere && primaryRole === '1B' &&
      Math.hypot(catchSpot.x - catchPosOf[1].x, catchSpot.z - catchPosOf[1].z) < 4.2;

    if (steal) {
      const base = (steal.from + 1) as 2 | 3;
      const receiver = base === 2 ? 'SS' : '3B';
      coverBase(receiver, base);
      if (base === 2) plans['2B'] = { role: '2B', action: 'THROW_BACKUP', targetPos: { x: 3.2, y: 0.02, z: -(BASE_DIAG * 2 + 3) }, speedMultiplier: 0.9 };
      const origin = new THREE.Vector3(0.1, 1.75, 0.7);
      const goal = catchPosOf[base].clone();
      goal.y = 0.55;
      const t0 = ballInterceptSec + primaryMetrics.transferSec * 0.78;
      addLeg('C', receiver, base, t0, calcThrowFlightTimeSec(origin.distanceTo(goal), primaryMetrics.throwSpeedMps * 1.08), origin, goal);
      legs[0].touchSec = legs[0].t1 + 0.12;
    } else if (hasInfieldThrow && isDoublePlay) {
      const pivotRole = primaryRole === 'SS' || primaryRole === '3B' ? '2B' : 'SS';
      const pivot = calcFielderThrowMetrics(attrsOf(pivotRole));
      const leg1 = Math.max(0.24, calcThrowFlightTimeSec(
        Math.hypot(throwOrigin.x - catchPosOf[2].x, throwOrigin.z - catchPosOf[2].z), primaryMetrics.throwSpeedMps));
      const leg2 = Math.max(0.28, calcThrowFlightTimeSec(BASE_DISTANCE, pivot.throwSpeedMps));
      const natural0 = trk?.throwReleaseSec ?? ballInterceptSec + primaryMetrics.transferSec * 0.84;
      // 判定上の完了時刻が分かっていれば、中継のターン時間で差を吸収して必ずその時刻に届かせる
      const end = trk?.throwEndSec !== undefined ? trk.throwEndSec - (throwScatter?.receiveDelaySec ?? 0) : undefined;
      const turn = end !== undefined ? Math.max(0.3, end - natural0 - leg1 - leg2) : pivot.relayTurnSec;
      addLeg(primaryRole, pivotRole, 2, natural0, leg1, throwOrigin, catchPosOf[2]);
      const o2 = catchPosOf[2].clone().setY(1.6);
      addLeg(pivotRole, '1B', 1, natural0 + leg1 + turn, leg2, o2, catchPosOf[1], throwScatter);
      if (primaryRole === '1B') legs[1].receiver = 'P';
      else if (primaryRole !== 'P') {
        plans.P = { role: 'P', action: 'THROW_BACKUP', targetPos: { x: 2.2, y: 0.02, z: -14.4 }, speedMultiplier: 0.6 };
      }
    } else if (hasInfieldThrow && !is1BUnassisted) {
      const base = (forcedElsewhere?.to ?? 1) as 1 | 2 | 3 | 4;
      const goal = catchPosOf[base];
      const flight = Math.max(0.3, calcThrowFlightTimeSec(
        Math.hypot(throwOrigin.x - goal.x, throwOrigin.z - goal.z), primaryMetrics.throwSpeedMps));
      const t0 = trk?.throwReleaseSec ?? ballInterceptSec + primaryMetrics.transferSec;
      let receiver = '1B';
      if (base === 1) {
        if (primaryRole !== '1B' && primaryRole !== 'P') {
          // 一塁手が塁に入れるときは、投手は塁へ行かず打球側へ寄って次に備える
          plans.P = {
            role: 'P', action: 'THROW_BACKUP',
            targetPos: catchSpot.x > 3 ? { x: 9.5, y: 0.02, z: -16.5 } : { x: -1.6, y: 0.02, z: -14.6 }, speedMultiplier: 0.6,
          };
        }
        if (primaryRole === '1B') {
          // 投手か二塁手のうち、一塁へ先に着ける方が入る
          const eta = (role: string) => {
            const p = initialPosMap[role];
            return solveSprintTimeForDistance(
              Math.hypot(p[0] - goal.x, p[2] - goal.z), buildFielderMoveProfile(attrsOf(role), 1, false)) + (role === 'P' ? 0.35 : 0);
          };
          receiver = eta('P') <= Math.max(eta('2B'), t0 + flight) ? 'P' : '2B';
          if (receiver === '2B') {
            coverBase('2B', 1);
            plans.P = { role: 'P', action: 'THROW_BACKUP', targetPos: { x: 12, y: 0.02, z: -13.5 }, speedMultiplier: 0.9 };
          } else {
            coverBase('P', 1);
          }
        }
      } else {
        receiver = base === 2 ? (primaryRole === 'SS' || catchSpot.x < 0 ? '2B' : 'SS') : base === 3 ? (primaryRole === '3B' ? 'SS' : '3B') : (primaryRole === 'C' ? 'P' : 'C');
        coverBase(receiver, base);
      }
      addLeg(primaryRole, receiver, base, t0, flight, throwOrigin, goal, base === 1 ? throwScatter : undefined);
      if (base !== 1) legs[0].touchSec = legs[0].t1 + 0.1;
    } else if (!isFoul && !isHR && !isError && !hasInfieldThrow) {
      const home = trk?.homeThrow;
      const isHit = !isOutOutcome;
      if (home || isHit) {
        const base: 2 | 3 | 4 = home ? 4 : is3B ? 3 : 2;
        const goal = catchPosOf[base];
        const plan = home?.plan ?? trk?.outfieldRelay ?? planOutfieldReturnThrow({
          retPos: { x: throwOrigin.x, y: 1.15, z: throwOrigin.z },
          targetBasePos: { x: goal.x, y: goal.y, z: goal.z },
          ofRole: (primaryRole as DefenseRole) || 'CF',
          ofAttrs: attrsOf(primaryRole),
          relaySSAttrs: attrsOf('SS'),
          relay2BAttrs: attrsOf('2B'),
          receiverFielding: attrsOf('SS').fielding,
          isDeepChase: Math.hypot(throwOrigin.x, throwOrigin.z) >= 74.0,
          pressureLevel: 0.48,
          rng: new Rng(`of-relay-fallback-${Date.now()}-${Math.random()}`),
        });
        const t0 = home
          ? ballInterceptSec + home.transferSec
          : trk?.throwReleaseSec ?? ballInterceptSec + primaryMetrics.transferSec * 0.92;
        const relayRole = plan.relayRole;
        const receiver = base === 4 ? 'C' : base === 3 ? '3B' : relayRole === 'SS' ? '2B' : 'SS';
        if (receiver !== primaryRole) coverBase(receiver, base);
        if (plan.useRelay && relayRole !== primaryRole) {
          const rp = clampFieldPositionToWalls(plan.relayPos.x, plan.relayPos.z, currentStadiumSpec, FIELDER_CLEARANCE_BACKUP_M);
          plans[relayRole] = { role: relayRole, action: 'CUTOFF', targetPos: { x: rp.x, y: 0.02, z: rp.z }, speedMultiplier: 1.0 };
          const relayAt = new THREE.Vector3(rp.x, 1.35, rp.z);
          addLeg(primaryRole, relayRole, null, t0, plan.leg1FlightSec, throwOrigin, relayAt, { ...plan.leg1Scatter, isWildError: false });
          addLeg(relayRole, receiver, base, t0 + plan.leg1FlightSec + plan.relayTurnSec, plan.leg2FlightSec,
            legs[0].goal.clone().setY(1.7), goal, plan.leg2Scatter);
        } else {
          addLeg(primaryRole, receiver, base, t0, plan.leg1FlightSec, throwOrigin, goal, plan.leg1Scatter);
        }
        if (base === 4) legs[legs.length - 1].touchSec += 0.12;
      }
    }

    const lastLeg = legs[legs.length - 1] as ThrowLeg | undefined;
    const unassistedTouchSec = is1BUnassisted
      ? trk?.throwEndSec ?? ballInterceptSec + 0.6
      : Infinity;
    const throwStartSec = legs[0]?.t0 ?? ballInterceptSec;
    const throwEndSec = is1BUnassisted ? unassistedTouchSec : lastLeg?.touchSec ?? ballInterceptSec;
    const ballAtBase: Partial<Record<1 | 2 | 3 | 4, number>> = {};
    for (const l of legs) if (l.base !== null && !l.isWild) ballAtBase[l.base] = l.touchSec;
    if (is1BUnassisted) ballAtBase[1] = unassistedTouchSec;

    // -----------------------------------------------------------------------
    // 4. 走者の時間割
    // -----------------------------------------------------------------------
    const batterProfile = buildRunnerSprintProfile(runParams.speed, runParams.accel, runParams.reaction, runParams.bats);
    // バントは構えから走り出す分だけ遅れる。記録上アウトなら、送球より先には着かせない
    const batterIsOut = moves.some((m) => m.from === 0 && m.out);
    const naturalFirstSec = solveSprintTimeForDistance(batterProfile.effectiveFirstBaseDist, batterProfile);
    const firstBaseArrivalSec =
      batterIsOut && ballAtBase[1] !== undefined ? Math.max(naturalFirstSec, ballAtBase[1] + 0.08) : naturalFirstSec;
    const runCtx: PlayRunContext = {
      outcome: inPlay,
      isFoul,
      bats: runParams.bats,
      firstBaseArrivalSec,
      interceptSec: ballInterceptSec,
      firstImpactSec: sim.firstImpactTimeSec,
      hasInfieldThrow,
      ballAtBase,
      outsBefore: trk?.outsBefore ?? 0,
      isAirBall: trk?.trajectoryType ? trk.trajectoryType !== 'GROUNDER' : sim.apexHeightM > 3,
    };
    const batterMove = moves.find((m) => m.from === 0) ?? {
      from: 0 as const, to: 1 as const, out: isOutOutcome, ...batterLegs,
    };
    interface RunnerActor {
      rig: AnimatedBatter3D;
      tl: RunnerTimeline;
      move: RunnerMove;
      cycleRad: number;
      isBatter: boolean;
      puffAt: number;
      hopIn: boolean;
    }
    const runners: RunnerActor[] = [];
    if (!steal) {
      runners.push({
        rig: batter, tl: planBatterRunner(runCtx, batterMove), move: batterMove, cycleRad: 0, isBatter: true, puffAt: 0, hopIn: false,
      });
    }
    for (const m of moves) {
      if (m.from === 0) continue;
      const tl = steal && steal.from === m.from
        ? planStealRunner(m, legs[0]?.touchSec ?? 2)
        : planBaseRunner(steal ? { ...runCtx, isFoul: true } : runCtx, m);
      runners.push({ rig: baseRunners[`b${m.from}`], tl, move: m, cycleRad: m.from * 1.4, isBatter: false, puffAt: 0, hopIn: false });
    }
    const batterTl = runners[0].tl;
    const scorers = runners.filter((r) => r.move.to === 4 && !r.move.out);
    const lastScoreSec = isHR ? 0 : Math.max(0, ...scorers.map((r) => r.tl.arriveSec));

    if (scorers.length > 0 && !legs.some((l) => l.base === 4) && primaryRole !== 'C') {
      // 返球の来ない生還では、捕手は走者の通り道を空ける
      plans.C = { role: 'C', action: 'THROW_BACKUP', targetPos: { x: -1.0, y: 0.02, z: 1.9 }, speedMultiplier: 0.8 };
    }

    // -----------------------------------------------------------------------
    // 5. 野手の時間割
    // -----------------------------------------------------------------------
    const isAerial = !isFoul && isOutOutcome && !hasInfieldThrow && !steal;
    const catchY = interceptPos.y;
    const gloveAtIntercept = new THREE.Vector3(interceptPos.x, Math.max(0.08, catchY), interceptPos.z);
    const isGroundCatch = !isAerial && catchY < 0.95;
    type PrimaryStyle = 'SET' | 'RUNNING' | 'DIVE' | 'JUMP' | 'WALL';
    interface FielderTrack {
      role: string;
      group: THREE.Group;
      setMotion: (p: FielderMotionParams) => void;
      aimGlove: (target: THREE.Vector3, w: number) => void;
      rig: AnimatedFielder3D | null;
      plan: FielderActionPlan;
      tl: RunnerTimeline;
      cycleRad: number;
      clearanceM: number;
    }
    let primaryStyle: PrimaryStyle = 'SET';

    const buildFielderTimeline = (role: string, plan: FielderActionPlan, start: THREE.Vector3): RunnerTimeline => {
      const tl = new RunnerTimeline();
      const from = { x: start.x, z: start.z };
      const hold = (sec: number, p: { x: number; z: number }) => tl.hold(sec, p, -p.x, -p.z || 1, 'STAND');
      const isPrimary = plan.action === 'FIELDING';
      const attrs = attrsOf(role);

      if (role === 'C' && steal) {
        hold(60, from);
        return tl;
      }
      if (isFoul && !isPrimary) {
        hold(60, from);
        return tl;
      }

      if (isPrimary) {
        const profile = buildEffectiveFielderProfile(attrs, role, !isGroundCatch);
        const go = { ...profile, tReact: 0 };
        const dx = catchSpot.x - from.x;
        const dz = catchSpot.z - from.z;
        const dist = Math.hypot(dx, dz);
        const ux = dist > 0.01 ? dx / dist : 0;
        const uz = dist > 0.01 ? dz / dist : -1;
        if (isFoul) {
          // 届かなくても打球を追い、落ちたのを見て足を緩める
          primaryStyle = 'WALL';
          hold(profile.tReact, from);
          const chase = linePath(from, catchSpot);
          if (chase.length > 0.3) tl.run(chase, go, 'STOP');
          hold(60, tl.brakeAt(Math.max(profile.tReact + 0.4, ballInterceptSec + 0.1), 0.9));
          return tl;
        }
        if (isHR) {
          // 柵越え・スタンドへ入る打球：フェンス際まで追って見上げる
          primaryStyle = 'WALL';
          hold(profile.tReact, from);
          tl.run(linePath(from, catchSpot), go, 'STOP');
          hold(60, { x: catchSpot.x, z: catchSpot.z });
          return tl;
        }
        // 球の少し後ろ（本塁から見て外側）に体を入れるのが基本
        const r = Math.hypot(catchSpot.x, catchSpot.z) || 1;
        const behind = isAerial ? 0.28 : 0.42;
        const body = { x: catchSpot.x + (catchSpot.x / r) * behind, z: catchSpot.z + (catchSpot.z / r) * behind };
        const setPath = linePath(from, body);
        const setArrive = profile.tReact + (setPath.length > 0.05 ? planSprint(setPath.length, go, 'STOP').arriveSec : 0);
        const slack = ballInterceptSec - setArrive;
        if (catchY > 2.15 && !isFoul) primaryStyle = 'JUMP';
        if (setPath.length < 0.05) {
          hold(60, from);
          return tl;
        }
        if (slack >= 0.12) {
          hold(profile.tReact, from);
          tl.run(setPath, go, 'STOP');
          hold(60, body);
          return tl;
        }
        // 追いつくのがやっと：走りながら捕るか、飛びつく
        const needSec = profile.tReact + planSprint(Math.max(0.1, dist - 0.45), go, 'THROUGH').arriveSec;
        // 判定は「追いつける最も早い地点」で捕るため、余裕の無さだけでは決めない。
        // 体の正面から大きく横へ外れた打球（外野では長い距離を走った打球）に限って飛びつく
        const inLen = Math.hypot(from.x, from.z) || 1;
        const lateral = Math.abs(ux * (-from.z / inLen) + uz * (from.x / inLen));
        const isOutfielder = role === 'LF' || role === 'CF' || role === 'RF';
        const stretched = isBunt ? false : isOutfielder ? isAerial && dist > 13 : dist > 4.6 && lateral > 0.72;
        const wantsDive = primaryStyle !== 'JUMP' && stretched && needSec > ballInterceptSec + 0.02 && catchY < 1.5 && !isFoul;
        const reach = wantsDive ? 0.95 : 0.4;
        if (wantsDive) primaryStyle = 'DIVE';
        else if (primaryStyle !== 'JUMP') primaryStyle = 'RUNNING';
        const stop = { x: catchSpot.x - ux * Math.min(reach, dist * 0.8), z: catchSpot.z - uz * Math.min(reach, dist * 0.8) };
        const path = linePath(from, stop);
        if (path.length < 0.05) {
          hold(60, from);
          return tl;
        }
        hold(Math.min(profile.tReact, ballInterceptSec * 0.4), from);
        tl.run(path, go, 'THROUGH', ballInterceptSec);
        const after = tl.brakeAt(ballInterceptSec - 0.002, wantsDive ? 0.28 : 0.7);
        hold(60, after);
        return tl;
      }

      if (plan.action === 'HOLD') {
        hold(60, from);
        return tl;
      }

      const profile = buildFielderMoveProfile(attrs, plan.speedMultiplier, false);
      const go = { ...profile, tReact: 0 };
      const target = clampFieldPositionToWalls(plan.targetPos.x, plan.targetPos.z, currentStadiumSpec, FIELDER_CLEARANCE_BACKUP_M);
      const goal = { x: target.x, z: target.z };
      const path = linePath(from, goal);
      const recv = legs.find((l) => l.receiver === role);
      // 投手は投げ終わりの体勢から立ち直ってから動く
      const react = role === 'P' ? Math.max(0.55, profile.tReact) : profile.tReact;
      hold(react, from);
      if (plan.action === 'INTERCEPT_ATTEMPT') {
        // 抜けていく打球へ飛びつくが届かない
        const tl2 = tl.run(path, go, 'THROUGH');
        const p = tl2.brakeAt(tl2.arriveSec - 0.002, 0.3);
        hold(60, p);
        return tl;
      }
      if (path.length > 0.1) {
        const natural = tl.endSec + planSprint(path.length, go, 'STOP').arriveSec;
        // 送球を受ける人は、できるだけ球より先に塁へ入る（常識外れの速さにはしない）
        const deadline = recv ? recv.t1 - 0.08 : Infinity;
        const fastest = tl.endSec + (natural - tl.endSec) / 1.18;
        tl.run(path, go, 'STOP', natural > deadline ? Math.max(fastest, deadline) : natural);
      }
      if (recv) {
        // 送球が横へ逸れたら、届く範囲を超える分だけ足を運ぶ
        const sx = recv.goal.x - recv.idealGoal.x;
        const sz = recv.goal.z - recv.idealGoal.z;
        const side = Math.hypot(sx, sz);
        const reachable = 0.62;
        if (side > reachable && tl.endSec < recv.t1 - 0.12) {
          const readAt = recv.t0 + (recv.t1 - recv.t0) * 0.25;
          if (readAt > tl.endSec) hold(readAt - tl.endSec, goal);
          // 塁に入っている人は、足を塁に残せる範囲までしか動かない
          const shift = recv.isWild ? Math.min(side, 2.0) - reachable : Math.min(side - reachable, recv.base !== null ? 0.55 : 9);
          const k = shift / side;
          const to = { x: goal.x + sx * k, z: goal.z + sz * k };
          const p = linePath(goal, to);
          tl.run(p, { ...go, tau: 0.28 }, 'STOP', Math.max(recv.t1 - 0.03, tl.endSec + 0.25));
          if (!recv.isWild && recv.base !== null) {
            hold(0.2, to);
            tl.jog(linePath(to, goal), 3.2);
          } else {
            hold(60, to);
          }
        }
      }
      const at = tl.sample(tl.endSec);
      hold(60, { x: at.x, z: at.z });
      return tl;
    };

    const tracks: FielderTrack[] = [];
    const addTrack = (
      role: string, group: THREE.Group, setMotion: FielderTrack['setMotion'], aimGlove: FielderTrack['aimGlove'], rig: AnimatedFielder3D | null, start: THREE.Vector3,
    ) => {
      const plan = plans[role] ?? {
        role, action: 'HOLD' as const, targetPos: { x: start.x, y: start.y, z: start.z }, speedMultiplier: 1.0,
      };
      tracks.push({
        role, group, setMotion, aimGlove, rig, plan, tl: buildFielderTimeline(role, plan, start), cycleRad: tracks.length * 0.85,
        clearanceM: plan.action === 'FIELDING' ? FIELDER_CLEARANCE_CATCH_M : FIELDER_CLEARANCE_BACKUP_M,
      });
    };
    for (const f of fielders) addTrack(f.role, f.group, (p) => f.rig.setMotion(p), f.rig.aimGlove, f.rig, f.initialPos);
    addTrack('C', inPlayCatcher.group, (p) => inPlayCatcher.setMotion(p), inPlayCatcher.aimGlove, inPlayCatcher, new THREE.Vector3(0.05, 0.02, 1.22));
    let pitcherFielding = false;
    const pBones = pitcher.rigBones;
    if (pBones) {
      const pitcherRig = {
        ...pBones,
        legLens: { hipDrop: Math.max(0, -pBones.rHipBone.position.y), thigh: 0.46, shin: 0.44, sole: 0.06 },
      };
      addTrack('P', pitcher.group, (p) => {
        pitcherFielding = true;
        applyFielderRigMotion(pitcherRig, p);
        pitcher.blendIntoFielding(p.dtSec ?? 0.016);
      }, (target, w) => aimGloveAt(pitcherRig, target, w), null, new THREE.Vector3(0.12, 0.25, -MOUND_DISTANCE));
    }
    const trackOf = (role: string) => tracks.find((t) => t.role === role);
    const primaryTrack = trackOf(primaryRole) ?? tracks[0];

    // -----------------------------------------------------------------------
    // 6. カメラの割り付けと、プレー全体の長さ
    // -----------------------------------------------------------------------
    const closePlayMarginSec = hasInfieldThrow ? Math.abs(throwEndSec - firstBaseArrivalSec) : Infinity;
    const useCrucialCam = shouldTriggerFirstBaseCrucialCamera({
      inPlayOutcome: inPlay, hasInfieldThrow, isDoublePlay, isFinalOut, closePlayMarginSec,
    });
    const broadcastRigs = computeBroadcastRigPositions(currentStadiumSpec, BASE_DIAG);
    const broadcastCtrl = createBroadcastCameraController();
    // 打った直後は投球画面のまま、振り抜きと走り出しを見せてから切り替える
    const cutsBetweenCams = currentInPlayCameraStyle === 'TV_BROADCAST' || currentInPlayCameraStyle === 'DYNAMIC';
    const cutSec = !handover || !cutsBetweenCams
      ? 0
      : steal
        ? 0.12
        : isBunt || (trk?.exitVelocityKmh ?? 120) < 75
          ? 0.42
          : currentInPlayCameraStyle === 'DYNAMIC'
            ? 0.62
            : 0.74;
    // 走者が還ってくる場面は、送球が落ち着いたあと（または本塁のクロスプレー）で本塁寄りの画に切り替える
    const homeThrowLeg = legs.find((l) => l.base === 4);
    const wantsHomeShot =
      cutsBetweenCams && !isHR && !isFoul &&
      (homeThrowLeg !== undefined || (scorers.length > 0 && lastScoreSec > throwStartSec + 1.6));
    const homeShotFrom = !wantsHomeShot
      ? Infinity
      : homeThrowLeg
        ? Math.max(ballInterceptSec + 0.4, (scorers[0]?.tl.arriveSec ?? homeThrowLeg.t1) - 1.9)
        : Math.max(
            throwStartSec + 1.0,
            Math.min(...scorers.map((r) => r.tl.arriveSec).filter((t) => t > throwStartSec + 1.6)) - 2.8,
          );
    // 本塁打は、打球がスタンドに入ったのを見届けたら、三塁を回って還ってくる場面へつなぐ
    const hrCutSec = isHR ? sim.firstImpactTimeSec + 1.5 : Infinity;
    //（1つの視点で見続けるモードでは、走者が瞬間移動して見えるので時間を飛ばさない）
    const hrSkipSec = isHR && cutsBetweenCams ? Math.max(0, batterTl.arriveSec - 3.6 - hrCutSec) : 0;
    const runnerClock = (t: number) => (t >= hrCutSec ? t + hrSkipSec : t);

    let resolveSec: number;
    if (steal) resolveSec = throwEndSec + 0.22;
    else if (isFoul) resolveSec = Math.min(sim.firstImpactTimeSec + 0.14, 2.05);
    else if (isHR) resolveSec = Math.max(1.55, sim.firstImpactTimeSec + 0.08);
    else if (scorers.length > 0) resolveSec = Math.max(lastScoreSec, homeThrowLeg?.touchSec ?? 0) + 0.3;
    else if (isOutOutcome && !hasInfieldThrow) resolveSec = ballInterceptSec + 0.16;
    else if (hasInfieldThrow && (isOutOutcome || forcedElsewhere)) resolveSec = throwEndSec + 0.18;
    else if (hasInfieldThrow) resolveSec = Math.max(firstBaseArrivalSec, throwEndSec + (isWildThrowError ? 0.35 : 0)) + 0.14;
    else if (isFumbleError) resolveSec = Math.max(ballInterceptSec + 0.85, firstBaseArrivalSec * 0.88);
    else if (is2B || is3B) {
      // 返球が間に合いそうなときだけ、触塁との前後を見届けてから判定する
      const closeCall = throwEndSec < batterTl.arriveSec + 1.0;
      resolveSec = Math.max(batterTl.arriveSec, closeCall ? throwEndSec : 0) + 0.15;
    }
    else resolveSec = Math.max(sim.firstImpactTimeSec + 0.32, Math.min(ballInterceptSec + 0.22, firstBaseArrivalSec * 0.9));

    const lastRunnerSec = Math.max(0, ...runners.filter((r) => r.move.to !== r.move.from && !isHR && !isFoul).map((r) => r.tl.arriveSec));
    const actionSec = isHR
      ? hrCutSec + 4.4
      : isFoul
        ? Math.max(resolveSec + 0.2, Math.min(ballInterceptSec, 4.2))
        : Math.max(
            resolveSec, isAerial && !homeThrowLeg ? ballInterceptSec + 0.4 : 0, lastRunnerSec,
            // 走者が全員止まったあとの返球は、最後まで待たない
            Math.min(throwEndSec, Math.max(lastRunnerSec, throwStartSec) + 1.6),
          );
    const totalSec = actionSec + (isFoul ? 1.0 : 1.75);

    // -----------------------------------------------------------------------
    // 7. 審判
    // -----------------------------------------------------------------------
    interface UmpCall { at: number; who: number; pose: UmpirePose; done: boolean }
    const calls: UmpCall[] = [];
    /** 0=球審, 1〜3=塁審 */
    const call = (at: number, who: number, pose: UmpirePose) => calls.push({ at, who, pose, done: false });
    const umpAt = (base: number) => (base === 4 ? 0 : base);
    if (isFoul) {
      const beyondBase = interceptPos.z < -14;
      call(resolveSec, beyondBase ? (interceptPos.x > 0 ? 1 : 3) : 0, 'FOUL');
    } else if (isHR) {
      call(resolveSec, 2, 'HOMERUN');
    } else if (isAerial) {
      const who = interceptPos.z > -12 ? 0 : interceptPos.x > 14 ? 1 : interceptPos.x < -14 ? 3 : 2;
      call(ballInterceptSec + 0.28, who, 'OUT');
    }
    if (!isFoul && !isHR && !isAerial && !steal && Math.abs(trk?.sprayAngleDeg ?? 0) > 38) {
      call(Math.max(0.5, sim.firstImpactTimeSec + 0.1), (trk?.sprayAngleDeg ?? 0) > 0 ? 1 : 3, 'FAIR');
    }
    for (const r of runners) {
      if (isAerial && r.isBatter) continue;
      if (isFoul || isHR || (r.move.to === r.move.from && !r.move.out)) continue;
      const ball = ballAtBase[r.move.to as 1 | 2 | 3 | 4];
      if (r.move.out) call(Math.max(ball ?? 0, 0) + 0.2, umpAt(r.move.to), 'OUT');
      else if (ball !== undefined && Math.abs(ball - r.tl.arriveSec) < 1.4) {
        call(Math.max(ball, r.tl.arriveSec) + 0.16, umpAt(r.move.to), 'SAFE');
      }
    }
    calls.sort((a, b) => a.at - b.at);
    sendUmpiresToPlay({
      ballX: interceptPos.x,
      ballZ: interceptPos.z,
      isAirBall: isAerial || isHR,
      hasHomePlay: scorers.length > 0 || homeThrowLeg !== undefined,
      playBases: runners.filter((r) => r.move.to !== r.move.from || r.move.out).map((r) => r.move.to),
      delaySec: handover ? 0.25 : 0,
    });

    // -----------------------------------------------------------------------
    // 8. 表示の初期化
    // -----------------------------------------------------------------------
    const tracerColor = isFoul ? 0xf59e0b : 0x00f0ff;
    tracerRibbonMat.color.setHex(tracerColor);
    ringMat.color.setHex(tracerColor);
    tracerPoints.length = 0;
    throwTracerPoints.length = 0;
    for (const m of [tracerRibbonMesh, tracerCoreRibbonMesh, throwTracerMesh, throwCoreMesh]) m.visible = false;
    landingMarker.position.set(
      isFoul ? sim.firstImpactPos.x : interceptPos.x, 0.04, isFoul ? sim.firstImpactPos.z : interceptPos.z);
    landingMarker.visible = false;
    ballGroundShadow.visible = false;
    droppedBatGroup.visible = false;

    let wideOn = false;
    const enterWide = () => {
      wideOn = true;
      setCameraMode('IN_PLAY_WIDE');
      landingMarker.visible = !isHR && !steal && runCtx.isAirBall && currentInPlayCameraStyle !== 'FIRST_PERSON';
    };
    if (cutSec <= 0) enterWide();

    const contactPos = handover?.contactPos;
    const startTime = handover?.startTime ?? performance.now();
    let prevSec = 0;
    let batReleased = false;
    let batReleaseSec = 0;
    const batFrom = new THREE.Vector3();
    const batQuat0 = new THREE.Quaternion();
    const batQuat1 = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(Math.PI / 2, 0, runParams.bats === 'L' ? -2.2 : 2.2, 'YXZ'));
    const batTo = new THREE.Vector3();
    let wildRollFrom: THREE.Vector3 | null = null;
    const bounced = new Set<number>();

    /** ボールを今だれが持っているか（飛んでいる間は null） */
    const holderAt = (t: number): string | null => {
      if (isFoul || isHR || isFumbleError) return null;
      if (t < ballInterceptSec) return null;
      if (legs.length === 0) return primaryRole;
      for (const l of legs) {
        if (t < l.t0) return l.thrower;
        if (t < l.t1) return null;
      }
      return lastLeg && !lastLeg.isWild ? lastLeg.receiver : null;
    };

    const placeBall = (p: { x: number; y: number; z: number }) => {
      ball.visible = true;
      ball.position.set(p.x, p.y, p.z);
      ball.rotation.x -= 0.6;
      ball.rotation.z += 0.23;
      ballGroundShadow.visible = wideOn;
      ballGroundShadow.position.set(p.x, 0.035, p.z);
      ballGroundShadow.scale.setScalar(THREE.MathUtils.clamp(0.62 - p.y * 0.012, 0.3, 0.62));
    };

    const now0 = () => performance.now();

    function updateBallAt(t: number) {
      if (!steal && t <= ballInterceptSec) {
        const s = sampleBattedBallAtTime(sim, t);
        const p = { x: s.x, y: s.y, z: s.z };
        if (contactPos && t < 0.16) {
          // 計算上の打点と実際に当たった位置の差を、飛び出しの一瞬で吸収する
          const w = 1 - t / 0.16;
          p.x += contactPos.x * w;
          p.y += (contactPos.y - 0.9) * w;
          p.z += (contactPos.z - 0.2) * w;
        }
        placeBall(p);
        sim.bounces.forEach((b, i) => {
          if (!bounced.has(i) && t >= b.t) {
            bounced.add(i);
            if (wideOn && b.surface === 'DIRT' && i < 3) spawnDirtPuff(b.x, b.z, now0(), 0.5);
          }
        });
        return;
      }
      if (isFumbleError && !isFoul) {
        // こぼして足元の横へ転がる
        const u = Math.min(1, (t - ballInterceptSec) / 0.9);
        const e = 1 - (1 - u) * (1 - u);
        placeBall({
          x: catchSpot.x + (catchSpot.x >= 0 ? 1.6 : -1.6) * e,
          y: 0.045 + Math.abs(Math.sin(u * Math.PI * 2)) * 0.25 * (1 - u) + Math.max(0, catchY - 0.2) * (1 - Math.min(1, u * 3)),
          z: catchSpot.z + 1.3 * e,
        });
        return;
      }
      for (const [i, l] of legs.entries()) {
        if (t < l.t0) break;
        if (t >= l.t1) continue;
        if (!l.originFixed) {
          // 実際に腕を振った手の位置から放す
          l.originFixed = true;
          const tr = trackOf(l.thrower);
          if (tr?.rig) tr.rig.getThrowHandWorldPosition(l.origin);
          else l.origin.set(tr?.group.position.x ?? l.origin.x, 1.7, tr?.group.position.z ?? l.origin.z);
          l.origin.y = THREE.MathUtils.clamp(l.origin.y, 1.1, 2.1);
          throwTracerPoints.length = 0;
        }
        const { pos, bounced: hop } = throwPosition(l.origin, l.goal, l.t1 - l.t0, t - l.t0, l.isOneHop);
        placeBall(pos);
        if (hop && !bounced.has(100 + i)) {
          bounced.add(100 + i);
          spawnDirtPuff(pos.x, pos.z, now0(), 0.9);
        }
        const last = throwTracerPoints[throwTracerPoints.length - 1];
        if (!last || last.distanceTo(ball.position) > 0.25) throwTracerPoints.push(ball.position.clone());
        return;
      }
      if (lastLeg?.isWild && t >= lastLeg.t1) {
        // 悪送球：後ろへ抜けて転がっていく
        if (!wildRollFrom) wildRollFrom = lastLeg.goal.clone();
        const dx = lastLeg.goal.x - lastLeg.origin.x;
        const dz = lastLeg.goal.z - lastLeg.origin.z;
        const len = Math.hypot(dx, dz) || 1;
        const s = t - lastLeg.t1;
        const run = 11 * (1 - Math.exp(-s * 1.5));
        const c = clampFieldPositionToWalls(wildRollFrom.x + (dx / len) * run, wildRollFrom.z + (dz / len) * run, currentStadiumSpec, 0.25);
        const drop = Math.max(0, wildRollFrom.y + 0.6 * s - 4.9 * s * s);
        placeBall({ x: c.x, y: Math.max(0.045, drop), z: c.z });
        return;
      }
      if (isFoul || isHR) {
        const s = sampleBattedBallAtTime(sim, Math.min(t, sim.totalSimTimeSec));
        placeBall(s);
        return;
      }
      ball.visible = false;
      ballGroundShadow.visible = false;
    }

    function updateRunnersAt(t: number, dt: number) {
      const rt = runnerClock(t);
      for (const r of runners) {
        const s = r.tl.sample(rt);
        const g = r.rig.group;
        if (r.isBatter && s.posture === 'BATTING') {
          // 振り抜き（バントは構えたまま）
          if (!isBunt) batter.setPhase(0.8368 + (1 - Math.pow(1 - Math.min(1, t / 0.38), 2)) * (1 - 0.8368));
          continue;
        }
        if (r.isBatter && !batReleased) {
          batReleased = true;
          batReleaseSec = t;
          batter.getBatWorldTransform(batFrom, batQuat0);
          batTo.set(batFrom.x + (runParams.bats === 'L' ? 0.18 : -0.18), 0.045, batFrom.z + 0.3);
          droppedBatGroup.visible = true;
        }
        g.position.set(s.x, 0.02, s.z);
        const ballYaw = Math.atan2(ball.position.x - s.x, ball.position.z - s.z);
        let yaw = Math.atan2(s.dirX, s.dirZ);
        if (s.posture === 'SHUFFLE') yaw = Math.atan2(-s.x, -s.z);
        const cur = g.rotation.y;
        const diff = Math.atan2(Math.sin(yaw - cur), Math.cos(yaw - cur));
        g.rotation.y = dt <= 0 ? yaw : cur + diff * (1 - Math.exp(-dt * (s.posture === 'RUN' ? 14 : 9)));
        const headDiff = Math.atan2(Math.sin(ballYaw - g.rotation.y), Math.cos(ballYaw - g.rotation.y));
        r.cycleRad += s.posture === 'RUN'
          ? calcHumanRunCadenceRadPerSec(s.speedMps) * dt
          : s.posture === 'SHUFFLE' ? s.speedMps * 3.2 * dt : 2.0 * dt;
        r.rig.setRunnerMotion({
          posture: s.posture,
          cycleRad: r.cycleRad,
          speedMps: s.speedMps,
          slideP: s.slideP || (s.posture === 'SLIDE' ? 1 : 0),
          headYaw: headDiff,
          dtSec: dt,
        });
        if (!wideOn && !r.isBatter) continue;
        if (s.posture === 'SLIDE' && s.speedMps > 0.4) {
          spawnDirtPuff(s.x + s.dirX * 0.4, s.z + s.dirZ * 0.4, now0(), 1.15);
        } else if (s.posture === 'RUN' && s.speedMps > 4 && t - r.puffAt > 0.24) {
          r.puffAt = t;
          if (isOnInfieldDirt(s.x, s.z)) spawnDirtPuff(s.x - s.dirX * 0.3, s.z - s.dirZ * 0.3, now0(), 0.45);
        }
      }
      if (batReleased) {
        const u = Math.min(1, (t - batReleaseSec) / 0.5);
        droppedBatGroup.position.lerpVectors(batFrom, batTo, u);
        droppedBatGroup.position.y = Math.max(0.045, batFrom.y + 1.2 * u * 0.5 - (batFrom.y + 0.6 - 0.045) * u * u);
        droppedBatGroup.quaternion.copy(batQuat0).slerp(batQuat1, Math.min(1, u * 1.15));
      }
    }

    const settleSec = Math.max(actionSec, throwEndSec) + 0.35;

    function motionOf(tr: FielderTrack, t: number, s: RunnerSample): { motion: FielderMotionParams; faceX: number; faceZ: number } {
      const idle = t * 1.9 + tr.cycleRad * 0.25;
      const role = tr.role;
      const px = s.x;
      const pz = s.z;
      let faceX = ball.position.x - px;
      let faceZ = ball.position.z - pz;
      if (Math.hypot(faceX, faceZ) < 0.7) {
        faceX = -px;
        faceZ = -pz;
      }
      const holding = holderAt(t) === role;
      const moving = s.speedMps > 0.5;

      // --- 送球する人 ---
      const legIdx = legs.findIndex((l) => l.thrower === role && t < l.t0 + 0.55);
      const outLeg = legIdx >= 0 ? legs[legIdx] : undefined;
      if (outLeg) {
        const gotAt = legIdx === 0 ? ballInterceptSec : legs[legIdx - 1].t1;
        const absorb = legIdx === 0
          ? primaryStyle === 'DIVE' ? 0.42 : Math.min(0.26, (outLeg.t0 - gotAt) * 0.3)
          : 0.04;
        if (t >= gotAt + absorb) {
          const span = Math.max(0.1, outLeg.t0 - gotAt - absorb);
          const p = t < outLeg.t0 ? 0.55 * ((t - gotAt - absorb) / span) : 0.55 + 0.45 * Math.min(1, (t - outLeg.t0) / 0.5);
          return {
            motion: { mode: 'THROW', throwProgress: p, hasBall: t < outLeg.t0 && p > 0.08 },
            faceX: outLeg.goal.x - px, faceZ: outLeg.goal.z - pz,
          };
        }
      }

      // --- 送球を受ける人 ---
      const inLeg = legs.find((l) => l.receiver === role && t > l.t0 - 0.35 && t < l.touchSec + 0.75);
      if (inLeg && !moving) {
        const fx = inLeg.origin.x - px;
        const fz = inLeg.origin.z - pz;
        const tagRunner = runners.find((r) => r.move.to === inLeg.base && r.tl.slideStartSec < Infinity && !r.isBatter);
        const isForce = isDoublePlay || (inLeg.base !== null && inLeg.base !== 1 && Boolean(forcedElsewhere) && !steal);
        if (t >= inLeg.t1 && tagRunner && !isForce && !inLeg.isWild && inLeg.base !== null && inLeg.base !== 1) {
          const at = tagRunner.tl.sample(runnerClock(t));
          return {
            motion: { mode: 'TAG', actionP: Math.min(1, (t - inLeg.t1) / 0.18), hasBall: false },
            faceX: at.x - px || fx, faceZ: at.z - pz || fz,
          };
        }
        const near = t > inLeg.t1 - 0.45;
        const high = inLeg.isWild || inLeg.vertM > 0.75;
        const low = inLeg.isOneHop || inLeg.goal.y < 0.7;
        let mode: FielderMotionParams['mode'] = 'READY';
        if (high && near) mode = 'JUMP_CATCH';
        else if (low && near) mode = 'CATCH_GROUND';
        else if (inLeg.base === 1 && near) mode = 'STRETCH_1B';
        else if (near) mode = 'CATCH_HIGH';
        return {
          motion: { mode, actionP: Math.min(1, Math.max(0, 0.5 + (t - inLeg.t1) / 0.7)), cycleRad: idle, hasBall: false },
          faceX: fx, faceZ: fz,
        };
      }

      // --- 打球を処理する人 ---
      if (tr.plan.action === 'FIELDING' && !steal) {
        if (primaryStyle === 'WALL' && !moving) {
          return { motion: { mode: 'LOOK_UP_WALL', cycleRad: idle }, faceX, faceZ };
        }
        const until = ballInterceptSec - t;
        const face = { faceX: -px, faceZ: -pz };
        if (!isFoul && primaryStyle === 'DIVE' && until < 0.3 && until > -0.55) {
          return {
            motion: { mode: 'DIVE', actionP: 0.45 * (1 - until / 0.3) },
            faceX: s.speedMps > 0.2 ? s.dirX : Math.sin(tr.group.rotation.y),
            faceZ: s.speedMps > 0.2 ? s.dirZ : Math.cos(tr.group.rotation.y),
          };
        }
        if (!isFoul && primaryStyle === 'JUMP' && until < 0.35 && until > -0.35) {
          return { motion: { mode: 'JUMP_CATCH', actionP: 0.5 - until / 0.7 }, ...face };
        }
        const prep = isGroundCatch ? 0.42 : 0.6;
        if (!isFoul && until < prep && until > -0.4 && (!moving || until < 0.24)) {
          const mode = isGroundCatch ? 'CATCH_GROUND' : 'CATCH_HIGH';
          return {
            motion: { mode, hasBall: false },
            faceX: moving ? s.dirX : face.faceX, faceZ: moving ? s.dirZ : face.faceZ,
          };
        }
      }
      if (tr.plan.action === 'INTERCEPT_ATTEMPT') {
        const since = t - tr.tl.arriveSec;
        if (since > -0.12 && since < 1.0) {
          return {
            motion: { mode: 'DIVE', actionP: Math.min(1, 0.2 + (since + 0.12) / 0.5) },
            faceX: Math.sin(tr.group.rotation.y), faceZ: Math.cos(tr.group.rotation.y),
          };
        }
      }

      // --- 移動中：前へは走り、短い横・後ろの移動は球を見たまま動く ---
      if (moving) {
        const fLen = Math.hypot(faceX, faceZ) || 1;
        const forward = (s.dirX * faceX + s.dirZ * faceZ) / fLen;
        if (s.speedMps < 3.4 && forward < 0.55) {
          return {
            motion: { mode: forward < -0.6 ? 'BACKPEDAL' : 'SHUFFLE', cycleRad: tr.cycleRad, speedMps: s.speedMps, hasBall: holding },
            faceX, faceZ,
          };
        }
        const yaw = Math.atan2(s.dirX, s.dirZ);
        const look = Math.atan2(faceX, faceZ) - yaw;
        return {
          motion: {
            mode: 'SPRINT', cycleRad: tr.cycleRad, speedMps: s.speedMps, hasBall: holding,
            headYaw: Math.atan2(Math.sin(look), Math.cos(look)) * 0.75,
          },
          faceX: s.dirX, faceZ: s.dirZ,
        };
      }
      const after = t > settleSec && !isError;
      const watching = tr.plan.action !== 'FIELDING' && !holding && t > (lastLeg?.t1 ?? ballInterceptSec) + 0.5;
      return {
        motion: { mode: after || holding ? 'RELAX' : watching ? 'WATCH' : 'READY', cycleRad: idle, hasBall: holding },
        faceX, faceZ,
      };
    }

    /** 捕球の前後で、グラブをどこへどれだけ伸ばすか */
    function gloveReachOf(tr: FielderTrack, t: number): { target: THREE.Vector3; w: number } | null {
      const weight = (catchSec: number) => {
        const d = t - catchSec;
        if (d < -0.34 || d > 0.42) return 0;
        const u = d < 0 ? Math.min(1, (d + 0.34) / 0.24) : Math.min(1, (0.42 - d) / 0.3);
        return u * u * (3 - 2 * u);
      };
      const recv = legs.find((l) => l.receiver === tr.role && Math.abs(t - l.t1) < 0.5);
      if (recv) {
        const w = weight(recv.t1);
        return w > 0 ? { target: recv.goal, w } : null;
      }
      if (tr.plan.action !== 'FIELDING' || steal || isFoul || isHR) return null;
      const w = weight(ballInterceptSec);
      return w > 0 ? { target: gloveAtIntercept, w } : null;
    }

    function updateFieldersAt(t: number, dt: number) {
      for (const tr of tracks) {
        const s = tr.tl.sample(t);
        if (tr.role === 'P' && !pitcherFielding && handover && t < 0.9 && s.speedMps < 0.3) {
          // 投げ終わりの動きを最後まで続ける
          handover.continuePitcher(t);
          continue;
        }
        const c = clampFieldPositionToWalls(s.x, s.z, currentStadiumSpec, tr.clearanceM);
        let y = 0.02;
        if (tr.role === 'P') {
          const d = Math.hypot(c.x, c.z + MOUND_DISTANCE);
          y = d >= 2.7 ? 0.02 : 0.02 + 0.23 * Math.max(0, 1 - d / 2.7);
        }
        tr.group.position.set(c.x, y, c.z);
        const { motion, faceX, faceZ } = motionOf(tr, t, s);
        const rate = motion.mode === 'SPRINT' ? calcHumanRunCadenceRadPerSec(s.speedMps) : s.speedMps * 3.0;
        tr.cycleRad += rate * dt;
        motion.dtSec = dt;
        const want = Math.atan2(faceX, faceZ);
        const cur = tr.group.rotation.y;
        const diff = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
        tr.group.rotation.y = dt <= 0 ? want : cur + diff * (1 - Math.exp(-dt * 11));
        tr.setMotion(motion);
        const reach = gloveReachOf(tr, t);
        if (reach) tr.aimGlove(reach.target, reach.w);
        if (motion.mode === 'DIVE' && s.speedMps > 0.6 && wideOn) spawnDirtPuff(c.x, c.z, now0(), 1.0);
      }
    }

    function updateTracers(t: number) {
      // 寄った画では細く、引いた画では見える太さに
      const viewH = 2 * camera.position.distanceTo(ball.position) * Math.tan((camera.fov * Math.PI) / 360);
      const lineW = THREE.MathUtils.clamp(viewH * 0.0058, 0.05, 0.26);
      const caught = !isFoul && !isHR && t > ballInterceptSec + 0.06;
      const hideTrail = currentInPlayCameraStyle === 'FIRST_PERSON';
      const rawTrail = steal || !wideOn || caught || hideTrail ? [] : sampleSpeedScaledTrail(sim, t, ballInterceptSec, 0.24);
      const on = rawTrail.length >= 2;
      if (on) {
        tracerPoints.length = 0;
        for (const pt of rawTrail) tracerPoints.push(new THREE.Vector3(pt.x, pt.y, pt.z));
        updateRibbonGeometry(tracerRibbonGeo, tracerPoints, lineW, camera.position, true);
        updateRibbonGeometry(tracerCoreRibbonGeo, tracerPoints, lineW * 0.4, camera.position, true);
      }
      tracerRibbonMesh.visible = on;
      tracerCoreRibbonMesh.visible = on;

      const flying = legs.find((l) => t >= l.t0 && t < l.t1 + 0.2);
      const tail = !flying ? 0 : t < flying.t1 ? 5.5 : 5.5 * (1 - (t - flying.t1) / 0.2);
      const trimmed = wideOn && !hideTrail ? trimPolylineTail(throwTracerPoints, tail) : [];
      const show = trimmed.length >= 2;
      if (show) {
        updateRibbonGeometry(throwTracerGeo, trimmed, lineW * 0.8, camera.position, true);
        updateRibbonGeometry(throwCoreGeo, trimmed, lineW * 0.32, camera.position, true);
      }
      throwTracerMesh.visible = show;
      throwCoreMesh.visible = show;
    }

    let crucialNow = false;
    let shotStyle: InPlayCameraStyle = currentInPlayCameraStyle;
    function updateCameraAt(t: number, dt: number) {
      if (!wideOn) {
        ball.scale.setScalar(1);
        return;
      }
      if (currentInPlayCameraStyle !== shotStyle) {
        shotStyle = currentInPlayCameraStyle;
        broadcastCtrl.reset();
      }
      // 一人称と観客席は、カットを割らずに常に同じ人・同じ席から見る（animate 側で更新）
      if (currentInPlayCameraStyle !== 'TV_BROADCAST' && currentInPlayCameraStyle !== 'DYNAMIC') {
        crucialNow = false;
        return;
      }
      const homeRunner = isHR
        ? runners[0]
        : [...scorers].sort((a, b) => a.tl.arriveSec - b.tl.arriveSec).find((r) => r.tl.arriveSec > t - 0.8) ?? scorers[0];
      const homeShot = t >= homeShotFrom || t >= hrCutSec;
      const focusRunner = homeShot && homeRunner ? homeRunner : steal ? runners.find((r) => r.move.from === steal.from) : undefined;
      const shot = evaluateInPlayCameraByStyle(currentInPlayCameraStyle, {
        simSec: t,
        ballPos: ball.position,
        interceptPos,
        ballInterceptSec,
        firstImpactSec: sim.firstImpactTimeSec,
        runnerPos: (focusRunner?.rig ?? batter).group.position,
        primaryFielderPos: primaryTrack.group.position,
        // 送球先が一塁でないプレー（封殺・盗塁）は、その塁を見せる
        firstBasePos: steal || forcedElsewhere ? catchPosOf[legs[0]?.base ?? 1] : catchPosOf[1],
        secondBasePos: catchPosOf[2],
        thirdBasePos: catchPosOf[3],
        isFoul, isHR, isExtraBase: is2B || is3B, isTriple: is3B, isOutOutcome, hasInfieldThrow: hasInfieldThrow || Boolean(steal), isDoublePlay,
        throwStartSec: steal ? -1 : throwStartSec, throwEndSec,
        useCrucial1BCam: useCrucialCam,
        rigs: broadcastRigs,
        homeShot,
      });
      broadcastCtrl.applyToCamera(camera, cameraTarget, shot, dt);
      scaleBallForView();
      crucialNow = currentInPlayCameraStyle === 'DYNAMIC' && useCrucialCam && shot.camId === 'DUGOUT_3B';
    }

    // 効果音
    const sounds: Array<{ at: number; play: () => void; done: boolean }> = [];
    const sound = (at: number, play: () => void) => {
      if (Number.isFinite(at)) sounds.push({ at, play, done: false });
    };
    if (!steal) {
      if (sim.hitFenceWall || sim.clearedFenceHR || (isFoul && sim.firstImpactTimeSec > 0.45)) {
        sound(sim.firstImpactTimeSec, () => sfx.playFenceOrBounce(true));
      } else if (!isHR && !isOutOutcome && !hasInfieldThrow && sim.firstImpactTimeSec > 0.25) {
        sound(sim.firstImpactTimeSec, () => sfx.playFenceOrBounce(false));
      }
      if (!isHR && !isFoul && !isFumbleError) sound(ballInterceptSec, () => sfx.playFielderGlove(isGroundCatch));
    }
    for (const l of legs) if (!l.isWild) sound(l.t1, () => sfx.playFielderGlove(false));

    // 右下ダイヤモンド表示用：打者走者が何塁ぶん進んだか
    const goalBases = isHR ? 4 : is3B ? 3 : is2B ? 2 : 1;
    const progressTable: number[] = [0];
    {
      let p = batterTl.sample(0);
      for (let t = 0.05; t <= batterTl.arriveSec + 0.05; t += 0.05) {
        const q = batterTl.sample(t);
        progressTable.push(progressTable[progressTable.length - 1] + Math.hypot(q.x - p.x, q.z - p.z));
        p = q;
      }
    }
    const progressAt = (t: number) => {
      const i = Math.min(progressTable.length - 1, Math.max(0, Math.round(t / 0.05)));
      return (progressTable[i] / Math.max(0.1, progressTable[progressTable.length - 1])) * goalBases;
    };

    function reportProgress(t: number, active: boolean) {
      if (!onRunProgress) return;
      const decided = t >= resolveSec;
      let batterState: LiveRunProgress['batterState'] = 'RUNNING';
      if (isFoul) batterState = 'FOUL_RETURN';
      else if (decided || !active) batterState = batterMove.out ? 'OUT' : 'SAFE';
      onRunProgress({
        active,
        batterBaseProgress: !active || steal ? 0 : isFoul ? Math.max(0, 0.2 * (1 - t / 1.6)) : progressAt(runnerClock(t)),
        batterState,
        playProgress: Math.min(1, t / actionSec),
        elapsedSec: Math.min(t, actionSec),
        firstBaseArrivalSec,
        inPlayOutcome: inPlay,
        ballResult: outcome.ballResult,
        crucialCameraActive: active && crucialNow,
      });
    }

    let resolved = false;
    function loop(now: number) {
      const t = Math.max(0, ((now - startTime) / 1000) * playbackSpeed);
      const first = prevSec === 0 && !handover;
      const dt = first ? 0 : Math.max(0, Math.min(0.1, t - prevSec));
      prevSec = Math.max(t, 1e-6);

      if (!wideOn && t >= cutSec) enterWide();
      updateBallAt(t);
      updateRunnersAt(t, dt);
      updateFieldersAt(t, dt);
      updateDirtPuffs(now);
      updateCameraAt(t, dt);
      updateTracers(t);

      for (const s of sounds) if (!s.done && t >= s.at) { s.done = true; s.play(); }
      for (const c of calls) {
        if (c.done || t < c.at) continue;
        c.done = true;
        umpires[c.who]?.userData.setPose?.(c.pose);
      }
      if (!resolved && t >= resolveSec) {
        resolved = true;
        onPlayResolved?.(outcome);
      }
      reportProgress(t, t < totalSec);

      if (t < totalSec) {
        currentTweenId = requestAnimationFrame(loop);
        return;
      }
      currentTweenId = null;
      setCameraMode('PITCH_VIEW');
      resetPlaySceneState();
      onComplete?.({ usedCrucialCamera: useCrucialCam });
    }
    if (handover) loop(performance.now());
    else currentTweenId = requestAnimationFrame(loop);
  }

  function playStealAnimation(
    outcome: PitchOutcome,
    onComplete?: () => void,
    onRunProgress?: (state: LiveRunProgress) => void,
    playOpts?: PitchAnimationOptions,
    handover?: ImpactHandover,
  ) {
    runBattedBallSequence({
      // 打球は無いので、時刻だけを使う空の弾道を渡す
      sim: simulateBattedBall({
        exitVelocityKmh: 40, launchAngleDeg: 0, sprayAngleDeg: 0, stadium: currentStadiumSpec, startPos: { x: 0, y: 0.9, z: 0.2 },
      }),
      outcome,
      runParams: currentBatterRunParams,
      sprintGoal: 'FIRST',
      hasInfieldThrow: false,
      isDoublePlay: false,
      isOutOutcome: false,
      nearestFielder: null,
      primaryFielderRoleOverride: 'C',
      ballInterceptSec: 0.03,
      interceptPos: new THREE.Vector3(0.05, 0.9, 1.0),
      handover,
      onComplete: () => onComplete?.(),
      onRunProgress,
      onPlayResolved: playOpts?.onPlayResolved,
    });
  }

  function findNearestFielderForPos(pos: THREE.Vector3, infieldOnly: boolean): FielderEntity | null {
    let best: FielderEntity | null = null;
    let minD = Infinity;
    for (const f of fielders) {
      if (infieldOnly && (f.role === 'LF' || f.role === 'CF' || f.role === 'RF')) continue;
      const d = f.initialPos.distanceTo(new THREE.Vector3(pos.x, f.initialPos.y, pos.z));
      if (d < minD) {
        minD = d;
        best = f;
      }
    }
    return best;
  }

  function playBattedBallAnimation(
    outcome: PitchOutcome,
    onComplete?: () => void,
    onRunProgress?: (state: LiveRunProgress) => void,
    playOpts?: PitchAnimationOptions,
    handover?: ImpactHandover
  ) {
    const trk = outcome.tracking;
    const isFoul = outcome.ballResult === 'FOUL';

    // 1. 試合エンジン (engine.ts) が既に物理軌道＆9野手捕球解決を実行済みの場合はそのメタデータをそのまま100%忠実に再生！
    if (
      !isFoul &&
      trk &&
      typeof trk.sprayAngleDeg === 'number' &&
      typeof trk.interceptTimeSec === 'number' &&
      trk.interceptPos &&
      trk.primaryFielderRole
    ) {
      const sim = simulateBattedBall({
        exitVelocityKmh: trk.exitVelocityKmh ?? 138,
        launchAngleDeg: trk.launchAngleDeg ?? 10,
        sprayAngleDeg: trk.sprayAngleDeg,
        stadium: currentStadiumSpec,
        startPos: { x: 0, y: 0.90, z: 0.2 },
      });

      const inPlay = outcome.inPlayOutcome;
      const isHR = inPlay === 'HR';
      const is3B = inPlay === '3B';
      const is2B = inPlay === '2B';
      const isDoublePlay = inPlay === 'DOUBLE_PLAY';
      const isOutOutcome =
        inPlay === 'GROUNDOUT' ||
        isDoublePlay ||
        inPlay === 'FLYOUT' ||
        inPlay === 'LINEOUT' ||
        inPlay === 'SAC_BUNT' ||
        inPlay === 'SAC_FLY';

      const interceptPos = new THREE.Vector3(trk.interceptPos.x, trk.interceptPos.y, trk.interceptPos.z);
      const nearestFielder = fielders.find((f) => f.role === trk.primaryFielderRole) ?? findNearestFielderForPos(interceptPos, Boolean(trk.hasInfieldThrow));

      const sprintGoal: 'FOUL' | 'FIRST' | 'DOUBLE' | 'TRIPLE' | 'HR' = isHR
        ? 'HR'
        : is3B
          ? 'TRIPLE'
          : is2B
            ? 'DOUBLE'
            : 'FIRST';

      runBattedBallSequence({
        sim,
        outcome,
        runParams: currentBatterRunParams,
        sprintGoal,
        hasInfieldThrow: Boolean(trk.hasInfieldThrow),
        isDoublePlay,
        isOutOutcome,
        isFinalOut: playOpts?.isFinalOut,
        nearestFielder,
        primaryFielderRoleOverride: trk.primaryFielderRole,
        diveFielderRole: trk.diveFielderRole,
        divePos: trk.divePos,
        ballInterceptSec: trk.interceptTimeSec,
        interceptPos,
        handover,
        onComplete: () => {
          if (onComplete) onComplete();
        },
        onRunProgress,
        onPlayResolved: playOpts?.onPlayResolved,
      });
      return;
    }

    // 2. ファウル打球、または開発デモボタンからの単発再生時は物理エンジンで一貫解決して再生
    if (isFoul) {
      const foulSide = Math.random() < 0.5 ? 1 : -1;
      const exitV = trk?.exitVelocityKmh ?? 116;
      const launchAngle = trk?.launchAngleDeg ?? 32;
      const sprayAngleDeg =
        typeof trk?.sprayAngleDeg === 'number'
          ? trk.sprayAngleDeg
          : foulSide * (54 + Math.random() * 26);

      const sim = simulateBattedBall({
        exitVelocityKmh: exitV,
        launchAngleDeg: launchAngle,
        sprayAngleDeg,
        stadium: currentStadiumSpec,
        startPos: { x: 0, y: 0.90, z: 0.2 },
      });
      const endSample = sampleBattedBallAtTime(sim, sim.totalSimTimeSec);
      const interceptPos = new THREE.Vector3(endSample.x, endSample.y, endSample.z);
      const nearestFielder = findNearestFielderForPos(interceptPos, false);

      runBattedBallSequence({
        sim,
        outcome,
        runParams: currentBatterRunParams,
        sprintGoal: 'FOUL',
        hasInfieldThrow: false,
        isDoublePlay: false,
        isOutOutcome: false,
        nearestFielder,
        ballInterceptSec: sim.totalSimTimeSec,
        interceptPos,
        handover,
        onComplete: () => {
          if (onComplete) onComplete();
        },
        onRunProgress,
        onPlayResolved: playOpts?.onPlayResolved,
      });
      return;
    }

    // デモ再生用（EFFECTS_TEST 等の合成 Outcome）：指定デモ種別に対応する現実的な初期条件で物理解決
    const inPlay = outcome.inPlayOutcome;
    let demoEV = trk?.exitVelocityKmh ?? 138;
    let demoLA = trk?.launchAngleDeg ?? 10;
    let demoSpray = typeof trk?.sprayAngleDeg === 'number' ? trk.sprayAngleDeg : -14;

    if (typeof trk?.sprayAngleDeg !== 'number') {
      if (inPlay === 'HR') {
        demoEV = Math.max(166, demoEV);
        demoLA = 28;
        demoSpray = (Math.random() - 0.5) * 34;
      } else if (inPlay === '2B' || inPlay === '3B') {
        demoEV = Math.max(154, demoEV);
        demoLA = 18;
        demoSpray = (Math.random() < 0.5 ? -1 : 1) * 13; // 左中間・右中間ギャップ
      } else if (inPlay === 'DOUBLE_PLAY' || inPlay === 'GROUNDOUT') {
        demoEV = 118;
        demoLA = -3;
        demoSpray = -14; // ショート正面ゴロ
      } else if (inPlay === 'SAC_BUNT') {
        demoEV = 46;
        demoLA = -10;
        demoSpray = 26;
      } else if (inPlay === 'FLYOUT' || inPlay === 'SAC_FLY') {
        demoEV = 132;
        demoLA = 29;
        demoSpray = 0;
      } else {
        // クリーンヒット単打デモ（三遊間突破）
        demoEV = 148;
        demoLA = 6;
        demoSpray = -26.5;
      }
    }

    const demoRng = new Rng(`demo-play-${Date.now()}-${Math.floor(Math.random() * 100000)}`);
    const phys = resolvePhysicalBattedBall({
      exitVelocityKmh: demoEV,
      launchAngleDeg: demoLA,
      sprayAngleDeg: demoSpray,
      stadium: currentStadiumSpec,
      defenseShift: currentDefenseShift,
      defenseAttrs: currentFielderAttributes as Partial<Record<DefenseRole, FielderFullAttributes>>,
      batterSpeed: currentBatterRunParams.speed,
      batterAccel: currentBatterRunParams.accel,
      batterReaction: currentBatterRunParams.reaction,
      batterBats: currentBatterRunParams.bats,
      outs: inPlay === 'DOUBLE_PLAY' ? 0 : 1,
      bases: { b1: inPlay === 'DOUBLE_PLAY', b2: false, b3: false },
      isBuntPlay: inPlay === 'SAC_BUNT',
      rng: demoRng,
    });

    const resolvedOutcome: PitchOutcome = {
      ...outcome,
      inPlayOutcome: inPlay === 'DOUBLE_PLAY' ? 'DOUBLE_PLAY' : phys.inPlayOutcome,
      tracking: {
        ...outcome.tracking,
        throwScatter: phys.throwScatter,
        outfieldRelay: phys.outfieldRelay,
      },
    };
    const finalInPlay = resolvedOutcome.inPlayOutcome;
    const isHR = finalInPlay === 'HR';
    const is3B = finalInPlay === '3B';
    const is2B = finalInPlay === '2B';
    const isDoublePlay = finalInPlay === 'DOUBLE_PLAY';
    const isOutOutcome =
      finalInPlay === 'GROUNDOUT' ||
      isDoublePlay ||
      finalInPlay === 'FLYOUT' ||
      finalInPlay === 'LINEOUT' ||
      finalInPlay === 'SAC_BUNT' ||
      finalInPlay === 'SAC_FLY';

    const interceptPos = new THREE.Vector3(phys.interceptPos.x, phys.interceptPos.y, phys.interceptPos.z);
    const nearestFielder = fielders.find((f) => f.role === phys.primaryFielderRole) ?? findNearestFielderForPos(interceptPos, phys.hasInfieldThrow);

    const sprintGoal: 'FOUL' | 'FIRST' | 'DOUBLE' | 'TRIPLE' | 'HR' = isHR
      ? 'HR'
      : is3B
        ? 'TRIPLE'
        : is2B
          ? 'DOUBLE'
          : 'FIRST';

    runBattedBallSequence({
      sim: phys.sim,
      outcome: resolvedOutcome,
      runParams: currentBatterRunParams,
      sprintGoal,
      hasInfieldThrow: phys.hasInfieldThrow || isDoublePlay,
      isDoublePlay,
      isOutOutcome,
      isFinalOut: playOpts?.isFinalOut,
      nearestFielder,
      primaryFielderRoleOverride: phys.primaryFielderRole,
      diveFielderRole: phys.diveFielderRole,
      divePos: phys.divePos,
      ballInterceptSec: phys.interceptTimeSec,
      interceptPos,
      handover,
      onComplete: () => {
        if (onComplete) onComplete();
      },
      onRunProgress,
      onPlayResolved: playOpts?.onPlayResolved,
    });
  }

  function playCustomBattedBallTest(opts: CustomBattedBallTestOptions) {
    if (currentTweenId !== null) {
      cancelAnimationFrame(currentTweenId);
      currentTweenId = null;
    }
    resetPlaySceneState();

    const runParams: BatterRunParams = {
      speed: opts.runnerSpeed,
      accel: opts.runnerAccel,
      reaction: opts.runnerReaction,
      bats: opts.bats,
    };
    setBatterRunParams(runParams);

    const rawSim = simulateBattedBall({
      exitVelocityKmh: opts.exitVelocityKmh,
      launchAngleDeg: opts.launchAngleDeg,
      sprayAngleDeg: opts.sprayAngleDeg,
      stadium: currentStadiumSpec,
      startPos: { x: 0, y: 0.90, z: 0.2 },
    });

    if (rawSim.isFoulDirection) {
      const endSample = sampleBattedBallAtTime(rawSim, rawSim.totalSimTimeSec);
      const interceptPos = new THREE.Vector3(endSample.x, endSample.y, endSample.z);
      const nearestFielder = findNearestFielderForPos(interceptPos, false);
      const sprintProfile = buildRunnerSprintProfile(runParams.speed, runParams.accel, runParams.reaction, runParams.bats);
      const firstBaseArrivalSec = solveSprintTimeForDistance(sprintProfile.effectiveFirstBaseDist, sprintProfile);

      const foulOutcome: PitchOutcome = {
        pitchType: 'テスト打球',
        speedKmh: 145,
        ballResult: 'FOUL',
        runsScored: 0,
        outsAdded: 0,
        description: `ファウル (初速${opts.exitVelocityKmh}km/h 仰角${opts.launchAngleDeg}° 方向${opts.sprayAngleDeg}°)`,
        tracking: {
          pitchType: 'ストレート',
          pitchSpeedKmh: 145,
          pitchZone: 'CENTER',
          exitVelocityKmh: opts.exitVelocityKmh,
          launchAngleDeg: opts.launchAngleDeg,
          sprayAngleDeg: opts.sprayAngleDeg,
          trajectoryType: opts.launchAngleDeg < 10 ? 'GROUNDER' : 'FLY',
          hitDistanceMeters: Math.round(rawSim.carryDistanceM),
        },
      };

      runBattedBallSequence({
        sim: rawSim,
        outcome: foulOutcome,
        runParams,
        sprintGoal: 'FOUL',
        hasInfieldThrow: false,
        isDoublePlay: false,
        isOutOutcome: false,
        isFinalOut: opts.isFinalOut,
        nearestFielder,
        ballInterceptSec: rawSim.totalSimTimeSec,
        interceptPos,
        onRunProgress: opts.onRunProgress,
        onComplete: (meta) => {
          opts.onComplete?.({
            carryDistanceM: rawSim.carryDistanceM,
            finalDistanceM: rawSim.finalDistanceM,
            apexHeightM: rawSim.apexHeightM,
            hangTimeSec: rawSim.firstImpactTimeSec,
            firstBaseArrivalSec,
            clearedFenceHR: rawSim.clearedFenceHR,
            hitFenceWall: rawSim.hitFenceWall,
            bounces: rawSim.bounces.length,
            usedCrucialCamera: meta?.usedCrucialCamera,
          });
        },
      });
      return;
    }

    // フェア打球は試合エンジンと同一の9野手物理捕球解決（送球ブレサンプリング付き）を実行！
    const labRng = new Rng(`lab-play-${Date.now()}-${Math.floor(Math.random() * 100000)}`);
    const phys = resolvePhysicalBattedBall({
      exitVelocityKmh: opts.exitVelocityKmh,
      launchAngleDeg: opts.launchAngleDeg,
      sprayAngleDeg: opts.sprayAngleDeg,
      stadium: currentStadiumSpec,
      defenseShift: currentDefenseShift,
      defenseAttrs: currentFielderAttributes as Partial<Record<DefenseRole, FielderFullAttributes>>,
      batterSpeed: runParams.speed,
      batterAccel: runParams.accel,
      batterReaction: runParams.reaction,
      batterBats: runParams.bats,
      outs: 1,
      bases: { b1: false, b2: false, b3: false },
      rng: labRng,
    });

    const inPlayOutcome = phys.inPlayOutcome;
    const isHR = inPlayOutcome === 'HR';
    const isOutOutcome =
      inPlayOutcome === 'GROUNDOUT' ||
      inPlayOutcome === 'DOUBLE_PLAY' ||
      inPlayOutcome === 'FLYOUT' ||
      inPlayOutcome === 'LINEOUT';

    const interceptPos = new THREE.Vector3(phys.interceptPos.x, phys.interceptPos.y, phys.interceptPos.z);
    const nearestFielder = fielders.find((f) => f.role === phys.primaryFielderRole) ?? findNearestFielderForPos(interceptPos, phys.hasInfieldThrow);

    const syntheticOutcome: PitchOutcome = {
      pitchType: 'テスト打球',
      speedKmh: 145,
      ballResult: 'IN_PLAY',
      inPlayOutcome,
      runsScored: isHR ? 1 : 0,
      outsAdded: isOutOutcome ? 1 : 0,
      description: phys.description,
      tracking: {
        pitchType: 'ストレート',
        pitchSpeedKmh: 145,
        pitchZone: 'CENTER',
        exitVelocityKmh: opts.exitVelocityKmh,
        launchAngleDeg: opts.launchAngleDeg,
        sprayAngleDeg: opts.sprayAngleDeg,
        trajectoryType: phys.trajectoryType,
        hitDistanceMeters: Math.round(phys.sim.carryDistanceM),
        primaryFielderRole: phys.primaryFielderRole,
        interceptTimeSec: phys.interceptTimeSec,
        interceptPos: phys.interceptPos,
        hasInfieldThrow: phys.hasInfieldThrow,
        diveFielderRole: phys.diveFielderRole,
        divePos: phys.divePos,
        throwScatter: phys.throwScatter,
        outfieldRelay: phys.outfieldRelay,
      },
    };

    const sprintGoal: 'FOUL' | 'FIRST' | 'DOUBLE' | 'TRIPLE' | 'HR' = isHR
      ? 'HR'
      : inPlayOutcome === '3B'
        ? 'TRIPLE'
        : inPlayOutcome === '2B'
          ? 'DOUBLE'
          : 'FIRST';

    runBattedBallSequence({
      sim: phys.sim,
      outcome: syntheticOutcome,
      runParams,
      sprintGoal,
      hasInfieldThrow: phys.hasInfieldThrow,
      isDoublePlay: phys.isDoublePlay,
      isOutOutcome,
      isFinalOut: opts.isFinalOut,
      nearestFielder,
      primaryFielderRoleOverride: phys.primaryFielderRole,
      diveFielderRole: phys.diveFielderRole,
      divePos: phys.divePos,
      ballInterceptSec: phys.interceptTimeSec,
      interceptPos,
      onRunProgress: opts.onRunProgress,
      onComplete: (meta) => {
        opts.onComplete?.({
          carryDistanceM: phys.sim.carryDistanceM,
          finalDistanceM: phys.sim.finalDistanceM,
          apexHeightM: phys.sim.apexHeightM,
          hangTimeSec: phys.sim.firstImpactTimeSec,
          firstBaseArrivalSec: phys.firstBaseArrivalSec,
          throwEndSec: phys.throwEndSec,
          inPlayOutcome: phys.inPlayOutcome,
          primaryFielderRole: phys.primaryFielderRole,
          description: phys.description,
          throwScatter: phys.throwScatter,
          outfieldRelay: phys.outfieldRelay
            ? { useRelay: phys.outfieldRelay.useRelay, relayRole: phys.outfieldRelay.relayRole }
            : undefined,
          clearedFenceHR: phys.sim.clearedFenceHR,
          hitFenceWall: phys.sim.hitFenceWall,
          bounces: phys.sim.bounces.length,
          usedCrucialCamera: meta?.usedCrucialCamera,
        });
      },
    });
  }

  function playRunnerFormPreview(angleMode: 'SIDE' | 'FRONT_DIAG' = 'SIDE', onComplete?: () => void) {
    if (currentTweenId !== null) {
      cancelAnimationFrame(currentTweenId);
      currentTweenId = null;
    }
    resetPlaySceneState();
    setCameraMode('RUNNER_SIDE_VIEW');
    if (angleMode === 'FRONT_DIAG') {
      camera.fov = 28;
      camera.position.set(3.5, 1.32, -0.9);
      cameraTarget = new THREE.Vector3(0, 0.90, -4.5);
    } else {
      camera.fov = 28;
      camera.position.set(0, 1.05, 0.2);
      cameraTarget = new THREE.Vector3(0, 0.90, -4.5);
    }
    camera.updateProjectionMatrix();

    batter.setBatVisible(false);
    batter.group.position.set(0, 0.02, -4.5);
    batter.group.rotation.set(0, Math.PI * 0.5, 0);

    const previewStart = performance.now();
    const durationMs = 5200 / playbackSpeed;

    function previewLoop(now: number) {
      const elapsed = now - previewStart;
      const rad = (elapsed / 1000) * playbackSpeed * 12.5;
      batter.setRunCycle(rad, 0.30, 1.05);
      if (elapsed < durationMs) {
        currentTweenId = requestAnimationFrame(previewLoop);
      } else {
        currentTweenId = null;
        setCameraMode('PITCH_VIEW');
        resetPlaySceneState();
        onComplete?.();
      }
    }
    currentTweenId = requestAnimationFrame(previewLoop);
  }

  function resize() {
    const host = renderer.domElement.parentElement || container;
    const w = host.clientWidth || 1376;
    const h = host.clientHeight || 768;
    camera.aspect = w / h;
    if (currentInPlayCameraStyle === 'SPECTATOR' && isGameViewMode()) setCameraMode(currentCameraMode);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  window.addEventListener('resize', resize);

  function dispose() {
    cancelAnimationFrame(animId);
    if (currentTweenId !== null) cancelAnimationFrame(currentTweenId);
    if (pendingResetTimer !== null) {
      clearTimeout(pendingResetTimer);
      pendingResetTimer = null;
    }
    if (pendingCallTimer !== null) {
      clearTimeout(pendingCallTimer);
      pendingCallTimer = null;
    }
    window.removeEventListener('resize', resize);
    disposeObjectGroup(fieldGroup);
    throwTracerGeo.dispose();
    throwCoreGeo.dispose();
    throwTracerMat.dispose();
    throwCoreMat.dispose();
    dirtPuffGeo.dispose();
    for (const p of dirtPuffs) p.mat.dispose();
    fielderAssetPool.dispose();
    for (const r of Object.values(baseRunners)) r.dispose();
    pitcher.dispose();
    batter.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode) {
      renderer.domElement.parentNode.removeChild(renderer.domElement);
    }
  }

  const res = {
    container,
    renderer,
    scene,
    camera,
    ball,
    pitcher,
    pitcherMesh: pitcher.group,
    batter,
    batterMesh: batter.group,
    catcherMesh,
    umpireMesh,
    setCameraMode,
    getCameraMode,
    setPitcherForm,
    setPitcherThrows,
    setPitcherPhase,
    setPitcherModifiers,
    setPitcherUniform,
    setPitcherColorMaskMode,
    setBatterPhase,
    setBatterHandedness,
    setBatterUniform,
    setBatterSwingTarget,
    setBaseRunners,
    setPlaybackSpeed,
    playContinuousFormPreview,
    playBatterSwingPreview,
    playPitchAnimation,
    playDemoPitch,
    setBatterRunParams,
    setFielderRunParams,
    setDefenseShift,
    setStadium,
    setScoreboard,
    setFreeCamera: (cam: THREE.PerspectiveCamera | null) => {
      freeCamera = cam;
    },
    getStadium: () => currentStadiumSpec,
    playCustomBattedBallTest,
    playRunnerFormPreview,
    setRealisticPitchEasing,
    isRealisticPitchEasing: () => isRealisticPitchEasingActive,
    refreshCameraView,
    playBatterIntro,
    isBatterIntroActive: () => introSec !== null,
    dispose,
    resize,
  };
  (window as any).__match3dScene = res;
  return res;
}
