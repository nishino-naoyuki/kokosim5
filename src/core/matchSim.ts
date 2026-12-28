import { pitchVelocity } from './abilities';
import { clamp, type Rng } from './rng';
import { canRestStarter, freshness, pitchLimit, type TiredMap } from './pitcherRest';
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
  /** 前の試合の疲れが残っている投手（選手ID → 0〜0.9） */
  tired?: TiredMap;
  /** このあとも試合があるので、大差のときは先発を早めに下げる */
  restAhead?: boolean;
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
  /** A が後攻だった試合（自校は必ず後攻なので、組み合わせの上側にいるときにこうなる） */
  aBatsLast?: boolean;
}

/** 名簿から実戦用チーム構成（打順9人＋投手陣）を自動編成する */
export function buildTeamProfile(id: string, name: string, roster: readonly Player[]): TeamProfile {
  const healthy = roster.filter((p) => !p.injury);
  const pitchers = healthy
    .filter((p) => p.position === 'P')
    .sort((a, b) => pitcherScore(b) - pitcherScore(a));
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
  return { id, name, lineup: order.length ? order : lineup, pitchers };
}

function pitcherScore(p: Player): number {
  const v = pitchVelocity(p.abilities.arm, p.abilities.form, p.traits);
  return velocityScore(v) * 0.3 + p.abilities.control * 0.3 + p.abilities.breaking * 0.25 + p.abilities.stamina * 0.15;
}

/** 球速を 0〜100 の指標へ（110km/h→0, 160km/h→100） */
function velocityScore(kmh: number): number {
  return clamp(((kmh - 110) / 50) * 100, 0, 100);
}

interface PitcherState {
  player: Player;
  /** 投げた球数。前の試合の疲れが残っていれば、その分から始まる */
  pitches: number;
  line: PitLine;
  faced: number;
}

const onMound = (player: Player, team: TeamProfile): PitcherState => ({ player, pitches: (team.tired?.[player.id] ?? 0) * pitchLimit(player), line: { ...emptyPit(), games: 1 }, faced: 0 });

function effectiveStuff(ps: PitcherState): number {
  const p = ps.player;
  const stuff = velocityScore(pitchVelocity(p.abilities.arm, p.abilities.form, p.traits)) * 0.35 + p.abilities.breaking * 0.3 + p.abilities.control * 0.35;
  const limit = pitchLimit(p);
  const over = Math.max(0, ps.pitches - limit * 0.75);
  const fatiguePenalty = (over / (limit * 0.25)) * 20;
  const conditionBonus = p.condition * 1.2;
  const intimidation = 0;
  return stuff - fatiguePenalty + conditionBonus + intimidation;
}

type PaOutcome = 'K' | 'BB' | 'OUT' | 'ERR' | '1B' | '2B' | 'HR' | 'SAC' | 'SAC_FAIL';

/**
 * 能力の差の効き方。画面の試合（match/engine.ts）と同じ力の差なら、同じくらい強い側が勝つように合わせる。
 * 同じ能力どうしのときの割合は変わらない
 */
const GAP_WEIGHT = 1.75;
/** 差がとても大きいときは、効き方が頭打ちになる。弱い学校が勝つ余地を残す */
const GAP_LIMIT = 26;
const widen = (gap: number): number => GAP_LIMIT * Math.tanh((gap * GAP_WEIGHT) / GAP_LIMIT);
/** 能力がどれも50の打者と投手の、hit と stuff の差、stuff とミートの差。ここでは割合が変わらない */
const EVEN_HIT = 17;
const EVEN_K = -7;

function plateAppearance(
  batter: Player,
  pitcher: PitcherState,
  defenseFielding: number,
  intimidation: { pitcher: number; batter: number },
  rng: Rng,
): { outcome: PaOutcome; pitches: number } {
  const a = batter.abilities;
  const stuff = effectiveStuff(pitcher) + intimidation.pitcher;
  const hit = a.contact + a.power * 0.2 + intimidation.batter + batter.condition * 1.2;

  const edge = widen(hit - stuff - EVEN_HIT) + EVEN_HIT;
  const pBB = clamp(0.085 + widen(a.eye - pitcher.player.abilities.control) * 0.002, 0.025, 0.2);
  const pK = clamp(0.18 + (widen(stuff - a.contact - EVEN_K) + EVEN_K) * 0.0045, 0.05, 0.43);
  const r = rng.next();
  const pitches = Math.round(rng.float(2.4, 4.4));
  if (r < pBB) return { outcome: 'BB', pitches: pitches + 1 };
  if (r < pBB + pK) return { outcome: 'K', pitches: pitches + 1 };

  // インプレー
  const pHitInPlay = clamp(0.29 + edge * 0.0032 + (a.speed - 50) * 0.0006, 0.13, 0.48);
  if (!rng.chance(pHitInPlay)) {
    const pErr = clamp(0.045 + (55 - defenseFielding) * 0.0015, 0.012, 0.11);
    return { outcome: rng.chance(pErr) ? 'ERR' : 'OUT', pitches };
  }
  const pHR = clamp(0.035 + (a.power - 50) * 0.0017 + edge * 0.0006, 0.004, 0.2);
  const p2B = clamp(0.2 + (a.power - 50) * 0.0012 + (a.speed - 50) * 0.0008, 0.1, 0.34);
  const t = rng.next();
  if (t < pHR) return { outcome: 'HR', pitches };
  if (t < pHR + p2B) return { outcome: '2B', pitches };
  return { outcome: '1B', pitches };
}

/** 送りバントをするか、決まるか。無死で走者一塁（二塁）、点差が開いていないときに、中軸のほかの打者がする */
function sacrifice(batter: Player, slot: number, bases: Bases, outs: number, lead: number, inning: number, rng: Rng): { outcome: PaOutcome; pitches: number } | null {
  if (outs > 0 || !bases.b1 || bases.b3 || lead < -3 || lead > 4) return null;
  const a = batter.abilities;
  const want = 0.55 + (50 - (a.contact * 0.6 + a.power * 0.4)) / 70 - (slot >= 2 && slot <= 4 ? 0.32 : 0);
  if (!rng.chance(clamp(want, 0, 0.9))) return null;
  // 終盤の競った場面では、度胸も効く
  const nerve = inning >= 7 && Math.abs(lead) <= 1 ? (a.guts - 62) * 0.4 : 0;
  const ok = rng.chance(clamp(0.42 + ((a.bunt ?? 45) + nerve) * 0.0055, 0.3, 0.93));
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

/** 走者を進塁させ、還った走者を返す */
function advance(
  bases: Bases,
  outcome: PaOutcome,
  batter: Runner,
  outs: number,
  rng: Rng,
): { scored: Runner[]; extraOuts: number } {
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
        if (rng.chance(clamp(0.4 + (speedOf(b1) - 50) * 0.006, 0.15, 0.85))) home(b1);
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
        if (rng.chance(clamp(0.6 + (speedOf(b2) - 50) * 0.006, 0.3, 0.9))) home(b2);
        else bases.b3 = b2;
      }
      if (b1) {
        if (!bases.b3 && rng.chance(clamp(0.28 + (speedOf(b1) - 50) * 0.005, 0.1, 0.55))) bases.b3 = b1;
        else bases.b2 = b1;
      }
      bases.b1 = batter;
      break;
    }
    case 'BB':
    case 'ERR': {
      // フォース進塁（失策は1つ余分に進む走者あり）
      if (bases.b1 && bases.b2) home(bases.b3);
      if (bases.b1 && bases.b2) bases.b3 = bases.b2;
      if (bases.b1) bases.b2 = bases.b1;
      bases.b1 = batter;
      if (outcome === 'ERR' && bases.b3 === null && bases.b2 && rng.chance(0.3)) {
        bases.b3 = bases.b2;
        bases.b2 = null;
      }
      break;
    }
    case 'OUT': {
      if (outs < 2) {
        // 併殺
        if (bases.b1 && rng.chance(0.12)) {
          extraOuts = 1;
          bases.b1 = null;
          break;
        }
        // 犠牲フライ・進塁打
        if (bases.b3 && rng.chance(0.32)) {
          home(bases.b3);
          bases.b3 = null;
        } else if (bases.b2 && !bases.b3 && rng.chance(0.15)) {
          bases.b3 = bases.b2;
          bases.b2 = null;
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
  return { scored, extraOuts };
}

const MAX_INNINGS = 30;
/** タイブレーク開始回（無死一・二塁） */
export const TIEBREAK_INNING = 10;

/** コールドゲームになる点差。5・6回は10点、7・8回は7点。それより前はならない */
export const mercyLead = (inning: number): number => (inning >= 7 ? 7 : inning >= 5 ? 10 : Infinity);

/** 「5回コールド」。9回まで行った試合は空 */
export const calledText = (innings: number): string => (innings < 9 ? `${innings}回コールド` : '');

/**
 * 1試合（9回、同点ならタイブレーク）をシミュレートする。teamA が先攻。mercy を渡すとコールドゲームがある。
 */
export function simulateGame(teamA: TeamProfile, teamB: TeamProfile, rng: Rng, mercy = false): GameResult {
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
  const logA = teamA.lineup.map(() => ({ turns: [] as string[], runs: 0 }));
  const logB = teamB.lineup.map(() => ({ turns: [] as string[], runs: 0 }));
  /** 最後に勝ち越したときの、両校の投手。勝ち投手と負け投手になる */
  let decision: { winner: PitcherState; loser: PitcherState } | null = null;

  // 指名打者は守らず、代わりに投手が守る
  const defenseOf = (t: TeamProfile) =>
    t.lineup.reduce((s, p, i) => s + (i === t.dh ? t.pitchers[0] : p).abilities.fielding, 0) / Math.max(1, t.lineup.length);
  const defA = defenseOf(teamA);
  const defB = defenseOf(teamB);

  const intimidationOf = (batting: TeamProfile, pitching: PitcherState) => ({
    pitcher: pitching.player.traits.includes('マウンドの威圧感') ? 10 : 0,
    batter: batting.lineup.some((p) => p.traits.includes('スラッガーの威圧感')) ? 3 : 0,
  });

  const nextPitcher = (team: TeamProfile, stack: PitcherState[], lead: number) => {
    const cur = stack[stack.length - 1];
    const rest = team.restAhead && stack.length === 1 && canRestStarter(inning, lead, cur.line.pitches);
    if (rest || cur.pitches > pitchLimit(cur.player)) {
      const used = new Set(stack.map((s) => s.player.id));
      const free = team.pitchers.filter((p) => !used.has(p.id));
      // 疲れの残る投手がいれば、それを差し引いて選ぶ
      const { tired } = team;
      const next = tired ? free.reduce<Player | undefined>((a, b) => (a && freshness(a, tired) >= freshness(b, tired) ? a : b), undefined) : free[0];
      if (next) stack.push(onMound(next, team));
    }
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
    defense: number,
    idx: number,
    walkOffCheck?: (runsInHalf: number) => boolean,
  ) => {
    const bases: Bases = { b1: null, b2: null, b3: null };
    if (inning >= TIEBREAK_INNING) {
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
    while (outs < 3) {
      const pitcher = nextPitcher(pitching, pitStack, -(lead + runs));
      const slot = idx % batting.lineup.length;
      const batter = batting.lineup[slot];
      idx++;
      const pa = sacrifice(batter, slot, bases, outs, lead + runs, inning, rng) ?? plateAppearance(batter, pitcher, defense, intimidationOf(batting, pitcher), rng);
      pitcher.pitches += pa.pitches;
      const { outcome } = pa;
      const adv = advance(bases, outcome, { player: batter, pitcher, earned: outcome !== 'ERR' }, outs, rng);
      const isHit = outcome === '1B' || outcome === '2B' || outcome === 'HR';
      // 失策がなければ終わっていた回の失点は、自責点にしない
      const inningAlive = outs + errors < 3;
      for (const r of adv.scored) {
        runs++;
        r.pitcher.line.r++;
        log[batting.lineup.indexOf(r.player)].runs++;
        if (r.earned && inningAlive && outcome !== 'ERR') r.pitcher.line.er++;
        if (lead + runs === 1) decision = { winner: ownStack[ownStack.length - 1], loser: r.pitcher };
        else if (lead + runs === 0) decision = null;
      }
      const madeOuts = outcome === 'K' || outcome === 'OUT' || outcome === 'SAC' || outcome === 'SAC_FAIL' ? 1 + adv.extraOuts : 0;
      const isSacrifice = outcome === 'SAC' || (outcome === 'OUT' && adv.scored.length > 0);

      const [b, p] = [lines[slot], pitcher.line];
      b.pa++;
      pitcher.faced++;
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
    const limit = mercy ? mercyLead(inning) : Infinity;
    const top = playHalf(teamA, teamB, pitB, pitA, batA, logA, scoreA - scoreB, defB, idxA);
    idxA = top.idx;
    scoreA += top.runs;
    hitsA += top.hits;
    errorsB += top.errors;
    lineScoreA.push(top.runs);

    // 9回以降、後攻がリードなら裏は行わない。コールドの点差がついたときも同じ
    if ((inning >= 9 && scoreB > scoreA) || scoreB - scoreA >= limit) {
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
      (runsInHalf) => (inning >= 9 && scoreB + runsInHalf > scoreA) || scoreB + runsInHalf - scoreA >= limit,
    );
    idxB = bot.idx;
    scoreB += bot.runs;
    hitsB += bot.hits;
    errorsA += bot.errors;
    lineScoreB.push(bot.runs);

    if ((inning >= 9 && scoreA !== scoreB) || Math.abs(scoreA - scoreB) >= limit) break;
    inning++;
  }

  let winnerId: string;
  if (scoreA > scoreB) winnerId = teamA.id;
  else if (scoreB > scoreA) winnerId = teamB.id;
  else winnerId = rng.chance(0.5) ? teamA.id : teamB.id; // 30回でも決着しない極稀なケース

  creditDecision(decision, winnerId === teamA.id ? pitA : pitB);
  const box = (team: TeamProfile, bat: BatLine[], log: typeof logA, pit: PitcherState[]): TeamBox => ({
    bat: team.lineup.map((p, i) => [p.id, bat[i]]),
    pit: pit.map((p) => [p.player.id, p.line]),
    turns: log.map((l) => l.turns.join(';')),
    runs: log.map((l) => l.runs),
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

/** 勝ち投手と負け投手。先発が5回を投げ切らずに勝ったときは、一番長く投げた救援に勝ちをつける */
export function creditDecision<T extends { line: PitLine }>(decision: { winner: T; loser: T } | null, winners: readonly T[]): void {
  if (!decision) return;
  const [starter, ...relief] = winners;
  const winner =
    decision.winner === starter && starter.line.outs < 15 && relief.length
      ? relief.reduce((a, b) => (b.line.outs > a.line.outs ? b : a))
      : decision.winner;
  winner.line.win = 1;
  decision.loser.line.loss = 1;
}
