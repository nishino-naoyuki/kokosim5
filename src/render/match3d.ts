import { stadiumName } from './stadiumName';
import { CPU_CANVAS } from './cpuCanvas';
import type { PlayerFace } from './playerHead';
import { COVER_HURRY, COVER_SET_SEC, coverReactSec, pickFirstBaseCover, selfTouchFirst } from '../core/baseCover';
import * as THREE from 'three';
import type { BattingFormId } from '../core/battingForm';
import { getStadiumLook } from './stadiumLook';
import { prisonWallTexture } from './stadiumRareParts';
import { backstopTexture } from './stadiumScenery';
import { buildApronText, buildInfieldDirt, buildTracks, buildTurf } from './groundMesh';
import { groundProfileOf, isOnDirt } from './groundShape';
import { takeOffGlove } from './practiceItems';
import { graphics, GRAPHICS_EVENT } from './graphicsQuality';
import { BOARD_SCALE, buildSky, buildSlopeGates, buildStadiumSurroundings, setAttendance, paintStandardBoard, SCOREBOARD_FACE, type ScoreboardData, type ScoreboardPainter } from './stadiumParts';
import { buildSchoolBackstop, buildSchoolSurroundings, buildSchoolDirt, schoolNetMaterial, SCHOOL_PANEL_M, schoolPanelTexture } from './schoolGround';
import { meshNetMaterial, NET_TILE_M } from './meshKit';
import { buildFenceVision, buildOutfieldNet, WIRE_TILE_M, wireMaterial } from './fenceParts';
import { fenceLookOf, sideNetOf } from './stadiumFence';
import { sfx } from '../audio/sfx';
import {
  BASE_DISTANCE,
  MOUND_DISTANCE,
  fenceDistance,
  fenceHeightAt,
  fencePhis,
  foulWallAt,
  backWallLength,
  backWallPoint,
  computeStadiumBoundaryMetrics,
  getBackstopRadius,
  clampFieldPositionToWalls,
  FIELDER_CLEARANCE_CATCH_M,
  FIELDER_CLEARANCE_BACKUP_M,
  type StadiumSpec,
} from './stadium';
import { isParkKind } from './mlb';
import type { DefenseShift, LooseBall, PitchOutcome, RunnerMove } from '../match/types';
import { checkSwingPhaseAt, swingPhaseAt, type CheckSwing } from '../match/checkSwing';
import { ballRollAt } from '../match/looseBall';
import { DUGOUT_DEPTH_M, dugoutOf, GATE_HALF_M, lineToField, NET_POST_STEP_M } from './openingPlan';
import { ClosingScene, type ClosingHooks, type ClosingShow } from './closingScene';
import type { ReplayHit } from './showcase/replay';
import { isWatchCut, type BoardRun, playableCuts, ShowcaseScene, type ShowcaseShow } from './showcase/showcaseScene';
import { OpeningScene, type DefenseFaces, type OpeningHooks, type OpeningTeams, type RoleFaces } from './openingScene';
import { PitchType, PitchParams, pitchPosition, flightTime } from '../core/pitch';
import {
  buildBatterSprintProfile,
  solveSprintTimeForDistance,
  buildFielderMoveProfile,
  type FielderRunAttributes,
} from '../core/abilities';
import { STEAL_CATCH_Y, STEAL_THROW_FROM } from '../match/homePlay';
import {
  buildEffectiveFielderProfile,
  calcFielderThrowMetrics,
  calcThrowFlightTimeSec,
  BUNT_RUSH_START_SEC,
  computeDefenseAlignmentPositions,
  rushForBunt,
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
  type ShowyStrike,
  SHOWY_STRIKES,
} from './matchPlayers';
import { jumpAt, planGameSet, walkAlong, type GameSetKind, type GameSetMan } from './gameSet';
import { createStrikeZoneFrame } from './strikeZoneFrame';
import { CHEER_SEC, CHEER_SPOT, CheerSquad, GREET_SPOT, HR_GREET, homeFist, joinCircle, planGreetings, planHomerunWelcome, type BenchParty, type CheerMate, type CheerPlan } from './celebration';
import {
  BASE_POINTS,
  leadPoint,
  RunnerTimeline,
  buildBasePath,
  linePath,
  planSprint,
  isForceAt,
  planRunner,
  planStealRunner,
  THROW_SPOTS,
  scatteredGoal,
  throwPosition,
  type PlayRunContext,
  type RunnerSample,
} from './playDirector';
import { PITCH_RELEASE_MS, PITCH_TOTAL_MS, pitcherPhaseAtMs } from './pitcherMotion';
import { STRETCH_BACK_M, STRETCH_REACH_M,
  createFielderAssetPool,
  aimGloveAt,
  applyFielderRigMotion,
  calcHumanRunCadenceRadPerSec,
  type AnimatedFielder3D,
  type FielderMotionParams, type FielderRigBones,
} from './fielderRig';
import {
  computeBroadcastRigPositions,
  evaluateDynamicCamera,
  createBroadcastCameraController,
  type InPlayCameraStyle,
} from './broadcastCamera';
import type { MessengerStyle } from '../match/showcase';
import type { TensionCut } from '../match/tension';
import type { StrikeoutScene } from '../match/strikeoutScene';
import { planSubstitution, sceneClock, subRate, travel, travelSec, type SubKind, type SubShot } from './substitution';
import { PrayingFans, TENSION_CUT_SEC, duelShot, strikeoutShot, tensionShot, type TensionHeads } from './tvTension';
import { FIRST_CALL_SEC, frameTvCut, pickLow, planTvCuts, tvCutAt, tvRigs, tvSight, type TvPlay, type TvRigs } from './tvDirector';
import {
  approachAngle,
  batterCloseUpPlacement,
  BATTER_INTRO_SEC,
  resolveGaze,
  benchEyePosition,
  SPECTATOR_SEATS,
  spectatorEyePosition,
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

import { computeInfieldFielderActions, type FielderActionPlan } from './fielderPlans';
export { computeInfieldFielderActions };
export type { FielderActionPlan, FielderActionRole, InfieldFielderActionContext } from './fielderPlans';

/** 本塁をこれより低く通る球は、ワンバウンドになる (m) */
const DIRT_PITCH_Z = 0.16;

/** 打っていない球が、捕手のミットに収まる時刻（本塁到達からの秒） */
const NO_BAT_CATCH_SEC = 0.03;
/** 本塁の上から、捕手のミットに届くまでの秒 */
const MITT_SEC = 0.018;
/** 三振のあと、打者・投手の寄りに切り替える時刻と、1カットの長さ */
const STRIKEOUT_CUT_AT = 1.2;
const STRIKEOUT_CUT_SEC = 1.7;

/** 優勝の場面で、ベンチから出てくる人数 */
const GATHER_MATES = 6;

export interface PitchAnimationOptions {
  isFinalOut?: boolean;
  /** プレーが終わっても、その場面のまま止めておく（チェンジ・試合終了・次の打者のアップへつなぐとき）。続けて settlePlay を呼ぶ */
  holdEnd?: boolean;
  /** 打球結果（捕球アウト・送球アウト・安打・柵越え・ファウル着弾）または投球判定（ミット捕球後の審判の間）が実際に確定した瞬間のコールバック */
  onPlayResolved?: (outcome: PitchOutcome) => void;
  /** ハーフスイングを塁審に確かめる場面。ASK は捕手が指したとき（まだ判定は出ていない）、PLATE は球審が判定を告げたとき。塁審の判定は onPlayResolved で知らせる */
  onAppeal?: (step: 'ASK' | 'PLATE', outcome: PitchOutcome) => void;
  /** 点の入るプレーで、走者が全員還った瞬間のコールバック */
  onScored?: (outcome: PitchOutcome) => void;
  /** 点が入ったときの喜び方と、ベンチから出てくる仲間 */
  cheer?: CheerPlan;
  /** ストライクの球審に、派手な動きをさせる（確認用。指定がなければ、ごくまれに出る） */
  umpireShow?: ShowyStrike | 'STRIKE';
  /** 三振のあとの、打者と投手のしぐさ */
  strikeout?: StrikeoutScene | null;
  /** 見た目だけのばらつきの種。録画を見るときに、試合のときと同じ動きにする。省くと毎回ちがう */
  lookSeed?: string;
}

/** ストライクの判定で、球審が派手な動きをする割合 */
const SHOWY_STRIKE_CHANCE = 0.01;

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
  /** 投球の画から、打球の画に切り替わっているか */
  wide?: boolean;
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
  /** 塁にいた走者が、今グラウンドのどこにいるか。gone は、生還したかアウトになった */
  runners?: { x: number; z: number; gone: boolean }[];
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
  /** まだ描いていないものを、先にグラフィック側へ送る。読み込み画面を出している間に呼ぶ */
  warm: () => void;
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
  setBatterForm: (form: BattingFormId) => void;
  setBatterUniform: (opts: Partial<PlayerStyleOptions>) => void;
  setBatterSwingTarget: (plateX: number, plateY: number) => void;
  /** 塁にいる選手（顔も合わせる）。true なら顔は決めない */
  /** numbers は走者の背番号 */
  setBaseRunners: (bases: Record<'b1' | 'b2' | 'b3', PlayerFace | boolean | null>, numbers?: Partial<Record<'b1' | 'b2' | 'b3', number>>) => void;
  /** 守っている選手の顔 */
  /** numbers を渡すと、守備位置の番号の代わりに、その選手の背番号にする */
  setDefenseFaces: (faces: RoleFaces, numbers?: Partial<Record<string, number>>) => void;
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
  playMessenger: (kind: 'OFFENSE' | 'DEFENSE', who: CheerMate, isBottom: boolean, onComplete: () => void, style?: MessengerStyle) => void;
  /** 選手交代の場面。先に、代わったあとの選手で画面をそろえておく */
  playSubstitution: (p: SubScene, isBottom: boolean, onComplete: () => void) => void;
  skipSubstitution: () => void;
  /** 試合が終わったあと。守っている側のユニフォームと顔を、先に勝ったチームに合わせておく。mates はベンチから出てくる仲間 */
  playGameSet: (kind: GameSetKind, mates: CheerMate[], isBottomTeam: boolean, onComplete: () => void) => void;
  /** 本塁打のあとの一周を飛ばす。一周しているところでなければ false */
  skipHomeRun: () => boolean;
  /** ハーフスイングを塁審に確かめているなら、判定まで飛ばして true を返す */
  skipAppeal: () => boolean;
  /** 試合終了の場面を飛ばす */
  skipGameSet: () => void;
  /** ストライクゾーンの枠と、球の通った所の印を出すか */
  setStrikeZoneVisible: (on: boolean) => void;
  /** 止めておいた場面を片づけて、投球の画面に戻す */
  settlePlay: () => void;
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
  /** 客の入り（全席のうち埋まる割合）。keep が false なら、見せるだけで覚えない。いまの球場だけに効き、ほかの球場を見ている間は、その球場のふだんの入りになる */
  setAttendance: (level: number | undefined, keep?: boolean) => { shown: number; seats: number };
  /** いまの球場に決めてある客の入り。なければ undefined（ふだんの入り） */
  getAttendance: () => number | undefined;
  /** 球場のスコアボードに試合の経過を出す */
  setScoreboard: (data: ScoreboardData) => void;
  /** 球場の得点板を大写しにする（false で元のカメラへ戻す） */
  setScoreboardView: (on: boolean) => void;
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
  /** いまの打者の顔を描き終えたか。描くまでは、前の打者の顔が残っている */
  isBatterFaceReady: () => boolean;
  /** 次の打者の顔を、先に描いておく */
  prepareBatterFace: (face: PlayerFace) => Promise<void>;
  /** 緊迫の場面の寄りを、続けて見せる（TV中継）。投球が始まると打ち切る */
  /** teams を渡すと、ベンチと応援団のカットも出せる */
  playTension: (cuts: TensionCut[], isBottom: boolean, teams?: Omit<ShowcaseShow, 'cuts' | 'base'>) => void;
  isTensionActive: () => boolean;
  /** 試合開始の場面（球場を上空から → 両校の挨拶）を始める。ceremony が false なら上空の場面だけ、quick ならそれも短く */
  playOpening: (teams: OpeningTeams, faces: DefenseFaces, show: { ceremony: boolean; quick: boolean }, hooks: OpeningHooks) => void;
  /** 開始の場面を、次の場面へ進める */
  skipOpeningShot: () => void;
  /** 開始の場面をすべて終わらせて、試合の画面に戻す */
  endOpening: () => void;
  /** 試合終了の整列（礼と握手）。飛ばすときは endOpening */
  playClosing: (show: ClosingShow, hooks: ClosingHooks) => void;
  /** プレーが決まったあとの、短いカットの続き。飛ばすときは skipOpeningShot（1カット）・endOpening（全部） */
  playShowcase: (show: ShowcaseShow, onComplete: () => void) => void;
  /** グラフィック処理が落ちて、まだ戻っていないか */
  isLost: () => boolean;
  dispose: () => void;
  resize: () => void;
}

// 選手・審判の描画処理は matchPlayers.ts に集約

/** ベンチの前の柵の扉（片側） */
interface DugoutGateLeaf {
  hinge: THREE.Group;
  closedYaw: number;
  toward: number;
}
/** 扉を開く（0：閉じて柵の一部になる 〜 1：グラウンド側へ開き切る） */
function setDugoutGates(field: THREE.Group, open: number): void {
  for (const { hinge, closedYaw, toward } of field.userData.dugoutGates as DugoutGateLeaf[]) {
    hinge.rotation.y = closedYaw + toward * open * 2.88;
  }
}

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
  const ctx = canvas.getContext('2d', CPU_CANVAS)!;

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
  return Math.max(11.0, Math.min(26.0, getBackstopRadius(spec)));
}

/**
 * 球場ごとのフェンス／バックネットパッド壁テクスチャ
 * （水平・垂直のパッドシーム・ステッチ・立体陰影）
 */
function createPaddedWallTexture(baseHex: number = 0x1d472a): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d', CPU_CANVAS)!;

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
  if (stadiumSpec.isSchoolGround) return buildSchoolBackstop(stadiumSpec);
  const group = new THREE.Group();
  const bm = computeStadiumBoundaryMetrics(stadiumSpec);

  // 1. バックネット壁（一・三塁ファウル側壁と隙間なく接合する円筒パッド壁）
  const wallRadius = bm.backstopRadius;
  const wallArc = bm.backstopHalfArc * 2;
  const wallLen = backWallLength(bm);
  /** 後ろの壁に沿った帯。下の端は壁から d0、上の端は d1 だけ外 */
  const along = (d0: number, d1: number, h: number, n: number) => {
    const geo = new THREE.PlaneGeometry(1, h, n, 1);
    const pos = geo.getAttribute('position');
    for (let i = 0; i <= n; i++) for (const [row, d] of [[0, d1], [1, d0]]) {
      const q = backWallPoint(bm, i / n, d);
      const k = row * (n + 1) + i;
      pos.setXYZ(k, q.x, pos.getY(k), q.z);
    }
    geo.computeVertexNormals();
    return geo;
  };
  const fenceBaseHex = stadiumSpec.fenceColor ?? 0x1d472a;
  const wallGeo = along(0, 0, bm.backstopWallHeight, 64);
  const look = getStadiumLook(stadiumSpec);
  const wallTex = look ? backstopTexture(look, fenceBaseHex, wallLen) : createPaddedWallTexture(fenceBaseHex);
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
  const topRailGeo = along(0.08, 0.08, 0.16, 64);
  const topRailMat = new THREE.MeshStandardMaterial({
    color: look?.backstop.frame ?? look?.backstop.color ?? fenceBaseHex,
    roughness: 0.5,
    side: THREE.DoubleSide,
  });
  const topRail = new THREE.Mesh(topRailGeo, topRailMat);
  topRail.position.set(0, bm.backstopWallHeight + 0.08, 0);
  group.add(topRail);

  // 2. 防球ネット（細やかなダークワイヤーネット：3.4m〜15.4m）
  const netGeo = along(0, 2.2, bm.backstopNetHeight, 48);
  const netMat = look ? meshNetMaterial() : new THREE.MeshBasicMaterial({
    color: 0x1f2937,
    wireframe: true,
    transparent: true,
    opacity: 0.24,
  });
  if (look) netMat.map!.repeat.set(wallLen / NET_TILE_M, bm.backstopNetHeight / NET_TILE_M);
  const net = new THREE.Mesh(netGeo, netMat);
  net.position.set(0, bm.backstopWallHeight + bm.backstopNetHeight * 0.5, 0);
  group.add(net);

  // 客席・屋根は球場ごとの外観データで作る
  if (look) return group;

  // 3. すり鉢状バックネット裏スタンド（各段が一・三塁側スタンド斜面とマイター接合）
  const tiers = 7;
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

  // 観客の出入口
  const gateEyes = SPECTATOR_SEATS.map(({ id }) => spectatorEyePosition(stadiumSpec, id));
  const standDepth = tiers * tierDepthStep;
  group.add(buildSlopeGates(wallArc * (wallRadius + 10), (u, t) => {
    const d = 0.25 + standDepth * t;
    const a = (u * 2 - 1) * halfArcAtDepth(d);
    return [(wallRadius + d) * Math.sin(a), 3.45 + tiers * tierHeightStep * t, (wallRadius + d) * Math.cos(a)];
  }, gateEyes));

  // 4. 大屋根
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

  const phis = fencePhis(spec, minPhi, maxPhi, segments);
  for (const phi of phis) {
    const u = (phi - minPhi) / (maxPhi - minPhi);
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

  for (let i = 0; i < phis.length - 1; i++) {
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

/** 縦横に並んだ頂点（u ごとに v が rows 個）からできた斜面の、任意の位置 */
function pointOnGrid(geo: THREE.BufferGeometry, rows: number): (u: number, t: number) => [number, number, number] {
  const pos = geo.getAttribute('position');
  const cols = pos.count / rows;
  return (u, t) => {
    const [a, b] = [Math.min(cols - 1.001, u * (cols - 1)), Math.min(rows - 1.001, t * (rows - 1))];
    const [i, j] = [Math.floor(a), Math.floor(b)];
    const [fa, fb] = [a - i, b - j];
    const get = (axis: 'getX' | 'getY' | 'getZ') => {
      const v = (ci: number, cj: number) => pos[axis](ci * rows + cj);
      return (v(i, j) * (1 - fb) + v(i, j + 1) * fb) * (1 - fa) + (v(i + 1, j) * (1 - fb) + v(i + 1, j + 1) * fb) * fa;
    };
    return [get('getX'), get('getY'), get('getZ')];
  };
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

    const dMax = 26.15 - outTaper * (26.15 - 19.0);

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

      // 一般・甲子園・都市型球場：内野席〜アルプススタンド（中段コンコース段差ニュアンス付き）
      const concourseStep = v > 0.48 ? 0.55 : 0.0;
      const yMid = 1.45 + d * 0.64 + concourseStep;
      const yBs = 3.45 + ((d - 0.25) / 25.9) * 18.0;
      const yOut = (fh + 0.15) + ((d - 0.35) / Math.max(1, 19.0 - 0.35)) * 8.35;
      const yInfieldToBs = yMid * (1 - bsBlend) + yBs * bsBlend;
      let y = yInfieldToBs * (1 - outTaper) + yOut * outTaper;
      if (dugoutBlend > 0 && v === 0) {
        y = Math.max(y, 2.58);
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

/** 選手交代の場面に出す人。SWAP は、in が pos へ、out が otherPos へ入れ替わる */
export interface SubScene { kind: SubKind; in: CheerMate; out: CheerMate; base?: 1 | 2 | 3; pos?: string; otherPos?: string; brief?: boolean; /** 前にいた選手は、もうマウンドへ動いている（入る選手だけを見せる） */ alone?: boolean; /** 画面の下を札がふさぐ割合。選手がその上に収まるように撮る */ footer?: number }

export function disposeObjectGroup(grp: THREE.Object3D) {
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
export function buildBaseballField(stadiumSpec: StadiumSpec): THREE.Group {
  const g = new THREE.Group();
  const look = getStadiumLook(stadiumSpec);
  const school = Boolean(stadiumSpec.isSchoolGround);
  const gateEyes = SPECTATOR_SEATS.map(({ id }) => spectatorEyePosition(stadiumSpec, id));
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
  const tCtx = turfCanvas.getContext('2d', CPU_CANVAS)!;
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
    if (ground.apron?.text) g.add(buildApronText(stadiumSpec, ground.apron.text));
  } else if (school) {
    g.add(buildSchoolDirt(stadiumSpec, baseDirtHex));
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
  const dCtx = dirtCanvas.getContext('2d', CPU_CANVAS)!;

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

  if (look || school) {
    // 公式戦球場と学校の土は、上で判定と同じ範囲に描いてある
  } else if (surfType === 'DIRT') {
    // 外観データのない球場の、全面土の内野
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
  if (!look && !school) g.add(new THREE.Mesh(trackStripGeo, dirtMat));

  // 3. 投手マウンド（本塁から 18.44m 実寸）
  const moundCanvas = document.createElement('canvas');
  moundCanvas.width = 512;
  moundCanvas.height = 512;
  const mCtx = moundCanvas.getContext('2d', CPU_CANVAS)!;
  const moundHex = ground?.mound ?? baseDirtHex;
  const mGrad = mCtx.createRadialGradient(240, 240, 20, 256, 256, 256);
  mGrad.addColorStop(0.0, rgbOffsetCss(moundHex, 42));
  mGrad.addColorStop(0.7, rgbOffsetCss(moundHex, 18));
  mGrad.addColorStop(0.95, rgbOffsetCss(moundHex, -10));
  mGrad.addColorStop(1.0, rgbOffsetCss(moundHex, 4));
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
  const stCtx = stepCanvas.getContext('2d', CPU_CANVAS)!;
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

  // 4. ホームベース（五角形）。平らな辺が投手側（-Z）、とがった角が捕手側（+Z）で、ファウルラインの交点に重なる
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });
  const homeShape = new THREE.Shape();
  homeShape.moveTo(-0.215, 0);
  homeShape.lineTo(0.215, 0);
  homeShape.lineTo(0.215, -0.215);
  homeShape.lineTo(0, -0.43);
  homeShape.lineTo(-0.215, -0.215);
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
  // 実際の球場に塁間の白線はない。学校だけ従来どおり描く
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
  if (!look || ground?.infield.k === 'ROUND' || ground?.infield.k === 'OVAL' || ground?.infield.k === 'FULL') g.add(circleArc);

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
  if (!look && !school) g.add(base2Dirt);

  // 9. 実寸外野フェンス・一三塁ファウル側壁・ダグアウト・防球金網・全周連続スタンド
  const bm = computeStadiumBoundaryMetrics(stadiumSpec);
  const fh = stadiumSpec.fenceHeight;
  const minPhi = bm.outfieldMinPhi;
  const maxPhi = bm.outfieldMaxPhi;
  const fenceColor = stadiumSpec.fenceColor ?? 0x165b32;
  const paddedWallTex = school ? schoolPanelTexture(fenceColor) : stadiumSpec.isPrison ? prisonWallTexture(fenceColor) : createPaddedWallTexture(fenceColor);
  if (school) paddedWallTex.repeat.x = Math.round((stadiumSpec.center * (maxPhi - minPhi)) / 6 / SCHOOL_PANEL_M);
  const topAt = (phi: number) => Math.min(stadiumSpec.fenceSolid ?? Infinity, fenceHeightAt(stadiumSpec, phi));

  const fenceGeo = createCurvedOutfieldStrip(stadiumSpec, 64, minPhi, maxPhi, 0, topAt, 0, 0);
  const fenceMat = ground ? measuredWallMaterial(paddedWallTex) : new THREE.MeshStandardMaterial({
    map: paddedWallTex,
    roughness: 0.72,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  g.add(new THREE.Mesh(fenceGeo, fenceMat));

  // ラバーの上の金網・支柱・上端のカバー（作りは fenceParts.ts）
  const outNet = buildOutfieldNet(stadiumSpec, minPhi, maxPhi, ground?.rail ?? 0xeab308);
  if (outNet) g.add(outNet);
  const vision = buildFenceVision(stadiumSpec);
  if (vision) g.add(vision);

  // 上端の帯（色は球場ごと）
  const railMat = new THREE.MeshBasicMaterial({ color: school ? 0x8b9693 : ground?.rail ?? 0xeab308, side: THREE.DoubleSide });
  if (outNet) railMat.dispose();
  else if (stadiumSpec.fenceHeights || stadiumSpec.fenceTops) g.add(buildFenceRail(stadiumSpec, minPhi, maxPhi, railMat));
  else g.add(new THREE.Mesh(createCurvedOutfieldStrip(stadiumSpec, 64, minPhi, maxPhi, fh, fh + 0.20, -0.05, -0.05), railMat));

  const sharedCrowdTex = createGrandstandCrowdTexture();
  sharedCrowdTex.wrapS = THREE.RepeatWrapping;
  sharedCrowdTex.wrapT = THREE.RepeatWrapping;
  sharedCrowdTex.repeat.set(1, 1);
  sharedCrowdTex.anisotropy = 16;

  // 外野スタンド／学校は防球ネット
  if (school) {
    const netGeo = createCurvedOutfieldStrip(stadiumSpec, 64, minPhi, maxPhi, fh, fh + bm.outfieldNetHeight, 0.15, 0.15);
    const uv = netGeo.getAttribute('uv');
    const across = stadiumSpec.center * (maxPhi - minPhi);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ((uv.getX(i) / 6) * across) / NET_TILE_M, (uv.getY(i) * bm.outfieldNetHeight) / NET_TILE_M);
    g.add(new THREE.Mesh(netGeo, schoolNetMaterial()));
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
    // 中央は得点板があるので、左右に分けて出入口を置く
    const line = pointOnGrid(outStandGeo, 2);
    for (const from of [0.03, 0.59]) {
      g.add(buildSlopeGates(stadiumSpec.center * 0.62, (u, t) => line(from + u * 0.38, t), gateEyes));
    }
  }

  // 左右ファウルポール（stadiumSpec の両翼実寸位置に垂直配置）
  const poleHeight = ground ? ground.poleH ?? 17 : Math.max(14.0, fh + 6.0);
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
  const sideWallTex = school ? paddedWallTex.clone() : paddedWallTex;
  if (school) sideWallTex.repeat.x = 1;
  const foulWallMat = ground ? measuredWallMaterial(paddedWallTex) : new THREE.MeshStandardMaterial({
    map: sideWallTex,
    roughness: 0.72,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const foulRailMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, side: THREE.DoubleSide });
  const fenceLook = fenceLookOf(stadiumSpec);
  const sideNetMat = school ? schoolNetMaterial() : fenceLook ? wireMaterial(fenceLook.side.steel, fenceLook.mesh) : new THREE.MeshBasicMaterial({
    color: 0x1e293b,
    wireframe: true,
    transparent: true,
    opacity: 0.26,
  });
  const postMat = new THREE.MeshStandardMaterial({ color: fenceLook?.side.steel ?? 0x334155, roughness: 0.5, metalness: 0.35 });
  const dugoutRoofMat = new THREE.MeshStandardMaterial({ color: ground?.dugout ?? 0x64748b, roughness: 0.75 });
  const dugoutInnerMat = new THREE.MeshStandardMaterial({ color: ground?.dugoutIn?.[0] ?? 0x0f172a, roughness: 0.9, side: THREE.DoubleSide });
  const dugoutBenchMat = new THREE.MeshStandardMaterial({ color: ground?.dugoutIn?.[1] ?? 0x78350f, roughness: 0.8 });
  const standExteriorMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.82,
    side: THREE.DoubleSide,
  });
  const foulStandMat = new THREE.MeshStandardMaterial({
    map: sharedCrowdTex,
    roughness: 0.85,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  const gates: DugoutGateLeaf[] = [];
  g.userData.dugoutGates = gates;
  for (const sign of [-1, 1] as const) {
    const dirX = sign * Math.SQRT1_2;
    const dirZ = -Math.SQRT1_2;
    const outX = sign * Math.SQRT1_2;
    const outZ = Math.SQRT1_2;
    const rotY = sign > 0 ? Math.PI * 0.25 : -Math.PI * 0.25;

    const startDist = bm.sideWallStartS;
    const endDist = sign < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS;
    const dugout = dugoutOf(stadiumSpec, sign);
    /** ベンチの柵の、ラインに対する傾き。ベンチ全体を、柵と同じ向きに置く */
    const lean = dugout ? Math.atan((dugout.wallAt(dugout.s1) - dugout.wallAt(dugout.s0)) / (dugout.s1 - dugout.s0)) : 0;
    const dugYaw = rotY - sign * lean;
    /** 柵から奥へ d の所 */
    const inDugout = (s: number, d: number, y: number): [number, number, number] => {
      const p = dugout!.wallAt(s) + d;
      return [dirX * s + outX * p, y, dirZ * s + outZ * p];
    };

    /** 側壁の線を、まっすぐな小片に分ける（内野の先はポールへ向けて曲がる） */
    const wallPieces = (s0: number, s1: number) => {
      if (s1 - s0 <= 0.1) return [];
      const cuts = [s0];
      const line = bm.sideLines?.[sign < 0 ? 0 : 1] ?? bm.foulLine;
      if (s1 > bm.foulBendS && (line || bm.foulPoleGap !== foulOffset)) {
        // 折れ線で測った壁は、折れ目で切る
        if (line) for (const [s] of line) { if (s > s0 + 0.05 && s < s1 - 0.05) cuts.push(s); }
        else for (let s = Math.max(s0, bm.foulBendS); s < s1 - 1; s += 4) if (s > s0) cuts.push(s);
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
    // whole は、壁の絵柄を1枚として続ける範囲（扉で切り分けた壁の絵柄をつなげる）
    const addSideWallSegment = (s0: number, s1: number, wallH: number, whole?: [number, number]) => {
      for (const { cx, cz, len, yaw } of wallPieces(s0, s1)) {
        const segGeo = new THREE.PlaneGeometry(len, wallH);
        const uv = segGeo.getAttribute('uv');
        if (whole) {
          const from = sign > 0 ? s0 - whole[0] : whole[1] - s1;
          const unit = school ? SCHOOL_PANEL_M : whole[1] - whole[0];
          for (let i = 0; i < uv.count; i++) uv.setX(i, (from + uv.getX(i) * (s1 - s0)) / unit);
        } else if (school) {
          for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * len) / SCHOOL_PANEL_M);
        }
        const segMesh = new THREE.Mesh(segGeo, foulWallMat);
        const railMesh = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.18), foulRailMat);
        const piece = new THREE.Group();
        segMesh.position.y = wallH * 0.5;
        railMesh.position.y = wallH + 0.07;
        piece.add(segMesh, railMesh);
        piece.position.set(cx, 0, cz);
        piece.rotation.y = yaw;
        g.add(piece);
      }
    };

    if (dugout) {
      const { s0: dugoutStartS, s1: dugoutEndS, gateS } = dugout;
      addSideWallSegment(startDist, dugoutStartS, sideWallH);
      addSideWallSegment(dugoutEndS, endDist, sideWallH);

      // B. 一・三塁ダグアウト（掘り込み内部壁・木製ベンチ・前面安全手すり・コンクリート屋根）
      const dugLen = dugoutEndS - dugoutStartS;
      const dugMid = (dugoutStartS + dugoutEndS) * 0.5;
      const dugDepth = DUGOUT_DEPTH_M;
      const dugRoofY = 2.52;

      // 前面防護手すりパッド（高さ 1.05m、上部 1.05〜2.45m は開口）
      const front: [number, number] = [dugoutStartS, dugoutEndS];
      addSideWallSegment(dugoutStartS, gateS - GATE_HALF_M, 1.05, front);
      addSideWallSegment(gateS + GATE_HALF_M, dugoutEndS, 1.05, front);
      // 中央の2枚は扉。ふだんは閉じて柵の一部になり、試合前の挨拶のときだけグラウンド側へ開く
      for (const low of [true, false]) {
        const [a, b, hingeS] = low ? [gateS - GATE_HALF_M, gateS, gateS - GATE_HALF_M] : [gateS, gateS + GATE_HALF_M, gateS + GATE_HALF_M];
        addSideWallSegment(a, b, 1.05, front);
        const leaf = g.children[g.children.length - 1];
        const hinge = new THREE.Group();
        hinge.position.set(...inDugout(hingeS, 0, 0));
        hinge.rotation.y = leaf.rotation.y;
        leaf.rotation.y = 0;
        const toward = (low ? 1 : -1) * sign;
        leaf.position.set((toward * GATE_HALF_M) / 2, 0, 0);
        hinge.add(leaf);
        g.add(hinge);
        gates.push({ hinge, closedYaw: hinge.rotation.y, toward });
      }

      // 奥壁＆床
      const dugBack = new THREE.Mesh(new THREE.PlaneGeometry(dugLen, dugRoofY), dugoutInnerMat);
      dugBack.position.set(...inDugout(dugMid, dugDepth, dugRoofY * 0.5));
      dugBack.rotation.y = dugYaw;
      g.add(dugBack);

      // 左右隔壁
      for (const sSide of [dugoutStartS, dugoutEndS]) {
        const sideBulk = new THREE.Mesh(new THREE.BoxGeometry(0.22, dugRoofY, dugDepth), dugoutInnerMat);
        sideBulk.position.set(...inDugout(sSide, dugDepth * 0.5, dugRoofY * 0.5));
        sideBulk.rotation.y = dugYaw;
        g.add(sideBulk);
      }

      // ベンチ座面
      const bench = new THREE.Mesh(new THREE.BoxGeometry(dugLen - 0.8, 0.45, 0.55), dugoutBenchMat);
      bench.position.set(...inDugout(dugMid, dugDepth - 0.65, 0.35));
      bench.rotation.y = dugYaw;
      g.add(bench);

      // コンクリート屋根スラブ
      const roofP = dugDepth * 0.5 - 0.05;
      const awning = ground?.awning;
      const dugRoof = new THREE.Mesh(new THREE.BoxGeometry(dugLen + 0.4, awning ? 0.12 : 0.22, dugDepth + 0.35 + (awning?.over ?? 0)), dugoutRoofMat);
      const roofMid = roofP - (awning?.over ?? 0) / 2;
      dugRoof.position.set(...inDugout(dugMid, roofMid, dugRoofY + (awning ? 0.12 : 0)));
      dugRoof.rotation.set(awning ? -awning.tilt : 0, dugYaw, 0, 'YXZ');
      g.add(dugRoof);
      if (awning) {
        // 両わきの、席のない床。外野寄りには、水色の屋根の小さなカメラ席が載る
        const block = (s0: number, s1: number, y0: number, y1: number, p0: number, p1: number, mat: THREE.Material, tilt = 0) => {
          const b = new THREE.Mesh(new THREE.BoxGeometry(s1 - s0, y1 - y0, p1 - p0), mat);
          const [s, p] = [(s0 + s1) / 2, foulOffset + (p0 + p1) / 2];
          b.position.set(dirX * s + outX * p, (y0 + y1) / 2, dirZ * s + outZ * p);
          b.rotation.set(-tilt, rotY, 0, 'YXZ');
          g.add(b);
        };
        const floorMat = new THREE.MeshStandardMaterial({ color: 0x9da3a6, roughness: 0.9 });
        block(startDist, dugoutStartS - 0.12, 0, 1.3, 0.1, 3.3, floorMat);
        block(dugoutEndS + 0.12, dugoutEndS + 5.6, 0, 1.3, 0.1, 3.3, floorMat);
        block(dugoutEndS + 0.5, dugoutEndS + 4.3, 1.3, 2.6, 1.9, 2.2, dugoutInnerMat);
        block(dugoutEndS + 0.3, dugoutEndS + 4.5, 2.62, 2.74, 0.15, 2.6, dugoutRoofMat, awning.tilt);
        for (const s of [dugoutEndS + 0.4, dugoutEndS + 4.4]) block(s - 0.05, s + 0.05, 1.3, 2.6, 0.4, 0.5, postMat);
      }
    } else {
      addSideWallSegment(startDist, endDist, sideWallH);
    }

    // 大リーグの内野の網は、支柱の少ない、綱で張った細い網
    const cableNet = isParkKind(stadiumSpec);
    // C. 防球金網フェンス（学校グラウンドはポール際まで 5.55m 高、公式戦の球場は stadiumFence.ts の表の高さと長さ）
    const netEndS = school ? endDist : Math.min(endDist, sideNetOf(stadiumSpec).reach);
    const netTopY = school ? sideWallH + 4.2 : sideNetOf(stadiumSpec).top;
    if (netEndS > startDist + 1.0) {
      // ダグアウト区間は屋根上（2.55m）から、それ以外は側壁上（1.35m）から金網を張る
      const addNetSpan = (s0: number, s1: number, y0: number, y1: number) => {
        const h = y1 - y0;
        if (s1 - s0 <= 0.2 || h <= 0.15) return;
        for (const { cx, cz, len, yaw } of wallPieces(s0, s1)) {
          const geo = new THREE.PlaneGeometry(len, h, look || school ? 1 : Math.max(4, Math.round(len / 2)), look || school ? 1 : 4);
          if (look || school) {
            const uv = geo.getAttribute('uv');
            const tile = fenceLook ? WIRE_TILE_M : NET_TILE_M;
            for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * len) / tile, (uv.getY(i) * h) / tile);
          }
          const netMesh = new THREE.Mesh(geo, sideNetMat);
          netMesh.position.set(cx, (y0 + y1) * 0.5, cz);
          netMesh.rotation.y = yaw;
          g.add(netMesh);
          if (!fenceLook) continue;
          const bar = new THREE.Mesh(new THREE.BoxGeometry(len, ...(cableNet ? [0.02, 0.02] : [0.06, 0.06])), postMat);
          bar.position.set(cx, y1 - 0.03, cz);
          bar.rotation.y = yaw;
          g.add(bar);
        }
      };

      if (dugout && netEndS > dugout.s0) {
        const { s0: dugoutStartS, s1: dugoutEndS } = dugout;
        addNetSpan(startDist, dugoutStartS, sideWallH, netTopY);
        addNetSpan(dugoutStartS, Math.min(netEndS, dugoutEndS), 2.55, netTopY);
        if (netEndS > dugoutEndS) {
          addNetSpan(dugoutEndS, netEndS, sideWallH, netTopY);
        }
      } else {
        addNetSpan(startDist, netEndS, sideWallH, netTopY);
      }

      if (dugout && ground?.awning) {
        // ダグアウトの両わきだけ、高い網で囲う。前はふさがない
        const { cage } = ground.awning;
        for (const [a, b] of [[dugout.s0 - 3, dugout.s0], [dugout.s1, dugout.s1 + 3]]) {
          addNetSpan(a, b, netTopY, cage);
          for (const s of [a, b]) {
            const p = foulWallAt(bm, sign, s) + 0.06;
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, cage, 8), postMat);
            post.position.set(dirX * s + outX * p, cage / 2, dirZ * s + outZ * p);
            g.add(post);
          }
        }
      }

      // 金網支柱
      const step = cableNet ? NET_POST_STEP_M * 4 : fenceLook ? NET_POST_STEP_M / 2 : NET_POST_STEP_M;
      const n = Math.floor((netEndS + 0.05 - startDist) / step) + 1;
      const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, netTopY, 6), postMat, n);
      // ベンチの前はふさがない。屋根より高い金網だけ、屋根の上に支柱を立てる
      const roofTop = 2.6;
      let count = 0;
      for (let i = 0; i < n; i++) {
        const s = Math.min(netEndS, startDist + i * step);
        const foot = dugout && s > dugout.s0 && s < dugout.s1 ? roofTop : 0;
        if (netTopY - foot < 0.15) continue;
        const p = foulWallAt(bm, sign, s) + 0.06;
        posts.setMatrixAt(count++, new THREE.Matrix4().makeScale(1, (netTopY - foot) / netTopY, 1).setPosition(dirX * s + outX * p, (netTopY + foot) * 0.5, dirZ * s + outZ * p));
      }
      posts.count = count;
      g.add(posts);
    }

    // D. 一・三塁〜アルプス連続スタンド（公式戦球場と学校は、壁の外側をまとめて別に作る）
    if (look || school) continue;
    const { standGeo, backWallGeo } = createFoulSideGrandstandGeometry(stadiumSpec, bm, sign);
    g.add(new THREE.Mesh(standGeo, foulStandMat));
    const onStand = pointOnGrid(standGeo, 7);
    g.add(buildSlopeGates(endDist - startDist, (u, t) => onStand(0.04 + u * 0.92, t), gateEyes));
    g.add(new THREE.Mesh(backWallGeo, standExteriorMat));
  }

  if (look || school) {
    const around = look ? buildStadiumSurroundings(stadiumSpec, look) : buildSchoolSurroundings(stadiumSpec);
    g.userData.paintScoreboard = around.userData.paintScoreboard;
    g.userData.usualCrowd = around.userData.usualCrowd;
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

  // 得点板の盤面。得点・カウントと、右下に実寸の距離を出す
  const [faceW, faceH] = [26.6, 8.7];
  const boardCanvas = document.createElement('canvas');
  boardCanvas.width = 1024 * BOARD_SCALE;
  boardCanvas.height = Math.round((boardCanvas.width * faceH) / faceW);
  const boardCtx = boardCanvas.getContext('2d', CPU_CANVAS)!;
  boardCtx.scale(BOARD_SCALE, BOARD_SCALE);
  const boardTex = new THREE.CanvasTexture(boardCanvas);
  boardTex.colorSpace = THREE.SRGBColorSpace;
  boardTex.anisotropy = 8;
  const corner = `L ${Math.round(leftLen)}m  C ${Math.round(stadiumSpec.center)}m  R ${Math.round(rightLen)}m`;
  const paintBoard: ScoreboardPainter = (d) => {
    paintStandardBoard(boardCtx, boardCanvas.height / BOARD_SCALE, { title: stadiumName(stadiumSpec), background: '#0b2417', ink: '#f2f4ef', corner }, d);
    boardTex.needsUpdate = true;
  };
  paintBoard(null);
  g.userData.paintScoreboard = paintBoard;
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(faceW, faceH), new THREE.MeshBasicMaterial({ map: boardTex }));
  signMesh.name = SCOREBOARD_FACE;
  signMesh.position.set(0, boardCenterY, centerZ + 0.45);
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
/**
 * ハーフスイングの判定を塁審に確かめる流れ。捕手が捕ってからの、実際の時間の秒（速さ1倍のとき）。
 * 捕手が指す → 塁審が映る → 塁審が判定する → 球審が判定を告げる
 */
const APPEAL = { ask: 0.34, umpire: 1.14, call: 1.74, plate: 2.6, end: 3.2 } as const;
/** 試合を速く進めていても、だれが何をしたかは見て分かる速さにする */
const appealRateOf = (speed: number): number => (speed > 1 ? 1 + (speed - 1) * 0.4 : speed);

/**
 * ハーフスイングの、本塁を通る時刻からの秒 sec での姿勢。
 * ふつうのスイングと同じ勢いで振り出し、試合の計算で決まった所（half.stop）で止める。体は勢いで前へ残り、踏ん張ってからバットを引く
 */
function checkSwingAt(sec: number, half: CheckSwing, flightSec: number): { phase: number; lurch: number; back: number } {
  const { phase, sinceBrake: t } = checkSwingPhaseAt(sec, half, flightSec);
  if (t <= 0) return { phase, lurch: 0, back: 0 };
  const settle = THREE.MathUtils.smoothstep(t, 0.3, 0.7);
  const lurch = THREE.MathUtils.smoothstep(t, 0, 0.13) * (1 - settle);
  // 間を置いて、来た道を戻すようにバットを引く
  const pull = THREE.MathUtils.smoothstep(t, 0.36, 0.8);
  return { phase: phase + (0.56 - phase) * pull, lurch, back: THREE.MathUtils.smoothstep(t, 0.8, 1.2) };
}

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
  // 画面全体が拡大・縮小されているので、実際に見える大きさに合わせて解像度を決める
  const pixelRatio = (el: HTMLElement) => {
    const shown = el.clientWidth > 0 ? el.getBoundingClientRect().width / el.clientWidth : 1;
    return Math.min(window.devicePixelRatio, window.innerHeight < 550 ? 2.5 : 2, graphics().maxPixelRatio) * (shown || 1);
  };
  renderer.setPixelRatio(pixelRatio(container));
  renderer.setSize(width, height);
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
    // 打球を追うのは塁審だけ。球審は本塁に残る
    const chaser = !p.isAirBall || !deep ? -1 : p.ballX > 22 ? 1 : p.ballX < -22 ? 3 : 2;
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
      u.group.userData.update?.(dtSec);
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
  /** 塁上の走者の足。リードの大きさに使う */
  const runnerSpeed: Record<1 | 2 | 3, number> = { 1: 50, 2: 50, 3: 50 };
  /** 投球と同時に走り出した走者のいる塁 */
  const goingOnPitch = new Set<1 | 2 | 3>();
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

  /** 攻撃側のユニフォーム（番号と顔は除く） */
  let battingTeamStyle: Partial<PlayerStyleOptions> = {};
  /** 守備の伝令に出る選手（はじめて使うときに作る） */
  /** 守備側の伝令。背番号ごとに作っておく */
  const messengers = new Map<number, AnimatedFielder3D>();
  /** 優勝の場面で、ベンチから出てくる仲間（はじめて使うときに作る） */
  const gatherRigs: AnimatedFielder3D[] = [];
  /** 選手交代の場面で、もう1人の体になる選手（はじめて使うときに作る） */
  let spareFielder: AnimatedFielder3D | null = null;
  let subSkipped = false;
  let gameSetSkipped = false;
  /** 本塁打のあと、塁を一周しているところか。飛ばすと、すぐ次へ進む */
  let homeRunTrot = false;
  let homeRunSkipped = false;
  /** 観客席やほかの選手の目で、球の代わりに見る走者（本塁打のあと） */
  let watchRunner: THREE.Vector3 | null = null;
  let gatesOpen = false;
  const cheerSquad = new CheerSquad(() => createBaseRunner(10));

  function syncBaseRunnersToLeadPositions() {
    const hideForPreview = currentCameraMode === 'RUNNER_SIDE_VIEW';
    for (const b of [1, 2, 3] as const) {
      const r = baseRunners[`b${b}`];
      const lead = leadPoint(b, runnerSpeed[b]);
      r.group.position.set(lead.x, 0.02, lead.z);
      r.group.rotation.set(0, Math.atan2(-lead.x, -lead.z), 0);
      r.setRunnerMotion({ posture: 'LEAD', cycleRad: 0, speedMps: 0, dtSec: 0 });
      r.group.visible = !hideForPreview && currentBaseRunners[`b${b}`];
    }
  }

  /** 選手や球場が替わり、まだグラフィック側へ送っていないものができた時刻。送り終えたら null */
  let coldSince: number | null = performance.now();
  const warmKeys: Record<string, string> = {};
  /** 同じ中身の設定が毎球くるので、変わったときだけ送り直す */
  function markCold(what: string, value: unknown) {
    const key = JSON.stringify(value);
    if (warmKeys[what] === key) return;
    warmKeys[what] = key;
    coldSince = performance.now();
  }
  /** 絵にかかわる値だけを取り出す（顔は選手の id で見分ける） */
  const styleKey = (o: Partial<PlayerStyleOptions>) => Object.entries(o).filter(([, v]) => typeof v !== 'object');

  /**
   * 隠れている選手と、いま映っていない球場の側を、画面の隅の1点にだけ先に描いておく。
   * 打った瞬間に初めて描くと、形や絵をまとめて送るので画面が一瞬止まる。この直後に、いつもの画を上から描く。
   * 試合の初めは、読み込み画面の裏で呼ぶ（開始の場面が終わって投球の画面に替わるときに止まらないように）
   */
  function warmScene() {
    coldSince = null;
    const hidden: THREE.Object3D[] = [];
    const whole: THREE.Object3D[] = [];
    scene.traverse((o) => {
      // 灯りの数が変わると塗り方を作り直すことになるので、灯りには触らない
      if ((o as THREE.Light).isLight) return;
      if (!o.visible) hidden.push(o);
      if (o.frustumCulled) whole.push(o);
    });
    for (const o of hidden) o.visible = true;
    for (const o of whole) o.frustumCulled = false;
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, 1, 1);
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
    for (const o of hidden) o.visible = false;
    for (const o of whole) o.frustumCulled = true;
  }

  function setDefenseFaces(faces: RoleFaces, numbers: Partial<Record<string, number>> = {}) {
    // 守る選手が替わったら、新しい顔や背番号も先に送っておく
    markCold('defense', fielders.map((f) => [(faces[f.role] as { id?: string } | undefined)?.id, numbers[f.role]]));
    pitcher.setUniform({ face: faces.P });
    catcherMesh.userData.setUniform?.({ face: faces.C });
    inPlayCatcher.setFace(faces.C);
    if (numbers.C !== undefined) inPlayCatcher.setJersey(numbers.C);
    for (const f of fielders) {
      f.rig.setFace(faces[f.role]);
      const no = numbers[f.role];
      if (no !== undefined) f.rig.setJersey(no);
    }
  }

  function setBaseRunners(bases: Record<'b1' | 'b2' | 'b3', PlayerFace | boolean | null>, numbers: Partial<Record<'b1' | 'b2' | 'b3', number>> = {}) {
    for (const key of ['b1', 'b2', 'b3'] as const) {
      const runner = bases[key];
      if (runner && runner !== true) baseRunners[key].setUniform({ face: runner, jerseyNumber: numbers[key] });
      runnerSpeed[Number(key[1]) as 1 | 2 | 3] = (runner && runner !== true ? (runner as { abilities?: { speed?: number } }).abilities?.speed : undefined) ?? 50;
    }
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
    const c = seamCanvas.getContext('2d', CPU_CANVAS)!;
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

  // 球場の得点板の大写し
  const boardCamera = new THREE.PerspectiveCamera(30, 16 / 9, 0.3, 1000);
  let boardViewSince: number | null = null;
  /** 三振のあとの、打者・投手の寄りの最中か */
  let griefCam = false;
  /** 塁審に確かめる場面で、投球の画から離れている */
  let appealCam = false;
  /** 塁審に確かめている間だけ入る。判定まで飛ばす */
  let skipAppeal: (() => boolean) | null = null;
  function setScoreboardView(on: boolean) {
    if (on === (boardViewSince !== null)) return;
    boardViewSince = on ? performance.now() : null;
  }
  /**
   * 得点板の中で、その回の得点が書かれる所（盤面の中心からの m）。球場ごとに盤の割り付けが違うので、
   * その欄だけが空の盤と、数字の入った盤を描いて、変わった所を探す。見つからなければ null
   */
  function boardCellOf(face: THREE.Mesh<THREE.PlaneGeometry>, { side, inning, after }: BoardRun): { x: number; y: number; h: number } | null {
    const paint = fieldGroup.userData.paintScoreboard as ScoreboardPainter | undefined;
    const canvas = ((face.material as THREE.MeshBasicMaterial).map?.image ?? null) as HTMLCanvasElement | null;
    const c = canvas?.getContext?.('2d', CPU_CANVAS);
    if (!paint || !canvas || !c) return null;
    const key = side === 'A' ? 'lineA' : 'lineB';
    const shot = (v: string | null) => {
      paint({ ...after, [key]: after[key].map((w, i) => (i === inning - 1 ? v : w)) });
      return new Uint32Array(c.getImageData(0, 0, canvas.width, canvas.height).data.buffer);
    };
    const [blank, full] = [shot(null), shot('8')];
    scoreboardKey = '';
    let [x0, x1, y0, y1] = [canvas.width, -1, canvas.height, -1];
    for (let i = 0; i < full.length; i++) {
      if (full[i] === blank[i]) continue;
      const [x, y] = [i % canvas.width, Math.floor(i / canvas.width)];
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    if (x1 < 0) return null;
    const { width, height } = face.geometry.parameters;
    return { x: ((x0 + x1 + 1) / 2 / canvas.width - 0.5) * width, y: (0.5 - (y0 + y1 + 1) / 2 / canvas.height) * height, h: ((y1 - y0 + 1) / canvas.height) * height };
  }
  /** 引きの画から、点の入った回へ寄っていき、欄の数字が替わるところを大写しで見せる */
  const BOARD_ZOOM = { from: 0.7, to: 1.9, flip: 2.25, blank: 0.14 };
  function createRunBoardShot(run: BoardRun | undefined): (t: number) => THREE.PerspectiveCamera {
    let cell: ReturnType<typeof boardCellOf> | undefined;
    return (t) => {
      const wide = placeBoardCamera(performance.now());
      const face = fieldGroup.getObjectByName(SCOREBOARD_FACE) as THREE.Mesh<THREE.PlaneGeometry> | undefined;
      if (!run || !face) return wide;
      if (cell === undefined) cell = boardCellOf(face, run);
      const key = run.side === 'A' ? 'lineA' : 'lineB';
      setScoreboard(t < BOARD_ZOOM.flip ? run.before : t < BOARD_ZOOM.flip + BOARD_ZOOM.blank ? { ...run.before, [key]: run.before[key].map((v, i) => (i === run.inning - 1 ? null : v)) } : run.after);
      if (!cell) return wide;
      const w = THREE.MathUtils.smoothstep(t, BOARD_ZOOM.from, BOARD_ZOOM.to);
      const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(face.getWorldQuaternion(new THREE.Quaternion()));
      const at = face.localToWorld(new THREE.Vector3(cell.x, cell.y + (run.side === 'B' ? cell.h * 0.75 : 0), 0));
      const tan = Math.tan(THREE.MathUtils.degToRad(wide.fov / 2));
      // 画面の高さの2割が数字になる近さ。下の段なら少し上へずらして、回の見出しまで入れる
      const near = at.clone().addScaledVector(normal, cell.h / 0.2 / (2 * tan));
      const look = wide.getWorldDirection(new THREE.Vector3()).multiplyScalar(wide.position.distanceTo(face.getWorldPosition(new THREE.Vector3()))).add(wide.position);
      wide.position.lerp(near, w);
      wide.lookAt(look.lerp(at, w));
      wide.updateProjectionMatrix();
      return wide;
    };
  }

  /** 盤面が画面いっぱいに入る距離で正面に立ち、少しだけ寄っていく */
  function placeBoardCamera(nowMs: number): THREE.PerspectiveCamera {
    const face = fieldGroup.getObjectByName(SCOREBOARD_FACE) as THREE.Mesh<THREE.PlaneGeometry> | undefined;
    if (!face) return camera;
    const { width, height } = face.geometry.parameters;
    const center = face.getWorldPosition(new THREE.Vector3());
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(face.getWorldQuaternion(new THREE.Quaternion()));
    boardCamera.aspect = camera.aspect;
    const tan = Math.tan(THREE.MathUtils.degToRad(boardCamera.fov / 2));
    const fit = Math.max(height / (2 * tan * 0.74), width / (2 * tan * boardCamera.aspect * 0.95));
    const s = Math.min(1, (nowMs - (boardViewSince ?? nowMs)) / 1100);
    const dist = fit * (1 + 0.25 * (1 - s) ** 3);
    boardCamera.position.copy(center).addScaledVector(normal, dist);
    boardCamera.position.y = Math.max(1.4, center.y - dist * 0.05);
    // 下の帯に重ならないよう、盤面を画面の中央より少し上に置く
    boardCamera.lookAt(center.x, center.y - dist * tan * 0.1, center.z);
    boardCamera.updateProjectionMatrix();
    return boardCamera;
  }

  function updateSpectator(dtSec: number) {
    if (currentInPlayCameraStyle !== 'SPECTATOR' || !seatView || !isGameViewMode()) {
      seatGaze = null;
      return;
    }
    const want = spectatorGaze(seatView, currentCameraMode === 'IN_PLAY_WIDE' && watchRunner ? watchRunner : currentCameraMode === 'IN_PLAY_WIDE' && ball.visible ? ball.position : null);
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
      camera.fov = 13.7;
      camera.position.set(-1.85, 3.38, -33.2);
      cameraTarget = new THREE.Vector3(0.35, -0.32, 0.2);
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
    sceneCast?.();
  }

  /**
   * 伝令・選手交代・試合終了の場面で、出す選手と隠す選手。
   * 投球画面はカメラごとに野手を隠すので（ダイナミックなど）、場面の途中で画面の設定が入っても、この出し方に戻す
   */
  let sceneCast: (() => void) | null = null;
  function openScene(cast: () => void) {
    setCameraMode('PITCH_VIEW');
    resetPlaySceneState();
    fieldState = 'PLAY';
    sceneCast = () => {
      for (const f of fielders) f.group.visible = true;
      cast();
    };
    sceneCast();
  }
  function closeScene() {
    sceneCast = null;
    setCameraMode('PITCH_VIEW');
    resetPlaySceneState();
  }
  /** 本塁でしゃがむ捕手の代わりに、歩ける捕手を出す */
  function standCatcher() {
    catcherMesh.visible = false;
    inPlayCatcher.group.visible = true;
  }

  function getCameraMode(): CameraViewMode {
    return currentCameraMode;
  }

  function isGameViewMode(): boolean {
    return currentCameraMode === 'PITCH_VIEW' || currentCameraMode === 'IN_PLAY_WIDE';
  }

  function refreshCameraView() {
    if (currentInPlayCameraStyle !== 'TV_BROADCAST') {
      endBatterIntro();
      endTension();
    }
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
  const strikeZone = createStrikeZoneFrame();
  scene.add(strikeZone.group);
  /** 投球を待つ間と投球中だけ、枠を見せる */
  function updateStrikeZone() {
    strikeZone.group.visible = strikeZone.wanted && fieldState !== 'PLAY' && currentCameraMode === 'PITCH_VIEW' && !opening && !freeCamera && introSec === null && !tension && boardViewSince === null && !walking && !griefCam && !appealCam;
  }
  let fieldState: 'IDLE' | 'ALERT' | 'PLAY' = 'IDLE';
  let idleClock = 0;
  /** 四死球で、打者と走者が次の塁へ歩いている */
  let walking = false;
  /** 送りバントの構えを見て、一・三塁手が前へ詰めている */
  let rushing = false;
  function updateWaitingActors(dtSec: number) {
    if (fieldState === 'PLAY' || currentCameraMode !== 'PITCH_VIEW' || currentInPlayCameraStyle === 'DYNAMIC') return;
    idleClock += dtSec;
    fielders.forEach((f, i) => {
      if (rushing && (f.role === '1B' || f.role === '3B')) return;
      f.rig.setMotion({ mode: fieldState === 'ALERT' ? 'READY' : 'RELAX', cycleRad: idleClock * 1.9 + i * 1.3, dtSec });
    });
    for (const b of [1, 2, 3] as const) {
      if (walking || goingOnPitch.has(b) || !currentBaseRunners[`b${b}`]) continue;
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
    endTension();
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
  // 緊迫の場面の寄り（TV中継の、投球の前）
  // -------------------------------------------------------------
  /** 緊迫の場面で、ベンチや応援団を映しているところ */
  let watching: ShowcaseScene | null = null;
  /** 画面を左右に割るときの、右半分（打者）のカメラ */
  const duelCamera = new THREE.PerspectiveCamera(20, 1, 0.1, 1200);
  let duelOn = false;
  function stopWatching() {
    watching?.dispose();
    watching = null;
    duelOn = false;
  }
  let tension: { teams?: Omit<ShowcaseShow, 'cuts' | 'base'>; cuts: TensionCut[]; sec: number; at: number; heads: TensionHeads; isBottom: boolean } | null = null;
  let fans: PrayingFans | null = null;

  function playTension(cuts: TensionCut[], isBottom: boolean, teams?: Omit<ShowcaseShow, 'cuts' | 'base'>) {
    endBatterIntro();
    const canPray = PrayingFans.spotOf(currentStadiumSpec, 1) !== null;
    const list = cuts.filter((c) => (isWatchCut(c) ? teams !== undefined && playableCuts([c], currentStadiumSpec).length > 0 : canPray || (c !== 'PRAY_ATTACK' && c !== 'PRAY_DEFENSE')));
    if (list.length === 0) return;
    batter.setPhase(0);
    scene.updateMatrixWorld(true);
    const headOf = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
    const lead = ([3, 2, 1] as const).find((b) => currentBaseRunners[`b${b}`]);
    tension = {
      cuts: list, sec: 0, at: -1, isBottom, teams,
      heads: { pitcher: headOf(pitcher.rigBones?.headBone ?? pitcher.group), batter: headOf(batter.headGroup), runner: lead ? headOf(baseRunners[`b${lead}`].headGroup) : null, bats: currentBatterHandedness },
    };
  }

  function endTension() {
    if (!tension) return;
    tension = null;
    stopWatching();
    if (fans) fans.group.visible = false;
    batter.setPhase(0);
    if (isGameViewMode()) setCameraMode(currentCameraMode);
  }

  function updateTension(dtSec: number) {
    if (!tension) return;
    tension.sec += dtSec;
    const at = Math.floor(tension.sec / TENSION_CUT_SEC);
    const cut = tension.cuts[at];
    if (!cut) {
      endTension();
      return;
    }
    const praying = cut === 'PRAY_ATTACK' || cut === 'PRAY_DEFENSE';
    if (at !== tension.at) {
      tension.at = at;
      stopWatching();
      duelOn = cut === 'DUEL';
      if (isWatchCut(cut)) {
        watching = new ShowcaseScene({
          ...tension.teams!, cuts: [cut], base: 1, scene, spec: currentStadiumSpec, batter, runner: baseRunners.b1, bats: currentBatterHandedness,
          aspect: () => camera.aspect, board: () => camera, battery: [], hit: null, onEnd: () => undefined,
        });
      }
      if (praying) {
        if (!fans) {
          fans = new PrayingFans();
          scene.add(fans.group);
        }
        // 先攻は三塁側、後攻は一塁側
        fans.place(PrayingFans.spotOf(currentStadiumSpec, (cut === 'PRAY_ATTACK') === tension.isBottom ? 1 : -1)!);
      }
      if (fans) fans.group.visible = praying;
    }
    if (watching) {
      watching.update(dtSec);
      return;
    }
    if (cut === 'BATTER' || cut === 'DUEL') batter.setPhase(0.035 * (1 - Math.cos((tension.sec / 1.7) * Math.PI * 2)) * 0.5);
    const u = tension.sec / TENSION_CUT_SEC - at;
    if (praying) fans!.update(tension.sec);
    if (duelOn) {
      const b = duelShot('BATTER', tension.heads, u);
      duelCamera.position.set(b.pos.x, b.pos.y, b.pos.z);
      duelCamera.fov = b.fov;
      duelCamera.lookAt(b.lookAt.x, b.lookAt.y, b.lookAt.z);
    }
    placeCamera(praying ? fans!.shot(u) : duelOn ? duelShot('PITCHER', tension.heads, u) : tensionShot(cut, tension.heads, u));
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

  function firstPersonActor(): { role: FirstPersonRole; body: THREE.Object3D; head: THREE.Object3D } | null {
    const role = currentFirstPersonRole;
    // ベンチは人の体につかず、決まった場所から見る
    if (role === 'BENCH_1B' || role === 'BENCH_3B') return null;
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
    const actor = firstPersonActor();
    const role = actor?.role ?? currentFirstPersonRole;
    if (hiddenHead !== (actor?.head ?? null)) {
      showHiddenHead();
      if (actor) actor.head.visible = false;
      hiddenHead = actor?.head ?? null;
    }
    if (actor) {
      actor.head.updateWorldMatrix(true, false);
      actor.head.getWorldPosition(rawEye);
      rawEye.y += 0.07;
    } else {
      const seat = benchEyePosition(currentStadiumSpec, role === 'BENCH_1B' ? 1 : -1);
      rawEye.set(seat.x, seat.y, seat.z);
    }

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
    // ベンチからは、投手と打者の両方が入る向きで待つ
    if (watchRunner && !pitching) {
      if (!offense) gazeTarget.set(watchRunner.x, 1.2, watchRunner.z);
      else if (actor) gazeTarget.set(0, -0.12, 1).applyQuaternion(actor.body.quaternion).multiplyScalar(10).add(eye);
    } else if (!actor && (pitching || !ball.visible)) gazeTarget.set(0, 1.2, -8);
    else if (ball.visible) {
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
        else if (actor) gazeTarget.set(0, -0.12, 1).applyQuaternion(actor.body.quaternion).multiplyScalar(10).add(eye);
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
  let wantedPlaybackSpeed = playbackSpeed;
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

  let attendance: { spec: StadiumSpec; level: number | undefined } | null = null;
  function changeAttendance(level: number | undefined, keep = true) {
    if (keep) attendance = { spec: currentStadiumSpec, level };
    return setAttendance(fieldGroup, level);
  }

  function setStadium(spec: StadiumSpec) {
    coldSince = performance.now();
    scene.remove(fieldGroup);
    disposeObjectGroup(fieldGroup);
    scene.remove(grandstand);
    disposeObjectGroup(grandstand);
    currentStadiumSpec = spec;
    fieldGroup = buildBaseballField(spec);
    if (attendance?.spec === spec) setAttendance(fieldGroup, attendance.level);
    scene.add(fieldGroup);
    (fieldGroup.userData.paintScoreboard as ScoreboardPainter | undefined)?.(scoreboardData);
    grandstand = buildBackstopGrandstand(spec);
    scene.add(grandstand);
    updateFielderDefaultPositions(spec);
    tvCamsHere();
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
    markCold('field', styleKey({ ...opts, jerseyNumber: undefined }));
    pitcher.setUniform(opts);
    fielderAssetPool.setTeamColors(opts);
    catcherMesh.userData.setUniform?.(opts);
  }

  function setBatterUniform(opts: Partial<PlayerStyleOptions>) {
    markCold('bat', styleKey({ ...opts, jerseyNumber: undefined }));
    batter.setUniform(opts);
    const { face: _batter, ...team } = opts;
    battingTeamStyle = { ...team, jerseyNumber: undefined };
    for (const r of Object.values(baseRunners)) r.setUniform({ ...team, jerseyNumber: undefined });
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
    wantedPlaybackSpeed = Math.max(0.1, Math.min(10, speed));
    // 経過時間に速度を掛けて動かしているので、プレーの途中で変えると場面が飛ぶ。次の1球から効かせる
    if (currentTweenId === null && pendingResetTimer === null) playbackSpeed = wantedPlaybackSpeed;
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
  // -------------------------------------------------------------
  // 試合開始の場面（球場を上空から → 両校の挨拶）
  // -------------------------------------------------------------
  // 試合終了の整列も、同じ仕組みで見せる
  /** いちばん新しく前へ飛んだ打球。本塁打のスロー再生で、同じ1球を見せる */
  let lastHit: ReplayHit | null = null;
  let opening: OpeningScene | ClosingScene | ShowcaseScene | null = null;

  /** 挨拶に出る選手は別に作るので、試合用の選手は隠しておく */
  function hideMatchActors() {
    const actors = [pitcher.group, batter.group, catcherMesh, inPlayCatcher.group, ...fielders.map((f) => f.group), ...Object.values(baseRunners).map((r) => r.group)];
    for (const a of actors) a.visible = false;
    for (const u of umpires) u.visible = opening?.showsUmpires ?? false;
    if (opening instanceof ShowcaseScene) for (const a of opening.keeps) a.visible = true;
  }

  function playOpening(teams: OpeningTeams, faces: DefenseFaces, show: { ceremony: boolean; quick: boolean }, hooks: OpeningHooks) {
    closeOpening();
    endBatterIntro();
    endTension();
    opening = new OpeningScene({
      scene,
      spec: currentStadiumSpec,
      teams,
      faces,
      umpires,
      ...show,
      backstopM: resolveBackstopRadius(currentStadiumSpec),
      aspect: () => camera.aspect,
      setGates: (open) => setDugoutGates(fieldGroup, open),
      onCeremony: hooks.onCeremony,
      onLineUp: hooks.onLineUp,
      onBow: hooks.onBow,
      onEnd: () => {
        closeOpening();
        hooks.onEnd();
      },
    });
  }

  function playClosing(show: ClosingShow, hooks: ClosingHooks) {
    closeOpening();
    openScene(() => undefined);
    opening = new ClosingScene({
      ...show,
      ...hooks,
      scene,
      umpires,
      aspect: () => camera.aspect,
      onEnd: () => {
        closeOpening();
        closeScene();
        hooks.onEnd();
      },
    });
  }

  /** 点が入ったあとなどの、短いカットの続き。見た目だけで、試合の計算には関わらない */
  function playShowcase(show: ShowcaseShow, onComplete: () => void) {
    closeOpening();
    openScene(() => undefined);
    // 借りる走者は、このあとの塁に出ている人にすぐ戻す
    if (show.out) baseRunners.b1.setUniform({ ...show.attack.style, ...show.out });
    boardViewSince = null;
    opening = new ShowcaseScene({
      ...show,
      scene,
      spec: currentStadiumSpec,
      batter,
      runner: baseRunners.b1,
      bats: currentBatterHandedness,
      aspect: () => camera.aspect,
      board: createRunBoardShot(show.run),
      battery: [catcherMesh, umpireMesh],
      hit: lastHit,
      onEnd: () => {
        closeOpening();
        closeScene();
        onComplete();
      },
    });
  }

  function closeOpening() {
    if (!opening) return;
    opening.dispose();
    opening = null;
    resetUmpires();
    batter.group.visible = true;
    setCameraMode(currentCameraMode);
  }

  let lastAnimMs = performance.now();
  let lastDrawMs = 0;
  /** 続けて届く設定が出そろうのを待つ時間 */
  const WARM_WAIT_MS = 120;
  function animate() {
    animId = requestAnimationFrame(animate);
    const nowMs = performance.now();
    const dtSec = Math.min(0.1, Math.max(0, (nowMs - lastAnimMs) / 1000)) * playbackSpeed;
    // 開始の場面は、試合の速さに関係なく実時間で進める。画面から外れている間は止める
    if (opening && renderer.domElement.isConnected) opening.update(Math.min(0.1, Math.max(0, (nowMs - lastAnimMs) / 1000)));
    // 塁審に確かめる場面では、審判の身ぶりも見て分かる速さにする
    if (!opening) updateUmpires(skipAppeal ? (dtSec / playbackSpeed) * appealRateOf(playbackSpeed) : dtSec);
    lastAnimMs = nowMs;
    updateWaitingActors(dtSec);
    updateBatterIntro(dtSec);
    // 緊迫の寄りは、試合の速さが2倍までなら実際の時間で見せる（間を味わう場面なので、早回しにしない）
    updateTension(dtSec / Math.min(2, Math.max(1, playbackSpeed)));
    updateFirstPerson(dtSec);
    updateSpectator(dtSec);
    if (ball.visible && isGameViewMode() && (currentInPlayCameraStyle === 'SPECTATOR' || currentInPlayCameraStyle === 'FIRST_PERSON')) {
      scaleBallForView();
    }
    camera.lookAt(cameraTarget);
    if (opening) hideMatchActors();
    updateStrikeZone();
    // タイムや選手交代の画面では、3Dは画面から外れている。見えない間は描かない
    if (!renderer.domElement.isConnected) return;
    const { maxFps } = graphics();
    if (maxFps && nowMs - lastDrawMs < 1000 / maxFps - 4) return;
    lastDrawMs = nowMs;
    if (coldSince !== null && nowMs - coldSince > WARM_WAIT_MS && fieldState === 'IDLE' && !opening && !freeCamera) warmScene();
    if (duelOn) {
      drawDuel();
      return;
    }
    renderer.render(scene, opening?.camera ?? watching?.camera ?? freeCamera ?? (boardViewSince === null ? camera : placeBoardCamera(nowMs)));
  }
  animate();

  /** 投手を左、打者を右に、画面を割って描く */
  function drawDuel() {
    const size = renderer.getSize(new THREE.Vector2());
    const half = Math.floor(size.x / 2);
    const gap = Math.max(1, Math.round(size.x / 320));
    const wide = camera.aspect;
    renderer.setScissorTest(true);
    for (const [cam, x] of [[camera, 0], [duelCamera, half + gap]] as const) {
      cam.aspect = (half - gap) / size.y;
      cam.updateProjectionMatrix();
      renderer.setViewport(x, 0, half - gap, size.y);
      renderer.setScissor(x, 0, half - gap, size.y);
      renderer.render(scene, cam);
    }
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, size.x, size.y);
    camera.aspect = wide;
    camera.updateProjectionMatrix();
  }

  // 投球・打球アニメーション再生（Phase 1 物理エンジン pitch.ts ＆ 案B 連続60fpsボーン補間連動）
  let currentTweenId: number | null = null;
  let pendingResetTimer: number | null = null;
  let pendingCallTimer: number | null = null;
  let umpireShow: ShowyStrike | null = null;
  /** 当てられなかったスクイズで、捕手が三塁走者にタッチする時刻 */
  const SQUEEZE_TAG_SEC = 1.75;

  /** 投球と同時にスタートを切る走者（フルカウント・盗塁）の、インパクトまでの動き */
  function startersOf(outcome: PitchOutcome): { base: 1 | 2 | 3; tl: RunnerTimeline }[] {
    const trk = outcome.tracking;
    const legsOf = (from: 1 | 2 | 3) => {
      const m = trk.runnerMoves?.find((r) => r.from === from);
      return { speed: m?.speed ?? runnerSpeed[from], accel: m?.accel ?? 50, reaction: m?.reaction ?? 50 };
    };
    if (trk.steal) {
      const { from, success, race } = trk.steal;
      const move = { from, to: (from + 1) as 2 | 3 | 4, out: !success, ...legsOf(from), ...race?.legs };
      return [{ base: from, tl: planStealRunner(move, race ?? { tagSec: SQUEEZE_TAG_SEC }) }];
    }
    const ctx: PlayRunContext = {
      isFoul: true, bats: 'R', firstBaseArrivalSec: 4.3, interceptSec: 2, firstImpactSec: 1, hasInfieldThrow: false, ballAtBase: {}, outsBefore: 2, isAirBall: false,
    };
    const jump: { base: 1 | 2 | 3; tl: RunnerTimeline }[] = trk.thirdJump && !trk.earlyFrom?.includes(3)
      ? [{ base: 3, tl: planRunner(ctx, { from: 3, to: 4, out: false, ...legsOf(3), jump: trk.thirdJump }) }] : [];
    for (const base of trk.buntJump ?? []) {
      jump.push({ base, tl: planRunner(ctx, { from: base, to: (base + 1) as 2 | 3, out: false, ...legsOf(base), jump: 'BUNT' }) });
    }
    if (trk.firstLead) jump.push({ base: 1, tl: planRunner(ctx, { from: 1, to: 2, out: false, ...legsOf(1), jump: 'LEAD1' }) });
    if (trk.secondLead) jump.push({ base: 2, tl: planRunner(ctx, { from: 2, to: 3, out: false, ...legsOf(2), jump: 'LEAD' }) });
    return (trk.earlyFrom ?? []).map((base): { base: 1 | 2 | 3; tl: RunnerTimeline } => ({ base, tl: planRunner(ctx, { from: base, to: Math.min(4, base + 1) as 2 | 3 | 4, out: false, ...legsOf(base), early: true }) })).concat(jump);
  }
  /** 野手がインパクトのときにいる位置。送りバントの構えを見た一・三塁手だけ、定位置より前にいる */
  function fielderStarts(rush: boolean | undefined): Record<string, THREE.Vector3> {
    const at = Object.fromEntries(fielders.map((f) => [f.role, f.initialPos.clone()])) as Record<string, THREE.Vector3>;
    if (!rush) return at;
    const set = Object.fromEntries(fielders.map((f) => [f.role, f.initialPos.toArray()])) as Parameters<typeof rushForBunt>[0];
    const moved = rushForBunt(set);
    for (const role of ['1B', '3B'] as const) at[role]?.set(...moved[role]);
    return at;
  }
  let holdEnd = false;
  /** プレーの終わり。チェンジや打者が替わるときは、次の画面に替わるまで今の場面を見せ続ける */
  function endPlay(toPitchView: boolean) {
    if (holdEnd) return;
    if (toPitchView) setCameraMode('PITCH_VIEW');
    resetPlaySceneState();
  }
  function settlePlay() {
    holdEnd = false;
    setCameraMode('PITCH_VIEW');
    resetPlaySceneState();
  }

  function resetPlaySceneState() {
    sfx.setLoop('footsteps', 0, 0.1);
    sceneCast = null;
    endBatterIntro();
    endTension();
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
    playbackSpeed = wantedPlaybackSpeed;
    cheerSquad.hide();
    for (const rig of messengers.values()) rig.group.visible = false;
    for (const r of gatherRigs) r.group.visible = false;
    if (spareFielder) spareFielder.group.visible = false;
    if (gatesOpen) setDugoutGates(fieldGroup, 0);
    gatesOpen = false;
    walking = false;
    umpireShow = null;
    skipAppeal = null;
    griefCam = false;
    appealCam = false;
    goingOnPitch.clear();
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

    rushing = false;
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

  /** 中継カメラの置き場所。球場が変わるまで使い回す。探すのに時間がかかるので、球場を読み込むときに済ませる */
  let tvCamsOf: { spec: StadiumSpec; rigs: TvRigs } | null = null;
  function tvCamsHere(): TvRigs {
    if (tvCamsOf?.spec !== currentStadiumSpec) {
      const stage = new THREE.Group();
      stage.children = [fieldGroup, grandstand];
      stage.updateMatrixWorld(true);
      tvCamsOf = { spec: currentStadiumSpec, rigs: tvRigs(currentStadiumSpec, tvSight(stage)) };
    }
    return tvCamsOf.rigs;
  }

  /** いまの1球の、見た目だけのばらつき（球審の派手な動きなど）。判定には使わない */
  let lookRng = new Rng('look');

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
    lookRng = new Rng(playOpts?.lookSeed ?? `look-${Date.now()}-${Math.random()}`);
    holdEnd = playOpts?.holdEnd ?? false;
    // 打った瞬間に画面が止まらないよう、投げる前に決めておく
    if (currentInPlayCameraStyle === 'TV_BROADCAST') tvCamsHere();
    fieldState = 'ALERT';
    strikeZone.mark(null);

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

    // 低すぎる球は、本塁の手前で弾んでから捕手に届く
    const inDirt = targetZ < DIRT_PITCH_Z && outcome.ballResult !== 'IN_PLAY' && outcome.ballResult !== 'FOUL';
    if (inDirt) targetZ = -0.1;
    const hopZ = (z: number) => (inDirt && z < 0.04 ? 0.04 + (0.04 - z) * 0.75 : z);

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
    plateArrivalPos.z = hopZ(plateArrivalPos.z);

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
    /** 捕手が逸らす球 */
    const gotAway = outcome.ballResult !== 'IN_PLAY' && Boolean(outcome.tracking.loose?.length);
    /** ハーフスイング。走者が動くプレーでは見せない */
    const check = isBunt || steal || gotAway ? undefined : outcome.tracking.checkSwing;
    const isSwing =
      !check && (outcome.ballResult === 'IN_PLAY' ||
      outcome.ballResult === 'SWINGING_STRIKE' ||
      outcome.ballResult === 'FOUL');
    const appealRate = appealRateOf(playbackSpeed);
    /** 塁審に確かめている間（ミリ秒）。確かめないときは 0。飛ばすと短くなる */
    let appealMs = check?.appeal ? (APPEAL.end * 1000) / appealRate : 0;
    const appealUmpire = umpires[check?.base ?? 1];
    const cutsAway = isGameViewMode() && (currentInPlayCameraStyle === 'TV_BROADCAST' || currentInPlayCameraStyle === 'DYNAMIC');
    /** ハーフスイングの打者を動かす。sec は本塁を通ってからの秒（通る前は負） */
    function poseCheck(sec: number) {
      const { phase, lurch, back } = checkSwingAt(sec, check!, (flightMs / 1000) * playbackSpeed);
      if (back > 0) batter.setReturnToStance(0.56, back);
      else batter.setCheckSwing(phase, lurch, sec < 0.1);
    }
    let appealShown = false;
    function cutTo(shot: CameraPlacement) {
      if (!cutsAway) return;
      placeCamera(shot);
      camera.updateProjectionMatrix();
      appealShown = true;
      appealCam = true;
    }
    /** 打者のいない側。ここから球審と捕手を写す */
    const openSide = currentBatterHandedness === 'L' ? -1 : 1;
    /** 塁審に確かめる流れ。始まりを捕球の瞬間とした時計で進める */
    function runAppeal(half: CheckSwing) {
      const { x, z } = appealUmpire.position;
      const d = Math.hypot(x, z);
      const steps: [number, () => void][] = [
        [APPEAL.ask, () => {
          // 球審の判定はボール。捕手が塁審を指す
          umpireMesh.userData.setPose?.('STAND');
          // 三塁を指すと腕が体の前を横切るので、腕が横に見える所から写す
          cutTo({ pos: { x: openSide > 0 ? 2.3 : 0.1, y: 1.3, z: -3.9 }, lookAt: { x: 0.12 * openSide, y: 0.86, z: 1.1 }, fov: 19 });
          playOpts?.onAppeal?.('ASK', outcome);
        }],
        [APPEAL.umpire, () => {
          appealUmpire.visible = true;
          cutTo({ pos: { x: x - (x / d) * 8.5, y: 1.75, z: z - (z / d) * 8.5 }, lookAt: { x, y: 1.25, z }, fov: 20 });
        }],
        [APPEAL.call, () => {
          appealUmpire.userData.setPose?.(half.swung ? 'OUT' : 'SAFE');
          playOpts?.onPlayResolved?.(outcome);
        }],
        [APPEAL.plate, () => {
          umpireMesh.userData.setPose?.(half.swung ? 'STRIKE' : 'STAND');
          cutTo({ pos: { x: openSide > 0 ? 4.1 : -4.4, y: 1.6, z: -3.2 }, lookAt: { x: -0.16, y: 1.5, z: 1.95 }, fov: 27 });
          playOpts?.onAppeal?.('PLATE', outcome);
        }],
      ];
      let start = animStart + impactMs;
      const secNow = () => ((performance.now() - start) / 1000) * appealRate;
      const go = () => {
        pendingCallTimer = null;
        while (steps.length && secNow() >= steps[0][0] - 0.005) steps.shift()![1]();
        if (steps.length) pendingCallTimer = window.setTimeout(go, Math.max(0, ((steps[0][0] - secNow()) * 1000) / appealRate));
      };
      pointingSec = secNow;
      skipAppeal = () => {
        // 判定までの間だけを飛ばす。判定そのものは必ず見せる
        const leap = ((APPEAL.call - secNow()) * 1000) / appealRate;
        if (leap <= 0) return true;
        start -= leap;
        appealMs -= leap;
        if (pendingCallTimer !== null) clearTimeout(pendingCallTimer);
        go();
        if (finish) finishAt(finish.at - leap, finish.run);
        return true;
      };
      go();
    }
    /** 塁審に確かめ始めてからの秒（速さをならした時計） */
    let pointingSec: (() => number) | null = null;
    let finish: { at: number; run: () => void } | null = null;
    /** この1球の見せ場を終える時刻を決める。飛ばしたときは早め直す */
    function finishAt(at: number, run: () => void) {
      if (pendingResetTimer !== null) clearTimeout(pendingResetTimer);
      finish = { at, run };
      pendingResetTimer = window.setTimeout(() => {
        pendingResetTimer = null;
        finish = null;
        run();
      }, Math.max(0, at - performance.now()));
    }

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

    /** 捕った球を、ミットの動きと一緒に動かす。sec は本塁を通ってからの秒 */
    function keepCatch(sec: number) {
      const inMitt = catcherMesh.userData.catchBall(plateArrivalPos.x, plateArrivalPos.z, Math.max(0, sec - MITT_SEC), new THREE.Vector3());
      ball.position.set(plateArrivalPos.x, plateArrivalPos.z, 0.2 - plateArrivalPos.y).lerp(inMitt, Math.min(1, sec / MITT_SEC));
      if (!pointingSec) return;
      const t = pointingSec();
      const w = THREE.MathUtils.smoothstep(t, APPEAL.ask, APPEAL.ask + 0.26) * (1 - THREE.MathUtils.smoothstep(t, APPEAL.call + 0.3, APPEAL.plate));
      catcherMesh.userData.pointAt(appealUmpire.position, w, ball.position);
    }

    // 三振のあとの、打者と投手のしぐさ
    const grief = playOpts?.strikeout ?? null;
    const griefCuts: ('BATTER' | 'PITCHER')[] = !grief || !(currentInPlayCameraStyle === 'TV_BROADCAST' || currentInPlayCameraStyle === 'DYNAMIC') || !isGameViewMode() ? []
      : grief.pitcher === 'BIG' ? ['PITCHER', 'BATTER'] : grief.pitcher ? ['BATTER', 'PITCHER'] : ['BATTER'];
    const batterGriefSec = !isSwing ? 0.55 : grief?.batter === 'BUCKLE' ? 0.38 : 0.6;
    const joySec = grief?.pitcher === 'BIG' ? STRIKEOUT_CUT_AT - 0.1 : STRIKEOUT_CUT_AT + 0.15 + Math.max(0, griefCuts.indexOf('PITCHER')) * STRIKEOUT_CUT_SEC;
    const griefEndSec = griefCuts.length ? STRIKEOUT_CUT_AT + griefCuts.length * STRIKEOUT_CUT_SEC : 3;
    // 試合を速く進めていても、しぐさは見て分かる速さにする
    const griefRate = playbackSpeed > 1 ? 1 + (playbackSpeed - 1) * 0.4 : playbackSpeed;
    let griefPrev = 0;
    let joyFrom: { x: number; z: number } | null = null;
    let griefShot = -1;
    const griefHead = new THREE.Vector3();
    /** バットを持ったまま、自分のベンチへまっすぐ帰る。捕手の前を通る */
    const benchSide = grief?.bench ?? 1;
    const homeward = { x: benchSide * 0.94, z: benchSide === (currentBatterHandedness === 'L' ? 1 : -1) ? 0.34 : -0.3 };
    function goHome(t: number, dt: number, mps: number, facing: number) {
      const speed = mps * THREE.MathUtils.smoothstep(t, 0.1, 0.55);
      const want = Math.atan2(homeward.x, homeward.z);
      batter.group.rotation.y = facing + Math.atan2(Math.sin(want - facing), Math.cos(want - facing)) * THREE.MathUtils.smoothstep(t, 0, 0.45);
      batter.group.position.x += homeward.x * speed * dt;
      batter.group.position.z += homeward.z * speed * dt;
      if (mps > 2) batter.setRunnerMotion({ posture: 'RUN', bat: true, cycleRad: t * 9, speedMps: speed, dtSec: dt });
      else batter.setRunnerMotion({ posture: 'CHEER', bat: true, cheer: { kind: 'LEAVE', t }, cycleRad: 0, speedMps: speed, dtSec: dt });
    }
    function playGrief(sec: number) {
      if (!grief) return;
      const dt = Math.max(0.001, Math.min(0.1, sec - griefPrev));
      griefPrev = sec;
      if (sec >= batterGriefSec) {
        const t = sec - batterGriefSec;
        const facing = currentBatterHandedness === 'L' ? -2.1 : 2.1;
        if (grief.batter === 'LEAVE' || grief.batter === 'DASH') goHome(t, dt, grief.batter === 'DASH' ? 3.4 : 1.45, facing);
        else {
          batter.group.rotation.y = facing;
          batter.setRunnerMotion({ posture: 'CHEER', bat: true, cheer: { kind: grief.batter, t }, cycleRad: 0, speedMps: 0, dtSec: dt });
        }
      }
      const pBones = pitcher.rigBones;
      if (grief.pitcher && pBones && sec >= joySec) {
        if (!joyFrom) {
          // 踏み出した足の所に立ったまま喜ぶ
          const step = pitcher.getLandingOffset();
          joyFrom = { x: pitcher.group.position.x + step.x, z: pitcher.group.position.z + step.z };
          const d = Math.hypot(joyFrom.x, joyFrom.z + MOUND_DISTANCE);
          pitcher.group.position.set(joyFrom.x, 0.02 + 0.23 * Math.max(0, 1 - d / 2.7), joyFrom.z);
        }
        applyFielderRigMotion({ ...pBones, legLens: { hipDrop: Math.max(0, -pBones.rHipBone.position.y), thigh: 0.46, shin: 0.44, sole: 0.06 } },
          { mode: grief.pitcher === 'BIG' ? 'FIST_BIG' : 'FIST_SMALL', actionP: sec - joySec, dtSec: dt });
        pitcher.blendIntoFielding(dt);
      }
      const at = Math.min(griefCuts.length - 1, Math.floor((sec - STRIKEOUT_CUT_AT) / STRIKEOUT_CUT_SEC));
      if (at < 0 || umpireShow) return;
      const who = griefCuts[at];
      scene.updateMatrixWorld(true);
      const now = (who === 'BATTER' ? batter.headGroup : pBones?.headBone ?? pitcher.group).getWorldPosition(new THREE.Vector3());
      if (at !== griefShot) griefHead.copy(now);
      else griefHead.lerp(now, 1 - Math.exp(-dt * 5));
      griefShot = at;
      griefCam = true;
      placeCamera(strikeoutShot(who, griefHead, grief.batter === 'LEAVE' || grief.batter === 'DASH' ? (benchSide === 1 ? 'R' : 'L') : currentBatterHandedness, (sec - STRIKEOUT_CUT_AT) / STRIKEOUT_CUT_SEC - at));
      camera.updateProjectionMatrix();
    }

    /** 判定が出た後も、投手が立ち直るまで動かし続ける */
    function pitcherRecoveryLoop(now: number) {
      const elapsed = now - animStart;
      const sinceCatchMs = (elapsed - windupDurationMs - flightDurationMs) * playbackSpeed;
      if (!joyFrom) setFollowThrough(elapsed);
      keepCatch(sinceCatchMs / 1000);
      if (grief) {
        // 塁審に確かめたときは、球審が三振を告げてから
        const sec = ((elapsed - impactMs - appealMs) / 1000) * griefRate + (check?.appeal ? 0.5 : 0);
        if (sec < 0 && check) poseCheck(sinceCatchMs / 1000);
        else playGrief(sec);
        currentTweenId = sec < griefEndSec + 1 ? requestAnimationFrame(pitcherRecoveryLoop) : null;
        if (sec >= batterGriefSec) return;
      }
      if (check) poseCheck(sinceCatchMs / 1000);
      else if (!isSwing) {
        // 見送った打者は、踏み込んだ足を戻しながら構え直す
        const u = Math.max(0, Math.min(1, (sinceCatchMs - 330) / 560));
        batter.setReturnToStance(0.56, u * u * (3 - 2 * u));
      }
      if (!grief) currentTweenId =
        elapsed * playbackSpeed < PITCH_TOTAL_MS || sinceCatchMs < (check ? 1500 : 900) || elapsed < impactMs + appealMs ? requestAnimationFrame(pitcherRecoveryLoop) : null;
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

    const starters = startersOf(outcome).filter((s) => currentBaseRunners[`b${s.base}`]);
    let starterPrev = -3;
    /** 走者を、インパクトを 0 とした時刻の位置へ動かす */
    function moveStarters(elapsed: number) {
      const t = Math.min(0, ((elapsed - impactMs) / 1000) * playbackSpeed);
      const dt = Math.max(1e-3, Math.min(0.1, t - starterPrev));
      starterPrev = t;
      for (const { base, tl } of starters) {
        const s = tl.sample(t);
        if (s.posture === 'LEAD') continue;
        goingOnPitch.add(base);
        const g = baseRunners[`b${base}`].group;
        g.position.set(s.x, 0.02, s.z);
        const diff = Math.atan2(s.dirX, s.dirZ) - g.rotation.y;
        g.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-dt * 12));
        baseRunners[`b${base}`].setRunnerMotion({ posture: s.posture, cycleRad: t * calcHumanRunCadenceRadPerSec(6), speedMps: s.speedMps, dtSec: dt });
      }
    }

    const rushTo = outcome.tracking.buntRush ? fielderStarts(true) : null;
    let rushPrev = -3;
    /** 送りバントの構えを見て、一・三塁手が前へ詰める */
    function moveRushers(elapsed: number) {
      const t = Math.min(0, ((elapsed - impactMs) / 1000) * playbackSpeed);
      const dt = Math.max(1e-3, Math.min(0.1, t - rushPrev));
      rushPrev = t;
      const p = 1 - t / BUNT_RUSH_START_SEC;
      if (p <= 0) return;
      rushing = true;
      for (const f of fielders) {
        if (f.role !== '1B' && f.role !== '3B') continue;
        const to = rushTo![f.role];
        // 走り出しはゆっくり、そのまま勢いをつける
        f.group.position.lerpVectors(f.initialPos, to, p * p * (1.5 - 0.5 * p));
        f.rig.setMotion({ mode: 'SPRINT', cycleRad: t * calcHumanRunCadenceRadPerSec(5), speedMps: (3 * p - 1.5 * p * p) * f.initialPos.distanceTo(to) / -BUNT_RUSH_START_SEC, dtSec: dt });
      }
    }

    function pitchLoop(now: number) {
      const elapsed = now - animStart;
      if (rushTo) moveRushers(elapsed);
      if (starters.length) moveStarters(elapsed);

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
      ball.position.set(pos.x, hopZ(pos.z), 0.2 - pos.y).addScaledVector(handOffset, 1 - progress);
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
        // 見送るときは、球を見てからバットを引く
        const back = isSwing ? 0 : THREE.MathUtils.smoothstep(progress, 0.45, 0.9);
        batter.setBuntPose(1 - back * 0.65);
      } else if (check) {
        poseCheck(((progress - 1) * flightMs * playbackSpeed) / 1000);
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
        batter.setPhase(swingPhaseAt(progress));
      }

      if (progress < 1.0) {
        currentTweenId = requestAnimationFrame(pitchLoop);
        return;
      }

      const isBatted = outcome.ballResult === 'IN_PLAY' || outcome.ballResult === 'FOUL';

      // インパクト（捕球または打撃）瞬間のコールバック発火（バット打撃音・ミット音・球速表示のみ）
      if (!impactFired) {
        impactFired = true;
        if (outcome.ballResult !== 'DEADBALL') strikeZone.mark({ x: targetX, z: inDirt ? 0.04 : targetZ });
        onImpact?.(outcome);

        if (!isBatted && !steal && !gotAway) {
          // 見送り・空振り時は、ミットに収まった「パシィン！」の余韻（約0.34秒）を置いてから
          // 球審が右腕を突き上げるのと同時にストライク／ボール／三振／四球コールを発動！
          const isStrike =
            outcome.ballResult === 'CALLED_STRIKE' ||
            outcome.ballResult === 'SWINGING_STRIKE';
          const asked = playOpts?.umpireShow;
          if (isStrike && !check) umpireShow = asked ? (asked === 'STRIKE' ? null : asked) : (lookRng.next() < SHOWY_STRIKE_CHANCE ? SHOWY_STRIKES[Math.floor(lookRng.next() * SHOWY_STRIKES.length)] : null);
          umpireMesh.userData.setPose?.('CROUCH');
          const umpireCallDelayMs = Math.round(340 / playbackSpeed);
          if (check?.appeal) runAppeal(check);
          else pendingCallTimer = window.setTimeout(() => {
            pendingCallTimer = null;
            umpireMesh.userData.setPose?.(isStrike ? umpireShow ?? 'STRIKE' : 'STAND');
            if (umpireShow && (currentInPlayCameraStyle === 'TV_BROADCAST' || currentInPlayCameraStyle === 'DYNAMIC')) {
              // 打者のいない側から、球審を大きく写す
              placeCamera({ pos: { x: currentBatterHandedness === 'L' ? -4.4 : 4.1, y: 1.6, z: -3.2 }, lookAt: { x: -0.16, y: 1.5, z: 1.95 }, fov: 27 });
              camera.updateProjectionMatrix();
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
        keepCatch(((elapsed - impactMs) / 1000) * playbackSpeed);
      }

      // 打った瞬間から打球・野手・走者を1つの時計で動かし、続きはそちらに任せる
      if (isBatted) {
        const { exitVelocityKmh = 0, launchAngleDeg = 0, sprayAngleDeg = 0 } = outcome.tracking;
        lastHit = {
          flightSec: realFlightSec, exitKmh: exitVelocityKmh, launchDeg: launchAngleDeg, sprayDeg: sprayAngleDeg,
          pitchAt: (sec) => { const p = pitchPosition(pParams, realFlightSec + sec); return { x: p.x, y: hopZ(p.z), z: 0.2 - p.y }; },
        };
        playBattedBallAnimation(outcome, onComplete, onRunProgress, playOpts, handoverAt());
        return;
      }
      if ((steal && currentBaseRunners[`b${steal.from}`]) || gotAway) {
        playNoBatAnimation(outcome, onComplete, onRunProgress, playOpts, handoverAt());
        return;
      }

      // 見送りまたは空振り時：ホームベース周辺ビューを維持しフォロースルー・判定
      if (isSwing && !isBunt && followThroughMs > 0) {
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
      if (isBunt) {
        batter.setBuntPose(isSwing ? 1 : 0.35);
      } else if (isSwing) {
        batter.setPhase(1.0);
      } else if (check) {
        poseCheck(((elapsed - windupDurationMs - flightDurationMs) * playbackSpeed) / 1000);
      } else {
        batter.setPhase(0.56);
      }

      const walks = outcome.ballResult === 'INTENTIONAL_WALK' || outcome.ballResult === 'DEADBALL';
      const walk = () => walkToBases(outcome, onComplete, onRunProgress, playOpts, (at) => setFollowThrough(at - animStart));
      if (walks && !appealMs) {
        walk();
        return;
      }

      const finishHoldMs = walks ? 0 : Math.max((umpireShow ? 2350 : isSwing ? 920 : 900) / playbackSpeed, grief ? (griefEndSec * 1000) / griefRate - followThroughMs : 0);
      finishAt(appealMs ? animStart + impactMs + appealMs + (grief ? finishHoldMs - 500 / griefRate : 0) : now + finishHoldMs, () => {
        if (walks) {
          // 塁審の判定で四球になった。投球の画に戻して、打者が一塁へ歩く
          if (currentTweenId !== null) cancelAnimationFrame(currentTweenId);
          skipAppeal = null;
          appealCam = false;
          if (appealShown) setCameraMode('PITCH_VIEW');
          catcherMesh.userData.pointAt(appealUmpire.position, 0, ball.position);
          walk();
          return;
        }
        endPlay(umpireShow !== null || griefShot >= 0 || appealShown);
        if (onComplete) onComplete();
      });
      currentTweenId = requestAnimationFrame(pitcherRecoveryLoop);
    }

    currentTweenId = requestAnimationFrame(pitchLoop);
  }

  /** 四死球。打者と、押し出される走者が次の塁へ進む。押し出しなら、三塁走者が本塁を踏むまで見せる */
  function walkToBases(outcome: PitchOutcome, onComplete: (() => void) | undefined, onRunProgress: ((state: LiveRunProgress) => void) | undefined, playOpts: PitchAnimationOptions | undefined, keepPitcher: (now: number) => void) {
    walking = true;
    const box = { x: currentBatterHandedness === 'L' ? 0.92 : -0.92, z: 0.18 };
    const { b1, b2, b3 } = currentBaseRunners;
    const movers = [{ rig: batter, tl: new RunnerTimeline().hold(0.7, box, 0, -1, 'BATTING').jog(buildBasePath(box, 0, 1), 4.4) }];
    for (const [from, forced] of [[1, b1], [2, b1 && b2], [3, b1 && b2 && b3]] as const) {
      if (!forced) continue;
      const { x, z } = baseRunners[`b${from}`].group.position;
      const early = outcome.tracking.earlyFrom?.includes(from);
      const tl = new RunnerTimeline();
      if (!early) tl.hold(0.5, { x, z }, 0, 1, 'LEAD');
      movers.push({ rig: baseRunners[`b${from}`], tl: tl.jog(buildBasePath({ x, z }, from, from + 1), 5.6) });
    }
    const scorer = outcome.runsScored > 0 && movers.length === 4 ? movers[3] : null;
    const scoreSec = scorer ? scorer.tl.endSec : Infinity;
    const cheer = scorer ? playOpts?.cheer : undefined;
    const greeting = scorer && cheer && cheer.style !== 'WALKOFF' ? planGreetings(cheer.style, [{ from: BASE_POINTS[4], at: scoreSec }]) : [];
    const totalSec = scorer ? Math.max(scoreSec + (cheer ? CHEER_SEC[cheer.style] : 1.2), (greeting[0]?.clapSec ?? 0) + 1.1) : 1.9;
    if (cheer) cheerSquad.start(cheer, battingTeamStyle, greeting, scoreSec);
    const startTime = performance.now();
    let prev = 0;
    let scored = false;
    function loop(now: number) {
      const t = Math.max(0, ((now - startTime) / 1000) * playbackSpeed);
      const dt = Math.min(0.1 * Math.max(1, playbackSpeed), t - prev);
      prev = t;
      keepPitcher(now);
      for (const m of movers) {
        const home = m === scorer && cheer !== undefined && t > scoreSec;
        const s = !home ? m.tl.sample(t) : greeting[0]?.sample(t) ?? joinCircle(BASE_POINTS[4], 0, 1, t - scoreSec);
        if (s.posture === 'BATTING') {
          const u = Math.min(1, t / 0.6);
          batter.setReturnToStance(0.56, u * u * (3 - 2 * u));
          continue;
        }
        if (m.rig === batter && !droppedBatGroup.visible) {
          droppedBatGroup.visible = true;
          droppedBatGroup.position.set(box.x * 1.25, 0.045, 0.5);
          droppedBatGroup.rotation.set(Math.PI / 2, 0, 2.2);
        }
        const g = m.rig.group;
        g.position.set(s.x, 0.02, s.z);
        const diff = Math.atan2(s.dirX, s.dirZ) - g.rotation.y;
        g.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-dt * 10));
        const walkOff = cheer?.style === 'WALKOFF' && t >= scoreSec && s.posture === 'STAND';
        const joy = walkOff ? { kind: m === scorer ? 'JUMP' as const : 'FIST' as const, t } : home ? greeting[0]?.cheerAt(t) : undefined;
        m.rig.setRunnerMotion({
          posture: joy ? 'CHEER' : s.posture, cycleRad: t * 2, speedMps: s.speedMps, dtSec: Math.max(dt, 1e-3), cheer: joy,
          fist: cheer && m === scorer ? homeFist(cheer.style, t - scoreSec) : 0,
        });
      }
      cheerSquad.update(t, dt);
      onRunProgress?.({
        active: t < totalSec, ballResult: outcome.ballResult, playProgress: Math.min(1, t / totalSec),
        batterBaseProgress: THREE.MathUtils.clamp((t - 0.7) / (movers[0].tl.endSec - 0.7), 0, 1),
        batterState: t < movers[0].tl.endSec ? 'RUNNING' : 'SAFE',
        runners: ([1, 2, 3] as const).filter((b) => currentBaseRunners[`b${b}`]).map((b) => {
          const { x, z } = baseRunners[`b${b}`].group.position;
          return { x, z, gone: b === 3 && scorer !== null && t >= scoreSec };
        }),
      });
      if (!scored && t >= scoreSec) {
        scored = true;
        playOpts?.onScored?.(outcome);
      }
      if (t < totalSec) {
        currentTweenId = requestAnimationFrame(loop);
        return;
      }
      currentTweenId = null;
      endPlay(false);
      onComplete?.();
    }
    currentTweenId = requestAnimationFrame(loop);
  }

  /**
   * 伝令。攻撃では打者に耳打ちし、打者がうなずく。守備では内野手と捕手がマウンドで輪になり、全員がうなずく。
   * 見た目だけで、試合の計算には関わらない。投球の合間にだけ呼ぶ。
   */
  function playMessenger(kind: 'OFFENSE' | 'DEFENSE', who: CheerMate, isBottom: boolean, onComplete: () => void, style: MessengerStyle = 'BASIC') {
    const attack = kind === 'OFFENSE';
    openScene(() => { if (!attack) standCatcher(); });
    gatesOpen = true;
    setDugoutGates(fieldGroup, 1);
    // 先攻は三塁側、後攻は一塁側のベンチ
    const side = attack === isBottom ? 1 : -1;
    const dug = dugoutOf(currentStadiumSpec, side);
    const door = dug ? lineToField(side, dug.gateS, dug.wall - 0.9) : benchEyePosition(currentStadiumSpec, side);
    /** ベンチの中。扉をまっすぐ抜けて出てくる */
    const inside = dug ? lineToField(side, dug.gateS, dug.wall + 1.5) : door;
    const box = { x: currentBatterHandedness === 'L' ? 0.92 : -0.92, z: 0.18 };
    const mound = { x: 0.12, z: -MOUND_DISTANCE };
    /** 輪の中の立つ所。肩を組むときは、ぐっと小さな輪になる */
    const huddle = style === 'SHOULDERS';
    const ring = (a: number, r = huddle ? 0.72 : 1.25) => ({ x: mound.x + Math.sin(a) * r, z: mound.z + Math.cos(a) * r });
    // 攻撃：打者は打席を外し、捕手に聞こえない所までベンチのほうへ歩いて、そこで伝令を迎える
    const toDoor = Math.hypot(door.x, door.z);
    const toward = (d: number) => ({ x: (door.x / toDoor) * d, z: (door.z / toDoor) * d });
    const meet = toward(5.4);
    const goal = attack ? toward(style === 'CLAP' ? 6.35 : 6.15) : ring(huddle ? side * 0.52 : side * 0.75);

    interface Walker { bones?: FielderRigBones; group: THREE.Group; from: { x: number; z: number }; via?: { x: number; z: number }; to: { x: number; z: number }; look: { x: number; z: number }; go: number; mps: number; cycle: number; move: (p: { v: number; cycle: number; dt: number; nod: number; talking: boolean; t: number }) => void }
    const upbeat = attack && style !== 'BASIC';
    const men: Walker[] = [];
    const add = (w: Omit<Walker, 'cycle'>) => {
      w.group.position.set(w.from.x, 0.02, w.from.z);
      men.push({ ...w, cycle: men.length * 1.1 });
    };
    const asFielder = (setMotion: (p: FielderMotionParams) => void): Walker['move'] => ({ v, cycle, dt, nod, talking, t }) =>
      setMotion(v > 0.3
        ? { mode: 'SPRINT', cycleRad: cycle, speedMps: v, dtSec: dt }
        : { mode: 'RELAX', cycleRad: t * 1.9 + cycle, dtSec: dt, nod, headYaw: talking ? Math.sin(t * 2.4) * 0.5 : 0 });

    /** 攻撃の伝令が話し終えたところの、手を合わせる・拳を握る動き */
    const rousing = (t: number) => {
      if (!upbeat || t < nodSec - 0.1 || t > leaveSec) return undefined;
      return style === 'CLAP' ? { kind: 'CLAP' as const, t: t - nodSec - 0.45, strong: true } : { kind: 'FIST' as const, t: t - nodSec };
    };
    if (upbeat) {
      // 両手をあけるので、バットは打席に置いていく
      batter.setBatVisible(false);
      droppedBatGroup.visible = true;
      droppedBatGroup.position.set(box.x * 1.25, 0.045, 0.5);
      droppedBatGroup.rotation.set(Math.PI / 2, 0, 2.2);
    }
    let guest: AnimatedFielder3D | null = null;
    if (attack) {
      const rig = cheerSquad.first();
      rig.setUniform({ ...battingTeamStyle, ...who });
      rig.group.visible = true;
      add({
        group: rig.group, from: inside, via: door, to: goal, look: meet, go: 0.35, mps: 6,
        move: ({ v, cycle, dt, talking, t }) => rig.setRunnerMotion({
          posture: v > 0.3 ? 'RUN' : talking || rousing(t) ? 'CHEER' : 'STAND', cheer: rousing(t) ?? (talking ? { kind: 'WHISPER', t } : undefined), cycleRad: cycle, speedMps: v, dtSec: dt,
        }),
      });
      add({
        group: batter.group, from: box, to: meet, look: goal, go: 0.4, mps: 2.3,
        move: ({ v, cycle, dt, nod, t }) => batter.setRunnerMotion({ posture: v > 0.3 ? 'RUN' : rousing(t) ? 'CHEER' : 'STAND', cheer: rousing(t), cycleRad: cycle, speedMps: v, dtSec: dt, nod: upbeat ? 0 : nod, bat: !upbeat }),
      });
    } else {
      const jersey = who.jerseyNumber ?? 18;
      guest = messengers.get(jersey) ?? null;
      if (!guest) {
        guest = fielderAssetPool.createFielder('messenger', jersey);
        // ベンチから出てくる選手は、グラブをはめていない
        takeOffGlove(guest.bones);
        messengers.set(jersey, guest);
      }
      if (!guest.group.parent) scene.add(guest.group);
      guest.setFace(who.face);
      guest.group.visible = true;
      add({ bones: guest.bones, group: guest.group, from: inside, via: door, to: goal, look: mound, go: 0.35, mps: 6, move: asFielder(guest.setMotion) });
      const angle: Record<string, number> = { '1B': huddle ? 1.42 : 1.65, '2B': huddle ? 2.32 : 2.45, SS: huddle ? -2.32 : -2.45, '3B': huddle ? -1.42 : -1.65 };
      for (const f of fielders) {
        if (angle[f.role] === undefined) continue;
        add({ bones: f.rig.bones, group: f.group, from: { x: f.initialPos.x, z: f.initialPos.z }, to: ring(angle[f.role]), look: mound, go: 0.5, mps: 4.4, move: asFielder((p) => f.rig.setMotion(p)) });
      }
      add({ bones: inPlayCatcher.bones, group: inPlayCatcher.group, from: { x: 0.05, z: 1.22 }, to: ring(huddle ? -side * 0.42 : -side * 0.35), look: mound, go: 0.3, mps: 4.4, move: asFielder((p) => inPlayCatcher.setMotion(p)) });
      const pb = pitcher.rigBones;
      if (pb) {
        const rig = { ...pb, legLens: { hipDrop: Math.max(0, -pb.rHipBone.position.y), thigh: 0.46, shin: 0.44, sole: 0.06 } };
        const spot = ring(Math.PI, huddle ? 0.72 : 0.55);
        add({ bones: pb, group: pitcher.group, from: mound, to: spot, look: ring(0), go: 1.2, mps: 1.4, move: asFielder((p) => { applyFielderRigMotion(rig, p); pitcher.blendIntoFielding(p.dtSec ?? 0.016); }) });
      }
    }
    const pathOf = (w: Walker) => (w.via ? [w.from, w.via, w.to] : [w.from, w.to]);
    const legSec = (w: Walker) => travelSec(pathOf(w), w.mps);
    const metSec = Math.max(...men.map((w) => w.go + legSec(w))) + 0.25;
    const talkSec = attack ? (upbeat ? 1.2 : 1.7) : style === 'BASIC' ? 1.9 : 2.4;
    const nodSec = metSec + talkSec;
    const leaveSec = nodSec + 1.35;
    // 全員が元の所へ戻ってから、次の投球へ移る。伝令は、それまでにベンチへ入る
    const backMps = attack ? 2.3 : 5.4;
    const homeSec = Math.max(...men.slice(1).map((w) => travelSec(pathOf(w), backMps)));
    const guestMps = THREE.MathUtils.clamp(travelSec(pathOf(men[0]), 1) / homeSec * 1.1, 6, 7.5);
    const totalSec = leaveSec + homeSec + 0.1;
    const benchSec = attack ? 1.75 : 2.1;
    const benchCam = dug ? lineToField(side, dug.gateS - 5, dug.wall - 9) : toward(8);
    const nodAt = (t: number) => (t < nodSec || t > nodSec + 1.2 ? 0 : 0.42 * Math.sin(((t - nodSec) / 0.6) * Math.PI) ** 2);
    const groundAt = (x: number, z: number) => 0.02 + 0.23 * Math.max(0, 1 - Math.hypot(x - mound.x, z - mound.z) / 2.7);
    const smooth = (v: number) => { const u = THREE.MathUtils.clamp(v, 0, 1); return u * u * (3 - 2 * u); };
    const span = (t: number, from: number, to: number, ease = 0.25) => smooth((t - from) / ease) * (1 - smooth((t - to) / ease));
    /** 立ち姿の上に、敬礼・笑い・肩を組む・汗をぬぐう形を重ねる。i は men の番号（0 が伝令、最後が投手） */
    const dress = (w: Walker, i: number, t: number) => {
      const b = w.bones;
      if (!b || attack || style === 'BASIC') return;
      const arm = (hand: 'r' | 'l', [x, y, z, e]: readonly [number, number, number, number], k: number) => {
        const [sh, el, m] = hand === 'r' ? [b.rShoulderBone, b.rElbowBone, 1] : [b.lShoulderBone, b.lElbowBone, -1];
        sh.quaternion.slerp(armTo.setFromEuler(armEuler.set(x, y * m, z * m)), k);
        el.quaternion.slerp(armTo.setFromEuler(armEuler.set(e, 0, 0)), k);
      };
      const isPitcher = i === men.length - 1;
      if (style === 'SALUTE') {
        // 着いてすぐと、帰る前に、帽子のつばへ手を当てる
        const hello = i === 0 ? span(t, metSec - 0.35, metSec + 0.45, 0.16) : 0;
        const bye = span(t, nodSec + (i ? 0.55 : 0.35), leaveSec - 0.2, 0.16);
        const k = Math.max(hello, bye);
        arm('r', [-1.5, 0.25, 0.55, -2.15], k);
        b.spineBone.rotation.x *= 1 - k;
      } else if (style === 'LAUGH') {
        // 伝令がおどけて両腕を回し、みんながのけぞって笑う
        const talk = i === 0 ? span(t, metSec, nodSec - 0.3) : 0;
        if (talk) {
          const a = t * 9;
          arm('r', [-1.6 + 0.5 * Math.sin(a), 0, 0.7, -1.0], talk);
          arm('l', [-1.6 - 0.5 * Math.sin(a), 0, 0.7, -1.0], talk);
          b.pelvisBone.rotation.z = 0.12 * Math.sin(a) * talk;
        } else {
          const k = span(t, metSec + 0.7 + (i % 3) * 0.16, leaveSec - 0.1, 0.35);
          b.spineBone.rotation.x = THREE.MathUtils.lerp(b.spineBone.rotation.x, (i % 2 ? -0.24 : 0.42) + 0.05 * Math.sin(t * 19 + i), k);
          b.headBone.rotation.x = THREE.MathUtils.lerp(b.headBone.rotation.x, i % 2 ? -0.36 : 0.12, k);
          if (i % 2) arm('r', [-0.75, -0.75, 0.1, -1.5], k);
        }
      } else if (style === 'SHOULDERS') {
        // 肩を組んで頭を寄せ、最後にそろって腰を落として声を出す
        const k = span(t, metSec - 0.2, leaveSec - 0.15, 0.4);
        const shout = Math.sin(Math.PI * THREE.MathUtils.clamp((t - nodSec - 0.35) / 0.55, 0, 1));
        arm('r', [-0.85, 0, 1.25, -0.2], k);
        arm('l', [-0.85, 0, 1.25, -0.2], k);
        b.spineBone.rotation.x = THREE.MathUtils.lerp(b.spineBone.rotation.x, 0.34 - 0.2 * shout, k);
        b.headBone.rotation.x = THREE.MathUtils.lerp(b.headBone.rotation.x, 0.16 - 0.4 * shout, k);
      } else if (style === 'SWEAT' && isPitcher) {
        // 帽子のひさしの下の汗を、右の前腕でぬぐう
        const k = span(t, metSec + 0.15, nodSec - 0.35, 0.3);
        arm('r', [-1.75, -0.65 + 0.28 * Math.sin((t - metSec) * 3.4), 0.2, -1.85], k);
        b.headBone.rotation.x = THREE.MathUtils.lerp(b.headBone.rotation.x, 0.06, k);
      } else if (style === 'SWEAT' && i === men.length - 2) {
        // 捕手は、投手の肩に手を置く
        arm('r', [-1.25, 0, 0.2, -0.25], span(t, metSec + 0.1, nodSec + 0.9, 0.35));
      }
    };
    const armTo = new THREE.Quaternion();
    const armEuler = new THREE.Euler();
    const shows = currentInPlayCameraStyle === 'TV_BROADCAST' || currentInPlayCameraStyle === 'DYNAMIC';
    /** 見せ方ごとの、マウンドの輪の撮り方 */
    const MOUND_VIEW: Partial<Record<MessengerStyle, CameraPlacement>> & { BASIC: CameraPlacement } = {
      BASIC: { pos: { x: side * 3.4, y: 3.1, z: mound.z + 8.2 }, lookAt: { x: mound.x, y: 1.05, z: mound.z }, fov: 34 },
      SALUTE: { pos: { x: side * 7.2, y: 1.6, z: mound.z + 3.4 }, lookAt: { x: mound.x, y: 1.3, z: mound.z + 0.2 }, fov: 22 },
      LAUGH: { pos: { x: side * 1.7, y: 1.95, z: mound.z + 8 }, lookAt: { x: mound.x, y: 1.2, z: mound.z }, fov: 20 },
      SHOULDERS: { pos: { x: side * 2.6, y: 3.9, z: mound.z + 5.6 }, lookAt: { x: mound.x, y: 1.1, z: mound.z }, fov: 29 },
      SWEAT: { pos: { x: -side * 6.6, y: 1.75, z: mound.z + 3.9 }, lookAt: { x: mound.x, y: 1.6, z: mound.z - 0.5 }, fov: 16 },
    };
    const clock = sceneClock(Math.min(3, playbackSpeed));
    let roared = attack;
    const loop = (now: number) => {
      const { t, dt } = clock(now);
      const talking = t > metSec - 0.1 && t < nodSec;
      // 守りの輪は、声を合わせてから散る
      if (!roared && t >= nodSec + 0.5) {
        roared = true;
        sfx.play('voice_roar', { gain: 0.8 });
      }
      men.forEach((w, i) => {
        const s = t < leaveSec ? travel(pathOf(w), w.mps, t - w.go) : travel(pathOf(w).reverse(), i === 0 ? guestMps : backMps, t - leaveSec);
        w.group.position.set(s.x, groundAt(s.x, s.z), s.z);
        // 守備位置に戻った選手は、本塁を向く
        const look = !attack && i > 0 && t > leaveSec + 1 ? { x: 0, z: 0 } : w.look;
        const want = s.v > 0.3 ? Math.atan2(s.dx, s.dz) : Math.atan2(look.x - s.x, look.z - s.z);
        const cur = w.group.rotation.y;
        w.group.rotation.y = cur + Math.atan2(Math.sin(want - cur), Math.cos(want - cur)) * (1 - Math.exp(-dt * 10));
        w.cycle += calcHumanRunCadenceRadPerSec(s.v) * dt;
        w.move({ v: s.v, cycle: w.cycle, dt, nod: i === 0 || style === 'SHOULDERS' || style === 'LAUGH' ? 0 : nodAt(t - (i % 3) * 0.07), talking: talking && i === 0, t });
        dress(w, i, t);
      });
      if (shows) {
        // 初めはベンチから飛び出すところ、そのあと輪（打者）のほうへ切り替える
        const mid = { x: (meet.x + goal.x) / 2, z: (meet.z + goal.z) / 2 };
        const near = t < benchSec
          ? { pos: { x: benchCam.x, y: 1.9, z: benchCam.z }, lookAt: { x: door.x + (men[0].group.position.x - door.x) * 0.45, y: 1.05, z: door.z + (men[0].group.position.z - door.z) * 0.45 }, fov: 32 }
          : attack
          ? { pos: { x: mid.x - side * 1.4, y: 1.75, z: mid.z - 6.2 }, lookAt: { x: mid.x + (men[1].group.position.x - mid.x) * 0.75, y: 1, z: mid.z }, fov: 34 }
          : MOUND_VIEW[style === 'SWEAT' && t > nodSec - 0.3 ? 'BASIC' : style] ?? MOUND_VIEW.BASIC;
        placeCamera(near);
        camera.updateProjectionMatrix();
      }
      if (t < totalSec) {
        currentTweenId = requestAnimationFrame(loop);
        return;
      }
      currentTweenId = null;
      closeScene();
      onComplete();
    };
    currentTweenId = requestAnimationFrame(loop);
  }

  /** 選手交代の場面。ベンチから出て、入れ替わるところを見せる。見た目だけで、試合の計算には関わらない */
  function playSubstitution(p: SubScene, isBottom: boolean, onComplete: () => void) {
    subSkipped = false;
    const { kind } = p;
    const attack = kind === 'PINCH_HIT' || kind === 'PINCH_RUN';
    openScene(() => {
      if (!attack) standCatcher();
      if (kind === 'PINCH_RUN') batter.group.visible = false;
    });
    const side = attack === isBottom ? 1 : -1;
    const dug = dugoutOf(currentStadiumSpec, side);
    const door = dug ? lineToField(side, dug.gateS, dug.wall - 0.9) : benchEyePosition(currentStadiumSpec, side);
    const inside = dug ? lineToField(side, dug.gateS, dug.wall + 1.5) : door;
    const mound = { x: 0.12, z: -MOUND_DISTANCE };
    const toDoor = Math.hypot(door.x, door.z) || 1;
    const posAt = (role: string | undefined): { x: number; z: number } => {
      if (role === 'P') return mound;
      const f = fielders.find((v) => v.role === role);
      return f ? { x: f.initialPos.x, z: f.initialPos.z } : { x: 0.05, z: 1.22 };
    };
    const spot = kind === 'PITCHER' ? mound
      : kind === 'PINCH_HIT' ? { x: (door.x / toDoor) * 4.4, z: (door.z / toDoor) * 4.4 }
        : kind === 'PINCH_RUN' ? THROW_SPOTS[p.base ?? 1]
          : posAt(p.pos);
    const shots = planSubstitution(kind, { inside, door, spot: { x: spot.x, z: spot.z }, other: kind === 'SWAP' ? posAt(p.otherPos) : undefined }, p.brief);
    if (p.alone) for (const shot of shots) delete shot.out;

    // 出る人と退く人。どちらも、いまいる選手の体か、控えの体を借りる
    type Pose = { v: number; cycle: number; dt: number; nod: number; act: number | null; t: number };
    interface Actor { group: THREE.Group; cycle: number; move: (s: Pose) => void }
    const field = (group: THREE.Group, setMotion: (m: FielderMotionParams) => void, ball: (act: number | null) => boolean = () => false): Actor => ({
      group, cycle: 0,
      move: ({ v, cycle, dt, nod, act, t }) => setMotion(v > 0.3
        ? { mode: 'SPRINT', cycleRad: cycle, speedMps: v, dtSec: dt, hasBall: ball(act) }
        : { mode: 'RELAX', cycleRad: t * 1.9, dtSec: dt, nod, hasBall: ball(act) }),
    });
    const bat = (rig: AnimatedBatter3D, withBat: boolean): Actor => ({
      group: rig.group, cycle: 0,
      move: ({ v, cycle, dt, nod, act }) => rig.setRunnerMotion(kind === 'PINCH_RUN' && v <= 0.3 && act !== null && Math.abs(act) < 0.42
        ? { posture: 'CHEER', cheer: { kind: 'CLAP', t: act }, cycleRad: cycle, speedMps: 0, dtSec: dt }
        : { posture: v > 0.3 ? 'RUN' : 'STAND', cycleRad: cycle, speedMps: v, dtSec: dt, nod, bat: withBat }),
    });
    /** 投手の体で歩く */
    const moundMan = (ball?: (act: number | null) => boolean): Actor => {
      const pb = pitcher.rigBones!;
      const bones = { ...pb, legLens: { hipDrop: Math.max(0, -pb.rHipBone.position.y), thigh: 0.46, shin: 0.44, sole: 0.06 } };
      return field(pitcher.group, (m) => { applyFielderRigMotion(bones, m); pitcher.blendIntoFielding(m.dtSec ?? 0.016); }, ball);
    };
    const fielderOf = (role: string | undefined): Actor => {
      if (role === 'P') return moundMan();
      const f = fielders.find((v) => v.role === role);
      return f ? field(f.group, f.rig.setMotion) : field(inPlayCatcher.group, inPlayCatcher.setMotion);
    };
    const spare = (who: CheerMate): AnimatedFielder3D => {
      spareFielder ??= fielderAssetPool.createFielder('spare', who.jerseyNumber ?? 10);
      if (!spareFielder.group.parent) scene.add(spareFielder.group);
      spareFielder.setJersey(who.jerseyNumber ?? 10);
      spareFielder.setFace(who.face);
      return spareFielder;
    };
    let man: { in: Actor; out: Actor };
    if (kind === 'PITCHER') {
      const rig = spare(p.in);
      pitcher.setUniform({ face: p.out.face, jerseyNumber: p.out.jerseyNumber });
      man = {
        in: field(rig.group, rig.setMotion, (act) => act !== null && act >= 0),
        out: moundMan((act) => act === null || act < 0),
      };
    } else if (attack) {
      const old = cheerSquad.first();
      old.setUniform({ ...battingTeamStyle, ...p.out });
      const runner = kind === 'PINCH_RUN' ? baseRunners[`b${p.base ?? 1}`] : batter;
      man = { in: bat(runner, kind === 'PINCH_HIT'), out: bat(old, kind === 'PINCH_HIT') };
    } else if (kind === 'SWAP') {
      man = { in: fielderOf(p.pos), out: fielderOf(p.otherPos) };
    } else {
      const rig = spare(p.out);
      man = { in: fielderOf(p.pos), out: field(rig.group, rig.setMotion) };
    }
    gatesOpen = true;
    setDugoutGates(fieldGroup, 1);

    const benchCam = dug ? lineToField(side, dug.gateS - 5, dug.wall - 9) : { x: door.x * 0.5, z: door.z * 0.5 };
    /** 入れ替わる所を、本塁の側から見る。ベンチへ下がる選手がカメラに向かってこないよう、反対へ deg 度ずらす */
    const fromHome = (at: { x: number; z: number }, back: number, deg: number, fov: number): CameraPlacement => {
      const r = Math.hypot(at.x, at.z);
      const h = r < 4 ? { x: 0, z: -1 } : { x: -at.x / r, z: -at.z / r };
      const cross = h.x * (door.z - at.z) - h.z * (door.x - at.x);
      const a = (cross > 0 ? -1 : 1) * THREE.MathUtils.degToRad(deg);
      return {
        pos: { x: at.x + (h.x * Math.cos(a) - h.z * Math.sin(a)) * back, y: 1.8, z: at.z + (h.x * Math.sin(a) + h.z * Math.cos(a)) * back },
        lookAt: { x: at.x, y: 1, z: at.z }, fov,
      };
    };
    /** 上の得点表示と下の札の間に、選手が収まるように下げて引く */
    const clearCard = (c: CameraPlacement): CameraPlacement => {
      const [top, foot] = [0.12, p.footer ?? 0];
      if (!foot) return c;
      const dist = Math.hypot(c.pos.x - c.lookAt.x, c.pos.y - c.lookAt.y, c.pos.z - c.lookAt.z);
      const half = (Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * 0.72) / Math.max(0.35, 1 - foot - top);
      return { ...c, fov: THREE.MathUtils.radToDeg(Math.atan(half)) * 2, lookAt: { ...c.lookAt, y: c.lookAt.y - dist * half * (foot - top) } };
    };
    const cameraOf = (shot: SubShot, t: number): CameraPlacement => {
      if (shot.id === 'DUGOUT') {
        const g = man.in.group.position;
        return { pos: { x: benchCam.x, y: 1.7, z: benchCam.z }, lookAt: { x: door.x + (g.x - door.x) * 0.88, y: 1.05, z: door.z + (g.z - door.z) * 0.88 }, fov: 27 };
      }
      if (shot.id === 'FACE') return tensionShot('PITCHER', { pitcher: faceAt, batter: faceAt, runner: null, bats: 'R' }, t / shot.sec);
      if (kind === 'PITCHER') return { pos: { x: side * 3.2, y: 2.6, z: mound.z + 8.2 }, lookAt: { x: mound.x + side * 0.4, y: 1.15, z: mound.z }, fov: 23 };
      if (kind === 'PINCH_HIT') return { pos: { x: spot.x + (currentBatterHandedness === 'R' ? 4.4 : -4.4), y: 1.4, z: spot.z - 4.6 }, lookAt: { x: spot.x, y: 1.05, z: spot.z }, fov: 30 };
      if (kind === 'PINCH_RUN') return fromHome(spot, 8, 14, 28);
      return fromHome(shot.atOther ? posAt(p.otherPos) : spot, 9, 38, 28);
    };
    const groundAt = (x: number, z: number) => 0.02 + 0.23 * Math.max(0, 1 - Math.hypot(x - mound.x, z - mound.z) / 2.7);
    const faceAt = new THREE.Vector3();
    const shows = currentInPlayCameraStyle === 'TV_BROADCAST' || currentInPlayCameraStyle === 'DYNAMIC';
    const clock = sceneClock(subRate(playbackSpeed));
    let [at, shotStart] = [-1, 0];
    const loop = (now: number) => {
      const { t, dt } = clock(now);
      let first = false;
      if (at < 0 || t - shotStart >= shots[at].sec) {
        if (at >= 0) shotStart += shots[at].sec;
        at++;
        first = true;
      }
      const shot = shots[at];
      if (!shot || subSkipped) {
        currentTweenId = null;
        if (kind === 'PITCHER') pitcher.setUniform({ face: p.in.face, jerseyNumber: p.in.jerseyNumber });
        batter.group.visible = true;
        closeScene();
        onComplete();
        return;
      }
      const s = t - shotStart;
      const act = shot.actSec === undefined ? null : s - shot.actSec;
      if (shot.id === 'FACE') {
        if (first) {
          man.in.group.visible = false;
          pitcher.setUniform({ face: p.in.face, jerseyNumber: p.in.jerseyNumber });
          pitcher.group.visible = true;
          pitcher.group.position.set(0.12, 0.25, -MOUND_DISTANCE);
          pitcher.group.rotation.set(0, 0, 0);
          pitcher.setPhase(0);
          scene.updateMatrixWorld(true);
          (pitcher.rigBones?.headBone ?? pitcher.group).getWorldPosition(faceAt);
        }
      } else if (kind === 'PINCH_HIT' && shot.id === 'MEET') {
        // 打席の手前で、ひと振りする
        if (first) {
          man.out.group.visible = false;
          batter.group.position.set(spot.x, 0.02, spot.z);
          batter.group.rotation.set(0, 0, 0);
          batter.setHandedness(currentBatterHandedness);
        }
        batter.setPhase(Math.max(0, Math.min(1, (act ?? 0) / 1.05)));
      } else {
        for (const who of ['in', 'out'] as const) {
          const [actor, plan] = [man[who], shot[who]];
          actor.group.visible = kind === 'SWAP' || Boolean(plan) || (who === 'out' && kind !== 'PINCH_HIT' && kind !== 'FIELD');
          if (!plan) {
            // ベンチから出る間、退く選手はまだ元の所にいる
            if (first && who === 'out' && kind === 'PINCH_RUN') actor.group.position.set(spot.x, 0.02, spot.z);
            continue;
          }
          const w = travel(plan.path, plan.mps, s - plan.go);
          actor.group.position.set(w.x, groundAt(w.x, w.z), w.z);
          const other = man[who === 'in' ? 'out' : 'in'].group.position;
          // 立ち止まっている間は、入れ替わる相手を見る。守備位置に着いたら本塁を向く
          const look = kind === 'FIELD' || kind === 'SWAP' ? { x: 0, z: 0 } : other;
          const want = w.v > 0.3 ? Math.atan2(w.dx, w.dz) : Math.atan2(look.x - w.x, look.z - w.z);
          const cur = actor.group.rotation.y;
          actor.group.rotation.y = first ? want : cur + Math.atan2(Math.sin(want - cur), Math.cos(want - cur)) * (1 - Math.exp(-dt * 10));
          actor.cycle += calcHumanRunCadenceRadPerSec(w.v) * dt;
          const nod = act !== null && act > 0 && act < 0.6 ? 0.36 * Math.sin((act / 0.6) * Math.PI) ** 2 : 0;
          actor.move({ v: w.v, cycle: actor.cycle, dt: first ? 0.1 : dt, nod, act, t });
        }
      }
      if (shows) {
        placeCamera(clearCard(cameraOf(shot, s)));
        camera.updateProjectionMatrix();
      }
      currentTweenId = requestAnimationFrame(loop);
    };
    currentTweenId = requestAnimationFrame(loop);
  }

  /** 試合終了のあと、勝ったチームが喜ぶ場面。見た目だけで、試合の計算には関わらない */
  /** 優勝を決めた投手の寄りの長さ */
  const ROAR_SEC = 1.5;
  function playGameSet(kind: GameSetKind, mates: CheerMate[], isBottomTeam: boolean, onComplete: () => void) {
    openScene(() => {
      standCatcher();
      batter.group.visible = false;
      for (const r of Object.values(baseRunners)) r.group.visible = false;
    });
    gameSetSkipped = false;
    walking = true;
    const side = isBottomTeam ? 1 : -1;
    const rigs = new Map<string, { group: THREE.Group; set: (p: FielderMotionParams) => void; aim: (at: THREE.Vector3, w: number) => void }>();
    for (const f of fielders) rigs.set(f.role, { group: f.group, set: f.rig.setMotion, aim: f.rig.aimGlove });
    rigs.set('C', { group: inPlayCatcher.group, set: inPlayCatcher.setMotion, aim: inPlayCatcher.aimGlove });
    const pb = pitcher.rigBones;
    if (pb) {
      const rig = { ...pb, legLens: { hipDrop: Math.max(0, -pb.rHipBone.position.y), thigh: 0.46, shin: 0.44, sole: 0.06 } };
      rigs.set('P', { group: pitcher.group, set: (p) => { applyFielderRigMotion(rig, p); pitcher.blendIntoFielding(p.dtSec ?? 0.016); }, aim: (at, w) => aimGloveAt(rig, at, w) });
    }
    const INNER = ['C', '1B', '2B', '3B', 'SS'];
    const at = (g: THREE.Group) => ({ x: g.position.x, z: g.position.z });
    const inner = INNER.filter((id) => rigs.has(id)).map((id) => ({ id, from: at(rigs.get(id)!.group) }));
    const outer: GameSetMan[] = [];
    if (kind === 'GATHER') {
      for (const f of fielders) if (!INNER.includes(f.role)) outer.push({ id: f.role, from: at(f.group) });
      const dug = dugoutOf(currentStadiumSpec, side);
      const door = dug ? lineToField(side, dug.gateS, dug.wall - 0.9) : benchEyePosition(currentStadiumSpec, side);
      const inside = dug ? lineToField(side, dug.gateS, dug.wall + 1.5) : door;
      gatesOpen = true;
      setDugoutGates(fieldGroup, 1);
      mates.slice(0, GATHER_MATES).forEach((who, i) => {
        const rig = (gatherRigs[i] ??= fielderAssetPool.createFielder(`mate${i}`, who.jerseyNumber, who.face));
        if (!rig.group.parent) scene.add(rig.group);
        rig.setFace(who.face);
        rig.group.visible = true;
        // 扉から1列で続いて出てくる
        const back = Math.hypot(inside.x - door.x, inside.z - door.z) || 1;
        const from = { x: inside.x + ((inside.x - door.x) / back) * i * 0.2 + i * 0.35, z: inside.z - i * 0.5 };
        rig.group.position.set(from.x, 0.02, from.z);
        rigs.set(`mate${i}`, { group: rig.group, set: rig.setMotion, aim: rig.aimGlove });
        outer.push({ id: `mate${i}`, from, via: door });
      });
    }
    const plan = planGameSet(kind, at(pitcher.group), inner, outer);
    const mound = { x: 0.12, z: -MOUND_DISTANCE };
    const groundAt = (x: number, z: number) => 0.02 + 0.23 * Math.max(0, 1 - Math.hypot(x - mound.x, z - mound.z) / 2.7);
    const actors = [plan.pitcher, ...plan.men].flatMap((stop, k) => {
      const rig = rigs.get(stop.id);
      return rig ? [{ stop, rig, k, cycle: k * 1.1 }] : [];
    });
    const cam = new THREE.PerspectiveCamera(34, camera.aspect, 0.1, 1000);
    const clock = sceneClock(Math.min(3, wantedPlaybackSpeed));
    const glove = new THREE.Vector3();
    /** まだ鳴らしていない、手を合わせる時刻 */
    const claps = kind === 'TOUCH' ? [...plan.men.flatMap((m) => m.touchSec ?? []), plan.allSec] : [];
    const loop = (now: number) => {
      const tick = clock(now);
      const { dt } = tick;
      const t = gameSetSkipped ? plan.totalSec : tick.t;
      for (let i = claps.length - 1; i >= 0; i--) {
        if (t < claps[i]) continue;
        if (!gameSetSkipped) sfx.play('high_five');
        claps.splice(i, 1);
      }
      /** 投手がいまグラブを合わせている相手 */
      const partner = plan.men.find((m) => m.touchSec !== undefined && t < m.touchSec + 0.3);
      const pair = partner?.touchSec === undefined ? 0 : THREE.MathUtils.clamp(1 - (Math.abs(t - partner.touchSec) - 0.06) / 0.26, 0, 1);
      const all = kind === 'TOUCH' ? THREE.MathUtils.clamp((t - plan.allSec + 0.45) / 0.4, 0, 1) * THREE.MathUtils.clamp((plan.allSec + 1.1 - t) / 0.4, 0, 1) : 0;
      for (const a of actors) {
        const { stop, rig } = a;
        const s = walkAlong(stop, t);
        const moving = s.speed > 0.3;
        const isP = stop.id === 'P';
        const jumping = kind === 'GATHER' && !moving && t >= stop.arriveSec;
        const j = jumping ? jumpAt(t, a.k) : { air: 0, dip: 0 };
        rig.group.position.set(s.x, groundAt(s.x, s.z) + j.air * 0.27, s.z);
        const look = isP ? partner?.to ?? { x: plan.center.x, z: plan.center.z + 4 } : plan.center;
        const want = moving ? Math.atan2(s.dx, s.dz) : Math.atan2(look.x - s.x, look.z - s.z);
        const cur = rig.group.rotation.y;
        rig.group.rotation.y = cur + Math.atan2(Math.sin(want - cur), Math.cos(want - cur)) * (1 - Math.exp(-dt * 10));
        a.cycle += calcHumanRunCadenceRadPerSec(s.speed) * dt;
        const roaring = isP && kind === 'GATHER' && t < ROAR_SEC + 0.5;
        rig.set(moving ? { mode: 'SPRINT', cycleRad: a.cycle, speedMps: s.speed, dtSec: dt }
          : roaring ? { mode: 'FIST_BIG', actionP: t, dtSec: dt }
          : jumping ? { mode: 'JOY', actionP: j.dip, dtSec: dt }
            : { mode: 'RELAX', cycleRad: t * 1.9 + a.k, dtSec: dt });
        if (kind !== 'TOUCH' || moving) continue;
        if (all > 0) rig.aim(glove.set(plan.center.x + (s.x - plan.center.x) * 0.2, 1.98, plan.center.z + (s.z - plan.center.z) * 0.2), all);
        else if (pair > 0 && partner && (isP || stop === partner)) rig.aim(glove.set((plan.center.x + partner.to.x) / 2, 1.42, (plan.center.z + partner.to.z) / 2), pair);
      }
      if (kind === 'TOUCH') {
        cam.position.set(side * 3.3, 2.05, plan.center.z + 7 - Math.min(1.2, t * 0.16));
        cam.lookAt(plan.center.x, 1.62, plan.center.z);
        cam.fov = 34;
      } else if (t < ROAR_SEC) {
        // 決めた投手のおたけびを、低い所から見上げる
        cam.position.set(side * 2.2, 1.05, mound.z + 8.4 - t * 0.5);
        cam.lookAt(mound.x, 1.62, mound.z);
        cam.fov = 19;
      } else {
        cam.fov = 34;
        const u = Math.min(1, t / plan.allSec);
        const k = u * u * (3 - 2 * u);
        cam.position.set(side * (4.4 - k * 1.4), 2.9 - k * 0.7, mound.z + 14 - k * 3.6);
        cam.lookAt(mound.x, 2.05, mound.z);
      }
      cam.aspect = camera.aspect;
      cam.updateProjectionMatrix();
      // 置く場所が決まってから切り替える（先に切り替えると、1コマだけ地面の中が写る）
      if (currentInPlayCameraStyle !== 'SPECTATOR') freeCamera = cam;
      if (t < plan.totalSec) {
        currentTweenId = requestAnimationFrame(loop);
        return;
      }
      currentTweenId = null;
      if (freeCamera === cam) freeCamera = null;
      batter.group.visible = true;
      closeScene();
      onComplete();
    };
    currentTweenId = requestAnimationFrame(loop);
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
    divePos?: { x: number; z: number; y?: number };
    ballInterceptSec: number;
    interceptPos: THREE.Vector3;
    /** 投球画面から続けて再生するときの引き継ぎ（無ければ最初から打球画面で始める） */
    handover?: ImpactHandover;
    onComplete?: (meta?: { usedCrucialCamera: boolean }) => void;
    onRunProgress?: (state: LiveRunProgress) => void;
    onPlayResolved?: (outcome: PitchOutcome) => void;
    onScored?: (outcome: PitchOutcome) => void;
    cheer?: PitchAnimationOptions['cheer'];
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
    /** 打者より後ろへ飛んだファウル */
    const isBackFoul = isFoul && Math.abs(trk?.sprayAngleDeg ?? 0) > 100;
    const isError = inPlay === 'ERROR';
    /** 捕りそこねた球（失策）か、投手がはじいた強襲安打 */
    const isFumbleError = (isError || Boolean(trk?.deflected)) && !hasInfieldThrow;
    const isWildThrowError = isError && hasInfieldThrow;
    const isHR = sprintGoal === 'HR';
    /** 打球がフェンスの向こうへ出て、だれも拾わない（本塁打とエンタイトル二塁打） */
    const isGone = isHR || Boolean(trk?.groundRule);
    const is3B = sprintGoal === 'TRIPLE';
    const is2B = sprintGoal === 'DOUBLE';
    const throwScatter = trk?.throwScatter;
    /** こぼれ球・悪送球・捕手の後逸のあとの続き（エンジンが決めた時刻と位置） */
    const loose: LooseBall[] = isFoul ? [] : trk?.loose ?? [];
    /** 打っていない球を捕手が逸らしたプレー */
    const passed = loose.length > 0 && outcome.ballResult !== 'IN_PLAY';
    const noBat = Boolean(steal) || passed;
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
          const advance = isHR ? 4 : is3B ? 3 : is2B ? 2 : isFoul || (isOutOutcome && !isDoublePlay) || noBat ? 0 : 1;
          const list: RunnerMove[] = [
            { from: 0, to: isHR ? 4 : is3B ? 3 : is2B ? 2 : 1, out: isOutOutcome, ...batterLegs },
          ];
          for (const b of [1, 2, 3] as const) {
            if (!currentBaseRunners[`b${b}`]) continue;
            const legs = { ...defaultLegs, speed: runnerSpeed[b], early: trk?.earlyFrom?.includes(b), jump: b === 3 ? trk?.thirdJump : trk?.buntJump?.includes(b) ? 'BUNT' as const : b === 2 && trk?.secondLead ? 'LEAD' as const : b === 1 && trk?.firstLead ? 'LEAD1' as const : undefined };
            if (isDoublePlay && b === 1) list.push({ from: 1, to: 2, out: true, ...legs });
            else if (steal && steal.from === b) {
              list.push({ from: b, to: (b + 1) as 2 | 3 | 4, out: !steal.success, ...legs });
            } else {
              list.push({ from: b, to: Math.min(4, b + advance) as 1 | 2 | 3 | 4, out: false, ...legs });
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
    const starts = fielderStarts(trk?.buntRush);
    for (const f of fielders) initialPosMap[f.role] = starts[f.role].toArray();
    const primaryRole =
      primaryFielderRoleOverride ??
      (isBackFoul || (isFoul && interceptPos.z > 1.5 && Math.abs(interceptPos.x) < 13.5)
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
    if (noBat) {
      for (const [role, p] of Object.entries(initialPosMap)) {
        plans[role] = { role, action: role === 'C' ? 'FIELDING' : 'HOLD', targetPos: { x: p[0], y: p[1], z: p[2] }, speedMultiplier: 1 };
      }
    }
    const coverBase = (role: string, base: 1 | 2 | 3 | 4) => {
      const p = catchPosOf[base];
      plans[role] = { role, action: 'BASE_COVER', targetPos: { x: p.x, y: 0.02, z: p.z }, speedMultiplier: 1.0 };
    };
    if (passed) {
      coverBase('P', 4);
      coverBase('SS', 2);
      coverBase('3B', 3);
      coverBase('1B', 1);
    }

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
      /** 投げる人が球を手にした時刻（こぼれ球を拾ったとき） */
      gotAt?: number;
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

    const occupied = { b1: moves.some((m) => m.from === 1), b2: moves.some((m) => m.from === 2) };
    const forcedElsewhere = !isDoublePlay ? moves.find((m) => m.from !== 0 && m.out) : undefined;
    const is1BUnassisted =
      hasInfieldThrow && !isDoublePlay && !forcedElsewhere && !trk?.throwBase && primaryRole === '1B' &&
      (trk?.throwEndSec !== undefined
        ? trk.selfTouchLeaveSec !== undefined
        : Math.hypot(catchSpot.x - catchPosOf[1].x, catchSpot.z - catchPosOf[1].z) < 4.2);
    // 一塁手が捕ったとき、代わりに一塁へ入る人（判定と同じ決め方）
    const firstCover = trk?.firstCover ?? pickFirstBaseCover((r) => initialPosMap[r], attrsOf).role;

    if (steal?.from === 3) {
      // 飛び出した三塁走者。球を持った捕手が、三塁側へ出て待つ
      plans.C = { role: 'C', action: 'BASE_COVER', targetPos: { x: -0.75, y: 0.02, z: -0.35 }, speedMultiplier: 1 };
    } else if (steal) {
      const base = (steal.from + 1) as 2 | 3;
      const receiver = base === 2 ? 'SS' : '3B';
      coverBase(receiver, base);
      if (base === 2) plans['2B'] = { role: '2B', action: 'THROW_BACKUP', targetPos: { x: 3.2, y: 0.02, z: -(BASE_DIAG * 2 + 3) }, speedMultiplier: 0.9 };
      const { race } = steal;
      if (race) {
        addLeg('C', receiver, base, race.releaseSec, race.flightSec, v3(STEAL_THROW_FROM), new THREE.Vector3(THROW_SPOTS[base].x, STEAL_CATCH_Y, THROW_SPOTS[base].z), race.scatter);
        legs[0].touchSec = race.tagSec;
      }
    } else if (hasInfieldThrow && isDoublePlay && !trk?.relayThrow) {
      // 試合の記録が無い、確認用の併殺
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
      if (primaryRole === '1B') {
        legs[1].receiver = firstCover;
        coverBase(firstCover, 1);
      }
      else if (primaryRole !== 'P') {
        plans.P = { role: 'P', action: 'THROW_BACKUP', targetPos: { x: 2.2, y: 0.02, z: -14.4 }, speedMultiplier: 0.6 };
      }
    } else if (hasInfieldThrow && !is1BUnassisted) {
      const base = (forcedElsewhere?.to ?? trk?.throwBase ?? 1) as 1 | 2 | 3 | 4;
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
          receiver = firstCover;
          if (receiver === '2B') {
            coverBase('2B', 1);
            plans.P = { role: 'P', action: 'THROW_BACKUP', targetPos: { x: 12, y: 0.02, z: -13.5 }, speedMultiplier: 0.9 };
          } else {
            coverBase('P', 1);
          }
        }
      } else {
        receiver = base === 2 ? (primaryRole === 'SS' || (trk?.throwBase ? primaryRole === '3B' : catchSpot.x < 0) ? '2B' : 'SS') : base === 3 ? (primaryRole === '3B' ? 'SS' : '3B') : (primaryRole === 'C' ? 'P' : 'C');
        coverBase(receiver, base);
      }
      addLeg(primaryRole, receiver, base, t0, flight, throwOrigin, goal, base === 1 || trk?.throwBase ? throwScatter : undefined);
      // 触れなければならない走者なら、グラブを走者に当てるまでの分が要る。フォースなら塁を踏んだまま捕れば済む
      const cutAt = forcedElsewhere ?? (base > 1 && trk?.throwBase ? { from: base - 1, to: base } : undefined);
      if (cutAt && !isForceAt(cutAt, occupied)) legs[0].touchSec += 0.1;
      const relay = trk?.relayThrow;
      if (relay) {
        // 二塁や本塁で受けた野手が、一塁へ転送する
        const from = legs[0].goal.clone().setY(1.6);
        addLeg(relay.thrower, relay.receiver, 1, relay.releaseSec, relay.flightSec, from, catchPosOf[1], relay.scatter);
        coverBase(relay.receiver, 1);
        if (primaryRole !== '1B' && primaryRole !== 'P') plans.P = { role: 'P', action: 'THROW_BACKUP', targetPos: { x: 2.2, y: 0.02, z: -14.4 }, speedMultiplier: 0.6 };
      }
    } else if (trk?.doubledOff) {
      const { base, releaseSec, flightSec } = trk.doubledOff;
      const receiver = base === 1 ? (primaryRole === '1B' ? firstCover : '1B') : primaryRole === '3B' ? 'SS' : '3B';
      coverBase(receiver, base);
      addLeg(primaryRole, receiver, base, releaseSec, flightSec, throwOrigin, catchPosOf[base]);
    } else if (!isFoul && !isGone && !isError && !isFumbleError && !hasInfieldThrow && !passed) {
      const home = trk?.homeThrow;
      const isHit = !isOutOutcome;
      if (home || isHit) {
        const base: 2 | 3 | 4 = home ? home.base ?? 4 : is3B ? 3 : 2;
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
          rng: new Rng(`of-relay-fallback-${lookRng.seedKey}`),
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
        if (home || moves.some((m) => m.from === 0 && m.to === base)) legs[legs.length - 1].touchSec += 0.12;
      }
    }

    const lastLeg = legs[legs.length - 1] as ThrowLeg | undefined;
    const selfTouch = is1BUnassisted
      ? selfTouchFirst({ x: initialPosMap['1B'][0], z: initialPosMap['1B'][2] }, catchSpot, attrsOf('1B'))
      : undefined;
    const selfLeaveSec = selfTouch ? trk?.selfTouchLeaveSec ?? ballInterceptSec + selfTouch.leaveSec : Infinity;
    const unassistedTouchSec = selfTouch ? trk?.throwEndSec ?? ballInterceptSec + selfTouch.touchSec : Infinity;
    if (is1BUnassisted) {
      // 一塁手が自分で踏むと声をかけるので、投手は塁の手前で止まる
      plans.P = { role: 'P', action: 'THROW_BACKUP', targetPos: { x: 11, y: 0.02, z: -14.5 }, speedMultiplier: 0.8 };
    }
    const throwStartSec = legs[0]?.t0 ?? ballInterceptSec;
    const throwEndSec = steal?.from === 3 ? SQUEEZE_TAG_SEC : is1BUnassisted ? unassistedTouchSec : lastLeg?.touchSec ?? ballInterceptSec;
    const ballAtBase: Partial<Record<1 | 2 | 3 | 4, number>> = {};
    for (const l of legs) if (l.base !== null && !l.isWild) ballAtBase[l.base] = l.touchSec;
    if (is1BUnassisted) ballAtBase[1] = unassistedTouchSec;
    if (steal?.from === 3) ballAtBase[4] = SQUEEZE_TAG_SEC;

    // こぼれ球を拾ったあとの送球。はじめの送球とは別に続ける
    const mainLegs = [...legs];
    const looseAtBase: Partial<Record<1 | 2 | 3 | 4, number>> = {};
    if (loose[0]?.kind === 'WILD_THROW' && lastLeg) {
      const { x, y, z } = loose[0].from;
      lastLeg.goal.set(x, y, z);
    }
    for (const l of loose) {
      if (!l.next) continue;
      const { base, receiver, releaseSec, flightSec, scatter } = l.next;
      addLeg(l.chaser, receiver, base, releaseSec, flightSec, new THREE.Vector3(l.pickupPos.x, 1.7, l.pickupPos.z), v3(THROW_SPOTS[base]), scatter);
      const leg = legs[legs.length - 1];
      leg.gotAt = l.pickupSec;
      if (!leg.isWild) looseAtBase[base] = leg.touchSec;
    }
    const lastLoose = loose[loose.length - 1] as LooseBall | undefined;
    const looseEndSec = !lastLoose ? 0 : lastLoose.next ? lastLoose.next.releaseSec + lastLoose.next.flightSec : lastLoose.pickupSec + 0.5;

    // -----------------------------------------------------------------------
    // 4. 走者の時間割
    // -----------------------------------------------------------------------
    const batterProfile = buildBatterSprintProfile(runParams.speed, runParams.accel, runParams.reaction, runParams.bats);
    // 試合の判定に使った時刻のまま走る。時刻の無い確認用の再生だけ、記録上アウトなら送球より先に着かせない
    const batterIsOut = moves.some((m) => m.from === 0 && m.out);
    const naturalFirstSec = solveSprintTimeForDistance(batterProfile.effectiveFirstBaseDist, batterProfile);
    const firstBaseArrivalSec = trk?.firstBaseArrivalSec ??
      (batterIsOut && ballAtBase[1] !== undefined ? Math.max(naturalFirstSec, ballAtBase[1] + 0.08) : naturalFirstSec);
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
      isPitch: passed,
      headFirst: trk?.headSlide,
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
    if (!steal && (!passed || (batterMove.steps && !batterMove.out))) {
      runners.push({
        rig: batter, tl: planRunner(runCtx, batterMove), move: batterMove, cycleRad: 0, isBatter: true, puffAt: 0, hopIn: false,
      });
    }
    for (const m of moves) {
      if (m.from === 0) continue;
      const tl = steal && steal.from === m.from
        ? planStealRunner({ ...m, ...steal.race?.legs }, steal.race ?? { tagSec: SQUEEZE_TAG_SEC })
        : planRunner(steal ? { ...runCtx, isFoul: true } : runCtx, m);
      runners.push({ rig: baseRunners[`b${m.from}`], tl, move: m, cycleRad: m.from * 1.4, isBatter: false, puffAt: 0, hopIn: false });
    }
    if (isBackFoul && !isBunt && runners[0]?.isBatter) {
      // 後ろへのファウルでは走らない。振り抜いたまま見送る
      const stay = new RunnerTimeline().hold(60, { x: runParams.bats === 'L' ? 0.92 : -0.92, z: 0.18 }, 0, -1, 'BATTING');
      stay.arriveSec = 0;
      runners[0].tl = stay;
    }
    const batterTl = runners[0].tl;
    const scorers = runners.filter((r) => r.move.to === 4 && !r.move.out);
    const scoreOrder = [...scorers].sort((a, b) => a.tl.arriveSec - b.tl.arriveSec);
    const cheer: CheerPlan | undefined = scorers.length > 0 ? opts.cheer : undefined;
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

      if (role === 'C' && noBat) {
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
        /** 走り出すところ。外野手が一歩目を間違えると、定位置からずれる */
        let from = { x: start.x, z: start.z };
        /** 走り出す時刻 */
        let leadSec = profile.tReact;
        if (!isFoul && !isGone && trk?.diveFielderRole === role && trk.diveSec !== undefined && trk.divePos) {
          // 飛びついて捕れず、起き上がって自分で追いかける
          const miss = clampFieldPositionToWalls(trk.divePos.x, trk.divePos.z, currentStadiumSpec, FIELDER_CLEARANCE_CATCH_M);
          hold(Math.min(leadSec, trk.diveSec * 0.4), from);
          tl.run(linePath(from, miss), go, 'THROUGH', trk.diveSec);
          const down = tl.brakeAt(trk.diveSec - 0.002, 0.28);
          hold(Math.max(0.1, trk.diveSec + 0.75 - tl.endSec), down);
          tl.run(linePath(down, catchSpot), go, 'THROUGH', Math.max(tl.endSec + 0.3, ballInterceptSec));
          hold(60, tl.brakeAt(Math.max(tl.endSec, ballInterceptSec) - 0.002, 0.7));
          return tl;
        }
        const chase = isFoul || isGone ? undefined : trk?.chase;
        if (chase) {
          hold(profile.tReact, from);
          leadSec += chase.delaySec;
          if (Math.abs(chase.falseM) > 0.3) {
            // 打球を読み違えて、逆へ踏み出してから止まる
            const len = Math.hypot(from.x, from.z) || 1;
            const wrong = { x: from.x - (from.x / len) * chase.falseM, z: from.z - (from.z / len) * chase.falseM };
            tl.run(linePath(from, wrong), go, 'STOP', leadSec);
            from = wrong;
            leadSec = tl.endSec;
          } else {
            hold(chase.delaySec, from);
          }
        }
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
        if (isGone) {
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
        const setArrive = leadSec + (setPath.length > 0.05 ? planSprint(setPath.length, go, 'STOP').arriveSec : 0);
        const slack = ballInterceptSec - setArrive;
        if (catchY > 2.15 && !isFoul) primaryStyle = 'JUMP';
        if (setPath.length < 0.05) {
          hold(60, from);
          return tl;
        }
        // 弾んだ球へは、先回りして待たずに、走りながら追いつく（まわり込んだぶん遅れる）
        const runsDown = Boolean(chase) && !isAerial && slack < 1.2 && dist > 6;
        if (slack >= 0.12 && !runsDown) {
          if (!chase) hold(profile.tReact, from);
          tl.run(setPath, go, 'STOP');
          hold(60, body);
          return tl;
        }
        // 追いつくのがやっと：走りながら捕るか、飛びつく
        const needSec = leadSec + planSprint(Math.max(0.1, dist - 0.45), go, 'THROUGH').arriveSec;
        // 判定は「追いつける最も早い地点」で捕るため、余裕の無さだけでは決めない。
        // 体の正面から大きく横へ外れた打球（外野では長い距離を走った打球）に限って飛びつく
        const inLen = Math.hypot(from.x, from.z) || 1;
        const lateral = Math.abs(ux * (-from.z / inLen) + uz * (from.x / inLen));
        const isOutfielder = role === 'LF' || role === 'CF' || role === 'RF';
        const stretched = isBunt ? false : isOutfielder ? isAerial && dist > 13 : dist > 4.6 && lateral > 0.72;
        const wantsDive = primaryStyle !== 'JUMP' && catchY < 1.5 && !isFoul &&
          (trk?.dived ?? (stretched && needSec > ballInterceptSec + 0.02));
        const reach = wantsDive ? 0.95 : 0.4;
        if (wantsDive) primaryStyle = 'DIVE';
        else if (primaryStyle !== 'JUMP') primaryStyle = 'RUNNING';
        const stop = { x: catchSpot.x - ux * Math.min(reach, dist * 0.8), z: catchSpot.z - uz * Math.min(reach, dist * 0.8) };
        const path = linePath(from, stop);
        if (path.length < 0.05) {
          hold(60, from);
          return tl;
        }
        if (!chase) hold(Math.min(profile.tReact, ballInterceptSec * 0.4), from);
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
      const recv = mainLegs.find((l) => l.receiver === role);
      // 投手は投げ終わりの体勢から立ち直ってから動く
      const react = coverReactSec(role, profile.tReact);
      const diveSec = plan.action === 'INTERCEPT_ATTEMPT' ? trk?.diveSec : undefined;
      hold(diveSec === undefined ? react : Math.min(react, diveSec * 0.4), from);
      if (plan.action === 'INTERCEPT_ATTEMPT') {
        // 抜けていく打球へ飛びつくが届かない
        const tl2 = tl.run(path, go, 'THROUGH', diveSec);
        const p = tl2.brakeAt(tl2.arriveSec - 0.002, 0.3);
        hold(60, p);
        return tl;
      }
      if (path.length > 0.1) {
        const natural = tl.endSec + planSprint(path.length, go, 'STOP').arriveSec;
        // 送球を受ける人は、できるだけ球より先に塁へ入る（常識外れの速さにはしない）
        const deadline = recv ? recv.t1 - COVER_SET_SEC : Infinity;
        const fastest = tl.endSec + (natural - tl.endSec) / COVER_HURRY;
        tl.run(path, go, 'STOP', natural > deadline ? Math.max(fastest, deadline) : natural);
      }
      if (recv) {
        // 送球が横へ逸れたら、届く範囲を超える分だけ足を運ぶ
        const sx = recv.goal.x - recv.idealGoal.x;
        const sz = recv.goal.z - recv.idealGoal.z;
        const side = Math.hypot(sx, sz);
        // 一塁では、塁を踏んだまま体を伸ばして捕る（stretches）
        const reachable = recv.base === 1 && !recv.isWild && recv.vertM <= 0.75 ? Infinity : 0.62;
        if (side > reachable && tl.endSec < recv.t1 - 0.12) {
          const readAt = recv.t0 + (recv.t1 - recv.t0) * 0.25;
          // 本塁のタッチプレーでは、逸れた送球を捕りに塁を離れ、戻って触れる
          const tagsHome = recv.base === 4 && tagRunnerOf(recv) !== undefined;
          if (readAt > tl.endSec) hold(readAt - tl.endSec, goal);
          // 塁に入っている人は、足を塁に残せる範囲までしか動かない
          const shift = recv.isWild ? Math.min(side, 2.0) - reachable : Math.min(side - reachable, recv.base === null ? 9 : tagsHome ? Math.max(0.55, (recv.t1 - readAt) * 3.6) : 0.55);
          const k = shift / side;
          const to = { x: goal.x + sx * k, z: goal.z + sz * k };
          const p = linePath(goal, to);
          tl.run(p, { ...go, tau: 0.28 }, 'STOP', Math.max(recv.t1 - 0.03, tl.endSec + 0.25));
          if (!recv.isWild && recv.base !== null) {
            hold(0.2, to);
            tl.jog(linePath(to, goal), tagsHome ? 4.6 : 3.2);
          } else {
            hold(60, to);
          }
        }
      }
      const at = tl.sample(tl.endSec);
      hold(60, { x: at.x, z: at.z });
      return tl;
    };

    /** 一塁手が捕ったあと、球を持ったまま一塁へ走って踏む */
    const stepOnFirst = (role: string, tl: RunnerTimeline) => {
      if (!is1BUnassisted || role !== '1B') return tl;
      const from = tl.cutAt(selfLeaveSec);
      const bag = { x: catchPosOf[1].x, z: catchPosOf[1].z };
      const path = linePath(from, bag);
      if (path.length > 0.1) {
        tl.run(path, { ...buildFielderMoveProfile(attrsOf(role), 0.95, true), tReact: 0 }, 'STOP', unassistedTouchSec);
      }
      return tl.hold(60, bag, -bag.x, -bag.z, 'STAND');
    };

    /** こぼれ球を追う・塁に入り直す動きを、もとの時間割の途中からつなぐ */
    const chaseLoose = (role: string, tl: RunnerTimeline) => {
      const jobs: Array<{ at: number; to: { x: number; z: number }; by: number; must: boolean }> = [];
      for (const l of loose) {
        if (l.chaser === role) jobs.push({ at: l.chaseSec, to: l.pickupPos, by: l.pickupSec - 0.12, must: true });
        else if (l.next?.receiver === role) {
          jobs.push({ at: l.startSec + 0.35, to: THROW_SPOTS[l.next.base], by: l.next.releaseSec + l.next.flightSec - 0.1, must: false });
        }
      }
      jobs.sort((a, b) => a.at - b.at);
      const go = { ...buildEffectiveFielderProfile(attrsOf(role), role, false), tReact: 0 };
      for (const j of jobs) {
        const cur = tl.sample(j.at);
        const dist = Math.hypot(j.to.x - cur.x, j.to.z - cur.z);
        if (dist < 0.3 && cur.speedMps < 0.4) continue;
        const toward = dist > 0.01 ? (cur.dirX * (j.to.x - cur.x) + cur.dirZ * (j.to.z - cur.z)) / dist : 0;
        const running = cur.speedMps > 0.4 && toward > 0.6;
        const from = running || cur.speedMps <= 0.4 ? tl.cutAt(j.at) : tl.brakeAt(j.at, 0.22);
        const path = linePath(from, j.to);
        const v0 = running ? cur.speedMps * toward : 0;
        const natural = tl.endSec + planSprint(path.length, go, 'STOP', undefined, v0).arriveSec;
        if (path.length > 0.1) {
          tl.run(path, go, 'STOP', j.must ? Math.max(tl.endSec + 0.25, Math.min(j.by, Math.max(natural, j.by - 1.2))) : natural > j.by ? Math.max(j.by, tl.endSec + (natural - tl.endSec) / 1.18) : natural, v0);
        }
        tl.hold(60, j.to, -j.to.x, -j.to.z || 1, 'STAND');
      }
      return tl;
    };

    // 逸れた球には、追う人のほかにもう1人、塁を空けなくてよい野手が寄っていく
    for (const l of loose) {
      if (l.kind !== 'WILD_THROW' && l.kind !== 'DROP') continue;
      const helper = Object.entries(plans)
        .filter(([role, p]) => role !== l.chaser && role !== 'C' && p.action !== 'BASE_COVER' && p.action !== 'FIELDING' && !legs.some((g) => g.receiver === role || g.thrower === role))
        .map(([role, p]) => ({ role, p, d: Math.hypot(p.targetPos.x - l.pickupPos.x, p.targetPos.z - l.pickupPos.z) }))
        .sort((a, b) => a.d - b.d)[0];
      if (!helper) break;
      const { p } = helper;
      p.targetPos = { x: p.targetPos.x + (l.pickupPos.x - p.targetPos.x) * 0.7, y: 0.02, z: p.targetPos.z + (l.pickupPos.z - p.targetPos.z) * 0.7 };
      break;
    }

    const tracks: FielderTrack[] = [];
    const addTrack = (
      role: string, group: THREE.Group, setMotion: FielderTrack['setMotion'], aimGlove: FielderTrack['aimGlove'], rig: AnimatedFielder3D | null, start: THREE.Vector3,
    ) => {
      const plan = plans[role] ?? {
        role, action: 'HOLD' as const, targetPos: { x: start.x, y: start.y, z: start.z }, speedMultiplier: 1.0,
      };
      tracks.push({
        role, group, setMotion, aimGlove, rig, plan, tl: chaseLoose(role, stepOnFirst(role, buildFielderTimeline(role, plan, start))), cycleRad: tracks.length * 0.85,
        clearanceM: plan.action === 'FIELDING' ? FIELDER_CLEARANCE_CATCH_M : FIELDER_CLEARANCE_BACKUP_M,
      });
    };
    for (const f of fielders) addTrack(f.role, f.group, (p) => f.rig.setMotion(p), f.rig.aimGlove, f.rig, starts[f.role]);
    addTrack('C', inPlayCatcher.group, (p) => inPlayCatcher.setMotion(p), inPlayCatcher.aimGlove, inPlayCatcher, new THREE.Vector3(0.05, 0.02, 1.22));
    let pitcherFielding = false;
    /** 投げ終わりに踏み出した位置から守りにつく。そこから歩いて（走って）本来の位置へ合流する */
    let landing = { x: 0, z: 0, at: 0, sec: 1 };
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
    const useCrucialCam = legs[0]?.base !== 4 && shouldTriggerFirstBaseCrucialCamera({
      inPlayOutcome: inPlay, hasInfieldThrow, isDoublePlay, isFinalOut, closePlayMarginSec,
    });
    const broadcastRigs = computeBroadcastRigPositions(currentStadiumSpec, BASE_DIAG);
    const broadcastCtrl = createBroadcastCameraController();
    // 打った直後は投球画面のまま、振り抜きと走り出しを見せてから切り替える
    const cutsBetweenCams = currentInPlayCameraStyle === 'TV_BROADCAST' || currentInPlayCameraStyle === 'DYNAMIC';
    // 後ろへのファウルは、投球の画のまま、遠ざかる球を見上げて追う（切り替えると、前へ飛んだように見える）
    const staysOnPitch = isBackFoul && Boolean(handover) && cutsBetweenCams;
    const cutSec = !handover || !cutsBetweenCams
      ? 0
      : staysOnPitch ? Infinity
      : noBat
        ? passed ? 0.3 : 0.12
        : isBunt || (trk?.exitVelocityKmh ?? 120) < 75
          ? 0.05
          : currentInPlayCameraStyle === 'DYNAMIC'
            ? 0.22
            : 0.34;
    /** 走者が還る内野の打球で、一塁の判定がつく時刻。本塁や得点の表示へ移る前に、ここまで見せる */
    const firstSec =
      scorers.length === 0 || isHR || noBat || isFoul || isAerial || forcedElsewhere || legs.some((l) => l.base === 4) ||
      !/^(P|C|[123]B|SS)$/.test(primaryRole) ||
      (batterMove.to !== 1 && !(inPlay === '1B' && batterMove.steps?.length))
        ? null
        : batterMove.out
          ? ballAtBase[1] ?? null
          : batterMove.to !== 1
            ? firstBaseArrivalSec // 一塁に生きたあと、こぼれた球で先へ進む
            : Math.max(batterTl.arriveSec, Math.min(looseAtBase[1] ?? ballAtBase[1] ?? 0, batterTl.arriveSec + 1));
    // 走者が還ってくる場面は、送球が落ち着いたあと（または本塁のクロスプレー）で本塁寄りの画に切り替える
    const homeThrowLeg = legs.find((l) => l.base === 4);
    const wantsHomeShot =
      cutsBetweenCams && !isHR && !isFoul &&
      (homeThrowLeg !== undefined || (scorers.length > 0 && lastScoreSec > throwStartSec + 1.6));
    const homeShotFrom = !wantsHomeShot || (firstSec !== null && lastScoreSec < firstSec + FIRST_CALL_SEC)
      ? Infinity
      : homeThrowLeg
        ? Math.max(ballInterceptSec + 0.4, Math.min(homeThrowLeg.t1, ...runners.filter((r) => r.move.to === 4 && r.tl.arriveSec > homeThrowLeg.t0).map((r) => r.tl.arriveSec)) - 1.9)
        : Math.max(
            throwStartSec + 1.0, (firstSec ?? -Infinity) + FIRST_CALL_SEC,
            Math.min(...scorers.map((r) => r.tl.arriveSec).filter((t) => t > throwStartSec + 1.6)) - 2.8,
          );
    const tagUpShown = cutsBetweenCams && isAerial && !isFoul && legs.length === 0 && scorers.length === 0
      ? [...runners].filter((r) => !r.isBatter && r.move.to > r.move.from).sort((a, b) => b.move.to - a.move.to)[0]
      : undefined;
    /** 本塁打が入ったのを見届けて、野手が力を抜く時刻 */
    const hrSeenSec = isHR ? sim.firstImpactTimeSec + 1.5 : Infinity;

    let resolveSec: number;
    /** 外野からの返球で、二塁でアウトになった（一塁走者の封殺か、二塁打を狙った打者） */
    const cutAtSecond = !hasInfieldThrow && !steal && !homeThrowLeg && moves.some((m) => m.out && m.to === 2);
    if (steal) resolveSec = throwEndSec + 0.22;
    else if (cutAtSecond) resolveSec = Math.max(throwEndSec + 0.18, scorers.length > 0 ? lastScoreSec + 0.3 : 0);
    else if (passed && scorers.length === 0) resolveSec = Math.max(...runners.map((r) => r.tl.arriveSec)) + 0.15;
    else if (isBackFoul) resolveSec = 0.28; // 前へ飛んだと思わせないよう、すぐに「ファウル」を出す
    else if (isFoul) resolveSec = Math.min(sim.firstImpactTimeSec + 0.14, 2.05);
    else if (isHR) resolveSec = Math.max(1.55, sim.firstImpactTimeSec + 0.08);
    else if (homeThrowLeg && !homeThrowLeg.isWild) resolveSec = Math.max(lastScoreSec, homeThrowLeg.touchSec, ...runners.filter((r) => r.move.to === 4).map((r) => r.tl.arriveSec)) + 0.3;
    else if (scorers.length > 0) resolveSec = Math.max(lastScoreSec, homeThrowLeg?.touchSec ?? 0) + 0.3;
    else if (trk?.homeThrow?.base && !(isAerial && !runners.some((r) => !r.isBatter && r.move.out))) resolveSec = Math.max(throwEndSec, ...runners.filter((r) => r.move.to === trk.homeThrow!.base).map((r) => r.tl.arriveSec)) + 0.18;
    else if (trk?.doubledOff) resolveSec = throwEndSec + 0.18;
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

    if (firstSec !== null) resolveSec = Math.max(resolveSec, firstSec + 0.14);

    /** 走者が全員還って、点が入る時刻 */
    const scoreSec = scorers.length === 0 ? Infinity : isHR ? batterTl.arriveSec + 0.05 : resolveSec;
    /** 得点の表示を出す時刻。一塁の「セーフ」「アウト」が消えてから出す */
    const scoreCallSec = firstSec === null ? scoreSec : scoreSec + FIRST_CALL_SEC;
    const lastRunnerSec = Math.max(0, ...runners.filter((r) => r.move.to !== r.move.from && !isHR && !isFoul).map((r) => r.tl.arriveSec));
    const actionSec = isHR
      ? batterTl.arriveSec
      : isFoul
        ? Math.max(resolveSec + 0.2, Math.min(ballInterceptSec, 4.2), sim.firstImpactTimeSec) // 落ちる所まで見せる
        : Math.max(
            resolveSec, isAerial && !homeThrowLeg ? ballInterceptSec + 0.4 : 0, lastRunnerSec,
            // 走者が全員止まったあとの返球は、最後まで待たない
            Math.min(throwEndSec, Math.max(lastRunnerSec, throwStartSec) + 1.6),
            looseEndSec,
          );
    /** 本塁を踏んだ走者が、勢いを落として向きを変える時刻（走者の時計） */
    const joinSecOf = (r: RunnerActor) => r.tl.arriveSec + (isHR ? 0.05 : r.tl.slideStartSec < Infinity ? 0.6 : 0.45);
    // サヨナラのほかは、還った順に次の打者とハイタッチする
    const greetings = cheer && cheer.style !== 'WALKOFF'
      ? (isHR ? planHomerunWelcome : planGreetings.bind(null, cheer.style))(scoreOrder.map((r) => ({ from: r.tl.sample(joinSecOf(r)), at: joinSecOf(r) })))
      : [];
    /** 本塁打で、走者が1人ずつ還ってくるところ */
    const homeVisits = !isHR ? [] : scoreOrder.map((r, i) => {
      // 先に還る走者は短く、最後の打者はゆっくり見せる
      const isLast = i === scoreOrder.length - 1;
      const g = greetings[i];
      return { from: r.tl.arriveSec - (isLast ? 2.8 : 1.3), greetFrom: isLast && g ? (g.greetSec ?? g.clapSec) - 0.95 : null, to: (g?.clapSec ?? r.tl.arriveSec) + 0.6 };
    });
    /** 攻撃側のベンチの前で沸く仲間 */
    const benchParty = ((): (BenchParty & { eye: THREE.Vector3; mid: THREE.Vector3 }) | null => {
      const side = cheer?.bench;
      const dug = isHR && side ? dugoutOf(currentStadiumSpec, side) : null;
      if (!dug || !side || cheer?.style !== 'HR') return null;
      const at = (s: number, off: number) => lineToField(side, s, dug.wallAt(s) - off);
      const [mid, eye, near, far] = [at(dug.gateS - 3, 1.2), at(dug.gateS - 6, 11), at(dug.gateS - 3, 0), at(dug.gateS - 3, 1)];
      return {
        spots: [0, 1, 2, 3, 4].map((i) => at(dug.gateS - 1.1 - i * 0.95, 1.1 + (i % 2) * 0.55)),
        back: { x: (near.x - far.x) * 0.5, z: (near.z - far.z) * 0.5 }, look: { x: 0, z: -14 },
        at: sim.firstImpactTimeSec, until: batterTl.arriveSec + 60,
        eye: new THREE.Vector3(eye.x, 1.65, eye.z), mid: new THREE.Vector3(mid.x, 0, mid.z),
      };
    })();
    /** いま本塁へ還ってくる（いなければ次に還る）走者の番号 */
    const visitAt = (t: number) => Math.max(0, homeVisits.findIndex((v, i) => t < v.to || i === homeVisits.length - 1));
    const tvPlay: TvPlay = {
      isFoul, foulFly: trk?.foulFly, isHR, infield: hasInfieldThrow || noBat || primaryRole === 'P' || primaryRole === 'C',
      caughtFly: isAerial,
      batterSafe: !noBat && !batterMove.out && !isFumbleError,
      interceptSec: noBat ? 0 : ballInterceptSec,
      throwSec: legs.length > 0 ? { from: legs[0].t0, to: legs[legs.length - 1].t1 } : null,
      homeThrow: homeThrowLeg && !homeThrowLeg.isWild ? { t0: homeThrowLeg.t0, t1: homeThrowLeg.t1 } : null,
      relaySec: homeThrowLeg && trk?.relayThrow ? trk.relayThrow.releaseSec : undefined,
      scoreSecs: scoreOrder.map((r) => r.tl.arriveSec),
      batterStopSec: batterTl.arriveSec, settledSec: Math.max(lastRunnerSec, looseEndSec), resolveSec,
      hrLandSec: sim.firstImpactTimeSec, hrLandPos: sim.firstImpactPos, homeVisits, hasBench: benchParty !== null,
      batterBase: batterMove.to, firstSec, throwsToFirst: hasInfieldThrow && legs.some((l) => l.base === 1),
      cheer: !cheer ? null : cheer.style === 'PLAIN' || cheer.style === 'WALKOFF' ? cheer.style : 'LEAD',
    };
    const tvCuts = planTvCuts(tvPlay);
    const tvCams = tvCamsHere();
    let tvCutNow = -1;
    let tvLow = tvCams.low[0];
    const totalSec = Math.max(
      actionSec + (isFoul ? 1.0 : 1.75), cheer ? scoreSec + CHEER_SEC[cheer.style] : 0, ...greetings.map((g) => g.clapSec + (isHR ? 1.8 : 1.3)),
      // 最後のカットを、短いまま終わらせない
      currentInPlayCameraStyle === 'TV_BROADCAST' && tvCuts.length > 1 ? tvCuts[tvCuts.length - 1].from + 1.4 : 0,
    );
    if (cheer) cheerSquad.start(cheer, battingTeamStyle, greetings, scoreSec, benchParty ?? undefined);
    else cheerSquad.hide();

    // -----------------------------------------------------------------------
    // 7. 審判
    // -----------------------------------------------------------------------
    interface UmpCall { at: number; who: number; pose: UmpirePose; done: boolean }
    const calls: UmpCall[] = [];
    /** 0=球審, 1〜3=塁審 */
    const call = (at: number, who: number, pose: UmpirePose) => calls.push({ at, who, pose, done: false });
    const umpAt = (base: number) => (base === 4 ? 0 : base);
    if (isFoul) {
      const beyondBase = !isBackFoul && interceptPos.z < -14;
      call(resolveSec, beyondBase ? (interceptPos.x > 0 ? 1 : 3) : 0, 'FOUL');
    } else if (isHR) {
      call(resolveSec, 2, 'HOMERUN');
    } else if (isAerial) {
      const who = interceptPos.z > -12 ? 0 : interceptPos.x > 14 ? 1 : interceptPos.x < -14 ? 3 : 2;
      call(ballInterceptSec + 0.28, who, 'OUT');
    }
    if ((passed || steal) && (outcome.ballResult === 'CALLED_STRIKE' || outcome.ballResult === 'SWINGING_STRIKE')) call(0.25, 0, 'STRIKE');
    if (!isFoul && !isHR && !isAerial && !noBat && Math.abs(trk?.sprayAngleDeg ?? 0) > 38) {
      call(Math.max(0.5, sim.firstImpactTimeSec + 0.1), (trk?.sprayAngleDeg ?? 0) > 0 ? 1 : 3, 'FAIR');
    }
    for (const r of runners) {
      if (isAerial && r.isBatter) continue;
      if (isFoul || isHR || (r.move.to === r.move.from && !r.move.out)) continue;
      const ball = looseAtBase[r.move.to as 1 | 2 | 3 | 4] ?? ballAtBase[r.move.to as 1 | 2 | 3 | 4];
      if (r.move.out) call(Math.max(ball ?? 0, 0) + 0.2, umpAt(r.move.to), 'OUT');
      else if (ball !== undefined && Math.abs(ball - r.tl.arriveSec) < 1.4) {
        call(Math.max(ball, r.tl.arriveSec) + 0.16, umpAt(r.move.to), 'SAFE');
      } else if (r.isBatter && firstSec !== null) call(firstSec + 0.16, 1, 'SAFE');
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
    // 中継らしく見せるTV中継では、色の付いた線を引かず、白い残像だけにする
    const onAir = currentInPlayCameraStyle === 'TV_BROADCAST';
    const tracerColor = onAir ? 0xffffff : isFoul ? 0xf59e0b : 0x00f0ff;
    tracerRibbonMat.color.setHex(tracerColor);
    throwTracerMat.color.setHex(onAir ? 0xffffff : 0x38bdf8);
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
      landingMarker.visible = !isGone && !noBat && runCtx.isAirBall && (currentInPlayCameraStyle === 'DYNAMIC' || currentInPlayCameraStyle === 'SPECTATOR');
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
      if (isFoul || isGone || (isFumbleError && !loose.length)) return null;
      if (t < ballInterceptSec) return null;
      for (let i = loose.length - 1; i >= 0; i--) {
        const l = loose[i];
        if (t < l.startSec) continue;
        if (t < l.pickupSec) return null;
        if (!l.next || t < l.next.releaseSec) return l.chaser;
        return t < l.next.releaseSec + l.next.flightSec || l.next.scatter.isWildError ? null : l.next.receiver;
      }
      if (passed) return null;
      if (mainLegs.length === 0) return primaryRole;
      for (const l of mainLegs) {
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
      if (!noBat && t <= ballInterceptSec) {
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
      const rolling = loose.find((l) => t >= l.startSec && t < l.pickupSec);
      if (rolling || (passed && t < loose[0].startSec)) {
        const l = rolling ?? loose[0];
        const s = Math.max(0, t - l.startSec);
        placeBall(ballRollAt(l, s, currentStadiumSpec));
        const key = 200 + loose.indexOf(l);
        if (!bounced.has(key) && s > Math.sqrt(l.from.y / 4.905)) {
          bounced.add(key);
          spawnDirtPuff(ball.position.x, ball.position.z, now0(), 0.7);
        }
        return;
      }
      if (isFumbleError && !isFoul && !loose.length) {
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
      if (lastLeg?.isWild && !loose.length && t >= lastLeg.t1) {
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
      if (isFoul || isGone) {
        const s = sampleBattedBallAtTime(sim, Math.min(t, sim.totalSimTimeSec));
        placeBall(s);
        return;
      }
      ball.visible = false;
      ballGroundShadow.visible = false;
    }

    /** 本塁打の打者は、入ったのを見たときと、本塁へ還ってくるときに拳を上げる */
    function hrFistAt(t: number): number {
      const bump = (from: number, to: number) => THREE.MathUtils.clamp(Math.min(t - from, to - t) / 0.3, 0, 1);
      return Math.max(bump(sim.firstImpactTimeSec + 0.2, heroSec + 3.4), bump(scoreSec - 1.7, scoreSec + 0.4));
    }
    /** 打者の寄りになる時刻。腕を伸ばして突き上げ、そのあと肘を曲げて拳を振る */
    const heroSec = onAir ? tvCuts.find((c) => c.kind === 'BATTER_RUN')?.from ?? sim.firstImpactTimeSec + 1 : sim.firstImpactTimeSec + 1;
    const hrPumpAt = (t: number) => (t > heroSec + 5 ? 1 : THREE.MathUtils.smoothstep(t, heroSec + 1.5, heroSec + 1.9));

    /** 三塁走者が突っこんでくるとき、打者はバットを置いて打席の外へよける */
    const asideFrom = batter.group.position.clone();
    function stepAside(t: number, dt: number) {
      const side = asideFrom.x < 0 ? -1 : 1;
      const [dx, dz] = [side * 2.3, side < 0 ? 0.5 : -1.6];
      const u = THREE.MathUtils.clamp((t - 0.55) / 1.2, 0, 1);
      if (u <= 0) return;
      batter.setBatVisible(false);
      if (!droppedBatGroup.visible) {
        droppedBatGroup.visible = true;
        droppedBatGroup.position.set(asideFrom.x + side * 0.5, 0.045, asideFrom.z + 0.4);
        droppedBatGroup.rotation.set(Math.PI / 2, 0, 2.2);
      }
      const e = u * u * (3 - 2 * u);
      const x = asideFrom.x + dx * e;
      const z = asideFrom.z + dz * e;
      batter.group.position.set(x, 0.02, z);
      const want = u < 1 ? Math.atan2(dx, dz) : Math.atan2(-x, -z);
      const cur = batter.group.rotation.y;
      batter.group.rotation.y = cur + Math.atan2(Math.sin(want - cur), Math.cos(want - cur)) * (1 - Math.exp(-dt * 10));
      const v = (Math.hypot(dx, dz) * 6 * u * (1 - u)) / 1.2;
      batter.setRunnerMotion({ posture: v > 0.4 ? 'RUN' : 'STAND', cycleRad: t * 2, speedMps: v, dtSec: dt });
    }

    function updateRunnersAt(t: number, dt: number) {
      const rt = t;
      if (passed && scorers.length > 0 && !runners.some((r) => r.isBatter)) stepAside(t, dt);
      for (const r of runners) {
        const order = cheer ? scoreOrder.indexOf(r) : -1;
        const joinSec = joinSecOf(r);
        const isHome = order >= 0 && rt > joinSec;
        const s = !isHome ? r.tl.sample(rt)
          : cheer?.style === 'WALKOFF' ? joinCircle(r.tl.sample(joinSec), order, scoreOrder.length, rt - joinSec)
            : greetings[order]?.sample(rt) ?? r.tl.sample(rt);
        const g = r.rig.group;
        if (passed && r.isBatter && t < (r.move.steps?.[0]?.goSec ?? 0)) continue;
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
        // 塁に残った走者も、大事な点なら拳を握る。跳ねて喜ぶのはサヨナラだけ
        const onBase = order < 0 && cheer !== undefined && cheer.style !== 'PLAIN' && t >= scoreSec && !r.move.out && s.posture === 'STAND';
        const joy = cheer?.style === 'WALKOFF' && t >= scoreSec && !r.move.out && s.posture === 'STAND'
          ? { kind: order >= 0 || r.isBatter ? 'JUMP' as const : 'FIST' as const, t: t + r.move.from * 0.21 }
          : isHome ? greetings[order]?.cheerAt(rt) : onBase ? { kind: 'FIST' as const, t: t + r.move.from * 0.21 } : undefined;
        r.rig.setRunnerMotion({
          cheer: joy,
          fist: Math.max(isHR && r.isBatter ? hrFistAt(t) : 0, order >= 0 && cheer ? homeFist(cheer.style, rt - r.tl.arriveSec) : 0),
          pump: !isHR ? 0 : r.isBatter ? hrPumpAt(t) : 1,
          posture: joy ? 'CHEER' : s.posture,
          cycleRad: r.cycleRad,
          speedMps: s.speedMps,
          slideP: s.slideP || (s.posture === 'SLIDE' || s.posture === 'HEAD_SLIDE' ? 1 : 0),
          headYaw: joy || isHome ? 0 : headDiff,
          dtSec: dt,
        });
        if (!wideOn && !r.isBatter) continue;
        if (s.posture === 'SLIDE' && s.speedMps > 0.4) {
          spawnDirtPuff(s.x + s.dirX * 0.4, s.z + s.dirZ * 0.4, now0(), 0.8);
        } else if (s.posture === 'HEAD_SLIDE' && s.speedMps > 0.4 && s.slideP > 0.55 && t - r.puffAt > 0.08) {
          r.puffAt = t;
          // 胸と手が着いた所から、土が舞う
          spawnDirtPuff(s.x + s.dirX * 0.7, s.z + s.dirZ * 0.7, now0(), 0.7);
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

    const settleSec = Math.max(isHR ? hrSeenSec : actionSec, throwEndSec, looseEndSec) + 0.35;

    /** この送球で、受け手が触れなければならない走者（フォースなら塁を踏めばよいので null） */
    function tagRunnerOf(l: ThrowLeg): RunnerActor | null {
      // 飛び出した走者が戻る塁は、踏めばアウト
      if (l.base === null || l.isWild || trk?.doubledOff) return null;
      const r = runners.find((x) => x.move.to === l.base && Math.abs(x.tl.arriveSec - l.t1) < 1.3);
      if (!r) return null;
      const first = r.move.via ?? r.move.to;
      const force = !r.move.steps?.length && isForceAt({ from: r.move.from, to: first }, occupied, { steal: Boolean(steal), caughtInAir: isAerial });
      return force ? null : r;
    }
    /** フォースアウトを取る、一塁以外の塁への送球（併殺の中継は、すぐ投げるので伸びない） */
    const forceOutLeg = !isDoublePlay && forcedElsewhere && isForceAt(forcedElsewhere, occupied, { steal: Boolean(steal), caughtInAir: isAerial })
      ? mainLegs.find((l) => l.base === forcedElsewhere.to)
      : undefined;

    /** 塁を踏んだまま伸びて捕る送球。体と、球の届く所を、送球の来るほうへ出す（届く時刻は変えない） */
    const stretches = new Map<ThrowLeg, { x: number; z: number }>();
    for (const l of mainLegs) {
      if (l.base === null || (l.base !== 1 && l !== forceOutLeg) || l.isWild || l.vertM > 0.75) continue;
      if (loose[0] && l === lastLeg) continue;
      const tr = trackOf(l.receiver);
      if (!tr || tr.tl.sample(l.t1 - 0.3).speedMps > 0.4) continue;
      const bag = new THREE.Vector3(Math.sign(Math.round(catchPosOf[l.base].x)) * BASE_DIAG, 0, l.base === 2 ? -BASE_DIAG * 2 : -BASE_DIAG);
      const d = Math.hypot(l.origin.x - bag.x, l.origin.z - bag.z);
      if (d < 4) continue;
      const [ux, uz] = [(l.origin.x - bag.x) / d, (l.origin.z - bag.z) / d];
      // 逸れた送球へは、その向きへ踏み出す
      const full = STRETCH_BACK_M + 0.12 + STRETCH_REACH_M;
      const off = (l.goal.x - l.idealGoal.x) * -uz + (l.goal.z - l.idealGoal.z) * ux;
      const s = THREE.MathUtils.clamp(off, -full * 0.92, full * 0.92) / full;
      const f = Math.sqrt(1 - s * s);
      const [vx, vz] = [ux * f - uz * s, uz * f + ux * s];
      stretches.set(l, { x: bag.x + vx * (STRETCH_BACK_M + 0.12), z: bag.z + vz * (STRETCH_BACK_M + 0.12) });
      l.goal.set(bag.x + vx * full, Math.max(0.4, l.goal.y - 0.12), bag.z + vz * full);
    }
    /** 伸びていく割合。捕る前に踏み出し、捕ったあとで戻る */
    const stretchW = (l: ThrowLeg, t: number) =>
      THREE.MathUtils.smoothstep(t, l.t1 - 0.5, l.t1 - 0.12) * (1 - THREE.MathUtils.smoothstep(t, l.t1 + 0.55, l.t1 + 0.95));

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
        const gotAt = outLeg.gotAt ?? (legIdx === 0 ? ballInterceptSec : legs[legIdx - 1].t1);
        const absorb = outLeg.gotAt !== undefined ? 0.12 : legIdx === 0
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
        const tagRunner = tagRunnerOf(inLeg);
        if (t >= inLeg.t1 && tagRunner) {
          // タッチプレー：捕ったグラブを、滑り込んでくる走者へ当てにいく
          const at = tagRunner.tl.sample(t);
          return {
            motion: { mode: 'TAG', actionP: Math.min(1, (t - inLeg.t1) / 0.18), hasBall: false },
            faceX: at.x - px || fx, faceZ: at.z - pz || fz,
          };
        }
        const near = t > inLeg.t1 - 0.45 && t < inLeg.t1 + 0.35;
        const high = inLeg.isWild || inLeg.vertM > 0.75;
        const low = !stretches.has(inLeg) && (inLeg.isOneHop || inLeg.goal.y < 0.7);
        let mode: FielderMotionParams['mode'] = 'READY';
        if (high && near) mode = 'JUMP_CATCH';
        else if (low && near) mode = 'CATCH_GROUND';
        // フォースプレー：塁を踏んだまま、送球へ体を伸ばす
        else if (stretches.has(inLeg) && t > inLeg.t1 - 0.5 && t < inLeg.t1 + 0.6) mode = 'STRETCH_1B';
        else if (near) mode = 'CATCH_HIGH';
        return {
          motion: { mode: mode === 'READY' && t > inLeg.t1 ? 'RELAX' : mode, actionP: Math.min(1, Math.max(0, 0.5 + (t - inLeg.t1) / 0.7)), cycleRad: idle, hasBall: false },
          ...(mode === 'STRETCH_1B' ? { faceX: inLeg.goal.x - px, faceZ: inLeg.goal.z - pz } : { faceX: fx, faceZ: fz }),
        };
      }

      // --- 打球を処理する人 ---
      const picking = loose.find((l) => l.chaser === role && t > l.pickupSec - 0.28 && t < l.pickupSec + 0.12);
      if (picking) {
        return {
          motion: { mode: 'CATCH_GROUND', hasBall: false },
          faceX: moving ? s.dirX : faceX, faceZ: moving ? s.dirZ : faceZ,
        };
      }
      if (tr.plan.action === 'FIELDING' && trk?.diveFielderRole === role && trk.diveSec !== undefined && t > trk.diveSec - 0.3 && t < trk.diveSec + 0.5) {
        return {
          motion: { mode: 'DIVE', actionP: t < trk.diveSec ? 0.45 * (1 - (trk.diveSec - t) / 0.3) : Math.min(1, 0.45 + (t - trk.diveSec) / 0.5) },
          faceX: s.speedMps > 0.2 ? s.dirX : Math.sin(tr.group.rotation.y), faceZ: s.speedMps > 0.2 ? s.dirZ : Math.cos(tr.group.rotation.y),
        };
      }
      if (tr.plan.action === 'FIELDING' && !noBat && (role !== '1B' || t < selfLeaveSec)) {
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
            motion: { mode, hasBall: false, actionP: mode === 'CATCH_HIGH' ? THREE.MathUtils.clamp((1.7 - catchY) / 0.7, 0, 1) : undefined },
            faceX: moving ? s.dirX : face.faceX, faceZ: moving ? s.dirZ : face.faceZ,
          };
        }
      }
      if (tr.plan.action === 'INTERCEPT_ATTEMPT') {
        const since = t - tr.tl.arriveSec;
        if ((trk?.divePos?.y ?? 0) > 1.5 && since > -0.35 && since < 0.35) {
          // 頭の高さのライナーへは、跳びつく
          return { motion: { mode: 'JUMP_CATCH', actionP: 0.5 + since / 0.7 }, faceX, faceZ };
        }
        if ((trk?.divePos?.y ?? 0) <= 1.5 && since > -0.12 && since < 1.0) {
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
        if (s.speedMps < 2.6 && forward < 0.55) {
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
      const after = t > settleSec && (!isError || loose.length > 0);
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
      const picked = loose.find((l) => l.chaser === tr.role && Math.abs(t - l.pickupSec) < 0.3);
      if (picked) return { target: new THREE.Vector3(picked.pickupPos.x, 0.08, picked.pickupPos.z), w: Math.max(0, 1 - Math.abs(t - picked.pickupSec) / 0.3) };
      const tagLeg = legs.find((l) => l.receiver === tr.role && t >= l.t1 && t < l.t1 + 1.6);
      const tagged = tagLeg && tagRunnerOf(tagLeg);
      if (tagLeg && tagged) {
        // 走者の足（滑り込みの先）へグラブを下ろし、着いて少しの間は当てたまま
        const touch = Math.max(tagLeg.t1 + 0.1, tagged.tl.arriveSec);
        const at = tagged.tl.sample(Math.min(t, touch));
        const down = Math.min(1, (t - tagLeg.t1) / 0.16);
        const up = Math.max(0, Math.min(1, (touch + 0.45 - t) / 0.3));
        const foot = new THREE.Vector3(at.x + at.dirX * 0.7, 0.28, at.z + at.dirZ * 0.7);
        const bag = catchPosOf[tagLeg.base ?? 1];
        // 走者が遠いうちは、塁の手前で待つ
        const near = Math.max(0, Math.min(1, 1 - (Math.hypot(at.x - bag.x, at.z - bag.z) - 1.2) / 1.5));
        return { target: new THREE.Vector3(bag.x, 0.3, bag.z).lerp(foot, near).lerp(tagLeg.goal, 1 - down), w: up };
      }
      const recv = legs.find((l) => l.receiver === tr.role && Math.abs(t - l.t1) < 0.5);
      if (recv) {
        const w = weight(recv.t1);
        return w > 0 ? { target: recv.goal, w } : null;
      }
      if (tr.plan.action !== 'FIELDING' || noBat || isFoul || isGone) return null;
      const w = weight(ballInterceptSec);
      if (w <= 0) return null;
      if (t <= ballInterceptSec) return { target: gloveAtIntercept, w };
      // 捕ったあとは、グラブを体と一緒に運ぶ（走り抜けた後ろへ腕を残さない）
      const at = tr.tl.sample(ballInterceptSec);
      const now = tr.tl.sample(t);
      return { target: gloveAtIntercept.clone().add(new THREE.Vector3(now.x - at.x, 0, now.z - at.z)), w };
    }

    function updateFieldersAt(t: number, dt: number) {
      for (const tr of tracks) {
        const s = tr.tl.sample(t);
        if (tr.role === 'P' && !pitcherFielding && handover && t < 0.9 && s.speedMps < 0.3) {
          // 投げ終わりの動きを最後まで続ける
          handover.continuePitcher(t);
          continue;
        }
        const c = { ...clampFieldPositionToWalls(s.x, s.z, currentStadiumSpec, tr.clearanceM) };
        for (const [l, body] of stretches) {
          if (l.receiver !== tr.role) continue;
          const w = stretchW(l, t);
          c.x += (body.x - c.x) * w;
          c.z += (body.z - c.z) * w;
          // 捕ったあとは、駆け抜ける走者の通り道を空けて内側へよける
          if (l.base === 1) {
            const aside = THREE.MathUtils.smoothstep(t, l.t1 + 0.55, l.t1 + 1.05) * 0.5;
            c.x -= aside;
            c.z -= aside;
          }
        }
        let y = 0.02;
        if (tr.role === 'P') {
          if (!pitcherFielding && handover) {
            const mustBeBy = tr.plan.action === 'FIELDING' ? ballInterceptSec : legs.find((l) => l.receiver === 'P')?.t1 ?? Infinity;
            landing = { ...pitcher.getLandingOffset(), at: t, sec: THREE.MathUtils.clamp(mustBeBy - t, 0.3, 1.5) };
          }
          const u = Math.min(1, (t - landing.at) / landing.sec);
          const rest = 1 - u * u * (3 - 2 * u);
          c.x += landing.x * rest;
          c.z += landing.z * rest;
          const d = Math.hypot(c.x, c.z + MOUND_DISTANCE);
          y = d >= 2.7 ? 0.02 : 0.02 + 0.23 * Math.max(0, 1 - d / 2.7);
        }
        tr.group.position.set(c.x, y, c.z);
        const { motion, faceX, faceZ } = motionOf(tr, t, s);
        const rate = motion.mode === 'SPRINT' ? calcHumanRunCadenceRadPerSec(s.speedMps) : s.speedMps * 3.0;
        tr.cycleRad += rate * dt;
        motion.dtSec = dt;
        // 打たれた投手は、スタンドを見届けてうつむく
        if (isHR && tr.role === 'P') motion.nod = 0.42 * THREE.MathUtils.smoothstep(t, hrSeenSec + 0.8, hrSeenSec + 1.8);
        // 本塁打を打たれた投手は、見届けたあと本塁のほうへ向き直る
        const turned = isHR && tr.role === 'P' && t > hrSeenSec;
        const want = turned ? Math.atan2(6 - c.x, -c.z) : Math.atan2(faceX, faceZ);
        const cur = tr.group.rotation.y;
        const diff = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
        tr.group.rotation.y = dt <= 0 ? want : cur + diff * (1 - Math.exp(-dt * 11));
        tr.setMotion(motion);
        const reach = gloveReachOf(tr, t);
        if (reach) tr.aimGlove(reach.target, reach.w);
        // 土の上では土ぼこりを上げる。芝の上では、滑り始めに少しだけ
        const onGrass = Math.hypot(c.x, c.z) > 46;
        if (motion.mode === 'DIVE' && s.speedMps > (onGrass ? 3 : 0.6) && wideOn && Math.floor(t / 0.07) !== Math.floor((t - dt) / 0.07)) spawnDirtPuff(c.x, c.z, now0(), onGrass ? 0.45 : 1.0);
      }
    }

    function updateTracers(t: number) {
      // 寄った画では細く、引いた画では見える太さに
      const viewH = 2 * camera.position.distanceTo(ball.position) * Math.tan((camera.fov * Math.PI) / 360);
      const lineW = THREE.MathUtils.clamp(viewH * 0.0058, 0.05, 0.26);
      const caught = !isFoul && !isGone && t > ballInterceptSec + 0.06;
      const hideTrail = currentInPlayCameraStyle === 'FIRST_PERSON';
      const rawTrail = noBat || (!wideOn && !staysOnPitch) || caught || hideTrail ? [] : sampleSpeedScaledTrail(sim, t, ballInterceptSec, 0.24);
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
    const cheerAt = cheer?.style === 'WALKOFF' ? CHEER_SPOT : isHR ? HR_GREET : { x: GREET_SPOT.x - 0.5, z: GREET_SPOT.z - 0.3 };
    const cheerSpot = new THREE.Vector3(cheerAt.x, 0, cheerAt.z);
    let shotStyle: InPlayCameraStyle = currentInPlayCameraStyle;
    /** 捕手が逸らした球は、投手の後ろから、転がる球と追う捕手を写す（点が入る場面は、本塁の攻防もこのまま見せる） */
    const passedShotEnd = !passed ? -Infinity : scorers.length > 0 ? scoreSec + 0.2 : loose[0].next?.releaseSec ?? loose[0].pickupSec + 0.4;
    const passedLook = new THREE.Vector3(0, 0.9, 1);
    let passedShown = false;
    if (staysOnPitch) {
      // 捕手は立ち上がって、後ろの球を追う
      catcherMesh.visible = false;
      inPlayCatcher.group.visible = true;
    }
    const pitchLook = cameraTarget.clone();
    const pitchFov = camera.fov;
    function updateCameraAt(t: number, dt: number) {
      if (staysOnPitch) {
        // 球審と捕手を画面の下に残したまま、球の上がる分だけ見上げて引く
        const up = THREE.MathUtils.clamp(ball.position.y - 2.2, 0, 9);
        const pull = 1 + Math.max(up / 9, Math.min(1, Math.abs(ball.position.x) / 9)) * 1.6;
        const w = 1 - Math.exp(-dt * 7);
        cameraTarget.y += (pitchLook.y + (pull - 1) * 1.85 - cameraTarget.y) * w;
        cameraTarget.x += (pitchLook.x + THREE.MathUtils.clamp(ball.position.x, -7, 7) * 0.4 - cameraTarget.x) * w;
        camera.fov += (pitchFov * pull - camera.fov) * w;
        camera.updateProjectionMatrix();
        // 球は、打たれた所では大きく、遠ざかるほど小さく見せる
        ball.scale.setScalar(1 + 1.6 / (1 + Math.max(0, ball.position.z) * 0.25));
        // 球審も振り向いて球を追う
        const turn = Math.atan2(ball.position.x - umpireMesh.position.x, ball.position.z - umpireMesh.position.z) - umpireMesh.rotation.y;
        if (t > 0.1) umpireMesh.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 9));
        return;
      }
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
      if (t < passedShotEnd) {
        const w = 1 - Math.exp(-dt * 5);
        passedLook.x += (THREE.MathUtils.clamp(ball.position.x * 0.6, -7, 7) - passedLook.x) * w;
        passedLook.z += (THREE.MathUtils.clamp(ball.position.z * 0.55, 0, 9) - passedLook.z) * w;
        placeCamera({ pos: { x: -5.5, y: 7.2, z: -25 }, lookAt: passedLook, fov: 19 });
        scaleBallForView();
        passedShown = true;
        crucialNow = false;
        return;
      }
      if (passedShown) {
        passedShown = false;
        broadcastCtrl.reset();
      }
      // 投げずに終わるときは、進んだ走者が塁に着くところを見せる
      if (passed && scorers.length === 0 && !loose[0].next) {
        const lead = [...runners].filter((r) => r.move.steps?.length).sort((a, b) => b.move.to - a.move.to)[0];
        if (lead) {
          const p = catchPosOf[lead.move.to];
          placeCamera({ pos: { x: p.x * 0.15, y: 8.5, z: 11 }, lookAt: { x: p.x * 0.9, y: 0.9, z: p.z * 0.95 }, fov: 24 });
          crucialNow = false;
          return;
        }
      }
      // 返球のないタッチアップは、捕球を見せたあと、次の塁へ滑り込む走者を見せる
      if (tagUpShown && t >= ballInterceptSec + 0.55) {
        const p = catchPosOf[tagUpShown.move.to];
        const at = tagUpShown.rig.group.position;
        const start = catchPosOf[tagUpShown.move.from as 1 | 2 | 3];
        // 出た塁と次の塁が入る広さから、走者が近づくにつれて次の塁へ寄る
        const left = Math.min(1, Math.hypot(at.x - p.x, at.z - p.z) / Math.hypot(start.x - p.x, start.z - p.z));
        const w = 0.5 * left;
        placeCamera({ pos: { x: 0, y: 11, z: 14 }, lookAt: { x: p.x * (1 - w) + start.x * w, y: 0.9, z: p.z * (1 - w) + start.z * w }, fov: 15 + 13 * left });
        camera.updateProjectionMatrix();
        crucialNow = false;
        return;
      }
      const homeRunner = isHR
        ? scoreOrder[visitAt(t)] ?? runners[0]
        : runners.find((r) => r.move.to === 4 && r.move.out && t > (scoreOrder[0]?.tl.arriveSec ?? 0) + 0.3) ?? [...scorers].sort((a, b) => a.tl.arriveSec - b.tl.arriveSec).find((r) => r.tl.arriveSec > t - 0.8) ?? scorers[0];
      if (currentInPlayCameraStyle === 'TV_BROADCAST') {
        const stealer = steal ? runners.find((r) => r.move.from === steal.from) : undefined;
        const leg = legs.find((l) => t < l.t1) ?? legs[legs.length - 1];
        const cut = tvCutAt(tvCuts, t);
        if (cut !== tvCutNow) {
          tvCutNow = cut;
          const star = tvCuts[cut].kind === 'LEAD_RUNNER' ? homeRunner ?? runners[0] : runners[0];
          // 本塁打の打者は、1つの画で長く追う
          const ahead = isHR ? [0, 1.2, 2.4, 3.6] : [0, 0.4, 0.8];
          const spots = (r: RunnerActor) => ahead.map((d) => r.tl.sample(t + d)).map(({ x, z }) => ({ x, y: 0, z }));
          // 手を合わせるところは、2人を真横から見る三塁側を先に選ぶ
          const kind = tvCuts[cut].kind;
          // 本塁打の打者は、走ってくる顔が見える側から撮る
          const run = star.tl.sample(t + 1.2);
          const facing = ({ pos }: { pos: { x: number; z: number } }) => ((pos.x - run.x) * run.dirX + (pos.z - run.z) * run.dirZ) / Math.hypot(pos.x - run.x, pos.z - run.z);
          const lowCams = kind === 'GREET' ? { ...tvCams, low: [...tvCams.low].sort((a, b) => a.pos.x - b.pos.x) }
            : isHR && kind === 'BATTER_RUN' ? { ...tvCams, low: [tvCams.hero, ...tvCams.low].sort((a, b) => Math.min(0.3, facing(b)) - Math.min(0.3, facing(a))) } : tvCams;
          tvLow = pickLow(lowCams, tvCuts[cut].kind === 'GREET' ? [cheerSpot] : tvCuts[cut].kind === 'PITCHER' ? [pitcher.group.position] : spots(star), [
            ...tracks.filter((k) => k.role !== 'P' || tvCuts[cut].kind !== 'PITCHER').map((k) => k.group.position), ...umpires.map((u) => u.position),
            ...runners.filter((r) => r !== star).flatMap(spots),
          ], isHR && kind === 'BATTER_RUN' ? -1 : undefined);
        }
        const shot = frameTvCut(tvCuts[cut].kind, tvPlay, {
          t, ball: ball.position, fielder: primaryTrack.group.position,
          batter: (stealer?.rig ?? batter).group.position,
          leadRunner: (homeRunner?.rig ?? batter).group.position,
          leg: leg ?? null,
          loose: !passed && loose.length > 0 && t >= loose[0].startSec,
          cheerSpot,
          pitcher: pitcher.group.position,
          bench: benchParty && { look: benchParty.mid, eye: benchParty.eye },
          low: tvLow,
        }, tvCams);
        broadcastCtrl.applyToCamera(camera, cameraTarget, shot, dt);
        scaleBallForView();
        crucialNow = false;
        // 走者の寄りでは、走っている間だけ足音を出す
        const near = cut >= 0 && (tvCuts[cut].kind === 'BATTER_RUN' || tvCuts[cut].kind === 'LEAD_RUNNER') ? (tvCuts[cut].kind === 'LEAD_RUNNER' ? homeRunner ?? runners[0] : runners[0]) : null;
        const stride = near?.tl.sample(t);
        sfx.setLoop('footsteps', stride?.posture === 'RUN' && stride.speedMps > 2.5 ? 1 : 0, 0.1);
        return;
      }
      const cheerShot = cheer !== undefined && !isHR && t >= scoreCallSec + 0.2;
      const homeShot = (t >= homeShotFrom && !(tvPlay.relaySec !== undefined && t > tvPlay.relaySec)) || cheerShot || (isHR && t >= sim.firstImpactTimeSec + 2.2 && t >= homeVisits[visitAt(t)].from);
      const focusRunner = homeShot && homeRunner ? homeRunner : steal ? runners.find((r) => r.move.from === steal.from) : undefined;
      // 球をはじいた内野安打で走者が還るときも、送球があるときと同じく一塁を見せる
      const spillSec = firstSec !== null && !hasInfieldThrow ? firstSec : null;
      const shot = evaluateDynamicCamera({
        simSec: t,
        ballPos: ball.position,
        interceptPos,
        ballInterceptSec,
        firstImpactSec: sim.firstImpactTimeSec,
        runnerPos: cheerShot ? cheerSpot : (focusRunner?.rig ?? batter).group.position,
        primaryFielderPos: primaryTrack.group.position,
        // 送球先が一塁でないプレー（封殺・盗塁）は、その塁を見せる
        firstBasePos: steal || forcedElsewhere || passed || legs[0]?.base === 4 ? catchPosOf[legs[0]?.base ?? (steal?.from === 3 ? 4 : 1)] : catchPosOf[1],
        secondBasePos: catchPosOf[2],
        thirdBasePos: catchPosOf[3],
        isFoul, foulFly: Boolean(trk?.foulFly) && (legs.length === 0 || t < throwStartSec + 0.3), isHR, isExtraBase: is2B || is3B, isTriple: is3B, isOutOutcome, hasInfieldThrow: hasInfieldThrow || Boolean(steal) || spillSec !== null, isDoublePlay,
        throwStartSec: steal ? -1 : spillSec !== null ? spillSec - 1.6 : throwStartSec, throwEndSec: spillSec ?? throwEndSec,
        useCrucial1BCam: useCrucialCam,
        rigs: broadcastRigs,
        homeShot,
      });
      broadcastCtrl.applyToCamera(camera, cameraTarget, shot, dt);
      scaleBallForView();
      crucialNow = useCrucialCam && shot.camId === 'DUGOUT_3B';
    }

    // 効果音
    const sounds: Array<{ at: number; play: () => void; done: boolean }> = [];
    const sound = (at: number, play: () => void) => {
      if (Number.isFinite(at)) sounds.push({ at, play, done: false });
    };
    if (!noBat) {
      if (isBackFoul) {
        sound(sim.firstWallOrStandTimeSec, () => sfx.play('net_hit'));
      } else if (sim.hitFenceWall || sim.clearedFenceHR || (isFoul && sim.firstImpactTimeSec > 0.45)) {
        sound(sim.firstImpactTimeSec, () => sfx.playFenceOrBounce(true));
      } else if (!isHR && !isOutOutcome && !hasInfieldThrow && sim.firstImpactTimeSec > 0.25) {
        sound(sim.firstImpactTimeSec, () => sfx.playFenceOrBounce(false));
      }
      if (!isGone && !isFoul && !isFumbleError) sound(ballInterceptSec, () => sfx.playFielderGlove(isGroundCatch));
      if (isFumbleError && !isFoul && !isGone) sound(ballInterceptSec, () => sfx.play('glove_miss'));
      // 高く上がった打球は、捕る野手が声を出す
      if (isAerial && ballInterceptSec > 2.8) sound(ballInterceptSec - 1.5, () => sfx.play('voice_mine'));
      const home = legs.find((l) => l.base === 4);
      if (home) sound(Math.max(0.5, home.t0 - 0.8), () => sfx.play('voice_backhome'));
    }
    // 走者の滑り込みと、塁を踏む音。戻る走者と、捕られた飛球の打者では鳴らさない
    for (const r of runners) {
      if (isFoul || r.move.to === r.move.from || (r.isBatter && isAerial)) continue;
      if (r.tl.slideStartSec < Infinity) sound(r.tl.slideStartSec, () => sfx.play('slide'));
      else if (!r.move.out || hasInfieldThrow) sound(r.tl.arriveSec, () => sfx.play('base_step'));
    }
    for (const g of greetings) sound(g.clapSec, () => sfx.play('high_five'));
    for (const l of legs) if (!l.isWild) sound(l.t1, () => sfx.playFielderGlove(false));
    for (const l of loose) sound(l.pickupSec, () => sfx.playFielderGlove(true));

    // 右下ダイヤモンド表示用：打者走者が何塁ぶん進んだか
    const goalBases = isHR ? 4 : is3B ? 3 : is2B || batterMove.to === 2 ? 2 : 1;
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
        // 終わると投球の画へ戻る。チェンジと試合終了では、打球の画のまま次へつなぐ
        wide: wideOn && (active || holdEnd),
        batterBaseProgress: !active || steal || !runners[0].isBatter ? 0 : isFoul ? Math.max(0, 0.2 * (1 - t / 1.6)) : progressAt(t),
        batterState,
        playProgress: Math.min(1, t / actionSec),
        elapsedSec: Math.min(t, actionSec),
        firstBaseArrivalSec,
        inPlayOutcome: inPlay,
        ballResult: outcome.ballResult,
        crucialCameraActive: active && crucialNow,
        runners: runners.filter((r) => !r.isBatter).map((r) => {
          const { x, z } = r.rig.group.position;
          return { x, z, gone: (r.move.out || r.move.to === 4) && t >= r.tl.arriveSec };
        }),
      });
    }

    let resolved = false;
    let scored = false;
    // 本塁打は、入ったあとの一周をじっくり見せる（試合を速くしていても、縮め方をゆるめる）
    const trotFrom = isHR ? sim.firstImpactTimeSec : Infinity;
    const trotRate = playbackSpeed > 1 ? 1 / Math.sqrt(playbackSpeed) : 1;
    homeRunSkipped = false;
    function loop(now: number) {
      const played = Math.max(0, ((now - startTime) / 1000) * playbackSpeed);
      homeRunTrot = played > trotFrom + 1.2;
      const t = homeRunTrot && homeRunSkipped ? totalSec : played <= trotFrom ? played : trotFrom + (played - trotFrom) * trotRate;
      watchRunner = t > trotFrom + 1.6 ? (t >= homeVisits[visitAt(t)].from ? scoreOrder[visitAt(t)] : runners[0]).rig.group.position : null;
      const first = prevSec === 0 && !handover;
      const dt = first ? 0 : Math.max(0, Math.min(0.1 * Math.max(1, playbackSpeed), t - prevSec));
      prevSec = Math.max(t, 1e-6);

      if (!wideOn && t >= cutSec) enterWide();
      updateBallAt(t);
      updateRunnersAt(t, dt);
      if (cheer) cheerSquad.update(t, dt);
      updateFieldersAt(t, dt);
      updateDirtPuffs(now);
      updateCameraAt(t, dt);
      updateTracers(t);

      for (const s of sounds) {
        if (s.done || t < s.at) continue;
        s.done = true;
        // 飛ばしたときに、残りの音がいっぺんに鳴らないようにする
        if (t - s.at < 0.5) s.play();
      }
      for (const c of calls) {
        if (c.done || t < c.at) continue;
        c.done = true;
        umpires[c.who]?.userData.setPose?.(c.pose);
      }
      if (!resolved && t >= resolveSec) {
        resolved = true;
        onPlayResolved?.(outcome);
      }
      if (!scored && t >= scoreCallSec) {
        scored = true;
        opts.onScored?.(outcome);
      }
      reportProgress(t, t < totalSec);

      if (t < totalSec) {
        currentTweenId = requestAnimationFrame(loop);
        return;
      }
      currentTweenId = null;
      homeRunTrot = false;
      watchRunner = null;
      sfx.setLoop('footsteps', 0, 0.1);
      endPlay(true);
      onComplete?.({ usedCrucialCamera: useCrucialCam });
    }
    if (handover) loop(performance.now());
    else currentTweenId = requestAnimationFrame(loop);
  }

  /** 盗塁と、捕手が逸らした投球（暴投・捕逸）。どちらも打球が無い */
  function playNoBatAnimation(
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
      ballInterceptSec: NO_BAT_CATCH_SEC,
      interceptPos: new THREE.Vector3(0.05, 0.9, 1.0),
      handover,
      onComplete: () => onComplete?.(),
      onRunProgress,
      onPlayResolved: playOpts?.onPlayResolved,
      onScored: playOpts?.onScored,
      cheer: playOpts?.cheer,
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
        onScored: playOpts?.onScored,
        cheer: playOpts?.cheer,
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
        groundRule: phys.groundRule, diveSec: phys.diveSec, dived: phys.dived, chase: phys.chase, deflected: phys.deflected,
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
      const sprintProfile = buildBatterSprintProfile(runParams.speed, runParams.accel, runParams.reaction, runParams.bats);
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
        groundRule: phys.groundRule, diveSec: phys.diveSec, dived: phys.dived, chase: phys.chase, deflected: phys.deflected,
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
      batter.setRunCycle(rad, 0.55, 1.05);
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
    renderer.setPixelRatio(pixelRatio(host));
    renderer.setSize(w, h);
  }

  window.addEventListener('resize', resize);

  function applyGraphics() {
    resize();
    setAttendance(fieldGroup, attendance?.spec === currentStadiumSpec ? attendance.level : undefined);
  }
  window.addEventListener(GRAPHICS_EVENT, applyGraphics);
  cheerSquad.prepare();
  tvCamsHere();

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
    window.removeEventListener(GRAPHICS_EVENT, applyGraphics);
    opening?.dispose();
    opening = null;
    disposeObjectGroup(fieldGroup);
    throwTracerGeo.dispose();
    throwCoreGeo.dispose();
    throwTracerMat.dispose();
    throwCoreMat.dispose();
    dirtPuffGeo.dispose();
    for (const p of dirtPuffs) p.mat.dispose();
    fielderAssetPool.dispose();
    for (const r of Object.values(baseRunners)) r.dispose();
    cheerSquad.dispose();
    pitcher.dispose();
    batter.dispose();
    disposeObjectGroup(scene);
    renderer.dispose();
    // 次の試合のために、グラフィック側のメモリをすぐに返す
    renderer.forceContextLoss();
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
    setBatterForm: (form: BattingFormId) => batter.setBattingForm(form),
    setBatterUniform,
    setBatterSwingTarget,
    setBaseRunners,
    setDefenseFaces,
    setPlaybackSpeed,
    playContinuousFormPreview,
    playBatterSwingPreview,
    playPitchAnimation,
    settlePlay,
    playMessenger,
    playSubstitution,
    warm: warmScene,
    skipSubstitution: () => { subSkipped = true; },
    playGameSet,
    skipGameSet: () => { gameSetSkipped = true; },
    skipHomeRun: () => {
      if (homeRunTrot) homeRunSkipped = true;
      return homeRunTrot;
    },
    skipAppeal: () => skipAppeal?.() ?? false,
    setStrikeZoneVisible: (on: boolean) => { strikeZone.wanted = on; },
    playDemoPitch,
    setBatterRunParams,
    setFielderRunParams,
    setDefenseShift,
    setStadium,
    setAttendance: changeAttendance,
    getAttendance: () => (attendance?.spec === currentStadiumSpec ? attendance.level : undefined),
    setScoreboard,
    setScoreboardView,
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
    isBatterFaceReady: () => batter.isFaceReady(),
    prepareBatterFace: (face: PlayerFace) => batter.prepareFace(face),
    playTension,
    isTensionActive: () => tension !== null,
    playOpening,
    playClosing,
    playShowcase,
    skipOpeningShot: () => opening?.next(),
    endOpening: () => opening?.finish(),
    isLost: () => renderer.getContext().isContextLost(),
    dispose,
    resize,
  };
  (window as any).__match3dScene = res;
  return res;
}
