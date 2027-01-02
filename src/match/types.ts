import type { ChaseRead } from '../core/fielderRead';
import type { PrevPitch } from './batting';
import type { TeamUniform } from '../core/types';
import type { MatchRules } from '../core/matchRules';
import type { TiredMap } from '../core/pitcherRest';
import type { Player } from '../core/types';
import type { StadiumSpec } from '../render/stadium';
import type { PitchingBook } from './book';
import type { CheckSwing } from './checkSwing';

/**
 * 攻撃時作戦コマンド（match_system_specification.md 3.1章）
 */
export type OffenseTactic =
  | 'NORMAL' // 通常
  | 'AGGRESSIVE' // ⚡ 積極打法（初球スイング+40%, 甘い球長打+25%）
  | 'OPPOSITE' // ➡️ 逆方向意識（流し打ち+60%, 外角コンタクト+20%）
  | 'LOW_BALL' // ⬇️ 低め見逃せ（低めボール球スイング-60%）
  | 'HIGH_BALL' // ⬆️ 高め見逃せ（高めボール球スイング-60%）
  | 'POWER' // 💥 強振（打球初速+10%, 本塁打+35%）
  | 'CONTACT' // 🎯 ミート重視（コンタクト+30%, 三振激減）
  | 'PATIENCE' // ✋ 待球（スイング0%, 投球数消費）
  | 'BUNT' // ⚾ 送りバント（決まるかは、打者のバント能力。緊迫した場面では度胸も）
  | 'SAFETY_BUNT' // 🏃 セーフティバント（奇襲内野安打）
  | 'HIT_AND_RUN' // 🔥 ヒット＆ラン（併殺防止）
  | 'SQUEEZE' // 🚨 スクイズ（三塁走者は投球と同時に走る。空振りすると走者がアウト）
  | 'SAFETY_SQUEEZE' // 🚨 セーフティスクイズ（転がったのを見てから走る。悪い打球なら止まる）
  | 'STEAL'; // ⚡ 盗塁（単独スチール）

/** 三塁走者への指示。打者への作戦とは別に出せる */
export type ThirdRunnerOrder =
  | 'NORMAL' // 打球を見て、間に合いそうなら走る
  | 'GAMBLE' // ギャンブルスタート。打つ瞬間に走り出す。ライナーを捕られると戻れない
  | 'GROUND_GO' // ゴロゴー。ゴロなら必ず走る
  | 'CAREFUL'; // 慎重。楽に間に合うときだけ走る

/**
 * 守備時守備シフト（match_system_specification.md 3.2章）
 */
export type DefenseShift =
  | 'NORMAL' // 定位置（通常）
  | 'FORWARD' // 前進守備（本塁生還阻止）
  | 'HALFWAY' // 中間守備（定位置の指示でも、併殺を狙える場面では二遊間がここまで寄る。engine.ts の shiftNow）
  | 'DOUBLE_PLAY' // 併殺シフト（ゲッツー重視）
  | 'DEEP_OUTFIELD' // 外野長打警戒（頭上越え阻止）
  | 'SHALLOW_OUTFIELD' // 外野前進（二塁走者を本塁で刺す・浅いフライを捕る。頭上は空く）
  | 'BUNT_DEFENSE'; // バント警戒（バント・スクイズ阻止）

/**
 * 守備時作戦コマンド
 */
export type DefenseCommand =
  | 'NORMAL'
  | 'CAUTION_RUNNER' // 🚨 盗塁警戒
  | 'INTENTIONAL_WALK' // ✋ 申告敬遠
  | 'MESSAGE'; // 📣 伝令（この1打席だけ投手の制球・変化球アップ、スタミナ小回復、最大3回）

/**
 * 打席結果タイル
 */
export type PaResultTile =
  | 'HIT'
  | 'OUT'
  | 'BB'
  | 'HBP'
  | 'HR'
  | '2B'
  | '3B'
  | 'ERR'
  | 'FC'
  | 'K'
  | 'GROUNDOUT'
  | 'FLYOUT'
  | 'LINEOUT'
  | 'DOUBLE_PLAY'
  | 'SAC_BUNT'
  | 'SAC_FLY';

/** 1プレーで走者1人がどこからどこへ動いたか（0=本塁の打者, 1〜3=各塁, 4=本塁生還） */
export interface RunnerMove {
  from: 0 | 1 | 2 | 3;
  /** 到達した塁。アウトのときはアウトになった塁 */
  to: 1 | 2 | 3 | 4;
  out: boolean;
  speed: number;
  accel: number;
  reaction: number;
  /** 投球と同時にスタートを切った（フルカウント・エンドラン・スクイズ） */
  early?: boolean;
  /** 三塁走者が、投球に合わせて踏み出していた */
  jump?: 'GROUND_GO' | 'GAMBLE' | 'BUNT' | 'LEAD' | 'LEAD1';
  /** ゴロで残っていた二塁走者が、野手の一塁への送球を見て走り出した時刻 */
  goSec?: number;
  /** それまで待っていた、塁からの距離 (m) */
  waitM?: number;
  /** こぼれ球の間にさらに進んだときの、もともと着くはずだった塁（元の塁に残るはずなら from と同じ） */
  via?: 0 | 1 | 2 | 3;
  /** こぼれ球の間の進塁。走り出す時刻と、次の塁に着く時刻（インパクトからの秒） */
  steps?: RunnerStep[];
}

export interface RunnerStep {
  to: 1 | 2 | 3 | 4;
  goSec: number;
  arriveSec: number;
  slide: boolean;
}

/** 盗塁の勝負。時刻はすべて、投球が本塁に届いた瞬間を 0 とした秒。判定も3D再生もこの値を使う */
export interface StealRace {
  /** 走者が走り出す時刻（負） */
  startSec: number;
  /** 走者が塁に触れる時刻 */
  arriveSec: number;
  /** 捕手が球を放す時刻と、塁まで飛ぶ時間 */
  releaseSec: number;
  flightSec: number;
  /** 受けた野手が、走者にタッチできる時刻 */
  tagSec: number;
  scatter: { sideM: number; vertM: number; isOneHop: boolean; isWildError: boolean; receiveDelaySec: number };
  /** 投球の前に広げておくリード (m) */
  walkM: number;
  /** 走者の足 */
  legs: { speed: number; accel: number; reaction: number };
}

/** 捕れなかった・逸れた球が転がり、だれかが拾って次の動きに移るまで */
export interface LooseBall {
  kind: 'FUMBLE' | 'DROP' | 'WILD_THROW' | 'WILD_PITCH' | 'PASSED_BALL';
  startSec: number;
  from: { x: number; y: number; z: number };
  /** 転がる向き（単位ベクトル）と、止まるまでの距離 */
  dir: { x: number; z: number };
  rollM: number;
  /** 追って拾う野手 */
  chaser: string;
  chaseSec: number;
  pickupSec: number;
  pickupPos: { x: number; z: number };
  /** 拾ってからの送球。無ければ、投げずに持つ */
  next?: {
    base: 1 | 2 | 3 | 4;
    receiver: string;
    releaseSec: number;
    flightSec: number;
    scatter: { sideM: number; vertM: number; isOneHop: boolean; isWildError: boolean; receiveDelaySec: number };
  };
}

/**
 * トラッキングHUDデータ（TRK-STATS）
 */
export interface TrackingStats {
  pitchType: string;
  pitchSpeedKmh: number;
  pitchZone: 'HIGH_IN' | 'HIGH_OUT' | 'LOW_IN' | 'LOW_OUT' | 'CENTER' | 'BALL';
  /** ホームベース通過時の物理座標 X (m: +一塁側 / -三塁側) */
  plateX?: number;
  /** ホームベース通過時の物理座標 Z (m: 地上高) */
  plateZ?: number;
  /** 実寸ストライクゾーン内を通過したか */
  inStrikeZone?: boolean;
  /** 投手の変化球キレ 0〜100（変化の大きさと曲がり始めの遅さ） */
  pitchBreaking?: number;
  /** この投球時の打席左右 */
  batterSide?: 'R' | 'L';
  exitVelocityKmh?: number; // 打球初速（km/h）
  launchAngleDeg?: number; // 打球角度（度）
  sprayAngleDeg?: number; // 打球水平方向角（度：負=左翼側、正=右翼側）
  trajectoryType?: 'GROUNDER' | 'LINER' | 'FLY' | 'POPOUT' | 'HOMERUN';
  /** 捕られたファウルフライ */
  foulFly?: boolean;
  hitDistanceMeters?: number; // 飛距離（m）
  /** 物理捕球解決メタデータ（試合エンジンと3D描画を完全一致させる） */
  primaryFielderRole?: string;
  interceptTimeSec?: number;
  interceptPos?: { x: number; y: number; z: number };
  hasInfieldThrow?: boolean;
  /** 送球が塁に届いて捕球・触塁が済む時刻（インパクトからの秒） */
  throwEndSec?: number;
  /** 打者走者が一塁に着く時刻（インパクトからの秒）。判定に使った値 */
  firstBaseArrivalSec?: number;
  /** 打者走者が、一塁へ頭から滑り込む（見た目だけで、判定には使わない） */
  headSlide?: boolean;
  /** 捕球した野手がボールを手から放す時刻（インパクトからの秒） */
  throwReleaseSec?: number;
  /** プレー開始時のアウトカウント */
  outsBefore?: number;
  /** このプレーでの全走者の動き。塁上に残った走者も from===to で含む */
  runnerMoves?: RunnerMove[];
  /** 外野からのバックホーム（外野手が捕ってから放すまでの秒と、その後の中継計画）。base があれば、本塁ではなくその塁へ投げた */
  homeThrow?: { transferSec: number; plan: NonNullable<TrackingStats['outfieldRelay']>; base?: 2 | 3 };
  /** ハーフスイング。バットが止まった所と、その判定（match/checkSwing.ts） */
  checkSwing?: CheckSwing;
  /** バントの打球か */
  isBunt?: boolean;
  /** こぼれ球（起きた順） */
  loose?: LooseBall[];
  /** 内野手の送球先が一塁でないとき（併殺を狙った二塁への悪送球＝2、バックホーム＝4、バントで先の走者を狙った塁） */
  throwBase?: 2 | 3 | 4;
  /** 二塁（または本塁）で受けた野手が、打者もアウトにしようと一塁へ転送した球。throwScatter は1つ目の送球のもの */
  relayThrow?: {
    from: 2 | 4;
    thrower: string;
    receiver: string;
    releaseSec: number;
    flightSec: number;
    scatter: NonNullable<TrackingStats['throwScatter']>;
  };
  /** 飛び出した走者が、捕ったライナーを塁へ投げられて戻れなかった */
  doubledOff?: { base: 1 | 3; releaseSec: number; flightSec: number };
  /** 弾んでフェンスを越えた、エンタイトル二塁打 */
  groundRule?: boolean;
  /** 投手が強い打球をはじいた（強襲安打） */
  deflected?: boolean;
  /** 野手選択。先の塁へ投げたが間に合わず、打者も一塁に生きた */
  fieldersChoice?: boolean;
  /** フルカウントで、投球と同時に走り出した走者のいる塁 */
  earlyFrom?: (1 | 2 | 3)[];
  /** 三塁走者が、投球に合わせて踏み出した */
  thirdJump?: 'GROUND_GO' | 'GAMBLE';
  /** バントに備えて、投球に合わせて踏み出した走者のいる塁 */
  buntJump?: (1 | 2)[];
  /** 二塁走者が、投球に合わせてリードを広げていた */
  secondLead?: boolean;
  /** 一塁走者が、投球に合わせてリードを広げていた */
  firstLead?: boolean;
  /** 送りバントの構えを見て、投球の間に一・三塁手が前へ詰めた */
  buntRush?: boolean;
  /** 一塁手が捕って自分で一塁を踏むとき、塁へ走り出す時刻 */
  selfTouchLeaveSec?: number;
  /** 一塁手が捕ったとき、代わりに一塁へ入る野手 */
  firstCover?: 'P' | '2B';
  /** 三振の球を捕手が逸らし、打者が一塁へ生きた（振り逃げ） */
  droppedThird?: boolean;
  /** 盗塁を警戒して、大きく外した球（ウエスト） */
  pitchOut?: boolean;
  /** 盗塁の企図 */
  steal?: { from: 1 | 2 | 3; success: boolean; race?: StealRace };
  diveFielderRole?: string;
  divePos?: { x: number; z: number; y?: number };
  /** 捕れずに飛びついた時刻 (s) */
  diveSec?: number;
  /** 捕った（はじいた）野手が、飛びついたか */
  dived?: boolean;
  /** 捕った外野手の、打球の読み（迷い・間違えた一歩目） */
  chase?: ChaseRead;
  defenseShift?: DefenseShift;
  /** 送球のコントロール・冷静さによる着弾ズレメタデータ */
  throwScatter?: {
    sideM: number;
    vertM: number;
    isOneHop: boolean;
    isWildError: boolean;
    /** ズレを直して触塁するまでの遅れ (s) */
    receiveDelaySec?: number;
  };
  /** 外野返球・中継リレー2段階軌道メタデータ */
  outfieldRelay?: {
    useRelay: boolean;
    relayRole: 'SS' | '2B';
    relayPos: { x: number; y: number; z: number };
    targetPos: { x: number; y: number; z: number };
    leg1FlightSec: number;
    relayTurnSec: number;
    leg2FlightSec: number;
    leg1Scatter: {
      sideM: number;
      vertM: number;
      isOneHop: boolean;
      isWildError: boolean;
      receiveDelaySec?: number;
    };
    leg2Scatter?: {
      sideM: number;
      vertM: number;
      isOneHop: boolean;
      isWildError: boolean;
      receiveDelaySec?: number;
    };
  };
}

/**
 * 1球ごとの投球・打席判定結果
 */
export interface PitchOutcome {
  pitchType: string;
  speedKmh: number;
  ballResult: 'BALL' | 'CALLED_STRIKE' | 'SWINGING_STRIKE' | 'FOUL' | 'IN_PLAY' | 'INTENTIONAL_WALK' | 'DEADBALL';
  inPlayOutcome?: '1B' | '2B' | '3B' | 'HR' | 'GROUNDOUT' | 'FLYOUT' | 'LINEOUT' | 'ERROR' | 'FIELDERS_CHOICE' | 'DOUBLE_PLAY' | 'SAC_BUNT' | 'SAC_FLY';
  runsScored: number;
  outsAdded: number;
  description: string;
  tracking: TrackingStats;
}

/**
 * 投手の実戦ステータス
 */
export interface LivePitcherState {
  player: Player;
  pitches: number;
  stamina: number;
  maxStamina: number;
  earnedRuns: number;
  hitsAllowed: number;
  strikeouts: number;
  walks: number;
}

/**
 * 走者状況
 */
export interface LiveBases {
  b1: Player | null;
  b2: Player | null;
  b3: Player | null;
}

/**
 * チーム実戦構成
 */
export interface LiveTeam {
  id: string;
  name: string;
  prefecture: string;
  isPlayerTeam: boolean;
  uniform: TeamUniform;
  capColor: string;
  shirtColor: string;
  pantsColor: string;
  underShirtColor: string;
  lineup: Player[];
  /** lineup と同じ並びの守備位置。指名打者は DH で、そのときの投手は lineup に入らない（兼ねているときだけ、DH に同じ選手がいる） */
  lineupPositions: string[];
  bench: Player[];
  pitcher: LivePitcherState;
  pitcherIndex: number;
  bullpen: Player[];
  /** 退いた選手。もう試合に出られない（守備位置を移っただけの選手や、指名打者で残っている投手は入らない） */
  retired: Player[];
  /** マウンドを降りた投手の、降りたときの体力と球数（選手ID）。守備に回った投手がまた投げるときは、ここから続ける */
  mound: Record<string, LivePitcherState>;
  /** 前の試合の疲れが残っている投手（選手ID → 0〜0.9）。登板するときの体力が、その分だけ少ない */
  tired: TiredMap;
  /** このあとも試合が続くので、相手校の監督は大差のときに先発を休ませる */
  restAhead: boolean;
  currentBatterIndex: number; // 0..8
  batterHistory: Record<string, PaResultTile[]>;
  /** この試合で、打者がそれぞれの投手と対戦し終えた回数（打者ID → 投手ID → 回数） */
  met?: Record<string, Record<string, number>>;
  messagesLeft: number; // 守備の伝令の残り回数（最大3）
  offenseMessagesLeft: number; // 攻撃の伝令の残り回数（最大3）
  /** 伝令を受けた選手のID（攻撃中は打者、守備中は投手）。1打席の対戦が終わると消える */
  messengerTargetId: string | null;
  /** 投手に代打を出したので、守りに就く前に、次の投手を監督が決める（自校だけ） */
  needsPitcher?: boolean;
  /** 今日投げられる球数（選手ID → 球数）。球数制限のある大会だけ */
  allowed?: Readonly<Record<string, number>>;
  /** 相手校が最後に伝令を送った回（回×2＋裏なら1） */
  messengerHalf?: number;
}

/**
 * 個人打撃ボックススコア
 */
export interface BatterBoxScore {
  playerId: string;
  name: string;
  position: string;
  orderNumber: number;
  atBats: number;
  runs: number;
  hits: number;
  rbi: number;
  strikeouts: number;
  walks: number;
  hitByPitch?: number;
  homeRuns: number;
}

/**
 * 個人投手ボックススコア
 */
export interface PitcherBoxScore {
  playerId: string;
  name: string;
  inningsPitched: number; // 1/3単位は .33, .66 で表現
  hits: number;
  runs: number;
  earnedRuns: number;
  walks: number;
  hitByPitch?: number;
  strikeouts: number;
  pitches: number;
}

/**
 * リアルタイム試合進行状態
 */
/** 試合の進む速さ（倍率）。FAST は投球を見せず、スコアボードだけで進める */
export type MatchSpeed = 1 | 2 | 4 | 8 | 10 | 'FAST';

export interface LiveMatchState {
  matchId: string;
  tournamentTitle: string;
  roundName: string;
  stadium: StadiumSpec;
  teamA: LiveTeam; // 先攻
  teamB: LiveTeam; // 後攻
  inning: number; // 1..30
  isBottom: boolean; // false = 表(A攻撃), true = 裏(B攻撃)
  outs: number; // 0..2
  balls: number; // 0..3
  strikes: number; // 0..2
  scoreA: number;
  scoreB: number;
  lineScoreA: number[];
  lineScoreB: number[];
  hitsA: number;
  hitsB: number;
  errorsA: number;
  errorsB: number;
  bases: LiveBases;
  offenseTactic: OffenseTactic;
  thirdRunner: ThirdRunnerOrder;
  /** 自校が守るときの指示。いま実際に敷いている隊形は shiftNow（engine.ts）で見る */
  defenseShift: DefenseShift;
  /** 相手校が守るときの隊形（cpuTactics.ts が1球ごとに決める） */
  cpuShift?: DefenseShift;
  /** 盗塁警戒（自校が守るとき）。相手校が守るときは cpuAlert を見る */
  defenseAlert: boolean;
  /** 相手校のバッテリーが、盗塁を警戒している。画面には出さない（直球や外す球の多さから読み取ってもらう） */
  cpuAlert?: boolean;
  lastPitch: PitchOutcome | null;
  /** この打席の、直前の球（緩急とコースの差を見る）。打席が変わると消える */
  prevPitch: PrevPitch | null;
  speed: MatchSpeed;
  /** ピンチ（と投手の疲れ）で一時停止する */
  pauseOnPinch: boolean;
  /** チャンスで一時停止する */
  pauseOnChance: boolean;
  autoPauseTrigger: string | null;
  isGameOver: boolean;
  /** 点差がつくとコールドゲームになる試合 */
  mercyRule: boolean;
  /** 7回制などの規則。省くと、高校野球の規則（core/matchRules.ts） */
  rules?: MatchRules;
  winnerTeamId: string | null;
  boxScoreA: Record<string, BatterBoxScore>;
  boxScoreB: Record<string, BatterBoxScore>;
  pitcherBoxA: Record<string, PitcherBoxScore>;
  pitcherBoxB: Record<string, PitcherBoxScore>;
  /** 投手の成績（回・失点・自責点・勝ち負け） */
  book: PitchingBook;
  playLog: string[];
  /** デバッグ画面からの全野手守備・送球能力一括オーバーライド */
  devDefenseOverride?: {
    reaction: number;
    fielding: number;
    arm: number;
    control: number;
    guts: number;
  };
}
