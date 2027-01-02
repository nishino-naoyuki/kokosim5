import { canAdd, hasTrait, traitDef, traitPool, traitsOf, type TraitId } from '../../core/traits';
import type { Player } from '../../core/types';
import type { Ctx, Fx, Happening } from './types';

/**
 * 特性が付く・消えるできごとと、「金持ち」の家からの寄付。
 * 試合の活躍（DEED_）は、起きる条件を ../traitDeeds.ts が、試合の記録から決める。ほかは、決まった時期の枠（engine.ts）で起きる
 */

/** 1人が持てる数。生まれつき持つ数の上限と同じ */
export const TRAIT_MAX = 3;
export const canGain = (p: Player, id: TraitId): boolean => traitsOf(p).length < TRAIT_MAX && canAdd(traitsOf(p), id) && traitPool(p.position).some(([x]) => x === id);
export const weakOf = (p: Player): TraitId[] => traitsOf(p).filter((id) => traitDef(id).tone === 'MINUS');

/** 活躍で付く特性と、代わりに消える弱点。弱点があれば、先に消える */
export interface Deed { up?: TraitId; off?: readonly TraitId[] }
export const DEEDS = {
  DEED_LOADED: { up: 'LOADED' },
  DEED_CLUTCH: { up: 'CHANCE_UP', off: ['CHANCE_DOWN'] },
  DEED_COMEBACK: { up: 'BEHIND' },
  DEED_PINCH: { up: 'PINCH_HIT' },
  DEED_SLUGGER: { up: 'PRESENCE' },
  DEED_CONTACT: { up: 'STICKY', off: ['WHIFF'] },
  DEED_STEAL: { up: 'STEAL_UP', off: ['STEAL_DOWN'] },
  DEED_CATCHER: { up: 'LEAD_PLUS' },
  DEED_SHUTOUT: { up: 'PRESENCE' },
  DEED_STRIKEOUT: { up: 'DR_K' },
  DEED_JAM: { up: 'JAM_UP', off: ['JAM_DOWN'] },
  DEED_START: { up: 'OPENING_UP', off: ['OPENING_DOWN'] },
  DEED_WEIGHT: { up: 'HEAVY', off: ['LIGHT', 'GOPHER'] },
} as const satisfies Record<string, Deed>;
export type DeedId = keyof typeof DEEDS;

/** この活躍で、その選手に起きること。何も変わらなければ null */
export function changeOf(p: Player, id: DeedId): { trait: TraitId; on: boolean } | null {
  const d: Deed = DEEDS[id];
  const weak = d.off?.find((t) => hasTrait(p, t));
  if (weak) return { trait: weak, on: false };
  return d.up && canGain(p, d.up) ? { trait: d.up, on: true } : null;
}

const GOT = [
  '[ベンチに戻ると|試合のあと]、[仲間が次々に|みんなが]背中をたたきます。[体が覚えた|自分でも驚くほどの]手ごたえが、[手に|胸に]残りました。',
  '「[今の感じ、忘れません|何かつかめた気がします|もう1度やれます]」と、%aは[{food}を食べながら|帰り道で|くつひもをほどきながら]話していました。',
  '[マネージャーのノート|部の日誌]には、[大きな花丸|赤い二重丸|★{num}個]が付きました。',
] as const;
const FREE = [
  '[長い間の|ずっと気にしていた]苦手を、[自分の力で|とうとう]乗りこえました。「[もうこわくありません|今日から変われます]」',
  '[試合のあと|帰りのバスで|部室で]、%aは「[やっとできた|見ていてくれましたか]」と、[少し泣いて|{food}より先に笑って|何度もうなずいて]いました。',
  '[ノートに書いてきた反省|毎日の{drill}|仲間の声]が、[ここで生きました|実を結びました]。',
] as const;

const deed = (id: DeedId, title: string, icon: string, art: Happening['art'], open: readonly string[]): Happening => ({
  id, title, icon, art, group: 'FIXED', again: true, stop: true, open,
  cast: (c) => c.some(1, (p) => changeOf(p, id) !== null),
  run: (f) => {
    const got = changeOf(f.who[0], id);
    f.say(got?.on === false ? FREE : GOT);
    if (got) f.trait(f.who[0], got.trait, got.on);
  },
});

const AFTER: readonly Happening[] = [
  deed('DEED_LOADED', '満塁での一打', '💥', 'meeting', ['満塁の[大きな|しびれる]場面で、%Aが[みんなの期待に応えて|ひるまずに振りぬいて]走者をかえしました。', '[どこにも投げる所がない|球場がどよめく]満塁の打席。%Aの一打で、[ベンチが総立ち|スコアボードが動き]ました。']),
  deed('DEED_CLUTCH', '勝負どころの一打', '🔥', 'meeting', ['ここで1本ほしい。[その場面で|チャンスで]、%Aが[きっちり|何度も]走者をかえしました。', '%Aが[得点の場面|走者のいる打席]で、[迷わず|落ち着いて]バットを振り、[大事な|試合を動かす]打点をあげました。']),
  deed('DEED_COMEBACK', '追いかける一打', '⚡', 'meeting', ['負けていた試合の終盤、%Aの一打で[流れが変わり|息を吹き返し]ました。', '「まだ終わっていない」。%Aが[追いかける|苦しい]展開の[終盤|大事な回]に、[食らいついて|気持ちで]打ち返しました。']),
  deed('DEED_PINCH', '代打の仕事', '🏏', 'meeting', ['代打で出た%Aが、[ひと振りで|たった1打席で]結果を出しました。', '[ベンチの奥で|1回から]準備していた%A。[呼ばれた|代打の]打席で、[最初から|しっかり]自分のスイングができました。']),
  deed('DEED_SLUGGER', '2本のホームラン', '🦁', 'meeting', ['1試合に2本以上のホームラン。%Aが打席に入ると、相手の[外野が下がり|ベンチが静まり]ました。', '%Aの[2本目|もう1本]のホームランに、[相手の投手も|スタンド中が][ぼうぜん|声を失い]ました。']),
  deed('DEED_CONTACT', '三振しない打撃', '🪄', 'meeting', ['%Aは[何度打席に立っても|今日の打席すべてで]三振なし。[追い込まれてからも|きわどい球にも]、バットに当て続けました。', '%Aが[ねばって|くらいついて]安打を重ねました。[空振り三振|三振]は、ひとつもありません。']),
  deed('DEED_STEAL', '次の塁へ', '💨', 'meeting', ['%Aが[迷いのない|思いきった]スタートで、盗塁を決めました。', '[投手の足もと|投手の肩の動き]を見ていた%Aが、[一瞬のすき|ここしかない所]で次の塁へ走りました。']),
  deed('DEED_CATCHER', '完封を支えた捕手', '🧤', 'meeting', ['相手を0点におさえた試合。[ミットを動かさず|何度もうなずいて]投手を助けたのは、%Aでした。', '「今日は%aのミットだけ見て投げました」。[投手陣|投げた全員]が、捕手の%Aを[ほめて|頼りにして]います。']),
  deed('DEED_SHUTOUT', 'マウンドの主役', '👑', 'meeting', ['ひとりで投げぬいて、相手を0点。%Aの[ひとにらみ|堂々とした姿]に、相手の打者が[のまれて|腰を引いて]いました。', '[最後の打者まで|初回から]、%Aが[顔色ひとつ変えずに|ひとりで]投げぬきました。完封です。']),
  deed('DEED_STRIKEOUT', '三振の山', '🌪️', 'meeting', ['%Aが三振を次々に奪いました。[決め球|追い込んでからの変化球]に、相手は[バットが空を切る|手が出ない]ばかりです。', '追い込めば三振。%Aの[落差|切れ味]に、相手の打者が[首をかしげて|苦笑いで]ベンチへ戻ります。']),
  deed('DEED_JAM', 'ピンチをしのぐ', '🛡️', 'meeting', ['[走者を背負っても|何度ピンチになっても]、%Aは[崩れず|笑顔のまま]、点を与えませんでした。', '[二塁にも三塁にも走者|内野が集まるピンチ]。%Aは[大きく息をはいて|帽子をかぶり直して]、[次の打者|あと1つ]を打ち取りました。']),
  deed('DEED_START', '初回からの全力', '🌅', 'meeting', ['%Aが[初回から|1球目から]飛ばし、[序盤|最初の3回]を[ひとりも得点させずに|きれいに]おさえました。', '[試合前の準備を変えた|多めに投げてから上がった]%A。[立ち上がり|1回]から、[球が走って|腕がよく振れて]いました。']),
  deed('DEED_WEIGHT', '打たれても飛ばない球', '🪨', 'meeting', ['%Aは長い回を投げて、長打を1本も打たれませんでした。[詰まった当たり|弱い打球]ばかりです。', '「当たっても前に飛ばない」と、相手の[打者|ベンチ]が[首をひねり|こぼし]ました。%Aの球に[力|重さ]がありました。']),
];

const weakTech = (p: Player): boolean => weakOf(p).some((id) => id !== 'FRAIL');
const HOME: Partial<Record<TraitId, string>> = {
  CHANCE_DOWN: '走者を置いた打撃練習', WHIFF: '2ストライクからの打撃練習', LIGHT: '低めへの投げこみ', GOPHER: 'コースの角をねらう投げこみ', OPENING_DOWN: '試合前の肩の作り方',
  JAM_DOWN: '走者を置いた投球練習', BREAK_MISS: '変化球だけの打撃練習', VS_LEFT_BAD: '左投手を打つ練習', TIMID: 'みんなの前で打つ1球勝負', GAS: '投げ終わりのころの制球練習', HEAD_DOWN: '回の先頭だけを想定した投球',
  FULL_DOWN: '3ボールからの投球練習', FLAT: '指先で回転をかける投げこみ', LEAD_MINUS: '配球ノートの見直し', LAZY: '毎日の練習日誌', SUMMER_BAD: '水分と食事のとり方', WEARY: '朝の体操と睡眠', MOODY: '毎日同じ準備をする習慣', QUICK_DOWN: 'クイックの練習', STEAL_DOWN: 'スタートの反復練習',
};
const work = (f: Fx, rate: number): void => {
  const p = f.who[0];
  const id = f.rng.pick(weakOf(p).filter((x) => x !== 'FRAIL'));
  f.note(`取り組んだこと：${HOME[id] ?? '苦手の練習'}`);
  if (f.rng.chance(rate)) {
    f.say(FREE);
    f.trait(p, id, false);
  } else {
    f.say(['[まだ体になじまない|あと一歩]ようですが、[手ごたえはある|前よりずっといい]そうです。[次の機会|試合]に生きるはずです。', '[すぐには変わりません|時間はかかりそうです]。それでも%aは、「[あきらめません|もう少しやらせてください]」と[前を向いて|バットとボールをみがいて]います。']);
    f.up(p, 'guts', 1);
  }
};
/** 練習の虫と、誘われた仲間。けがをしていない2人 */
const pair = (c: Ctx): Player[] | null => {
  const bug = c.some(1, (p) => hasTrait(p, 'PRACTICE_BUG'))?.[0];
  const mate = bug && c.some(1, (p) => p !== bug && (p.position === 'P') === (bug.position === 'P') && p.fatigue < 70)?.[0];
  return bug && mate ? [bug, mate] : null;
};
const JOINT = { P: ['control', 'form', 'breaking', 'stamina'], F: ['contact', 'power', 'fielding', 'speed'] } as const;
const together = (f: Fx, amount: number): void => {
  const key = f.rng.pick(JOINT[f.who[0].position === 'P' ? 'P' : 'F']);
  for (const p of f.who) f.up(p, key, amount);
};
/** コツをつかむもの。試合の活躍では付かない特性も入る。体や暮らしの特性は、練習の最中には身につかない */
const knack = (p: Player): readonly (readonly [TraitId, number])[] => traitPool(p.position).filter(([id]) => traitDef(id).tone === 'PLUS' && !traitDef(id).roles.some((r) => r === 'LIFE' || r === 'TEAM') && canGain(p, id));
const rich = (c: Ctx): Player[] | null => c.some(1, (p) => hasTrait(p, 'RICH'));

export const TRAIT_NEWS: readonly Happening[] = [
  ...AFTER,
  {
    id: 'TRAIT_WORK', title: '苦手とのたたかい', icon: '🧗', art: 'night-sky', group: 'TRAIT_WORK', again: true,
    cast: (c) => c.some(1, weakTech),
    open: ['%Aが[練習のあと|朝いちばんに|職員室まで]相談に来ました。「[どうしても直したい|試合でこわくなる|同じ失敗をくり返す]ことがあるんです」', '[だれもいないグラウンド|日の暮れた部室の前]で、%Aが[ひとり|黙々と]練習しています。[苦手を消したい|弱点を直したい]そうです。', '%Aのノートに「[弱点をなくす|逃げない|{num}日で変わる]」と[大きく|太い字で]書いてありました。[どう手伝いましょう|監督、どうしますか]。'],
    choices: [
      { id: 'COACH', label: '付きっきりで教える', note: '弱点の特性が消えやすい。本人は疲れる', run: (f) => { work(f, 0.6); f.tired(f.who, 18); } },
      { id: 'SELF', label: '本人の工夫に任せる', note: '消えるかどうかは本人しだい。疲れない', run: (f) => { work(f, 0.15 + f.who[0].abilities.guts * 0.003); f.cond(f.who, 1); } },
    ], usual: 'SELF',
  },
  {
    id: 'TRAIT_BODY', title: '丈夫な体づくり', icon: '🥛', art: 'food', group: 'TRAIT_WORK', again: true,
    cast: (c) => c.some(1, (p) => hasTrait(p, 'FRAIL')),
    open: ['[けがの多い|体の弱い]%Aが、「[みんなと同じだけ練習したい|もう休みたくない]」と[打ち明け|話し]ました。', '%Aの家の人から、[体の弱さ|けがのしやすさ]について[相談の電話|手紙]がありました。[部で力になれること|できること]はないでしょうか。'],
    choices: [
      { id: 'MEAL', label: '食事と体操を見直す', note: '虚弱体質が治りやすい。¥30,000', cost: 30_000, run: (f) => body(f, 0.6) },
      { id: 'SLEEP', label: '早寝早起きから始める', note: 'お金はかからない。治るかは本人しだい', run: (f) => body(f, 0.3) },
    ], usual: 'SLEEP',
  },
  {
    id: 'TRAIT_KNACK', title: '新しい武器', icon: '✨', art: 'indoor', group: 'TRAIT_KNACK', again: true, stop: true,
    cast: (c) => c.some(1, (p) => knack(p).length > 0 && p.fatigue >= 10) ?? c.some(1, (p) => knack(p).length > 0),
    open: ['[{drill}の最中|練習の終わりぎわ|{num}回目のくり返しの途中]に、%Aが[急に動きを止めて|目を丸くして]「[これだ|わかった]！」と声をあげました。', '[毎日ひとりで居残っていた|人の倍は練習してきた|ずっと工夫を重ねてきた]%Aの動きが、[きのうまでと|見ちがえるほど]違います。', '「監督、[ちょっと見てください|できるようになりました]」。%Aが[自信のある顔|弾んだ声]で呼びに来ました。'],
    run: (f) => { f.say(GOT); const p = f.who[0]; f.trait(p, f.rng.weighted(knack(p)), true); },
  },
  {
    // 部員がいる間だけ、毎月の枠（engine.ts の R）で、ときどき起きる
    id: 'BUG_INVITE', title: 'いっしょに練習しよう', icon: '🐝', art: 'night-sky', m: [4, 5, 6, 9, 10, 11, 12, 1, 2, 3], w: 5, again: true, cast: pair,
    open: ['練習が終わったのに、%Aが%Bの[肩をたたいて|バッグを引っぱって|前に立って]います。「[あと{num}本だけ|もう少しだけ|日が沈むまで]、{drill}につき合ってよ」', '[朝の6時|日曜の朝|片づけのあと]、%Aに誘われた%Bが、[眠そうな目で|苦笑いで|意外と楽しそうに]グラウンドに出てきました。[始まるのは|今日は]、{drill}だそうです。', '「[ひとりより|だまってやるより]、ふたりのほうが伸びるんだ」。%Aが、%Bを{drill}に誘っています。'],
    choices: [
      { id: 'GO', label: '気のすむまでやらせる', note: '2人の能力が上がる。疲れもたまる', run: (f) => { f.say(['[気づけば{num}セット|ボールが見えなくなるまで]。%bも[途中から本気になって|負けるものかと]、最後は[2人とも泥だらけ|笑いながら寝ころんで]いました。', '「[また明日もやろう|次はぼくが誘うよ]」と%b。[2人の声|ボールの音]が、[遅くまで|校舎の向こうまで]響いていました。']); together(f, f.rng.float(0.9, 1.5)); f.tired(f.who, 10, '2人の'); } },
      { id: 'SHORT', label: '30分だけにする', note: '少しだけ上がる。疲れは少なく、調子も上がる', run: (f) => { f.say(['[短い時間|30分]と決めたら、[1球ずつが真剣|むだ話もなし]です。%bは「[これくらいなら毎日でも|ちょうどよかった]」と[笑って|汗をふいて]いました。', '[時計を見ながら|30分きっかり]で切り上げ。%aは[物足りなそう|まだやりたそう]でしたが、[2人で{food}を食べて|並んで]帰っていきました。']); together(f, f.rng.float(0.4, 0.7)); f.cond(f.who, 1, '2人の'); f.tired(f.who, 3, '2人の'); } },
    ], usual: 'SHORT',
  },
  {
    id: 'RICH_GIFT', title: 'お父さんからの寄付', icon: '🎩', art: 'letter', group: 'RICH', again: true, stop: true, cast: rich,
    open: ['[黒い車|大きな外車|運転手つきの車]が校門の前に止まり、%Aのお父さんが[降りてきました|手を振っています]。「[いつも息子がお世話に|部のために使ってください|道具でも何でも、どうぞ]」', '%Aの家から、[金色のふちの|りっぱな]封筒が届きました。中には[寄付の目録|部への寄付]と、[達筆な手紙|高そうな{sweet}の案内|家族の写真]が入っています。', '[練習を見に来た|{num}か月ぶりに顔を見せた]%Aのお父さんが、[ポケットチーフを直して|咳ばらいをして]、[寄付を申し出て|分厚い封筒を渡して]くれました。', '「父が、[みなさんで使ってほしい|ボールが足りないだろう]と」。%Aが[少し恥ずかしそうに|慣れた手つきで]、寄付の[封筒|目録]を差し出しました。'],
    run: (f) => {
      f.say(['%aは「[父には言わないで来たんですが|うちの父、大げさで]」と[照れて|頭をかいて]います。', '[お礼の手紙|全員のサイン入りボール]を送ると、[その晩に|すぐに]「[次も任せなさい|額に入れて飾ります]」と電話がありました。', '[差し入れの{food}|おみやげの{sweet}]も[山のように|人数分より{num}個多く]届いて、みんな大喜びです。']);
      f.money(f.rng.int(8, 20) * 10_000);
    },
  },
];

function body(f: Fx, rate: number): void {
  const p = f.who[0];
  if (f.rng.chance(rate)) {
    f.say(['[顔色がよくなり|体がひとまわり大きくなり]、[練習を休まなく|最後まで走れるように]なりました。「[{food}がおいしい|朝が気持ちいい]」そうです。', '[ひと月後|しばらくして]、%aは[見ちがえるほど|すっかり]元気になりました。[家の人|保健室の先生]も喜んでいます。']);
    f.trait(p, 'FRAIL', false);
  } else f.say(['[体質|体]は[すぐには|一度には]変わりません。[あせらず|少しずつ]続けていきます。', '「[前より眠れます|少し食べられるようになりました]」。[小さな一歩|まずは一歩]です。']);
  f.up(p, 'stamina', 1.2);
}
