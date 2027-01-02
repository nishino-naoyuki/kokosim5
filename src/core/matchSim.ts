import { topSpeed, velocityScore } from './abilities';
import { overall } from './lineup';
import { gameStage, mercyLeadOf, STANDARD_RULES, type MatchRules } from './matchRules';
import { flightTime } from './pitch';
import { formEffect, formMatchup } from './pitchingForm';
import { clamp, type Rng } from './rng';
import { leadOf, mixOf, USUAL_LEAD } from './pitchCall';
import { batterUp, benchCheer, buntUp, hasTrait, pitchCost, pitcherUp, quickSec, simUp, stealStartSec, tiredControl, tiredWild, type AtBat, type BenchCheer } from './traits';
import { chooseReliever, pitchLimit, tiredDrop, type TiredMap } from './pitcherRest';
import type { Player } from './types';

/**
 * 他校試合の高速シミュレーション（Inning-by-Inning Sim）。
 * school_master_and_tournament_specification.md 5章。
 * 「○%で番狂わせ」のような作為的フラグは一切使わず、打席ごとの確率の積み重ねで結果を決める。
 */

export interface TeamProfile {
  id: string;
  name: string;
  /** 打順 1〜9 */
  lineup: Player[];
  /** 指名打者の打順（0始まり）。省くと、投手も打順に入る */
  dh?: number;
  /** 投手（先発→救援の順） */
  pitchers: Player[];
  /** 捕手。省くと、打順の中から捕手を探す */
  catcher?: Player;
  /** 前の試合の疲れが残っている投手（選手ID → 0〜0.9） */
  tired?: TiredMap;
  /** このあとも試合があるので、大差のときは先発を早めに下げる */
  restAhead?: boolean;
  /** 今日投げられる球数（選手ID → 球数）。球数制限のある大会だけ */
  allowed?: Readonly<Record<string, number>>;
  /** 球数制限で投げられる投手が1人もいなくなったときだけ投げる、控えの野手 */
  emergency?: readonly Player[];
  /** ベンチから声を出している、控えの特性 */
  cheer?: BenchCheer;
}

/** 打者の成績。1試合分にも、大会の合計にも使う */
export interface BatLine {
  games: number;
  pa: number;
  ab: number;
  h: number;
  d2: number;
  hr: number;
  rbi: number;
  bb: number;
  k: number;
}

/** 投手の成績。outs は取ったアウトの数（3つで1回） */
export interface PitLine {
  games: number;
  outs: number;
  h: number;
  hr: number;
  bb: number;
  k: number;
  r: number;
  er: number;
  pitches: number;
  win: number;
  loss: number;
}

/** 1校の1試合分の成績。bat は打順、pit は登板した順 */
export interface TeamBox {
  bat: [playerId: string, line: BatLine][];
  /** bat と同じ並びの守備位置（'PH' は代打、'PR' は代走）。実際に戦った試合だけにあり、10人目からは途中から出た選手 */
  pos?: string[];
  pit: [playerId: string, line: PitLine][];
  /** 計算した試合の、打席ごとの記録。bat と同じ並びで、打席を「回:結果:打点」にして ; でつなぐ（実際に戦った試合のものは、戦績に残す） */
  turns?: string[];
  /** 計算した試合の得点。bat と同じ並び */
  runs?: number[];
  /** 計算した試合の盗塁。bat と同じ並び */
  steals?: number[];
  /** 計算した試合で、対戦した打者の数。pit と同じ並び */
  faced?: number[];
}

/** 打席ごとの記録に残す結果。BUNT_OUT は送りバントの失敗 */
export type SimTile = 'BB' | 'K' | 'HIT' | '2B' | 'HR' | 'ERR' | 'OUT' | 'DOUBLE_PLAY' | 'SAC_FLY' | 'SAC_BUNT' | 'BUNT_OUT';

export const emptyBat = (): BatLine => ({ games: 0, pa: 0, ab: 0, h: 0, d2: 0, hr: 0, rbi: 0, bb: 0, k: 0 });
export const emptyPit = (): PitLine => ({ games: 0, outs: 0, h: 0, hr: 0, bb: 0, k: 0, r: 0, er: 0, pitches: 0, win: 0, loss: 0 });

export interface GameResult {
  winnerId: string;
  /** 先攻（teamA）・後攻（teamB）の得点 */
  scoreA: number;
  scoreB: number;
  innings: number;
  lineScoreA: number[];
  lineScoreB: number[];
  hitsA: number;
  hitsB: number;
  errorsA: number;
  errorsB: number;
  boxA: TeamBox;
  boxB: TeamBox;
  /** A が後攻だった試合（組み合わせの上側の学校が後攻だったとき） */
  aBatsLast?: boolean;
}

/** 名簿から実戦用チーム構成（打順9人＋投手陣）を自動編成する */
export function buildTeamProfile(id: string, name: string, roster: readonly Player[]): TeamProfile {
  const healthy = roster.filter((p) => !p.injury);
  const pitchers = healthy
    .filter((p) => p.position === 'P')
    .sort((a, b) => overall(b) - overall(a));
  const batterScore = (p: Player) =>
    p.abilities.power * 0.3 + p.abilities.contact * 0.35 + p.abilities.eye * 0.15 + p.abilities.speed * 0.1 + p.abilities.guts * 0.1;
  const fielders = healthy.filter((p) => p.position !== 'P').sort((a, b) => batterScore(b) - batterScore(a));
  // 投手が足りない場合は野手から補充
  while (pitchers.length < 2 && fielders.length > 9) pitchers.push(fielders.pop()!);
  const lineup = fielders.slice(0, 9);
  // 打撃の良い順に並べ、2番に巧打者・4番に長打者を置く簡易打順
  const sorted = lineup.slice().sort((a, b) => batterScore(b) - batterScore(a));
  const order: Player[] = [];
  const slots = [3, 0, 1, 2, 4, 5, 6, 7, 8]; // 打順1〜9 に入れる sorted の index
  for (const idx of slots) if (sorted[idx]) order.push(sorted[idx]);
  return { id, name, lineup: order.length ? order : lineup, pitchers, cheer: benchCheer(healthy.filter((p) => !lineup.includes(p) && p !== pitchers[0])) };
}

interface PitcherState {
  player: Player;
  /** 投げた球数。前の試合の疲れが残っていれば、その分から始まる */
  pitches: number;
  line: PitLine;
  faced: number;
  /** 打者ごとの、この試合で対戦した回数 */
  met: Map<string, number>;
}

const onMound = (player: Player, team: TeamProfile): PitcherState => ({ player, pitches: (team.tired?.[player.id] ?? 0) * pitchLimit(player), line: { ...emptyPit(), games: 1 }, faced: 0, met: new Map() });

/** 残りの体力（0〜1） */
const leftOf = (ps: PitcherState): number => Math.max(0, 1 - ps.pitches / pitchLimit(ps.player));

type PaOutcome = 'K' | 'BB' | 'OUT' | 'ERR' | '1B' | '2B' | 'HR' | 'SAC' | 'SAC_FAIL';

/** 守りについた9人の平均。50 との差を 10 で割った値 */
interface Defense {
  fielding: number;
  speed: number;
  arm: number;
  catcher: Player | undefined;
}

const unit = (v: number): number => (v - 50) / 10;
const chanceOf = (x: number): number => 1 / (1 + Math.exp(-x));
const NO_UP = { contact: 0, power: 0, eye: 0, control: 0, breaking: 0, homer: 0, hit: 0 };
/** 捕手のリードが10高いごとに、緩急と構える所で球が打ちにくくなる分（球の力。エンジンの試合で測ったもの） */
const LEAD_READ = 0.02;

/**
 * 1打席の結果。打者と投手、1人ずつの能力だけで決まり、チームの戦力の数字は使わない。
 *
 * 式の係数は、自校の試合の計算（match/engine.ts。1球ごとの投球・スイング・打球の物理）を、いろいろな強さの学校で
 * 2,340試合・約18万打席行い、その打席の結果にロジスティック回帰で合わせたもの（2026-12-31。半分は甲子園球場、半分は各地の球場。特性は外して測った）。
 * 凡退には、捕られたファウルフライも入る。koshien は甲子園球場での試合で、広いので本塁打が減り、二・三塁打が増える。
 * だから、同じ投手と打者なら、自校の試合でも他校どうしの試合でも、同じくらいの割合で三振や安打になる。
 * エンジンの打撃の計算を変えたときは、係数も取り直す（tests/sim_matches_engine.test.ts が、ずれを見つける）。
 */
function plateAppearance(batter: Player, pitcher: PitcherState, defense: Defense, runnerOnFirst: boolean, koshien: boolean, scene: AtBat, rng: Rng): { outcome: PaOutcome; pitches: number } {
  const a = batter.abilities;
  const thrower = pitcher.player;
  const lead = leadOf(defense.catcher);
  // 球種ごとの制球とキレを、捕手が要求する割合で平均したもの。エンジンと同じく、能力の値の代わりに使う
  const q = mixOf(thrower, lead);
  const special = batter.traits.length || thrower.traits.length || defense.catcher?.traits.length || scene.disturb || scene.batBench?.mood || scene.batBench?.voice || scene.pitBench?.mood || formMatchup(thrower, batter.bats, scene.meet);
  const [bu, pu, su] = special ? [batterUp(batter, thrower, scene), pitcherUp(thrower, batter, defense.catcher, scene), simUp(batter, thrower)] : [NO_UP, NO_UP, NO_UP];
  /** 緩急と構える所の分。球種を選ぶ分は mixOf に入っている */
  const read = (lead - USUAL_LEAD) / 10;
  const left = leftOf(pitcher);
  const tired = 1 - left;
  const contact = unit(a.contact + bu.contact + su.contact);
  const power = unit(a.power + bu.power);
  const eye = unit(a.eye + bu.eye + su.eye);
  const speed = unit(a.speed);
  const wild = pu.control + su.control + tiredControl(thrower, left);
  const control = unit(q.control + wild);
  /** 球の力。エンジンの pitcherStuff と同じ */
  const stuff = unit((q.breaking + pu.breaking + su.breaking) * 0.5 + velocityScore(thrower) * 0.35 + (q.control + wild) * 0.15 - tiredDrop(left)) + read * LEAD_READ;

  // 四球・死球
  const walk = -2.82 + 0.267 * eye - 0.28 * control + 0.083 * contact + 0.006 * stuff + 1.382 * tired * tiredWild(thrower) - 0.03 * control ** 2 - 0.011 * eye ** 2 + 0.012 * eye * control;
  if (rng.chance(chanceOf(walk))) return { outcome: 'BB', pitches: Math.round(rng.float(4.3, 8.3)) };

  const strikeout = -1.655 - 0.4 * contact + 0.596 * stuff - 0.108 * eye + 0.016 * control + 0.14 * tired - 0.04 * contact ** 2 - 0.031 * stuff ** 2 + 0.054 * contact * stuff;
  if (rng.chance(chanceOf(strikeout))) return { outcome: 'K', pitches: Math.round(rng.float(3, 6.4)) };

  // 前に飛んだ打球
  const pitches = Math.round(rng.float(1, 5.7));
  const homer = -6.782 + 0.882 * power - 0.002 * contact - 0.068 * stuff - 0.054 * power ** 2 - (koshien ? 0.5 : 0) + su.homer;
  if (rng.chance(chanceOf(homer))) return { outcome: 'HR', pitches };
  const hit = -0.891 + 0.098 * contact + 0.062 * power - 0.029 * stuff + 0.02 * speed - 0.075 * defense.fielding - 0.107 * defense.speed - 0.048 * defense.arm + 0.005 * power ** 2 - 0.001 * contact ** 2 + (runnerOnFirst ? 0.063 : 0) + (koshien ? 0.035 : 0) + su.hit;
  if (rng.chance(chanceOf(hit))) {
    // 三塁打は、二塁打に含める
    const long = -1.802 + 0.251 * power + 0.001 * contact - 0.01 * stuff + 0.036 * speed - 0.065 * defense.speed - 0.109 * defense.arm + (koshien ? 0.147 : 0);
    return { outcome: rng.chance(chanceOf(long)) ? '2B' : '1B', pitches };
  }
  const error = -2.747 - 0.064 * defense.fielding + 0.013 * speed - 0.037 * defense.arm - 0.109 * defense.speed;
  return { outcome: rng.chance(chanceOf(error)) ? 'ERR' : 'OUT', pitches };
}

/** 送りバントをするか、決まるか。無死で走者一塁（二塁）、点差が開いていないときに、中軸のほかの打者がする */
function sacrifice(batter: Player, slot: number, bases: Bases, outs: number, lead: number, inning: number, rng: Rng): { outcome: PaOutcome; pitches: number } | null {
  if (outs > 0 || !bases.b1 || bases.b3 || lead < -3 || lead > 4) return null;
  const a = batter.abilities;
  const want = 0.55 + (50 - (a.contact * 0.6 + a.power * 0.4)) / 70 - (slot >= 2 && slot <= 4 ? 0.32 : 0);
  if (!rng.chance(clamp(want, 0, 0.9))) return null;
  // 終盤の競った場面では、度胸も効く
  const nerve = inning >= 7 && Math.abs(lead) <= 1 ? (a.guts - 62) * 0.4 : 0;
  const ok = rng.chance(clamp(0.42 + ((a.bunt ?? 45) + buntUp(batter) + nerve) * 0.0055, 0.3, 0.93));
  return { outcome: ok ? 'SAC' : 'SAC_FAIL', pitches: Math.round(rng.float(1, 3.4)) };
}

/** 塁に出ている走者。還ったときの失点は、塁に出した投手につく */
interface Runner {
  player: Player;
  pitcher: PitcherState;
  /** 失策やタイブレークで出た走者は、還っても自責点にならない */
  earned: boolean;
}

interface Bases {
  b1: Runner | null;
  b2: Runner | null;
  b3: Runner | null;
}

/** 盗塁の成功率が、1秒あたりに変わる量（エンジンの盗塁を、スタートの時刻だけ変えて測ったもの） */
const STEAL_PER_SEC = 3;
/** 投手が放してから捕手に届くまでの距離 (m) と、走者がいるときの最高球速との差 (km/h)。エンジンの盗塁（match/homePlay.ts）と同じ */
const THROW_HOME_M = 16.8;
const USUAL_SLOWER = 6;
/** 投球フォームの型で球が遅い分だけ、捕手に届くのが遅れる時間 (s) */
function slowFormSec(pitcher: Player): number {
  const { kmh } = formEffect(pitcher);
  if (!kmh) return 0;
  const v = topSpeed(pitcher) - USUAL_SLOWER;
  return flightTime(THROW_HOME_M, v) - flightTime(THROW_HOME_M, v - kmh);
}

/** 打席の途中の、盗塁と暴投・捕逸。起きる割合は、エンジンの試合で数えたもの */
function betweenPitches(bases: Bases, defense: Defense, pitcher: Player, rng: Rng): { scored: Runner[]; stole: Runner | null; caught: boolean } {
  const { b1, b2, b3 } = bases;
  const none = { scored: [], stole: null, caught: false };
  if (!b1 && !b2 && !b3) return none;
  if (rng.chance(0.05)) {
    // 球が逸れて、みんなが1つずつ進む
    [bases.b1, bases.b2, bases.b3] = [null, b1, b2];
    return { ...none, scored: b3 ? [b3] : [] };
  }
  if (!b1 || b2) return none;
  const speed = b1.player.abilities.speed - 50;
  if (!rng.chance(clamp(0.13 + speed * 0.004, 0.02, 0.35) * (b3 ? 0.35 : 1))) return none;
  bases.b1 = null;
  // スタートと、投手が放すまでの早さ、球が届くまでの早さ
  const jump = (quickSec(pitcher) + slowFormSec(pitcher) - stealStartSec(b1.player)) * STEAL_PER_SEC;
  if (!rng.chance(clamp(0.8 + speed * 0.005 - defense.arm * 0.03 + jump, 0.3, 0.97))) return { ...none, caught: true };
  bases.b2 = b1;
  return { ...none, stole: b1 };
}

/** 走者を進塁させ、還った走者を返す。進む割合は、エンジンの試合で数えたもの */
function advance(
  bases: Bases,
  outcome: PaOutcome,
  batter: Runner,
  outs: number,
  fielding: number,
  rng: Rng,
): { scored: Runner[]; extraOuts: number; sacFly: boolean } {
  let sacFly = false;
  const scored: Runner[] = [];
  const home = (r: Runner | null) => {
    if (r) scored.push(r);
  };
  let extraOuts = 0;
  const speedOf = (r: Runner) => r.player.abilities.speed;
  switch (outcome) {
    case 'HR':
      for (const r of [bases.b3, bases.b2, bases.b1, batter]) home(r);
      bases.b1 = bases.b2 = bases.b3 = null;
      break;
    case '2B': {
      home(bases.b3);
      home(bases.b2);
      const b1 = bases.b1;
      bases.b3 = null;
      bases.b2 = batter;
      if (b1) {
        if (rng.chance(clamp(0.5 + (speedOf(b1) - 50) * 0.006, 0.15, 0.9))) home(b1);
        else bases.b3 = b1;
      }
      bases.b1 = null;
      break;
    }
    case '1B': {
      home(bases.b3);
      const b2 = bases.b2;
      const b1 = bases.b1;
      bases.b3 = null;
      bases.b2 = null;
      if (b2) {
        if (rng.chance(clamp([0.48, 0.61, 0.77][outs] + (speedOf(b2) - 50) * 0.006, 0.2, 0.95))) home(b2);
        else bases.b3 = b2;
      }
      if (b1) {
        if (!bases.b3 && rng.chance(clamp(0.28 + (speedOf(b1) - 50) * 0.005, 0.1, 0.55))) bases.b3 = b1;
        else bases.b2 = b1;
      }
      bases.b1 = batter;
      break;
    }
    case 'ERR': {
      const { b1, b2 } = bases;
      home(bases.b3);
      bases.b1 = bases.b2 = bases.b3 = null;
      if (b2) {
        if (rng.chance(b1 ? 0.45 : 0.54)) home(b2);
        else bases.b3 = b2;
      }
      if (b1) {
        if (!bases.b3 && rng.chance(0.35)) bases.b3 = b1;
        else bases.b2 = b1;
      }
      if (!bases.b2 && rng.chance(0.22)) bases.b2 = batter;
      else bases.b1 = batter;
      break;
    }
    case 'BB': {
      // 押し出される走者だけが進む
      if (bases.b1 && bases.b2) home(bases.b3);
      if (bases.b1 && bases.b2) bases.b3 = bases.b2;
      if (bases.b1) bases.b2 = bases.b1;
      bases.b1 = batter;
      break;
    }
    case 'OUT': {
      if (outs < 2) {
        // 併殺
        if (bases.b1 && rng.chance(chanceOf(-1.71 - 0.375 * unit(speedOf(batter)) + 0.582 * fielding))) {
          extraOuts = 1;
          bases.b1 = null;
          break;
        }
        // 犠牲フライと、ゴロの間の得点
        if (bases.b3 && rng.chance(0.463)) {
          home(bases.b3);
          bases.b3 = null;
          sacFly = rng.chance(0.55);
          if (sacFly) break;
        }
        const pushed = Boolean(bases.b1);
        if (bases.b2 && !bases.b3 && rng.chance(pushed ? 0.55 : 0.37)) {
          // 進塁打。一塁走者がいれば、その走者が二塁で封殺され、打者が一塁に残る
          bases.b3 = bases.b2;
          bases.b2 = null;
          if (pushed) bases.b1 = batter;
        } else if (bases.b1 && !bases.b2) {
          const r = rng.next();
          if (r < 0.42) bases.b1 = batter;
          else if (r < 0.51) [bases.b1, bases.b2] = [null, bases.b1];
        }
      }
      break;
    }
    case 'SAC':
      // 走者を1つずつ進め、打者は一塁でアウト
      bases.b3 = bases.b2;
      bases.b2 = bases.b1;
      bases.b1 = null;
      break;
    case 'SAC_FAIL': {
      // 先の走者がアウトになり、打者が一塁に残る
      if (bases.b2) bases.b2 = bases.b1;
      bases.b1 = batter;
      break;
    }
    case 'K':
      break;
  }
  return { scored, extraOuts, sacFly };
}

const MAX_INNINGS = 30;
/** タイブレーク開始回（無死一・二塁） */
export const TIEBREAK_INNING = STANDARD_RULES.tiebreak;

/** コールドゲームになる点差。5・6回は10点、7・8回は7点。それより前はならない */
export const mercyLead = (inning: number): number => mercyLeadOf(STANDARD_RULES, inning);

/** 「5回コールド」。最後の回（ふつうは9回）まで行った試合は空 */
export const calledText = (innings: number, full = STANDARD_RULES.innings): string => (innings < full ? `${innings}回コールド` : '');

/**
 * 1試合（9回、同点ならタイブレーク）をシミュレートする。teamA が先攻。mercy を渡すとコールドゲームがある。
 * koshien は、甲子園球場での試合（本塁打の出にくさが違う）。rules を渡すと、7回制など、ほかの規則で行う。
 */
export function simulateGame(teamA: TeamProfile, teamB: TeamProfile, rng: Rng, mercy = false, koshien = false, rules: MatchRules = STANDARD_RULES): GameResult {
  const lineScoreA: number[] = [];
  const lineScoreB: number[] = [];
  let hitsA = 0;
  let hitsB = 0;
  let errorsA = 0;
  let errorsB = 0;
  let idxA = 0;
  let idxB = 0;
  const pitA: PitcherState[] = [onMound(teamA.pitchers[0] ?? teamA.lineup[0], teamA)];
  const pitB: PitcherState[] = [onMound(teamB.pitchers[0] ?? teamB.lineup[0], teamB)];

  const batA = teamA.lineup.map((): BatLine => ({ ...emptyBat(), games: 1 }));
  const batB = teamB.lineup.map((): BatLine => ({ ...emptyBat(), games: 1 }));
  const logA = teamA.lineup.map(() => ({ turns: [] as string[], runs: 0, steals: 0 }));
  const logB = teamB.lineup.map(() => ({ turns: [] as string[], runs: 0, steals: 0 }));
  /** 最後に勝ち越したときの、両校の投手。勝ち投手と負け投手になる */
  let decision: { winner: PitcherState; loser: PitcherState } | null = null;

  // 指名打者は守らず、代わりに投手が守る
  const defenseOf = (t: TeamProfile): Defense => {
    const mean = (k: 'fielding' | 'speed' | 'arm') => unit(t.lineup.reduce((s, p, i) => s + (i === t.dh ? t.pitchers[0] : p).abilities[k], 0) / Math.max(1, t.lineup.length));
    return { fielding: mean('fielding'), speed: mean('speed'), arm: mean('arm'), catcher: t.catcher ?? t.lineup.find((p) => p.position === 'C') };
  };
  const defA = defenseOf(teamA);
  const defB = defenseOf(teamB);

  const nextPitcher = (team: TeamProfile, stack: PitcherState[], lead: number, runsThisInning: number) => {
    const cur = stack[stack.length - 1];
    const capped = cur.line.pitches >= (team.allowed?.[cur.player.id] ?? Infinity);
    const unused = (men: readonly Player[]) => men.filter((p) => !stack.some((s) => s.player.id === p.id) && (team.allowed?.[p.id] ?? 1) > 0);
    const free = () => {
      const arms = unused(team.pitchers);
      return arms.length || !capped ? arms : unused(team.emergency ?? []);
    };
    const next = chooseReliever(
      { player: cur.player, pitches: cur.line.pitches, left: leftOf(cur), runs: cur.line.r, runsThisInning, starter: stack.length === 1, capped },
      free, team.tired ?? {}, { inning: gameStage(inning, rules), lead, restAhead: team.restAhead },
    );
    if (next) stack.push(onMound(next, team));
    return stack[stack.length - 1];
  };

  let scoreA = 0;
  let scoreB = 0;
  let inning = 1;

  const playHalf = (
    batting: TeamProfile,
    pitching: TeamProfile,
    pitStack: PitcherState[],
    ownStack: PitcherState[],
    lines: BatLine[],
    log: typeof logA,
    lead: number,
    defense: Defense,
    idx: number,
    walkOffCheck?: (runsInHalf: number) => boolean,
  ) => {
    const bases: Bases = { b1: null, b2: null, b3: null };
    if (inning >= rules.tiebreak) {
      // タイブレーク：無死一・二塁。先頭打者の1つ前の打者が一塁、2つ前の打者が二塁の走者になる（打順は前の回から続ける）
      const n = batting.lineup.length;
      const placed = (i: number): Runner => ({ player: batting.lineup[(idx + n - i) % n], pitcher: pitStack[pitStack.length - 1], earned: false });
      bases.b1 = placed(1);
      bases.b2 = placed(2);
    }
    let outs = 0;
    let runs = 0;
    let hits = 0;
    let errors = 0;
    const score = (scored: readonly Runner[], earned: boolean) => {
      for (const r of scored) {
        runs++;
        r.pitcher.line.r++;
        log[batting.lineup.indexOf(r.player)].runs++;
        if (r.earned && earned) r.pitcher.line.er++;
        if (lead + runs === 1) decision = { winner: ownStack[ownStack.length - 1], loser: r.pitcher };
        else if (lead + runs === 0) decision = null;
      }
    };
    while (outs < 3) {
      const pitcher = nextPitcher(pitching, pitStack, -(lead + runs), runs);
      const slot = idx % batting.lineup.length;
      const batter = batting.lineup[slot];
      const loose = betweenPitches(bases, defense, pitcher.player, rng);
      if (loose.stole) log[batting.lineup.indexOf(loose.stole.player)].steals++;
      score(loose.scored, outs + errors < 3);
      if (loose.caught) {
        outs++;
        pitcher.line.outs++;
      }
      // 3つ目のアウトなら、この打者は次の回の先頭になる
      if (outs >= 3 || (loose.scored.length && walkOffCheck?.(runs))) break;
      idx++;
      const pa = sacrifice(batter, slot, bases, outs, lead + runs, gameStage(inning, rules), rng) ?? plateAppearance(batter, pitcher, defense, Boolean(bases.b1), koshien, {
        scoring: Boolean(bases.b2 || bases.b3), loaded: Boolean(bases.b1 && bases.b2 && bases.b3), lead: lead + runs, pinchHit: false, thrown: pitcher.line.pitches,
        inning: gameStage(inning, rules), outs, first: Boolean(bases.b1), empty: !bases.b1 && !bases.b2 && !bases.b3, turn: log[slot].turns.length + 1, meet: (pitcher.met.get(batter.id) ?? 0) + 1, bottom: Boolean(walkOffCheck),
        relief: pitStack.length > 1, koshien, disturb: [bases.b1, bases.b2, bases.b3].some((r) => r && hasTrait(r.player, 'DISTURB')), batBench: batting.cheer, pitBench: pitching.cheer,
      }, rng);
      pitcher.pitches += pa.pitches * pitchCost(pitcher.player);
      const { outcome } = pa;
      const adv = advance(bases, outcome, { player: batter, pitcher, earned: outcome !== 'ERR' }, outs, defense.fielding, rng);
      const isHit = outcome === '1B' || outcome === '2B' || outcome === 'HR';
      // 失策がなければ終わっていた回の失点は、自責点にしない
      score(adv.scored, outs + errors < 3 && outcome !== 'ERR');
      const madeOuts = outcome === 'K' || outcome === 'OUT' || outcome === 'SAC' || outcome === 'SAC_FAIL' ? 1 + adv.extraOuts : 0;
      const isSacrifice = outcome === 'SAC' || adv.sacFly;

      const [b, p] = [lines[slot], pitcher.line];
      b.pa++;
      pitcher.faced++;
      pitcher.met.set(batter.id, (pitcher.met.get(batter.id) ?? 0) + 1);
      const tile: SimTile = outcome === '1B' ? 'HIT' : outcome === 'SAC' ? 'SAC_BUNT' : outcome === 'SAC_FAIL' ? 'BUNT_OUT' : outcome !== 'OUT' ? outcome : adv.extraOuts ? 'DOUBLE_PLAY' : isSacrifice ? 'SAC_FLY' : 'OUT';
      log[slot].turns.push(`${inning}:${tile}:${outcome === 'ERR' ? 0 : adv.scored.length}`);
      if (outcome !== 'BB' && !isSacrifice) b.ab++;
      if (outcome !== 'ERR') b.rbi += adv.scored.length;
      p.pitches += pa.pitches;
      p.outs += madeOuts;
      if (isHit) {
        hits++;
        b.h++;
        p.h++;
      }
      if (outcome === '2B') b.d2++;
      if (outcome === 'HR') {
        b.hr++;
        p.hr++;
      }
      if (outcome === 'BB') {
        b.bb++;
        p.bb++;
      }
      if (outcome === 'K') {
        b.k++;
        p.k++;
      }
      if (outcome === 'ERR') errors++;
      outs += madeOuts;
      // サヨナラ判定（9回以降の後攻）と、裏の攻撃中のコールド：点が入った時点で即終了
      if (walkOffCheck && runs > 0 && walkOffCheck(runs)) break;
    }
    return { runs, hits, errors, idx };
  };

  while (inning <= MAX_INNINGS) {
    const limit = mercy ? mercyLeadOf(rules, inning) : Infinity;
    const top = playHalf(teamA, teamB, pitB, pitA, batA, logA, scoreA - scoreB, defB, idxA);
    idxA = top.idx;
    scoreA += top.runs;
    hitsA += top.hits;
    errorsB += top.errors;
    lineScoreA.push(top.runs);

    // 9回以降、後攻がリードなら裏は行わない。コールドの点差がついたときも同じ
    if ((inning >= rules.innings && scoreB > scoreA) || scoreB - scoreA >= limit) {
      lineScoreB.push(-1); // 'X'（裏の攻撃なし）
      break;
    }
    const bot = playHalf(
      teamB,
      teamA,
      pitA,
      pitB,
      batB,
      logB,
      scoreB - scoreA,
      defA,
      idxB,
      (runsInHalf) => (inning >= rules.innings && scoreB + runsInHalf > scoreA) || scoreB + runsInHalf - scoreA >= limit,
    );
    idxB = bot.idx;
    scoreB += bot.runs;
    hitsB += bot.hits;
    errorsA += bot.errors;
    lineScoreB.push(bot.runs);

    if ((inning >= rules.innings && scoreA !== scoreB) || Math.abs(scoreA - scoreB) >= limit) break;
    inning++;
  }

  let winnerId: string;
  if (scoreA > scoreB) winnerId = teamA.id;
  else if (scoreB > scoreA) winnerId = teamB.id;
  else winnerId = rng.chance(0.5) ? teamA.id : teamB.id; // 30回でも決着しない極稀なケース

  creditDecision(decision, winnerId === teamA.id ? pitA : pitB, starterOutsFor(rules, lineScoreA.length));
  const box = (team: TeamProfile, bat: BatLine[], log: typeof logA, pit: PitcherState[]): TeamBox => ({
    bat: team.lineup.map((p, i) => [p.id, bat[i]]),
    pit: pit.map((p) => [p.player.id, p.line]),
    turns: log.map((l) => l.turns.join(';')),
    runs: log.map((l) => l.runs),
    steals: log.map((l) => l.steals),
    faced: pit.map((p) => p.faced),
  });

  return {
    winnerId,
    scoreA,
    scoreB,
    innings: lineScoreA.length,
    lineScoreA,
    lineScoreB,
    hitsA,
    hitsB,
    errorsA,
    errorsB,
    boxA: box(teamA, batA, logA, pitA),
    boxB: box(teamB, batB, logB, pitB),
  };
}

/** 先発が勝ち投手になるのに要るアウト。国際大会では、コールドで短くなった試合だけ1回分少ない */
export const starterOutsFor = (r: MatchRules, innings: number): number => (r.innings < STANDARD_RULES.innings && innings < r.innings ? r.starterOuts - 3 : r.starterOuts);

/** 勝ち投手と負け投手。先発が5回（starterOuts）を投げ切らずに勝ったときは、一番長く投げた救援に勝ちをつける */
export function creditDecision<T extends { line: PitLine }>(decision: { winner: T; loser: T } | null, winners: readonly T[], starterOuts = STANDARD_RULES.starterOuts): void {
  if (!decision) return;
  const [starter, ...relief] = winners;
  const winner =
    decision.winner === starter && starter.line.outs < starterOuts && relief.length
      ? relief.reduce((a, b) => (b.line.outs > a.line.outs ? b : a))
      : decision.winner;
  winner.line.win = 1;
  decision.loser.line.loss = 1;
}
