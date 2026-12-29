import { bestFor, buildDhLineup, buildLineup, fitPlayers, validStarters, withDhMode, type LineupMode, type LineupSlot } from '../core/lineup';
import { freshness, starterPool, withStarter } from '../core/pitcherRest';
import { squadFor } from './bench';
import { ownTired } from './mound';
import { game } from './state';

export { buildLineup, POS_ALL, type LineupMode } from '../core/lineup';

/**
 * 自校の今のスタメン。オーダー画面・試合前の画面・試合で同じものを使う。
 * 卒業や怪我で出られない選手の枠は、その守備位置に向く控えで埋める。
 */
export function currentLineup(): LineupSlot[] {
  const s = game();
  // 公式戦を戦っている間は、ベンチ入りの20人だけが出られる
  const squad = squadFor(s);
  if (!validStarters(s.lineup)) {
    s.lineup = s.dh === false ? buildLineup(squad) : buildDhLineup(squad);
    s.dh ??= true;
    return s.lineup;
  }
  // 指名打者のなかったころのセーブは、打順をそのままにして、投手の打順に指名打者を入れる
  if (s.dh === undefined) {
    if (s.lineup.length === 9) s.lineup = withDhMode(squad, s.lineup, 'DH');
    s.dh = true;
  }
  const fit = fitPlayers(squad);
  const playable = new Set(fit.map((p) => p.id));
  const used = new Set(s.lineup.map((l) => l.playerId));
  for (const slot of s.lineup) {
    if (playable.has(slot.playerId)) continue;
    if (squad.every((p) => used.has(p.id))) break;
    const sub = bestFor(squad, slot.pos, used, 'BALANCE');
    if (!sub || (sub.injury && squad.some((p) => p.id === slot.playerId))) continue;
    slot.playerId = sub.id;
    used.add(sub.id);
  }
  // 部員が少なくて控えで埋めきれないときは、出られる部員だけで組み直す（投手が指名打者を兼ねる）
  if (fit.length >= 9 && s.lineup.some((l) => !playable.has(l.playerId))) s.lineup = s.dh ? buildDhLineup(fit) : buildLineup(fit);
  return s.lineup;
}

/** おまかせの編成。出られる部員から組み、先発は疲れの残っていない投手にする */
export function autoLineup(mode: LineupMode): LineupSlot[] {
  const s = game();
  const squad = squadFor(s);
  const slots = s.dh === false ? buildLineup(squad, mode) : buildDhLineup(squad, mode);
  const tired = ownTired(s);
  const usual = slots.find((l) => l.pos === 'P')!.playerId;
  if (!tired[usual]) return slots;
  const best = starterPool(squad, slots).reduce((a, b) => (freshness(b, tired) > freshness(a, tired) ? b : a), squad.find((p) => p.id === usual)!);
  return withStarter(slots, best.id);
}
