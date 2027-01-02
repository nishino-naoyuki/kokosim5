import { overall, buildDhLineup, validStarters } from '../core/lineup';
import type { SchoolPowers } from '../core/schoolPower';
import type { Player } from '../core/types';
import type { GameState } from './state';
import { strengthOf } from './strength';

/**
 * 組み合わせが決まった日の、自校の戦力と主な選手。大会ガイド（guide.ts）で使う。
 * 部員は毎日の練習で変わるので、ここで控えておかないと、開くたびに記事の中身が変わってしまう。
 */
export interface OwnNote {
  powers: SchoolPowers;
  men: NotedMan[];
}
export type NotedMan = Pick<Player, 'id' | 'name' | 'faceSeed' | 'grade' | 'position' | 'throws' | 'bats' | 'personality' | 'abilities' | 'traits' | 'monster' | 'forms'>;

const PITCHERS = 2;
const FIELDERS = 4;

const noted = (p: Player): NotedMan => ({
  id: p.id, name: { ...p.name }, faceSeed: p.faceSeed, grade: p.grade, position: p.position, throws: p.throws, bats: p.bats,
  personality: p.personality, abilities: { ...p.abilities }, traits: [...p.traits], ...(p.monster ? { monster: p.monster } : {}),
  // 球速に効く投げ方の型だけを残す。コマごとの直しは要らない
  ...(p.forms?.pitching ? { forms: { pitching: { form: p.forms.pitching.form, edits: {} } } } : {}),
});

/** 主な選手。先頭はエース（先発の投手）、次に投手、野手の順。それぞれ総合の高い順 */
export function keyMen<T extends Player>(roster: readonly T[], aceId: string | undefined): T[] {
  const by = (list: T[]) => list.sort((a, b) => overall(b) - overall(a) || a.id.localeCompare(b.id));
  const ace = roster.find((p) => p.id === aceId);
  const pitchers = by(roster.filter((p) => p.position === 'P' && p !== ace)).slice(0, PITCHERS - (ace ? 1 : 0));
  return [...(ace ? [ace] : []), ...pitchers, ...by(roster.filter((p) => p.position !== 'P' && p !== ace)).slice(0, FIELDERS)];
}

export function ownNote(w: Pick<GameState, 'worldSeed' | 'date' | 'school' | 'roster' | 'lineup'>): OwnNote | undefined {
  // 部員のいない世界（よその大会だけを確かめるとき）では残さない
  if (w.roster.length < 9) return undefined;
  const set = validStarters(w.lineup) && w.lineup.every((l) => w.roster.some((p) => p.id === l.playerId)) ? w.lineup : buildDhLineup(w.roster);
  return { powers: strengthOf(w, w.school).powers, men: keyMen(w.roster, set.find((l) => l.pos === 'P')?.playerId).map(noted) };
}
