/**
 * 特性・球種ごとの力・捕手のリードができる前のセーブの選手を、今の形にそろえる。
 * 足す値は、ゲームの種と選手の番号から決めるので、読み直しても変わらない。球種の得意・不得意は選手の番号から出すので、足すものはない。
 */
import { leadTalent } from '../core/newcomers';
import { capLead } from '../core/potential';
import { Rng } from '../core/rng';
import { canAdd, rollTraits, traitsOf } from '../core/traits';
import type { GameState } from './state';

export function upgradePlayers(s: GameState): void {
  const away = s.national?.team?.roster ?? [];
  for (const p of [...s.roster, ...(s.lastGraduates ?? []), ...away]) {
    p.abilities.lead ??= leadTalent(p.abilities, p.position, new Rng(`${s.worldSeed}/lead/${p.id}`));
    capLead(p);
    // 前の版の特性の名前を、今の特性に読み替える
    p.traits = traitsOf({ traits: p.traits ?? [] });
    const own = p.monster === 'PITCHER' ? 'MONSTER_P' : p.monster === 'BATTER' ? 'MONSTER_B' : null;
    if (own && !p.traits.includes(own)) p.traits.unshift(own);
  }
  if (s.traitsGiven) return;
  // 前の版では、ほとんどの部員に特性がなかった。新入生と同じ割合で、1度だけ付ける
  for (const p of s.roster) {
    for (const id of rollTraits(p.position, new Rng(`${s.worldSeed}/traits/${p.id}`))) if (canAdd(traitsOf(p), id)) p.traits.push(id);
  }
  s.traitsGiven = true;
}
