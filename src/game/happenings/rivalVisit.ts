import type { AbilityKey, Player } from '../../core/types';
import { RIVAL_HINT } from '../rivalWords';
import { rivalsOf, temperOf } from '../rivals';
import type { Fx, Happening } from './types';

/** ライバル監督の、正月のあいさつ（engine.ts の visitNewYear が起こす）。部員を見てもらうと、覚醒することがある */
const AWAKE = 0.45;
const hint = (f: Fx): string[] => {
  const r = rivalsOf(f.s).find((x) => x.id === f.rival?.id);
  return RIVAL_HINT[r ? temperOf(f.s, r) : 'WARM'].map((t) => t.replace(/<ライバル>/g, `«${f.rival?.name ?? 'ライバル'}»`));
};
/** 1人を見てもらう。who の中の、投手か野手。いなければ最初の1人 */
function coachOne(f: Fx, pitcher: boolean, keys: readonly (readonly AbilityKey[])[]): void {
  const p: Player = f.who.find((x) => (x.position === 'P') === pitcher) ?? f.who[0];
  const at = f.rng.pick(keys);
  f.say(hint(f).map((t) => t.replace(/%a/g, `«${p.name.family}»`)));
  if (f.rng.chance(AWAKE)) {
    f.say([`[何かが|体の中で、何かが]、つながったようです。«${p.name.family}»の次の1本に、[監督も思わず立ち上がりました|部員みんなの手が止まりました]。`]);
    f.awake(p, at, 5);
  } else for (const k of at) f.up(p, k, 2.4);
  f.cond(p, 2);
}
export const RIVAL_VISIT: readonly Happening[] = [
  {
    id: 'RIVAL_NEW_YEAR', title: 'ライバルの正月あいさつ', icon: '🎍', art: 'rival-new-year', group: 'RIVAL',
    // 野手と投手を1人ずつ。これから伸びる1・2年生から選ぶ
    cast: (c) => {
      const pick = (ok: (p: Player) => boolean) => c.some(1, (p) => ok(p) && p.grade < 3) ?? c.some(1, ok);
      const bat = pick((p) => p.position !== 'P');
      const pit = pick((p) => p.position === 'P');
      return bat && pit ? [...bat, ...pit] : c.some(1);
    },
    open: ['ライバルの監督が、新年のあいさつに来てくれました。'],
    choices: [
      { id: 'BAT', label: '打者を見てもらう', note: '打撃が上がる。覚醒することもある', run: (f) => coachOne(f, false, [['contact', 'power'], ['contact', 'eye'], ['power', 'eye']]) },
      { id: 'PIT', label: '投手を見てもらう', note: '投球が上がる。覚醒することもある', run: (f) => coachOne(f, true, [['control', 'breaking'], ['form', 'control'], ['breaking', 'stamina']]) },
      { id: 'TALK', label: '部員みんなと話してもらう', note: '全員の度胸と判断力が上がり、調子も良くなる', run: (f) => {
        f.say([`«${f.rival?.name ?? ''}»監督が、[昔の試合|若いころの失敗|負けた夏]の話をしてくれました。部員たちは{food}を[食べながら|囲んで]、[笑ったり、うなずいたり|最後まで身を乗り出して聞いて]いました。`]);
        f.team(['guts', 'judgment'], 0.6); f.cond(f.men, 2);
      } },
    ],
    usual: 'TALK',
  },
];
