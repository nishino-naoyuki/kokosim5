import { velocityAbility } from './abilities';
import { aptitude } from './aptitude';
import type { Player, Position } from './types';

/**
 * スタメンの1枠（オーダー画面・試合前の画面・試合・他校同士の試合で共通）。
 * 指名打者を使わないチームは9枠で、投手も打順に入る。使うチームは10枠で、9人の打者のうち1人が DH、
 * 10枠目が打順に入らない投手。先発投手が指名打者を兼ねるときは、同じ選手が DH と P の2枠にいる
 */
export interface LineupSlot {
  order: number; // 1..9（打順に入らない投手は10）
  pos: Position;
  playerId: string;
}

/** 選手の総合力（0〜100）。能力に重みをかけた平均で、投手と野手の平均はほぼ同じになる */
export function overall(p: Player): number {
  const a = p.abilities;
  if (p.position === 'P') {
    return velocityAbility(a.arm, a.form) * 0.3 + a.control * 0.3 + a.breaking * 0.25 + a.stamina * 0.15;
  }
  return a.power * 0.22 + a.contact * 0.25 + a.eye * 0.08 + a.speed * 0.12 + a.fielding * 0.15 + a.arm * 0.08 + a.reaction * 0.05 + a.judgment * 0.05;
}

/** 試合に出られる部員。けがをしていない部員が9人に満たないときだけ、けがの軽い順に9人まで足す */
export function fitPlayers(roster: readonly Player[]): Player[] {
  const healthy = roster.filter((p) => !p.injury);
  if (healthy.length >= 9) return healthy;
  const hurt = roster.filter((p) => p.injury).sort((a, b) => a.injury!.daysRemaining - b.injury!.daysRemaining);
  return [...healthy, ...hurt.slice(0, 9 - healthy.length)];
}

export type LineupMode = 'BALANCE' | 'BATTING' | 'DEFENSE' | 'GRADE';

/** 指名打者を使うオーダーか */
export const hasDh = (slots: readonly { pos: string }[]): boolean => slots.some((l) => l.pos === 'DH');
/** 打順に入る9人 */
export const battersOf = <T extends { pos: string }>(slots: readonly T[]): T[] => (hasDh(slots) ? slots.filter((l) => l.pos !== 'P') : [...slots]);

export const POS_ALL: Position[] = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];

const APT_BONUS = { '◎': 25, '○': 10, '△': 0, '×': -30 } as const;

/** 打つ力。打順と指名打者を決めるのに使う */
const batScore = (p: Player): number => p.abilities.power * 0.48 + p.abilities.contact * 0.42 + p.abilities.eye * 0.1;

function scoreFor(p: Player, pos: Position, mode: LineupMode): number {
  const a = p.abilities;
  if (pos === 'DH') return batScore(p) + (mode === 'GRADE' ? p.grade * 12 : 0) - (p.position === 'P' ? 15 : 0);
  const apt = APT_BONUS[aptitude(p, pos)];
  const grade = mode === 'GRADE' ? p.grade * 12 : 0;
  if (pos === 'P') return (p.position === 'P' ? 40 : 0) + overall(p) + grade;
  if (mode === 'BATTING') return apt + a.power * 0.45 + a.contact * 0.45 + a.speed * 0.1;
  if (mode === 'DEFENSE') return apt + a.fielding * 0.45 + a.arm * 0.25 + a.reaction * 0.3;
  // 捕手は、リードのうまさも少し見る
  const lead = pos === 'C' ? ((a.lead ?? 40) - 45) * 0.12 : 0;
  return apt + overall(p) + p.condition * 2 + grade + lead;
}

/** 使っていない選手から、その守備位置に最も向く1人を選ぶ（怪我人は最後の手段） */
export function bestFor(roster: Player[], pos: Position, used: Set<string>, mode: LineupMode): Player {
  const free = roster.filter((p) => !used.has(p.id));
  const healthy = free.filter((p) => !p.injury);
  return (healthy.length ? healthy : free).sort((a, b) => scoreFor(b, pos, mode) - scoreFor(a, pos, mode))[0];
}

/** 9つの守備位置を1人ずつ埋め、打順を組む。投手も打つ、指名打者のいないオーダー */
export function buildLineup(roster: Player[], mode: LineupMode = 'BALANCE'): LineupSlot[] {
  const used = new Set<string>();
  const chosen = POS_ALL.map((pos) => {
    const player = bestFor(roster, pos, used, mode);
    used.add(player.id);
    return { pos, player };
  });

  // 打順編成: 3・4・5番に強打者、1・2番に俊足巧打、9番に投手
  return numbered([...battingOrder(chosen.filter((c) => c.pos !== 'P')), chosen.find((c) => c.pos === 'P')!]);
}

interface Chosen {
  pos: Position;
  player: Player;
}
const spdScore = (p: Player) => p.abilities.speed * 0.55 + p.abilities.contact * 0.45;
function battingOrder(men: Chosen[]): Chosen[] {
  const [no4, no3, no5, ...others] = [...men].sort((a, b) => batScore(b.player) - batScore(a.player));
  const rest = others.sort((a, b) => spdScore(b.player) - spdScore(a.player));
  return [rest[0], rest[1], no3, no4, no5, ...rest.slice(2)];
}
const numbered = (men: Chosen[]): LineupSlot[] => men.map((c, idx) => ({ order: idx + 1, pos: c.pos, playerId: c.player.id }));

/** 指名打者にする選手。守りに就かない部員でいちばん打てる選手。先発投手のほうが打てれば、投手が兼ねる */
function pickDh(roster: Player[], slots: readonly LineupSlot[]): Player {
  const pitcher = roster.find((p) => p.id === slots.find((l) => l.pos === 'P')!.playerId)!;
  const best = bestFor(roster, 'DH', new Set(slots.map((l) => l.playerId)), 'BALANCE');
  return best && !best.injury && batScore(best) >= batScore(pitcher) ? best : pitcher;
}

/** 指名打者を使う、おまかせのオーダー。打順は、指名打者を入れた9人で組み直す */
export function buildDhLineup(roster: Player[], mode: LineupMode = 'BALANCE'): LineupSlot[] {
  const slots = buildLineup(roster, mode);
  const man = (id: string) => roster.find((p) => p.id === id)!;
  const pitcher = slots.find((l) => l.pos === 'P')!;
  const men: Chosen[] = [...slots.filter((l) => l !== pitcher).map((l) => ({ pos: l.pos, player: man(l.playerId) })), { pos: 'DH', player: pickDh(roster, slots) }];
  return numbered([...battingOrder(men), { pos: 'P', player: man(pitcher.playerId) }]);
}

/** 指名打者の使い方。TWO_WAY は、先発投手が指名打者を兼ねる */
export type DhMode = 'DH' | 'TWO_WAY' | 'NONE';
export const dhModeOf = (slots: readonly Pick<LineupSlot, 'pos' | 'playerId'>[]): DhMode => {
  const dh = slots.find((l) => l.pos === 'DH');
  return !dh ? 'NONE' : slots.some((l) => l.pos === 'P' && l.playerId === dh.playerId) ? 'TWO_WAY' : 'DH';
};

/** いまの打順をなるべく変えずに、指名打者の使い方だけを変える */
export function withDhMode(roster: Player[], slots: readonly LineupSlot[], mode: DhMode): LineupSlot[] {
  const pitcher = slots.find((l) => l.pos === 'P')!;
  // 投手の打順（使っていれば指名打者の打順）を、投手か新しい指名打者に渡す
  const plain = hasDh(slots) ? battersOf(slots).map((l) => (l.pos === 'DH' ? { ...pitcher, order: l.order } : { ...l })) : slots.map((l) => ({ ...l }));
  if (mode === 'NONE') return plain;
  const dh = mode === 'TWO_WAY' ? pitcher.playerId : (bestFor(roster, 'DH', new Set(plain.map((l) => l.playerId)), 'BALANCE') ?? { id: pitcher.playerId }).id;
  return [...plain.map((l): LineupSlot => (l.pos === 'P' ? { ...l, pos: 'DH', playerId: dh } : l)), { order: 10, pos: 'P', playerId: pitcher.playerId }];
}

/** 1人が2枠に入ってしまうので、できない入れ替え */
export const TWO_WAY_BLOCK = '投手が指名打者を兼ねています。先に「指名打者」の使い方を変えてください';

/**
 * スタメン2枠の入れ替え。BAT は打順、POS は守備位置、BOTH は人だけ。できないときは、理由を返す。
 * 打順に入らない投手との入れ替えは、どれを選んでも人が入れ替わる。兼ねているときは、新しい投手が指名打者も兼ねる
 */
export function swapSlots(slots: LineupSlot[], a: number, b: number, what: 'BAT' | 'POS' | 'BOTH'): string | null {
  const [x, y] = [slots[a], slots[b]];
  const twoWay = dhModeOf(slots) === 'TWO_WAY';
  const dh = slots.find((l) => l.pos === 'DH');
  const withPitcher = !!dh && (x.pos === 'P' || y.pos === 'P');
  if (twoWay && (x === dh || y === dh) && (withPitcher || what !== 'BAT')) return TWO_WAY_BLOCK;
  if (what === 'BOTH' || withPitcher) {
    [x.playerId, y.playerId] = [y.playerId, x.playerId];
    if (twoWay && withPitcher) dh!.playerId = (x.pos === 'P' ? x : y).playerId;
    return null;
  }
  [x.pos, y.pos] = [y.pos, x.pos];
  if (what === 'BAT') [x.playerId, y.playerId] = [y.playerId, x.playerId];
  return null;
}

/** スタメンの1枠に、控えの選手を入れる。指名打者を兼ねる投手を代えると、新しい投手が兼ねる */
export function putIntoSlot(slots: LineupSlot[], idx: number, playerId: string): void {
  const slot = slots[idx];
  if (slot.pos === 'P' && dhModeOf(slots) === 'TWO_WAY') slots.find((l) => l.pos === 'DH')!.playerId = playerId;
  slot.playerId = playerId;
}

/** 9つの守備位置（と指名打者）がそろい、同じ選手が2枠にいない（投手が兼ねる指名打者だけは別） */
export function validStarters<T extends Pick<LineupSlot, 'pos' | 'playerId'>>(slots: T[] | undefined): slots is T[] {
  if (!slots || slots.length !== (hasDh(slots) ? 10 : 9)) return false;
  if (new Set(slots.map((l) => l.pos)).size !== slots.length || !slots.some((l) => l.pos === 'P')) return false;
  if (slots.length === 10 && slots[9].pos !== 'P') return false;
  return new Set(slots.map((l) => l.playerId)).size === slots.length - (dhModeOf(slots) === 'TWO_WAY' ? 1 : 0);
}
