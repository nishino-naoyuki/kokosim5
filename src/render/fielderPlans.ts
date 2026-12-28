/**
 * 打球ごとの、野手9人の役割と行き先。試合の計算（こぼれ球をだれが追うか）と3D再生で同じものを使う。
 */
import type { PitchOutcome } from '../match/types';
import { clampFieldPositionToWalls, FIELDER_CLEARANCE_BACKUP_M, FIELDER_CLEARANCE_CATCH_M, type StadiumSpec } from './stadium';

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
