import {
  buildFielderMoveProfile,
  buildBatterSprintProfile,
  buildRunnerSprintProfile,
  solveSprintTimeForDistance,
} from './abilities';
import { coverReactSec, coverReadySec, pickFirstBaseCover, selfTouchFirst } from './baseCover';
import {
  sampleBattedBallAtTime,
  simulateBattedBall,
  type BattedBallSimResult,
} from './battedBallPhysics';
import {
  catchErrorRate, DIVE_REACH_M, DIVE_SLACK_SEC, diveCatchProb, diveRecoverSec, hardHitCatchProb, isRunningCatch, isShortHop, readBattedBall, readRunDist, tryHands,
  type ChaseRead, type Hands,
} from './fielderRead';
import type { Rng } from './rng';
import type { LaunchTrait } from './traits';
import type { BatSide, Handedness, Player } from './types';
import type { DefenseShift, LiveTeam, OffenseTactic, PitchOutcome, TrackingStats } from '../match/types';
import {
  FIELDER_CLEARANCE_CATCH_M,
  clampFieldPositionToWalls,
  type StadiumSpec,
} from '../render/stadium';

export type DefenseRole = 'P' | 'C' | '1B' | '2B' | '3B' | 'SS' | 'LF' | 'CF' | 'RF';

export const ALL_DEFENSE_ROLES: readonly DefenseRole[] = [
  'P',
  'C',
  '1B',
  '2B',
  '3B',
  'SS',
  'LF',
  'CF',
  'RF',
];

const INFIELD_ROLES: readonly DefenseRole[] = ['P', 'C', '1B', '2B', '3B', 'SS'];
const OUTFIELD_ROLES: readonly DefenseRole[] = ['LF', 'CF', 'RF'];

const BASE_DISTANCE = 27.431;
const BASE_DIAG = BASE_DISTANCE / Math.SQRT2; // 19.397m
const MOUND_DISTANCE = 18.44;

export interface FielderFullAttributes {
  speed: number;
  accel: number;
  reaction: number;
  judgment: number;
  fielding: number;
  arm: number;
  control: number;
  guts: number;
}

export const DEFAULT_FIELDER_FULL_ATTRS: FielderFullAttributes = {
  speed: 50,
  accel: 50,
  reaction: 50,
  judgment: 50,
  fielding: 50,
  arm: 50,
  control: 50,
  guts: 50,
};

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export interface FielderThrowMetrics {
  /** 捕球完了からボールをリリースするまでの所要時間（捕球吸収＋握り替え＋ステップ＋トップ〜リリース）(s) */
  transferSec: number;
  /** 捕球姿勢のまま確実にグラブへ収める初動溜め時間 (s) */
  catchHoldSec: number;
  /** 併殺二塁ベース・外野中継でのターン所要時間 (s) */
  relayTurnSec: number;
  /** 送球初速 (m/s) — 高校生基準: 肩0で19.5m/s(70.2km/h)、平均50で27.85m/s(100.3km/h)、最大100で36.2m/s(130.3km/h) */
  throwSpeedMps: number;
  /** 送球初速 (km/h) */
  throwSpeedKmh: number;
  /** 低いライナー性でノーバウンド到達できる限界距離 (m) — これを超えるとワンバウンド送球になる */
  maxNoBounceRangeM: number;
  /** 外野から直接塁へ投げず中継マンを挟む基準距離 (m) */
  relayThresholdDistM: number;
}

/** 走ってきた向きから、投げる塁へ体の向きを変える時間 (s)。真後ろへ投げるときが最も長い */
export function turnToThrowSec(from: { x: number; z: number }, at: { x: number; z: number }, target: { x: number; z: number }): number {
  let [ax, az] = [at.x - from.x, at.z - from.z];
  // ほとんど動かずに捕ったら、本塁のほうを向いている
  if (Math.hypot(ax, az) < 1) [ax, az] = [-at.x, -at.z];
  const [bx, bz] = [target.x - at.x, target.z - at.z];
  const len = Math.hypot(ax, az) * Math.hypot(bx, bz);
  if (len < 1e-6) return 0;
  return TURN_BACK_SEC * (1 - (ax * bx + az * bz) / len) / 2;
}
/** 真後ろへ振り向いて投げるときに、余分にかかる時間 (s) */
const TURN_BACK_SEC = 0.5;

/**
 * 野手の「守備のうまさ（fielding）」「反応速度（reaction）」「肩の強さ（arm）」から、
 * 捕球〜送球リリースまでの所要時間・高校生基準の送球初速・ノーバウンド限界距離・中継基準距離を算出する。
 */
export function calcFielderThrowMetrics(
  attrs: Pick<FielderFullAttributes, 'fielding' | 'reaction' | 'arm'>,
): FielderThrowMetrics {
  const f = clamp(attrs.fielding ?? 50, 0, 100) / 100;
  const r = clamp(attrs.reaction ?? 50, 0, 100) / 100;
  const a = clamp(attrs.arm ?? 50, 0, 100) / 100;

  // 守備のうまさ(62%) × 反応速度(38%) で捕球後の判断・握り替え・ステップ時間を算出
  // 0: 1.36s / 50(高校平均): 1.00s / 90: 0.71s / 100: 0.64s
  const skill = 0.62 * f + 0.38 * r;
  const transferSec = 1.36 - 0.72 * skill;
  const catchHoldSec = transferSec * 0.32;
  const relayTurnSec = 0.84 - 0.40 * skill;

  // 高校生らしい肩の強さスケール（0: 70.2km/h, 20: 82.2km/h, 50: 100.3km/h, 85: 121.3km/h, 100: 130.3km/h）
  const throwSpeedMps = 19.5 + 16.7 * a;
  const throwSpeedKmh = throwSpeedMps * 3.6;

  // ノーバウンドで低く強く届く距離上限（肩0: 25m, 肩50: 37.5m, 肩100: 50m）
  const maxNoBounceRangeM = 25.0 + 25.0 * a;
  // これ以上の距離の外野返球は必ず内野手の中継（リレープレー）を挟む（肩0: 34m, 肩50: 43m, 肩100: 52m）
  const relayThresholdDistM = 34.0 + 18.0 * a;

  return {
    transferSec,
    catchHoldSec,
    relayTurnSec,
    throwSpeedMps,
    throwSpeedKmh,
    maxNoBounceRangeM,
    relayThresholdDistM,
  };
}

/**
 * 送球飛行時間の物理計算（空気抵抗による距離減衰 ＋ 50m超長距離送球のワンバウンド／中継ロス）。
 * 外野深部からの返球が初速のまま減速ゼロでレーザー到達してしまう不自然さを解消する。
 */
export function calcThrowFlightTimeSec(distMeters: number, throwSpeedMps: number): number {
  const d = Math.max(0.5, distMeters);
  const v0 = Math.max(12.0, throwSpeedMps);
  // 内野間距離（38m以下）は実効送球速度 v0 で直進し、38m超の外野長距離返球で空気抵抗減速＋ワンバウンド減衰が発生する
  if (d <= 38.0) {
    return d / v0;
  }
  const baseTime = 38.0 / v0;
  const extraD = d - 38.0;
  const kDrag = 0.0075;
  const extraTime = (Math.exp(kDrag * extraD) - 1) / (kDrag * v0);
  const longHopLoss = d > 52.0 ? Math.min(0.55, (d - 52.0) * 0.012) : 0.0;
  return baseTime + extraTime + longHopLoss;
}

/** 球が1m進むごとに、空気抵抗で速さが落ちる割合（硬球、100〜130km/h） */
const AIR_DRAG_PER_M = 0.0055;
/** 中継をはさまない本塁への遠投の飛行時間 (s)。投げた時から空気抵抗で遅くなり、本塁の手前で弾んだ分も遅れる */
export function longThrowSec(distM: number, speedMps: number): number {
  const air = (Math.exp(AIR_DRAG_PER_M * distM) - 1) / (AIR_DRAG_PER_M * speedMps);
  return Math.max(calcThrowFlightTimeSec(distM, speedMps), air + (distM > 52 ? 0.12 : 0));
}

export interface ThrowScatterResult {
  /** 送球ラインに対して左右方向のズレ (m) */
  sideM: number;
  /** 基準捕球高(1.15m)に対する上下方向のズレ (m: 正=高投、負=低投) */
  vertM: number;
  /** 合成ズレ半径 (m) */
  radialOffsetM: number;
  /** 低投により捕球手前でワンバウンドしたか */
  isOneHop: boolean;
  /** 捕球側の最大リーチを超えて後逸する悪送球エラーか */
  isWildError: boolean;
  /** 送球のズレを捕球・タッチ修正するための時間ロス (s) */
  receiveDelaySec: number;
  /** 実効角度標準偏差 1σ (deg) */
  sigmaDeg: number;
}

/**
 * 野手の「コントロール（control）」と「冷静さ／度胸（guts）」および場面緊迫度から、
 * 送球角度の標準偏差（1σ）と塁間27.43m換算の標準ブレ幅 (m) を算出する。
 */
export function calcThrowScatterSigma(opts: {
  control?: number;
  guts?: number;
  pressureLevel?: number;
}): { baseSigmaDeg: number; effectiveSigmaDeg: number; sigmaMetersAt27m: number } {
  const ctrl = clamp(opts.control ?? 50, 0, 100) / 100;
  const composure = clamp(opts.guts ?? 50, 0, 100) / 100;
  const pressure = clamp(opts.pressureLevel ?? 0.35, 0, 1);

  // コントロールによる基礎角度ブレ (1σ) — 高校野球らしく平均(50)でも1球ごとに目視で分かる左右・高低のバラつきが出る設計:
  // control=0→3.88°, 10→3.39°, 50→1.52°, 80→0.58°, 90→0.36°, 100→0.20°
  const baseSigmaDeg = 0.20 + 3.68 * Math.pow(1 - ctrl, 1.48);
  // 冷静さ(度胸)が低いほどプレッシャー場面（急ぎ送球・走者あり・併殺・中継等）でブレが大きく増幅
  const panicMultiplier = 1.0 + pressure * (0.06 + 1.04 * Math.pow(1 - composure, 1.32));
  const effectiveSigmaDeg = baseSigmaDeg * panicMultiplier;
  const sigmaMetersAt27m = Math.tan((effectiveSigmaDeg * Math.PI) / 180) * BASE_DISTANCE;

  return {
    baseSigmaDeg,
    effectiveSigmaDeg,
    sigmaMetersAt27m,
  };
}

/**
 * 送球距離・コントロール・冷静さ・肩の限界距離・捕球手の守備力から1球ごとの2次元送球ズレをサンプリングする。
 */
export function sampleThrowScatter(opts: {
  distMeters: number;
  control?: number;
  guts?: number;
  arm?: number;
  pressureLevel?: number;
  receiverFielding?: number;
  /** 本塁でのタッチプレー。走者に触れなければならないので、少しのずれでも遅れる */
  tagHome?: boolean;
  rng?: Rng;
}): ThrowScatterResult {
  const { effectiveSigmaDeg } = calcThrowScatterSigma({
    control: opts.control,
    guts: opts.guts,
    pressureLevel: opts.pressureLevel,
  });

  const maxNoBounceM = 25.0 + 25.0 * (clamp(opts.arm ?? 50, 0, 100) / 100);
  const exceedsArmCarry = opts.distMeters > maxNoBounceM;

  if (!opts.rng) {
    return {
      sideM: 0,
      vertM: exceedsArmCarry ? -1.1 : 0,
      radialOffsetM: 0,
      isOneHop: exceedsArmCarry,
      isWildError: false,
      receiveDelaySec: exceedsArmCarry ? 0.14 : 0,
      sigmaDeg: effectiveSigmaDeg,
    };
  }

  // Box-Muller 正規乱数生成
  const u1 = Math.max(1e-6, Math.min(0.999999, opts.rng.next()));
  const u2 = opts.rng.next();
  const zSide = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  const zVert = Math.sqrt(-2.0 * Math.log(u1)) * Math.sin(2.0 * Math.PI * u2);

  // 対角線・中距離送球では √(距離比) スケールで実効散布距離を算出
  const clampedDist = clamp(opts.distMeters, 8.0, 54.0);
  const effDist = BASE_DISTANCE * Math.pow(clampedDist / BASE_DISTANCE, opts.tagHome ? 0.8 : 0.5);
  // 走者と競って低く強く投げる本塁送球は、ふだんの送球より乱れる
  const sigmaM = Math.tan((effectiveSigmaDeg * Math.PI) / 180) * effDist * (opts.tagHome ? 1.4 : 1);

  const sideM = clamp(zSide * sigmaM, -5.2, 5.2);
  const vertM = clamp(zVert * sigmaM * 0.90 - (exceedsArmCarry ? 0.65 : 0), -2.8, 3.6);
  const radialOffsetM = Math.hypot(sideM, vertM);

  const recF = clamp(opts.receiverFielding ?? 50, 0, 100) / 100;
  // 一塁手等のベースタッチ維持ストレッチ圏(約1.5m)と、足を離して後逸を止める最大カバー圏(約2.85〜3.3m)
  const onBagRadiusM = opts.tagHome ? 0.8 + 0.3 * recF : 1.38 + 0.36 * recF;
  const flightReadBonus = Math.max(0, clampedDist - BASE_DISTANCE) * 0.032;
  const maxCoverRadiusM = (opts.tagHome ? 3.0 : 2.68) + 0.58 * recF + flightReadBonus;
  const isOneHop = exceedsArmCarry || 1.15 + vertM <= 0.18;
  const isWildError = radialOffsetM > maxCoverRadiusM;

  let receiveDelaySec = 0;
  if (!isWildError) {
    if (radialOffsetM > onBagRadiusM) {
      // ベースから足が離れる／大きくジャンプして捕球しタッチし直すタイムロス
      receiveDelaySec += (radialOffsetM - onBagRadiusM) * (0.48 - 0.15 * recF);
    }
    if (isOneHop) {
      receiveDelaySec += 0.16 - 0.06 * recF;
    }
  }

  return {
    sideM,
    vertM,
    radialOffsetM,
    isOneHop,
    isWildError,
    receiveDelaySec,
    sigmaDeg: effectiveSigmaDeg,
  };
}

/** 本塁へ投げるときの正確さ。守備のうまさ7割・制球3割で、下手な選手ほど急に悪くなる */
export const homeThrowAim = (a: Pick<FielderFullAttributes, 'fielding' | 'control'>): number =>
  clamp(50 + (0.7 * a.fielding + 0.3 * a.control - 50) * 1.35, 5, 98);

/** 肩がこの値以上の外野手は、本塁へ直接投げる */
export const STRONG_ARM = 70;

/** 外野手が、本塁へ中継なしで投げる距離の上限（m）。強肩でなければ 0（いつもの中継の決め方に従う） */
export function directHomeRangeM(arm: number): number {
  return arm < STRONG_ARM ? 0 : 82 + ((clamp(arm, 0, 100) - STRONG_ARM) / (100 - STRONG_ARM)) * 18;
}

/**
 * 外野からの返球に対して「中継（リレープレー）を使うか」「中継マン（SS/2B）がどこまで迎えに行くか」および
 * 2段階送球の所要時間とそれぞれの送球ブレを一貫計算する。
 */
export function planOutfieldReturnThrow(opts: {
  retPos: { x: number; y: number; z: number };
  targetBasePos: { x: number; y: number; z: number };
  ofRole: DefenseRole;
  ofAttrs: FielderFullAttributes;
  relaySSAttrs: FielderFullAttributes;
  relay2BAttrs: FielderFullAttributes;
  receiverFielding: number;
  isDeepChase: boolean;
  pressureLevel: number;
  /** 本塁への返球（タッチプレー） */
  tagHome?: boolean;
  rng?: Rng;
}): NonNullable<TrackingStats['outfieldRelay']> & { totalThrowAndRelaySec: number } {
  const { retPos, targetBasePos, ofRole, ofAttrs, isDeepChase, pressureLevel, rng } = opts;
  const dx = retPos.x - targetBasePos.x;
  const dz = retPos.z - targetBasePos.z;
  const totalDist = Math.max(1.0, Math.hypot(dx, dz));
  const retRadius = Math.hypot(retPos.x, retPos.z);
  // 本塁への返球は、守備のうまさが正確さに出る（制球だけでは、学校の強さで差がつかない）
  const aim = (a: FielderFullAttributes): number => (opts.tagHome ? homeThrowAim(a) : a.control);

  const ofMetrics = calcFielderThrowMetrics(ofAttrs);
  // 背走・クッション処理の後は、体を立て直す時間（pickupAndTurnSec）を掛けてから投げるので、球の速さはほとんど落ちない
  const postureFactor = isDeepChase ? 0.98 : 1.0;
  const effOfSpeedMps = ofMetrics.throwSpeedMps * postureFactor;
  const effRelayThresholdM = ofMetrics.relayThresholdDistM * (isDeepChase ? 0.86 : 1.0);

  // 打球方向に応じた第1中継マン選定（左翼・左中間＝SS、右翼・右中間＝2B）
  const relayRole: 'SS' | '2B' =
    retPos.x < -4.0 ? 'SS' : retPos.x > 4.0 ? '2B' : ofRole === 'LF' ? 'SS' : '2B';
  const relayAttrs = relayRole === 'SS' ? opts.relaySSAttrs : opts.relay2BAttrs;
  const relayMetrics = calcFielderThrowMetrics(relayAttrs);

  // 高校野球の中継判定：
  // 1) 送球距離が外野手の肩力上限を超える場合、または 2) 定位置以深（外野オーバー・右中間/左中間深部 r>=74m）は必ず中継！
  // 3) ただし強肩の外野手の本塁への返球は、中継をはさまず、ワンバウンドでも直接投げる
  const useRelay = (totalDist > effRelayThresholdM || isDeepChase || retRadius >= 74.0) &&
    !(opts.tagHome && totalDist <= directHomeRangeM(ofAttrs.arm) * (isDeepChase ? 0.9 : 1));

  if (!useRelay) {
    // 浅い単打等での直接返球（それでも外野手のノーバウンド限界を超えればワンバウンドで届く）
    const leg1FlightSec = Math.max(0.36, opts.tagHome && totalDist > 38 ? longThrowSec(totalDist, effOfSpeedMps) : calcThrowFlightTimeSec(totalDist, effOfSpeedMps));
    const sc1 = sampleThrowScatter({
      distMeters: totalDist,
      control: aim(ofAttrs),
      guts: ofAttrs.guts,
      arm: ofAttrs.arm * postureFactor,
      pressureLevel,
      receiverFielding: opts.receiverFielding,
      tagHome: opts.tagHome,
      rng,
    });
    const delay = sc1.isWildError ? 1.25 : sc1.receiveDelaySec;
    const cutoffDist = Math.min(18.0, totalDist * 0.45);
    return {
      useRelay: false,
      relayRole,
      relayPos: {
        x: targetBasePos.x + (dx / totalDist) * cutoffDist,
        y: 1.15,
        z: targetBasePos.z + (dz / totalDist) * cutoffDist,
      },
      targetPos: targetBasePos,
      leg1FlightSec,
      relayTurnSec: 0,
      leg2FlightSec: 0,
      leg1Scatter: {
        sideM: sc1.sideM,
        vertM: sc1.vertM,
        isOneHop: sc1.isOneHop,
        isWildError: sc1.isWildError,
      },
      totalThrowAndRelaySec: leg1FlightSec + delay + 0.18,
    };
  }

  // ■ 2段階中継プレー（リレー送球）：
  // 外野手の肩力に応じて中継マンが外野芝へ迎えに行く（弱肩ほど外野手側へ深く寄り、1投目を26〜42mの現実的距離に収める）
  const idealFirstThrowM = clamp(24.0 + 19.0 * (ofAttrs.arm / 100), 24.0, 43.0) * postureFactor;
  const distRelayFromBase = clamp(
    totalDist - idealFirstThrowM,
    16.5,
    // 深い当たりでは、中継の人が2つの送球をほぼ同じ長さに分ける所まで出る
    Math.min(Math.max(42.0, totalDist * 0.48), totalDist * 0.62),
  );
  const leg1Dist = Math.max(8.0, totalDist - distRelayFromBase);
  const leg2Dist = distRelayFromBase;

  const relayPos = {
    x: targetBasePos.x + (dx / totalDist) * distRelayFromBase,
    y: 1.15,
    z: targetBasePos.z + (dz / totalDist) * distRelayFromBase,
  };

  const leg1FlightSec = Math.max(0.32, calcThrowFlightTimeSec(leg1Dist, effOfSpeedMps));
  const sc1 = sampleThrowScatter({
    distMeters: leg1Dist,
    control: aim(ofAttrs),
    guts: ofAttrs.guts,
    arm: ofAttrs.arm * postureFactor,
    pressureLevel,
    receiverFielding: relayAttrs.fielding,
    rng,
  });

  // 1投目が大きく逸れた場合は中継マンが走ってカバーするためターン時間が大きく延びる
  const relayTurnSec =
    relayMetrics.relayTurnSec + (sc1.isWildError ? 1.05 : sc1.receiveDelaySec);

  const leg2FlightSec = Math.max(0.30, calcThrowFlightTimeSec(leg2Dist, relayMetrics.throwSpeedMps));
  const sc2 = sampleThrowScatter({
    distMeters: leg2Dist,
    control: aim(relayAttrs),
    guts: relayAttrs.guts,
    arm: relayAttrs.arm,
    pressureLevel: clamp(pressureLevel + 0.10, 0, 1),
    receiverFielding: opts.receiverFielding,
    tagHome: opts.tagHome,
    rng,
  });

  const leg2Delay = sc2.isWildError ? 1.25 : sc2.receiveDelaySec;
  const totalThrowAndRelaySec =
    leg1FlightSec + relayTurnSec + leg2FlightSec + leg2Delay + 0.16;

  return {
    useRelay: true,
    relayRole,
    relayPos,
    targetPos: targetBasePos,
    leg1FlightSec,
    relayTurnSec,
    leg2FlightSec,
    leg1Scatter: {
      sideM: sc1.sideM,
      vertM: sc1.vertM,
      isOneHop: sc1.isOneHop,
      isWildError: sc1.isWildError,
    },
    leg2Scatter: {
      sideM: sc2.sideM,
      vertM: sc2.vertM,
      isOneHop: sc2.isOneHop,
      isWildError: sc2.isWildError,
    },
    totalThrowAndRelaySec,
  };
}

const ROLE_JP_LABEL: Record<DefenseRole, string> = {
  P: 'ピッチャー',
  C: 'キャッチャー',
  '1B': 'ファースト',
  '2B': 'セカンド',
  '3B': 'サード',
  SS: 'ショート',
  LF: 'レフト',
  CF: 'センター',
  RF: 'ライト',
};

const ROLE_SCORE_NUM: Record<DefenseRole, number> = {
  P: 1,
  C: 2,
  '1B': 3,
  '2B': 4,
  '3B': 5,
  SS: 6,
  LF: 7,
  CF: 8,
  RF: 9,
};

/** 打者が早くからバントの構えを見せたとき、一・三塁手が球を打つまでに前へ詰める距離 (m) と、詰め始める時刻（インパクトを 0 とする） */
export const BUNT_RUSH_M = 4;
export const BUNT_RUSH_START_SEC = -1.0;
/** 詰めたあとの守備位置 */
export function rushForBunt(align: Record<DefenseRole, [number, number, number]>): Record<DefenseRole, [number, number, number]> {
  const out = { ...align };
  for (const role of ['1B', '3B'] as const) {
    const [x, y, z] = align[role];
    const k = 1 - BUNT_RUSH_M / Math.hypot(x, z);
    out[role] = [x * k, y, z * k];
  }
  return out;
}

/**
 * 球場スペックと守備シフト（通常・前進・併殺・長打警戒・外野前進・バント警戒）に応じた
 * 全9ポジションの実寸初期配置座標 (x, y, z) を算出する。
 * 試合エンジンと3Dレンダラの双方が同一関数を参照することで座標のズレをゼロにする。
 */
export function computeDefenseAlignmentPositions(
  spec: StadiumSpec,
  shift: DefenseShift = 'NORMAL',
): Record<DefenseRole, [number, number, number]> {
  const leftLen = spec.leftFoulLine ?? spec.foulLine;
  const rightLen = spec.rightFoulLine ?? spec.foulLine;

  // 一・三塁手は、線から約4m内側、ベースの3〜4m後ろ（線際の強いゴロは抜ける）
  let pos1B: [number, number, number] = [19.1, 0.02, -24.7];
  let pos2B: [number, number, number] = [10.0, 0.02, -35.0];
  let posSS: [number, number, number] = [-10.0, 0.02, -35.0];
  let pos3B: [number, number, number] = [-19.1, 0.02, -24.7];

  let outDepthScale = 1.0;
  if (shift === 'FORWARD') {
    pos1B = [15.4, 0.02, -16.8];
    pos2B = [7.8, 0.02, -25.8];
    posSS = [-7.8, 0.02, -25.8];
    pos3B = [-15.2, 0.02, -16.4];
    outDepthScale = 0.94;
  } else if (shift === 'HALFWAY') {
    pos2B = [8.0, 0.02, -31.8];
    posSS = [-8.0, 0.02, -31.8];
    // 一塁走者を、ベースのそばで押さえる
    pos1B = [17.6, 0.02, -22.2];
  } else if (shift === 'DOUBLE_PLAY') {
    pos1B = [17.4, 0.02, -21.0];
    pos2B = [7.5, 0.02, -30.6];
    posSS = [-7.5, 0.02, -30.6];
    pos3B = [-16.8, 0.02, -20.5];
  } else if (shift === 'DEEP_OUTFIELD') {
    outDepthScale = 1.11;
  } else if (shift === 'SHALLOW_OUTFIELD') {
    outDepthScale = 0.84;
  } else if (shift === 'BUNT_DEFENSE') {
    pos1B = [12.8, 0.02, -13.2];
    pos3B = [-12.2, 0.02, -12.6];
    pos2B = [11.2, 0.02, -27.5];
    posSS = [-8.5, 0.02, -29.5];
  }

  // 高校野球の標準外野定位置（頭上越え長打・左右中間ギャップをリアルに再現しつつ正面のフライも適正にカバー）
  const rawLFZ = -Math.min(84, spec.center * 0.625 * outDepthScale);
  const rawCFZ = -Math.min(95, spec.center * 0.71 * outDepthScale);
  const rawRFZ = -Math.min(84, spec.center * 0.625 * outDepthScale);

  const clampOf = (x: number, z: number): [number, number, number] => {
    const c = clampFieldPositionToWalls(x, z, spec, 3.2);
    return [c.x, 0.02, c.z];
  };

  // 実戦の左右翼定位置角：左中間・右中間ギャップと一・三塁線際コーナーの双方をリアルに空ける
  return {
    P: [0.12, 0.25, -MOUND_DISTANCE],
    C: [0.05, 0.02, 1.22],
    '1B': pos1B,
    '2B': pos2B,
    '3B': pos3B,
    SS: posSS,
    LF: clampOf(-Math.min(36.0, leftLen * 0.37), rawLFZ),
    CF: clampOf(0.0, rawCFZ),
    RF: clampOf(Math.min(36.0, rightLen * 0.37), rawRFZ),
  };
}

/**
 * 守備側チームのラインナップ＆投手から9ポジションの実能力マップを構築する。
 */
export function extractDefenseAttributesFromTeam(
  pitchingTeam: LiveTeam,
  overrideAll?: Partial<FielderFullAttributes>,
): Record<DefenseRole, FielderFullAttributes> {
  const applyOv = (base: FielderFullAttributes): FielderFullAttributes =>
    overrideAll ? { ...base, ...overrideAll } : base;

  const map: Record<DefenseRole, FielderFullAttributes> = {
    P: applyOv({ ...DEFAULT_FIELDER_FULL_ATTRS }),
    C: applyOv({ ...DEFAULT_FIELDER_FULL_ATTRS }),
    '1B': applyOv({ ...DEFAULT_FIELDER_FULL_ATTRS }),
    '2B': applyOv({ ...DEFAULT_FIELDER_FULL_ATTRS }),
    '3B': applyOv({ ...DEFAULT_FIELDER_FULL_ATTRS }),
    SS: applyOv({ ...DEFAULT_FIELDER_FULL_ATTRS }),
    LF: applyOv({ ...DEFAULT_FIELDER_FULL_ATTRS }),
    CF: applyOv({ ...DEFAULT_FIELDER_FULL_ATTRS }),
    RF: applyOv({ ...DEFAULT_FIELDER_FULL_ATTRS }),
  };

  const toAttr = (p: Player): FielderFullAttributes =>
    applyOv({
      speed: p.abilities.speed ?? 50,
      accel: p.abilities.accel ?? 50,
      reaction: p.abilities.reaction ?? 50,
      judgment: p.abilities.judgment ?? 50,
      fielding: p.abilities.fielding ?? 50,
      arm: p.abilities.arm ?? 50,
      control: p.abilities.control ?? 50,
      guts: p.abilities.guts ?? 50,
    });

  // lineupPositions に明示された守備位置を優先し、未割当ポジションは残りの選手で補完する
  const unassignedPlayers: Player[] = [];
  const filled = new Set<DefenseRole>();

  for (let i = 0; i < pitchingTeam.lineup.length; i++) {
    const p = pitchingTeam.lineup[i];
    if (!p) continue;
    const rawPos = (pitchingTeam.lineupPositions[i] || p.position) as string;
    if ((ALL_DEFENSE_ROLES as readonly string[]).includes(rawPos) && rawPos !== 'P' && !filled.has(rawPos as DefenseRole)) {
      map[rawPos as DefenseRole] = toAttr(p);
      filled.add(rawPos as DefenseRole);
    } else if (rawPos !== 'DH') {
      unassignedPlayers.push(p);
    }
  }

  for (const role of ALL_DEFENSE_ROLES) {
    if (role === 'P' || filled.has(role)) continue;
    const fallback = unassignedPlayers.shift();
    if (fallback) {
      map[role] = toAttr(fallback);
      filled.add(role);
    }
  }

  if (pitchingTeam.pitcher?.player) {
    map.P = toAttr(pitchingTeam.pitcher.player);
  }

  return map;
}

export interface BattedBallLaunchSampleInput {
  batter: Player;
  pitcherThrows?: Handedness;
  pitcherStuff: number;
  pitchSpeedKmh: number;
  zone: TrackingStats['pitchZone'];
  tactic: OffenseTactic;
  /** 打者と投手の特性による、打球の出方の違い */
  trait?: LaunchTrait;
  /** コースの甘さの、ふつうとの差（-0.3〜+0.7）。真ん中に近いほど、芯でとらえやすい */
  heart?: number;
  rng: Rng;
}

export interface BattedBallLaunchParams {
  exitVelocityKmh: number;
  launchAngleDeg: number;
  sprayAngleDeg: number;
}

function resolveEffectiveBatHand(bats: BatSide | undefined, pitcherThrows: Handedness = 'R'): Handedness {
  if (bats === 'L') return 'L';
  if (bats === 'S') return pitcherThrows === 'L' ? 'R' : 'L';
  return 'R';
}

/** 打球の速さ全体の倍率。得点と本塁打の数を、高校野球の実際に近づける */
const EXIT_SPEED_SCALE = 0.96;
/** 打球の方向の散らばり（三角分布の片側、度）。引っ張り・センター・逆方向が、おおよそ4割弱・4割強・2割になる広さ */
const SPRAY_SPREAD_DEG = 64;
/** 飛球の打球の速さ。2024年からの飛びにくいバットでの、甲子園の本塁打の数（1試合0.15〜0.29本）に近い当たりにする */
const FLY_SPEED_SCALE = 0.955;
/**
 * 打者の力の差が打球に出る分。ミート・長打力が BATTED_MID を1上回るごとに、ライナーの割合が増え、凡フライの割合が減り、
 * ゴロとライナーが速くなる (km/h)。これが小さいと、強い学校どうしは守備と投手の力だけが勝って、点が入らない
 */
const BATTED_MID = 55;
const LINER_BY_CONTACT = 0.0025;
/** 甘い球ほど、ライナーが増え、芯に近い所で当たる */
const LINER_BY_HEART = 0.1;
/** 特性「アーティスト」の、25〜30度でとらえた飛球の速さの倍率 */
const ARCH_SPEED = 1.025;
const SWEET_BY_HEART = 0.22;
const POPUP_BY_CONTACT = 0.0012;
const SPEED_BY_POWER = 0.06;

/**
 * 打者のミート・パワー・利き腕・作戦と投手の球威・コースから、
 * バットに当たった瞬間の物理3要素（打球初速・打球角度・打球方向）をサンプリングする。
 * 結果はまだ決めず、純粋な打球初期条件のみを生成する。
 */
export function samplePhysicalBattedBallLaunch(
  input: BattedBallLaunchSampleInput,
): BattedBallLaunchParams {
  const { batter, pitcherThrows, pitcherStuff, zone, tactic, trait, heart = 0, rng } = input;
  const power = clamp(batter.abilities.power ?? 50, 0, 100);
  const contact = clamp(batter.abilities.contact ?? 50, 0, 100);
  const bats: Handedness = resolveEffectiveBatHand(batter.bats, pitcherThrows);

  // セーフティバント時は一・三塁線への絶妙な転がしを生成
  if (tactic === 'SAFETY_BUNT') {
    const push3B = rng.chance(bats === 'L' ? 0.65 : 0.75);
    return {
      exitVelocityKmh: Math.round(rng.float(40, 56)),
      launchAngleDeg: Math.round(rng.float(-16, -5)),
      sprayAngleDeg: Number((push3B ? rng.float(-39, -24) : rng.float(24, 39)).toFixed(1)),
    };
  }

  // 打者と投手の力関係（芯で捉える確率に影響）
  const skillEdge = clamp((contact - pitcherStuff) * 0.0032, -0.18, 0.18);
  const isLowZone = zone === 'LOW_IN' || zone === 'LOW_OUT';
  const isHighZone = zone === 'HIGH_IN' || zone === 'HIGH_OUT';

  // 打球タイプ比率（高校野球実測分布：ゴロ ~47%、ライナー ~20%、外野フライ ~24%、ポップフライ ~9%）
  const pPopup = clamp(0.095 - (contact - BATTED_MID) * POPUP_BY_CONTACT - skillEdge * 0.16 + (isHighZone ? 0.025 : 0), 0.04, 0.16);
  const pGround = clamp(
    0.475 - (tactic === 'POWER' ? 0.10 : 0) + (tactic === 'CONTACT' ? 0.04 : 0) + (isLowZone ? 0.06 : 0) - skillEdge * 0.10,
    0.30,
    0.62,
  );
  const pLiner = clamp(0.195 + (contact - BATTED_MID) * LINER_BY_CONTACT + skillEdge * 0.22 + heart * LINER_BY_HEART + (tactic === 'CONTACT' ? 0.03 : 0), 0.1, 0.36);

  const uType = rng.next();
  let launchAngleDeg: number;
  let exitVelocityKmh: number;

  // 芯へのミート度 (0..1)：2つの乱数の最大値寄りで芯当たりを表現
  const rawSweet = (rng.next() + rng.next()) * 0.5 + skillEdge * 0.45 + heart * SWEET_BY_HEART;
  const sweetSpot = clamp(rawSweet, 0.05, 1.0);

  if (uType < pPopup) {
    // 詰まった・擦った内野〜浅い外野ポップフライ
    launchAngleDeg = rng.float(41, 66);
    exitVelocityKmh = rng.float(72, 108);
  } else if (uType < pPopup + pGround) {
    // ゴロ・バウンド打球（ボテボテ〜痛烈なライナー性ゴロまで連続分布）
    launchAngleDeg = rng.float(-12.5, 8.8);
    const minG = 85 + power * 0.16;
    const maxG = 128 + power * 0.44 + (tactic === 'POWER' ? 6 : 0);
    exitVelocityKmh = minG + sweetSpot * (maxG - minG) + (power - BATTED_MID) * SPEED_BY_POWER + rng.float(-5, 6);
  } else if (uType < pPopup + pGround + pLiner) {
    // ライナー（ポテンヒットになる柔らかいライナー〜外野の間を破る鋭いライナー）
    launchAngleDeg = rng.float(8.8, 21.5);
    const minL = 103 + power * 0.20;
    const maxL = 133 + power * 0.45 + (tactic === 'POWER' ? 6 : 0);
    exitVelocityKmh = minL + sweetSpot * (maxL - minL) + (power - BATTED_MID) * SPEED_BY_POWER + rng.float(-5, 7);
  } else {
    // 外野フライ・大飛球
    launchAngleDeg = rng.float(21.5, 39.0);
    // アーティストは、ちょうどよい角度でとらえるので、その分だけ速い
    const arched = Boolean(trait?.arch) && rng.chance(trait!.arch);
    if (arched) launchAngleDeg = rng.float(25, 30);
    const minF = 104 + power * 0.20;
    const maxF = 134 + power * 0.40 + (tactic === 'POWER' ? 7 : 0);
    exitVelocityKmh = FLY_SPEED_SCALE * (minF + sweetSpot * (maxF - minF) + rng.float(-5, 8)) * (arched ? ARCH_SPEED : 1);
  }

  // スプレー角（-43.5°..+43.5°：引っ張り・センター返し・流し打ちの連続分布）
  // ゴロは引っ張った打球に多く、飛球は振り遅れた逆方向にも多い
  const pullSign = bats === 'L' ? 1 : -1;
  let meanSpray = pullSign * (launchAngleDeg < 8.8 ? 16 : launchAngleDeg < 21.5 ? 8 : 0);
  if (tactic === 'OPPOSITE') {
    meanSpray = -pullSign * 14.0;
  } else if (tactic === 'POWER') {
    meanSpray = pullSign * 9.5;
  } else if (zone === 'HIGH_OUT' || zone === 'LOW_OUT') {
    meanSpray -= pullSign * 6.0;
  } else if (zone === 'HIGH_IN' || zone === 'LOW_IN') {
    meanSpray += pullSign * 6.5;
  }

  if (trait) meanSpray += pullSign * trait.pullDeg;

  // 線の外へ出る分はファウルなので、フェアの範囲に入るまで引き直す（線の上に固めない）
  let sprayAngleDeg = Infinity;
  while (Math.abs(sprayAngleDeg) > 44.2) sprayAngleDeg = meanSpray + (rng.next() + rng.next() - 1.0) * SPRAY_SPREAD_DEG;

  if (trait) exitVelocityKmh *= trait.speed * (sprayAngleDeg * pullSign < -8 ? trait.oppoSpeed : 1);
  return {
    exitVelocityKmh: Math.round(clamp(exitVelocityKmh * EXIT_SPEED_SCALE, 38, 182)),
    launchAngleDeg: Number(launchAngleDeg.toFixed(1)),
    sprayAngleDeg: Number(sprayAngleDeg.toFixed(1)),
  };
}

export interface ResolvePhysicalBattedBallInput {
  exitVelocityKmh: number;
  launchAngleDeg: number;
  sprayAngleDeg: number;
  stadium: StadiumSpec;
  defenseShift?: DefenseShift;
  defenseAttrs?: Partial<Record<DefenseRole, FielderFullAttributes>>;
  batterSpeed: number;
  batterAccel: number;
  batterReaction: number;
  batterBats: BatSide;
  pitcherThrows?: Handedness;
  outs: number;
  bases: { b1: boolean; b2: boolean; b3: boolean };
  b1RunnerSpeed?: number;
  /** 投球と同時にスタートを切った一塁走者が、打った時までに稼いだ時間 (s) */
  b1HeadStartSec?: number;
  isBuntPlay?: boolean;
  /** ファウルになる打球。地面に着く前に捕れるかだけを調べる（resolveFoulFly から使う） */
  foul?: boolean;
  /** 早くから構えを見せた送りバントで、一・三塁手が前へ詰めている */
  buntRush?: boolean;
  /** 打者走者の走り出しが、ふつうの打撃より遅れる分 (s)。送りバントは、転がしてから走る */
  batterDelaySec?: number;
  /** 打者の判断力。長打で次の塁を狙うときの、見込みの確かさ */
  batterJudgment?: number;
  /** 一塁走者が二塁に着く時刻。ballSec は送球が二塁に届く時刻（省くと、走力だけの目安になる） */
  b1ArriveSec?: (play: InfieldPlay, ballSec: number) => number;
  /** 内野ゴロを捕った野手の投げ先（省くと、封殺できそうなら二塁、でなければ一塁） */
  chooseThrow?: (options: InfieldThrowOptions) => 1 | 2 | 4;
  rng?: Rng;
}

/** 捕られた内野ゴロ（投げる前に分かっていること） */
export type InfieldPlay = Pick<PhysicalPlayResolution, 'sim' | 'primaryFielderRole' | 'trajectoryType' | 'interceptTimeSec' | 'interceptPos' | 'firstBaseArrivalSec' | 'hasInfieldThrow'>;

/** 塁ごとに、送球が乱れなければ球が届く時刻 */
export interface InfieldThrowOptions {
  play: InfieldPlay;
  /** 捕ってから、手を離れるまで */
  transferSec: number;
  firstSec: number;
  secondSec?: number;
  /** 二塁を経由して、一塁へ届く時刻 */
  relaySec?: number;
  b1ArriveSec?: number;
}

/** 塁で捕ってから、走者にタッチするまで（外野からの返球） */
const RELAY_TAG_SEC = 0.12;
/**
 * 外野手が捕ってから投げるまで。内野手の持ち替え（transferSec）に掛ける。前へ出て捕っても、助走を付けて投げるので内野手より短くはならない。
 * 飛球は、落ちる所へ先に入り、勢いを付けながら捕れる
 */
const OUTFIELD_EXCHANGE = { hit: 1.0, fly: 0.92 } as const;
/** 外野手が捕ってから投げるまで (s)。助走のステップは、守備がうまくても縮まらない。transferSec は内野と共通の持ち替えの速さ */
export const outfieldExchangeSec = (transferSec: number, kind: 'hit' | 'fly'): number => (0.55 + 0.45 * transferSec) * OUTFIELD_EXCHANGE[kind];
/** 二塁まで行くのは、返球よりこれだけ早く着けると見たとき (s) */
const SECOND_MARGIN_SEC = 0;
/** 長打で三塁まで行くのは、返球よりこれだけ早く着けると見たときだけ。返球が先と分かれば、三塁コーチが止める (s) */
const THIRD_MARGIN_SEC = 0.2;

/** これより早く来る打球は、投手がとっさに手を出すだけになる (s) */
const PITCHER_COMEBACK_SEC = 1.1;

export interface PhysicalPlayResolution {
  /** 外野手が定位置より深くまで追って処理した */
  isDeepChase?: boolean;
  /** 投手や内野手が、強い打球や飛びついた打球をはじいた（強襲安打） */
  deflected?: boolean;
  /** 弾んでフェンスを越えた、エンタイトル二塁打 */
  groundRule?: boolean;
  sim: BattedBallSimResult;
  inPlayOutcome: NonNullable<PitchOutcome['inPlayOutcome']>;
  trajectoryType: NonNullable<TrackingStats['trajectoryType']>;
  primaryFielderRole: DefenseRole;
  interceptTimeSec: number;
  interceptPos: { x: number; y: number; z: number };
  hasInfieldThrow: boolean;
  isDoublePlay: boolean;
  isSacFlyCandidate: boolean;
  diveFielderRole?: DefenseRole;
  divePos?: { x: number; z: number; y?: number };
  /** 捕れずに飛びついた時刻 (s) */
  diveSec?: number;
  /** 捕った（はじいた）野手が、飛びついたか */
  dived?: boolean;
  /** 捕った外野手の、打球の読み */
  chase?: ChaseRead;
  firstBaseArrivalSec: number;
  throwEndSec?: number;
  /** 捕球した野手がボールを手から放す時刻（インパクトからの秒） */
  throwReleaseSec?: number;
  /** 二塁打を狙った打者が、返球にタッチされる時刻（間に合わなかったときだけ） */
  stretchOutSec?: number;
  /** 一塁手が捕って自分で一塁を踏むとき、塁へ走り出す時刻 */
  selfTouchLeaveSec?: number;
  /** 一塁手が捕ったとき、代わりに一塁へ入る野手 */
  firstCover?: 'P' | '2B';
  /** 送球先が一塁でないとき */
  throwBase?: 2 | 3 | 4;
  /** 二塁か本塁でアウトを取りにいったあと、一塁へ転送した球 */
  relayThrow?: NonNullable<TrackingStats['relayThrow']>;
  /** 一塁走者を二塁で封殺し、打者は一塁に生きた */
  forcedAtSecond?: boolean;
  throwScatter?: {
    sideM: number;
    vertM: number;
    isOneHop: boolean;
    isWildError: boolean;
    receiveDelaySec?: number;
  };
  outfieldRelay?: NonNullable<TrackingStats['outfieldRelay']>;
  description: string;
}

export function buildEffectiveFielderProfile(
  attrs: Pick<FielderFullAttributes, 'speed' | 'accel' | 'reaction' | 'judgment' | 'fielding'>,
  role: DefenseRole | string,
  isAerial: boolean,
) {
  const rEff = isAerial
    ? attrs.reaction * 0.55 + attrs.judgment * 0.45
    : attrs.reaction * 0.72 + attrs.fielding * 0.28;
  const isOf = role === 'LF' || role === 'CF' || role === 'RF';
  // 外野手は飛球を目で追いながら走るため陸上直線疾走より抑えた実効速度係数（0.895）とする
  const mult =
    role === 'C'
      ? 0.85
      : isOf
        ? 0.895
        : isAerial
          ? 0.91
          : 0.90;
  return buildFielderMoveProfile(
    { speed: attrs.speed, accel: attrs.accel, reaction: rEff },
    mult,
    true,
  );
}

/** 投げ終わりの投手が、足を運ばずに届く距離 (m)。体の正面と、とっさに出したグラブの先まで */
export const pitcherReflexReachM = (attrs: Pick<FielderFullAttributes, 'reaction' | 'fielding'>): number =>
  0.45 + 0.3 * clamp(0.5 * attrs.reaction + 0.5 * attrs.fielding, 0, 100) / 100;

/** 投手が、体の近くへ来た速い打球を捕れる確率。強い打球ほど、足元を抜けたり、はじいたりする */
export const pitcherCatchProb = (exitVelocityKmh: number, attrs: Pick<FielderFullAttributes, 'reaction' | 'fielding'>): number =>
  clamp(1.0 - Math.max(0, exitVelocityKmh - 98) * 0.0115 + (0.5 * attrs.reaction + 0.5 * attrs.fielding - 50) * 0.003, 0.1, 0.98);

/** 捕手がマスクを外し、上がった球を見つけるまで (s)。後ろへ上がった球は、振り向く分も要る。判断のよい捕手ほど早い */
export const catcherTurnSec = (attrs: Pick<FielderFullAttributes, 'judgment'>, ballZ: number): number =>
  (ballZ > 1.2 ? 0.75 : 0.5) - clamp(attrs.judgment, 0, 100) * 0.0025;

/**
 * ファウルの飛球を、地面や壁・客席に着く前に野手が捕れるか。捕れなければ（落とした球も）null で、ただのファウルになる。
 * 追いつけるかは、フェアの飛球と同じく、足・反応・打球の滞空時間と、球場のファウルグラウンドの広さで決まる
 */
export function resolveFoulFly(input: ResolvePhysicalBattedBallInput): PhysicalPlayResolution | null {
  if (input.launchAngleDeg < 7.5) return null;
  const play = resolvePhysicalBattedBall({ ...input, foul: true });
  if (play.inPlayOutcome !== 'FLYOUT' && play.inPlayOutcome !== 'LINEOUT') return null;
  const label = ROLE_JP_LABEL[play.primaryFielderRole];
  return {
    ...play,
    description: play.dived ? `${label}が飛びついてファウルフライをキャッチ！ファインプレー！` : `${label}が追いついて、ファウルフライを捕球。`,
  };
}

/**
 * 打球物理シミュレーションと9野手の反応・加速・走力・捕球リーチ・送球速度から、
 * 捕球担当野手・捕球座標・捕球時刻・アウト／安打／長打／本塁打を物理的に一貫判定する。
 */
export function resolvePhysicalBattedBall(
  input: ResolvePhysicalBattedBallInput,
): PhysicalPlayResolution {
  const shift = input.defenseShift ?? 'NORMAL';
  const setPos = computeDefenseAlignmentPositions(input.stadium, shift);
  const alignPos = input.buntRush ? rushForBunt(setPos) : setPos;

  const getAttrs = (role: DefenseRole): FielderFullAttributes => ({
    ...DEFAULT_FIELDER_FULL_ATTRS,
    ...(input.defenseAttrs?.[role] ?? {}),
  });

  const sim = simulateBattedBall({
    exitVelocityKmh: input.exitVelocityKmh,
    launchAngleDeg: input.launchAngleDeg,
    sprayAngleDeg: input.sprayAngleDeg,
    stadium: input.stadium,
    startPos: { x: 0, y: 0.90, z: 0.20 },
  });

  const effectiveBats = resolveEffectiveBatHand(input.batterBats, input.pitcherThrows);
  const batterProfile = buildBatterSprintProfile(
    input.batterSpeed,
    input.batterAccel,
    input.batterReaction,
    effectiveBats,
  );
  const firstBaseArrivalSec = solveSprintTimeForDistance(
    batterProfile.effectiveFirstBaseDist,
    batterProfile,
  ) + (input.batterDelaySec ?? 0);
  // ベースランニングの膨らみ（バナナターン）による実走距離増加＋コーナー減速を反映
  // - 1B通過→2B: 直線54.86mに対して外側ラウンド込み約57.8m + 一塁コーナー減速 0.38s
  // - 1B・2B通過→3B: 直線82.29mに対して2回の外側ラウンド込み約89.2m + 2回のコーナー減速＆終盤減衰 0.95s
  const runnerTo2BSec = solveSprintTimeForDistance(57.8, batterProfile) + 0.38;
  const runnerTo3BSec = solveSprintTimeForDistance(89.2, batterProfile) + 0.95;

  const baseTrajectory: NonNullable<TrackingStats['trajectoryType']> =
    sim.clearedFenceHR && !sim.isFoulDirection
      ? 'HOMERUN'
      : input.launchAngleDeg < 9.5
        ? 'GROUNDER'
        : input.launchAngleDeg >= 42
          ? 'POPOUT'
          : input.launchAngleDeg < 22
            ? 'LINER'
            : 'FLY';

  // =========================================================================
  // 1. 柵越えホームラン（物理的にフェンス・防球ネット上端を越えたフェア打球）
  // =========================================================================
  if (sim.clearedFenceHR && !sim.isFoulDirection) {
    const endS = sim.samples[sim.samples.length - 1];
    const watcherRole: DefenseRole =
      input.sprayAngleDeg < -15 ? 'LF' : input.sprayAngleDeg > 15 ? 'RF' : 'CF';
    const dirLabel =
      input.sprayAngleDeg < -18
        ? 'レフトスタンド'
        : input.sprayAngleDeg > 18
          ? 'ライトスタンド'
          : 'バックスクリーン方向';
    return {
      sim,
      inPlayOutcome: 'HR',
      trajectoryType: 'HOMERUN',
      primaryFielderRole: watcherRole,
      interceptTimeSec: sim.totalSimTimeSec,
      interceptPos: { x: endS.x, y: endS.y, z: endS.z },
      hasInfieldThrow: false,
      isDoublePlay: false,
      isSacFlyCandidate: false,
      firstBaseArrivalSec,
      description: `完璧に捉えた！${dirLabel}へ飛び込む飛距離${Math.round(sim.carryDistanceM)}mのホームラン！`,
    };
  }

  // 投手は投げ終わりで体勢が崩れている。立ち直るまでは、体の近くへ来た打球にしか手が出ない
  const pAttrs = getAttrs('P');
  const pReflexM = pitcherReflexReachM(pAttrs);
  const pProfile = { ...buildEffectiveFielderProfile(pAttrs, 'P', false), tReact: 0 };
  const pitcherArriveSec = (dist: number): number =>
    dist <= pReflexM ? 0 : coverReactSec('P', 0) + solveSprintTimeForDistance(dist - pReflexM, pProfile);
  let pHands: 'CATCH' | 'DEFLECT' | 'THROUGH' | null = null;
  /** 速い打球に手を出した結果（1球につき1度だけ決める） */
  const pitcherHands = (): 'CATCH' | 'DEFLECT' | 'THROUGH' => {
    if (pHands) return pHands;
    const prob = pitcherCatchProb(input.exitVelocityKmh, pAttrs);
    const roll = input.rng ? input.rng.next() : 0.5;
    pHands = roll < prob ? 'CATCH' : roll < prob + (1 - prob) * 0.45 ? 'DEFLECT' : 'THROUGH';
    return pHands;
  };
  /** 打球の落ちるところ。外野手はここを読んで走り出す */
  const landR = Math.hypot(sim.firstImpactPos.x, sim.firstImpactPos.z);
  const reads: Partial<Record<DefenseRole, ChaseRead>> = {};
  for (const role of OUTFIELD_ROLES) {
    const a = getAttrs(role);
    reads[role] = readBattedBall({
      judgment: a.judgment, reaction: a.reaction,
      deeperM: landR - Math.hypot(alignPos[role][0], alignPos[role][2]), launchAngleDeg: input.launchAngleDeg, rng: input.rng,
    });
  }
  /** 外野手が、読みの遅れと回り道のうえで、distM 先へ着く時刻 */
  const chaseSec = (role: DefenseRole, distM: number, profile: ReturnType<typeof buildEffectiveFielderProfile>): number => {
    const read = reads[role]!;
    return read.delaySec + solveSprintTimeForDistance(readRunDist(read, distM), profile);
  };
  /** 飛びついて捕れなかった野手。起き上がるまで、次の球へは動けない */
  const beaten: Partial<Record<DefenseRole, { t: number; x: number; y: number; z: number }>> = {};
  let lastBeaten: DefenseRole | null = null;
  const beat = (role: DefenseRole, t: number, at: { x: number; y: number; z: number }) => {
    beaten[role] = { t, x: at.x, y: at.y, z: at.z };
    lastBeaten = role;
  };

  const deflectedOff = (t: number, pos: { x: number; y: number; z: number }, role: DefenseRole = 'P', dived = false): PhysicalPlayResolution => ({
    sim,
    inPlayOutcome: '1B',
    trajectoryType: baseTrajectory,
    primaryFielderRole: role,
    interceptTimeSec: t,
    interceptPos: pos,
    hasInfieldThrow: false,
    isDoublePlay: false,
    isSacFlyCandidate: false,
    firstBaseArrivalSec,
    deflected: true,
    dived,
    diveFielderRole: role,
    divePos: { x: pos.x, z: pos.z },
    description: role === 'P'
      ? '強烈な打球がピッチャーを強襲！グラブをはじいてヒット！'
      : dived
        ? `${ROLE_JP_LABEL[role]}が飛びつくも、グラブをはじいてヒット！`
        : `強烈な打球を${ROLE_JP_LABEL[role]}がはじいた！強襲ヒット！`,
  });

  // =========================================================================
  // 2. ノーバウンド空中捕球判定（フライ・ライナー・ポップフライ）
  //    ※ firstImpactTimeSec 未満、かつ壁衝突時刻未満で野手が物理的に到達できる場合のみアウト！
  // =========================================================================
  const aerialCutoffSec = Math.min(
    sim.firstImpactTimeSec > 0 ? sim.firstImpactTimeSec : sim.totalSimTimeSec,
    sim.firstWallOrStandTimeSec,
  );

  if (!input.isBuntPlay && input.launchAngleDeg >= 7.5 && aerialCutoffSec >= 0.30) {
    interface AerialCandidate {
      role: DefenseRole;
      t: number;
      pos: { x: number; y: number; z: number };
      marginSec: number;
      score: number;
    }
    let bestAerial: AerialCandidate | null = null;
    /** 役ごとの、いちばん余裕のある捕り方での余裕 (s) */
    let slackOf: Partial<Record<DefenseRole, number>> = {};
    let aerialDive = false;

    // 飛びついて捕れなければ、残りの野手で考え直す
    for (;;) {
    bestAerial = null;
    slackOf = {};
    for (const s of sim.samples) {
      if (s.t < 0.26) continue;
      if (s.t > aerialCutoffSec || s.grounded) break;
      // 高弾道フライは落下局面（vy <= 1.2）で捕球し、低いライナーは通過時にジャンプ・横っ飛び捕球可能
      if (input.launchAngleDeg >= 19.0 && s.vy > 1.2) continue;
      if (s.y < 0.24 || s.y > 2.68) continue;

      const clamped = clampFieldPositionToWalls(s.x, s.z, input.stadium, FIELDER_CLEARANCE_CATCH_M);
      if (Math.hypot(clamped.x - s.x, clamped.z - s.z) > 0.45) {
        // フェンスの向こう側・客席上の空中球は捕球不可
        continue;
      }

      const rFromHome = Math.hypot(s.x, s.z);

      for (const role of ALL_DEFENSE_ROLES) {
        // 捕手は高角度ポップフライ（本塁周辺）のみ空中捕球対象
        if (role === 'C' && (input.launchAngleDeg < 34 || rFromHome > 22)) continue;

        const attrs = getAttrs(role);
        // ジャンプ高 2.35m 超は余裕を持って落下点に入ったか高反応が必要
        const maxJumpY = 2.28 + 0.38 * (attrs.fielding / 100);
        if (s.y > maxJumpY) continue;

        const gloveReach = 0.60 + 0.36 * (attrs.fielding / 100);
        const fPos = alignPos[role];
        const dist = Math.hypot(clamped.x - fPos[0], clamped.z - fPos[2]);
        const runDist = Math.max(0, dist - gloveReach);
        if (beaten[role]) continue;
        const profile = buildEffectiveFielderProfile(attrs, role, true);

        let arriveSec: number;
        if (OUTFIELD_ROLES.includes(role)) {
          arriveSec = chaseSec(role, runDist, profile);
        } else {
          arriveSec = role === 'P' ? pitcherArriveSec(dist) : solveSprintTimeForDistance(runDist, profile);
          if (role === 'C' && input.foul) arriveSec += catcherTurnSec(attrs, clamped.z);
        }

        if (arriveSec <= s.t) {
          // 痛烈なピッチャーライナーは、手を出しても捕れるとは限らない
          if (role === 'P' && s.t < PITCHER_COMEBACK_SEC && pitcherHands() !== 'CATCH') {
            if (pHands === 'DEFLECT') return deflectedOff(s.t, { x: clamped.x, y: s.y, z: clamped.z });
            continue;
          }
          const margin = s.t - arriveSec;
          slackOf[role] = Math.max(slackOf[role] ?? 0, margin);
          const isOutfielder = OUTFIELD_ROLES.includes(role);
          // 42m以遠のフライは外野手が優先してコール（「オーライ！」）、胸〜顔の高さ (y≈1.55m) を最優先
          const rolePriority = rFromHome >= 42 && isOutfielder ? 2.5 : rFromHome < 36 && !isOutfielder ? 1.5 : 0;
          const heightPreference = 1.6 - Math.abs(s.y - 1.52);
          const score = rolePriority + heightPreference + Math.min(0.8, margin * 0.5);

          if (!bestAerial || score > bestAerial.score) {
            bestAerial = {
              role,
              t: s.t,
              pos: { x: clamped.x, y: s.y, z: clamped.z },
              marginSec: margin,
              score,
            };
          }
        }
      }
    }

    if (!bestAerial) break;
    const got: AerialCandidate = bestAerial;
    if (got.role === 'P' || got.role === 'C') break;
    const isOf = OUTFIELD_ROLES.includes(got.role);
    const a = getAttrs(got.role);
    const ranM = Math.hypot(got.pos.x - alignPos[got.role][0], got.pos.z - alignPos[got.role][2]);
    const dive = (slackOf[got.role] ?? 0) < DIVE_SLACK_SEC && ranM > (isOf ? 5 : 1.8);
    if (dive && isOf) {
      // 外野手は、落ちぎわの低い球へ飛びつく
      const low = sim.samples.find((q) => q.t >= got.t && q.t <= aerialCutoffSec && !q.grounded && q.y >= 0.3 && q.y < 1.0);
      const at = low && clampFieldPositionToWalls(low.x, low.z, input.stadium, FIELDER_CLEARANCE_CATCH_M);
      if (low && at && Math.hypot(at.x - low.x, at.z - low.z) < 0.45) {
        const distM = Math.hypot(at.x - alignPos[got.role][0], at.z - alignPos[got.role][2]) - 0.60 - 0.36 * (a.fielding / 100);
        const sec = chaseSec(got.role, Math.max(0, distM), buildEffectiveFielderProfile(a, got.role, true));
        if (sec <= low.t) {
          got.t = low.t;
          got.pos = { x: at.x, y: low.y, z: at.z };
        }
      }
    }
    const hands: Hands = dive
      ? tryHands(diveCatchProb(a, isOf ? 0 : input.exitVelocityKmh), true, input.rng)
      : !isOf && got.t < 1.1 ? tryHands(hardHitCatchProb(a, input.exitVelocityKmh), false, input.rng) : 'CATCH';
    if (hands === 'CATCH') {
      aerialDive = dive;
      break;
    }
    if (hands === 'DEFLECT' && !isOf) return deflectedOff(got.t, got.pos, got.role, dive);
    beat(got.role, got.t, got.pos);
    }

    if (bestAerial) {
      const fAttrs = getAttrs(bestAerial.role);
      // 落球エラー。飛びついたときと、走りながら捕るときは増える
      const [sx, , sz] = alignPos[bestAerial.role];
      const running = !aerialDive && isRunningCatch(
        Math.hypot(bestAerial.pos.x - sx, bestAerial.pos.z - sz) - 0.60 - 0.36 * (fAttrs.fielding / 100), slackOf[bestAerial.role] ?? 0,
      );
      const dropProb = catchErrorRate({ running, dive: aerialDive, shortHop: false }) * (
        aerialDive
          ? clamp(0.045 - (fAttrs.fielding - 50) * 0.0006, 0.005, 0.09)
          : clamp(0.008 - (fAttrs.fielding - 50) * 0.00012, 0.001, 0.02));

      if (input.rng && input.rng.chance(dropProb)) {
        return {
          sim,
          inPlayOutcome: 'ERROR',
          trajectoryType: baseTrajectory,
          primaryFielderRole: bestAerial.role,
          interceptTimeSec: bestAerial.t,
          interceptPos: bestAerial.pos,
          hasInfieldThrow: false,
          isDoublePlay: false,
          isSacFlyCandidate: false,
          firstBaseArrivalSec,
          dived: aerialDive,
          chase: reads[bestAerial.role],
          description: `${ROLE_JP_LABEL[bestAerial.role]}が追いつくも痛恨の落球エラー！`,
        };
      }

      const isLinerOut = input.launchAngleDeg < 20.5 && bestAerial.t < 2.2;
      const outKind: 'LINEOUT' | 'FLYOUT' = isLinerOut ? 'LINEOUT' : 'FLYOUT';
      const catchDist = Math.hypot(bestAerial.pos.x, bestAerial.pos.z);
      const isSacFlyCandidate =
        !isLinerOut &&
        OUTFIELD_ROLES.includes(bestAerial.role) &&
        catchDist >= 62.0 &&
        input.outs < 2 &&
        input.bases.b3;

      const label = ROLE_JP_LABEL[bestAerial.role];
      const desc = isLinerOut
        ? aerialDive ? `${label}が飛びついてライナーをキャッチ！ファインプレー！` : `${label}への鋭いライナー！反応良くノーバウンドでキャッチ！`
        : aerialDive
          ? `${label}が懸命に走ってファインプレーキャッチ！`
          : `${label}が落下点に入って確実にフライを捕球。`;

      return {
        sim,
        inPlayOutcome: outKind,
        trajectoryType: baseTrajectory,
        primaryFielderRole: bestAerial.role,
        interceptTimeSec: bestAerial.t,
        interceptPos: bestAerial.pos,
        hasInfieldThrow: false,
        isDoublePlay: false,
        isSacFlyCandidate,
        firstBaseArrivalSec,
        dived: aerialDive,
        chase: reads[bestAerial.role],
        description: desc,
      };
    }
  }

  if (input.foul) return deflectedOff(aerialCutoffSec, sim.firstImpactPos);

  // =========================================================================
  // 3. 内野ゴロ・バウンド球の内野手インターセプト判定（P / C / 1B / 2B / 3B / SS 全員対象）
  // =========================================================================
  const isGroundish = input.isBuntPlay || input.launchAngleDeg < 12.0 || sim.firstImpactTimeSec < 1.25;

  let bestInfieldIntercept: {
    role: DefenseRole;
    t: number;
    pos: { x: number; y: number; z: number };
    marginSec: number;
  } | null = null;

  let closestMissedInfielder: {
    role: DefenseRole;
    pos: { x: number; z: number };
    gapMeters: number;
  } | null = null;

  let groundSlack: Partial<Record<DefenseRole, number>> = {};
  let groundDive = false;
  while (isGroundish) {
    bestInfieldIntercept = null;
    groundSlack = {};
    for (const s of sim.samples) {
      if (s.t < 0.18) continue;
      const r = Math.hypot(s.x, s.z);
      if (r > 43.5) break;
      if (s.y > 1.95) continue;

      const clamped = clampFieldPositionToWalls(s.x, s.z, input.stadium, FIELDER_CLEARANCE_CATCH_M);

      for (const role of INFIELD_ROLES) {
        if (role === 'C' && r > 16.5) continue;
        const fPos = alignPos[role];
        const dist = Math.hypot(clamped.x - fPos[0], clamped.z - fPos[2]);

        if (role === 'P') {
          const arriveSec = pitcherArriveSec(dist);
          if (arriveSec > s.t) continue;
          // 速い打球は、足元を抜けたり、グラブをはじいたりする
          const hands = s.t < PITCHER_COMEBACK_SEC && !input.isBuntPlay ? pitcherHands() : 'CATCH';
          const pos = { x: clamped.x, y: Math.max(0.05, s.y), z: clamped.z };
          if (hands === 'THROUGH' && !closestMissedInfielder) {
            closestMissedInfielder = { role: 'P', pos: { x: clamped.x, z: clamped.z }, gapMeters: 1.5 };
          }
          if (hands === 'DEFLECT' && !bestInfieldIntercept) return deflectedOff(s.t, pos);
          if (hands === 'CATCH' && (!bestInfieldIntercept || s.t < bestInfieldIntercept.t - 0.04)) {
            bestInfieldIntercept = { role, t: s.t, pos, marginSec: s.t - arriveSec };
            groundSlack.P = s.t - arriveSec;
          }
          continue;
        }

        if (beaten[role]) continue;
        const attrs = getAttrs(role);
        const gloveReach = 1.00 + 0.50 * (attrs.fielding / 100) + (input.isBuntPlay || role === 'C' ? 0 : DIVE_REACH_M);
        const runDist = Math.max(0, dist - gloveReach);
        const profile = buildEffectiveFielderProfile(attrs, role, false);
        const arriveSec = solveSprintTimeForDistance(runDist, profile);

        if (arriveSec <= s.t) {
          groundSlack[role] = Math.max(groundSlack[role] ?? 0, s.t - arriveSec);
          // 1Bがベースから大きく離れる打球で2Bも間に合うなら2B優先、それ以外は最も早く捌ける野手を採用
          if (!bestInfieldIntercept || s.t < bestInfieldIntercept.t - 0.04) {
            bestInfieldIntercept = {
              role,
              t: s.t,
              pos: { x: clamped.x, y: Math.max(0.05, s.y), z: clamped.z },
              marginSec: s.t - arriveSec,
            };
          }
        } else if (role !== 'C' && r >= 17.0 && r <= 37.5) {
          // 抜けていくゴロに対し最も惜しかった内野手を記録（横っ飛びアプローチ演出用）
          const maxCanMove = Math.max(1.5, (s.t - profile.tReact) * profile.vMax * 0.78);
          const gap = runDist - maxCanMove;
          if (!closestMissedInfielder || gap < closestMissedInfielder.gapMeters) {
            const dx = clamped.x - fPos[0];
            const dz = clamped.z - fPos[2];
            const dLen = Math.max(0.01, Math.hypot(dx, dz));
            const moveStep = Math.min(dLen, maxCanMove + 0.8);
            closestMissedInfielder = {
              role,
              pos: {
                x: fPos[0] + (dx / dLen) * moveStep,
                z: fPos[2] + (dz / dLen) * moveStep,
              },
              gapMeters: gap,
            };
          }
        }
      }

      if (bestInfieldIntercept && s.t > bestInfieldIntercept.t + 0.5) {
        break;
      }
    }

    const got = bestInfieldIntercept as { role: DefenseRole; t: number; pos: { x: number; y: number; z: number } } | null;
    if (!got || got.role === 'P' || got.role === 'C' || input.isBuntPlay) break;
    const a = getAttrs(got.role);
    const [fx, , fz] = alignPos[got.role];
    const ranM = Math.hypot(got.pos.x - fx, got.pos.z - fz);
    // 横へ大きく外れた打球だけ飛びつく。前へ出て捕るときは、走りながらグラブを出す
    const lateral = Math.abs((got.pos.x - fx) * -fz + (got.pos.z - fz) * fx) / (Math.max(0.1, ranM) * Math.hypot(fx, fz));
    const dive = (groundSlack[got.role] ?? 0) < DIVE_SLACK_SEC && ranM > 2.6 && lateral > 0.6;
    const hands = tryHands(dive ? diveCatchProb(a, input.exitVelocityKmh) : hardHitCatchProb(a, input.exitVelocityKmh), dive, input.rng);
    if (hands === 'CATCH') {
      groundDive = dive;
      break;
    }
    if (hands === 'DEFLECT') return deflectedOff(got.t, got.pos, got.role, dive);
    beat(got.role, got.t, got.pos);
  }

  // 転がっている間に追いつけず、内野で止まった球（弱いバントなど）は、いちばん早く着く野手が拾う
  if (isGroundish && !bestInfieldIntercept) {
    const rest = sim.samples[sim.samples.length - 1];
    const r = Math.hypot(rest.x, rest.z);
    if (r <= 43.5) {
      const at = clampFieldPositionToWalls(rest.x, rest.z, input.stadium, FIELDER_CLEARANCE_CATCH_M);
      const arrive = (role: DefenseRole): number => {
        const attrs = getAttrs(role);
        const profile = buildEffectiveFielderProfile(attrs, role, false);
        const fell = beaten[role];
        const from = fell ?? { x: alignPos[role][0], z: alignPos[role][2] };
        const runM = Math.max(0, Math.hypot(at.x - from.x, at.z - from.z) - (1.0 + 0.5 * (attrs.fielding / 100)));
        if (fell) return fell.t + 0.75 + solveSprintTimeForDistance(runM, profile);
        if (role === 'P') return pitcherArriveSec(runM);
        return OUTFIELD_ROLES.includes(role) ? chaseSec(role, runM, profile) : solveSprintTimeForDistance(runM, profile);
      };
      const [first] = ALL_DEFENSE_ROLES
        .filter((role) => role !== 'C' || r <= 16.5)
        .map((role) => ({ role, t: Math.max(sim.totalSimTimeSec, arrive(role)) }))
        .sort((x, y) => x.t - y.t);
      if (!OUTFIELD_ROLES.includes(first.role)) {
        // 止まった球なので、捕る体勢は崩れない
        bestInfieldIntercept = { role: first.role, t: first.t, pos: { x: at.x, y: 0.05, z: at.z }, marginSec: 0.2 };
      }
    }
  }

  // 内野手がゴロ・バントを物理捕捉した場合 → 送球 vs 走者の実測タイム勝負！
  if (bestInfieldIntercept) {
    const role = bestInfieldIntercept.role;
    const attrs = getAttrs(role);
    const pos = bestInfieldIntercept.pos;
    const tCatch = bestInfieldIntercept.t;

    // ファンブル（捕球ミス）エラー判定（送球エラーと分離したため純粋な捕球ファンブル確率）
    if (!input.isBuntPlay && input.rng) {
      const hardBonus = bestInfieldIntercept.marginSec < 0.10 ? 0.022 : 0;
      const [sx, , sz] = alignPos[role];
      const reach = role === 'P' ? pReflexM : 1.00 + 0.50 * (attrs.fielding / 100);
      const running = !groundDive && isRunningCatch(Math.hypot(pos.x - sx, pos.z - sz) - reach, groundSlack[role] ?? 0);
      const shortHop = isShortHop(sim.bounces, tCatch, pos.y, sampleBattedBallAtTime(sim, tCatch).vy);
      const errProb = clamp(0.016 - (attrs.fielding - 50) * 0.00028 + hardBonus, 0.002, 0.065) * catchErrorRate({ running, dive: groundDive, shortHop });
      if (input.rng.chance(errProb)) {
        return {
          sim,
          inPlayOutcome: 'ERROR',
          trajectoryType: 'GROUNDER',
          primaryFielderRole: role,
          interceptTimeSec: tCatch,
          interceptPos: pos,
          hasInfieldThrow: false,
          isDoublePlay: false,
          isSacFlyCandidate: false,
        dived: groundDive,
          firstBaseArrivalSec,
          description: `${ROLE_JP_LABEL[role]}が打球に追いつくもファンブル！記録はエラー！`,
        };
      }
    }

    const primaryMetrics = calcFielderThrowMetrics(attrs);
    const throwSpeedMps = primaryMetrics.throwSpeedMps;
    // 転がりの死んだバントは、走る勢いのまま拾い上げるので、体勢は崩れない（向きを変える分は別に数える）
    const transferPenalty = input.isBuntPlay ? 0 : groundDive ? diveRecoverSec(attrs) : bestInfieldIntercept.marginSec < 0.10 ? 0.18 : 0;
    const spot1B = { x: BASE_DIAG - 0.25, z: -(BASE_DIAG - 0.25) };
    const from = { x: alignPos[role][0], z: alignPos[role][2] };
    // バントは前へ走って捕るので、投げる塁へ体の向きを変える分がかかる
    const turn1BSec = input.isBuntPlay ? turnToThrowSec(from, pos, spot1B) : 0;
    const transferSec = primaryMetrics.transferSec + transferPenalty + turn1BSec;

    const b1X = BASE_DIAG - 0.25;
    const b1Z = -(BASE_DIAG - 0.25);
    const b2X = 0.0;
    const b2Z = -(BASE_DIAG * 2 - 0.5);

    const hasRunnersPressure = input.bases.b1 || input.bases.b2 || input.bases.b3;
    const rispPressure = input.bases.b2 || input.bases.b3;
    const offBalancePressure = bestInfieldIntercept.marginSec < 0.14 ? 0.35 : 0.0;
    const basePressure = clamp(
      0.18 + (hasRunnersPressure ? 0.22 : 0) + (rispPressure ? 0.18 : 0) + offBalancePressure,
      0.12,
      1.0,
    );

    // 送球は、受ける野手が塁に入っていなければアウトにならない。間に合わなければ、入るのを待って投げる
    const firstCover = role === '1B' ? pickFirstBaseCover((r) => alignPos[r], getAttrs) : undefined;
    const firstReadySec = firstCover?.readySec ?? coverReadySec('1B', alignPos['1B'], getAttrs('1B'), 1);

    const play = {
      sim, primaryFielderRole: role, trajectoryType: 'GROUNDER' as const, interceptTimeSec: tCatch, interceptPos: pos, firstBaseArrivalSec,
      hasInfieldThrow: true, isSacFlyCandidate: false, dived: groundDive,
    };
    const flight1BSec = Math.max(0.30, calcThrowFlightTimeSec(Math.hypot(pos.x - b1X, pos.z - b1Z), throwSpeedMps));
    const second = !input.isBuntPlay && input.bases.b1 && input.outs < 2 && role !== 'C' && Math.hypot(pos.x - b2X, pos.z - b2Z) <= 32
      ? planSecondThrow() : null;
    /** 二塁へ投げて、そこから一塁へ転送するときの見込み（送球の乱れは、まだ分からない） */
    function planSecondThrow() {
      const pivotRole: DefenseRole = role === 'SS' || role === '3B' ? '2B' : 'SS';
      const pivotAttrs = getAttrs(pivotRole);
      const pivot = calcFielderThrowMetrics(pivotAttrs);
      const distM = Math.hypot(pos.x - b2X, pos.z - b2Z);
      const flightSec = Math.max(0.3, calcThrowFlightTimeSec(distM, throwSpeedMps));
      // 二塁へは、近いほど小さい動きで（すぐ近くなら下手投げのトスで）早く放せる。
      // ただし、二塁から離れるほうへ走って捕ったら、体の向きを変える分だけ遅れる。受ける野手が塁に入るのは待つ
      const quick = 0.62 + 0.22 * clamp((distM - 6) / 12, 0, 1);
      const [mx, mz] = [pos.x - from.x, pos.z - from.z];
      const away = Math.max(0, -(mx * (b2X - pos.x) + mz * (b2Z - pos.z)) / Math.max(1, distM));
      const reachSec = Math.max(tCatch + transferSec * quick + 0.25 * Math.min(1, away / 6) + flightSec, coverReadySec(pivotRole, alignPos[pivotRole], pivotAttrs, 2));
      const relayFlightSec = calcThrowFlightTimeSec(BASE_DISTANCE, pivot.throwSpeedMps);
      return { pivotRole, pivotAttrs, pivot, distM, flightSec, reachSec, relayFlightSec, relayEndSec: Math.max(reachSec + pivot.relayTurnSec + relayFlightSec, firstReadySec) };
    }
    const reachFirstSec = Math.max(tCatch + transferSec + flight1BSec, firstReadySec);
    const b1ArriveSec = (ballSec: number): number => input.b1ArriveSec?.(play, ballSec)
      ?? solveSprintTimeForDistance(25.2, buildRunnerSprintProfile(input.b1RunnerSpeed ?? 55, 55, 55, 'R')) - (input.b1HeadStartSec ?? 0);
    const target = input.isBuntPlay || role === 'C' ? 1 : input.chooseThrow
      ? input.chooseThrow({ play, transferSec, firstSec: reachFirstSec, secondSec: second?.reachSec, relaySec: second?.relayEndSec, b1ArriveSec: second ? b1ArriveSec(second.reachSec) : undefined })
      : second && second.reachSec + 0.05 < b1ArriveSec(second.reachSec) ? 2 : 1;

    if (target === 4) {
      // 本塁への送球とその結果は、三塁走者の動きと合わせて試合エンジンが決める
      return { ...play, inPlayOutcome: 'GROUNDOUT', isDoublePlay: false, throwBase: 4, description: `${ROLE_JP_LABEL[role]}ゴロ、バックホーム！` };
    }

    // 二塁へ投げる。封殺できるか、そこから一塁へ転送して打者もアウトにできるかは、投げたあとの時刻で決まる
    if (target === 2 && second) {
      const { pivotRole, pivotAttrs, pivot } = second;
      const scatter1 = sampleThrowScatter({
        distMeters: second.distM, control: attrs.control, guts: attrs.guts, arm: attrs.arm,
        pressureLevel: clamp(basePressure + 0.18, 0, 1), receiverFielding: pivotAttrs.fielding, rng: input.rng,
      });
      const thrown = {
        ...play,
        isDoublePlay: false,
        throwBase: 2 as const,
        throwReleaseSec: second.reachSec - second.flightSec,
        throwEndSec: second.reachSec + scatter1.receiveDelaySec,
        throwScatter: { sideM: scatter1.sideM, vertM: scatter1.vertM, isOneHop: scatter1.isOneHop, isWildError: scatter1.isWildError, receiveDelaySec: scatter1.receiveDelaySec },
      };
      const who = ROLE_JP_LABEL[role];
      if (scatter1.isWildError) {
        return { ...thrown, inPlayOutcome: 'ERROR', throwEndSec: second.reachSec, description: `${who}が併殺を狙って二塁へ焦って悪送球！記録は送球エラー！` };
      }
      const ballAt2BSec = thrown.throwEndSec;
      const forcedOut = ballAt2BSec < b1ArriveSec(ballAt2BSec);
      const relayReachSec = Math.max(ballAt2BSec + pivot.relayTurnSec + second.relayFlightSec, firstReadySec);
      // 打者がもう一塁に着くころなら、転送しない
      if (relayReachSec > firstBaseArrivalSec + 0.12) {
        return forcedOut
          ? { ...thrown, inPlayOutcome: 'GROUNDOUT', forcedAtSecond: true, description: `${who}ゴロ、二塁へ送球して一塁走者をフォースアウト！一塁への転送は間に合わない！` }
          : { ...thrown, inPlayOutcome: 'FIELDERS_CHOICE', description: `${who}が二塁へ送球するも、一塁走者の足が勝ってセーフ！記録は野選！` };
      }
      const receiver: DefenseRole = firstCover?.role ?? '1B';
      const scatter2 = sampleThrowScatter({
        distMeters: BASE_DISTANCE, control: pivotAttrs.control, guts: pivotAttrs.guts, arm: pivotAttrs.arm,
        pressureLevel: clamp(basePressure + 0.25, 0, 1), receiverFielding: getAttrs(receiver).fielding, rng: input.rng,
      });
      const relayThrow = {
        from: 2 as const, thrower: pivotRole, receiver, releaseSec: relayReachSec - second.relayFlightSec, flightSec: second.relayFlightSec,
        scatter: { sideM: scatter2.sideM, vertM: scatter2.vertM, isOneHop: scatter2.isOneHop, isWildError: scatter2.isWildError, receiveDelaySec: scatter2.receiveDelaySec },
      };
      const relayed = { ...thrown, relayThrow, firstCover: firstCover?.role };
      const endSec = relayReachSec + scatter2.receiveDelaySec;
      const batterOut = !scatter2.isWildError && endSec < firstBaseArrivalSec;
      const code = `${ROLE_SCORE_NUM[role]}-${ROLE_SCORE_NUM[pivotRole]}-${ROLE_SCORE_NUM[receiver]}`;
      if (forcedOut && batterOut) {
        return { ...relayed, inPlayOutcome: 'DOUBLE_PLAY', isDoublePlay: true, throwEndSec: endSec, description: `${who}ゴロ！素早く${code}と渡ってダブルプレー成立！` };
      }
      if (forcedOut) {
        return {
          ...relayed, inPlayOutcome: 'GROUNDOUT', forcedAtSecond: true,
          description: `${who}ゴロ、二塁フォースアウト！${scatter2.isWildError ? '併殺を狙った一塁への転送は悪送球に！' : '一塁への転送は、打者の足が勝ってセーフ！'}`,
        };
      }
      return batterOut
        ? { ...relayed, inPlayOutcome: 'GROUNDOUT', throwEndSec: endSec, description: `${who}ゴロ、二塁はセーフ！すかさず一塁へ転送して打者をアウト！` }
        : { ...relayed, inPlayOutcome: 'FIELDERS_CHOICE', description: `${who}が二塁へ送球するも、一塁走者の足が勝ってセーフ！記録は野選！` };
    }

    // 一塁送球タイム＆送球ブレ（コントロール×冷静さ）判定
    const distTo1B = Math.hypot(pos.x - b1X, pos.z - b1Z);
    const receiverRole: DefenseRole = firstCover?.role ?? '1B';
    const receiverAttrs = getAttrs(receiverRole);

    const flight1B = flight1BSec;
    const reach1BSec = reachFirstSec;
    // 一塁手は、自分で踏んで楽に間に合うか、投げるより早いなら、投げずに塁へ走る
    const self = role === '1B' ? selfTouchFirst({ x: alignPos['1B'][0], z: alignPos['1B'][2] }, pos, attrs) : undefined;
    const is1BUnassisted =
      self !== undefined && tCatch + self.touchSec < Math.max(firstBaseArrivalSec - 0.3, reach1BSec);
    const release1BSec = is1BUnassisted ? undefined : reach1BSec - flight1B;
    const closeRacePressure =
      !is1BUnassisted && Math.abs(reach1BSec - firstBaseArrivalSec) < 0.42
        ? 0.28
        : 0.0;
    const scatter1B = is1BUnassisted
      ? {
          sideM: 0,
          vertM: 0,
          radialOffsetM: 0,
          isOneHop: false,
          isWildError: false,
          receiveDelaySec: 0,
          sigmaDeg: 0,
        }
      : sampleThrowScatter({
          distMeters: distTo1B,
          control: attrs.control,
          guts: attrs.guts,
          arm: attrs.arm,
          pressureLevel: clamp(basePressure + closeRacePressure, 0, 1),
          receiverFielding: receiverAttrs.fielding,
          rng: input.rng,
        });

    if (scatter1B.isWildError) {
      const wildKind = scatter1B.vertM > 0.7 ? '一塁手の頭上を越える大暴投' : scatter1B.isOneHop ? '大きくワンバウンドして逸れる悪送球' : '一塁を大きく逸れる悪送球';
      return {
        sim,
        inPlayOutcome: 'ERROR',
        trajectoryType: 'GROUNDER',
        primaryFielderRole: role,
        interceptTimeSec: tCatch,
        interceptPos: pos,
        hasInfieldThrow: true,
        isDoublePlay: false,
        isSacFlyCandidate: false,
        dived: groundDive,
        firstBaseArrivalSec,
        throwEndSec: reach1BSec,
        throwReleaseSec: release1BSec,
        firstCover: firstCover?.role,
        throwScatter: {
          sideM: scatter1B.sideM,
          vertM: scatter1B.vertM,
          isOneHop: scatter1B.isOneHop,
          isWildError: true,
        },
        description: `${ROLE_JP_LABEL[role]}が捕球して一塁へ投げるも${wildKind}！記録は送球エラー！`,
      };
    }

    const throwEndSec = is1BUnassisted ? tCatch + self.touchSec : reach1BSec + scatter1B.receiveDelaySec;
    const selfTouchLeaveSec = is1BUnassisted ? tCatch + self.leaveSec : undefined;

    const scatterMeta = is1BUnassisted
      ? undefined
      : {
          sideM: scatter1B.sideM,
          vertM: scatter1B.vertM,
          isOneHop: scatter1B.isOneHop,
          isWildError: false,
          receiveDelaySec: scatter1B.receiveDelaySec,
        };

    if (input.isBuntPlay) {
      // 送球と打者走者の、どちらが先に一塁へ着くか
      const out = throwEndSec < firstBaseArrivalSec;
      return {
        sim,
        inPlayOutcome: out ? 'SAC_BUNT' : '1B',
        trajectoryType: 'GROUNDER',
        primaryFielderRole: role,
        interceptTimeSec: tCatch,
        interceptPos: pos,
        hasInfieldThrow: true,
        isDoublePlay: false,
        isSacFlyCandidate: false,
        dived: groundDive,
        firstBaseArrivalSec,
        throwEndSec,
        throwReleaseSec: release1BSec,
        selfTouchLeaveSec,
        firstCover: firstCover?.role,
        throwScatter: scatterMeta,
        description: `${ROLE_JP_LABEL[role]}が前進して処理し${is1BUnassisted ? '自ら一塁を踏みに走る' : '一塁へ送球'}${out ? '！打者は一塁アウト。' : 'するも、打者の足が勝ってセーフ！'}`,
      };
    }

    if (throwEndSec < firstBaseArrivalSec) {
      const receiverNum = ROLE_SCORE_NUM[receiverRole];
      const stretchNote =
        scatter1B.isOneHop
          ? 'ショートバウンドを上手く掬い上げて'
          : scatter1B.radialOffsetM > 0.95
            ? '逸れた送球に懸命に足を伸ばして'
            : '';
      const code = is1BUnassisted
        ? 'そのまま一塁ベースを踏んで'
        : `${ROLE_SCORE_NUM[role]}-${receiverNum}の送球、${stretchNote}`;
      return {
        sim,
        inPlayOutcome: 'GROUNDOUT',
        trajectoryType: 'GROUNDER',
        primaryFielderRole: role,
        interceptTimeSec: tCatch,
        interceptPos: pos,
        hasInfieldThrow: true,
        isDoublePlay: false,
        isSacFlyCandidate: false,
        dived: groundDive,
        firstBaseArrivalSec,
        throwEndSec,
        throwReleaseSec: release1BSec,
        selfTouchLeaveSec,
        firstCover: firstCover?.role,
        throwScatter: scatterMeta,
        description: `${ROLE_JP_LABEL[role]}ゴロ、${code}一塁アウト！`,
      };
    }

    // 打者走者の足が送球（または送球ズレの捕球ロス）を上回った → リアル内野安打！
    const offLineReason =
      scatter1B.radialOffsetM > 0.90 || scatter1B.isOneHop
        ? '送球がわずかに逸れた間に'
        : '俊足が勝って';
    return {
      sim,
      inPlayOutcome: '1B',
      trajectoryType: 'GROUNDER',
      primaryFielderRole: role,
      interceptTimeSec: tCatch,
      interceptPos: pos,
      hasInfieldThrow: true,
      isDoublePlay: false,
      isSacFlyCandidate: false,
        dived: groundDive,
      firstBaseArrivalSec,
      throwEndSec,
      throwReleaseSec: release1BSec,
      selfTouchLeaveSec,
      firstCover: firstCover?.role,
      throwScatter: scatterMeta,
      description: `深い${ROLE_JP_LABEL[role]}ゴロ！${is1BUnassisted ? '自ら一塁を踏みに行くも俊足が勝って' : `一塁へ送球するも${offLineReason}`}セーフ、内野安打！`,
    };
  }

  // =========================================================================
  // 4. 外野へ抜けたゴロ・ポテンヒット・外野間長打・フェンス直撃打の外野手回収＆進塁判定
  // =========================================================================
  let bestRetrieve: {
    role: DefenseRole;
    t: number;
    pos: { x: number; y: number; z: number };
  } | null = null;

  /**
   * 後ろへ抜けて落ちた球は、見上げずに前を向いて追えるので、飛球を追うときより速く走れる。その分、余計に進める距離 (m)。
   * 前へ出て捕る球は、捕る前に勢いを落とすので速くならない
   */
  const groundGainM = (profile: { vMax: number }, t: number): number => Math.max(0, t - Math.max(1.2, sim.firstImpactTimeSec)) * profile.vMax * (0.98 / 0.895 - 1);
  const minOutfieldCheckT = Math.max(0.95, sim.firstImpactTimeSec > 0 ? sim.firstImpactTimeSec : 0.95);

  for (const s of sim.samples) {
    // 弾んでフェンスを越えたら、もう拾えない
    if (sim.bouncedOverFence && s.t >= sim.firstWallOrStandTimeSec) break;
    if (s.t < minOutfieldCheckT) continue;
    if (s.y > 2.25) continue;

    const clamped = clampFieldPositionToWalls(s.x, s.z, input.stadium, FIELDER_CLEARANCE_CATCH_M);
    for (const role of OUTFIELD_ROLES) {
      const attrs = getAttrs(role);
      const gloveReach = 0.70 + 0.40 * (attrs.fielding / 100);
      const fPos = alignPos[role];
      const dist = Math.hypot(clamped.x - fPos[0], clamped.z - fPos[2]);
      const profile = buildEffectiveFielderProfile(attrs, role, false);
      const fell = beaten[role];
      const arriveSec = fell
        ? fell.t + 0.75 + solveSprintTimeForDistance(Math.max(0, Math.hypot(clamped.x - fell.x, clamped.z - fell.z) - gloveReach), profile)
        : chaseSec(role, Math.max(0, dist - gloveReach - (Math.hypot(clamped.x, clamped.z) > Math.hypot(fPos[0], fPos[2]) + 3 ? groundGainM(profile, s.t) : 0)), profile);
      if (arriveSec <= s.t) {
        bestRetrieve = {
          role,
          t: s.t,
          pos: { x: clamped.x, y: Math.max(0.05, s.y), z: clamped.z },
        };
        break;
      }
    }
    if (bestRetrieve) break;
  }

  // 弾んでフェンスを越えた打球は、エンタイトル二塁打。走者も打者も2つずつ進む
  if (!bestRetrieve && sim.bouncedOverFence) {
    const end = sim.samples[sim.samples.length - 1];
    return {
      sim,
      inPlayOutcome: '2B',
      trajectoryType: baseTrajectory,
      primaryFielderRole: input.sprayAngleDeg < -15 ? 'LF' : input.sprayAngleDeg > 15 ? 'RF' : 'CF',
      interceptTimeSec: sim.totalSimTimeSec,
      interceptPos: { x: end.x, y: end.y, z: end.z },
      hasInfieldThrow: false,
      isDoublePlay: false,
      isSacFlyCandidate: false,
      firstBaseArrivalSec,
      groundRule: true,
      description: '外野で弾んだ打球がフェンスを越えた！エンタイトルツーベース！',
    };
  }

  // ボールが止まった後に外野手が追いつくケース（フェンス際のクッションボール等）
  if (!bestRetrieve) {
    const last = sampleBattedBallAtTime(sim, sim.totalSimTimeSec);
    const clamped = clampFieldPositionToWalls(last.x, last.z, input.stadium, FIELDER_CLEARANCE_CATCH_M);
    let fastestRole: DefenseRole = 'CF';
    let fastestSec = Infinity;
    for (const role of OUTFIELD_ROLES) {
      const attrs = getAttrs(role);
      const fPos = alignPos[role];
      const dist = Math.hypot(clamped.x - fPos[0], clamped.z - fPos[2]);
      const profile = buildEffectiveFielderProfile(attrs, role, false);
      const fell = beaten[role];
      const sec = fell
        ? fell.t + 0.75 + solveSprintTimeForDistance(Math.max(0, Math.hypot(clamped.x - fell.x, clamped.z - fell.z) - 0.85), profile)
        : chaseSec(role, Math.max(0, dist - 0.85), profile);
      if (sec < fastestSec) {
        fastestSec = sec;
        fastestRole = role;
      }
    }
    bestRetrieve = {
      role: fastestRole,
      t: Math.max(sim.totalSimTimeSec, fastestSec),
      pos: { x: clamped.x, y: 0.05, z: clamped.z },
    };
  }

  // 外野手の捕球時刻＋減速反転・2段階中継返球（リレープレー）と走者の二塁・三塁到達タイムから単打・二塁打・三塁打を物理判定
  const ofRole = bestRetrieve.role;
  const ofAttrs = getAttrs(ofRole);
  const ofMetrics = calcFielderThrowMetrics(ofAttrs);
  const retPos = bestRetrieve.pos;
  const retSec = bestRetrieve.t;
  const ofStart = alignPos[ofRole];
  const ofStartRadius = Math.hypot(ofStart[0], ofStart[2]);
  const ofRunDist = Math.hypot(retPos.x - ofStart[0], retPos.z - ofStart[2]);
  const retRadius = Math.hypot(retPos.x, retPos.z);

  // 定位置以深へ背走した打球のみ isDeepChase とし、前進チャージ単打では素早く返球できるようにする
  // （中継リレーのターン時間は planOutfieldReturnThrow 側で既に厳密加算されているため二重計上しない）
  const isDeepChase = retRadius >= ofStartRadius - 1.5;
  const chasingAwayPenalty = retRadius > ofStartRadius + 3.0 ? 0.25 : 0.0;
  const lateralChasePenalty = isDeepChase ? Math.min(0.2, ofRunDist * 0.01) : 0.0;
  const pickupAndTurnSec =
    outfieldExchangeSec(ofMetrics.transferSec, 'hit') +
    chasingAwayPenalty +
    lateralChasePenalty;

  const ofPressure = clamp(
    0.28 + (isDeepChase ? 0.30 : 0) + (input.bases.b1 || input.bases.b2 ? 0.25 : 0),
    0.18,
    1.0,
  );

  const secondBasePos = { x: 0.0, y: 1.15, z: -(BASE_DIAG * 2 - 0.5) };
  const thirdBasePos = { x: -(BASE_DIAG - 0.25), y: 1.15, z: -(BASE_DIAG - 0.25) };

  const relay2BPlan = planOutfieldReturnThrow({
    retPos,
    targetBasePos: secondBasePos,
    ofRole,
    ofAttrs,
    relaySSAttrs: getAttrs('SS'),
    relay2BAttrs: getAttrs('2B'),
    receiverFielding: getAttrs('SS').fielding,
    isDeepChase,
    pressureLevel: ofPressure,
    rng: input.rng,
  });

  const relay3BPlan = planOutfieldReturnThrow({
    retPos,
    targetBasePos: thirdBasePos,
    ofRole,
    ofAttrs,
    relaySSAttrs: getAttrs('SS'),
    relay2BAttrs: getAttrs('2B'),
    receiverFielding: getAttrs('3B').fielding,
    isDeepChase,
    pressureLevel: clamp(ofPressure + 0.08, 0, 1),
    rng: input.rng,
  });

  /** 返球を受けて、打者にタッチできる時刻。expect は送球が乱れなかったときの見込み */
  const tagTimes = (plan: typeof relay2BPlan) => {
    const flight = plan.leg1FlightSec + (plan.useRelay ? plan.relayTurnSec + plan.leg2FlightSec : 0);
    const last = plan.leg2Scatter ?? plan.leg1Scatter;
    last.receiveDelaySec = Math.max(0, plan.totalThrowAndRelaySec - flight - (plan.useRelay ? 0.16 : 0.18));
    const expect = retSec + pickupAndTurnSec + flight + RELAY_TAG_SEC;
    return { expect, actual: last.isWildError ? Infinity : expect + last.receiveDelaySec };
  };
  const at2B = tagTimes(relay2BPlan);
  const at3B = tagTimes(relay3BPlan);
  // 打者は、送球が乱れるかどうかを知らずに、見込みだけで次の塁を狙う。判断の悪い打者ほど、見込みを誤る
  const misread = 0.08 + (100 - (input.batterJudgment ?? 50)) * 0.002;
  const read = input.rng ? input.rng.float(-misread, misread) : 0;

  let hitKind: '1B' | '2B' | '3B' = '1B';
  if (runnerTo3BSec < at3B.expect + Math.min(0, read - THIRD_MARGIN_SEC) && (sim.hitFenceWall || retRadius >= 80)) {
    hitKind = '3B';
  } else if (runnerTo2BSec < at2B.expect - SECOND_MARGIN_SEC + read) {
    // フェンス直撃でも、返球が先に二塁へ着くなら打者は一塁で止まる
    hitKind = '2B';
  }
  const stretchOutSec = hitKind === '2B' && at2B.actual < runnerTo2BSec ? at2B.actual : undefined;

  const activeRelayPlan = hitKind === '3B' ? relay3BPlan : relay2BPlan;
  const { totalThrowAndRelaySec: _unusedTotal, ...outfieldRelayMeta } = activeRelayPlan;

  const zoneLabel =
    ofRole === 'LF' ? 'レフト' : ofRole === 'RF' ? 'ライト' : 'センター';
  /** 飛びついたが、捕れなかった野手 */
  const missed = lastBeaten as DefenseRole | null;
  let desc: string;
  if (hitKind === '3B') {
    desc = `${zoneLabel}の奥深くへ転がる大飛球！中継が繋がる間に三塁へ到達、スリーベースヒット！`;
  } else if (hitKind === '2B') {
    desc = sim.hitFenceWall
      ? `${zoneLabel}フェンス直撃！中継プレーの間に二塁へ到達するツーベースヒット！`
      : `外野の間を破る鋭い打球！${zoneLabel}から中継へ渡る間に二塁へ到達！`;
  } else if (sim.hitFenceWall) {
    desc = `${zoneLabel}フェンス直撃！素早い返球で、打者は一塁ストップ！`;
  } else if (missed) {
    desc = `${ROLE_JP_LABEL[missed]}が飛びつくも届かず！${zoneLabel}へ抜けるヒット！`;
  } else if (closestMissedInfielder) {
    desc = `${ROLE_JP_LABEL[closestMissedInfielder.role]}の横を鋭く破る${zoneLabel}前クリーンヒット！`;
  } else {
    desc = `${zoneLabel}前に落ちるヒット！`;
  }

  return {
    sim,
    inPlayOutcome: hitKind,
    trajectoryType: baseTrajectory,
    primaryFielderRole: ofRole,
    interceptTimeSec: retSec,
    interceptPos: retPos,
    hasInfieldThrow: false,
    isDoublePlay: false,
    isSacFlyCandidate: false,
    diveFielderRole: missed ?? closestMissedInfielder?.role,
    divePos: missed ? { x: beaten[missed]!.x, y: beaten[missed]!.y, z: beaten[missed]!.z } : closestMissedInfielder?.pos,
    diveSec: missed ? beaten[missed]!.t : undefined,
    chase: reads[ofRole],
    firstBaseArrivalSec,
    throwScatter: activeRelayPlan.leg2Scatter ?? activeRelayPlan.leg1Scatter,
    outfieldRelay: outfieldRelayMeta,
    throwReleaseSec: retSec + pickupAndTurnSec,
    stretchOutSec,
    isDeepChase,
    description: desc,
  };
}
