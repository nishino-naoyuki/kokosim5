import type { Rng } from './rng';
import { bracketOf, nextPowerOfTwo, seedSlots, type Bracket, type BracketMatch, type TournamentTeam } from './tournament';
import type { SimTournament } from './tournamentSim';

/** 全国の大会で使う、いろいろな組み合わせの決め方 */

/** 0,1,2,3… を、なるべく離れた順に並べ直す（0, 4, 2, 6, 1, 5, 3, 7 のように） */
const spreadOrder = (n: number): number[] => {
  const bits = Math.log2(n);
  return Array.from({ length: n }, (_, i) => {
    let r = 0;
    for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
    return r;
  });
};

/**
 * シード校が from 回戦（0始まり）から出る組み合わせ。from=2 なら3回戦から（スーパーシード）。
 * teams は、先頭から順にシード校。シード校以外は、遅くとも2回戦から出る。校数が合わなければ null
 */
export function drawLateSeeds(teams: readonly TournamentTeam[], seeds: number, from: number, rng: Rng): Bracket | null {
  const wide = 2 ** from;
  const rest = teams.length - seeds;
  let size = nextPowerOfTwo(teams.length);
  while (size - seeds * wide < rest) size *= 2;
  const blocks = (size - seeds * wide) / 2;
  if (seeds < 1 || size / wide < seeds * 2 || blocks > rest) return null;

  const slots: (TournamentTeam | null)[] = new Array(size).fill(null);
  const closed = new Set<number>();
  seedSlots(size, seeds).forEach((p, i) => {
    slots[p] = { ...teams[i], seed: i + 1 };
    for (let k = p - (p % wide), end = k + wide; k < end; k++) closed.add(k);
  });
  const pairs = spreadOrder(size / 2).filter((p) => !closed.has(p * 2));
  const others = rng.shuffle(teams.slice(seeds).map((t) => ({ ...t, seed: undefined })));
  others.forEach((t, i) => {
    const pair = pairs[i % pairs.length];
    slots[i < pairs.length ? pair * 2 : pair * 2 + 1] = t;
  });
  return bracketOf(slots);
}

/**
 * 2つの地区（福岡の北部と南部）が、4回戦で初めて当たる組み合わせ。それぞれ強い順の学校で、先頭の8校がシード。
 * 全体は32枠の山が8つ。1つの山に、両方の地区のシードが1校ずつ入り、シードは3回戦から、ほかは遅くとも2回戦から出る。
 * 3回戦までは同じ地区の8枠の中で戦い、4回戦では必ず別の地区と当たる。校数が合わなければ null
 */
export function drawTwoDistricts(a: readonly TournamentTeam[], b: readonly TournamentTeam[], rng: Rng): Bracket | null {
  const seeds = 8;
  const wide = 8;
  // 8枠の組を、a のシード・b・b のシード・a の順に置く
  const slots: (TournamentTeam | null)[] = new Array(seeds * wide * 4).fill(null);
  const at = seedSlots(seeds, seeds);
  for (const [side, teams] of [a, b].entries()) {
    const seeded: number[] = [];
    const open: number[] = [];
    for (let i = 0; i < seeds; i++) {
      const mountain = i * wide * 4;
      const own = mountain + (side ? 2 : 0) * wide;
      const other = mountain + (side ? 1 : 3) * wide;
      seeded.push(own);
      for (const p of [own + 4, own + 6, other, other + 2, other + 4, other + 6]) open.push(p);
    }
    if (teams.length < seeds + open.length || teams.length > seeds + open.length * 2) return null;
    // 片方の1位は、もう片方の8位と同じ山に入る
    for (let i = 0; i < seeds; i++) slots[seeded[at[side ? seeds - 1 - i : i]]] = { ...teams[i], seed: i + 1 };
    const pairs = rng.shuffle(open);
    rng.shuffle(teams.slice(seeds)).forEach((t, i) => { slots[pairs[i % pairs.length] + (i < pairs.length ? 0 : 1)] = { ...t, seed: undefined }; });
  }
  return bracketOf(slots);
}

export interface Entrant {
  team: TournamentTeam;
  /** 同じ印の学校は、なるべく遅い回まで当てない（県名） */
  from: string;
  /** その県での順位（1が優勝）。小さい順に、1回戦が不戦勝になる */
  place: number;
  /** 地区。同じ地区の学校は、初戦では当てない（全国大会） */
  region?: string;
}

/** 早い回で当たるほど大きい。全体の半分に分かれていれば 0 */
const meetRound = (a: number, b: number): number => {
  let r = -1;
  for (; a !== b; a >>= 1, b >>= 1) r++;
  return r;
};

/**
 * 同じ県の学校が、なるべく遅い回まで当たらない組み合わせ。地区大会では、県の1位どうしを初戦で当てず、
 * 同じ県の1位と2位を左右の山に分ける。topVsLow の地区では、1位の初戦の相手を3位か4位にする。
 * 引いた組み合わせを、入れ替えても良くならなくなるまで直し、いちばん良いものを選ぶ
 */
export function drawApart(entrants: readonly Entrant[], rng: Rng, topVsLow = false): Bracket {
  const size = nextPowerOfTwo(entrants.length);
  const rounds = Math.log2(size);
  const byes = size - entrants.length;
  const order = rng.shuffle([...entrants]).sort((a, b) => a.place - b.place);
  const resting = order.slice(0, byes);
  const playing = order.slice(byes);
  // 全校が各地の優勝校の大会（神宮・選抜）では、1位どうしは避けようがない
  const ranked = entrants.some((e) => e.place > 1);
  const pair = (a: Entrant | null, b: Entrant | null, i: number, j: number): number => {
    if (!a || !b) return 0;
    const round = meetRound(i, j);
    const left = rounds - 1 - round;
    const tops = Number(a.place <= 1) + Number(b.place <= 1);
    if (a.from === b.from) return (4 ** left - 1) * (tops && Math.max(a.place, b.place) === 2 ? 2 : 1);
    if (a.region && a.region === b.region && round === 0) return 40;
    if (!ranked) return 0;
    if (tops === 2) return round === 0 ? 40 : (left / rounds) * 0.5;
    return topVsLow && round === 0 && tops === 1 && Math.max(a.place, b.place) === 2 ? 20 : 0;
  };
  const costAt = (slots: readonly (Entrant | null)[], i: number, skip: number): number => {
    let sum = 0;
    for (let j = 0; j < size; j++) if (j !== i && j !== skip) sum += pair(slots[i], slots[j], i, j);
    return sum;
  };
  let best: (Entrant | null)[] = [];
  let least = Infinity;
  for (let n = 0; n < 12 && least > 0; n++) {
    const pool = rng.shuffle([...playing]);
    const pairs: (Entrant | null)[][] = resting.map((e) => [e, null]);
    while (pool.length) pairs.push([pool.pop()!, pool.pop()!]);
    const slots = rng.shuffle(pairs).flat();
    const idle = (i: number) => slots[i ^ 1] === null;
    for (let better = true; better;) {
      better = false;
      for (let i = 0; i < size; i++) for (let j = i + 1; j < size; j++) {
        // 1回戦が休みの学校は、休みの学校どうしでだけ入れ替える
        if (!slots[i] || !slots[j] || idle(i) !== idle(j)) continue;
        const before = costAt(slots, i, j) + costAt(slots, j, i);
        [slots[i], slots[j]] = [slots[j], slots[i]];
        if (costAt(slots, i, j) + costAt(slots, j, i) < before - 1e-9) better = true;
        else [slots[i], slots[j]] = [slots[j], slots[i]];
      }
    }
    let cost = 0;
    for (let i = 0; i < size; i++) for (let j = i + 1; j < size; j++) cost += pair(slots[i], slots[j], i, j);
    if (cost < least) [best, least] = [slots, cost];
  }
  return bracketOf(best.map((e) => e?.team ?? null));
}

/** 総当たりのリーグ戦。回ごとの試合を、トーナメント表と同じ形で持つ（学校が奇数なら、回ごとに1校が休む） */
export function leagueOf(teams: readonly TournamentTeam[]): Bracket {
  const ring: (TournamentTeam | null)[] = [...teams];
  if (ring.length % 2) ring.push(null);
  const n = ring.length;
  const matches: BracketMatch[][] = [];
  for (let round = 0; round < n - 1; round++) {
    const list: BracketMatch[] = [];
    for (let i = 0; i < n / 2; i++) {
      const [a, b] = [ring[i], ring[n - 1 - i]];
      if (a && b) list.push({ round, index: list.length, a, b, winner: null, isBye: false });
    }
    matches.push(list);
    ring.splice(1, 0, ring.pop()!);
  }
  return { size: teams.length, rounds: n - 1, matches, slots: [...teams], league: true };
}

export interface LeagueRow {
  team: TournamentTeam;
  win: number;
  loss: number;
  /** 得点と失点 */
  scored: number;
  lost: number;
}

/** リーグ戦の順位。勝ち数、直接対決、得失点差、得点の順で比べる */
export function leagueTable({ bracket, results }: Pick<SimTournament, 'bracket' | 'results'>): LeagueRow[] {
  const rows = new Map(bracket.slots.map((t) => [t!.id, { team: t!, win: 0, loss: 0, scored: 0, lost: 0 }]));
  const beat = new Set<string>();
  for (const m of bracket.matches.flat()) {
    const g = results.get(`${m.round}-${m.index}`);
    if (!g || !m.winner) continue;
    const [a, b] = [rows.get(m.a!.id)!, rows.get(m.b!.id)!];
    a.scored += g.scoreA; a.lost += g.scoreB; b.scored += g.scoreB; b.lost += g.scoreA;
    const [w, l] = m.winner.id === a.team.id ? [a, b] : [b, a];
    w.win++;
    l.loss++;
    beat.add(`${w.team.id}>${l.team.id}`);
  }
  const level = (r: LeagueRow) => [...rows.values()].filter((x) => x.win === r.win).length;
  return [...rows.values()].sort((x, y) =>
    y.win - x.win ||
    // 直接対決は、2校だけが並んだときに使う
    (level(x) === 2 ? Number(beat.has(`${y.team.id}>${x.team.id}`)) - Number(beat.has(`${x.team.id}>${y.team.id}`)) : 0) ||
    y.scored - y.lost - (x.scored - x.lost) || y.scored - x.scored || x.team.id.localeCompare(y.team.id));
}

/** 終わったトーナメントの順位。同じ回で負けた学校は、より上まで勝った学校に負けた方を上にする */
export function standings(b: Bracket): TournamentTeam[] {
  const top = b.matches[b.rounds - 1][0].winner;
  if (!top) return [];
  const list = [top];
  for (let r = b.rounds - 1; r >= 0; r--) {
    for (const t of [...list]) {
      const m = b.matches[r].find((x) => x.winner?.id === t.id);
      const loser = m && !m.isBye ? (m.a!.id === t.id ? m.b : m.a) : null;
      if (loser) list.push(loser);
    }
  }
  return list;
}
