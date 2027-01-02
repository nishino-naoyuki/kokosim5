import type { TeamUniform } from '../core/types';
import { topSpeed, velocityScore } from '../core/abilities';
import {
  calcFielderThrowMetrics,
  computeDefenseAlignmentPositions,
  rushForBunt,
  extractDefenseAttributesFromTeam,
  resolveFoulFly,
  resolvePhysicalBattedBall,
  samplePhysicalBattedBallLaunch,
  outfieldExchangeSec,
  type BattedBallLaunchParams,
  type InfieldPlay,
  type InfieldThrowOptions,
  type PhysicalPlayResolution,
} from '../core/fieldingPhysics';
import { freshness, pitchLimit, tiredDrop, type TiredMap } from '../core/pitcherRest';
import { pitchSkill, pitchTypesOf } from '../core/pitchTypes';
import { samplePitchLocation, type PitchZoneLabel } from '../core/pitch';
import { clamp, Rng } from '../core/rng';
import type { Handedness, Player, Position } from '../core/types';
import { computeInfieldFielderActions } from '../render/fielderPlans';
import { headSlides, scatteredGoal, THROW_SPOTS, type PlayRunContext } from '../render/playDirector';
import { clampFieldPositionToWalls, FIELDER_CLEARANCE_BACKUP_M, FIELDER_CLEARANCE_CATCH_M, MOUND_DISTANCE, STADIUMS, type StadiumSpec } from '../render/stadium';
import type {
  BatterBoxScore,
  DefenseShift,
  LiveBases,
  LiveMatchState,
  LivePitcherState,
  LiveTeam,
  OffenseTactic,
  PaResultTile,
  PitchOutcome,
  PitcherBoxScore,
  RunnerMove,
  ThirdRunnerOrder,
  TrackingStats,
} from './types';
import { mercyLeadOf, rulesOf, stageOf, type MatchRules } from '../core/matchRules';
import { battersOf, fitPlayers, validStarters } from '../core/lineup';
import { keepBook, newBook } from './book';
import { batterUp, benchCheer, buntUp, contactOnPitch, finishSharp, hasTrait, launchTrait, pitchCost, pitcherUp, plus, tiredControl, tiredWild, type AtBat, type BenchCheer } from '../core/traits';
import { callPitch, formToday, leadOf, placeMitt } from '../core/pitchCall';
import { homeRelaySec, type InfieldHome, infieldReceiver, planDoubleOff, planHomeRelay, planInfieldHome, planLateHome, planLeadThrow, planOutfieldHome, planSecondOnGrounder, planSteal, stealOdds, relayAtSecond, returnHomeSec, runnerArrivesAt, type SecondRunnerPlay, SURE_START_SEC, sendsHome, throwsHome, tryNextBase } from './homePlay';
import { chooseInfieldThrow, type InfieldTarget } from './infieldChoice';
import { BATTER_READ, buntQuality, bunts, buntSkill, heartOf, looksStrike, pitchGap, tryBunt, USUAL_GAP, USUAL_HEART } from './batting';
import { stopSwing } from './checkSwing';
import { resolveLooseBall, type LooseBallInput, type LooseBallResult } from './looseBall';

export interface CreateMatchConfig {
  matchId: string;
  tournamentTitle: string;
  roundName: string;
  stadium: StadiumSpec;
  /** コールドゲーム（5回10点差・7回7点差）がある試合 */
  mercyRule?: boolean;
  /** 7回制などの規則。省くと、高校野球の規則 */
  rules?: MatchRules;
  teamA: {
    id: string;
    name: string;
    prefecture: string;
    isPlayerTeam: boolean;
    roster: Player[];
    /** 打順どおりのスタメンと守備位置。投手を含む9人か、指名打者を使う10人（最後が投手）。無いときは野手9人を自動で並べる */
    starters?: { playerId: string; pos: Position }[];
    tired?: TiredMap;
    restAhead?: boolean;
    /** 今日投げられる球数（選手ID → 球数）。球数制限のある大会だけ */
    allowed?: Readonly<Record<string, number>>;
    uniform: TeamUniform;
  };
  teamB: CreateMatchConfig['teamA'];
}

/** 伝令を使える回数（攻撃・守備それぞれ） */
export const MESSENGER_MAX = 3;
/** タイブレークでは、それまでに使った回数に関係なく、1つの回に攻守1回ずつ */
export const MESSENGER_TIEBREAK = 1;
export const isTiebreak = (m: Pick<LiveMatchState, 'inning' | 'rules'>): boolean => m.inning >= rulesOf(m).tiebreak;
/** 伝令を受けた選手の、1打席だけの能力の上がり幅。打者と投手で、結果への効き目がほぼ同じになる大きさ */
export const MESSENGER_BATTER_UP = { contact: 10, power: 10, eye: 10 } as const;
export const MESSENGER_PITCHER_UP = { control: 15, breaking: 15 } as const;

/** 初期チーム実戦オブジェクトの構築 */
function setupLiveTeam(cfg: CreateMatchConfig['teamA']): LiveTeam {
  const healthy = fitPlayers(cfg.roster);
  const pitchers = healthy
    .filter((p) => p.position === 'P')
    .sort((a, b) => b.abilities.control + b.abilities.arm - (a.abilities.control + a.abilities.arm));
  const fielders = healthy.filter((p) => p.position !== 'P');

  while (pitchers.length < 2 && fielders.length > 9) {
    pitchers.push(fielders.pop()!);
  }

  const batterScore = (p: Player) =>
    p.abilities.contact * 0.35 + p.abilities.power * 0.3 + p.abilities.speed * 0.15 + p.abilities.eye * 0.1 + p.abilities.guts * 0.1;
  const sorted = fielders.slice().sort((a, b) => batterScore(b) - batterScore(a));

  const starters = (cfg.starters ?? []).flatMap((st) => {
    const player = healthy.find((p) => p.id === st.playerId);
    return player ? [{ player, pos: st.pos }] : [];
  });
  const useStarters = validStarters(starters.map((st) => ({ pos: st.pos, playerId: st.player.id })));
  const batters = battersOf(starters);

  // 1〜9番の打順割り当て
  const lineup: Player[] = useStarters ? batters.map((st) => st.player) : [];
  const slots = [3, 0, 1, 2, 4, 5, 6, 7, 8];
  for (const idx of slots) {
    if (lineup.length < 9 && sorted[idx]) lineup.push(sorted[idx]);
  }
  // 足りない打順は、まだ入っていない選手で埋める（同じ選手を二度入れない）
  for (const p of [...fielders, ...healthy]) {
    if (lineup.length >= 9) break;
    if (!lineup.includes(p)) lineup.push(p);
  }
  while (lineup.length < 9 && fielders[lineup.length]) {
    lineup.push(fielders[lineup.length]);
  }
  while (lineup.length < 9 && healthy[lineup.length]) {
    lineup.push(healthy[lineup.length]);
  }

  const lineupPositions = useStarters ? batters.map((st) => st.pos) : lineup.map((p) => p.position);
  const primaryPitcher = useStarters ? starters.find((st) => st.pos === 'P')!.player : (pitchers[0] ?? lineup[0]);
  const maxStamina = pitchLimit(primaryPitcher);
  const tired = cfg.tired ?? {};
  const livePitcher: LivePitcherState = {
    player: primaryPitcher,
    pitches: 0,
    stamina: maxStamina * (1 - (tired[primaryPitcher.id] ?? 0)),
    maxStamina,
    earnedRuns: 0,
    hitsAllowed: 0,
    strikeouts: 0,
    walks: 0,
  };

  const used = new Set([primaryPitcher.id, ...lineup.map((p) => p.id)]);
  const bench = cfg.roster.filter((p) => !used.has(p.id) && !p.injury);
  const bullpen = pitchers.filter((p) => p.id !== primaryPitcher.id && !lineup.includes(p));

  const batterHistory: Record<string, PaResultTile[]> = {};
  for (const p of lineup) batterHistory[p.id] = [];

  return {
    id: cfg.id,
    name: cfg.name,
    prefecture: cfg.prefecture,
    isPlayerTeam: cfg.isPlayerTeam,
    uniform: cfg.uniform,
    capColor: cfg.uniform.capColor,
    shirtColor: cfg.uniform.shirtColor,
    pantsColor: cfg.uniform.pantsColor,
    underShirtColor: cfg.uniform.underShirtColor,
    lineup,
    lineupPositions,
    bench,
    pitcher: livePitcher,
    pitcherIndex: 0,
    bullpen,
    retired: [],
    mound: {},
    tired,
    restAhead: cfg.restAhead ?? false,
    ...(cfg.allowed ? { allowed: cfg.allowed } : {}),
    currentBatterIndex: 0,
    batterHistory,
    messagesLeft: MESSENGER_MAX,
    offenseMessagesLeft: MESSENGER_MAX,
    messengerTargetId: null,
  };
}

/** 初期ボックススコア構築 */
function initBoxScores(team: LiveTeam): Record<string, BatterBoxScore> {
  const box: Record<string, BatterBoxScore> = {};
  team.lineup.forEach((p, idx) => {
    box[p.id] = newBatterBox(p, team.lineupPositions[idx], idx);
  });
  return box;
}

function newBatterBox(p: Player, position: string, orderIndex: number): BatterBoxScore {
  return {
    playerId: p.id,
    name: `${p.name.family} ${p.name.given}`,
    position,
    orderNumber: orderIndex + 1,
    atBats: 0,
    runs: 0,
    hits: 0,
    rbi: 0,
    strikeouts: 0,
    walks: 0,
    homeRuns: 0,
  };
}

function initPitcherBox(team: LiveTeam): Record<string, PitcherBoxScore> {
  const p = team.pitcher.player;
  return {
    [p.id]: {
      playerId: p.id,
      name: `${p.name.family} ${p.name.given}`,
      inningsPitched: 0,
      hits: 0,
      runs: 0,
      earnedRuns: 0,
      walks: 0,
      strikeouts: 0,
      pitches: 0,
    },
  };
}

/**
 * リアルタイム試合インスタンス生成
 */
export function createLiveMatch(cfg: CreateMatchConfig): LiveMatchState {
  const teamA = setupLiveTeam(cfg.teamA);
  const teamB = setupLiveTeam(cfg.teamB);

  return {
    matchId: cfg.matchId,
    tournamentTitle: cfg.tournamentTitle,
    roundName: cfg.roundName,
    stadium: cfg.stadium,
    teamA,
    teamB,
    inning: 1,
    isBottom: false,
    outs: 0,
    balls: 0,
    strikes: 0,
    scoreA: 0,
    scoreB: 0,
    lineScoreA: [0],
    lineScoreB: [],
    hitsA: 0,
    hitsB: 0,
    errorsA: 0,
    errorsB: 0,
    bases: { b1: null, b2: null, b3: null },
    offenseTactic: 'NORMAL',
    thirdRunner: 'NORMAL',
    defenseShift: 'NORMAL',
    defenseAlert: false,
    lastPitch: null,
    prevPitch: null,
    speed: 2,
    pauseOnPinch: true,
    pauseOnChance: true,
    autoPauseTrigger: null,
    isGameOver: false,
    mercyRule: cfg.mercyRule ?? false,
    ...(cfg.rules ? { rules: cfg.rules } : {}),
    winnerTeamId: null,
    boxScoreA: initBoxScores(teamA),
    boxScoreB: initBoxScores(teamB),
    pitcherBoxA: initPitcherBox(teamA),
    pitcherBoxB: initPitcherBox(teamB),
    book: newBook(teamA, teamB),
    playLog: [`⚾ プレイボール！ [${cfg.tournamentTitle} - ${cfg.roundName}]`],
  };
}

// ---------------------------------------------------------------------------
// 1球采配・シミュレーション進行エンジン
// ---------------------------------------------------------------------------

/** ストレートの球速に対する球種ごとの球速差 [下限, 上限] km/h */
const PITCH_SPEED_OFFSET: Record<string, [number, number]> = {
  ストレート: [-2, 3],
  スライダー: [-14, -8],
  カーブ: [-29, -21],
  フォーク: [-14, -8],
  チェンジアップ: [-21, -14],
  シンカー: [-11, -5],
};

export { pitchTypesOf };

/** いま守っているバッテリーが、盗塁を警戒しているか。自校の指示は、相手の守備には効かない */
export function alertOn(state: LiveMatchState): boolean {
  const attack = state.isBottom ? state.teamB : state.teamA;
  return Boolean(state.cpuAlert) || (state.defenseAlert && !attack.isPlayerTeam);
}

/**
 * いま守っているチームの、実際の守備隊形。自校の指示は、相手の守備には効かない。
 * 「定位置」でも、無死・一死で一塁に走者がいれば、二遊間は併殺を狙える深さ（中間守備）まで寄る
 */
export function shiftNow(state: LiveMatchState): DefenseShift {
  const shift = state.cpuShift ?? state.defenseShift;
  return shift === 'NORMAL' && state.bases.b1 && state.outs < 2 ? 'HALFWAY' : shift;
}

/** 盗塁警戒。straight は変化球を直球に替える割合、sit は直球を待つ打者が打ちやすくなる分（ミートと、投手の球の良さの両方に効く） */
const ALERT = { straight: 0.45, sit: 6 } as const;
/** 盗塁警戒で、1球ごとに大きく外す割合（ボールの数ごと）。相手が走るかどうかは分からないまま外す */
const PITCH_OUT = [0.2, 0.2, 0.1, 0] as const;

/** 次の塁が空いていて、盗塁できる走者がいるか */
export const canSteal = ({ b1, b2, b3 }: LiveBases): boolean => Boolean((b1 && !b2) || (b2 && !b3));

/** ベンチから声を出している選手の特性。途中で退いた選手も、ベンチに残っている */
const benchOf = (team: LiveTeam): BenchCheer => benchCheer([...team.bench, ...team.bullpen, ...team.retired].filter((p) => p.traits.length && !isPlaying(team, p)));

/** いまの打席の場面。特性が効くかどうかを決めるのに使う */
export function atBatOf(state: LiveMatchState): AtBat {
  const { b1, b2, b3 } = state.bases;
  const [batting, defense] = state.isBottom ? [state.teamB, state.teamA] : [state.teamA, state.teamB];
  const batter = batting.lineup[batting.currentBatterIndex % batting.lineup.length];
  return {
    inning: stageOf(state), outs: state.outs, balls: state.balls, bottom: state.isBottom,
    first: Boolean(b1), empty: !b1 && !b2 && !b3,
    turn: (batting.batterHistory[batter.id]?.length ?? 0) + 1,
    meet: (batting.met?.[batter.id]?.[defense.pitcher.player.id] ?? 0) + 1,
    relief: Object.keys(defense.mound).some((id) => id !== defense.pitcher.player.id),
    koshien: state.stadium.name === STADIUMS.koshien.name,
    disturb: [b1, b2, b3].some((p) => p && hasTrait(p, 'DISTURB')),
    batBench: benchOf(batting), pitBench: benchOf(defense),
    scoring: Boolean(b2 || b3),
    loaded: Boolean(b1 && b2 && b3),
    lead: state.isBottom ? state.scoreB - state.scoreA : state.scoreA - state.scoreB,
    pinchHit: batting.lineupPositions[batting.currentBatterIndex % batting.lineup.length] === 'PH',
    thrown: defense.pitcher.pitches,
  };
}

/** 伝令と特性の効果を足した打者。選手本人のデータは変えない */
function batterToday(state: LiveMatchState, team: LiveTeam, batter: Player, pitcher: Player): Player {
  const told = withMessenger(team, batter, MESSENGER_BATTER_UP);
  const up = batterUp(batter, pitcher, atBatOf(state));
  if (!up.contact && !up.power && !up.eye) return told;
  const a = told.abilities;
  return { ...told, abilities: { ...a, contact: plus(a.contact, up.contact), power: plus(a.power, up.power), eye: plus(a.eye, up.eye) } };
}

const catcherOf = (team: LiveTeam): Player | undefined => team.lineup[team.lineupPositions.indexOf('C')];

/**
 * 1球投球・判定処理
 */
export function stepPitch(state: LiveMatchState, rng: Rng): PitchOutcome {
  // 投手が決まらないまま投げることはない（画面では、投手を選ぶまで次の球へ進まない）
  const defense = state.isBottom ? state.teamA : state.teamB;
  if (!state.isGameOver && (defense.needsPitcher || overPitchLimit(state, defense))) autoRelieve(state, defense);
  return state.isGameOver ? playPitch(state, rng, []) : playInAtBat(state, () => playWithRunners(state, rng));
}

/** 1球分のプレーを記録につける。これで打者と投手の対戦が終わったら、攻撃の作戦指示と両校の伝令の効果を消す */
function playInAtBat(state: LiveMatchState, play: () => PitchOutcome): PitchOutcome {
  const { isBottom } = state;
  const batting = isBottom ? state.teamB : state.teamA;
  const at = batting.currentBatterIndex;
  const batterId = batting.lineup[at % batting.lineup.length].id;
  const pitcherId = (isBottom ? state.teamA : state.teamB).pitcher.player.id;
  const turns = batting.batterHistory[batterId]?.length ?? 0;
  const outcome = keepBook(state, play);
  if ((batting.batterHistory[batterId]?.length ?? 0) > turns) {
    const met = ((batting.met ??= {})[batterId] ??= {});
    met[pitcherId] = (met[pitcherId] ?? 0) + 1;
  }
  if (batting.currentBatterIndex !== at || state.isBottom !== isBottom || state.isGameOver) {
    state.offenseTactic = 'NORMAL';
    state.thirdRunner = 'NORMAL';
    state.prevPitch = null;
    state.teamA.messengerTargetId = null;
    state.teamB.messengerTargetId = null;
  }
  return outcome;
}

/** 伝令を受けて、いま対戦している選手（攻撃中は打者、守備中は投手）。受けていなければ null */
export function messengerTarget(state: LiveMatchState, team: LiveTeam): Player | null {
  const batting = team.id === (state.isBottom ? state.teamB : state.teamA).id;
  const now = batting ? team.lineup[team.currentBatterIndex % team.lineup.length] : team.pitcher.player;
  return team.messengerTargetId === now.id ? now : null;
}

/** 伝令の効果を足した選手。選手本人のデータは変えない */
function withMessenger(team: LiveTeam, p: Player, up: Partial<Player['abilities']>): Player {
  if (team.messengerTargetId !== p.id) return p;
  const abilities = { ...p.abilities };
  for (const [key, v] of Object.entries(up) as [keyof Player['abilities'], number][]) {
    abilities[key] = Math.max(abilities[key], Math.min(100, abilities[key] + v));
  }
  return { ...p, abilities };
}

/**
 * 投球と同時にスタートを切る走者のいる塁。
 * 盗塁は次の塁が空いている走者（二塁走者を優先）、エンドランは一塁走者（二塁が空いているとき）、スクイズは三塁走者。ほかはフルカウントのとき。
 * 二死なら、押し出される走者は全員走って損がない。無死・一死では、一塁走者だけのときに走る。
 */
export function earlyStarters(state: LiveMatchState): (1 | 2 | 3)[] {
  const { b1, b2, b3 } = state.bases;
  if (state.offenseTactic === 'SQUEEZE' && b3) return [3];
  if (state.offenseTactic === 'HIT_AND_RUN' && b1 && !b2) return [1];
  if (state.offenseTactic === 'STEAL' && (b1 || b2)) {
    if (b2 && !b3) return [2];
    if (b1 && !b2) return [1];
  }
  if (state.balls !== 3 || state.strikes !== 2 || !b1) return [];
  if (bunts(state.offenseTactic)) return [];
  if (state.outs === 2) return b2 ? (b3 ? [1, 2, 3] : [1, 2]) : [1];
  return b2 || b3 ? [] : [1];
}

/** 1球。スタートを切った走者がいて三振なら、捕手がその走者を刺しにいく */
function playWithRunners(state: LiveMatchState, rng: Rng): PitchOutcome {
  const early = earlyStarters(state);
  const batting = state.isBottom ? state.teamB : state.teamA;
  const batterAt = batting.currentBatterIndex;
  const pitcher = (state.isBottom ? state.teamA : state.teamB).pitcher.player;
  const { isBottom, outs, offenseTactic: tactic } = state;
  const { thirdRunner } = state;
  const jumps = Boolean(state.bases.b3) && outs < 2 && !bunts(tactic) && !early.includes(3) && (thirdRunner === 'GAMBLE' || thirdRunner === 'GROUND_GO');
  const onBase3 = Boolean(state.bases.b3);
  const buntRush = rushesBunt(state, tactic);
  const buntJump = ([1, 2] as const).filter((b) => state.bases[`b${b}`]);
  const secondLead = Boolean(state.bases.b2) && (!bunts(tactic) || tactic === 'SAFETY_BUNT') && !early.includes(2);
  const firstLead = Boolean(state.bases.b1) && (!bunts(tactic) || tactic === 'SAFETY_BUNT') && !early.includes(1);
  const out = playPitch(state, rng, early);
  if (jumps) out.tracking.thirdJump = thirdRunner as 'GAMBLE' | 'GROUND_GO';
  // バントの構えから、バットを引いて見送った球
  if (bunts(tactic) && (out.ballResult === 'BALL' || out.ballResult === 'CALLED_STRIKE')) out.tracking.isBunt = true;
  if (bunts(tactic) && tactic !== 'SAFETY_BUNT') {
    if (buntRush) out.tracking.buntRush = true;
    if (onBase3 && tactic === 'SAFETY_SQUEEZE') out.tracking.thirdJump = 'GROUND_GO';
    out.tracking.buntJump = buntJump;
  }
  if (secondLead) out.tracking.secondLead = true;
  if (firstLead) out.tracking.firstLead = true;
  if (early.length === 0) return out;
  const called = state.isBottom === isBottom && !state.isGameOver && !out.tracking.loose
    && (out.ballResult === 'BALL' || out.ballResult === 'CALLED_STRIKE' || out.ballResult === 'SWINGING_STRIKE');
  if (tactic === 'SQUEEZE' && early[0] === 3 && called && state.bases.b3) {
    // 当てられなかったスクイズ。走ってきた三塁走者を、捕手がそのままタッチする
    state.bases.b3 = null;
    state.offenseTactic = 'NORMAL';
    state.outs++;
    out.outsAdded++;
    out.description += ' スクイズ失敗！飛び出した三塁走者がタッチアウト！';
    out.tracking.steal = { from: 3, success: false };
    checkInningProgress(state, 0);
    evaluateAutoPause(state);
    return out;
  }
  if (tactic === 'STEAL') state.offenseTactic = 'NORMAL';
  const struckOut = out.outsAdded === 1 && (out.ballResult === 'CALLED_STRIKE' || out.ballResult === 'SWINGING_STRIKE');
  const walked = called && !struckOut && batting.currentBatterIndex !== batterAt;
  const from = early[0];
  const runner = from === 3 ? null : state.bases[`b${from}`];
  const races = called && !walked && runner && (tactic === 'STEAL' || tactic === 'HIT_AND_RUN' || (struckOut && outs < 2));
  if (!races || from === 3) {
    out.tracking.earlyFrom = early;
    return out;
  }

  // 打たれなかった球。捕手がそのまま、走者を刺しにいく
  const { out: caught, ...race } = planSteal({
    runner, from, pitcher, defense: extractDefenseAttributesFromTeam(isBottom ? state.teamA : state.teamB, state.devDefenseOverride),
    alert: alertOn(state), pitchKmh: out.speedKmh, pitchOut: out.tracking.pitchOut,
    hardPitch: pitchDifficulty(out.tracking.plateX ?? 0, out.tracking.plateZ ?? 0.8),
    lateSec: tactic === 'STEAL' ? 0 : SURE_START_SEC, rng,
  });
  const to = from === 1 ? '二塁' : '三塁';
  state.bases[`b${from}`] = null;
  state.offenseTactic = 'NORMAL';
  if (caught) {
    state.outs++;
    out.outsAdded++;
  } else state.bases[from === 1 ? 'b2' : 'b3'] = runner;
  if (struckOut) out.description += caught ? ` スタートを切った${from === 1 ? '一塁' : '二塁'}走者も${to}でタッチアウト、三振ゲッツー！` : ` その間に${from === 1 ? '一塁' : '二塁'}走者は${to}へ！`;
  else if (tactic === 'HIT_AND_RUN') out.description += caught ? ' エンドランは空振りに終わり、一塁走者が二塁でタッチアウト！' : ' エンドランで走った一塁走者は、二塁へ滑り込みセーフ！';
  else out.description += caught ? ' 捕手からの矢のような送球！タッチアウト（盗塁死）！' : ' スタートを切った！快速を飛ばしてスチール成功！';
  out.tracking.steal = { from, success: !caught, race };
  if (caught) checkInningProgress(state, 0);
  evaluateAutoPause(state);
  return out;
}

function playPitch(state: LiveMatchState, rng: Rng, earlyFrom: (1 | 2 | 3)[]): PitchOutcome {
  if (state.isGameOver) {
    return {
      pitchType: 'ストレート',
      speedKmh: 140,
      ballResult: 'IN_PLAY',
      runsScored: 0,
      outsAdded: 0,
      description: '試合終了',
      tracking: { pitchType: 'ストレート', pitchSpeedKmh: 140, pitchZone: 'CENTER' },
    };
  }

  const battingTeam = state.isBottom ? state.teamB : state.teamA;
  const pitchingTeam = state.isBottom ? state.teamA : state.teamB;
  const batter = battingTeam.lineup[battingTeam.currentBatterIndex % battingTeam.lineup.length];
  const pitcherState = pitchingTeam.pitcher;
  const pitcher = pitcherState.player;
  // 伝令の効果は、投打の計算にだけ使う（記録や塁に出る選手は本人のまま）
  const batterNow = batterToday(state, battingTeam, batter, pitcher).abilities;
  const pitcherNow = withMessenger(pitchingTeam, pitcher, MESSENGER_PITCHER_UP).abilities;

  const count = { balls: state.balls, strikes: state.strikes };
  const alert = alertOn(state);
  const catcher = catcherOf(pitchingTeam);
  const lead = leadOf(catcher);
  // 捕手の読みがよいほど、よく外す
  const outRate = PITCH_OUT[Math.min(3, count.balls)];
  const pitchOut = alert && outRate > 0 && canSteal(state.bases) && rng.chance(outRate + ((catcher?.abilities.judgment ?? 50) - 50) * 0.002);
  let pitchType = callPitch(pitcher, lead, {
    ...count, prevType: state.prevPitch?.type, form: (t) => formToday(state.matchId, pitcher.id, t), batter: { abilities: batterNow, traits: batter.traits },
  }, rng);
  if (pitchOut || (alert && pitchType !== 'ストレート' && rng.chance(ALERT.straight))) pitchType = 'ストレート';

  // 基礎球速（疲労・スタミナ減退補正）
  const baseV = topSpeed(pitcher);
  const staminaRatio = Math.max(0.2, pitcherState.stamina / pitcherState.maxStamina);
  const fatigueSpeedPenalty = (1 - staminaRatio) * 6.5;
  const quickPenalty = alert ? 2.0 : 0;
  const fastballV = baseV - fatigueSpeedPenalty - quickPenalty;
  const speedRoll = rng.float(0, 1);
  // 打球の強さの計算に使う球速は従来の値のまま（球種の球速差を打撃成績に波及させない）
  const contactSpeedKmh = Math.round(
    fastballV + (pitchType === 'ストレート' ? -2 + speedRoll * 5 : -10 + speedRoll * 5),
  );
  const [offLo, offHi] = PITCH_SPEED_OFFSET[pitchType] ?? [-10, -5];
  const speedKmh = Math.round(fastballV + offLo + (offHi - offLo) * speedRoll);

  // この球種の制球とキレ。能力の「コントロール」「変化球」の代わりに使う（直球のキレは、球のノビ）
  const skill = pitchSkill(pitcher, pitchType);
  const up = pitcherUp(pitcher, batter, catcher, atBatOf(state));
  const isBreaking = pitchType !== 'ストレート';
  /** この球のキレ。伝令・特性・その日の出来も入れる */
  const sharp = clamp(skill.sharp + pitcherNow.breaking - pitcher.abilities.breaking + up.breaking + formToday(state.matchId, pitcher.id, pitchType) + finishSharp(pitcher, count.strikes, isBreaking), 0, 110);
  const ctrl = clamp(skill.control + pitcherNow.control - pitcher.abilities.control + up.control + tiredControl(pitcher, staminaRatio), 0, 100);

  // 物理座標ベースの投球コース生成 ＆ 実寸ストライクゾーン判定
  const batterSide: 'R' | 'L' =
    batter.bats === 'S' ? (pitcher.throws === 'R' ? 'L' : 'R') : batter.bats;
  const aimed = samplePitchLocation({
    control: ctrl,
    // しり上がりの投手は、疲れても制球が乱れない（球速とキレは落ちる）
    staminaRatio: 1 - (1 - staminaRatio) * tiredWild(pitcher),
    condition: pitcher.condition,
    pitchType,
    count,
    batterSide,
    pitcherThrows: pitcher.throws,
    rand: () => rng.next(),
    mitt: (aim) => placeMitt(aim, lead, {
      type: pitchType, ...count, batter: { abilities: batterNow, traits: batter.traits }, wantsGrounder: Boolean(state.bases.b1) && state.outs < 2,
    }, () => rng.next()),
  });
  // ウエスト：打者の届かない外の高めへ、わざと外す
  const pitchLoc: typeof aimed = pitchOut
    ? { ...aimed, plateX: (batterSide === 'R' ? 1 : -1) * rng.float(0.8, 1), plateZ: rng.float(1.2, 1.45), inStrikeZone: false, zone: 'BALL', missDistanceM: 0.6, isHitByPitch: false }
    : aimed;
  const inStrikeZone = pitchLoc.inStrikeZone;
  const zone: TrackingStats['pitchZone'] = pitchLoc.zone;
  const pitchMeta = {
    pitchType,
    pitchSpeedKmh: speedKmh,
    pitchZone: zone,
    plateX: pitchLoc.plateX,
    plateZ: pitchLoc.plateZ,
    inStrikeZone,
    batterSide,
    pitchBreaking: Math.min(100, sharp),
    ...(pitchOut ? { pitchOut } : {}),
  };

  const thisPitch = { speedKmh, plateX: pitchLoc.plateX, plateZ: pitchLoc.plateZ, type: pitchType };
  /** 直前の球との緩急・コースの差。ふだんより大きければ正 */
  const gap = pitchGap(state.prevPitch, thisPitch) - USUAL_GAP;
  state.prevPitch = thisPitch;

  // 投球数・スタミナ消費
  pitcherState.pitches++;
  pitcherState.stamina = Math.max(0, pitcherState.stamina - (alert ? 1.15 : 1.0) * pitchCost(pitcher));

  // 投手ボックススコアの更新
  const pBox = state.isBottom ? state.pitcherBoxA : state.pitcherBoxB;
  if (!pBox[pitcher.id]) {
    pBox[pitcher.id] = {
      playerId: pitcher.id,
      name: `${pitcher.name.family} ${pitcher.name.given}`,
      inningsPitched: 0,
      hits: 0,
      runs: 0,
      earnedRuns: 0,
      walks: 0,
      strikeouts: 0,
      pitches: 0,
    };
  }
  pBox[pitcher.id].pitches = pitcherState.pitches;

  // -------------------------------------------------------------------------
  // 申告敬遠
  // -------------------------------------------------------------------------
  if (state.offenseTactic !== 'NORMAL' && (state.defenseShift as string) === 'INTENTIONAL_WALK') {
    const outcome = handleWalk(state, batter, battingTeam, pBox[pitcher.id], '申告敬遠');
    state.defenseShift = 'NORMAL';
    return outcome;
  }

  // -------------------------------------------------------------------------
  // 物理的デッドボール（打者の体方向へ大きく抜けた球）
  // -------------------------------------------------------------------------
  if (pitchLoc.isHitByPitch) {
    return handleDeadBall(state, batter, battingTeam, pBox[pitcher.id], pitchType, speedKmh, 'デッドボール（死球）！出塁', pitchMeta);
  }

  // -------------------------------------------------------------------------
  // スイング判断（打者の選球眼 × 実際の投球座標 × カウント進行）
  // -------------------------------------------------------------------------
  const batterEye = batterNow.eye ?? 50;
  // ゾーン外れ距離に応じたボール球スイング係数（際どい球は振りやすく、大外れは振らない）
  const chaseProximity = inStrikeZone ? 1.0 : Math.exp(-pitchLoc.missDistanceM / 0.19);
  // 打者の選球眼（eye）が良いほどボール球に手を出さず、悪い（悪球打ち）ほど振ってしまう
  const eyeFactor = (50 - batterEye) * 0.0032;
  // カウントに応じた選球補正（3ボール時は見極め、2ストライク時はカット・警戒）
  const countBallSwingBonus = count.balls === 3 ? -0.14 : count.strikes === 2 ? 0.14 : 0;
  const baseBallSwingProb = clamp((0.38 * chaseProximity) + eyeFactor + countBallSwingBonus, 0.02, 0.48);

  const velScore = velocityScore(pitcher);
  const breakScore = sharp;
  const ctrlScore = ctrl;
  /** 盗塁を警戒すると直球が増えるので、打者は直球を待って打てる */
  const sit = alert && pitchType === 'ストレート' ? ALERT.sit : 0;
  // 体力が残り少なくなると、球のキレと力が落ちる
  const pitcherStuff = breakScore * 0.50 + velScore * 0.35 + ctrlScore * 0.15 - sit - tiredDrop(pitcherState.stamina / pitcherState.maxStamina);

  // 追い込まれた打者が、手が出ずに見逃すかは、投手の球の良さと打者の選球眼の差で決まる
  const calledKDefenseBonus = (batterEye - pitcherStuff) * 0.0035;
  const twoStrikeSwingBonus = count.strikes === 2 ? 0.22 + calledKDefenseBonus : 0;
  // ど真ん中付近は積極的に振り、ギリギリのコーナーはやや見逃しやすい
  const centerBonus = zone === 'CENTER' ? 0.08 : 0;

  /** 低めの変化球らしさ（0〜1）。ストライクゾーンの低めから、その下のボール球まで */
  const lowBreak = pitchType === 'ストレート' ? 0 : BATTER_READ.lowness(pitchLoc.plateZ) * (0.55 + 0.45 * (breakScore / 60));
  // 追い込まれるまでは、打てる球を待つ。目のいい打者ほど初球から手を出さない
  const wait = count.strikes === 2 ? 0 : (count.strikes === 0 ? BATTER_READ.waitEarly : BATTER_READ.waitOne) + (batterEye - 50) * 0.0035;
  let swingProb = inStrikeZone
    ? clamp(
        0.65 - wait +
          centerBonus +
          twoStrikeSwingBonus +
          (count.strikes === 2 ? (batterEye - 50) * 0.002 : 0) -
          (count.balls === 3 && count.strikes === 0 ? 0.38 : 0),
        0.12,
        0.98,
      )
    : // 目のいい打者は、落ちてボールになる球を見送る。悪い打者は追いかける
      clamp(
        baseBallSwingProb * (count.strikes === 2 ? 1 : BATTER_READ.earlyBall) * (1 + lowBreak * (50 - batterEye) * 0.013 + lowBreak * 0.12) +
          // 追い込まれると、ストライクからボールになる球に手が出る
          (count.strikes === 2 ? BATTER_READ.chaseTwoStrikes : BATTER_READ.chaseEarly) * chaseProximity * clamp(1 + (50 - batterEye) * 0.012, 0.3, 1.7) *
            looksStrike({ pitchType, plateX: pitchLoc.plateX, plateZ: pitchLoc.plateZ, breaking: breakScore, throws: pitcher.throws }),
        0.02,
        0.85,
      );
  const tactic = state.offenseTactic;

  if (tactic === 'STEAL' && count.strikes < 2 && earlyFrom.length > 0) {
    swingProb = 0; // 走者を助けて見送る。追い込まれていれば、ふつうに打つ
  } else if (tactic === 'PATIENCE') {
    swingProb = 0.0; // 待球
  } else if (tactic === 'AGGRESSIVE' && count.balls === 0 && count.strikes === 0) {
    swingProb = inStrikeZone ? 0.95 : 0.45 * chaseProximity; // 積極打法・初球
  } else if (tactic === 'LOW_BALL' && (zone === 'LOW_IN' || zone === 'LOW_OUT' || (!inStrikeZone && pitchLoc.plateZ < 0.55))) {
    swingProb *= 0.4;
  } else if (tactic === 'HIGH_BALL' && (zone === 'HIGH_IN' || zone === 'HIGH_OUT' || (!inStrikeZone && pitchLoc.plateZ > 0.95))) {
    swingProb *= 0.4;
  } else if (tactic === 'HIT_AND_RUN') {
    // 走者が走っているので、届く球なら必ず打ちにいく
    swingProb = inStrikeZone ? 0.98 : 0.35 + 0.6 * chaseProximity;
  }

  /** バントの構えから、バットを引くか、当てるか */
  const offered = bunts(tactic)
    ? tryBunt({ tactic, skill: buntSkill(state, batterNow, buntUp(batter)), eye: batterEye, stuff: pitcherStuff, inZone: inStrikeZone, proximity: chaseProximity, rng })
    : null;
  // ウエストには、バットが届かない
  const bunt = pitchOut && offered && offered !== 'TAKE' ? 'MISS' : offered;
  const swings = bunt ? bunt !== 'TAKE' : rng.chance(swingProb);

  /** 打たなかった球の結果を返す前に、捕手が逸らしたかを見る */
  const settle = (third: boolean, make: (reached: boolean) => PitchOutcome): PitchOutcome => {
    const before = { ...state.bases };
    const outsBefore = state.outs;
    const passed = pitchOut ? null : resolvePassedPitch(state, batter, pitchingTeam, pitchLoc.plateX, pitchLoc.plateZ, third, rng);
    const out = make(Boolean(passed?.moves.some((m) => m.from === 0)));
    if (!passed) return out;
    // 球が逸れたら、みんなが球を追うので、ハーフスイングの見せ場にはしない
    delete out.tracking.checkSwing;
    out.description = out.description.replace(/^ハーフスイングを(止めて|取られて)、/, '');
    return applyPassedPitch(state, before, batter, passed, out, outsBefore);
  };

  /** ゾーンを外れた球への、出かかったバット。走者がスタートを切った球と、作戦で打ち方が決まっている球では起きない */
  const checked = (notice: 'EARLY' | 'LATE'): PitchMetaLite => {
    if (inStrikeZone || bunt || pitchOut || earlyFrom.length > 0 || tactic === 'PATIENCE' || tactic === 'HIT_AND_RUN' || tactic === 'STEAL') return pitchMeta;
    // 試合の乱数を使うと、ほかの結果まで変わってしまうので、投球の位置から決める
    const own = new Rng(`check:${batter.id}:${pitchMeta.plateX}:${pitchMeta.plateZ}:${speedKmh}`);
    if (!own.chance(notice === 'EARLY' ? CHECK_SWING.early * chaseProximity : CHECK_SWING.late)) return pitchMeta;
    const half = stopSwing({ speedKmh, proximity: chaseProximity, eye: batterEye, power: batterNow.power, side: batterSide, notice, rng: own });
    return half ? { ...pitchMeta, checkSwing: half } : pitchMeta;
  };

  /** ボール。四つめなら四球 */
  const callBall = (meta: PitchMetaLite): PitchOutcome => {
    state.balls++;
    // 相手校が警戒していることは、文では教えない。配球から読み取ってもらう
    const waste = pitchOut && !battingTeam.isPlayerTeam ? 'ウエスト！' : '';
    const held = meta.checkSwing ? 'ハーフスイングを止めて、' : '';
    if (state.balls >= 4) {
      return handleWalk(state, batter, battingTeam, pBox[pitcher.id], `${held}四球で歩く！`, meta);
    }
    return settle(false, () => makePitchResult(pitchType, speedKmh, 'BALL', 0, 0, `${held}${waste}ボール！（${state.balls}B-${state.strikes}S）`, { ...meta }));
  };

  /** 空振り。三つめなら三振 */
  const callSwing = (meta: PitchMetaLite): PitchOutcome => {
    state.strikes++;
    const half = meta.checkSwing ? 'ハーフスイングを取られて、' : '';
    if (state.strikes >= 3) {
      return settle(true, (reached) => handleStrikeout(state, batter, battingTeam, pBox[pitcher.id], `${half}空振り三振！`, 'SWINGING_STRIKE', meta, reached));
    }
    return settle(false, () => makePitchResult(pitchType, speedKmh, 'SWINGING_STRIKE', 0, 0, `${half}空振りストライク！（${state.balls}B-${state.strikes}S）`, { ...meta }));
  };

  // 1. スイングなし（見逃し）
  if (!swings) {
    if (inStrikeZone) {
      state.strikes++;
      if (state.strikes >= 3) {
        return settle(true, (reached) => handleStrikeout(state, batter, battingTeam, pBox[pitcher.id], '見逃し三振！', 'CALLED_STRIKE', pitchMeta, reached));
      }
      return settle(false, () => makePitchResult(pitchType, speedKmh, 'CALLED_STRIKE', 0, 0, `見逃しストライク！（${state.balls}B-${state.strikes}S）`, {
        ...pitchMeta,
      }));
    }
    // ボールと見切ったが、出かかったバットを止めきれないこともある
    const meta = checked('EARLY');
    return meta.checkSwing?.swung ? callSwing(meta) : callBall(meta);
  }

  if (bunt === 'MISS' || bunt === 'FOUL') {
    // 追い込まれてからのバントは、ファウルでも三振になる（スリーバント失敗）
    const last = state.strikes === 2;
    const side = rng.chance(0.5) ? 1 : -1;
    const back = bunt === 'FOUL' && rng.chance(0.45);
    if (back) {
      // 小フライになったバントは、捕手や一・三塁手が捕ればアウト
      const hit: BattedBallLaunchParams = {
        exitVelocityKmh: Math.round(rng.float(38, 62)), launchAngleDeg: Number(rng.float(35, 74).toFixed(1)), sprayAngleDeg: Number((side * rng.float(60, 168)).toFixed(1)),
      };
      const caught = catchFoul(state, batter, pitchingTeam, hit, rng);
      if (caught) {
        const out = resolveInPlay(state, batter, battingTeam, pitchingTeam, pitchType, speedKmh, contactSpeedKmh, zone, tactic, pitcherStuff, rng, pitchMeta, earlyFrom, { launch: hit, phys: caught });
        out.tracking.isBunt = true;
        return out;
      }
      if (!last) {
        state.strikes++;
        return makePitchResult(pitchType, speedKmh, 'FOUL', 0, 0, `バントはファウル！（${state.balls}B-${state.strikes}S）`, {
          ...pitchMeta, ...hit, trajectoryType: 'FLY', isBunt: true, defenseShift: shiftNow(state),
        });
      }
    }
    if (bunt === 'FOUL' && !last) {
      state.strikes++;
      return makePitchResult(pitchType, speedKmh, 'FOUL', 0, 0, `バントはファウル！（${state.balls}B-${state.strikes}S）`, {
        ...pitchMeta,
        exitVelocityKmh: Math.round(rng.float(38, 62)),
        launchAngleDeg: Number(rng.float(-12, 12).toFixed(1)),
        sprayAngleDeg: Number((side * rng.float(48, 70)).toFixed(1)),
        trajectoryType: 'GROUNDER',
        isBunt: true,
        defenseShift: shiftNow(state),
      });
    }
    state.strikes++;
    const res = last
      ? settle(true, (reached) => handleStrikeout(state, batter, battingTeam, pBox[pitcher.id], bunt === 'FOUL' ? 'スリーバント失敗、三振！' : 'バントは空振り、三振！', 'SWINGING_STRIKE', pitchMeta, reached))
      : settle(false, () => makePitchResult(pitchType, speedKmh, 'SWINGING_STRIKE', 0, 0, `バントは空振り！（${state.balls}B-${state.strikes}S）`, { ...pitchMeta }));
    res.tracking.isBunt = true;
    return res;
  }

  // 2. スイングあり（コンタクト判定）
  const outward = pitchLoc.plateX * (batterSide === 'R' ? 1 : -1);
  const away = outward > 0.06;
  const batterContact = batterNow.contact + contactOnPitch(batter, { ...count, plateZ: pitchLoc.plateZ, away, inside: outward < -0.06, breaking: isBreaking, outside: !inStrikeZone }) + sit + (tactic === 'CONTACT' ? 25 : 0) - (tactic === 'POWER' ? 18 : 0);

  // 2ストライク時の決め球補正（空振り誘導）。投手の球の良さと、打者のミートの差で決まる
  const twoStrikeBonus = count.strikes === 2 ? (pitcherStuff - batterContact) * 0.0042 : 0;

  // コンタクト確率（バットに当たる確率）
  const contactDiff = (batterContact - pitcherStuff) * 0.0078;
  const baseContact = zone === 'BALL' ? BATTER_READ.contactBall : BATTER_READ.contactZone;
  // 低めの変化球は、バットの下を抜けやすい。ミートの高い打者は、それでも当てる
  const lowMiss = lowBreak * clamp(0.42 - batterContact * 0.0042, 0.02, 0.4);
  // 緩急やコースの差が大きいほど、タイミングと目線がずれる。ミートの高い打者ほど崩れにくい
  const offTiming = gap * BATTER_READ.gapMiss * clamp(1.4 - batterContact * 0.008, 0.6, 1.4);
  const sweet = (heartOf(pitchLoc.plateX, pitchLoc.plateZ) - USUAL_HEART) * BATTER_READ.heartHit;
  const contactProb = clamp(baseContact + contactDiff + sweet - twoStrikeBonus - lowMiss - offTiming + (tactic === 'HIT_AND_RUN' ? 0.05 : 0), 0.1, 0.99);

  if (pitchOut || (bunt !== 'FAIR' && !rng.chance(contactProb))) {
    // 空振り。途中で気づいて止めようとし、間に合えばボール
    const meta = checked('LATE');
    return meta.checkSwing && !meta.checkSwing.swung ? callBall(meta) : callSwing(meta);
  }

  // 3. バットに当たった（ファウル vs フェアインプレー）
  // いい打者ほど、追い込まれてから打ちにくい球をファウルにして粘る。
  // 低めの変化球は、ミートだけ高ければファウルで逃げるのがやっと。選球眼も高ければ、前へ打ち返せる
  const grit = count.strikes === 2 ? clamp(((batterContact + batterEye) / 2 - 50) * BATTER_READ.grit, -0.1, 0.2) : 0;
  const isFoul = bunt !== 'FAIR' && rng.chance(clamp(BATTER_READ.foul + grit + lowBreak * clamp((batterContact - 35) * 0.006, 0, 0.3) * clamp((95 - batterEye) / 45, 0, 1), 0.25, 0.78));
  if (isFoul) {
    const hit = sampleFoulLaunch(contactSpeedKmh, rng);
    const caught = catchFoul(state, batter, pitchingTeam, hit, rng);
    if (caught) {
      return resolveInPlay(state, batter, battingTeam, pitchingTeam, pitchType, speedKmh, contactSpeedKmh, zone, tactic, pitcherStuff, rng, pitchMeta, earlyFrom, { launch: hit, phys: caught });
    }
    if (state.strikes < 2) state.strikes++;
    return makePitchResult(pitchType, speedKmh, 'FOUL', 0, 0, `ファウルボール！（${state.balls}B-${state.strikes}S）`, {
      ...pitchMeta,
      ...hit,
      trajectoryType: hit.launchAngleDeg < 10 ? 'GROUNDER' : 'FLY',
      defenseShift: shiftNow(state),
    });
  }

  // 4. インプレー打球発生！（打球初期条件のみを生成し、物理軌道と9野手の足・肩・反応から結果を決定）
  return resolveInPlay(state, batter, battingTeam, pitchingTeam, pitchType, speedKmh, contactSpeedKmh, zone, tactic, pitcherStuff + gap * BATTER_READ.gapWeak, rng, pitchMeta, earlyFrom);
}

/**
 * ファウルの打球の、出だしの速さと向き。バットの上側に当たって上がった球ほど、速さが落ちて高く上がる。
 * 捕られるかどうかは、ここでは決めない（catchFoul）
 */
function sampleFoulLaunch(contactSpeedKmh: number, rng: Rng): BattedBallLaunchParams {
  const side = rng.chance(0.5) ? 1 : -1;
  const kind = rng.next();
  const make = (spray: number, angle: number, speed: number): BattedBallLaunchParams => ({
    exitVelocityKmh: Math.round(speed), launchAngleDeg: Number(angle.toFixed(1)), sprayAngleDeg: Number((side * spray).toFixed(1)),
  });
  // 後ろへ切れる
  if (kind < FOUL.back) return make(rng.float(122, 170), rng.float(28, 54), rng.float(88, 122));
  // 真上に近い小フライ。向きはまちまち
  if (kind < FOUL.back + FOUL.pop) {
    const angle = rng.float(54, 84);
    return make(rng.float(46, 178), angle, rng.float(78, 122) - (angle - 54) * 0.35);
  }
  // 一塁側・三塁側へ上がる。少しだけ切れる打球ほど多い
  if (kind < FOUL.back + FOUL.pop + FOUL.side) return make(46 + 38 * rng.next() ** 1.6, rng.float(20, 54), contactSpeedKmh * rng.float(0.72, 0.98));
  return make(rng.float(47, 58), rng.float(-4, 18), contactSpeedKmh * rng.float(0.85, 1.05));
}

/** ファウルの打球の種類の割合。残りは、線の外へ切れるゴロとライナー */
const FOUL = { back: 0.27, pop: 0.05, side: 0.36 } as const;

/** ファウルの飛球を、守りの9人のだれかが捕れるか */
function catchFoul(state: LiveMatchState, batter: Player, pitchingTeam: LiveTeam, launch: BattedBallLaunchParams, rng: Rng): PhysicalPlayResolution | null {
  if (launch.launchAngleDeg < 12) return null;
  const { b1, b2, b3 } = state.bases;
  return resolveFoulFly({
    ...launch,
    stadium: state.stadium,
    defenseShift: shiftNow(state),
    defenseAttrs: extractDefenseAttributesFromTeam(pitchingTeam, state.devDefenseOverride),
    batterSpeed: batter.abilities.speed ?? 50,
    batterAccel: batter.abilities.accel ?? 50,
    batterReaction: batter.abilities.reaction ?? 50,
    batterBats: batter.bats ?? 'R',
    outs: state.outs,
    bases: { b1: Boolean(b1), b2: Boolean(b2), b3: Boolean(b3) },
    rng,
  });
}

// ---------------------------------------------------------------------------
// インプレー打球処理（完全物理主導判定）
// ---------------------------------------------------------------------------

function resolveInPlay(
  state: LiveMatchState,
  batter: Player,
  battingTeam: LiveTeam,
  pitchingTeam: LiveTeam,
  pitchType: string,
  speedKmh: number,
  contactSpeedKmh: number,
  zone: TrackingStats['pitchZone'],
  tactic: OffenseTactic,
  pitcherStuff: number,
  rng: Rng,
  pitchMeta: PitchMetaLite,
  /** 投球と同時にスタートを切った走者のいる塁 */
  earlyFrom: (1 | 2 | 3)[],
  /** 捕られたファウルフライ。打球と捕り方は、もう決まっている */
  foul?: { launch: BattedBallLaunchParams; phys: PhysicalPlayResolution },
): PitchOutcome {
  // カウントリセット
  state.balls = 0;
  state.strikes = 0;

  // バント処理（送りバント・スクイズは打数に含めない）
  if (!foul && (tactic === 'BUNT' || tactic === 'SQUEEZE' || tactic === 'SAFETY_SQUEEZE')) {
    return resolveBunt(state, batter, battingTeam, pitchingTeam, tactic, rng, pitchMeta, speedKmh);
  }

  // ボックススコア打数+1
  const bBox = (state.isBottom ? state.boxScoreB : state.boxScoreA)[batter.id];
  if (bBox) bBox.atBats++;

  // 1. バットに当たった瞬間の物理初期条件（初速・仰角・スプレー角）のみをサンプリング
  const thrower = pitchingTeam.pitcher.player;
  const launch = foul?.launch ?? samplePhysicalBattedBallLaunch({
    batter: batterToday(state, battingTeam, batter, thrower),
    pitcherStuff,
    pitchSpeedKmh: contactSpeedKmh,
    zone,
    tactic,
    heart: pitchMeta.plateX === undefined || pitchMeta.plateZ === undefined ? 0 : heartOf(pitchMeta.plateX, pitchMeta.plateZ) - USUAL_HEART,
    ...(batter.traits.length || thrower.traits.length ? {
      trait: launchTrait(batter, thrower, { away: (pitchMeta.plateX ?? 0) * (pitchMeta.batterSide === 'L' ? -1 : 1) > 0.06, middle: zone === 'CENTER' }),
    } : {}),
    rng,
  });
  if (!foul && tactic === 'SAFETY_BUNT' && buntQuality(buntSkill(state, withMessenger(battingTeam, batter, MESSENGER_BATTER_UP).abilities, buntUp(batter)), rng) !== 'GOOD') {
    // うまく転がせず、投手の正面へ強く行く
    launch.sprayAngleDeg = Number(rng.float(-13, 13).toFixed(1));
    launch.exitVelocityKmh = Math.round(rng.float(54, 68));
  }

  // 2. 守備側9ポジションの実能力と守備シフトを用いて物理軌道＆捕球・送球タイムを解決
  const defenseAttrs = extractDefenseAttributesFromTeam(pitchingTeam, state.devDefenseOverride);
  const shift = shiftNow(state);
  const basesBefore: LiveBases = { ...state.bases };
  const outsBefore = state.outs;
  const order: ThirdRunnerOrder = state.bases.b3 && state.outs < 2 ? state.thirdRunner : 'NORMAL';
  const gamble = order === 'GAMBLE';
  const jump = order === 'GAMBLE' || order === 'GROUND_GO' ? order : undefined;
  const jumpOf2 = earlyFrom.includes(2) ? undefined : 'LEAD' as const;
  const jumpOf1 = earlyFrom.includes(1) ? undefined : 'LEAD1' as const;
  /** ゴロで本塁へ走った三塁走者 */
  let b3Breaks = false;
  /** 送球が離れるのを見てから、本塁へ走り出した */
  let b3Late: { goSec: number; waitM: number } | null = null;
  /** 内野手が本塁へ投げたらどうなるか */
  let homePlay: { plan: InfieldHome; arriveSec: number; forced: boolean } | null = null;
  const contextOf = (p: InfieldPlay): PlayRunContext => ({
    outcome: 'GROUNDOUT', isFoul: false, bats: batter.bats === 'L' ? 'L' : 'R', firstBaseArrivalSec: p.firstBaseArrivalSec, interceptSec: p.interceptTimeSec,
    firstImpactSec: p.sim.firstImpactTimeSec, hasInfieldThrow: true, ballAtBase: {}, outsBefore, isAirBall: p.trajectoryType !== 'GROUNDER',
  });
  /** 無死・一死の内野ゴロ。三塁走者が走るかどうかと、捕った野手の投げ先 */
  const chooseThrow = (o: InfieldThrowOptions): InfieldTarget => {
    if (outsBefore >= 2) return 1;
    const { b1, b2, b3 } = basesBefore;
    const forced = Boolean(b1 && b2 && b3);
    if (b3) {
      const plan = planInfieldHome(o.play, defenseAttrs, state.stadium, forced, rng, o.transferSec);
      const arriveSec = runnerArrivesAt(contextOf(o.play), b3, 3, 4, earlyFrom.includes(3), plan.tagSec, jump);
      // 一・三塁なら、走れば併殺をくずせるので、三塁走者は思いきって走る
      const margin = plan.expectSec - arriveSec + (b1 && !b2 ? 0.3 : 0);
      b3Breaks = forced || (order === 'CAREFUL' ? margin > 0.45 : order !== 'NORMAL' || sendsHome(margin, outsBefore, 3, rng));
      if (b3Breaks) homePlay = { plan, arriveSec, forced };
    }
    const seen = homePlay as { plan: InfieldHome; arriveSec: number } | null;
    const blur = 0.06 + (100 - defenseAttrs[o.play.primaryFielderRole].judgment) * 0.002;
    const read = (sec: number) => sec + rng.float(-blur, blur);
    const batterSec = o.play.firstBaseArrivalSec;
    return chooseInfieldThrow({
      first: read(batterSec - o.firstSec),
      second: o.secondSec === undefined || o.b1ArriveSec === undefined ? null : read(o.b1ArriveSec - o.secondSec),
      relay: o.relaySec === undefined ? null : read(batterSec - o.relaySec),
      home: seen && read(seen.arriveSec - seen.plan.expectSec),
      homeRelay: seen && forced ? read(batterSec - homeRelaySec(defenseAttrs, seen.plan.expectSec)) : null,
    }, {
      outs: outsBefore as 0 | 1, b1: Boolean(b1), b2: Boolean(b2), b3: Boolean(b3), b3Goes: b3Breaks, inning: stageOf(state), isBottom: state.isBottom,
      lead: state.isBottom ? state.scoreA - state.scoreB : state.scoreB - state.scoreA, shift: state.cpuShift ?? state.defenseShift,
    });
  };
  let phys = foul?.phys ?? resolvePhysicalBattedBall({
    exitVelocityKmh: launch.exitVelocityKmh,
    launchAngleDeg: launch.launchAngleDeg,
    sprayAngleDeg: launch.sprayAngleDeg,
    stadium: state.stadium,
    defenseShift: shift,
    defenseAttrs,
    batterSpeed: batter.abilities.speed ?? 50,
    batterAccel: batter.abilities.accel ?? 50,
    batterReaction: batter.abilities.reaction ?? 50,
    batterJudgment: batter.abilities.judgment ?? 50,
    batterBats: batter.bats ?? 'R',
    outs: state.outs,
    bases: {
      b1: Boolean(state.bases.b1),
      b2: Boolean(state.bases.b2),
      b3: Boolean(state.bases.b3),
    },
    b1ArriveSec: (play, ballSec) => runnerArrivesAt(contextOf(play), basesBefore.b1!, 1, 2, earlyFrom.includes(1), ballSec, jumpOf1),
    chooseThrow,
    rng,
  });

  let homeThrow: TrackingStats['homeThrow'];
  let batterReached: 1 | 2 | 3 | 4 | null = null;
  let inPlayOutcome: PitchOutcome['inPlayOutcome'] = phys.inPlayOutcome;
  let desc = phys.description;
  let runsScored = 0;
  let outsAdded = 0;
  /** 先の塁でアウトになった走者 */
  let cutDown: { from: 1 | 2 | 3; at: 2 | 3 | 4 } | null = null;
  /** 内野ゴロで、押し出されない二塁走者がどうするか */
  let second: SecondRunnerPlay | null = null;
  /** 二塁打を狙った打者が、二塁でアウトになった */
  let stretched = false;
  /** 外野からの返球で、一塁走者が二塁で封殺された */
  let forcedAtSecond = false;
  let doubledOff: TrackingStats['doubledOff'];
  const planCtx: PlayRunContext = {
    outcome: phys.inPlayOutcome,
    isFoul: false,
    bats: batter.bats === 'L' ? 'L' : 'R',
    firstBaseArrivalSec: phys.firstBaseArrivalSec,
    interceptSec: phys.interceptTimeSec,
    firstImpactSec: phys.sim.firstImpactTimeSec,
    hasInfieldThrow: phys.hasInfieldThrow,
    ballAtBase: {},
    outsBefore,
    isAirBall: phys.trajectoryType !== 'GROUNDER',
  };

  /** プレーの前の、攻撃側の得点差 */
  const leadBefore = state.isBottom ? state.scoreB - state.scoreA : state.scoreA - state.scoreB;

  /** 安打での進塁。二塁（二塁打なら一塁）の走者が本塁を狙い、際どければ外野手がバックホームする */
  const advanceOnHit = (kind: '1B' | '2B' | '3B'): { runs: number; note: string } => {
    const { bases } = state;
    // 内野安打と強襲安打は、球がすぐ近くにあるので1つずつ
    if (kind === '1B' && (phys.hasInfieldThrow || phys.deflected || phys.throwReleaseSec === undefined)) {
      // 押し出されない二塁走者は、三塁へ走ると決めたときだけ進む
      const stays = second && !second.goes ? bases.b2 : null;
      if (stays) bases.b2 = null;
      const adv = advanceBasesOnError(bases, batter);
      if (stays) bases.b2 = stays;
      return { ...adv, note: '' };
    }
    const { b1, b2, b3 } = bases;
    let runs = (b3 ? 1 : 0) + (kind !== '1B' && b2 ? 1 : 0) + (kind === '3B' && b1 ? 1 : 0);
    let note = '';
    bases.b1 = bases.b2 = bases.b3 = null;
    const start = { b2, b3 };
    let leadHome = 0;
    /** 本塁を狙う走者。狙わなければ三塁に止まる */
    const lead = kind === '1B' ? b2 : kind === '2B' ? b1 : null;
    if (phys.groundRule) {
      // エンタイトル二塁打。一塁走者は三塁で止まる
      bases.b3 = b1;
      bases.b2 = batter;
      return { runs, note };
    }
    const from = kind === '1B' ? 2 : 1;
    if (lead) {
      const home = planOutfieldHome(phys, defenseAttrs, phys.throwReleaseSec! - phys.interceptTimeSec, Boolean(phys.isDeepChase), rng);
      const arrive = runnerArrivesAt(planCtx, lead, from, 4, earlyFrom.includes(from), home.tagSec, from === 2 ? jumpOf2 : jumpOf1);
      const margin = home.expectSec - arrive;
      if (!sendsHome(margin, outsBefore, from, rng, defenseAttrs[phys.primaryFielderRole])) {
        bases.b3 = lead;
      } else if (!throwsHome(margin)) {
        runs++;
        leadHome = arrive;
      } else {
        homeThrow = home.homeThrow;
        if (home.wild || arrive <= home.tagSec) {
          runs++;
          note = ' バックホームも、走者の足が勝った！';
        } else {
          state.outs++;
          outsAdded++;
          cutDown = { from, at: 4 };
          note = ' 好返球のバックホーム！本塁でタッチアウト！';
        }
      }
    }
    if (kind === '1B') {
      if (b1) {
        const third = !bases.b3 && state.outs < 3 ? tryNextBase({
          ctx: planCtx, phys, defense: defenseAttrs, runner: b1, from: 1, to: 3, early: earlyFrom.includes(1), jump: jumpOf1,
          transferSec: phys.throwReleaseSec! - phys.interceptTimeSec, isDeepChase: Boolean(phys.isDeepChase), throwGoesHome: homeThrow !== undefined, rng,
        }) : null;
        if (third?.goes) {
          if (third.thrown) homeThrow = third.thrown.homeThrow;
          if (third.out) {
            cutDown = { from: 1, at: 3 };
            state.outs++;
            outsAdded++;
            note += ' 三塁を狙った一塁走者は、好返球でタッチアウト！';
            if (state.outs >= 3 && leadHome > third.arriveSec) {
              // 3つ目のアウトより、本塁を踏むのが遅かった
              runs--;
              bases.b3 = lead;
            }
          } else {
            bases.b3 = b1;
            if (third.thrown) note += ' 一塁走者は一気に三塁へ！返球より先に滑り込んだ！';
          }
        } else if (!homeThrow && relayAtSecond(phys) < runnerArrivesAt(planCtx, b1, 1, 2, earlyFrom.includes(1), relayAtSecond(phys), jumpOf1)) {
          // 強い当たりが外野手の正面へ行き、返球が一塁走者より先に二塁へ着いた
          forcedAtSecond = true;
          cutDown = { from: 1, at: 2 };
          state.outs++;
          outsAdded++;
          if (state.outs >= 3) {
            // フォースアウトが3つ目なら、その間の生還は認められない
            runs = 0;
            [bases.b2, bases.b3] = [start.b2, start.b3];
          }
        } else bases.b2 = b1;
      }
      bases.b1 = batter;
    } else {
      bases[kind === '2B' ? 'b2' : 'b3'] = batter;
      // 本塁へ投げている間は、二塁へは投げられない
      if (kind === '2B' && phys.stretchOutSec !== undefined && !homeThrow) {
        stretched = true;
        bases.b2 = null;
        state.outs++;
        outsAdded++;
        note = ' 二塁を狙った打者は、返球でタッチアウト！';
        if (state.outs >= 3 && leadHome > phys.stretchOutSec) {
          // 3つ目のアウトより、本塁を踏むのが遅かった
          runs--;
          bases.b3 = lead;
        }
      }
    }
    return { runs, note };
  };

  const toHome = homePlay as { plan: InfieldHome; arriveSec: number; forced: boolean } | null;
  if (phys.throwBase === 4 && toHome) {
    const { plan: home, arriveSec, forced } = toHome;
    phys = { ...phys, throwReleaseSec: home.releaseSec, throwEndSec: home.tagSec, throwScatter: home.scatter };
    const who = phys.description.split('ゴロ')[0];
    if (home.scatter.isWildError) {
      inPlayOutcome = 'ERROR';
      phys.description = `${who}が本塁へ投げるも大きく逸れる悪送球！`;
    } else if (home.tagSec >= arriveSec) {
      inPlayOutcome = 'FIELDERS_CHOICE';
      phys.description = `${who}が本塁へ送球するも、走者の足が勝って生還！記録は野選！`;
    } else {
      inPlayOutcome = 'GROUNDOUT';
      phys.description = `${who}ゴロ、バックホーム！本塁で${forced ? 'フォースアウト' : 'タッチアウト'}！`;
      cutDown = { from: 3, at: 4 };
      // 満塁なら、捕手は本塁を踏んで、そのまま一塁へ転送する
      const relay = forced ? planHomeRelay(phys, defenseAttrs, home.tagSec, rng) : null;
      if (relay && relay.releaseSec + relay.flightSec < phys.firstBaseArrivalSec + 0.12) {
        const { firstCover, ...relayThrow } = relay;
        phys = { ...phys, relayThrow, firstCover };
        const endSec = relay.releaseSec + relay.flightSec + (relay.scatter.receiveDelaySec ?? 0);
        if (relay.scatter.isWildError) phys.description += '併殺を狙った一塁への転送は悪送球に！';
        else if (endSec < phys.firstBaseArrivalSec) {
          inPlayOutcome = 'DOUBLE_PLAY';
          phys.throwEndSec = endSec;
          phys.description = `${who}ゴロ、本塁へ送球してフォースアウト！さらに一塁へ転送、ダブルプレー！`;
        } else phys.description += '一塁への転送は、打者の足が勝ってセーフ！';
      }
    }
    desc = phys.description;
  } else if (phys.forcedAtSecond) cutDown = { from: 1, at: 2 };
  if (basesBefore.b3 && outsBefore < 2 && phys.hasInfieldThrow && !b3Breaks) {
    if (inPlayOutcome === '1B' && phys.primaryFielderRole !== 'C') b3Breaks = true;
    else if (order !== 'CAREFUL' && inPlayOutcome !== 'ERROR' && inPlayOutcome !== '1B' && phys.throwReleaseSec !== undefined && phys.throwEndSec !== undefined) {
      // 止まっていた三塁走者も、球が一塁や二塁へ離れれば、返ってくるより早く還れると見て走る
      const last = phys.relayThrow;
      const at = last ? 1 : phys.throwBase ?? 1;
      const holder = (last?.receiver ?? (at === 1 ? phys.firstCover ?? '1B' : infieldReceiver(phys.primaryFielderRole, 2))) as Parameters<typeof returnHomeSec>[1];
      const gotSec = last ? last.releaseSec + last.flightSec + (last.scatter.receiveDelaySec ?? 0) : phys.throwEndSec;
      b3Late = planLateHome(contextOf(phys), basesBefore.b3, phys.throwReleaseSec, gotSec + returnHomeSec(defenseAttrs, holder, at as 1 | 2), rng, jump);
      b3Breaks = b3Late !== null;
    }
  }

  // 後ろに走者のいない二塁走者が、内野ゴロの間に三塁を狙う。三塁走者がいるなら、その走者が本塁へ走ったときだけ
  if (
    outsBefore < 2 && state.bases.b2 && !state.bases.b1 && (!state.bases.b3 || b3Breaks) && phys.hasInfieldThrow && phys.throwBase === undefined &&
    (inPlayOutcome === 'GROUNDOUT' || inPlayOutcome === '1B')
  ) {
    const align = computeDefenseAlignmentPositions(state.stadium, shift);
    second = planSecondOnGrounder(planCtx, phys, defenseAttrs, state.stadium, state.bases.b2, earlyFrom.includes(2), (r) => align[r], rng);
    if (second.thrown) {
      const { plan, out } = second.thrown;
      const who = phys.description.split(/ゴロ|が/)[0].replace('深い', '');
      phys = { ...phys, throwReleaseSec: plan.releaseSec, throwEndSec: plan.tagSec, throwScatter: plan.scatter, throwBase: 3, firstCover: undefined, selfTouchLeaveSec: undefined };
      if (plan.scatter.isWildError) {
        inPlayOutcome = 'ERROR';
        phys.description = `${who}が三塁へ投げるも大きく逸れる悪送球！`;
      } else {
        inPlayOutcome = out ? 'GROUNDOUT' : 'FIELDERS_CHOICE';
        phys.description = out ? `${who}ゴロ、三塁へ送球！二塁走者をタッチアウト！` : `${who}が三塁へ送球するも、走者の足が勝ってセーフ！記録は野選！`;
        if (out) cutDown = { from: 2, at: 3 };
      }
      desc = phys.description;
    }
  }

  if (inPlayOutcome === 'HR') batterReached = 4;
  else if (inPlayOutcome === '3B') batterReached = 3;
  else if (inPlayOutcome === '2B') batterReached = 2;
  else if (inPlayOutcome === '1B' || inPlayOutcome === 'ERROR' || inPlayOutcome === 'FIELDERS_CHOICE' || (cutDown && inPlayOutcome === 'GROUNDOUT')) batterReached = 1;

  if (inPlayOutcome === 'HR') {
    runsScored = 1 + countRunners(state.bases);
    desc = `${phys.description}（+${runsScored}点）`;
    recordHit(state, batter, battingTeam, pitchingTeam, 'HR', runsScored);
    state.bases = { b1: null, b2: null, b3: null };
  } else if (inPlayOutcome === '3B' || inPlayOutcome === '2B' || inPlayOutcome === '1B') {
    const adv = advanceOnHit(inPlayOutcome);
    runsScored = adv.runs;
    if (forcedAtSecond) {
      // 一塁走者が封殺されたら、打者に安打はつかない
      inPlayOutcome = 'FIELDERS_CHOICE';
      desc = `${phys.description.split('！')[0]}！しかし素早い返球で、一塁走者は二塁でフォースアウト！${runsScored > 0 ? `（+${runsScored}点）` : ''}`;
      if (bBox) bBox.rbi += runsScored;
      recordOut(battingTeam, batter, 'FC');
    } else {
      if (stretched) {
        inPlayOutcome = '1B';
        // 「二塁へ到達」までの文のうち、打球の説明だけを残す
        phys.description = `${phys.description.split('！')[0]}！`;
      }
      desc = [phys.description, runsScored > 0 ? `（+${runsScored}点）` : '', adv.note].join('');
      recordHit(state, batter, battingTeam, pitchingTeam, inPlayOutcome, runsScored);
    }
  } else if (inPlayOutcome === 'ERROR') {
    if (state.isBottom) state.errorsA++;
    else state.errorsB++;
    const adv = advanceBasesOnError(state.bases, batter);
    runsScored = adv.runs;
    desc = runsScored > 0 ? `${phys.description}（+${runsScored}点）` : phys.description;
    recordError(battingTeam, batter);
  } else if (inPlayOutcome === 'FIELDERS_CHOICE' || (cutDown && inPlayOutcome === 'GROUNDOUT')) {
    // 先の塁へ投げている間に、打者は一塁に生き、ほかの走者も1つ進む
    if (cutDown) {
      outsAdded = 1;
      state.outs++;
      state.bases[`b${cutDown.from}`] = null;
    }
    // 二塁へ投げた間に走らなかった三塁走者は、三塁に残る
    const held = phys.throwBase === 2 && !b3Breaks ? state.bases.b3 : null;
    if (held) state.bases.b3 = null;
    runsScored = advanceBasesOnError(state.bases, batter).runs;
    if (held) state.bases.b3 = held;
    if (bBox) bBox.rbi += runsScored;
    desc = runsScored > 0 ? `${phys.description}（+${runsScored}点）` : phys.description;
    recordOut(battingTeam, batter, cutDown ? 'GROUNDOUT' : 'FC');
  } else if (inPlayOutcome === 'DOUBLE_PLAY') {
    outsAdded = 2;
    state.outs += 2;
    const lead = cutDown ?? { from: 1, at: 2 };
    cutDown = lead;
    state.bases[`b${lead.from}`] = null;
    if (state.outs < 3) {
      // 併殺の間に、走っていた三塁走者は生還し、押し出される走者は1つ進む
      const { b1, b2, b3 } = state.bases;
      if (b3 && b3Breaks) {
        runsScored = 1;
        desc = `${phys.description} その間に三塁走者が生還！（+1点）`;
      }
      state.bases = { b1: null, b2: b1, b3: b2 ?? (b3 && !b3Breaks ? b3 : null) };
    }
    recordOut(battingTeam, batter, 'DOUBLE_PLAY');
  } else {
    // GROUNDOUT / FLYOUT / LINEOUT
    outsAdded = 1;
    state.outs += 1;

    // 物理的タッチアップ犠牲フライ判定（外野手の肩力に応じたノーカット/中継リレー＋制球ブレ vs 三塁走者の走力）
    const snagged = inPlayOutcome === 'LINEOUT' && state.outs < 3 && Math.hypot(phys.interceptPos.x, phys.interceptPos.z) < 48;
    const catchDist = Math.hypot(phys.interceptPos.x, phys.interceptPos.z);
    /** 外野飛球で、走者がタッチアップを考える */
    const tagsUp = inPlayOutcome === 'FLYOUT' && state.outs < 3 && /^[LCR]F$/.test(phys.primaryFielderRole) && catchDist >= 58 && countRunners(state.bases) > 0;
    /** 飛び出していて、内野のライナーを捕られると戻れない走者の塁 */
    const strayed = !snagged ? null : gamble && state.bases.b3 ? 3 : tactic === 'HIT_AND_RUN' && earlyFrom.includes(1) && state.bases.b1 ? 1 : null;
    const back = strayed && planDoubleOff(phys, defenseAttrs, { ...planCtx, outcome: 'LINEOUT' }, state.bases[`b${strayed}`]!, strayed, earlyFrom.includes(strayed), strayed === 3 ? jump : undefined);
    if (back && back.out) {
      doubledOff = { base: back.base, releaseSec: back.releaseSec, flightSec: back.flightSec };
      state.outs++;
      outsAdded++;
      desc = `${phys.description} 飛び出した${strayed === 3 ? '三塁' : '一塁'}走者が戻れず、ダブルプレー！`;
    } else if (tagsUp) {
      const b3Runner = state.bases.b3;
      const transferSec = outfieldExchangeSec(calcFielderThrowMetrics(defenseAttrs[phys.primaryFielderRole]).transferSec, 'fly');
      const isDeepChase = catchDist >= 82;
      let b3HomeSec = 0;
      if (b3Runner && phys.isSacFlyCandidate) {
        const home = planOutfieldHome(phys, defenseAttrs, transferSec, isDeepChase, rng);
        const arrive = runnerArrivesAt({ ...planCtx, outcome: 'SAC_FLY' }, b3Runner, 3, 4, false, home.tagSec);
        // ギャンブルスタートでは、いちど塁へ戻る分だけ遅れて、浅い飛球では行けない
        const margin = home.expectSec - arrive - (gamble ? 0.5 : 0);
        const goes = order === 'CAREFUL' || gamble ? margin > 0.35 : sendsHome(margin, outsBefore + 1, 3, rng);
        // 楽に還られると見れば、後ろの走者を止めるほうへ投げる
        if (!goes || throwsHome(margin)) homeThrow = home.homeThrow;
        if (goes) {
          state.bases.b3 = null;
          b3HomeSec = arrive;
          if (!homeThrow || home.wild || arrive <= home.tagSec) {
            runsScored = 1;
            inPlayOutcome = 'SAC_FLY';
            if (bBox) {
              // 犠飛は打数にカウントせず打点+1
              bBox.atBats = Math.max(0, bBox.atBats - 1);
              bBox.rbi += 1;
            }
            desc = `${phys.description} 三塁走者がタッチアップして本塁生還！（+1点）`;
          } else {
            state.outs++;
            outsAdded++;
            cutDown = { from: 3, at: 4 };
            desc = `${phys.description} タッチアップの三塁走者を、好返球で本塁タッチアウト！`;
          }
        }
      }
      // 二塁走者と一塁走者も、次の塁が空いていて、返球より先に着けると見ればタッチアップする
      for (const from of [2, 1] as const) {
        const to = from === 2 ? 3 : 2;
        const runner = state.bases[`b${from}`];
        if (!runner || state.bases[`b${to}`] || state.outs >= 3) continue;
        const go = tryNextBase({
          ctx: { ...planCtx, outcome: 'FLYOUT' }, phys, defense: defenseAttrs, runner, from, to, early: earlyFrom.includes(from), jump: from === 2 ? jumpOf2 : jumpOf1,
          transferSec, isDeepChase, throwGoesHome: homeThrow !== undefined, rng,
        });
        if (!go.goes) continue;
        const [who, where] = from === 2 ? ['二塁走者', '三塁'] : ['一塁走者', '二塁'];
        if (go.thrown) homeThrow = go.thrown.homeThrow;
        state.bases[`b${from}`] = null;
        if (go.out) {
          state.outs++;
          outsAdded++;
          cutDown = { from, at: to };
          desc += ` タッチアップの${who}は、好返球で${where}タッチアウト！`;
          if (state.outs >= 3 && runsScored > 0 && b3HomeSec > go.arriveSec) {
            // 3つ目のアウトより、本塁を踏むのが遅かった
            runsScored = 0;
            inPlayOutcome = 'FLYOUT';
            state.bases.b3 = b3Runner;
            if (bBox) {
              bBox.atBats++;
              bBox.rbi--;
            }
          }
        } else {
          state.bases[`b${to}`] = runner;
          desc += ` ${who}もタッチアップして${where}へ！`;
        }
      }
    } else if (inPlayOutcome === 'GROUNDOUT' && state.outs < 3) {
      // ゴロで打者走者だけがアウトになった場合、フォースのかかる走者は次の塁へ進んでいる
      const scoring = b3Breaks ? state.bases.b3 : null;
      if (scoring) state.bases.b3 = null;
      runsScored = advanceForcedRunners(state.bases, Boolean(second?.goes)) + (scoring ? 1 : 0);
      if (runsScored > 0) {
        if (bBox) bBox.rbi += runsScored;
        desc = `${phys.description} その間に三塁走者が生還！（+${runsScored}点）`;
      }
    }

    const outTile: PaResultTile =
      inPlayOutcome === 'GROUNDOUT' ||
      inPlayOutcome === 'FLYOUT' ||
      inPlayOutcome === 'LINEOUT' ||
      inPlayOutcome === 'SAC_FLY'
        ? inPlayOutcome
        : 'OUT';
    recordOut(battingTeam, batter, outTile);
  }

  let runnerMoves = describeRunnerMoves(
    basesBefore,
    state.bases,
    batter,
    batterReached,
    cutDown,
    earlyFrom,
  );
  for (const m of runnerMoves) {
    if (m.from === 3 && jump) m.jump = jump;
    if (m.from === 3 && m.to === 4 && b3Late) Object.assign(m, b3Late);
    if (m.from === 1) m.jump = jumpOf1;
    if (m.from === 2) {
      m.jump = jumpOf2;
      if (m.to === 3 && second?.late) Object.assign(m, second.late);
    }
    if (m.from === 0 && stretched) Object.assign(m, { to: 2, out: true });
    if (doubledOff && m.from === doubledOff.base) m.out = true;
  }
  if (doubledOff) state.bases[`b${doubledOff.base}`] = null;
  const runCtx: PlayRunContext = { ...planCtx, outcome: inPlayOutcome, hasInfieldThrow: phys.hasInfieldThrow };

  // こぼれた球・逸れた球の続き。走者は行けるなら先へ進む
  let loose: LooseBallResult | null = null;
  const alreadyWon = state.inning >= rulesOf(state).innings && state.isBottom && state.scoreB + runsScored > state.scoreA;
  if (state.outs < 3 && !alreadyWon) {
    const start = looseStart(state, phys, inPlayOutcome, phys.throwReleaseSec, homeThrow, rng);
    if (start) {
      loose = chaseLoose(state, start, phys, inPlayOutcome, defenseAttrs, runCtx, runnerMoves, rng, shift);
      const extraRuns = applyLooseMoves(state, loose.moves, basesBefore, batter) - runsScored;
      runnerMoves = loose.moves;
      // 安打や犠飛のあとの悪送球は、走者がさらに進んだときだけ失策になる
      const errors = loose.extraErrors + (inPlayOutcome !== 'ERROR' && !phys.deflected && loose.advancedAtFirst ? 1 : 0);
      if (state.isBottom) state.errorsA += errors;
      else state.errorsB += errors;
      const note = [
        errors > 0 ? (inPlayOutcome === 'ERROR' ? '拾って慌てて投げた球も悪送球！' : '返球が悪送球に！') : '',
        runnerMoves.some((m) => m.steps) ? (extraRuns > 0 ? `球を追う間に走者がさらに生還！（+${extraRuns}点）` : '球を追う間に走者がさらに進塁！') : '',
      ].join('');
      if (note) desc = `${desc} ${note}`;
      runsScored += extraRuns;
    }
  }

  // 得点加算
  addRuns(state, runsScored);

  // 3アウトチェンジまたは次の打者へ
  checkInningProgress(state, runsScored);

  // Auto-Pauseトリガー評価
  evaluateAutoPause(state);

  const tracking: TrackingStats = {
    ...pitchMeta,
    exitVelocityKmh: launch.exitVelocityKmh,
    launchAngleDeg: launch.launchAngleDeg,
    sprayAngleDeg: launch.sprayAngleDeg,
    trajectoryType: phys.trajectoryType,
    hitDistanceMeters: Math.round(phys.sim.carryDistanceM),
    primaryFielderRole: phys.primaryFielderRole,
    interceptTimeSec: phys.interceptTimeSec,
    interceptPos: phys.interceptPos,
    hasInfieldThrow: phys.hasInfieldThrow,
    diveFielderRole: phys.diveFielderRole,
    divePos: phys.divePos,
    diveSec: phys.diveSec,
    dived: phys.dived,
    chase: phys.chase,
    isBunt: tactic === 'SAFETY_BUNT' || undefined,
    foulFly: foul ? true : undefined,
    defenseShift: shift,
    throwScatter: phys.throwScatter,
    outfieldRelay: phys.outfieldRelay,
    throwEndSec: phys.throwEndSec,
    firstBaseArrivalSec: phys.firstBaseArrivalSec,
    headSlide: headSlides({
      inning: stageOf(state), outsBefore, lead: leadBefore, grounder: phys.trajectoryType === 'GROUNDER', toFirst: phys.hasInfieldThrow && !phys.throwBase && !homeThrow,
      firstBaseArrivalSec: phys.firstBaseArrivalSec, throwEndSec: phys.throwEndSec,
    }) || undefined,
    selfTouchLeaveSec: phys.selfTouchLeaveSec,
    firstCover: phys.firstCover,
    throwReleaseSec: phys.throwReleaseSec,
    throwBase: phys.throwBase,
    relayThrow: phys.relayThrow,
    deflected: phys.deflected,
    groundRule: phys.groundRule,
    fieldersChoice: inPlayOutcome === 'FIELDERS_CHOICE' || undefined,
    outsBefore,
    runnerMoves,
    homeThrow,
    doubledOff,
    loose: loose?.loose,
  };

  const res = makePitchResult(pitchType, speedKmh, 'IN_PLAY', runsScored, outsAdded, desc, tracking);
  res.inPlayOutcome = inPlayOutcome;
  state.lastPitch = res;
  state.offenseTactic = 'NORMAL';
  return res;
}

/** 攻撃側に点を足す */
function addRuns(state: LiveMatchState, runs: number): void {
  if (runs <= 0) return;
  if (state.isBottom) state.scoreB += runs;
  else state.scoreA += runs;
  const line = state.isBottom ? state.lineScoreB : state.lineScoreA;
  line[line.length - 1] = (line[line.length - 1] ?? 0) + runs;
}

/** こぼれ球のあとの走者を塁に置き直し、還った人数を返す */
function applyLooseMoves(state: LiveMatchState, moves: RunnerMove[], before: LiveBases, batter: Player): number {
  const bases: LiveBases = { b1: null, b2: null, b3: null };
  let home = 0;
  for (const m of moves) {
    if (m.out) continue;
    if (m.to === 4) home++;
    else bases[`b${m.to}`] = m.from === 0 ? batter : before[`b${m.from}`];
  }
  state.bases = bases;
  return home;
}

type LooseStart = Pick<LooseBallInput, 'kind' | 'startSec' | 'from' | 'dir' | 'rollM' | 'culprit' | 'receiver'>;

/** このプレーで球がこぼれた（逸れた）なら、いつ・どこから・どちらへ転がり出すか */
function looseStart(
  state: LiveMatchState,
  phys: ReturnType<typeof resolvePhysicalBattedBall>,
  outcome: PitchOutcome['inPlayOutcome'],
  releaseSec: number | undefined,
  homeThrow: TrackingStats['homeThrow'],
  rng: Rng,
): LooseStart | null {
  const role = phys.primaryFielderRole;
  const at = phys.interceptPos;
  if ((outcome === 'ERROR' || phys.deflected) && !phys.hasInfieldThrow) {
    // はじいた球は、打球の来た向きから横へそれて転がる
    const drop = phys.interceptTimeSec < phys.sim.firstImpactTimeSec;
    const a = Math.atan2(at.x, at.z) + (rng.chance(0.5) ? 1 : -1) * rng.float(0.5, 1.8);
    const outfield = role === 'LF' || role === 'CF' || role === 'RF';
    return {
      kind: drop ? 'DROP' : 'FUMBLE', startSec: phys.interceptTimeSec, from: { ...at }, dir: { x: Math.sin(a), z: Math.cos(a) },
      rollM: outfield ? rng.float(2.5, 6) : phys.deflected ? rng.float(4, 9) : rng.float(1.4, 3.6), culprit: role,
    };
  }
  const wild = (origin: { x: number; y: number; z: number }, base: 1 | 2 | 3 | 4, startSec: number, sc: { sideM: number; vertM: number; isOneHop: boolean; isWildError: boolean }, culprit: string, receiver: string): LooseStart => {
    const from = scatteredGoal(origin, THROW_SPOTS[base], sc);
    const len = Math.hypot(from.x - origin.x, from.z - origin.z) || 1;
    return {
      kind: 'WILD_THROW', startSec, from, dir: { x: (from.x - origin.x) / len, z: (from.z - origin.z) / len },
      rollM: rng.float(10, 22), culprit, receiver,
    };
  };
  const spot = clampFieldPositionToWalls(at.x, at.z, state.stadium, FIELDER_CLEARANCE_CATCH_M);
  const origin = { x: spot.x, y: 1.7, z: spot.z };
  if (outcome === 'ERROR') {
    if (!phys.throwScatter || phys.throwEndSec === undefined) return null;
    const base = phys.throwBase ?? 1;
    return wild(origin, base, phys.throwEndSec, phys.throwScatter, role, base === 1 ? phys.firstCover ?? '1B' : infieldReceiver(role, base));
  }
  const pass = phys.relayThrow;
  if (pass?.scatter.isWildError) {
    // 併殺を狙った、一塁への転送が逸れた
    const { x, z } = THROW_SPOTS[pass.from];
    return wild({ x, y: 1.6, z }, 1, pass.releaseSec + pass.flightSec, pass.scatter, pass.thrower, pass.receiver);
  }
  const plan = homeThrow?.plan ?? phys.outfieldRelay;
  const t0 = homeThrow ? phys.interceptTimeSec + homeThrow.transferSec : releaseSec;
  if (!plan || t0 === undefined) return null;
  const last = plan.useRelay ? plan.leg2Scatter : plan.leg1Scatter;
  if (!last?.isWildError) return null;
  const base = homeThrow ? homeThrow.base ?? 4 : outcome === '3B' ? 3 : 2;
  const receiver = base === 4 ? 'C' : base === 3 ? '3B' : plan.relayRole === 'SS' ? '2B' : 'SS';
  if (!plan.useRelay) return wild(origin, base, t0 + plan.leg1FlightSec, last, role, receiver);
  const relay = clampFieldPositionToWalls(plan.relayPos.x, plan.relayPos.z, state.stadium, FIELDER_CLEARANCE_BACKUP_M);
  const caught = scatteredGoal(origin, { x: relay.x, y: 1.35, z: relay.z }, { ...plan.leg1Scatter, isWildError: false });
  return wild({ ...caught, y: 1.7 }, base, t0 + plan.leg1FlightSec + plan.relayTurnSec + plan.leg2FlightSec, last, plan.relayRole, receiver);
}

/** こぼれた球を追い、走者が行けるところまで進む */
function chaseLoose(
  state: LiveMatchState, start: LooseStart, phys: ReturnType<typeof resolvePhysicalBattedBall>, outcome: PitchOutcome['inPlayOutcome'],
  defenseAttrs: ReturnType<typeof extractDefenseAttributesFromTeam>, ctx: PlayRunContext, moves: RunnerMove[], rng: Rng, shift: DefenseShift,
): LooseBallResult {
  const align = computeDefenseAlignmentPositions(state.stadium, shift);
  const startPos = { ...align, P: [0.12, 0.25, -MOUND_DISTANCE], C: [0.05, 0.02, 1.22] } as Record<string, [number, number, number]>;
  return resolveLooseBall({
    ...start,
    stadium: state.stadium,
    defense: defenseAttrs,
    startPos,
    plans: computeInfieldFielderActions({
      interceptPos: phys.interceptPos, nearestFielderRole: phys.primaryFielderRole, hasInfieldThrow: phys.hasInfieldThrow,
      isDoublePlay: false, inPlayOutcome: outcome, stadium: state.stadium, diveFielderRole: phys.diveFielderRole, divePos: phys.divePos,
    }, startPos),
    ctx,
    moves,
    rng,
  });
}

// ---------------------------------------------------------------------------
// 暴投・捕逸
// ---------------------------------------------------------------------------

/** 捕りにくい球か（0=構えた所へ来た球、1=届くのがやっとの球）。低いほど、そして横へ外れるほど難しい */
function pitchDifficulty(plateX: number, plateZ: number): number {
  const low = clamp((0.42 - plateZ) / 0.32, 0, 1);
  const wide = clamp((Math.abs(plateX) - 0.38) / 0.38, 0, 1);
  const high = clamp((plateZ - 1.3) / 0.28, 0, 1);
  return clamp(Math.hypot(low, wide, high * 0.8), 0, 1);
}

/**
 * 打者が打たなかった投球を、捕手が逸らしたか。逸らしても、だれも進めなければ何も起きない（null）。
 * 難しい球を逸らせば暴投（投手の責任）、ふつうの球なら捕逸（捕手の責任）。
 */
function resolvePassedPitch(
  state: LiveMatchState, batter: Player, pitchingTeam: LiveTeam, plateX: number, plateZ: number, isThirdStrike: boolean, rng: Rng,
): LooseBallResult | null {
  const { b1, b2, b3 } = state.bases;
  const batterMayRun = isThirdStrike && (!b1 || state.outs === 2);
  if (!b1 && !b2 && !b3 && !batterMayRun) return null;
  const defense = extractDefenseAttributesFromTeam(pitchingTeam, state.devDefenseOverride);
  const skill = clamp(0.6 * defense.C.fielding + 0.4 * defense.C.reaction, 0, 100) / 100;
  const hard = pitchDifficulty(plateX, plateZ);
  const wild = hard > 0.12;
  const missProb = clamp(0.0035 * (1.5 - skill) + 1.4 * hard * (1.05 - 0.4 * skill), 0, 0.17);
  if (!rng.chance(missProb)) return null;

  const legs = (p: Player) => ({ speed: p.abilities.speed ?? 50, accel: p.abilities.accel ?? 50, reaction: p.abilities.reaction ?? 50 });
  const moves: RunnerMove[] = [];
  if (batterMayRun) moves.push({ from: 0, to: 1, out: false, ...legs(batter) });
  for (const from of [1, 2, 3] as const) {
    const p = state.bases[`b${from}`];
    if (p) moves.push({ from, to: from, out: false, ...legs(p) });
  }
  const a = clamp(plateX * 1.4 + rng.float(-0.6, 0.6), -1.1, 1.1);
  const startPos = { ...computeDefenseAlignmentPositions(state.stadium, shiftNow(state)), P: [0.12, 0.25, -MOUND_DISTANCE], C: [0.05, 0.02, 1.22] } as Record<string, [number, number, number]>;
  const res = resolveLooseBall({
    kind: wild ? 'WILD_PITCH' : 'PASSED_BALL',
    startSec: 0.06,
    from: { x: plateX, y: clamp(plateZ * 0.7, 0.12, 1.2), z: 1.5 },
    dir: { x: Math.sin(a), z: Math.cos(a) },
    // ほとんどは捕手のそばで止まり、ときどきネット際まで転がる
    rollM: rng.chance(0.2) ? rng.float(15, 24) : rng.float(5, 15),
    culprit: 'P',
    stadium: state.stadium,
    defense,
    startPos,
    plans: {
      P: { action: 'BASE_COVER', targetPos: { x: 0, y: 0.02, z: 0 }, speedMultiplier: 1 },
      SS: { action: 'BASE_COVER', targetPos: THROW_SPOTS[2], speedMultiplier: 1 },
      '3B': { action: 'BASE_COVER', targetPos: THROW_SPOTS[3], speedMultiplier: 1 },
      '1B': { action: 'BASE_COVER', targetPos: THROW_SPOTS[1], speedMultiplier: 1 },
    },
    ctx: {
      isPitch: true, isFoul: false, bats: batter.bats === 'L' ? 'L' : 'R', firstBaseArrivalSec: 0, interceptSec: 0, firstImpactSec: 0,
      hasInfieldThrow: false, ballAtBase: {}, outsBefore: state.outs, isAirBall: false,
    },
    moves,
    batterMayRun,
    rng,
  });
  if (!res.advancedAtFirst) return null;
  // 打者が一塁に間に合わないなら、落とさず捕ったことにする（一塁へ投げてアウトにするだけの場面は作らない）
  if (batterMayRun && !res.moves.some((m) => m.from === 0 && m.steps)) return null;
  return res;
}

/** 暴投・捕逸で動いた走者を反映し、結果に書き足す。打者がアウトでない三振は振り逃げ */
function applyPassedPitch(state: LiveMatchState, before: LiveBases, batter: Player, res: LooseBallResult, outcome: PitchOutcome, outsBefore: number): PitchOutcome {
  const runs = applyLooseMoves(state, res.moves, before, batter);
  if (state.isBottom) state.errorsA += res.extraErrors;
  else state.errorsB += res.extraErrors;
  addRuns(state, runs);
  const reached = res.moves.some((m) => m.from === 0);
  const what = res.loose[0].kind === 'WILD_PITCH' ? '暴投（ワイルドピッチ）' : '捕逸（パスボール）';
  outcome.runsScored += runs;
  outcome.description += ` ${what}！${reached ? '振り逃げで打者が一塁へ生きる！' : ''}${runs > 0 ? `三塁走者が生還！（+${runs}点）` : before.b1 || before.b2 || before.b3 ? '走者が進塁！' : ''}${res.extraErrors > 0 ? 'さらに悪送球も重なった！' : ''}`;
  const moves = [...res.moves];
  if (outcome.outsAdded > 0) {
    moves.unshift({ from: 0, to: 1, out: true, speed: batter.abilities.speed, accel: batter.abilities.accel, reaction: batter.abilities.reaction });
  }
  Object.assign(outcome.tracking, { runnerMoves: moves, loose: res.loose, outsBefore, droppedThird: reached || undefined });
  checkInningProgress(state, runs);
  evaluateAutoPause(state);
  return outcome;
}

// ---------------------------------------------------------------------------
// バント処理
// ---------------------------------------------------------------------------

/** 早くから見せる送りバントの構えに、一・三塁手が投球の間に詰める。バント警戒なら、初めから前にいる */
const rushesBunt = (state: LiveMatchState, tactic: OffenseTactic): boolean => tactic === 'BUNT' && shiftNow(state) !== 'BUNT_DEFENSE';
/** 送りバントの打者は、転がったのを見てから走る。その分の遅れ (s) */
const BUNT_START_SEC = 0.15;
/** 先の走者を刺せると見て投げる、送球と走者の時間差の見込み (s)。備えていないときは、確実でなければ一塁へ投げる */
const LEAD_THROW_MARGIN = { ready: 0.1, usual: 0.2, squeeze: -0.15 } as const;

function resolveBunt(
  state: LiveMatchState,
  batter: Player,
  battingTeam: LiveTeam,
  pitchingTeam: LiveTeam,
  tactic: 'BUNT' | 'SQUEEZE' | 'SAFETY_SQUEEZE',
  rng: Rng,
  pitchMeta: PitchMetaLite,
  speedKmh: number,
): PitchOutcome {
  const basesBefore: LiveBases = { ...state.bases };
  const outsBefore = state.outs;
  const shift = shiftNow(state);
  const charged = shift === 'BUNT_DEFENSE';
  const defenseAttrs = extractDefenseAttributesFromTeam(pitchingTeam, state.devDefenseOverride);
  const roll = (launch: { ev: number; la: number; spray: number }, isBuntPlay: boolean) => resolvePhysicalBattedBall({
    exitVelocityKmh: launch.ev,
    launchAngleDeg: launch.la,
    sprayAngleDeg: launch.spray,
    stadium: state.stadium,
    defenseShift: shift,
    defenseAttrs,
    batterSpeed: batter.abilities.speed ?? 50,
    batterAccel: batter.abilities.accel ?? 50,
    batterReaction: batter.abilities.reaction ?? 50,
    batterBats: batter.bats ?? 'R',
    outs: outsBefore,
    bases: { b1: Boolean(state.bases.b1), b2: Boolean(state.bases.b2), b3: Boolean(state.bases.b3) },
    isBuntPlay,
    batterDelaySec: BUNT_START_SEC,
    buntRush: rushesBunt(state, tactic),
    rng,
  });
  const one = (v: number) => Number(v.toFixed(1));

  const skill = buntSkill(state, withMessenger(battingTeam, batter, MESSENGER_BATTER_UP).abilities, buntUp(batter));
  let quality = buntQuality(skill, rng);
  // 下手な選手ほど、球の勢いを殺せない
  const hard = clamp((58 - skill) * 0.2, -6, 8);
  let launch = { ev: Math.round(rng.float(44, 52)), la: one(rng.float(48, 62)), spray: one(rng.float(-28, 28)) };
  let phys = quality === 'POP' ? roll(launch, false) : null;
  if (phys?.inPlayOutcome !== 'FLYOUT') {
    if (quality === 'POP') quality = 'BAD';
    launch = quality === 'GOOD'
      ? { ev: Math.round(rng.float(38, 50)), la: one(rng.float(-15, -5)), spray: one(rng.chance(0.52) ? rng.float(20, 38) : rng.float(-38, -20)) }
      : { ev: Math.round(rng.float(48, 64) + hard), la: one(rng.float(-10, -3)), spray: one(rng.float(-18, 18)) };
    phys = roll(launch, true);
  }

  const { bases } = state;
  /** 先の塁でアウトになった走者 */
  let forcedOut: { from: 1 | 2 | 3; at: 2 | 3 | 4 } | null = null;
  let doubledOff: TrackingStats['doubledOff'];
  let runsScored = 0;
  let outcomeType: PitchOutcome['inPlayOutcome'];
  let tile: PaResultTile;
  let desc = phys.description;
  let outsAdded = 0;
  let batterReached: 1 | null = null;
  const box = (state.isBottom ? state.boxScoreB : state.boxScoreA)[batter.id];
  const forcedHome = Boolean(bases.b3 && bases.b1 && bases.b2);
  const early: (1 | 2 | 3)[] = tactic === 'SQUEEZE' && bases.b3 ? [3] : [];
  // セーフティスクイズの三塁走者は、投球に合わせて踏み出しておき、転がったのを見て決める
  const jump = tactic === 'SAFETY_SQUEEZE' && bases.b3 ? 'GROUND_GO' as const : undefined;
  const ctx: PlayRunContext = {
    outcome: quality === 'POP' ? 'FLYOUT' : 'GROUNDOUT', isFoul: false, bats: batter.bats === 'L' ? 'L' : 'R',
    firstBaseArrivalSec: phys.firstBaseArrivalSec, interceptSec: phys.interceptTimeSec, firstImpactSec: phys.sim.firstImpactTimeSec,
    hasInfieldThrow: quality !== 'POP', ballAtBase: {}, outsBefore, isAirBall: quality === 'POP',
  };

  if (quality === 'POP') {
    outcomeType = tile = 'FLYOUT';
    outsAdded = 1;
    desc = `バントは小フライ！${phys.description}`;
    if (tactic === 'SQUEEZE' && bases.b3 && outsBefore < 2) {
      // 走り出していた三塁走者が、三塁へ戻るのと送球の競争
      const back = planDoubleOff(phys, defenseAttrs, ctx, bases.b3, 3, true);
      if (back.out) {
        bases.b3 = null;
        outsAdded = 2;
        doubledOff = { base: 3, releaseSec: back.releaseSec, flightSec: back.flightSec };
        desc += ' 三塁走者は戻れず、ダブルプレー！';
      }
    }
    recordOut(battingTeam, batter, tile);
  } else {
    const setPos = computeDefenseAlignmentPositions(state.stadium, shift);
    const align = rushesBunt(state, tactic) ? rushForBunt(setPos) : setPos;
    const throwTo = (base: 2 | 3 | 4, isForce: boolean) => planLeadThrow(phys!, defenseAttrs, state.stadium, base, isForce, (r) => align[r], rng);
    const reach = (from: 1 | 2 | 3, ballSec: number) =>
      runnerArrivesAt(ctx, bases[`b${from}`]!, from, (from + 1) as 2 | 3 | 4, early.includes(from), ballSec, from === 3 ? jump : 'BUNT');
    const twoOuts = outsBefore >= 2;
    /** 三塁走者が本塁へ走る */
    let breaks = Boolean(bases.b3) && (tactic === 'SQUEEZE' || forcedHome || twoOuts);
    if (bases.b3 && tactic === 'SAFETY_SQUEEZE' && !breaks) {
      const home = throwTo(4, false);
      breaks = home.expectSec - reach(3, home.expectSec) + rng.float(-0.2, 0.2) > 0;
    }
    /** 守る側が狙える、いちばん先の走者。二死なら、近い一塁で終わらせる */
    const lead = twoOuts ? null : bases.b3 && breaks ? 3 : bases.b1 && bases.b2 && !bases.b3 ? 2 : bases.b1 ? 1 : bases.b2 && !bases.b3 ? 2 : null;
    let thrown: { base: 2 | 3 | 4; plan: ReturnType<typeof throwTo>; arrive: number } | null = null;
    if (lead) {
      const isForce = lead === 3 ? forcedHome : lead === 1 || Boolean(bases.b1);
      const base = (lead + 1) as 2 | 3 | 4;
      const plan = throwTo(base, isForce);
      const arrive = reach(lead, plan.tagSec);
      // 捕った野手が、走者を見て投げる先を決める。判断の悪い野手ほど、見込みを誤る
      const misread = 0.12 + (100 - defenseAttrs[phys.primaryFielderRole].judgment) * 0.003;
      const need = lead === 3 ? LEAD_THROW_MARGIN.squeeze : charged ? LEAD_THROW_MARGIN.ready : LEAD_THROW_MARGIN.usual;
      if (arrive - plan.expectSec + rng.float(-misread, misread) > need) thrown = { base, plan, arrive };
    }
    /** 走っている走者を1つずつ進める。outFrom の走者は消える */
    const advance = (outFrom: number | null) => {
      const { b1, b2, b3 } = bases;
      if (b3 && breaks) {
        if (outFrom !== 3) runsScored++;
        bases.b3 = null;
      }
      if (b2 && !bases.b3) {
        bases.b3 = outFrom === 2 ? null : b2;
        bases.b2 = null;
      }
      if (b1 && !bases.b2) {
        bases.b2 = outFrom === 1 ? null : b1;
        bases.b1 = null;
      }
    };
    const who = phys.description.split('が')[0];
    if (thrown) {
      const { base, plan, arrive } = thrown;
      phys = { ...phys, throwReleaseSec: plan.releaseSec, throwEndSec: plan.tagSec, throwScatter: plan.scatter, throwBase: base, firstCover: undefined, selfTouchLeaveSec: undefined };
      const at = base === 4 ? '本塁' : base === 3 ? '三塁' : '二塁';
      batterReached = 1;
      if (plan.scatter.isWildError) {
        advance(null);
        outcomeType = 'ERROR';
        tile = 'ERR';
        desc = `バントを拾った${who}が${at}へ悪送球！`;
      } else if (plan.tagSec < arrive) {
        forcedOut = { from: lead!, at: base };
        advance(lead);
        outsAdded = 1;
        outcomeType = 'GROUNDOUT';
        tile = 'FC';
        desc = base === 4
          ? charged ? 'バント警戒網が炸裂！猛チャージから本塁アウトで得点を阻止！' : 'スクイズは本塁へ送球！三塁走者がアウト！'
          : `バントは${quality === 'BAD' ? '投手の正面' : '読まれていた'}！${at}へ送球して先の走者がアウト、バント失敗！`;
      } else {
        advance(null);
        outcomeType = 'FIELDERS_CHOICE';
        tile = 'SAC_BUNT';
        desc = `${who}が${at}へ送球するも、走者の足が勝ってセーフ！記録は犠打と野選！`;
      }
    } else {
      outcomeType = phys.inPlayOutcome;
      if (outcomeType === 'ERROR') {
        batterReached = 1;
        tile = 'ERR';
        advance(null);
      } else if (outcomeType === '1B') {
        batterReached = 1;
        tile = 'HIT';
        advance(null);
        desc = `バントヒット！${phys.description}`;
      } else {
        outsAdded = 1;
        if (twoOuts) {
          outcomeType = tile = 'GROUNDOUT';
          desc = 'バントは一塁アウト！';
        } else {
          const held = Boolean(bases.b3) && !breaks;
          advance(null);
          const moved = runsScored > 0 || bases.b3 !== basesBefore.b3 || bases.b2 !== basesBefore.b2;
          outcomeType = tile = moved ? 'SAC_BUNT' : 'GROUNDOUT';
          if (runsScored > 0) desc = `見事な${tactic === 'SAFETY_SQUEEZE' ? 'セーフティスクイズ' : tactic === 'SQUEEZE' ? 'スクイズ' : '送りバント'}成功！三塁走者が生還して貴重な1点をもぎ取る！`;
          else if (held && tactic === 'SAFETY_SQUEEZE') desc = '打球が悪く、三塁走者は自重。打者は一塁アウト！';
          else desc = moved ? `${phys.description}送りバント成功！` : 'バントは一塁アウト！';
        }
      }
    }
    if (batterReached) {
      bases.b1 = batter;
      if (runsScored > 0) desc += `（+${runsScored}点）`;
    }
    if (outcomeType === 'ERROR') {
      if (state.isBottom) state.errorsA++;
      else state.errorsB++;
      recordError(battingTeam, batter);
    } else if (outcomeType === '1B') recordHit(state, batter, battingTeam, pitchingTeam, '1B', runsScored);
    else {
      if (box) box.rbi += runsScored;
      recordOut(battingTeam, batter, tile);
    }
  }
  state.outs += outsAdded;
  if (tile !== 'SAC_BUNT' && box) box.atBats++;

  let runnerMoves = describeRunnerMoves(
    basesBefore,
    // 戻れなかった三塁走者は、三塁でアウトになる
    doubledOff ? { ...bases, b3: basesBefore.b3 } : bases,
    batter,
    batterReached,
    forcedOut,
    early,
  );
  for (const m of runnerMoves) {
    if (doubledOff && m.from === 3) m.out = true;
    if (jump && m.from === 3) m.jump = jump;
    if (m.from === 1 || m.from === 2) m.jump = 'BUNT';
  }

  // 逸れた送球の続き。走者は行けるなら先へ進む
  let loose: LooseBallResult | null = null;
  if (outcomeType === 'ERROR' && !(state.inning >= rulesOf(state).innings && state.isBottom && state.scoreB + runsScored > state.scoreA)) {
    const start = looseStart(state, phys, outcomeType, phys.throwReleaseSec, undefined, rng);
    if (start) {
      loose = chaseLoose(state, start, phys, outcomeType, defenseAttrs, { ...ctx, outcome: 'ERROR' }, runnerMoves, rng, shift);
      const extra = applyLooseMoves(state, loose.moves, basesBefore, batter) - runsScored;
      runnerMoves = loose.moves;
      if (state.isBottom) state.errorsA += loose.extraErrors;
      else state.errorsB += loose.extraErrors;
      if (extra > 0) desc += ` 球を追う間に走者がさらに生還！（+${extra}点）`;
      runsScored += extra;
    }
  }

  addRuns(state, runsScored);
  checkInningProgress(state, runsScored);
  evaluateAutoPause(state);

  const flown = quality === 'POP';
  const res = makePitchResult(pitchMeta.pitchType, speedKmh, 'IN_PLAY', runsScored, outsAdded, desc, {
    ...pitchMeta,
    exitVelocityKmh: launch.ev,
    launchAngleDeg: launch.la,
    sprayAngleDeg: launch.spray,
    isBunt: true,
    trajectoryType: flown ? 'POPOUT' : 'GROUNDER',
    hitDistanceMeters: Math.round(phys.sim.carryDistanceM),
    primaryFielderRole: phys.primaryFielderRole,
    interceptTimeSec: phys.interceptTimeSec,
    interceptPos: phys.interceptPos,
    hasInfieldThrow: !flown,
    defenseShift: shift,
    throwEndSec: phys.throwEndSec,
    firstBaseArrivalSec: phys.firstBaseArrivalSec,
    selfTouchLeaveSec: phys.selfTouchLeaveSec,
    firstCover: phys.firstCover,
    throwReleaseSec: phys.throwReleaseSec,
    throwScatter: phys.throwScatter,
    throwBase: phys.throwBase,
    fieldersChoice: outcomeType === 'FIELDERS_CHOICE' || undefined,
    loose: loose?.loose,
    doubledOff,
    outsBefore,
    runnerMoves,
  });
  res.inPlayOutcome = outcomeType;
  state.lastPitch = res;
  state.offenseTactic = 'NORMAL';
  return res;
}

// ---------------------------------------------------------------------------
// 盗塁処理
// ---------------------------------------------------------------------------

/** 監督が走らせるかを決めるための、盗塁の見込み（0〜1）。成否はこれではなく、走者と送球のタイムで決まる */
export function stealChance(state: LiveMatchState, pitchingTeam: LiveTeam, runner: Player, alert = alertOn(state)): number {
  const pitcher = pitchingTeam.pitcher.player;
  return stealOdds({
    runner, from: state.bases.b2?.id === runner.id ? 2 : 1, pitcher, alert,
    defense: extractDefenseAttributesFromTeam(pitchingTeam, state.devDefenseOverride),
    pitchKmh: topSpeed(pitcher) - 6,
  });
}

// ---------------------------------------------------------------------------
// 走者進塁ヘルパー
// ---------------------------------------------------------------------------

/**
 * ゴロで打者走者が一塁アウトになったときの、残り走者の進塁。
 * フォースのかかる走者は必ず進み、二塁走者だけの場合は、送球より早く着けると見て走ったとき（planSecondOnGrounder）だけ進む。
 */
function advanceForcedRunners(bases: LiveBases, secondGoes: boolean): number {
  let runs = 0;
  if (bases.b1) {
    if (bases.b2) {
      if (bases.b3) runs = 1;
      bases.b3 = bases.b2;
    }
    bases.b2 = bases.b1;
    bases.b1 = null;
  } else if (bases.b2 && !bases.b3 && secondGoes) {
    bases.b3 = bases.b2;
    bases.b2 = null;
  }
  return runs;
}

/** 塁状況の前後を比べ、全走者がどこからどこへ動いたかを書き出す（3D再生が結果と食い違わないための正本） */
function describeRunnerMoves(
  before: LiveBases,
  after: LiveBases,
  batter: Player,
  batterReached: 1 | 2 | 3 | 4 | null,
  forcedOut: { from: 1 | 2 | 3; at: 2 | 3 | 4 } | null,
  earlyFrom: readonly number[] = [],
): RunnerMove[] {
  const legs = (p: Player) => ({
    speed: p.abilities.speed ?? 50,
    accel: p.abilities.accel ?? 50,
    reaction: p.abilities.reaction ?? 50,
  });
  const moves: RunnerMove[] = [
    { from: 0, to: batterReached ?? 1, out: batterReached === null, ...legs(batter) },
  ];
  for (const from of [1, 2, 3] as const) {
    const runner = before[`b${from}`];
    if (!runner) continue;
    const early = earlyFrom.includes(from) ? { early: true } : {};
    if (forcedOut && forcedOut.from === from) {
      moves.push({ from, to: forcedOut.at, out: true, ...legs(runner), ...early });
      continue;
    }
    const to = after.b1 === runner ? 1 : after.b2 === runner ? 2 : after.b3 === runner ? 3 : 4;
    moves.push({ from, to, out: false, ...legs(runner), ...early });
  }
  return moves;
}

function countRunners(bases: LiveBases): number {
  return [bases.b1, bases.b2, bases.b3].filter(Boolean).length;
}

function advanceBasesOnError(bases: LiveBases, batter: Player): { runs: number } {
  let runs = 0;
  if (bases.b3) runs++;
  bases.b3 = bases.b2;
  bases.b2 = bases.b1;
  bases.b1 = batter;
  return { runs };
}

// ---------------------------------------------------------------------------
// 打席結果記録
// ---------------------------------------------------------------------------

function recordHit(
  state: LiveMatchState,
  batter: Player,
  battingTeam: LiveTeam,
  pitchingTeam: LiveTeam,
  kind: '1B' | '2B' | '3B' | 'HR',
  rbi: number,
): void {
  if (state.isBottom) state.hitsB++;
  else state.hitsA++;

  battingTeam.batterHistory[batter.id] = battingTeam.batterHistory[batter.id] || [];
  const tile: 'HIT' | 'HR' | '2B' | '3B' = kind === '1B' ? 'HIT' : kind;
  battingTeam.batterHistory[batter.id].push(tile);

  const bBox = (state.isBottom ? state.boxScoreB : state.boxScoreA)[batter.id];
  if (bBox) {
    bBox.hits++;
    bBox.rbi += rbi;
    if (kind === 'HR') bBox.homeRuns++;
  }

  pitchingTeam.pitcher.hitsAllowed++;
  battingTeam.currentBatterIndex = (battingTeam.currentBatterIndex + 1) % battingTeam.lineup.length;
}

function recordOut(battingTeam: LiveTeam, batter: Player, tile: PaResultTile = 'OUT'): void {
  battingTeam.batterHistory[batter.id] = battingTeam.batterHistory[batter.id] || [];
  battingTeam.batterHistory[batter.id].push(tile);
  battingTeam.currentBatterIndex = (battingTeam.currentBatterIndex + 1) % battingTeam.lineup.length;
}

function recordError(battingTeam: LiveTeam, batter: Player): void {
  battingTeam.batterHistory[batter.id] = battingTeam.batterHistory[batter.id] || [];
  battingTeam.batterHistory[batter.id].push('ERR');
  battingTeam.currentBatterIndex = (battingTeam.currentBatterIndex + 1) % battingTeam.lineup.length;
}

type PitchMetaLite = {
  pitchType: string;
  pitchSpeedKmh: number;
  pitchZone: PitchZoneLabel;
  plateX?: number;
  plateZ?: number;
  inStrikeZone?: boolean;
  batterSide?: 'R' | 'L';
  pitchBreaking?: number;
  checkSwing?: TrackingStats['checkSwing'];
  pitchOut?: boolean;
};

/** バットが出かかる割合。early は見送ったボール球（際どいほど多い）、late は当たらなかったボール球のうち。振ったかどうかは、止まった所で決まる（checkSwing.ts） */
const CHECK_SWING = { early: 0.13, late: 0.34 };

function handleStrikeout(
  state: LiveMatchState,
  batter: Player,
  battingTeam: LiveTeam,
  pBox: PitcherBoxScore,
  desc: string,
  ballResult: 'CALLED_STRIKE' | 'SWINGING_STRIKE' = 'SWINGING_STRIKE',
  meta?: PitchMetaLite,
  /** 捕手が逸らし、打者が一塁へ生きる（三振は記録し、アウトは増えない） */
  reached = false,
): PitchOutcome {
  if (!reached) state.outs++;
  state.balls = 0;
  state.strikes = 0;
  pBox.strikeouts++;

  const bBox = (state.isBottom ? state.boxScoreB : state.boxScoreA)[batter.id];
  if (bBox) {
    bBox.atBats++;
    bBox.strikeouts++;
  }
  recordOut(battingTeam, batter, 'K');
  checkInningProgress(state, 0);
  evaluateAutoPause(state);

  const pType = meta?.pitchType ?? 'ストレート';
  const spd = meta?.pitchSpeedKmh ?? 142;
  const res = makePitchResult(pType, spd, ballResult, 0, reached ? 0 : 1, desc, {
    pitchType: pType,
    pitchSpeedKmh: spd,
    pitchZone: meta?.pitchZone ?? 'LOW_OUT',
    plateX: meta?.plateX,
    plateZ: meta?.plateZ,
    inStrikeZone: meta?.inStrikeZone,
    batterSide: meta?.batterSide,
    pitchBreaking: meta?.pitchBreaking,
    ...(meta?.checkSwing ? { checkSwing: meta.checkSwing } : {}),
  });
  state.lastPitch = res;
  return res;
}

function handleWalk(
  state: LiveMatchState,
  batter: Player,
  battingTeam: LiveTeam,
  pBox: PitcherBoxScore,
  desc: string,
  meta?: PitchMetaLite,
): PitchOutcome {
  state.balls = 0;
  state.strikes = 0;
  pBox.walks++;

  const bBox = (state.isBottom ? state.boxScoreB : state.boxScoreA)[batter.id];
  if (bBox) bBox.walks++;

  // 押し出し判定
  let runs = 0;
  if (state.bases.b1 && state.bases.b2 && state.bases.b3) {
    runs = 1;
    if (state.isBottom) state.scoreB++;
    else state.scoreA++;
    const curLine = state.isBottom ? state.lineScoreB : state.lineScoreA;
    curLine[curLine.length - 1] = (curLine[curLine.length - 1] ?? 0) + 1;
  }
  if (state.bases.b1 && state.bases.b2) state.bases.b3 = state.bases.b2;
  if (state.bases.b1) state.bases.b2 = state.bases.b1;
  state.bases.b1 = batter;

  battingTeam.batterHistory[batter.id] = battingTeam.batterHistory[batter.id] || [];
  battingTeam.batterHistory[batter.id].push('BB');
  battingTeam.currentBatterIndex = (battingTeam.currentBatterIndex + 1) % battingTeam.lineup.length;

  checkInningProgress(state, runs);
  evaluateAutoPause(state);

  const pType = meta?.pitchType ?? 'ストレート';
  const spd = meta?.pitchSpeedKmh ?? 138;
  const res = makePitchResult(pType, spd, 'INTENTIONAL_WALK', runs, 0, desc, {
    pitchType: pType,
    pitchSpeedKmh: spd,
    pitchZone: 'BALL',
    plateX: meta?.plateX ?? 0.45,
    plateZ: meta?.plateZ ?? 0.72,
    inStrikeZone: false,
    batterSide: meta?.batterSide,
    pitchBreaking: meta?.pitchBreaking,
    ...(meta?.checkSwing ? { checkSwing: meta.checkSwing } : {}),
  });
  state.lastPitch = res;
  return res;
}

function handleDeadBall(
  state: LiveMatchState,
  batter: Player,
  battingTeam: LiveTeam,
  pBox: PitcherBoxScore,
  pitchType: string,
  speedKmh: number,
  desc: string,
  meta?: PitchMetaLite,
): PitchOutcome {
  state.balls = 0;
  state.strikes = 0;
  pBox.hitByPitch = (pBox.hitByPitch ?? 0) + 1;

  const bBox = (state.isBottom ? state.boxScoreB : state.boxScoreA)[batter.id];
  if (bBox) bBox.hitByPitch = (bBox.hitByPitch ?? 0) + 1;

  // 押し出し判定
  let runs = 0;
  if (state.bases.b1 && state.bases.b2 && state.bases.b3) {
    runs = 1;
    if (state.isBottom) state.scoreB++;
    else state.scoreA++;
    const curLine = state.isBottom ? state.lineScoreB : state.lineScoreA;
    curLine[curLine.length - 1] = (curLine[curLine.length - 1] ?? 0) + 1;
  }
  if (state.bases.b1 && state.bases.b2) state.bases.b3 = state.bases.b2;
  if (state.bases.b1) state.bases.b2 = state.bases.b1;
  state.bases.b1 = batter;

  battingTeam.batterHistory[batter.id] = battingTeam.batterHistory[batter.id] || [];
  battingTeam.batterHistory[batter.id].push('HBP');
  battingTeam.currentBatterIndex = (battingTeam.currentBatterIndex + 1) % battingTeam.lineup.length;

  checkInningProgress(state, runs);
  evaluateAutoPause(state);

  const res = makePitchResult(pitchType, speedKmh, 'DEADBALL', runs, 0, desc, {
    pitchType,
    pitchSpeedKmh: speedKmh,
    pitchZone: 'BALL',
    plateX: meta?.plateX,
    plateZ: meta?.plateZ,
    inStrikeZone: false,
    batterSide: meta?.batterSide,
    pitchBreaking: meta?.pitchBreaking,
  });
  state.lastPitch = res;
  return res;
}

// ---------------------------------------------------------------------------
// イニング交代・試合終了判定
// ---------------------------------------------------------------------------

/** コールドゲームで試合を終える。閉じる前に点差がついているかは呼ぶ側で確かめる */
function callGame(state: LiveMatchState): void {
  const won = state.scoreA > state.scoreB ? state.teamA : state.teamB;
  state.isGameOver = true;
  state.winnerTeamId = won.id;
  state.playLog.unshift(`🎉 ${state.inning}回コールドゲーム！ ${won.name}の勝利！（${state.scoreA} - ${state.scoreB}）`);
}

/**
 * 新しい攻撃が始まる。延長10回からはタイブレークで、無死一・二塁から始める。
 * 打順は前の回から続き、先頭打者の1つ前の打者が一塁、2つ前の打者が二塁の走者になる
 */
function startHalf(state: LiveMatchState): void {
  const [batting, pitching] = state.isBottom ? [state.teamB, state.teamA] : [state.teamA, state.teamB];
  state.playLog.unshift(`攻守交替：${state.inning}回${state.isBottom ? '裏' : '表'} ${batting.name}の攻撃へ`);
  state.cpuShift = undefined;
  if (!isTiebreak(state)) return;
  const n = batting.lineup.length;
  const before = (i: number) => batting.lineup[(batting.currentBatterIndex + n - i) % n];
  state.bases = { b1: before(1), b2: before(2), b3: null };
  batting.offenseMessagesLeft = MESSENGER_TIEBREAK;
  pitching.messagesLeft = MESSENGER_TIEBREAK;
  state.playLog.unshift(`タイブレーク：無死一・二塁（一塁 ${before(1).name.family}、二塁 ${before(2).name.family}）から`);
}

function checkInningProgress(state: LiveMatchState, _runsAdded: number): void {
  const { innings } = rulesOf(state);
  const limit = state.mercyRule ? mercyLeadOf(rulesOf(state), state.inning) : Infinity;
  // 9回以降サヨナラ勝ち判定（裏で後攻が勝ち越し）
  if (state.inning >= innings && state.isBottom && state.scoreB > state.scoreA) {
    state.isGameOver = true;
    state.winnerTeamId = state.teamB.id;
    state.playLog.unshift(`🎉 ゲームセット！ ${state.teamB.name}がサヨナラ勝ち！（${state.scoreA} - ${state.scoreB}）`);
    return;
  }
  // 裏の攻撃中に、後攻がコールドの点差をつけた
  if (state.isBottom && state.scoreB - state.scoreA >= limit) {
    callGame(state);
    return;
  }

  // 3アウトチェンジ
  if (state.outs >= 3) {
    state.offenseTactic = 'NORMAL';
    state.thirdRunner = 'NORMAL';
    state.outs = 0;
    state.balls = 0;
    state.strikes = 0;
    state.bases = { b1: null, b2: null, b3: null };

    if (!state.isBottom) {
      // 表終了 -> 裏開始
      state.isBottom = true;
      state.lineScoreB.push(0);

      // 9回裏で後攻が既にリードしていればゲームセット（X）
      if (state.inning >= innings && state.scoreB > state.scoreA) {
        state.isGameOver = true;
        state.winnerTeamId = state.teamB.id;
        state.lineScoreB[state.lineScoreB.length - 1] = -1; // X
        state.playLog.unshift(`🎉 ゲームセット！ ${state.teamB.name}の勝利！（${state.scoreA} - ${state.scoreB}）`);
        return;
      }
      if (state.scoreB - state.scoreA >= limit) {
        state.lineScoreB[state.lineScoreB.length - 1] = -1; // X
        callGame(state);
        return;
      }
      relievePinchHitPitcher(state, state.teamA);
      startHalf(state);
    } else {
      // 裏終了 -> 次イニング
      state.isBottom = false;
      // 9回終了時、同点でないならゲームセット
      if (state.inning >= innings && state.scoreA !== state.scoreB) {
        state.isGameOver = true;
        state.winnerTeamId = state.scoreA > state.scoreB ? state.teamA.id : state.teamB.id;
        const winner = state.scoreA > state.scoreB ? state.teamA.name : state.teamB.name;
        state.playLog.unshift(`🎉 ゲームセット！ ${winner}の勝利！（${state.scoreA} - ${state.scoreB}）`);
        return;
      }
      if (state.scoreA - state.scoreB >= limit) {
        callGame(state);
        return;
      }
      state.inning++;
      state.lineScoreA.push(0);
      relievePinchHitPitcher(state, state.teamB);
      startHalf(state);
    }
  }
}

// ---------------------------------------------------------------------------
// Auto-Pause 自動一時停止判定
// ---------------------------------------------------------------------------

function evaluateAutoPause(state: LiveMatchState): void {
  state.autoPauseTrigger = null;
  if (state.isGameOver) return;

  const playerBatting = (state.isBottom && state.teamB.isPlayerTeam) || (!state.isBottom && state.teamA.isPlayerTeam);
  const playerPitching = !playerBatting;

  // 1. 得点圏チャンス到来（プレイヤー攻撃時）
  if (state.pauseOnChance && playerBatting && (state.bases.b2 || state.bases.b3) && state.outs < 2) {
    state.autoPauseTrigger = 'CHANCE';
    return;
  }

  // 2. 終盤の大ピンチ（プレイヤー守備時・7回以降で走者あり）
  if (state.pauseOnPinch && playerPitching && stageOf(state) >= 7 && (state.bases.b1 || state.bases.b2 || state.bases.b3)) {
    state.autoPauseTrigger = 'PINCH';
    return;
  }

  // 3. 投手スタミナ警告（ピンチのうちに数える）
  const myTeam = state.teamA.isPlayerTeam ? state.teamA : state.teamB;
  const pState = myTeam.pitcher;
  if (state.pauseOnPinch && (pState.stamina / pState.maxStamina < 0.25 || pState.pitches >= 100)) {
    state.autoPauseTrigger = 'STAMINA';
    return;
  }

  // 4. サヨナラの危機・チャンス
  if ((playerBatting ? state.pauseOnChance : state.pauseOnPinch) && stageOf(state) >= 9 && state.isBottom && Math.abs(state.scoreA - state.scoreB) <= 1) {
    state.autoPauseTrigger = playerBatting ? 'CHANCE' : 'PINCH';
  }
}

function makePitchResult(
  pitchType: string,
  speedKmh: number,
  ballResult: PitchOutcome['ballResult'],
  runsScored: number,
  outsAdded: number,
  description: string,
  tracking: TrackingStats,
): PitchOutcome {
  return {
    pitchType,
    speedKmh,
    ballResult,
    runsScored,
    outsAdded,
    description,
    tracking,
  };
}

// ---------------------------------------------------------------------------
// 選手交代 ＆ 伝令
// ---------------------------------------------------------------------------

/** いま試合に出ているか。投手の打順に代打・代走が出ていれば、その投手はもう退いている */
const isPlaying = (team: LiveTeam, p: Player): boolean =>
  team.lineup.some((x) => x.id === p.id) || (team.pitcher.player.id === p.id && !pitcherIsOut(team));

/** 交代を済ませたあとに呼ぶ。もう試合に出ていない選手を、退いた選手にする */
function retire(team: LiveTeam, ...players: Player[]): void {
  for (const p of players) if (!isPlaying(team, p) && !team.retired.some((x) => x.id === p.id)) team.retired.push(p);
}

/** これから試合に出られる控え。いちど退いた選手と、いま出ている選手は出られない */
const benchPlayer = (team: LiveTeam, id: string): Player | undefined =>
  [...team.bench, ...team.bullpen].find((p) => p.id === id && !isPlaying(team, p) && !team.retired.some((x) => x.id === id));

/** 投手が打順に入れるか。指名打者を兼ねていて代打・代走を出された投手は、投げ続けられても、打順には戻れない */
export const canPitcherBat = (state: LiveMatchState, team: LiveTeam): boolean => {
  const { id } = team.pitcher.player;
  return !(team.id === state.teamA.id ? state.boxScoreA : state.boxScoreB)[id] && !team.lineup.some((p) => p.id === id);
};

/** マウンドに上がる。守備に回っていた投手は、降りたときの体力と球数から続ける */
function takeMound(state: LiveMatchState, team: LiveTeam, p: Player): void {
  team.mound[team.pitcher.player.id] = team.pitcher;
  const maxStamina = pitchLimit(p);
  team.pitcher = team.mound[p.id] ?? {
    player: p,
    pitches: 0,
    stamina: maxStamina * (1 - (team.tired[p.id] ?? 0)),
    maxStamina,
    earnedRuns: 0,
    hitsAllowed: 0,
    strikeouts: 0,
    walks: 0,
  };
  (team.id === state.teamA.id ? state.pitcherBoxA : state.pitcherBoxB)[p.id] ??= {
    playerId: p.id,
    name: `${p.name.family} ${p.name.given}`,
    inningsPitched: 0,
    hits: 0,
    runs: 0,
    earnedRuns: 0,
    walks: 0,
    strikeouts: 0,
    pitches: 0,
  };
}

/** 投手交代。守備に就いている野手は fielderToMound で上げる */
export function changePitcher(state: LiveMatchState, targetTeamId: string, newPitcherId: string): boolean {
  const team = state.teamA.id === targetTeamId ? state.teamA : state.teamB;
  const pBoxes = team.id === state.teamA.id ? state.pitcherBoxA : state.pitcherBoxB;
  const pitcherSlot = team.lineupPositions.indexOf('P');
  const dhSlot = team.lineupPositions.indexOf('DH');
  // 投手の打順に出た代打と、指名打者は、そのままマウンドに上がれる。指名打者が投げると、指名打者はなくなる
  const batting = [pitcherSlot, dhSlot].find((i) => i >= 0 && team.lineup[i].id === newPitcherId);
  const newP = batting !== undefined ? team.lineup[batting] : benchPlayer(team, newPitcherId);
  const oldP = team.pitcher.player;
  // 一度マウンドを降りた投手は、指名打者で残っていても、もう投げられない
  if (!newP || newP.id === oldP.id || (batting !== undefined && pBoxes[newP.id]) || !mayPitch(team, newP)) return false;
  if (batting !== undefined && batting === dhSlot && isDhLocked(state, team)) return false;

  // 投手も打順に入っているときは、その打順を引き継ぐ。指名打者を兼ねる投手は、マウンドを降りても指名打者で残る
  const hitter = pitcherSlot >= 0 ? team.lineup[pitcherSlot] : oldP;
  team.needsPitcher = false;
  if (batting === dhSlot && batting !== undefined) team.lineupPositions = team.lineupPositions.map((p) => (p === 'DH' ? 'P' : p));
  else if (pitcherSlot >= 0) {
    team.lineup[pitcherSlot] = newP;
    const bBox = team.id === state.teamA.id ? state.boxScoreA : state.boxScoreB;
    bBox[newP.id] ??= newBatterBox(newP, 'P', pitcherSlot);
  }

  takeMound(state, team, newP);
  team.bullpen = team.bullpen.filter((p) => p.id !== newPitcherId);
  team.bench = team.bench.filter((p) => p.id !== newPitcherId);
  retire(team, oldP, hitter);

  state.playLog.unshift(`投手交代：${team.name}のマウンドへ ${newP.name.family}${newP.name.given} が登板！`);
  return true;
}

/** 守備に就いている野手がマウンドに上がるとき、空いた守備に入れる選手。今の投手、投手の打順の代打か指名打者、控えの順 */
export function coverersOf(state: LiveMatchState, team: LiveTeam): Player[] {
  const dh = team.lineupPositions.indexOf('DH');
  const holder = team.lineup[dh >= 0 ? dh : team.lineupPositions.indexOf('P')];
  if (!holder || isDhLocked(state, team)) return [];
  const { player } = team.pitcher;
  const pitched = team.id === state.teamA.id ? state.pitcherBoxA : state.pitcherBoxB;
  return [
    ...(isPlaying(team, player) && (holder.id === player.id || canPitcherBat(state, team)) ? [player] : []),
    // マウンドを降りて指名打者だけになった選手は、守備には戻れない
    ...(holder.id !== player.id && !(dh >= 0 && pitched[holder.id]) ? [holder] : []),
    ...team.bench.filter((p) => benchPlayer(team, p.id)),
  ];
}

/**
 * 守備に就いている野手がマウンドに上がり、空いた守備に coverId の選手が入る。
 * coverId の選手は投手の打順（指名打者を使っていれば指名打者の打順）に入り、指名打者はなくなる。
 * 今の投手を守備に回せば試合に残り、あとでまた投げられる
 */
export function fielderToMound(state: LiveMatchState, targetTeamId: string, orderIndex: number, coverId: string): boolean {
  const team = teamOf(state, targetTeamId);
  const pos = team.lineupPositions[orderIndex];
  const cover = coverersOf(state, team).find((p) => p.id === coverId);
  if (!cover || !pos || pos === 'P' || pos === 'DH' || !mayPitch(team, team.lineup[orderIndex])) return false;
  const dh = team.lineupPositions.indexOf('DH');
  const slot = dh >= 0 ? dh : team.lineupPositions.indexOf('P');
  const [fielder, holder, oldP] = [team.lineup[orderIndex], team.lineup[slot], team.pitcher.player];

  team.lineup[slot] = cover;
  team.lineupPositions = team.lineupPositions.map((p, i) => (i === slot ? pos : i === orderIndex ? 'P' : p));
  team.bench = team.bench.filter((p) => p.id !== coverId);
  team.bullpen = team.bullpen.filter((p) => p.id !== coverId);
  (team.id === state.teamA.id ? state.boxScoreA : state.boxScoreB)[coverId] ??= newBatterBox(cover, pos, slot);
  takeMound(state, team, fielder);
  team.needsPitcher = false;
  retire(team, oldP, holder);
  state.playLog.unshift(`投手交代：${team.name}、守備の${fielder.name.family}${fielder.name.given}が登板！ 空いた守備には${cover.name.family}が入る${dh >= 0 ? '。指名打者はなくなります' : ''}`);
  return true;
}

/**
 * 指名打者が、まだ代われないか。試合開始のときの指名打者は、相手の先発投手に1打席は立つ。
 * 相手の先発投手が代わったあとなら、打席に立っていなくても代われる
 */
export function isDhLocked(state: LiveMatchState, team: LiveTeam): boolean {
  const dh = team.lineup[team.lineupPositions.indexOf('DH')];
  if (!dh) return false;
  const mine = team.id === state.teamA.id;
  const starter = (mine ? state.boxScoreA : state.boxScoreB)[dh.id]?.position === 'DH';
  return starter && !team.batterHistory[dh.id]?.length && Object.keys(mine ? state.pitcherBoxB : state.pitcherBoxA).length === 1;
}

/** 投手に代打が出ていて、守りに就く投手がまだ決まっていない */
const pitcherIsOut = (team: LiveTeam): boolean => {
  const slot = team.lineupPositions.indexOf('P');
  return slot >= 0 && team.lineup[slot].id !== team.pitcher.player.id;
};

/** 投手に代打を出した後の守備の投手。自校は監督（プレイヤー）が決めるのを待ち、相手校は控え投手がその打順に入って登板する */
function relievePinchHitPitcher(state: LiveMatchState, team: LiveTeam): void {
  if (!pitcherIsOut(team)) return;
  if (team.isPlayerTeam) team.needsPitcher = true;
  else autoRelieve(state, team);
}

/** 監督まかせで、次の投手を決める。いちばん力の残っている控え投手。控えが1人もいなければ、投手に出した代打の選手が投げる */
export function autoRelieve(state: LiveMatchState, team: LiveTeam): void {
  const next = team.bullpen.filter((p) => mayPitch(team, p)).reduce<Player | undefined>((a, b) => (a && freshness(a, team.tired) >= freshness(b, team.tired) ? a : b), undefined) ?? team.bench.find((p) => mayPitch(team, p)) ?? (pitcherIsOut(team) ? team.lineup[team.lineupPositions.indexOf('P')] : undefined);
  if (next) changePitcher(state, team.id, next.id);
  team.needsPitcher = false;
}

/** その選手が、球数制限の残りがあって、マウンドに上がれるか */
export const mayPitch = (team: LiveTeam, p: Player): boolean => (team.mound[p.id]?.pitches ?? 0) < (team.allowed?.[p.id] ?? Infinity);
/**
 * 球数制限に届いて、次の打者の前に代わらなければならないか。打者の途中で届いたときは、その打者までは投げられる。
 * 代われる投手が1人もいなければ、続けて投げる
 */
export function overPitchLimit(state: LiveMatchState, team: LiveTeam): boolean {
  if (state.balls || state.strikes || team.pitcher.pitches < (team.allowed?.[team.pitcher.player.id] ?? Infinity)) return false;
  return [...team.bullpen, ...team.bench].some((p) => mayPitch(team, p) && benchPlayer(team, p.id));
}

const teamOf = (state: LiveMatchState, id: string): LiveTeam => (state.teamA.id === id ? state.teamA : state.teamB);

/** 控えの選手が、その打順に入る。退いた選手は、もう試合に戻れない。pos は記録に残す出方（代打 PH・代走 PR・守備位置） */
function enterSlot(state: LiveMatchState, team: LiveTeam, slot: number, newPlayerId: string, pos: string): { sub: Player; old: Player } | null {
  const sub = benchPlayer(team, newPlayerId);
  const old = team.lineup[slot];
  if (!sub || !old) return null;

  team.lineup[slot] = sub;
  team.bench = team.bench.filter((p) => p.id !== newPlayerId);
  team.bullpen = team.bullpen.filter((p) => p.id !== newPlayerId);

  const bBox = team.id === state.teamA.id ? state.boxScoreA : state.boxScoreB;
  bBox[sub.id] ??= newBatterBox(sub, pos, slot);
  retire(team, old);
  return { sub, old };
}

/**
 * 代打。指名打者への代打は、そのまま新しい指名打者になる。
 * 打順に入っていない投手が打てるのは、指名打者の代わりだけで、そのときは指名打者がなくなる
 */
export function pinchHit(state: LiveMatchState, targetTeamId: string, orderIndex: number, newPlayerId: string): boolean {
  const team = teamOf(state, targetTeamId);
  if (team.lineupPositions[orderIndex] === 'DH') {
    if (isDhLocked(state, team)) return false;
    if (newPlayerId === team.pitcher.player.id) return pitcherForDh(state, team, 'PH');
  }
  const change = enterSlot(state, team, orderIndex, newPlayerId, 'PH');
  if (!change) return false;
  const { sub, old } = change;
  state.playLog.unshift(`代打コール：${team.name}、${old.name.family}に代わり代打 ${sub.name.family}${sub.name.given}！`);
  return true;
}

/** 代走。塁にいる走者と交代し、走者の打順に入る */
export function pinchRun(state: LiveMatchState, targetTeamId: string, base: keyof LiveBases, newPlayerId: string): boolean {
  const team = teamOf(state, targetTeamId);
  const runner = state.bases[base];
  if (!runner || team.id !== (state.isBottom ? state.teamB : state.teamA).id) return false;
  const at = team.lineup.findIndex((p) => p.id === runner.id);
  if (team.lineupPositions[at] === 'DH' && newPlayerId === team.pitcher.player.id) {
    if (!pitcherForDh(state, team, 'PR')) return false;
    state.bases[base] = team.pitcher.player;
    handOverRunner(state, runner.id, team.pitcher.player.id);
    return true;
  }
  const change = enterSlot(state, team, at, newPlayerId, 'PR');
  if (!change) return false;
  const { sub, old } = change;
  state.bases[base] = sub;
  handOverRunner(state, old.id, sub.id);
  state.playLog.unshift(`代走：${team.name}、${old.name.family}に代わり ${sub.name.family}${sub.name.given}！`);
  return true;
}

/** 還ったときの失点は、元の走者を出した投手につく */
function handOverRunner(state: LiveMatchState, from: string, to: string): void {
  const charged = state.book.runners.get(from);
  if (!charged) return;
  state.book.runners.delete(from);
  state.book.runners.set(to, charged);
}

/** 投手が、指名打者の代打か代走に出る。指名打者はなくなり、投手がその打順に入る */
function pitcherForDh(state: LiveMatchState, team: LiveTeam, pos: 'PH' | 'PR'): boolean {
  const slot = team.lineupPositions.indexOf('DH');
  const old = team.lineup[slot];
  const { player } = team.pitcher;
  if (slot < 0 || !canPitcherBat(state, team)) return false;
  team.lineup[slot] = player;
  team.lineupPositions = team.lineupPositions.map((p) => (p === 'DH' ? 'P' : p));
  (team.id === state.teamA.id ? state.boxScoreA : state.boxScoreB)[player.id] ??= newBatterBox(player, pos, slot);
  retire(team, old);
  state.playLog.unshift(`${pos === 'PH' ? '代打' : '代走'}：${team.name}、指名打者の${old.name.family}に代わり、投手の${player.name.family}。指名打者はなくなります`);
  return true;
}

/** 指名打者が守りに就く。代わった野手の打順に投手が入り、指名打者はなくなる */
export function dhToField(state: LiveMatchState, targetTeamId: string, orderIndex: number): boolean {
  const team = teamOf(state, targetTeamId);
  const slot = team.lineupPositions.indexOf('DH');
  const pos = team.lineupPositions[orderIndex];
  const { player } = team.pitcher;
  // 投手が兼ねているときは、投手のまま守備には就けない。マウンドを降りて指名打者だけになった選手も、守備には戻れない
  const box = team.id === state.teamA.id ? state.boxScoreA : state.boxScoreB;
  const pit = team.id === state.teamA.id ? state.pitcherBoxA : state.pitcherBoxB;
  if (slot < 0 || !pos || pos === 'P' || pos === 'DH' || pit[team.lineup[slot].id] || !canPitcherBat(state, team) || isDhLocked(state, team)) return false;
  const [dh, old] = [team.lineup[slot], team.lineup[orderIndex]];
  team.lineup[orderIndex] = player;
  team.lineupPositions = team.lineupPositions.map((p, i) => (i === slot ? pos : i === orderIndex ? 'P' : p));
  box[player.id] ??= newBatterBox(player, 'P', orderIndex);
  retire(team, old);
  state.playLog.unshift(`守備交代：${team.name}、指名打者の${dh.name.family}が守りに就き、${old.name.family}の打順に投手の${player.name.family}が入る。指名打者はなくなります`);
  return true;
}

/** 守備交代。控えの選手が、同じ打順・同じ守備位置に入る（投手は changePitcher で代える） */
export function replaceFielder(state: LiveMatchState, targetTeamId: string, orderIndex: number, newPlayerId: string): boolean {
  const team = teamOf(state, targetTeamId);
  const pos = team.lineupPositions[orderIndex];
  if (pos === 'P' || pos === 'DH') return false;
  const change = enterSlot(state, team, orderIndex, newPlayerId, pos);
  if (!change) return false;
  state.playLog.unshift(`守備交代：${team.name}、${change.old.name.family}に代わり ${change.sub.name.family}${change.sub.name.given}`);
  return true;
}

/** 出ている2人の守備位置を入れ替える（投手と指名打者は動かせない） */
export function swapFielders(state: LiveMatchState, targetTeamId: string, a: number, b: number): boolean {
  const team = teamOf(state, targetTeamId);
  const pos = [...team.lineupPositions];
  if (a === b || !pos[a] || !pos[b] || [pos[a], pos[b]].some((p) => p === 'P' || p === 'DH')) return false;
  [pos[a], pos[b]] = [pos[b], pos[a]];
  team.lineupPositions = pos;
  state.playLog.unshift(`守備変更：${team.name}、${team.lineup[a].name.family}と${team.lineup[b].name.family}の守備位置を入れ替え`);
  return true;
}

/** 守備の伝令（3回まで。タイブレークでは1つの回に1回）。この1打席だけ投手の制球と変化球が上がり、スタミナも少し戻る */
export function sendMessenger(state: LiveMatchState, targetTeamId: string): boolean {
  const team = teamOf(state, targetTeamId);
  const pitcher = team.pitcher.player;
  if (team.messagesLeft <= 0 || team.messengerTargetId === pitcher.id) return false;

  team.messagesLeft--;
  team.messengerTargetId = pitcher.id;
  const heal = team.pitcher.maxStamina * 0.12;
  team.pitcher.stamina = Math.min(team.pitcher.maxStamina, team.pitcher.stamina + heal);

  state.playLog.unshift(`📣 守備の伝令！内野陣がマウンドに集まり、${pitcher.name.family}がひと息つく（残${team.messagesLeft}回）`);
  return true;
}

/** 攻撃の伝令（3回まで。タイブレークでは1つの回に1回）。いまの打者のミート・長打力・選球眼が、この1打席だけ上がる */
export function sendBatterMessenger(state: LiveMatchState): boolean {
  const team = state.isBottom ? state.teamB : state.teamA;
  const batter = team.lineup[team.currentBatterIndex % team.lineup.length];
  if (team.offenseMessagesLeft <= 0 || team.messengerTargetId === batter.id) return false;

  team.offenseMessagesLeft--;
  team.messengerTargetId = batter.id;
  state.playLog.unshift(`📣 攻撃の伝令！${batter.name.family}が打席で集中する（残${team.offenseMessagesLeft}回）`);
  return true;
}

/** 申告敬遠（投球数消費ゼロで打者を一塁へ歩かせる） */
export function issueIntentionalWalk(state: LiveMatchState): PitchOutcome {
  const battingTeam = state.isBottom ? state.teamB : state.teamA;
  const pitchingTeam = state.isBottom ? state.teamA : state.teamB;
  const batter = battingTeam.lineup[battingTeam.currentBatterIndex % battingTeam.lineup.length];
  const pBoxMap = state.isBottom ? state.pitcherBoxA : state.pitcherBoxB;
  const pBox = pBoxMap[pitchingTeam.pitcher.player.id];
  const outcome = playInAtBat(state, () => handleWalk(state, batter, battingTeam, pBox, `✋ 申告敬遠：${batter.name.family}を一塁へ歩かせる！`));
  state.playLog.unshift(outcome.description);
  return outcome;
}

// ---------------------------------------------------------------------------
// 開発・バランス検証用 5回高速シミュレーション
// ---------------------------------------------------------------------------

export interface SimPitcherInput {
  arm: number;
  form: number;
  control: number;
  breaking: number;
  stamina: number;
  guts: number;
  condition: number; // -5 .. +5
  throws: Handedness;
  traits?: string[];
}

export interface SimResult {
  matches: number;
  innings: number;
  pitches: number;
  pitchesPerInning: number;
  strikes: number;
  balls: number;
  strikeRate: number; // %
  walks: number;
  deadBalls: number;
  hits: number;
  singles: number;
  doubles: number;
  triples: number;
  homeRuns: number;
  runs: number;
  earnedRuns: number;
  strikeouts: number;
  k9: number; // 奪三振率 (K/9)
  era: number;
  maxSpeedKmh: number;
}

export function createAverageBatter(idx: number): Player {
  return {
    id: `opp-batter-${idx}`,
    name: { family: `平均`, given: `${idx}番` },
    faceSeed: '0123456789abcdef',
    grade: 2,
    position: idx === 1 ? 'CF' : idx === 2 ? '2B' : idx === 3 ? '3B' : idx === 4 ? '1B' : idx === 5 ? 'LF' : idx === 6 ? 'RF' : idx === 7 ? 'SS' : idx === 8 ? 'C' : 'P',
    throws: 'R',
    bats: idx % 2 === 0 ? 'L' : 'R',
    personality: 'NORMAL' as any,
    growthType: 'NORMAL',
    abilities: {
      power: 50,
      contact: 50,
      eye: 50,
      speed: 50,
      accel: 50,
      fielding: 50,
      guts: 50,
      arm: 50,
      control: 50,
      form: 50,
      judgment: 50,
      reaction: 50,
      breaking: 50,
      stamina: 50,
      bunt: 50,
      lead: 50,
    },
    condition: 0,
    fatigue: 0,
    injury: null,
    traits: [],
  };
}

export function createTestPitcher(input: SimPitcherInput): Player {
  return {
    id: 'test-pitcher',
    name: { family: '検証', given: 'エース' },
    faceSeed: 'abcdef0123456789',
    grade: 3,
    position: 'P',
    throws: input.throws ?? 'R',
    bats: 'R',
    personality: 'COOL',
    growthType: 'NORMAL',
    abilities: {
      power: 40,
      contact: 40,
      eye: 40,
      speed: 50,
      accel: 50,
      fielding: 55,
      guts: input.guts,
      arm: input.arm,
      control: input.control,
      form: input.form,
      judgment: 55,
      reaction: 55,
      breaking: input.breaking,
      stamina: input.stamina,
      bunt: 40,
      lead: 20,
    },
    condition: input.condition ?? 0,
    fatigue: 0,
    injury: null,
    traits: input.traits || [],
    // 能力だけの効き目を見るので、補正のない投げ方にする
    forms: { pitching: { form: 'OVERHAND_HIGH', edits: {} } },
  };
}

export function simulateInnings(input: SimPitcherInput, targetInnings = 9, rng?: Rng): SimResult {
  const simRng = rng || new Rng(Date.now() ^ (Math.random() * 0x7fffffff));
  const oppRoster = Array.from({ length: 9 }, (_, i) => createAverageBatter(i + 1));
  const testPitcher = createTestPitcher(input);
  // 検証高校の野手陣（テスト投手が唯一の投手になるよう、野手ポジションに設定）
  const myFielders = oppRoster.map((p, idx) => ({
    ...p,
    id: `my-fielder-${idx + 1}`,
    position: (idx === 7 ? 'C' : 'OF') as any,
  }));
  const myRoster = [testPitcher, ...myFielders.slice(1)];

  const defaultStadium: StadiumSpec = {
    name: '標準球場',
    foulLine: 98,
    center: 120,
    fenceHeight: 3.0,
  };

  const state = createLiveMatch({
    matchId: `sim-${Date.now()}`,
    tournamentTitle: 'シミュレーション検証',
    roundName: `${targetInnings}回戦`,
    stadium: defaultStadium,
    teamA: {
      id: 'opp-team',
      name: '平均高校',
      prefecture: '福岡県',
      isPlayerTeam: false,
      roster: oppRoster,
      uniform: { capColor: '#334155', shirtColor: '#f1f5f9', pantsColor: '#f1f5f9', underShirtColor: '#334155' },
    },
    teamB: {
      id: 'test-team',
      name: '検証高校',
      prefecture: '福岡県',
      isPlayerTeam: true,
      roster: myRoster,
      uniform: { capColor: '#1e3a8a', shirtColor: '#ffffff', pantsColor: '#ffffff', underShirtColor: '#1e3a8a' },
    },
  });

  let totalPitches = 0;
  let strikes = 0;
  let balls = 0;
  let walks = 0;
  let deadBalls = 0;
  let singles = 0;
  let doubles = 0;
  let triples = 0;
  let homeRuns = 0;
  let strikeouts = 0;
  let runs = 0;
  let completedOuts = 0;
  const targetOuts = targetInnings * 3;
  const maxPitchesLimit = targetInnings * 45; // 9回なら約400球リミット

  // targetInnings（9回＝計27アウト）を投球
  while (completedOuts < targetOuts && totalPitches < maxPitchesLimit) {
    // 常に表（相手打線 vs テスト投手）・ゲームセット判定を抑止して指定回数を投げ切る
    state.isBottom = false;
    state.isGameOver = false;

    const outcome = stepPitch(state, simRng);
    totalPitches++;

    const isWalk = outcome.ballResult === 'INTENTIONAL_WALK' || outcome.description.includes('四球');
    const isDeadBall = outcome.ballResult === 'DEADBALL' || outcome.description.includes('死球');

    if (outcome.ballResult === 'BALL' || isWalk) {
      balls++;
    } else if (isDeadBall) {
      deadBalls++;
    } else {
      strikes++;
    }

    if (isWalk) {
      walks++;
    }

    if (outcome.description.includes('三振')) {
      strikeouts++;
    }

    if (outcome.inPlayOutcome === '1B') singles++;
    else if (outcome.inPlayOutcome === '2B') doubles++;
    else if (outcome.inPlayOutcome === '3B') triples++;
    else if (outcome.inPlayOutcome === 'HR') homeRuns++;

    runs += outcome.runsScored;
    completedOuts += outcome.outsAdded;

    // 3アウトチェンジが起きた場合のイニング進行
    if (state.isBottom || state.outs >= 3) {
      state.isBottom = false;
      state.isGameOver = false;
      state.outs = 0;
      state.bases = { b1: null, b2: null, b3: null };
      state.inning++;
    }
  }

  const hits = singles + doubles + triples + homeRuns;
  const strikeRate = totalPitches > 0 ? (strikes / totalPitches) * 100 : 0;
  const era = (runs * 9) / targetInnings;
  const k9 = (strikeouts * 9) / targetInnings;
  const maxSpeedKmh = Math.round(topSpeed(testPitcher));

  return {
    matches: 1,
    innings: targetInnings,
    pitches: totalPitches,
    pitchesPerInning: Number((totalPitches / targetInnings).toFixed(1)),
    strikes,
    balls,
    strikeRate: Number(strikeRate.toFixed(1)),
    walks,
    deadBalls,
    hits,
    singles,
    doubles,
    triples,
    homeRuns,
    runs,
    earnedRuns: runs,
    strikeouts,
    k9: Number(k9.toFixed(2)),
    era: Number(era.toFixed(2)),
    maxSpeedKmh,
  };
}

export function simulateNineInnings(input: SimPitcherInput, rng?: Rng): SimResult {
  return simulateInnings(input, 9, rng);
}

export function simulateFiveInnings(input: SimPitcherInput, rng?: Rng): SimResult {
  return simulateInnings(input, 5, rng);
}

export function simulateMultipleMatches(input: SimPitcherInput, count = 10, targetInnings = 9): SimResult {
  const results: SimResult[] = [];
  for (let i = 0; i < count; i++) {
    results.push(simulateInnings(input, targetInnings));
  }

  const avg = (fn: (r: SimResult) => number) =>
    Number((results.reduce((sum, r) => sum + fn(r), 0) / count).toFixed(1));

  return {
    matches: count,
    innings: targetInnings,
    pitches: avg((r) => r.pitches),
    pitchesPerInning: avg((r) => r.pitchesPerInning),
    strikes: avg((r) => r.strikes),
    balls: avg((r) => r.balls),
    strikeRate: avg((r) => r.strikeRate),
    walks: avg((r) => r.walks),
    deadBalls: avg((r) => r.deadBalls),
    hits: avg((r) => r.hits),
    singles: avg((r) => r.singles),
    doubles: avg((r) => r.doubles),
    triples: avg((r) => r.triples),
    homeRuns: avg((r) => r.homeRuns),
    runs: avg((r) => r.runs),
    earnedRuns: avg((r) => r.earnedRuns),
    strikeouts: avg((r) => r.strikeouts),
    k9: Number((results.reduce((sum, r) => sum + r.k9, 0) / count).toFixed(2)),
    era: Number((results.reduce((sum, r) => sum + r.era, 0) / count).toFixed(2)),
    maxSpeedKmh: results[0].maxSpeedKmh,
  };
}
