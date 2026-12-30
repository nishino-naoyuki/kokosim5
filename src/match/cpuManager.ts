/**
 * 相手校の監督の選手交代。投手交代・代打・代走と、代わった選手の守りの手当てを決める。
 * 打席の始まる前（カウント0-0）に呼ぶ。1球の計算（stepPitch）とは切り離してある。
 */
import { aptitude } from '../core/aptitude';
import { overall } from '../core/lineup';
import { canRestStarter, freshness } from '../core/pitcherRest';
import type { Player, Position } from '../core/types';
import { changePitcher, isDhLocked, pinchHit, pinchRun, replaceFielder } from './engine';
import type { LiveBases, LiveMatchState, LiveTeam } from './types';

/** 選手の交代1つ。SWAP は守備位置の入れ替えで、in が pos へ、out が otherPos へ動く（自校だけ） */
export interface TeamMove {
  kind: 'PITCHER' | 'PINCH_HIT' | 'PINCH_RUN' | 'FIELD' | 'SWAP';
  team: LiveTeam;
  out: Player;
  in: Player;
  /** 代走を出した塁 */
  base?: keyof LiveBases;
  /** 入る守備位置 */
  pos?: Position;
  otherPos?: Position;
  /** 守備からマウンドに上がった投手が、いた守備位置（PITCHER） */
  from?: Position;
  /** 退くのではなく、マウンドに上がって空いた守備に入る（FIELD） */
  toMound?: boolean;
}

/** 同じ人が続けて代わったときは、最初に退いた選手と最後に入った選手の1回にまとめる */
export function mergeMoves(moves: TeamMove[]): TeamMove[] {
  const out: TeamMove[] = [];
  for (const v of moves) {
    const prev = v.kind === 'SWAP' || v.from || v.toMound ? undefined : out.find((x) => !x.from && !x.toMound && x.kind === v.kind && x.team.id === v.team.id && x.in.id === v.out.id);
    if (prev) Object.assign(prev, { ...v, out: prev.out });
    else out.push({ ...v });
  }
  return out.filter((v) => v.in.id !== v.out.id);
}

/** 残りの体力がこの割合を切ったら、代えることを考える */
const TIRED = 0.22;
/** 同じ回にこれだけ取られたら代える */
const BIG_INNING = 4;
/** 1人の投手がこれだけ取られたら代える */
const TOO_MANY_RUNS = 6;
const TOO_MANY_PITCHES = 125;

const bat = (p: Player) => p.abilities.contact * 0.45 + p.abilities.power * 0.35 + p.abilities.eye * 0.1 + p.abilities.guts * 0.1;
const best = <T>(list: T[], score: (x: T) => number): T | undefined => list.reduce<T | undefined>((a, b) => (a === undefined || score(b) > score(a) ? b : a), undefined);
const canPlay = (p: Player, pos: string) => aptitude(p, pos as Position) !== '×';

const boxes = (m: LiveMatchState, t: LiveTeam) =>
  t === m.teamA ? { bat: m.boxScoreA, pit: m.pitcherBoxA } : { bat: m.boxScoreB, pit: m.pitcherBoxB };

/** まだ試合に出ていない控え。いちど退いた選手は、もう使わない */
function fresh(m: LiveMatchState, t: LiveTeam): Player[] {
  const box = boxes(m, t);
  const seen = new Set<string>();
  return [...t.bench, ...t.bullpen].filter((p) => !p.injury && !box.bat[p.id] && !box.pit[p.id] && !seen.has(p.id) && Boolean(seen.add(p.id)));
}
const relievers = (m: LiveMatchState, t: LiveTeam): Player[] => fresh(m, t).filter((p) => p.position === 'P');

function managePitcher(m: LiveMatchState, t: LiveTeam): TeamMove | null {
  const { player, pitches, stamina, maxStamina } = t.pitcher;
  const box = boxes(m, t).pit[player.id];
  const runs = box?.runs ?? 0;
  const line = m.isBottom ? m.lineScoreB : m.lineScoreA;
  const tired = stamina / maxStamina < TIRED || pitches >= TOO_MANY_PITCHES;
  const hit = runs >= TOO_MANY_RUNS || (runs >= BIG_INNING && (line[line.length - 1] ?? 0) >= BIG_INNING);
  const lead = (m.scoreA - m.scoreB) * (t === m.teamA ? 1 : -1);
  // 大会の途中で大差がついたら、次の試合のために先発を下げる
  const rest = t.restAhead && Object.keys(boxes(m, t).pit).length === 1 && canRestStarter(m.inning, lead, pitches);
  if (!tired && !hit && !rest) return null;
  const next = best(relievers(m, t), (p) => freshness(p, t.tired));
  // 疲れた投手より、はっきり落ちる控えしかいなければ続投させる
  if (!next || (!rest && freshness(next, t.tired) < overall(player) - (tired ? 25 : 18))) return null;
  return changePitcher(m, t.id, next.id) ? { kind: 'PITCHER', team: t, out: player, in: next } : null;
}

/** slot に sub を出しても、次の守りで全部の位置に守れる人がいるか。控え1人は、1か所の代わりにしか数えない */
function canCover(m: LiveMatchState, t: LiveTeam, slot: number, sub: Player): boolean {
  const box = boxes(m, t).bat;
  const need = t.lineupPositions.filter((pos, i) => {
    const p = i === slot ? sub : t.lineup[i];
    const came = box[p.id]?.position;
    return pos !== 'P' && pos !== 'DH' && (i === slot || came === 'PH' || came === 'PR') && !canPlay(p, pos);
  });
  const fill = (k: number, bench: Player[]): boolean =>
    k >= need.length || bench.some((q) => canPlay(q, need[k]) && fill(k + 1, bench.filter((x) => x !== q)));
  return fill(0, fresh(m, t).filter((p) => p.position !== 'P' && p !== sub));
}

function managePinchHit(m: LiveMatchState, t: LiveTeam, diff: number): TeamMove | null {
  const chance = Boolean(m.bases.b2 || m.bases.b3);
  const late = m.inning >= 8 && diff < 0;
  if (m.inning < 6 || diff > 0 || diff < -6 || !(chance || late)) return null;
  const slot = t.currentBatterIndex % t.lineup.length;
  const now = t.lineup[slot];
  const pos = t.lineupPositions[slot];
  const isPitcher = pos === 'P';
  if (pos === 'DH' && isDhLocked(m, t)) return null;
  // 上位と中軸には代打を出さない。代打で出た選手にも出さない
  if (slot < 5 || boxes(m, t).bat[now.id]?.position === 'PH') return null;
  if (isPitcher) {
    const spent = t.pitcher.stamina / t.pitcher.maxStamina < 0.5 || (boxes(m, t).pit[now.id]?.runs ?? 0) >= 4 || m.inning >= 8;
    if (!spent || relievers(m, t).length === 0) return null;
  }
  const bench = fresh(m, t).filter((p) => p.position !== 'P');
  // 守る人がいなくなる代打は出さない
  const usable = bench.filter((p) => isPitcher || canCover(m, t, slot, p));
  const sub = best(usable, bat);
  if (!sub || bat(sub) < bat(now) + 6) return null;
  return pinchHit(m, t.id, slot, sub.id) ? { kind: 'PINCH_HIT', team: t, out: now, in: sub } : null;
}

function managePinchRun(m: LiveMatchState, t: LiveTeam, diff: number): TeamMove | null {
  if (m.inning < 8 || diff > 0 || diff < -1) return null;
  const base = m.bases.b2 ? 'b2' : m.bases.b1 ? 'b1' : null;
  const runner = base && m.bases[base];
  if (!base || !runner || (runner.id === t.pitcher.player.id && t.lineupPositions.includes('P')) || runner.abilities.speed >= 50) return null;
  const slot = t.lineup.findIndex((p) => p.id === runner.id);
  const pos = t.lineupPositions[slot];
  if (!pos || pos === 'P') return null;
  const bench = fresh(m, t).filter((p) => p.position !== 'P');
  const sub = best(bench.filter((p) => canCover(m, t, slot, p)), (p) => p.abilities.speed);
  if (!sub || sub.abilities.speed < runner.abilities.speed + 20) return null;
  return pinchRun(m, t.id, base, sub.id) ? { kind: 'PINCH_RUN', team: t, out: runner, in: sub, base } : null;
}

/** 代打・代走で入った選手が守れない位置なら、守れる控えに代える */
function manageField(m: LiveMatchState, t: LiveTeam): TeamMove[] {
  const moves: TeamMove[] = [];
  // 守れる控えの少ない位置から決める（1人しかいない控えを、ほかの位置に使わない）
  const options = (i: number) => fresh(m, t).filter((p) => p.position !== 'P' && canPlay(p, t.lineupPositions[i])).length;
  const order = t.lineup.map((_, i) => i).sort((a, b) => options(a) - options(b));
  order.forEach((i) => {
    const now = t.lineup[i];
    const pos = t.lineupPositions[i];
    const came = boxes(m, t).bat[now.id]?.position;
    if (pos === 'P' || (came !== 'PH' && came !== 'PR') || canPlay(now, pos)) return;
    const sub = best(fresh(m, t).filter((p) => p.position !== 'P' && canPlay(p, pos)), (p) => p.abilities.fielding);
    if (sub && replaceFielder(m, t.id, i, sub.id)) moves.push({ kind: 'FIELD', team: t, out: now, in: sub, pos: pos as Position });
  });
  return moves;
}

/** 打席の始まる前に、相手校の交代をする。自校には何もしない */
export function manageCpuTeams(m: LiveMatchState): TeamMove[] {
  if (m.isGameOver || m.balls > 0 || m.strikes > 0) return [];
  const [attack, defense] = m.isBottom ? [m.teamB, m.teamA] : [m.teamA, m.teamB];
  const moves: (TeamMove | null)[] = [];
  if (!defense.isPlayerTeam) moves.push(...manageField(m, defense), managePitcher(m, defense));
  if (!attack.isPlayerTeam) {
    const diff = (m.scoreA - m.scoreB) * (m.isBottom ? -1 : 1);
    moves.push(managePinchHit(m, attack, diff), managePinchRun(m, attack, diff));
  }
  return moves.filter((x): x is TeamMove => x !== null);
}

const TITLE = { PITCHER: '投手交代', PINCH_HIT: '代打', PINCH_RUN: '代走', FIELD: '守備交代', SWAP: '守備位置の変更' } as const;
/** 画面に出す文言 */
export const cpuMoveText = (v: TeamMove): { main: string; sub: string } => ({
  main: TITLE[v.kind],
  sub: `${v.team.name}　${v.out.name.family} → ${v.in.name.family}${v.in.name.given}`,
});
