import * as THREE from 'three';
import { sfx } from '../audio/sfx';
import {
  BASE_DISTANCE,
  MOUND_DISTANCE,
  fenceDistance,
  computeStadiumBoundaryMetrics,
  clampFieldPositionToWalls,
  FIELDER_CLEARANCE_CATCH_M,
  FIELDER_CLEARANCE_BACKUP_M,
  type StadiumSpec,
} from './stadium';
import type { DefenseShift, PitchOutcome } from '../match/types';
import { PitchType, PitchParams, pitchPosition, flightTime } from '../core/pitch';
import {
  buildRunnerSprintProfile,
  evaluateSprintKinematics,
  solveSprintTimeForDistance,
  buildFielderMoveProfile,
  evaluateFielderMovement,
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
} from './matchPlayers';
import {
  createFielderAssetPool,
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
export type { InPlayCameraStyle };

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
  getStadium: () => StadiumSpec;
  playCustomBattedBallTest: (opts: CustomBattedBallTestOptions) => void;
  playRunnerFormPreview: (angleMode?: 'SIDE' | 'FRONT_DIAG', onComplete?: () => void) => void;
  setRealisticPitchEasing: (enabled: boolean) => void;
  isRealisticPitchEasing: () => boolean;
  setBroadcastCameraEnabled: (enabled: boolean) => void;
  isBroadcastCameraEnabled: () => boolean;
  setInPlayCameraStyle: (style: InPlayCameraStyle) => void;
  getInPlayCameraStyle: () => InPlayCameraStyle;
  dispose: () => void;
  resize: () => void;
}

// 選手・審判の描画処理は matchPlayers.ts に集約

/**
 * 球種名称を PitchType にマッピング
 */
function mapPitchType(typeStr: string): PitchType {
  const upper = (typeStr || '').toUpperCase();
  if (upper.includes('SLIDER') || (typeStr || '').includes('スライダー')) return 'SLIDER';
  if (upper.includes('CURVE') || (typeStr || '').includes('カーブ')) return 'CURVE';
  if (upper.includes('FORK') || (typeStr || '').includes('フォーク')) return 'FORK';
  if (upper.includes('CHANGEUP') || (typeStr || '').includes('チェンジアップ')) return 'CHANGEUP';
  if (upper.includes('SINKER') || (typeStr || '').includes('シンカー')) return 'SINKER';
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
  const wallTex = createPaddedWallTexture(fenceBaseHex);
  const wallMat = new THREE.MeshStandardMaterial({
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
    color: fenceBaseHex,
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
  const netMat = new THREE.MeshBasicMaterial({
    color: 0x1f2937,
    wireframe: true,
    transparent: true,
    opacity: 0.24,
  });
  const net = new THREE.Mesh(netGeo, netMat);
  net.position.set(0, bm.backstopWallHeight + bm.backstopNetHeight * 0.5, 0);
  group.add(net);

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
  yTop: number,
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
    positions.push(rTop * sinP, yTop, -rTop * cosP);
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
    if (Array.isArray(mat)) {
      mat.forEach((m) => m.dispose());
    } else if (mat) {
      mat.dispose();
    }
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
  const BASE_DIAG = BASE_DISTANCE / Math.SQRT2;
  const leftLen = stadiumSpec.leftFoulLine ?? stadiumSpec.foulLine;
  const rightLen = stadiumSpec.rightFoulLine ?? stadiumSpec.foulLine;
  const surfType = stadiumSpec.infieldSurface ?? 'DIRT';
  const baseDirtHex = stadiumSpec.dirtColor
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
  const turf = new THREE.Mesh(turfGeo, turfMat);
  turf.rotation.x = -Math.PI / 2;
  turf.position.set(0, 0.002, -65);
  g.add(turf);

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
  for (let i = 0; i < 6000; i++) {
    dCtx.fillStyle = i % 2 === 0 ? grainLight : grainDark;
    dCtx.globalAlpha = 0.28;
    dCtx.fillRect(Math.random() * 1024, Math.random() * 1024, 3, 3);
  }
  dCtx.globalAlpha = 1.0;

  const dirtTex = new THREE.CanvasTexture(dirtCanvas);
  dirtTex.colorSpace = THREE.SRGBColorSpace;
  const dirtMat = new THREE.MeshBasicMaterial({ map: dirtTex, side: THREE.DoubleSide });

  if (surfType === 'DIRT') {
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
  g.add(new THREE.Mesh(trackStripGeo, dirtMat));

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

  mCtx.fillStyle = 'rgba(20, 15, 10, 0.44)';
  mCtx.beginPath();
  mCtx.ellipse(195, 250, 75, 22, -0.15, 0, Math.PI * 2);
  mCtx.fill();

  const moundTex = new THREE.CanvasTexture(moundCanvas);
  moundTex.colorSpace = THREE.SRGBColorSpace;

  const moundGeo = new THREE.CylinderGeometry(2.75, 3.05, 0.24, 48);
  const moundMat = new THREE.MeshBasicMaterial({ map: moundTex });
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
  g.add(createChalkRibbon(BASE_DIAG, -BASE_DIAG, 0.0, -BASE_DIAG * 2, 0.06, 0.025));
  g.add(createChalkRibbon(-BASE_DIAG, -BASE_DIAG, 0.0, -BASE_DIAG * 2, 0.06, 0.025));

  // 6. ホームベース周囲の白いダートサークル円弧
  const circleArcGeo = new THREE.RingGeometry(4.05, 4.14, 64);
  const circleArc = new THREE.Mesh(circleArcGeo, lineMat);
  circleArc.rotation.x = -Math.PI / 2;
  circleArc.position.set(0, 0.026, 0.2);
  g.add(circleArc);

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
  g.add(base2Dirt);

  // 9. 実寸外野フェンス・一三塁ファウル側壁・ダグアウト・防球金網・全周連続スタンド
  const bm = computeStadiumBoundaryMetrics(stadiumSpec);
  const fh = stadiumSpec.fenceHeight;
  const minPhi = bm.outfieldMinPhi;
  const maxPhi = bm.outfieldMaxPhi;
  const fenceColor = stadiumSpec.fenceColor ?? 0x165b32;
  const paddedWallTex = createPaddedWallTexture(fenceColor);

  const fenceGeo = createCurvedOutfieldStrip(stadiumSpec, 64, minPhi, maxPhi, 0, fh, 0, 0);
  const fenceMat = new THREE.MeshStandardMaterial({
    map: paddedWallTex,
    roughness: 0.72,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  g.add(new THREE.Mesh(fenceGeo, fenceMat));

  // 上面イエローパッド
  const railGeo = createCurvedOutfieldStrip(stadiumSpec, 64, minPhi, maxPhi, fh, fh + 0.20, -0.05, -0.05);
  const railMat = new THREE.MeshBasicMaterial({ color: 0xeab308, side: THREE.DoubleSide });
  g.add(new THREE.Mesh(railGeo, railMat));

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
  } else {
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
  const poleHeight = Math.max(14.0, fh + 6.0);
  const poleGeo = new THREE.CylinderGeometry(0.14, 0.14, poleHeight, 12);
  const poleMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const leftPole = new THREE.Mesh(poleGeo, poleMat);
  leftPole.position.set(leftPoleX, poleHeight * 0.5, leftPoleZ);
  g.add(leftPole);
  const rightPole = new THREE.Mesh(poleGeo, poleMat);
  rightPole.position.set(rightPoleX, poleHeight * 0.5, rightPoleZ);
  g.add(rightPole);

  // 一・三塁ファウル側壁・ダグアウト（ベンチ）・内野防球金網・一三塁〜アルプス観客席
  const foulOffset = bm.foulWallOffset;
  const sideWallH = bm.sideWallHeight; // 1.35m
  const foulWallMat = new THREE.MeshStandardMaterial({
    map: paddedWallTex,
    roughness: 0.72,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const foulRailMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, side: THREE.DoubleSide });
  const sideNetMat = new THREE.MeshBasicMaterial({
    color: 0x1e293b,
    wireframe: true,
    transparent: true,
    opacity: 0.26,
  });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.35 });
  const dugoutRoofMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.75 });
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

    // A. ダグアウト前後のファウルラバー側壁（1.35m高）
    const addSideWallSegment = (s0: number, s1: number, wallH: number) => {
      const len = s1 - s0;
      if (len <= 0.1) return;
      const mid = (s0 + s1) * 0.5;
      const cx = dirX * mid + outX * foulOffset;
      const cz = dirZ * mid + outZ * foulOffset;
      const segMesh = new THREE.Mesh(new THREE.PlaneGeometry(len, wallH), foulWallMat);
      segMesh.position.set(cx, wallH * 0.5, cz);
      segMesh.rotation.y = rotY;
      g.add(segMesh);

      const railMesh = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.18), foulRailMat);
      railMesh.position.set(cx, wallH + 0.07, cz);
      railMesh.rotation.y = rotY;
      g.add(railMesh);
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
    const netEndS = stadiumSpec.isSchoolGround ? endDist : Math.min(endDist, 36.0);
    const netTopY = stadiumSpec.isSchoolGround ? sideWallH + 4.2 : 3.45;
    if (netEndS > startDist + 1.0) {
      // ダグアウト区間は屋根上（2.55m）から、それ以外は側壁上（1.35m）から金網を張る
      const addNetSpan = (s0: number, s1: number, y0: number, y1: number) => {
        const len = s1 - s0;
        const h = y1 - y0;
        if (len <= 0.2 || h <= 0.15) return;
        const mid = (s0 + s1) * 0.5;
        const cx = dirX * mid + outX * foulOffset;
        const cz = dirZ * mid + outZ * foulOffset;
        const netMesh = new THREE.Mesh(new THREE.PlaneGeometry(len, h, Math.max(4, Math.round(len / 2)), 4), sideNetMat);
        netMesh.position.set(cx, (y0 + y1) * 0.5, cz);
        netMesh.rotation.y = rotY;
        g.add(netMesh);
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
        post.position.set(dirX * clampedS + outX * (foulOffset + 0.06), netTopY * 0.5, dirZ * clampedS + outZ * (foulOffset + 0.06));
        g.add(post);
      }
    }

    // D. 一・三塁〜アルプス連続スタンド（学校グラウンドは芝生土手）
    const { standGeo, backWallGeo } = createFoulSideGrandstandGeometry(stadiumSpec, bm, sign);
    g.add(new THREE.Mesh(standGeo, foulStandMat));
    g.add(new THREE.Mesh(backWallGeo, standExteriorMat));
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

/** 打球カメラ演出スタイル（固定俯瞰 / TV中継 / ダイナミック） */
export let currentInPlayCameraStyle: InPlayCameraStyle = 'TV_BROADCAST';
export let isBroadcastCameraActive = true;

export function setInPlayCameraStyle(style: InPlayCameraStyle): void {
  currentInPlayCameraStyle = style;
  isBroadcastCameraActive = style !== 'FIXED_WIDE';
}

export function setBroadcastCameraEnabled(enabled: boolean): void {
  isBroadcastCameraActive = enabled;
  currentInPlayCameraStyle = enabled ? 'DYNAMIC' : 'FIXED_WIDE';
}

export function calcBiomechanicsWindupPhase(u: number): number {
  const t = Math.max(0, Math.min(1, u));
  if (t <= 0.52) {
    // 1. 足上げ〜頂点タメ: 0.00 -> 0.24
    // じっくり時間をかけて足を高く上げ、頂点でバランスを取る「タメ」を作る
    const s = t / 0.52;
    const ease = Math.sin((s * Math.PI) / 2); // 頂点に向かって速度がゼロへ滑らかに収束するタメ
    return 0.24 * ease;
  } else {
    // 2. 足を下ろし始めてから放球まで「一気呵成」: 0.24 -> 0.68
    // 足を下ろし始めた瞬間から、重力落下と運動連鎖（キネティックチェーン）によって
    // 途中で一切の減速・ブレーキ・ひっかかりなく、放球の瞬間まで単調加速で一気に駆け抜ける！
    const s = (t - 0.52) / 0.48;
    const ease = Math.pow(s, 1.35); // 緩やかに動き出し、放球一閃までブレーキなしの連続加速
    return 0.24 + 0.44 * ease;
  }
}

export function calcBiomechanicsFollowThroughPhase(p: number): number {
  const t = Math.max(0, Math.min(1, p));
  if (t <= 0.45) {
    // 3. 放球直後の一気呵成なフォロースルー: 0.68 -> 0.88
    // 放球の最高速度をそのまま引き継ぎ、一切引っかからずに左膝外側へダイナミックに巻きつき、右足を跳ね上げる！
    const s = t / 0.45;
    const ease = 1 - Math.pow(1 - s, 1.5);
    return 0.68 + 0.20 * ease;
  } else {
    // 4. 減速フィニッシュ・守備構え: 0.88 -> 1.00
    // 振り抜いた勢いを自然に吸収し、両足で正対して捕球体勢へ滑らかに収まる
    const s = (t - 0.45) / 0.55;
    const ease = Math.sin((s * Math.PI) / 2);
    return 0.88 + 0.12 * ease;
  }
}

// フォームエディタプレビュー用（全0.0〜1.0）
export function calcFullPitchSequencePhase(p: number): number {
  const t = Math.max(0, Math.min(1, p));
  const splitT = 0.58; // 0.00〜0.58がワインドアップ、0.58〜1.00がフォロースルー
  if (t <= splitT) {
    const u = t / splitT;
    return calcBiomechanicsWindupPhase(u);
  } else {
    const v = (t - splitT) / (1 - splitT);
    return calcBiomechanicsFollowThroughPhase(v);
  }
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
  let fieldGroup = buildBaseballField(currentStadiumSpec);
  scene.add(fieldGroup);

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
  const baseRunnerAssetPool = createFielderAssetPool({
    capColor: capB,
    shirtColor: 0xf8fafc,
    pantsColor: 0xf8fafc,
    undershirtColor: capB,
    accentColor: capB,
    uniformPattern: 'ACCENT_LINE',
  });
  let currentBaseRunners: { b1: boolean; b2: boolean; b3: boolean } = {
    b1: false,
    b2: false,
    b3: false,
  };
  const BASE_DIAG_M = 27.431 / Math.SQRT2; // 19.397m
  const BASE_RUNNER_LEADS: Record<'b1' | 'b2' | 'b3', { pos: THREE.Vector3; rotY: number; startBase: number }> = {
    // 一塁ランナー：一塁ベース(19.4, -19.4)から二塁方向へリード、投手・本塁方向を注視
    b1: {
      pos: new THREE.Vector3(BASE_DIAG_M - 2.1, 0.02, -BASE_DIAG_M - 2.1),
      rotY: Math.atan2(-(BASE_DIAG_M - 2.1), BASE_DIAG_M + 2.1 - MOUND_DISTANCE),
      startBase: 1,
    },
    // 二塁ランナー：二塁ベース(0, -38.8)から三塁方向へリード、本塁方向を注視
    b2: {
      pos: new THREE.Vector3(-2.3, 0.02, -(BASE_DIAG_M * 2) + 2.0),
      rotY: Math.atan2(2.3, BASE_DIAG_M * 2 - 2.0),
      startBase: 2,
    },
    // 三塁ランナー：三塁ベース(-19.4, -19.4)から本塁方向へリード、投手・本塁方向を注視
    b3: {
      pos: new THREE.Vector3(-BASE_DIAG_M + 2.0, 0.02, -BASE_DIAG_M + 2.0),
      rotY: Math.atan2(BASE_DIAG_M - 2.0, BASE_DIAG_M - 2.0),
      startBase: 3,
    },
  };
  const baseRunners: Record<'b1' | 'b2' | 'b3', AnimatedFielder3D> = {
    b1: baseRunnerAssetPool.createFielder('R1'),
    b2: baseRunnerAssetPool.createFielder('R2'),
    b3: baseRunnerAssetPool.createFielder('R3'),
  };
  for (const key of ['b1', 'b2', 'b3'] as const) {
    const r = baseRunners[key];
    const lead = BASE_RUNNER_LEADS[key];
    r.group.position.copy(lead.pos);
    r.group.rotation.set(0, lead.rotY, 0);
    r.group.visible = false;
    scene.add(r.group);
  }

  function syncBaseRunnersToLeadPositions() {
    const hideForPreview = currentCameraMode === 'RUNNER_SIDE_VIEW';
    for (const key of ['b1', 'b2', 'b3'] as const) {
      const r = baseRunners[key];
      const lead = BASE_RUNNER_LEADS[key];
      r.group.position.copy(lead.pos);
      r.group.rotation.set(0, lead.rotY, 0);
      r.resetReady();
      r.group.visible = !hideForPreview && currentBaseRunners[key];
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
  droppedBatGroup.scale.setScalar(1.28);
  droppedBatGroup.visible = false;
  scene.add(droppedBatGroup);

  // 7.11. 土煙パーティクルプール（走塁スパイク＆スライディングの砂塵）
  interface DirtPuff {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    bornAt: number;
    lifeMs: number;
    vx: number;
    vz: number;
    active: boolean;
  }
  const dirtPuffs: DirtPuff[] = [];
  const dirtPuffGeo = new THREE.SphereGeometry(0.34, 10, 8);
  for (let i = 0; i < 16; i++) {
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xd6b88d,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const pMesh = new THREE.Mesh(dirtPuffGeo, pMat);
    pMesh.visible = false;
    scene.add(pMesh);
    dirtPuffs.push({ mesh: pMesh, mat: pMat, bornAt: 0, lifeMs: 520, vx: 0, vz: 0, active: false });
  }
  let dirtPuffCursor = 0;
  function spawnDirtPuff(x: number, z: number, now: number, scale = 1.0) {
    const p = dirtPuffs[dirtPuffCursor];
    dirtPuffCursor = (dirtPuffCursor + 1) % dirtPuffs.length;
    p.active = true;
    p.bornAt = now;
    p.lifeMs = 520;
    p.vx = (Math.random() - 0.5) * 0.8;
    p.vz = (Math.random() - 0.5) * 0.8;
    p.mesh.position.set(x + (Math.random() - 0.5) * 0.25, 0.14, z + (Math.random() - 0.5) * 0.25);
    p.mesh.scale.set(0.6 * scale, 0.4 * scale, 0.6 * scale);
    p.mat.opacity = 0.72;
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
      p.mesh.position.y = 0.14 + k * 0.52;
      p.mesh.position.z += p.vz * 0.016;
      const s = 0.65 + k * 1.65;
      p.mesh.scale.set(s, s * 0.68, s);
      p.mat.opacity = 0.72 * (1 - k) * (1 - k);
    }
  }
  function clearDirtPuffs() {
    for (const p of dirtPuffs) {
      p.active = false;
      p.mesh.visible = false;
    }
  }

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
  const ballMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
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

  function setCameraMode(mode: CameraViewMode) {
    currentCameraMode = mode;
    if (mode === 'PITCH_VIEW') {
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
    for (const f of fielders) {
      f.group.visible = showFielders;
    }
    inPlayCatcher.group.visible = showFielders;
    const hideActorsForRunPreview = mode === 'RUNNER_SIDE_VIEW';
    pitcher.group.visible = !hideActorsForRunPreview;
    catcherMesh.visible = !hideActorsForRunPreview && !showFielders;
    umpireMesh.visible = !hideActorsForRunPreview;
    for (const key of ['b1', 'b2', 'b3'] as const) {
      baseRunners[key].group.visible = !hideActorsForRunPreview && currentBaseRunners[key];
    }
  }

  function getCameraMode(): CameraViewMode {
    return currentCameraMode;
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
    grandstand = buildBackstopGrandstand(spec);
    scene.add(grandstand);
    updateFielderDefaultPositions(spec);
    if (currentCameraMode === 'IN_PLAY_WIDE') {
      setCameraMode('IN_PLAY_WIDE');
    }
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
    baseRunnerAssetPool.setTeamColors(opts);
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
    const totalDurationMs = 1950 / playbackSpeed;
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
  function animate() {
    animId = requestAnimationFrame(animate);
    camera.lookAt(cameraTarget);
    renderer.render(scene, camera);
  }
  animate();

  // 投球・打球アニメーション再生（Phase 1 物理エンジン pitch.ts ＆ 案B 連続60fpsボーン補間連動）
  let currentTweenId: number | null = null;
  let pendingResetTimer: number | null = null;
  let pendingCallTimer: number | null = null;

  function resetPlaySceneState() {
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
    umpireMesh.userData.setPose?.('STAND');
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
      breaking: 80,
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

    const isSwing =
      outcome.ballResult === 'IN_PLAY' ||
      outcome.ballResult === 'SWINGING_STRIKE' ||
      outcome.ballResult === 'FOUL';

    const animStart = performance.now();
    const windupDurationMs = 1250 / playbackSpeed; // ①構え(0.00) 〜 ⑪放球(0.68) までの連続モーション時間（実写プロ投手のリアルテンポ）
    const flightDurationMs = flightMs;            // 放球 〜 ホームベース到達までの飛行時間
    // 空振り・ファウル・安打時のフォロースルー（インパクト〜背中巻き付きハイフィニッシュ）専用時間
    const followThroughMs = isSwing ? 380 / playbackSpeed : 0;

    function pitchLoop(now: number) {
      const elapsed = now - animStart;

      // -------------------------------------------------------------
      // 1. 投手のワインドアップフェーズ (0 <= elapsed < windupDurationMs)
      // -------------------------------------------------------------
      if (elapsed < windupDurationMs) {
        // 投手：0.00 (①構え) -> 0.68 (⑪放球) まで生体力学緩急または線形補間
        const windupProgress = Math.min(1.0, elapsed / windupDurationMs);
        const pitchPhase = isRealisticPitchEasingActive
          ? calcBiomechanicsWindupPhase(windupProgress)
          : windupProgress * 0.68;
        pitcher.setPhase(pitchPhase);
        ball.visible = false;

        // 審判：投手がリリースの直前（windupProgress >= 0.72）に腰を落として構える
        if (windupProgress >= 0.72) {
          umpireMesh.userData.setPose?.('CROUCH');
        }

        // 打者：投手の足上げに合わせてトップを作り（0.00 ➔ 0.4316）、リリース直前に前足を踏み出し始める（➔ 0.54）
        if (windupProgress < 0.74) {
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

      // 投手：⑪放球(0.68) ➜ ⑭フォロースルー(0.88) ➜ ⑮フィニッシュ(1.00) まで生体力学緩急または線形補間
      const followPhase = isRealisticPitchEasingActive
        ? calcBiomechanicsFollowThroughPhase(progress)
        : 0.68 + progress * 0.32;
      pitcher.setPhase(followPhase);

      // ボール：src/core/pitch.ts の真の物理演算（重力＋マグヌス効果＋球種変化曲線）
      ball.visible = true;
      const pos = pitchPosition(pParams, curT);
      // Three.js 座標系: x = pos.x, y = pos.z (高さ), z = 0.2 - pos.y (距離)
      ball.position.set(pos.x, pos.z, 0.2 - pos.y).addScaledVector(handOffset, 1 - progress);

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
      if (!isSwing) {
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

        if (!isBatted) {
          // 見送り・空振り時は、ミットに収まった「パシィン！」の余韻（約0.34秒）を置いてから
          // 球審が右腕を突き上げるのと同時にストライク／ボール／三振／四球コールを発動！
          const isStrike =
            outcome.ballResult === 'CALLED_STRIKE' ||
            outcome.ballResult === 'SWINGING_STRIKE';
          umpireMesh.userData.setPose?.('CROUCH');
          const umpireCallDelayMs = Math.round(340 / playbackSpeed);
          pendingCallTimer = window.setTimeout(() => {
            pendingCallTimer = null;
            if (isStrike) {
              umpireMesh.userData.setPose?.('STRIKE');
            }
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

      // バッターが打った場合（フェア打球・ファール問わず）：
      // TV中継モードでは約0.15秒だけセンターカメラで「スイング振り抜き＋打球の弾き返し飛び出し」を見せてから次カメラへカット切替！
      if (isBatted) {
        const hitHoldMs =
          currentCameraMode === 'PITCH_VIEW'
            ? currentInPlayCameraStyle === 'DYNAMIC'
              ? 155 / playbackSpeed
              : currentInPlayCameraStyle === 'TV_BROADCAST'
                ? 105 / playbackSpeed
                : 0
            : 0;
        const postHitElapsed = elapsed - (windupDurationMs + flightDurationMs);
        if (postHitElapsed < hitHoldMs) {
          const hProg = Math.min(1.0, Math.max(0, postHitElapsed / hitHoldMs));
          const easeHit = 1 - Math.pow(1 - hProg, 2.0);
          batter.setPhase(0.8368 + easeHit * (1.0 - 0.8368));
          const dtHitSec = (postHitElapsed / 1000) * playbackSpeed;
          const vExitMps = ((outcome.tracking?.exitVelocityKmh ?? 144) / 3.6);
          const laRad = ((outcome.tracking?.launchAngleDeg ?? 12) * Math.PI) / 180;
          const isFoulBall = outcome.ballResult === 'FOUL';
          const dirZ = isFoulBall ? 0.35 : -1.0;
          const dirX = isFoulBall ? (currentBatterHandedness === 'L' ? -0.85 : 0.85) : 0.08;
          ball.visible = true;
          ball.scale.setScalar(1.35);
          ball.position.set(
            finalPos.x + dirX * vExitMps * Math.cos(laRad) * dtHitSec,
            finalPos.z + vExitMps * Math.sin(laRad) * dtHitSec,
            (0.2 - finalPos.y) + dirZ * vExitMps * Math.cos(laRad) * dtHitSec
          );
          currentTweenId = requestAnimationFrame(pitchLoop);
          return;
        }
        batter.setPhase(1.0); // 豪快なハイフィニッシュ姿勢
        umpireMesh.userData.setPose?.('CROUCH');
        playBattedBallAnimation(outcome, onComplete, onRunProgress, playOpts);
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

      const finishHoldMs = isSwing ? (920 / playbackSpeed) : (780 / playbackSpeed);
      pendingResetTimer = window.setTimeout(() => {
        pendingResetTimer = null;
        resetPlaySceneState();
        if (onComplete) onComplete();
      }, finishHoldMs);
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

  function evalPolylineByDist(waypoints: THREE.Vector3[], distMeters: number): { pos: THREE.Vector3; dir: THREE.Vector3; totalLen: number } {
    if (waypoints.length < 2) {
      return {
        pos: waypoints[0].clone(),
        dir: new THREE.Vector3(1, 0, -1).normalize(),
        totalLen: 0,
      };
    }
    const segLens: number[] = [];
    let totalLen = 0;
    for (let i = 0; i < waypoints.length - 1; i++) {
      const len = waypoints[i].distanceTo(waypoints[i + 1]);
      segLens.push(len);
      totalLen += len;
    }
    const targetDist = Math.max(0, Math.min(totalLen, distMeters));
    let accum = 0;
    for (let i = 0; i < segLens.length; i++) {
      const len = segLens[i];
      if (accum + len >= targetDist || i === segLens.length - 1) {
        const localT = len > 1e-4 ? (targetDist - accum) / len : 1;
        const clampedLocal = Math.max(0, Math.min(1, localT));
        const pos = new THREE.Vector3().lerpVectors(waypoints[i], waypoints[i + 1], clampedLocal);
        const dir = new THREE.Vector3().subVectors(waypoints[i + 1], waypoints[i]);
        if (dir.lengthSq() > 1e-6) dir.normalize();
        else dir.set(1, 0, -1).normalize();
        return { pos, dir, totalLen };
      }
      accum += len;
    }
    const last = waypoints[waypoints.length - 1];
    const prev = waypoints[waypoints.length - 2];
    return {
      pos: last.clone(),
      dir: new THREE.Vector3().subVectors(last, prev).normalize(),
      totalLen,
    };
  }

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
    onComplete?: (meta?: { usedCrucialCamera: boolean }) => void;
    onRunProgress?: (state: LiveRunProgress) => void;
    onPlayResolved?: (outcome: PitchOutcome) => void;
  }) {
    const {
      sim,
      outcome,
      runParams,
      sprintGoal,
      hasInfieldThrow,
      isDoublePlay,
      isOutOutcome,
      isFinalOut,
      nearestFielder,
      primaryFielderRoleOverride,
      diveFielderRole,
      divePos,
      ballInterceptSec,
      interceptPos,
      onComplete,
      onRunProgress,
      onPlayResolved,
    } = opts;

    if (outcome.tracking?.defenseShift) {
      setDefenseShift(outcome.tracking.defenseShift);
    }

    setCameraMode('IN_PLAY_WIDE');
    ball.visible = true;
    ball.scale.set(3.5, 3.5, 3.5);

    const inPlay = outcome.inPlayOutcome;
    const isFoul = outcome.ballResult === 'FOUL';
    const isError = inPlay === 'ERROR';
    const isFumbleError = isError && !hasInfieldThrow;
    const isWildThrowError = isError && hasInfieldThrow;
    const throwScatter = outcome.tracking?.throwScatter;
    const isHR = sprintGoal === 'HR';
    const is3B = sprintGoal === 'TRIPLE';
    const is2B = sprintGoal === 'DOUBLE';

    const tracerColor = isFoul ? 0xf59e0b : 0x00f0ff;
    tracerRibbonMat.color.setHex(tracerColor);
    ringMat.color.setHex(tracerColor);

    tracerPoints.length = 0;
    tracerRibbonMesh.visible = false;
    tracerCoreRibbonMesh.visible = false;

    throwTracerPoints.length = 0;
    throwTracerMesh.visible = false;
    throwCoreMesh.visible = false;

    const markerX = isFoul ? sim.firstImpactPos.x : interceptPos.x;
    const markerZ = isFoul ? sim.firstImpactPos.z : interceptPos.z;
    landingMarker.position.set(markerX, 0.04, markerZ);
    landingMarker.visible = !isHR;
    ballGroundShadow.visible = true;

    // 守備アクション計算（実寸ベース座標 BASE_DIAG）
    const fielder2B = fielders.find((f) => f.role === '2B') || null;
    const fielderSS = fielders.find((f) => f.role === 'SS') || null;

    const firstBaseCatchPos = new THREE.Vector3(BASE_DIAG - 0.25, 1.15, -(BASE_DIAG - 0.25));
    const secondBaseCatchPos = new THREE.Vector3(0.0, 1.10, -(BASE_DIAG * 2 - 0.5));

    // 全守備野手（9ポジション）オフ・ザ・ボール連動計画の算出
    const initialPosMap: Record<string, [number, number, number]> = {
      P: [0.12, 0.25, -MOUND_DISTANCE],
      C: [0.05, 0.02, 1.22],
    };
    for (const f of fielders) {
      initialPosMap[f.role] = [f.initialPos.x, f.initialPos.y, f.initialPos.z];
    }
    const effectiveNearestRole =
      primaryFielderRoleOverride ??
      (isFoul && interceptPos.z > 1.5 && Math.abs(interceptPos.x) < 13.5
        ? 'C'
        : nearestFielder
          ? nearestFielder.role
          : 'SS');

    const pivotFielder = isDoublePlay
      ? effectiveNearestRole === 'SS' || effectiveNearestRole === '3B'
        ? fielder2B
        : fielderSS
      : null;

    const fielderActionPlans = computeInfieldFielderActions(
      {
        interceptPos: { x: interceptPos.x, y: interceptPos.y, z: interceptPos.z },
        nearestFielderRole: effectiveNearestRole,
        hasInfieldThrow,
        isDoublePlay,
        baseDiag: BASE_DIAG,
        inPlayOutcome: inPlay,
        stadium: currentStadiumSpec,
        diveFielderRole,
        divePos,
      },
      initialPosMap
    );

    // 捕球野手の実能力（反応速度・守備力・肩力）に基づく握り替え時間＆送球初速の算出（fieldingPhysics.ts と完全一致）
    const primaryAttrs = currentFielderAttributes[effectiveNearestRole] ?? defaultFielderAttr();
    const primaryMetrics = calcFielderThrowMetrics(primaryAttrs);
    const primaryThrowSpeedMps = primaryMetrics.throwSpeedMps;
    const pivotAttrs = pivotFielder
      ? currentFielderAttributes[pivotFielder.role] ?? defaultFielderAttr()
      : defaultFielderAttr();
    const pivotMetrics = calcFielderThrowMetrics(pivotAttrs);
    const pivotThrowSpeedMps = pivotMetrics.throwSpeedMps;

    const clampedThrowOrigin = clampFieldPositionToWalls(
      interceptPos.x,
      interceptPos.z,
      currentStadiumSpec,
      FIELDER_CLEARANCE_CATCH_M
    );
    const throwStartPos = new THREE.Vector3(clampedThrowOrigin.x, 1.25, clampedThrowOrigin.z);
    const thirdBaseCatchPos = new THREE.Vector3(-(BASE_DIAG - 0.25), 1.15, -(BASE_DIAG - 0.25));

    const is1BUnassisted =
      hasInfieldThrow && !isDoublePlay && effectiveNearestRole === '1B' && throwStartPos.distanceTo(firstBaseCatchPos) < 4.2;
    const throwTransferSec = isDoublePlay
      ? primaryMetrics.transferSec * 0.84
      : is1BUnassisted
        ? 0.32
        : primaryMetrics.transferSec;

    const dpLeg1FlightSec = isDoublePlay
      ? Math.max(0.24, calcThrowFlightTimeSec(throwStartPos.distanceTo(secondBaseCatchPos), primaryThrowSpeedMps))
      : 0;
    const dpRelayTurnSec = isDoublePlay ? pivotMetrics.relayTurnSec : 0;
    const dpLeg2FlightSec = isDoublePlay
      ? Math.max(0.28, calcThrowFlightTimeSec(secondBaseCatchPos.distanceTo(firstBaseCatchPos), pivotThrowSpeedMps))
      : 0;

    const throwFlightSec = hasInfieldThrow
      ? isDoublePlay
        ? dpLeg1FlightSec + dpRelayTurnSec + dpLeg2FlightSec
        : is1BUnassisted
          ? 0.28
          : Math.max(0.32, calcThrowFlightTimeSec(throwStartPos.distanceTo(firstBaseCatchPos), primaryThrowSpeedMps))
      : 0;
    const throwStartSec = ballInterceptSec + throwTransferSec;
    const wildOverthrowRollSec = isWildThrowError ? 0.82 : 0;
    const throwEndSec = hasInfieldThrow ? throwStartSec + throwFlightSec : ballInterceptSec;

    // 外野安打・長打時の返球（高校野球基準：肩の上限を超える距離や定位置以深は必ず中継マン SS/2B を経由する2段階リレー！）
    const hasOutfieldReturnThrow = !hasInfieldThrow && !isOutOutcome && !isFoul && !isHR && !isError;
    const outfieldReturnTargetPos = is3B ? thirdBaseCatchPos : secondBaseCatchPos;
    const outfieldTransferSec = primaryMetrics.transferSec * 0.92;
    const outfieldThrowStartSec = ballInterceptSec + outfieldTransferSec;

    const activeOutfieldRelay = hasOutfieldReturnThrow
      ? outcome.tracking?.outfieldRelay ??
        planOutfieldReturnThrow({
          retPos: { x: throwStartPos.x, y: 1.15, z: throwStartPos.z },
          targetBasePos: {
            x: outfieldReturnTargetPos.x,
            y: outfieldReturnTargetPos.y,
            z: outfieldReturnTargetPos.z,
          },
          ofRole: (effectiveNearestRole as DefenseRole) || 'CF',
          ofAttrs: primaryAttrs,
          relaySSAttrs: currentFielderAttributes['SS'] ?? defaultFielderAttr(),
          relay2BAttrs: currentFielderAttributes['2B'] ?? defaultFielderAttr(),
          receiverFielding: (currentFielderAttributes['SS'] ?? defaultFielderAttr()).fielding,
          isDeepChase: Math.hypot(throwStartPos.x, throwStartPos.z) >= 74.0,
          pressureLevel: 0.48,
          rng: new Rng(`of-relay-fallback-${Date.now()}-${Math.random()}`),
        })
      : undefined;

    // 3Dの中継マン（SSまたは2B）と二塁ベースカバーを物理中継座標へ完全同期（弱肩ほど外野側へ深く迎えに行く）
    if (hasOutfieldReturnThrow && activeOutfieldRelay) {
      const rRole = activeOutfieldRelay.relayRole;
      const otherMidRole = rRole === 'SS' ? '2B' : 'SS';
      const clampedRelay = clampFieldPositionToWalls(
        activeOutfieldRelay.relayPos.x,
        activeOutfieldRelay.relayPos.z,
        currentStadiumSpec,
        FIELDER_CLEARANCE_BACKUP_M
      );
      if (fielderActionPlans[rRole] && rRole !== effectiveNearestRole) {
        fielderActionPlans[rRole] = {
          role: rRole,
          action: 'CUTOFF',
          targetPos: { x: clampedRelay.x, y: 0.02, z: clampedRelay.z },
          speedMultiplier: 0.99,
        };
      }
      if (fielderActionPlans[otherMidRole] && otherMidRole !== effectiveNearestRole) {
        fielderActionPlans[otherMidRole] = {
          role: otherMidRole,
          action: 'BASE_COVER',
          targetPos: { x: 0.0, y: 0.02, z: -(BASE_DIAG * 2 - 0.5) },
          speedMultiplier: 0.96,
        };
      }
    }

    const relayCatchBasePos = activeOutfieldRelay
      ? new THREE.Vector3(activeOutfieldRelay.relayPos.x, 1.15, activeOutfieldRelay.relayPos.z)
      : secondBaseCatchPos.clone();

    // 1投目の横ズレを含めた実際の中継マン捕球位置（2投目の始点になる）
    const computePerpShiftedPos = (
      origin: THREE.Vector3,
      idealGoal: THREE.Vector3,
      sideM: number,
      maxShiftM = 2.4
    ): THREE.Vector3 => {
      const dx = idealGoal.x - origin.x;
      const dz = idealGoal.z - origin.z;
      const len = Math.max(0.1, Math.hypot(dx, dz));
      const px = -dz / len;
      const pz = dx / len;
      const s = THREE.MathUtils.clamp(sideM, -maxShiftM, maxShiftM);
      return new THREE.Vector3(idealGoal.x + px * s, idealGoal.y, idealGoal.z + pz * s);
    };

    const relayActualCatchPos =
      activeOutfieldRelay && activeOutfieldRelay.useRelay
        ? computePerpShiftedPos(
            throwStartPos,
            relayCatchBasePos,
            activeOutfieldRelay.leg1Scatter.sideM,
            2.8
          )
        : relayCatchBasePos;

    const ofLeg1FlightSec = activeOutfieldRelay ? activeOutfieldRelay.leg1FlightSec : 0;
    const ofRelayTurnSec =
      activeOutfieldRelay && activeOutfieldRelay.useRelay ? activeOutfieldRelay.relayTurnSec : 0;
    const ofLeg2FlightSec =
      activeOutfieldRelay && activeOutfieldRelay.useRelay ? activeOutfieldRelay.leg2FlightSec : 0;
    const outfieldThrowFlightSec = hasOutfieldReturnThrow
      ? ofLeg1FlightSec + ofRelayTurnSec + ofLeg2FlightSec
      : 0;
    const ofHasWildEnd = Boolean(
      activeOutfieldRelay &&
        (activeOutfieldRelay.useRelay
          ? activeOutfieldRelay.leg2Scatter?.isWildError
          : activeOutfieldRelay.leg1Scatter.isWildError)
    );
    const outfieldThrowEndSec = hasOutfieldReturnThrow
      ? outfieldThrowStartSec + outfieldThrowFlightSec + (ofHasWildEnd ? 0.72 : 0)
      : ballInterceptSec;

    // 全9ポジションの物理移動プロファイル（反応・加速・走力）＆ 3Dボーンモーション状態トラック構築
    const isGroundCatch = interceptPos.y < 0.72 || outcome.tracking?.trajectoryType === 'GROUNDER';
    interface FielderRuntimeTrack {
      role: string;
      group: THREE.Group;
      setMotion: (p: FielderMotionParams) => void;
      startPos: THREE.Vector3;
      targetPos: THREE.Vector3;
      moveDir: THREE.Vector3;
      totalDist: number;
      plan: FielderActionPlan;
      profile: ReturnType<typeof buildFielderMoveProfile>;
      minArriveSec?: number;
      cycleRad: number;
      clearanceM: number;
      wasWallClamped: boolean;
    }

    const buildTrack = (
      role: string,
      grp: THREE.Group,
      setMotionFn: (p: FielderMotionParams) => void,
      sPos: THREE.Vector3,
      idxSeed: number
    ): FielderRuntimeTrack => {
      const rawPlan = fielderActionPlans[role] ?? {
        role,
        action: 'HOLD' as const,
        targetPos: { x: sPos.x, y: sPos.y, z: sPos.z },
        speedMultiplier: 1.0,
      };
      // ファール時は最寄り野手のみフェンス・ダグアウト手前まで全力で追い、他野手は定位置で打球を見送る
      const effectivePlan: FielderActionPlan =
        isFoul && rawPlan.action !== 'FIELDING'
          ? {
              role,
              action: 'HOLD',
              targetPos: { x: sPos.x, y: sPos.y, z: sPos.z },
              speedMultiplier: 0.75,
            }
          : rawPlan;

      const isPrimary = effectivePlan.action === 'FIELDING';
      const clearanceM = isPrimary ? FIELDER_CLEARANCE_CATCH_M : FIELDER_CLEARANCE_BACKUP_M;

      // クランプ前の本来の目標座標と照合し、フェンス・側壁・バックネットに阻まれた打球（HR・スタンドインファウル）かを判定
      const rawGoalX = isPrimary ? interceptPos.x : effectivePlan.targetPos.x;
      const rawGoalZ = isPrimary ? interceptPos.z : effectivePlan.targetPos.z;
      const clampedGoal = clampFieldPositionToWalls(rawGoalX, rawGoalZ, currentStadiumSpec, clearanceM);
      const tPos = new THREE.Vector3(clampedGoal.x, effectivePlan.targetPos.y, clampedGoal.z);

      const diff = new THREE.Vector3(tPos.x - sPos.x, 0, tPos.z - sPos.z);
      const totalDist = diff.length();
      const moveDir = totalDist > 1e-4 ? diff.clone().divideScalar(totalDist) : new THREE.Vector3(0, 0, 1);

      const attrs = currentFielderAttributes[role] ?? defaultFielderAttr();
      const profile = isPrimary
        ? buildEffectiveFielderProfile(attrs, role, !isGroundCatch)
        : buildFielderMoveProfile(attrs, effectivePlan.speedMultiplier, false);

      let minArriveSec: number | undefined;
      if (!isFoul) {
        if (isPrimary && (isOutOutcome || hasInfieldThrow)) {
          minArriveSec = Math.max(0.18, ballInterceptSec - 0.04);
        } else if (isDoublePlay && pivotFielder && role === pivotFielder.role) {
          minArriveSec = Math.max(0.45, throwStartSec + throwFlightSec * 0.40);
        } else if (hasInfieldThrow && effectivePlan.action === 'BASE_COVER' && (role === '1B' || role === 'P')) {
          minArriveSec = Math.max(0.65, throwEndSec - 0.18);
        } else if (
          hasOutfieldReturnThrow &&
          activeOutfieldRelay?.useRelay &&
          role === activeOutfieldRelay.relayRole
        ) {
          minArriveSec = Math.max(0.75, outfieldThrowStartSec + ofLeg1FlightSec * 0.65);
        }
      }

      return {
        role,
        group: grp,
        setMotion: setMotionFn,
        startPos: sPos.clone(),
        targetPos: tPos,
        moveDir,
        totalDist,
        plan: effectivePlan,
        profile,
        minArriveSec,
        cycleRad: idxSeed * 0.85,
        clearanceM,
        wasWallClamped: clampedGoal.clamped,
      };
    };

    const fielderTracks: FielderRuntimeTrack[] = [];
    fielders.forEach((f, idx) => {
      fielderTracks.push(
        buildTrack(f.role, f.group, (p) => f.rig.setMotion(p), f.initialPos, idx + 1)
      );
    });
    fielderTracks.push(
      buildTrack(
        'C',
        inPlayCatcher.group,
        (p) => inPlayCatcher.setMotion(p),
        new THREE.Vector3(0.05, 0.02, 1.22),
        8
      )
    );
    if (pitcher.rigBones) {
      const pBones = pitcher.rigBones;
      fielderTracks.push(
        buildTrack(
          'P',
          pitcher.group,
          (p) => {
            applyFielderRigMotion(pBones, p);
            pitcher.applyHandedness();
          },
          new THREE.Vector3(0.12, 0.25, -MOUND_DISTANCE),
          9
        )
      );
    }

    function updateAllFieldersAtTime(curSimSec: number, dtSec: number) {
      for (const tr of fielderTracks) {
        const mv = evaluateFielderMovement(curSimSec, tr.totalDist, tr.profile, tr.minArriveSec);
        const curPos =
          tr.totalDist > 0.06
            ? tr.startPos.clone().addScaledVector(tr.moveDir, mv.dist)
            : tr.startPos.clone();

        // 送球が逸れた際、捕球担当野手（1B・中継マン・二/三塁ベースカバー）がボール着弾位置へ横移動して捕球に行くリアル動作
        if (mv.arrived) {
          if (
            hasInfieldThrow &&
            tr.plan.action === 'BASE_COVER' &&
            (tr.role === '1B' || tr.role === 'P') &&
            throwScatter &&
            curSimSec >= throwStartSec
          ) {
            const srcPos = isDoublePlay && pivotFielder ? secondBaseCatchPos : throwStartPos;
            const shifted = computePerpShiftedPos(srcPos, firstBaseCatchPos, throwScatter.sideM, 2.4);
            const shiftAlpha = THREE.MathUtils.clamp(
              (curSimSec - throwStartSec) / Math.max(0.22, throwFlightSec * 0.85),
              0,
              1
            );
            curPos.x = THREE.MathUtils.lerp(curPos.x, shifted.x, shiftAlpha);
            curPos.z = THREE.MathUtils.lerp(curPos.z, shifted.z, shiftAlpha);
          } else if (
            hasOutfieldReturnThrow &&
            activeOutfieldRelay?.useRelay &&
            tr.role === activeOutfieldRelay.relayRole &&
            curSimSec >= outfieldThrowStartSec
          ) {
            const shiftAlpha = THREE.MathUtils.clamp(
              (curSimSec - outfieldThrowStartSec) / Math.max(0.22, ofLeg1FlightSec * 0.88),
              0,
              1
            );
            curPos.x = THREE.MathUtils.lerp(curPos.x, relayActualCatchPos.x, shiftAlpha);
            curPos.z = THREE.MathUtils.lerp(curPos.z, relayActualCatchPos.z, shiftAlpha);
          } else if (
            hasOutfieldReturnThrow &&
            tr.plan.action === 'BASE_COVER' &&
            ((is3B && tr.role === '3B') || (!is3B && (tr.role === 'SS' || tr.role === '2B')))
          ) {
            const finalSc = activeOutfieldRelay?.useRelay
              ? activeOutfieldRelay.leg2Scatter
              : activeOutfieldRelay?.leg1Scatter;
            const legStart = activeOutfieldRelay?.useRelay
              ? outfieldThrowStartSec + ofLeg1FlightSec + ofRelayTurnSec
              : outfieldThrowStartSec;
            const legDur = activeOutfieldRelay?.useRelay ? ofLeg2FlightSec : ofLeg1FlightSec;
            if (finalSc && curSimSec >= legStart) {
              const src = activeOutfieldRelay?.useRelay ? relayActualCatchPos : throwStartPos;
              const shifted = computePerpShiftedPos(src, outfieldReturnTargetPos, finalSc.sideM, 2.3);
              const shiftAlpha = THREE.MathUtils.clamp(
                (curSimSec - legStart) / Math.max(0.22, legDur * 0.85),
                0,
                1
              );
              curPos.x = THREE.MathUtils.lerp(curPos.x, shifted.x, shiftAlpha);
              curPos.z = THREE.MathUtils.lerp(curPos.z, shifted.z, shiftAlpha);
            }
          }
        }

        // 移動途中のフレームでも湾曲バックネット・フェンス・ファウル側壁を絶対にすり抜けないよう毎フレームクランプ
        const frameClamp = clampFieldPositionToWalls(curPos.x, curPos.z, currentStadiumSpec, tr.clearanceM);
        curPos.x = frameClamp.x;
        curPos.z = frameClamp.z;

        if (tr.role === 'P') {
          const dMound = Math.hypot(curPos.x, curPos.z + MOUND_DISTANCE);
          curPos.y = dMound >= 2.7 ? 0.02 : 0.02 + 0.23 * Math.max(0, 1 - dMound / 2.7);
        } else {
          curPos.y = 0.02;
        }
        tr.group.position.copy(curPos);

        const lookAtAngle = (tx: number, tz: number) => Math.atan2(tx - curPos.x, tz - curPos.z);
        let desiredRotY = tr.group.rotation.y;
        let motion: FielderMotionParams;

        const isWatchingOverWall =
          tr.plan.action === 'FIELDING' && (isHR || (isFoul && tr.wasWallClamped));
        const playSettledTime =
          (hasInfieldThrow
            ? throwEndSec
            : hasOutfieldReturnThrow
              ? outfieldThrowEndSec
              : ballInterceptSec) + 0.55;
        const isPostPlayRelax = curSimSec >= playSettledTime && !isError;
        const idleBreathPhase = curSimSec * 1.9 + tr.cycleRad * 0.25;

        if (!mv.arrived && !mv.reacting && mv.velocity > 0.24) {
          desiredRotY = Math.atan2(tr.moveDir.x, tr.moveDir.z);
          tr.cycleRad += calcHumanRunCadenceRadPerSec(mv.velocity) * dtSec;
          motion = {
            mode: 'SPRINT',
            cycleRad: tr.cycleRad,
            speedMps: mv.velocity,
            hasBall: false,
          };
        } else if (mv.reacting) {
          desiredRotY = lookAtAngle(ball.position.x, ball.position.z);
          motion = {
            mode: 'READY',
            cycleRad: idleBreathPhase,
            hasBall: false,
          };
        } else if (isWatchingOverWall) {
          // フェンス・ダグアウト手前 0.65m で立ち止まり、頭上を越えてスタンドへ入る打球を見上げる
          desiredRotY = lookAtAngle(ball.position.x, ball.position.z);
          motion = {
            mode: 'LOOK_UP_WALL',
            cycleRad: idleBreathPhase,
            hasBall: false,
          };
        } else if (tr.plan.action === 'FIELDING' && !isHR) {
          const willThrow = (hasInfieldThrow && !is1BUnassisted) || hasOutfieldReturnThrow;
          const activeTransferSec = hasInfieldThrow ? throwTransferSec : outfieldTransferSec;
          const activeCatchHoldSec = willThrow
            ? Math.min(activeTransferSec * 0.34, primaryMetrics.catchHoldSec)
            : 0.42;
          const activeReleaseSec = hasInfieldThrow ? throwStartSec : outfieldThrowStartSec;

          if (isFumbleError && curSimSec >= ballInterceptSec) {
            desiredRotY = lookAtAngle(ball.position.x, ball.position.z);
            motion = {
              mode: 'CATCH_GROUND',
              hasBall: false,
            };
          } else if (curSimSec < ballInterceptSec + activeCatchHoldSec) {
            // 捕球インパクト＋勢い吸収の「溜め」時間（守備・反応が高いほど短く素早く次の動作へ移行）
            const bDist = Math.hypot(ball.position.x - curPos.x, ball.position.z - curPos.z);
            desiredRotY = bDist > 0.6 ? lookAtAngle(ball.position.x, ball.position.z) : lookAtAngle(0, 0);
            motion = {
              mode: isGroundCatch ? 'CATCH_GROUND' : 'CATCH_HIGH',
              hasBall: !isFoul && !isFumbleError && curSimSec >= ballInterceptSec,
            };
          } else if (willThrow && curSimSec < activeReleaseSec + 0.46) {
            // 両手胸前握り替え(0..0.24) → クロウホップ＆トップ引き上げ(0.24..0.55) → リリース＆フォロースルー(0.55..1.0)
            const throwGoal = hasInfieldThrow
              ? isDoublePlay && pivotFielder
                ? secondBaseCatchPos
                : firstBaseCatchPos
              : activeOutfieldRelay?.useRelay
                ? relayCatchBasePos
                : outfieldReturnTargetPos;
            desiredRotY = lookAtAngle(throwGoal.x, throwGoal.z);
            const prepSpan = Math.max(0.12, activeReleaseSec - (ballInterceptSec + activeCatchHoldSec));
            const tProg =
              curSimSec <= activeReleaseSec
                ? 0.55 * THREE.MathUtils.clamp((curSimSec - (ballInterceptSec + activeCatchHoldSec)) / prepSpan, 0, 1)
                : 0.55 + 0.45 * THREE.MathUtils.clamp((curSimSec - activeReleaseSec) / 0.46, 0, 1);
            motion = {
              mode: 'THROW',
              throwProgress: tProg,
              hasBall: curSimSec < activeReleaseSec,
            };
          } else {
            desiredRotY = hasInfieldThrow
              ? lookAtAngle(firstBaseCatchPos.x, firstBaseCatchPos.z)
              : lookAtAngle(0, -BASE_DIAG);
            motion = {
              mode: isPostPlayRelax ? 'RELAX' : 'READY',
              cycleRad: idleBreathPhase,
              hasBall: !isFoul && (!willThrow && isOutOutcome),
            };
          }
        } else if (tr.plan.action === 'INTERCEPT_ATTEMPT') {
          desiredRotY =
            curSimSec < 1.85
              ? lookAtAngle(tr.targetPos.x, tr.targetPos.z)
              : lookAtAngle(ball.position.x, ball.position.z);
          motion =
            curSimSec < 1.85
              ? { mode: 'CATCH_GROUND', hasBall: false }
              : { mode: isPostPlayRelax ? 'RELAX' : 'READY', cycleRad: idleBreathPhase, hasBall: false };
        } else if (isDoublePlay && pivotFielder && tr.role === pivotFielder.role) {
          const leg1EndSec = throwStartSec + dpLeg1FlightSec;
          const pivotReleaseSec = leg1EndSec + dpRelayTurnSec;
          if (curSimSec < leg1EndSec) {
            desiredRotY = lookAtAngle(throwStartPos.x, throwStartPos.z);
            motion = { mode: 'CATCH_HIGH', hasBall: false };
          } else if (curSimSec < pivotReleaseSec + 0.42) {
            desiredRotY = lookAtAngle(firstBaseCatchPos.x, firstBaseCatchPos.z);
            const pThrow =
              curSimSec <= pivotReleaseSec
                ? 0.55 * THREE.MathUtils.clamp((curSimSec - leg1EndSec) / Math.max(0.12, dpRelayTurnSec), 0, 1)
                : 0.55 + 0.45 * THREE.MathUtils.clamp((curSimSec - pivotReleaseSec) / 0.42, 0, 1);
            motion = { mode: 'THROW', throwProgress: pThrow, hasBall: curSimSec < pivotReleaseSec };
          } else {
            desiredRotY = lookAtAngle(firstBaseCatchPos.x, firstBaseCatchPos.z);
            motion = { mode: isPostPlayRelax ? 'RELAX' : 'READY', cycleRad: idleBreathPhase, hasBall: false };
          }
        } else if (
          hasInfieldThrow &&
          tr.plan.action === 'BASE_COVER' &&
          (tr.role === '1B' || tr.role === 'P')
        ) {
          const srcPos = isDoublePlay && pivotFielder ? secondBaseCatchPos : throwStartPos;
          desiredRotY = lookAtAngle(srcPos.x, srcPos.z);
          const scVert = throwScatter?.vertM ?? 0;
          const isHighCatch = isWildThrowError || scVert > 0.48;
          const isDirtScoop = Boolean(throwScatter?.isOneHop || scVert < -0.45);
          if (curSimSec >= throwStartSec + throwFlightSec * 0.22 && curSimSec <= throwEndSec + 0.85) {
            motion = {
              mode: isHighCatch ? 'CATCH_HIGH' : isDirtScoop ? 'CATCH_GROUND' : 'STRETCH_1B',
              hasBall: !isWildThrowError && curSimSec >= throwEndSec,
            };
          } else {
            motion = {
              mode: isPostPlayRelax ? 'RELAX' : 'READY',
              cycleRad: idleBreathPhase,
              hasBall: !isWildThrowError && curSimSec >= throwEndSec,
            };
          }
        } else if (
          hasOutfieldReturnThrow &&
          activeOutfieldRelay?.useRelay &&
          tr.role === activeOutfieldRelay.relayRole
        ) {
          // ■ 外野中継マン（SS / 2B）：1投目を捕球し、素早くターンして目標塁（2B/3B）へ2投目をリレー送球！
          const ofLeg1EndSec = outfieldThrowStartSec + ofLeg1FlightSec;
          const ofRelayReleaseSec = ofLeg1EndSec + ofRelayTurnSec;
          const leg1Sc = activeOutfieldRelay.leg1Scatter;
          const isLowHop1 = leg1Sc.isOneHop || leg1Sc.vertM < -0.42;
          if (curSimSec < ofLeg1EndSec) {
            desiredRotY = lookAtAngle(throwStartPos.x, throwStartPos.z);
            motion = {
              mode:
                curSimSec >= outfieldThrowStartSec + ofLeg1FlightSec * 0.45 && isLowHop1
                  ? 'CATCH_GROUND'
                  : 'CATCH_HIGH',
              hasBall: false,
            };
          } else if (curSimSec < ofRelayReleaseSec + 0.44) {
            desiredRotY = lookAtAngle(outfieldReturnTargetPos.x, outfieldReturnTargetPos.z);
            const rThrow =
              curSimSec <= ofRelayReleaseSec
                ? 0.55 * THREE.MathUtils.clamp((curSimSec - ofLeg1EndSec) / Math.max(0.14, ofRelayTurnSec), 0, 1)
                : 0.55 + 0.45 * THREE.MathUtils.clamp((curSimSec - ofRelayReleaseSec) / 0.44, 0, 1);
            motion = {
              mode: 'THROW',
              throwProgress: rThrow,
              hasBall: curSimSec < ofRelayReleaseSec,
            };
          } else {
            desiredRotY = lookAtAngle(outfieldReturnTargetPos.x, outfieldReturnTargetPos.z);
            motion = { mode: isPostPlayRelax ? 'RELAX' : 'READY', cycleRad: idleBreathPhase, hasBall: false };
          }
        } else if (
          hasOutfieldReturnThrow &&
          tr.plan.action === 'BASE_COVER' &&
          ((is3B && tr.role === '3B') || (!is3B && (tr.role === 'SS' || tr.role === '2B')))
        ) {
          // 二塁・三塁ベースカバーの内野手（中継マンまたは外野手からの返球を受ける）
          const src = activeOutfieldRelay?.useRelay ? relayActualCatchPos : throwStartPos;
          desiredRotY = lookAtAngle(src.x, src.z);
          const finalSc = activeOutfieldRelay?.useRelay
            ? activeOutfieldRelay.leg2Scatter
            : activeOutfieldRelay?.leg1Scatter;
          const legStart = activeOutfieldRelay?.useRelay
            ? outfieldThrowStartSec + ofLeg1FlightSec + ofRelayTurnSec
            : outfieldThrowStartSec;
          const isWildEnd = Boolean(finalSc?.isWildError);
          const isHighEnd = isWildEnd || (finalSc?.vertM ?? 0) > 0.45;
          const isDirtEnd = Boolean(finalSc?.isOneHop || (finalSc?.vertM ?? 0) < -0.42);
          if (curSimSec >= legStart && curSimSec <= outfieldThrowEndSec + 0.65) {
            motion = {
              mode: isHighEnd ? 'CATCH_HIGH' : isDirtEnd ? 'CATCH_GROUND' : 'READY',
              cycleRad: idleBreathPhase,
              hasBall: !isWildEnd && curSimSec >= outfieldThrowEndSec,
            };
          } else {
            motion = {
              mode: isPostPlayRelax ? 'RELAX' : 'READY',
              cycleRad: idleBreathPhase,
              hasBall: !isWildEnd && curSimSec >= outfieldThrowEndSec,
            };
          }
        } else {
          const bDist = Math.hypot(ball.position.x - curPos.x, ball.position.z - curPos.z);
          desiredRotY = bDist > 0.8 ? lookAtAngle(ball.position.x, ball.position.z) : lookAtAngle(0, -BASE_DIAG);
          motion = {
            mode:
              tr.plan.action === 'CUTOFF' && curSimSec >= ballInterceptSec && !isPostPlayRelax
                ? 'CATCH_HIGH'
                : isPostPlayRelax
                  ? 'RELAX'
                  : 'READY',
            cycleRad: idleBreathPhase,
            hasBall: false,
          };
        }

        motion.dtSec = curSimSec <= 0.03 ? 0 : dtSec;

        if (curSimSec <= 0.03) {
          tr.group.rotation.y = desiredRotY;
        } else {
          const curY = tr.group.rotation.y;
          const delta = Math.atan2(Math.sin(desiredRotY - curY), Math.cos(desiredRotY - curY));
          tr.group.rotation.y = curY + delta * Math.min(1.0, Math.max(0.06, dtSec * 8.2));
        }
        tr.setMotion(motion);
      }
    }

    // ドロップバット初期位置
    const isLeftyBatter = runParams.bats === 'L';
    const initialBatterPos = new THREE.Vector3(isLeftyBatter ? 0.92 : -0.92, 0.02, 0.18);
    const batDropStart = new THREE.Vector3(isLeftyBatter ? 0.65 : -0.65, 0.95, 0.12);
    const batDropEnd = new THREE.Vector3(isLeftyBatter ? 1.45 : -1.45, 0.045, -1.65);
    droppedBatGroup.visible = true;
    droppedBatGroup.position.copy(batDropStart);
    droppedBatGroup.rotation.set(0, 0, 0);

    // 走者ウェイポイント（実寸 27.431m / BASE_DIAG = 19.397m 基準）
    const b1Spot = new THREE.Vector3(BASE_DIAG + 0.2, 0.02, -(BASE_DIAG + 0.2));
    const b1Overrun = new THREE.Vector3(BASE_DIAG + 3.1, 0.02, -(BASE_DIAG + 3.1));
    const b2Spot = new THREE.Vector3(0.4, 0.02, -(BASE_DIAG * 2 - 0.4));
    const b3Spot = new THREE.Vector3(-(BASE_DIAG - 0.4), 0.02, -(BASE_DIAG - 0.4));

    const runnerWaypoints: THREE.Vector3[] = [initialBatterPos.clone()];
    if (sprintGoal === 'FOUL') {
      runnerWaypoints.push(new THREE.Vector3(3.4, 0.02, -2.5));
      runnerWaypoints.push(new THREE.Vector3(8.0, 0.02, -6.8));
    } else if (sprintGoal === 'DOUBLE') {
      runnerWaypoints.push(new THREE.Vector3(3.5, 0.02, -2.6));
      runnerWaypoints.push(new THREE.Vector3(16.2, 0.02, -14.2));
      runnerWaypoints.push(new THREE.Vector3(20.1, 0.02, -17.8));
      runnerWaypoints.push(new THREE.Vector3(19.0, 0.02, -19.8));
      runnerWaypoints.push(new THREE.Vector3(10.0, 0.02, -29.2));
      runnerWaypoints.push(b2Spot);
    } else if (sprintGoal === 'TRIPLE' || sprintGoal === 'HR') {
      runnerWaypoints.push(new THREE.Vector3(3.5, 0.02, -2.6));
      runnerWaypoints.push(new THREE.Vector3(16.2, 0.02, -14.2));
      runnerWaypoints.push(new THREE.Vector3(20.1, 0.02, -17.8));
      runnerWaypoints.push(new THREE.Vector3(19.0, 0.02, -19.8));
      runnerWaypoints.push(new THREE.Vector3(10.0, 0.02, -29.2));
      runnerWaypoints.push(b2Spot.clone());
      runnerWaypoints.push(b3Spot.clone());
      if (sprintGoal === 'HR') {
        runnerWaypoints.push(new THREE.Vector3(-0.4, 0.02, -0.4));
      }
    } else {
      // FIRST: 3フィートレーン沿いに一塁ベースを踏破・駆け抜け
      runnerWaypoints.push(new THREE.Vector3(3.5, 0.02, -2.6));
      runnerWaypoints.push(b1Spot.clone());
      runnerWaypoints.push(b1Overrun.clone());
    }

    // ポリライン総延長と 1B到達時点の実ポリライン距離を算出
    let polyTotalLen = 0;
    let firstBasePolyDist = 0;
    for (let i = 0; i < runnerWaypoints.length - 1; i++) {
      const seg = runnerWaypoints[i].distanceTo(runnerWaypoints[i + 1]);
      polyTotalLen += seg;
      if (sprintGoal === 'FIRST' && i === 1) {
        firstBasePolyDist = polyTotalLen;
      }
    }
    if (sprintGoal !== 'FIRST') {
      firstBasePolyDist = BASE_DISTANCE;
    }

    // バイオメカニクス準拠・リアルスプリント曲線
    const sprintProfile = buildRunnerSprintProfile(
      runParams.speed,
      runParams.accel,
      runParams.reaction,
      runParams.bats
    );
    const firstBaseArrivalSec = solveSprintTimeForDistance(
      sprintProfile.effectiveFirstBaseDist,
      sprintProfile
    );
    const paceFactor = sprintGoal === 'HR' ? 0.78 : 1.0;
    const scaledProfile = {
      ...sprintProfile,
      vMax: sprintProfile.vMax * paceFactor,
    };

    // 実ポリライン上の1塁座標に実測 firstBaseArrivalSec でちょうど届くよう距離換算比率を計算
    const polyDistScale =
      sprintProfile.effectiveFirstBaseDist > 0
        ? firstBasePolyDist / sprintProfile.effectiveFirstBaseDist
        : 1.0;

    let sprintDurationSec: number;
    if (sprintGoal === 'FOUL') {
      sprintDurationSec = 1.65;
    } else if (sprintGoal === 'HR') {
      sprintDurationSec = Math.max(sim.firstImpactTimeSec + 0.6, 5.5);
    } else {
      sprintDurationSec = solveSprintTimeForDistance(polyTotalLen / polyDistScale, scaledProfile);
    }

    const totalActionSec = Math.max(
      ballInterceptSec,
      hasInfieldThrow ? throwEndSec + wildOverthrowRollSec : 0,
      hasOutfieldReturnThrow ? outfieldThrowEndSec + 0.35 : 0,
      sprintDurationSec
    );

    // ステップ2: 重要場面（併殺打・最終アウト・一塁±0.16s接戦）のみ一塁寄りダイナミックカメラを発動
    const closePlayMarginSec = hasInfieldThrow
      ? Math.abs(throwEndSec - firstBaseArrivalSec)
      : Infinity;
    const useCrucialCam = shouldTriggerFirstBaseCrucialCamera({
      inPlayOutcome: inPlay,
      hasInfieldThrow,
      isDoublePlay,
      isFinalOut,
      closePlayMarginSec,
    });
    const broadcastRigs = computeBroadcastRigPositions(currentStadiumSpec, BASE_DIAG);
    const broadcastCtrl = createBroadcastCameraController();
    const primaryTrack =
      fielderTracks.find((t) => t.plan.action === 'FIELDING') ?? fielderTracks[0];

    function updateInPlayCameraAtTime(curSimSec: number, dtSec: number): boolean {
      const pPos = primaryTrack ? primaryTrack.group.position : interceptPos;
      const shot = evaluateInPlayCameraByStyle(currentInPlayCameraStyle, {
        simSec: curSimSec,
        ballPos: ball.position,
        interceptPos,
        ballInterceptSec,
        firstImpactSec: sim.firstImpactTimeSec,
        runnerPos: batter.group.position,
        primaryFielderPos: pPos,
        firstBasePos: b1Spot,
        secondBasePos: b2Spot,
        thirdBasePos: b3Spot,
        isFoul,
        isHR,
        isExtraBase: is2B || is3B,
        isTriple: is3B,
        isOutOutcome,
        hasInfieldThrow,
        isDoublePlay,
        throwStartSec,
        throwEndSec,
        useCrucial1BCam: useCrucialCam,
        rigs: broadcastRigs,
      });
      broadcastCtrl.applyToCamera(camera, cameraTarget, shot, dtSec);
      if (ball.visible) {
        ball.scale.setScalar(shot.ballVisualScale);
      }
      return currentInPlayCameraStyle === 'DYNAMIC' && useCrucialCam && shot.camId === 'DUGOUT_3B';
    }

    batter.setBatVisible(false);

    const startTime = performance.now();
    let lastPuffTime = startTime - 100;
    let runCycleAccumRad = 0;
    let prevSimSec = 0;

    function updateDynamicTracers(curSimSec: number) {
      const rawTrail = sampleSpeedScaledTrail(sim, curSimSec, ballInterceptSec, 0.28);
      if (rawTrail.length >= 2) {
        tracerPoints.length = 0;
        for (const pt of rawTrail) {
          tracerPoints.push(new THREE.Vector3(pt.x, pt.y, pt.z));
        }
        updateRibbonGeometry(tracerRibbonGeo, tracerPoints, 0.44, camera.position, true);
        updateRibbonGeometry(tracerCoreRibbonGeo, tracerPoints, 0.16, camera.position, true);
        tracerRibbonMesh.visible = true;
        tracerCoreRibbonMesh.visible = true;
      } else {
        tracerRibbonMesh.visible = false;
        tracerCoreRibbonMesh.visible = false;
      }

      const activeThrowStart = hasInfieldThrow ? throwStartSec : outfieldThrowStartSec;
      const activeThrowFlight = hasInfieldThrow ? throwFlightSec : outfieldThrowFlightSec;
      if ((hasInfieldThrow && !is1BUnassisted || hasOutfieldReturnThrow) && curSimSec >= activeThrowStart) {
        const throwElapsed = curSimSec - activeThrowStart;
        const throwTailM =
          throwElapsed <= activeThrowFlight
            ? 9.5
            : Math.max(0, 9.5 * (1 - (throwElapsed - activeThrowFlight) / 0.25));
        const trimmedThrow = trimPolylineTail(throwTracerPoints, throwTailM);
        if (trimmedThrow.length >= 2) {
          updateRibbonGeometry(throwTracerGeo, trimmedThrow, 0.34, camera.position, true);
          updateRibbonGeometry(throwCoreGeo, trimmedThrow, 0.11, camera.position, true);
          throwTracerMesh.visible = true;
          throwCoreMesh.visible = true;
        } else {
          throwTracerMesh.visible = false;
          throwCoreMesh.visible = false;
        }
      }
    }

    const calcGravityArcHeight = (legSec: number): number =>
      THREE.MathUtils.clamp(0.125 * 9.81 * legSec * legSec, 0.24, 11.5);

    const evalScatteredThrowPos = (
      origin: THREE.Vector3,
      idealGoal: THREE.Vector3,
      legSec: number,
      elapsedSec: number,
      scatter?: { sideM: number; vertM: number; isOneHop: boolean; isWildError: boolean }
    ): { pos: THREE.Vector3; caught: boolean; hitDirtHop: boolean } => {
      const dx = idealGoal.x - origin.x;
      const dz = idealGoal.z - origin.z;
      const len = Math.max(0.1, Math.hypot(dx, dz));
      const ux = dx / len;
      const uz = dz / len;
      const px = -uz;
      const pz = ux;

      const sideM = scatter?.sideM ?? 0;
      const vertM = scatter?.vertM ?? 0;
      const isOneHop = Boolean(scatter?.isOneHop);
      const isWild = Boolean(scatter?.isWildError);

      const goalPos = new THREE.Vector3(
        idealGoal.x + px * sideM,
        Math.max(0.14, idealGoal.y + vertM),
        idealGoal.z + pz * sideM
      );

      if (!isWild) {
        const p = THREE.MathUtils.clamp(elapsedSec / Math.max(0.1, legSec), 0, 1);
        if (isOneHop) {
          const hopSplit = 0.78;
          const hopSpot = new THREE.Vector3(
            origin.x + (goalPos.x - origin.x) * hopSplit,
            0.04,
            origin.z + (goalPos.z - origin.z) * hopSplit
          );
          const scoopGoal = new THREE.Vector3(goalPos.x, 0.42, goalPos.z);
          if (p <= hopSplit) {
            const u = p / hopSplit;
            const cur = new THREE.Vector3().lerpVectors(origin, hopSpot, u);
            cur.y += Math.sin(u * Math.PI) * calcGravityArcHeight(legSec * hopSplit);
            return { pos: cur, caught: false, hitDirtHop: Math.abs(p - hopSplit) < 0.04 };
          } else {
            const u = (p - hopSplit) / (1 - hopSplit);
            const cur = new THREE.Vector3().lerpVectors(hopSpot, scoopGoal, u);
            cur.y += Math.sin(u * Math.PI) * 0.22;
            return { pos: cur, caught: p >= 0.99, hitDirtHop: false };
          }
        }
        const cur = new THREE.Vector3().lerpVectors(origin, goalPos, p);
        cur.y += Math.sin(p * Math.PI) * calcGravityArcHeight(legSec);
        return { pos: cur, caught: p >= 0.99, hitDirtHop: false };
      }

      // 悪送球エラー（isWildError === true）：捕球手の横・頭上を抜けてファウルゾーン後方へ転がる！
      const passGoal = new THREE.Vector3(
        idealGoal.x + px * (Math.abs(sideM) < 0.9 ? (sideM >= 0 ? 1.85 : -1.85) : sideM),
        isOneHop ? 0.35 : Math.max(1.95, idealGoal.y + Math.max(0.85, vertM)),
        idealGoal.z + pz * (Math.abs(sideM) < 0.9 ? (sideM >= 0 ? 1.85 : -1.85) : sideM)
      );
      if (elapsedSec <= legSec) {
        const p = THREE.MathUtils.clamp(elapsedSec / Math.max(0.1, legSec), 0, 1);
        const cur = new THREE.Vector3().lerpVectors(origin, passGoal, p);
        cur.y += Math.sin(p * Math.PI) * calcGravityArcHeight(legSec);
        return { pos: cur, caught: false, hitDirtHop: false };
      }
      const overT = THREE.MathUtils.clamp((elapsedSec - legSec) / 0.82, 0, 1);
      const easeOver = 1 - Math.pow(1 - overT, 1.8);
      const rawBeyondX = passGoal.x + ux * 8.5 + px * (sideM * 0.45);
      const rawBeyondZ = passGoal.z + uz * 8.5 + pz * (sideM * 0.45);
      const clampedBeyond = clampFieldPositionToWalls(rawBeyondX, rawBeyondZ, currentStadiumSpec, 0.25);
      const cur = new THREE.Vector3(
        THREE.MathUtils.lerp(passGoal.x, clampedBeyond.x, easeOver),
        Math.max(0.045, passGoal.y * (1 - Math.min(1, overT * 1.45)) + Math.abs(Math.sin(overT * Math.PI * 2.5)) * 0.22 * (1 - overT)),
        THREE.MathUtils.lerp(passGoal.z, clampedBeyond.z, easeOver)
      );
      return { pos: cur, caught: false, hitDirtHop: Math.abs(overT - 0.68) < 0.05 };
    };

    let hopPuffSpawned = false;

    // -------------------------------------------------------------
    // インプレー物理イベント効果音（捕球・バウンド・フェンス）＆ 結果コール確定時刻
    // -------------------------------------------------------------
    const sfxWallHitSec =
      sim.hitFenceWall || sim.clearedFenceHR || (isFoul && sim.firstImpactTimeSec > 0.45)
        ? sim.firstImpactTimeSec
        : Infinity;
    const sfxTurfBounceSec =
      !isHR && !isOutOutcome && !hasInfieldThrow && !sim.hitFenceWall && sim.firstImpactTimeSec > 0.25
        ? sim.firstImpactTimeSec
        : Infinity;
    const sfxFielderCatchSec =
      !isHR && !isFoul && !isFumbleError ? ballInterceptSec : Infinity;
    const sfxRelayCatchSec =
      hasInfieldThrow && isDoublePlay && pivotFielder
        ? throwStartSec + dpLeg1FlightSec
        : hasOutfieldReturnThrow && activeOutfieldRelay?.useRelay
          ? outfieldThrowStartSec + ofLeg1FlightSec
          : Infinity;
    const sfxFinalThrowCatchSec =
      hasInfieldThrow && !isWildThrowError
        ? throwEndSec
        : hasOutfieldReturnThrow && !ofHasWildEnd
          ? outfieldThrowStartSec + outfieldThrowFlightSec
          : Infinity;

    let resolveCalloutSec: number;
    if (isFoul) {
      resolveCalloutSec = Math.min(sim.firstImpactTimeSec + 0.14, 2.05);
    } else if (isHR) {
      resolveCalloutSec = Math.max(1.55, sim.firstImpactTimeSec + 0.08);
    } else if (isOutOutcome && !hasInfieldThrow) {
      // フライ・ライナーアウト：野手がグラブで捕球した直後
      resolveCalloutSec = ballInterceptSec + 0.16;
    } else if (hasInfieldThrow && isOutOutcome) {
      // ゴロ送球アウト・併殺打・犠打：一塁手のミットに送球が収まった直後
      resolveCalloutSec = throwEndSec + 0.16;
    } else if (hasInfieldThrow && !isOutOutcome) {
      // 内野安打・悪送球エラー：打者走者が一塁を駆け抜けた／暴投が逸れた直後
      resolveCalloutSec =
        Math.max(firstBaseArrivalSec, isWildThrowError ? throwEndSec + 0.35 : throwEndSec) + 0.14;
    } else if (isFumbleError) {
      // 捕球ファンブル失策：ボールがグラブからこぼれ落ち、走者が一塁へ駆け込むタイミングで確定表示
      resolveCalloutSec = Math.max(ballInterceptSec + 0.85, firstBaseArrivalSec * 0.88);
    } else if (is2B || is3B) {
      // 二塁打・三塁打：打球が外野を抜けて走者が二・三塁へ到達する瞬間
      resolveCalloutSec = Math.max(ballInterceptSec + 0.35, sprintDurationSec - 0.35);
    } else {
      // クリーンヒット（単打）：打球が外野芝へ落ち、野手が処理に入る／一塁駆け抜け直前
      resolveCalloutSec = Math.max(
        sim.firstImpactTimeSec + 0.32,
        Math.min(ballInterceptSec + 0.22, firstBaseArrivalSec * 0.90)
      );
    }

    let firedWallSfx = false;
    let firedBounceSfx = false;
    let firedFielderCatchSfx = false;
    let firedRelayCatchSfx = false;
    let firedFinalThrowSfx = false;
    let firedPlayResolved = false;

    function fireScheduledInPlayEvents(curSimSec: number) {
      if (!firedWallSfx && curSimSec >= sfxWallHitSec) {
        firedWallSfx = true;
        sfx.playFenceOrBounce(true);
      }
      if (!firedBounceSfx && curSimSec >= sfxTurfBounceSec) {
        firedBounceSfx = true;
        sfx.playFenceOrBounce(false);
      }
      if (!firedFielderCatchSfx && curSimSec >= sfxFielderCatchSec) {
        firedFielderCatchSfx = true;
        sfx.playFielderGlove(isGroundCatch);
      }
      if (!firedRelayCatchSfx && curSimSec >= sfxRelayCatchSec) {
        firedRelayCatchSfx = true;
        sfx.playFielderGlove(false);
      }
      if (!firedFinalThrowSfx && curSimSec >= sfxFinalThrowCatchSec) {
        firedFinalThrowSfx = true;
        sfx.playFielderGlove(false);
      }
      if (!firedPlayResolved && curSimSec >= resolveCalloutSec) {
        firedPlayResolved = true;
        onPlayResolved?.(outcome);
      }
    }

    function battedLoop(now: number) {
      const realElapsedMs = now - startTime;
      const simSec = (realElapsedMs / 1000) * playbackSpeed;
      const dtSim = Math.max(0, simSec - prevSimSec);
      prevSimSec = simSec;

      const totalProgress = Math.min(1.0, simSec / totalActionSec);

      // 1. ボール物理軌道の更新（フェーズ1：打球飛行＆バウンド／フェーズ2：送球物理放物線）
      if (simSec <= ballInterceptSec) {
        ball.visible = true;
        ballGroundShadow.visible = true;
        ball.scale.setScalar(3.5);
        const s = sampleBattedBallAtTime(sim, simSec);
        ball.position.set(s.x, s.y, s.z);
        ballGroundShadow.position.set(s.x, 0.035, s.z);
        const shadowScale = THREE.MathUtils.clamp(1.0 - (s.y / (sim.apexHeightM + 2)) * 0.45, 0.5, 1.2);
        ballGroundShadow.scale.set(shadowScale, shadowScale, shadowScale);
      } else if (hasInfieldThrow && is1BUnassisted) {
        ball.visible = false;
        ballGroundShadow.visible = false;
      } else if (hasInfieldThrow && simSec < throwStartSec) {
        // 捕球野手のグラブ・右手に収まっている握り替え期間（FielderRig.handBall が表示）
        ball.visible = false;
        ballGroundShadow.visible = false;
      } else if (hasInfieldThrow && simSec >= throwStartSec) {
        const throwElapsed = simSec - throwStartSec;
        if (isDoublePlay && pivotFielder) {
          const relayCatchElapsed = dpLeg1FlightSec;
          const relayReleaseElapsed = dpLeg1FlightSec + dpRelayTurnSec;
          if (throwElapsed < relayCatchElapsed) {
            const p1 = THREE.MathUtils.clamp(throwElapsed / Math.max(0.1, dpLeg1FlightSec), 0, 1);
            const curThrow = new THREE.Vector3().lerpVectors(throwStartPos, secondBaseCatchPos, p1);
            curThrow.y += Math.sin(p1 * Math.PI) * calcGravityArcHeight(dpLeg1FlightSec);
            ball.visible = true;
            ballGroundShadow.visible = true;
            ball.scale.setScalar(2.4);
            ball.position.copy(curThrow);
            ballGroundShadow.position.set(curThrow.x, 0.035, curThrow.z);
            ballGroundShadow.scale.set(0.65, 0.65, 0.65);
            if (throwTracerPoints.length === 0) throwTracerPoints.push(throwStartPos.clone());
            if (throwTracerPoints[throwTracerPoints.length - 1].distanceTo(curThrow) > 0.25) {
              throwTracerPoints.push(curThrow.clone());
            }
          } else if (throwElapsed < relayReleaseElapsed) {
            // 二塁ベース上での中継ターン握り替え中（二塁手ボーンの handBall が表示）
            ball.visible = false;
            ballGroundShadow.visible = false;
            throwTracerPoints.length = 0;
          } else {
            const leg2Elapsed = throwElapsed - relayReleaseElapsed;
            const sc2 = evalScatteredThrowPos(
              secondBaseCatchPos,
              firstBaseCatchPos,
              dpLeg2FlightSec,
              leg2Elapsed,
              throwScatter
            );
            if (sc2.hitDirtHop && !hopPuffSpawned) {
              hopPuffSpawned = true;
              spawnDirtPuff(sc2.pos.x, sc2.pos.z, now, 1.25);
            }
            ball.visible = !sc2.caught;
            ballGroundShadow.visible = !sc2.caught;
            ball.scale.setScalar(2.4);
            ball.position.copy(sc2.pos);
            ballGroundShadow.position.set(sc2.pos.x, 0.035, sc2.pos.z);
            ballGroundShadow.scale.set(0.65, 0.65, 0.65);
            if (throwTracerPoints.length === 0) throwTracerPoints.push(secondBaseCatchPos.clone());
            if (throwTracerPoints[throwTracerPoints.length - 1].distanceTo(sc2.pos) > 0.25) {
              throwTracerPoints.push(sc2.pos.clone());
            }
          }
        } else {
          const sc1 = evalScatteredThrowPos(
            throwStartPos,
            firstBaseCatchPos,
            throwFlightSec,
            throwElapsed,
            throwScatter
          );
          if (sc1.hitDirtHop && !hopPuffSpawned) {
            hopPuffSpawned = true;
            spawnDirtPuff(sc1.pos.x, sc1.pos.z, now, 1.25);
          }

          ball.visible = !sc1.caught;
          ballGroundShadow.visible = !sc1.caught;
          ball.scale.setScalar(2.4);
          ball.position.copy(sc1.pos);
          ballGroundShadow.position.set(sc1.pos.x, 0.035, sc1.pos.z);
          ballGroundShadow.scale.set(0.65, 0.65, 0.65);

          if (throwTracerPoints.length === 0) {
            throwTracerPoints.push(throwStartPos.clone());
          }
          if (throwTracerPoints[throwTracerPoints.length - 1].distanceTo(sc1.pos) > 0.25) {
            throwTracerPoints.push(sc1.pos.clone());
          }
        }
      } else if (hasOutfieldReturnThrow && simSec < outfieldThrowStartSec) {
        // 外野手が打球を拾い上げて返球体制へ移る握り替え期間
        ball.visible = false;
        ballGroundShadow.visible = false;
      } else if (hasOutfieldReturnThrow && simSec >= outfieldThrowStartSec && activeOutfieldRelay) {
        const retElapsed = simSec - outfieldThrowStartSec;
        if (activeOutfieldRelay.useRelay) {
          // ■ 2段階中継プレー（1投目: 外野手 → 中継マン SS/2B ／ ターン ／ 2投目: 中継マン → 2B/3Bベース）
          const relayCatchElapsed = ofLeg1FlightSec;
          const relayReleaseElapsed = ofLeg1FlightSec + ofRelayTurnSec;
          if (retElapsed < relayCatchElapsed) {
            const scLeg1 = evalScatteredThrowPos(
              throwStartPos,
              relayCatchBasePos,
              ofLeg1FlightSec,
              retElapsed,
              { ...activeOutfieldRelay.leg1Scatter, isWildError: false }
            );
            if (scLeg1.hitDirtHop && !hopPuffSpawned) {
              hopPuffSpawned = true;
              spawnDirtPuff(scLeg1.pos.x, scLeg1.pos.z, now, 1.15);
            }
            ball.visible = true;
            ballGroundShadow.visible = true;
            ball.scale.setScalar(2.4);
            ball.position.copy(scLeg1.pos);
            ballGroundShadow.position.set(scLeg1.pos.x, 0.035, scLeg1.pos.z);
            ballGroundShadow.scale.set(0.65, 0.65, 0.65);
            if (throwTracerPoints.length === 0) throwTracerPoints.push(throwStartPos.clone());
            if (throwTracerPoints[throwTracerPoints.length - 1].distanceTo(scLeg1.pos) > 0.25) {
              throwTracerPoints.push(scLeg1.pos.clone());
            }
          } else if (retElapsed < relayReleaseElapsed) {
            // 中継マンがボールを握り替えて素早くターン中（FielderRig.handBall が表示）
            ball.visible = false;
            ballGroundShadow.visible = false;
            throwTracerPoints.length = 0;
            hopPuffSpawned = false;
          } else {
            const leg2Elapsed = retElapsed - relayReleaseElapsed;
            const scLeg2 = evalScatteredThrowPos(
              relayActualCatchPos,
              outfieldReturnTargetPos,
              ofLeg2FlightSec,
              leg2Elapsed,
              activeOutfieldRelay.leg2Scatter
            );
            if (scLeg2.hitDirtHop && !hopPuffSpawned) {
              hopPuffSpawned = true;
              spawnDirtPuff(scLeg2.pos.x, scLeg2.pos.z, now, 1.25);
            }
            ball.visible = !scLeg2.caught;
            ballGroundShadow.visible = !scLeg2.caught;
            ball.scale.setScalar(2.4);
            ball.position.copy(scLeg2.pos);
            ballGroundShadow.position.set(scLeg2.pos.x, 0.035, scLeg2.pos.z);
            ballGroundShadow.scale.set(0.65, 0.65, 0.65);
            if (throwTracerPoints.length === 0) throwTracerPoints.push(relayActualCatchPos.clone());
            if (throwTracerPoints[throwTracerPoints.length - 1].distanceTo(scLeg2.pos) > 0.25) {
              throwTracerPoints.push(scLeg2.pos.clone());
            }
          }
        } else {
          // 浅い外野ヒット等での1段階返球（肩の限界を超える場合はワンバウンドで届く）
          const scDirect = evalScatteredThrowPos(
            throwStartPos,
            outfieldReturnTargetPos,
            ofLeg1FlightSec,
            retElapsed,
            activeOutfieldRelay.leg1Scatter
          );
          if (scDirect.hitDirtHop && !hopPuffSpawned) {
            hopPuffSpawned = true;
            spawnDirtPuff(scDirect.pos.x, scDirect.pos.z, now, 1.25);
          }
          ball.visible = !scDirect.caught;
          ballGroundShadow.visible = !scDirect.caught;
          ball.scale.setScalar(2.4);
          ball.position.copy(scDirect.pos);
          ballGroundShadow.position.set(scDirect.pos.x, 0.035, scDirect.pos.z);
          ballGroundShadow.scale.set(0.65, 0.65, 0.65);

          if (throwTracerPoints.length === 0) {
            throwTracerPoints.push(throwStartPos.clone());
          }
          if (throwTracerPoints[throwTracerPoints.length - 1].distanceTo(scDirect.pos) > 0.25) {
            throwTracerPoints.push(scDirect.pos.clone());
          }
        }
      } else if (isFumbleError && !isFoul) {
        // ファンブル・落球エラー：野手のグラブからこぼれて足元 1.8m 脇へ転がる
        const bobbleP = Math.min(1.0, (simSec - ballInterceptSec) / 0.9);
        const easeBobble = 1 - Math.pow(1 - bobbleP, 2);
        ball.visible = true;
        ballGroundShadow.visible = true;
        ball.scale.setScalar(2.6);
        const bx = interceptPos.x + (interceptPos.x >= 0 ? 1.6 : -1.6) * easeBobble;
        const bz = interceptPos.z + 1.3 * easeBobble;
        ball.position.set(bx, 0.045, bz);
        ballGroundShadow.position.set(bx, 0.035, bz);
        ballGroundShadow.scale.set(0.7, 0.7, 0.7);
      } else if (isOutOutcome && !isFoul) {
        // フライ・ライナー捕球完了後はグラブ内に収納
        ball.visible = false;
        ballGroundShadow.visible = false;
      }

      // 現在速度に比例したダイナミック・トレーサー尾（高速＝長、減速・停止＝短〜消滅）
      updateDynamicTracers(simSec);

      // 2. ドロップバット落下アニメーション（打撃直後 0.40秒で地面へ転がる）
      const batT = Math.min(1.0, simSec / 0.40);
      const easeBat = 1 - Math.pow(1 - batT, 2);
      droppedBatGroup.position.lerpVectors(batDropStart, batDropEnd, easeBat);
      droppedBatGroup.position.y += Math.sin(batT * Math.PI) * 0.38;
      droppedBatGroup.rotation.x = easeBat * (Math.PI * 0.5);
      droppedBatGroup.rotation.z = easeBat * (isLeftyBatter ? -1.1 : 1.1);
      droppedBatGroup.rotation.y = easeBat * 2.4;

      // 3. 打者走者のリアル速度スプリント更新
      const clampedRunSec = Math.min(simSec, sprintDurationSec);
      const kin = evaluateSprintKinematics(clampedRunSec, scaledProfile);
      const curDistOnPoly = Math.min(polyTotalLen, kin.distance * polyDistScale);

      const { pos: runnerPos, dir: runnerDir } = evalPolylineByDist(runnerWaypoints, curDistOnPoly);
      batter.group.position.copy(runnerPos);
      batter.group.rotation.y = Math.atan2(runnerDir.x, runnerDir.z);

      const postFinishSec = Math.max(0, simSec - sprintDurationSec);
      const decelFactor = isFoul
        ? Math.max(0, 1 - Math.max(0, simSec - 1.15) / 0.55)
        : Math.max(0, 1 - postFinishSec / 0.58);
      const curVel = kin.velocity * decelFactor;
      const cadenceRadPerSec = calcHumanRunCadenceRadPerSec(curVel);
      runCycleAccumRad += cadenceRadPerSec * dtSim;

      const accelLean = curVel > 0.4 && clampedRunSec < 1.1 ? 0.33 : 0.26;
      const baseLean = isHR ? 0.16 : accelLean;
      const lean = 0.04 + (baseLean - 0.04) * decelFactor;
      const stride = Math.min(1.06, (0.18 + (curVel / 8.4) * 0.86) * decelFactor);

      batter.setRunCycle(runCycleAccumRad, lean, stride);
      if (curVel > 1.8 && now - lastPuffTime >= 115 / playbackSpeed) {
        lastPuffTime = now;
        spawnDirtPuff(runnerPos.x, runnerPos.z, now, 1.0);
      }
      updateDirtPuffs(now);

      // 4. 全守備野手（9ポジション）の打球反応・加速・走力物理移動 ＆ 3Dボーンモーション更新
      updateAllFieldersAtTime(simSec, dtSim);

      // 4.5. 出塁済みランナー（一・二・三塁）のインプレー進塁アニメーション
      const basePathNodes = [
        new THREE.Vector3(0, 0.02, 0),
        b1Spot,
        b2Spot,
        b3Spot,
        new THREE.Vector3(0, 0.02, -0.35),
      ];
      const evalBaseTrack = (basePosVal: number): { pos: THREE.Vector3; dir: THREE.Vector3 } => {
        const clamped = Math.max(0, Math.min(4, basePosVal));
        const idx = Math.min(3, Math.floor(clamped));
        const frac = clamped - idx;
        const a = basePathNodes[idx];
        const b = basePathNodes[idx + 1];
        const pos = new THREE.Vector3().lerpVectors(a, b, frac);
        const dir = new THREE.Vector3().subVectors(b, a).normalize();
        return { pos, dir };
      };
      const baseAdvanceCount = isHR
        ? 4
        : is3B
          ? 3
          : is2B
            ? 2
            : !isFoul && !isOutOutcome
              ? 1
              : 0;
      for (const key of ['b1', 'b2', 'b3'] as const) {
        if (!currentBaseRunners[key]) continue;
        const r = baseRunners[key];
        const lead = BASE_RUNNER_LEADS[key];
        const sb = lead.startBase;
        if (baseAdvanceCount > 0) {
          const targetBase = Math.min(4, sb + baseAdvanceCount);
          const distBases = targetBase - sb;
          const runDur = Math.max(1.8, distBases * 3.15);
          const u = Math.min(1, Math.max(0, (simSec - 0.12) / runDur));
          const ease = u < 0.15 ? (u / 0.15) * 0.12 : 0.12 + ((u - 0.15) / 0.85) * 0.88;
          const curBaseVal = sb + distBases * ease;
          const { pos, dir } = evalBaseTrack(curBaseVal);
          r.group.position.copy(pos);
          r.group.rotation.y = Math.atan2(dir.x, dir.z);
          if (curBaseVal >= 3.98 && targetBase >= 4) {
            r.group.visible = false; // 本塁生還済み
          } else {
            r.group.visible = true;
            const runningNow = u < 0.99;
            r.setMotion({
              mode: runningNow ? 'SPRINT' : 'READY',
              cycleRad: runCycleAccumRad * 0.96 + sb * 1.4,
              speedMps: runningNow ? 7.4 : 0,
              dtSec: dtSim,
            });
          }
        } else {
          // ファウル・アウト時：少し二次リードを取って戻る
          const leadOffset = Math.sin(Math.min(Math.PI, simSec * 1.5)) * 0.16;
          const { pos, dir } = evalBaseTrack(sb + leadOffset);
          r.group.position.copy(pos);
          r.group.rotation.y = Math.atan2(dir.x, dir.z);
          r.group.visible = true;
          r.setMotion({
            mode: leadOffset > 0.03 ? 'SPRINT' : 'READY',
            cycleRad: runCycleAccumRad * 0.7 + sb,
            speedMps: leadOffset > 0.03 ? 3.2 : 0,
            dtSec: dtSim,
          });
        }
      }

      // 5. TV中継ダイナミックカメラワーク（パン・望遠ズーム・カット割）＆ 右下ダイアモンド更新
      const crucialCamActiveNow = updateInPlayCameraAtTime(simSec, dtSim);
      fireScheduledInPlayEvents(simSec);

      const firstReached = simSec >= firstBaseArrivalSec;
      const playOutcomeDecided =
        totalProgress >= 0.96 || (hasInfieldThrow && simSec >= throwEndSec) || (firstReached && !hasInfieldThrow);

      if (onRunProgress) {
        let batterBaseProgress = 0;
        let batterState: LiveRunProgress['batterState'] = 'RUNNING';
        if (isFoul) {
          const foulP = Math.min(1.0, simSec / 1.6);
          batterBaseProgress = Math.max(0, 0.24 * (1 - Math.max(0, foulP - 0.5) * 2));
          batterState = 'FOUL_RETURN';
        } else if (isHR) {
          batterBaseProgress = Math.min(4.0, (clampedRunSec / sprintDurationSec) * 4.0);
          batterState = playOutcomeDecided ? 'SAFE' : 'RUNNING';
        } else if (is3B) {
          batterBaseProgress = Math.min(3.0, (curDistOnPoly / Math.max(1, polyTotalLen)) * 3.0);
          batterState = playOutcomeDecided ? 'SAFE' : 'RUNNING';
        } else if (is2B) {
          batterBaseProgress = Math.min(2.0, (curDistOnPoly / Math.max(1, polyTotalLen)) * 2.0);
          batterState = playOutcomeDecided ? 'SAFE' : 'RUNNING';
        } else {
          batterBaseProgress = Math.min(1.0, firstBasePolyDist > 0 ? curDistOnPoly / firstBasePolyDist : totalProgress);
          if (playOutcomeDecided) {
            batterState = isOutOutcome ? 'OUT' : 'SAFE';
          }
        }
        onRunProgress({
          active: true,
          batterBaseProgress,
          batterState,
          playProgress: totalProgress,
          elapsedSec: simSec,
          firstBaseArrivalSec,
          inPlayOutcome: inPlay,
          ballResult: outcome.ballResult,
          crucialCameraActive: crucialCamActiveNow,
        });
      }

      if (simSec < totalActionSec) {
        currentTweenId = requestAnimationFrame(battedLoop);
      } else {
        if (hasInfieldThrow && throwTracerPoints.length >= 1) {
          throwTracerPoints.push(firstBaseCatchPos.clone());
        }
        fireScheduledInPlayEvents(totalActionSec + 10);
        if (!firedPlayResolved) {
          firedPlayResolved = true;
          onPlayResolved?.(outcome);
        }

        // 打撃結果確定後、コールアウト演出と余韻を見せるため約2.15秒間（2150ms / playbackSpeed）打球画面を保持
        const settleHoldMs = 2150 / playbackSpeed;
        const holdStart = performance.now();
        let prevHoldSimSec = 0;
        const holdDecelPos = runnerPos.clone();
        const settleBackTarget =
          sprintGoal === 'FIRST' && !isOutOutcome ? b1Spot.clone() : holdDecelPos.clone();

        function settleLoop(tNow: number) {
          const hElapsed = tNow - holdStart;
          if (hElapsed >= settleHoldMs) {
            currentTweenId = null;
            setCameraMode('PITCH_VIEW');
            resetPlaySceneState();
            onRunProgress?.({
              active: false,
              batterBaseProgress: 0,
              batterState: isOutOutcome ? 'OUT' : isFoul ? 'FOUL_RETURN' : 'SAFE',
              playProgress: 1.0,
              elapsedSec: totalActionSec,
              firstBaseArrivalSec,
              inPlayOutcome: inPlay,
              ballResult: outcome.ballResult,
              crucialCameraActive: false,
            });
            if (onComplete) onComplete({ usedCrucialCamera: useCrucialCam });
            return;
          }

          updateDirtPuffs(tNow);
          const hSec = (hElapsed / 1000) * playbackSpeed;
          const hDtSim = Math.max(0, hSec - prevHoldSimSec);
          prevHoldSimSec = hSec;

          updateDynamicTracers(totalActionSec + hSec);
          updateAllFieldersAtTime(totalActionSec + hSec, hDtSim);

          const retDist = holdDecelPos.distanceTo(settleBackTarget);
          if (sprintGoal === 'FIRST' && !isOutOutcome && retDist > 0.2 && hSec < 1.35) {
            const retT = hSec / 1.35;
            const easeRet = retT < 0.5 ? 2 * retT * retT : 1 - Math.pow(-2 * retT + 2, 2) / 2;
            batter.group.position.lerpVectors(holdDecelPos, settleBackTarget, easeRet);
            const backDir = new THREE.Vector3().subVectors(settleBackTarget, holdDecelPos);
            if (backDir.lengthSq() > 0.01) {
              const targetRot = Math.atan2(backDir.x, backDir.z);
              const curY = batter.group.rotation.y;
              const dY = Math.atan2(Math.sin(targetRot - curY), Math.cos(targetRot - curY));
              batter.group.rotation.y = curY + dY * Math.min(1.0, hDtSim * 7.5);
            }
            const jogFactor = Math.sin(retT * Math.PI);
            const jogVel = (retDist / 1.35) * 1.4 * jogFactor;
            runCycleAccumRad += calcHumanRunCadenceRadPerSec(jogVel) * hDtSim;
            batter.setRunCycle(runCycleAccumRad, 0.05 + 0.07 * jogFactor, 0.36 * jogFactor);
          } else {
            batter.setRunCycle(runCycleAccumRad, 0.04, 0.0);
          }

          updateInPlayCameraAtTime(totalActionSec + hSec, hDtSim);

          currentTweenId = requestAnimationFrame(settleLoop);
        }

        currentTweenId = requestAnimationFrame(settleLoop);
      }
    }
    currentTweenId = requestAnimationFrame(battedLoop);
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
    playOpts?: PitchAnimationOptions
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
    baseRunnerAssetPool.dispose();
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
    getStadium: () => currentStadiumSpec,
    playCustomBattedBallTest,
    playRunnerFormPreview,
    setRealisticPitchEasing,
    isRealisticPitchEasing: () => isRealisticPitchEasingActive,
    setBroadcastCameraEnabled,
    isBroadcastCameraEnabled: () => isBroadcastCameraActive,
    setInPlayCameraStyle,
    getInPlayCameraStyle: () => currentInPlayCameraStyle,
    dispose,
    resize,
  };
  (window as any).__match3dScene = res;
  return res;
}
