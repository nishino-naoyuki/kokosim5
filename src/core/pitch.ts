/**
 * 投球軌道計算：物理演算（重力・マグヌス効果）＋ 3次変位（u³）のハイブリッド。
 * 設計書 4.2 / match_system_specification.md。
 *
 * 座標系: 原点=ホームベース後端、X=一塁側(+)/三塁側(-)、Y=センター方向(+)、Z=上方向(+)。
 * 投手はマウンド(Y≈17m)から -Y 方向へ投げる。
 */

export type PitchType = 'FOUR_SEAM' | 'SLIDER' | 'CURVE' | 'FORK' | 'CHANGEUP' | 'SINKER';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const GRAVITY = 9.80665;
/** 平均速度 / リリース速度（空気抵抗による減速を含む） */
const AVG_SPEED_RATIO = 0.96;

export interface PitchParams {
  type: PitchType;
  /** リリース時の球速 km/h */
  velocityKmh: number;
  release: Vec3;
  /** ホームベース通過時の最終到達位置（X, Z）。Y は 0 */
  target: { x: number; z: number };
  /** 変化球キレ 0〜100 */
  breaking: number;
  throws: 'R' | 'L';
}

/** ホームベース到達までの時間（秒）。150km/h≈0.43s, 130km/h≈0.49s */
export function flightTime(releaseY: number, velocityKmh: number): number {
  return releaseY / ((velocityKmh / 3.6) * AVG_SPEED_RATIO);
}

interface BreakSpec {
  /** 利き腕のグラブ側(+1)／腕側(-1)への横変化（m、キレ100） */
  glove: number;
  /** 縦変化（m、負=落ちる、キレ100） */
  drop: number;
  /** 変化が始まる位置（u^exponent） */
  exponent: number;
  /** 序盤の浮き上がり（カーブ用） */
  rise?: number;
  /** 減速の強さ（チェンジアップの「来ない」感じ）。省略時は空気抵抗ぶんのみ */
  brake?: number;
}

const BREAK_SPECS: Record<PitchType, BreakSpec> = {
  // 正の drop = 浮き上がり（ホップ）。ストレートは腕側へわずかにシュート回転する
  FOUR_SEAM: { glove: -0.05, drop: 0.24, exponent: 2, rise: 0 },
  SLIDER: { glove: 0.52, drop: -0.24, exponent: 3 },
  CURVE: { glove: 0.3, drop: -1.0, exponent: 2, rise: 0.18 },
  FORK: { glove: -0.04, drop: -0.78, exponent: 4 },
  CHANGEUP: { glove: -0.16, drop: -0.42, exponent: 3, brake: 0.09 },
  SINKER: { glove: -0.42, drop: -0.36, exponent: 3 },
};

/** 空気抵抗で失う速さの割合（リリース時の球速に対する、平均との差）。到達時刻は変えない */
const DEFAULT_BRAKE = 1 - AVG_SPEED_RATIO;

/** キレが高いほど変化が打者の手元まで遅れる（同じ終点に、より遅く・より鋭く曲がる） */
function breakExponent(spec: BreakSpec, breaking: number): number {
  const b = Math.max(0, Math.min(100, breaking)) / 100;
  return spec.exponent + (b - 0.5) * 1.0;
}

/** 球種ごとの総変化量ベクトル（キレ反映・左右投手の反転込み） */
export function breakVector(p: Pick<PitchParams, 'type' | 'breaking' | 'throws'>): { dx: number; dz: number } {
  const s = BREAK_SPECS[p.type];
  const b = Math.max(0, Math.min(100, p.breaking)) / 100;
  // RHP のグラブ側 = +X（一塁側）。LHP は反転。
  const side = p.throws === 'R' ? 1 : -1;
  return { dx: s.glove * b * side, dz: s.drop * b };
}

/**
 * 時刻 t（秒、0〜T）におけるボール位置。
 * 変化前の直線的な経路（重力放物線）に、u^n で加速する変化変位を加算する。
 * u=1 では必ず target に一致する。
 */
export function pitchPosition(p: PitchParams, t: number): Vec3 {
  const T = flightTime(p.release.y, p.velocityKmh);
  const u = Math.max(0, Math.min(1, t / T));
  const spec = BREAK_SPECS[p.type];
  const br = breakVector(p);

  // 変化前の狙い点（最終到達点から変化量を引く）
  const aim = { x: p.target.x - br.dx, z: p.target.z - br.dz };

  const bent = Math.pow(u, breakExponent(spec, p.breaking));
  const x = p.release.x + (aim.x - p.release.x) * u + br.dx * bent;
  // 放した直後が最も速く、空気抵抗で少しずつ遅くなる
  const brake = spec.brake ?? DEFAULT_BRAKE;
  const y = p.release.y * (1 - u) * (1 - brake * u);
  // 重力放物線：弦に対して 0.5 g T² u(1-u) だけ膨らむ
  const sag = 0.5 * GRAVITY * T * T * u * (1 - u);
  const rise = (spec.rise ?? 0) * (p.breaking / 100) * Math.sin(Math.PI * u);
  const z =
    p.release.z + (aim.z - p.release.z) * u + sag + br.dz * bent + rise;
  return { x, y, z };
}

/** 軌道を N 分割した位置列（描画・当たり判定用） */
export function samplePitchPath(p: PitchParams, steps = 30): Vec3[] {
  const T = flightTime(p.release.y, p.velocityKmh);
  const out: Vec3[] = [];
  for (let i = 0; i <= steps; i++) out.push(pitchPosition(p, (T * i) / steps));
  return out;
}

// ---------------------------------------------------------------------------
// 実寸ストライクゾーン定数 ＆ 物理座標ベースの投球コースサンプリング
// ---------------------------------------------------------------------------

/** 公認ホームベース半幅 (m) = 43.18cm / 2 */
export const PLATE_HALF_WIDTH = 0.216;
/** 公認硬式球半径 (m) */
export const PITCH_BALL_RADIUS = 0.0375;
/** ストライクゾーン実効半幅 (m): ボールがベース端にかすめればストライク */
export const STRIKE_ZONE_HALF_W = PLATE_HALF_WIDTH + PITCH_BALL_RADIUS; // 0.2535m
/** ストライクゾーン下限 (m: 高校生平均身長基準の膝下) */
export const STRIKE_ZONE_BOTTOM = 0.46;
/** ストライクゾーン上限 (m: 胸中間) */
export const STRIKE_ZONE_TOP = 1.04;
/** ストライクゾーン中心高さ (m) */
export const STRIKE_ZONE_CENTER_Z = (STRIKE_ZONE_BOTTOM + STRIKE_ZONE_TOP) / 2; // 0.75m

export type PitchZoneLabel = 'HIGH_IN' | 'HIGH_OUT' | 'LOW_IN' | 'LOW_OUT' | 'CENTER' | 'BALL';

/** ホームベース通過座標 (x, z) が実寸ストライクゾーン内かを判定する */
export function isPointInStrikeZone(x: number, z: number): boolean {
  return Math.abs(x) <= STRIKE_ZONE_HALF_W && z >= STRIKE_ZONE_BOTTOM && z <= STRIKE_ZONE_TOP;
}

/**
 * ストライクゾーン境界からの外れ距離 (m)。
 * ゾーン内なら 0、ゾーン外なら最も近い境界点までのユークリッド距離を返す。
 */
export function strikeZoneMissDistance(x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x) - STRIKE_ZONE_HALF_W);
  const dz = z < STRIKE_ZONE_BOTTOM ? STRIKE_ZONE_BOTTOM - z : z > STRIKE_ZONE_TOP ? z - STRIKE_ZONE_TOP : 0;
  return Math.hypot(dx, dz);
}

/**
 * ホームベース通過座標 (x, z) と打席左右からコースラベルを分類する。
 * X軸: +が一塁側（右打者の外角 / 左打者の内角）、-が三塁側（右打者の内角 / 左打者の外角）。
 */
export function classifyPitchZone(x: number, z: number, batterSide: 'R' | 'L'): PitchZoneLabel {
  if (!isPointInStrikeZone(x, z)) return 'BALL';
  if (Math.abs(x) <= 0.095 && Math.abs(z - STRIKE_ZONE_CENTER_Z) <= 0.12) {
    return 'CENTER';
  }
  const outSign = batterSide === 'R' ? 1 : -1;
  const isOut = x * outSign >= 0;
  const isHigh = z >= STRIKE_ZONE_CENTER_Z;
  if (isHigh) return isOut ? 'HIGH_OUT' : 'HIGH_IN';
  return isOut ? 'LOW_OUT' : 'LOW_IN';
}

export interface PitchLocationSampleInput {
  /** 投手コントロール 0〜100（50が高校野球平均） */
  control: number;
  /** 残スタミナ比率 0.2〜1.0 */
  staminaRatio: number;
  /** 調子 -5〜+5 */
  condition: number;
  /** 日本語球種名（ストレート/スライダー/カーブ/フォーク/チェンジアップ等） */
  pitchType: string;
  /** 現在のカウント */
  count: { balls: number; strikes: number };
  /** 打席の左右 */
  batterSide: 'R' | 'L';
  /** 投手の利き腕 */
  pitcherThrows: 'R' | 'L';
  /** 一様乱数関数 [0, 1) */
  rand: () => number;
  /** 捕手が構える所を直す。x は外角を正とした左右 */
  mitt?: (aim: { x: number; z: number }) => { x: number; z: number };
}

export interface PitchLocationSampleResult {
  plateX: number;
  plateZ: number;
  inStrikeZone: boolean;
  zone: PitchZoneLabel;
  /** ストライクゾーン外れ距離 (m)。ゾーン内は 0 */
  missDistanceM: number;
  /** 物理的に打者の体方向へ大きく抜けた死球か */
  isHitByPitch: boolean;
}

function sampleStandardNormal(rand: () => number): { gx: number; gz: number } {
  const u1 = Math.max(1e-7, rand());
  const u2 = rand();
  const r = Math.sqrt(-2 * Math.log(u1));
  const theta = 2 * Math.PI * u2;
  return { gx: r * Math.cos(theta), gz: r * Math.sin(theta) };
}

function clampVal(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * 投手の制球力・スタミナ・カウント・球種から、ホームベース通過時の物理座標 (plateX, plateZ) をサンプリングし、
 * 実寸ストライクゾーンとの幾何判定でストライク／ボール／死球を決定する。
 */
export function samplePitchLocation(input: PitchLocationSampleInput): PitchLocationSampleResult {
  const ctrl = clampVal(input.control, 0, 100);
  const staminaRatio = clampVal(input.staminaRatio, 0.2, 1.0);
  const cond = clampVal(input.condition, -5, 5);
  const { balls, strikes } = input.count;
  const outSign = input.batterSide === 'R' ? 1 : -1;
  const inSign = -outSign;
  const r1 = input.rand();
  const r2 = input.rand();

  // 1. カウント・球種に応じた「キャッチャーのミット（狙いコース）」を決定
  let aimX = 0;
  let aimZ = STRIKE_ZONE_CENTER_Z;

  const isBreaking = input.pitchType !== 'ストレート';
  const isDropBall = input.pitchType === 'フォーク' || input.pitchType === 'カーブ' || input.pitchType === 'チェンジアップ';
  const isSlider = input.pitchType === 'スライダー';

  if (balls >= 3) {
    // ボール先行（3-0, 3-1, 3-2）：ストライクを取りに行くゾーン中央寄り
    aimX = (r1 - 0.5) * 0.14;
    aimZ = STRIKE_ZONE_CENTER_Z + (r2 - 0.5) * 0.16;
  } else if (strikes === 2) {
    // 追い込みカウント：コーナーギリギリ・低め決め球
    if (isDropBall) {
      aimX = outSign * (0.04 + r1 * 0.16);
      aimZ = 0.44 + r2 * 0.14; // 低めギリギリ〜少し外し気味
    } else if (isSlider) {
      aimX = outSign * (0.14 + r1 * 0.13);
      aimZ = 0.52 + r2 * 0.18;
    } else {
      // ストレート：高め吊り球 or 外角低めビタビタ
      if (r1 < 0.35) {
        aimX = (r2 - 0.5) * 0.24;
        aimZ = 0.96 + r1 * 0.18;
      } else {
        aimX = (r2 < 0.7 ? outSign : inSign) * (0.15 + (r1 - 0.35) * 0.12);
        aimZ = 0.52 + r2 * 0.18;
      }
    }
  } else if (balls === 2 && strikes === 0) {
    // 2-0：カウントを整えに行くやや内側
    aimX = (r1 - 0.5) * 0.20;
    aimZ = 0.64 + r2 * 0.20;
  } else {
    // 通常カウント（0-0, 0-1, 1-0, 1-1, 2-1, 1-2等）：低め・外角中心に四隅へ散らす
    if (isDropBall) {
      aimX = (r1 < 0.65 ? outSign : inSign) * (0.05 + r2 * 0.14);
      aimZ = 0.54 + r1 * 0.16;
    } else if (isSlider) {
      aimX = outSign * (0.10 + r1 * 0.12);
      aimZ = 0.58 + r2 * 0.20;
    } else {
      // ストレート
      const courseRoll = r1;
      if (courseRoll < 0.45) {
        // 外角低め〜中
        aimX = outSign * (0.10 + r2 * 0.11);
        aimZ = 0.56 + r2 * 0.20;
      } else if (courseRoll < 0.75) {
        // 内角
        aimX = inSign * (0.10 + r2 * 0.11);
        aimZ = 0.60 + r2 * 0.26;
      } else {
        // 高め・中寄り
        aimX = (r2 - 0.5) * 0.22;
        aimZ = 0.78 + (r1 - 0.75) * 0.60;
      }
    }
  }

  if (input.mitt) {
    const at = input.mitt({ x: aimX * outSign, z: aimZ });
    aimX = at.x * outSign;
    aimZ = at.z;
  }

  // 2. 投手の制球力(control)・スタミナ・調子・球種による着弾ブレ（標準偏差 m）
  // 2次元正規分布で実寸ゾーン（0.507m × 0.58m）に入る割合が高校野球統計と一致するよう設計:
  //   control=0  (荒れ球):     σ≈0.215m → ストライク率 ~50〜53%、与四球 ~8〜11/9回
  //   control=50 (高校平均):   σ≈0.160m → ストライク率 ~61〜64%、与四球 ~3.5〜4.5/9回、球数 ~130球/9回
  //   control=100(精密機械):   σ≈0.118m → ストライク率 ~70〜73%、与四球 ~1.0〜1.8/9回、球数 ~115球/9回
  const ctrlNorm = ctrl / 100; // 0..1
  const baseSigmaX = 0.218 - ctrlNorm * 0.098; // 0.218 -> 0.169 -> 0.120
  const baseSigmaZ = 0.234 - ctrlNorm * 0.104; // 0.234 -> 0.182 -> 0.130
  const breakingPenalty = isBreaking ? 1.05 : 1.0;
  const fatigueMul = 1 + (1 - staminaRatio) * 0.25;
  const condMul = 1 - cond * 0.012;
  const sigmaX = baseSigmaX * breakingPenalty * fatigueMul * condMul;
  const sigmaZ = baseSigmaZ * breakingPenalty * fatigueMul * condMul;

  const { gx, gz } = sampleStandardNormal(input.rand);
  const rawX = aimX + gx * sigmaX;
  const rawZ = aimZ + gz * sigmaZ;

  // 3D描画・捕手がキャッチできる現実的レンジへクランプし、丸め後の確定座標で幾何判定する（境界丸め矛盾を完全防止）
  const plateX = Number(clampVal(rawX, -0.78, 0.78).toFixed(3));
  const plateZ = Number(clampVal(rawZ, 0.08, 1.58).toFixed(3));

  const inStrikeZone = isPointInStrikeZone(plateX, plateZ);
  const zone = classifyPitchZone(plateX, plateZ, input.batterSide);
  const missDistanceM = Number(strikeZoneMissDistance(plateX, plateZ).toFixed(3));

  // 物理的な死球判定：打席方向(inSign)へ大きくすっぽ抜けて打者の体付近を通過した場合
  const inwardDepth = plateX * inSign;
  const isHitByPitch = !inStrikeZone && inwardDepth >= 0.62 && plateZ >= 0.35 && plateZ <= 1.48;

  return {
    plateX,
    plateZ,
    inStrikeZone,
    zone,
    missDistanceM,
    isHitByPitch,
  };
}
