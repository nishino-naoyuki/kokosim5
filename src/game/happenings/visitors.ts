import { learnablePitches, type BreakingPitch } from '../../core/pitchTypes';
import type { AbilityKey, Player } from '../../core/types';
import { abilityOf, CAREER_WORD, type Alumnus } from '../alumni';
import type { Card, Fx, Happening } from './types';
import { schoolYearOf } from '../../core/opponents';
import type { GameState } from '../state';

/** お金のできごと（宝くじ・寄付）と、卒業生が訪ねてくるできごと */

// ---------------------------------------------------------------------------
// 宝くじ
// ---------------------------------------------------------------------------
export const TICKET_PRICE = 300;
/** 1枚ごとの当たる割合と賞金。戻る割合は約93%で、買うほど得にはならない */
export const PRIZES = [
  { id: 'SUPER', label: '超大当たり', yen: 1_500_000, rate: 0.00008 },
  { id: 'BIG', label: '大当たり', yen: 150_000, rate: 0.0005 },
  { id: 'MIDDLE', label: '中当たり', yen: 10_000, rate: 0.004 },
  { id: 'SMALL', label: '小当たり', yen: 1_000, rate: 0.045 },
] as const;
const buy = (n: number) => ({
  id: `BUY${n}`, label: `${n}枚買う`, note: `¥${(n * TICKET_PRICE).toLocaleString('ja-JP')}。12月31日に抽選`, cost: n * TICKET_PRICE,
  run: (f: Fx) => {
    f.s.happen!.lotto = { year: f.date.year, n };
    f.say([`[神棚|部室の時計|優勝カップ|用具箱]の[横|上]に、くじを${n}枚。[朝と夕方に|前を通るたびに]手を合わせる部員が増えました。`, `「[当たったら|夢の]{thing}を買いましょう」「[いや、マシン|まずはボール]ですよ」。${n}枚のくじで、話が[止まりません|ふくらみます]。`]);
  },
});

const LOTTERY: Happening = {
  id: 'LOTTERY', title: '年の瀬の宝くじ', icon: '🎫', art: 'lottery', group: 'LOTTERY',
  open: [
    '商店街に「[年の瀬|歳末|年越し]ふくふくくじ」の[赤い|大きな|手描きの]のぼりが立ちました。「監督、[部費の足しに|運だめしに]、[買ってみませんか|どうですか]」とマネージャーが[小声で|にこにこ顔で|真剣に]言っています。',
    '[くじ売り場|商店街の角]に、[寒い中|朝から]{num}人の列。[部員たちの視線|マネージャーの目]が、[監督の財布|部費の袋]に集まっています。今年の「ふくふくくじ」、[どうしましょう|買いますか]？',
    '「[夢で{animal}を見た|茶柱が立った|{luck}と運がいい]んです！ [今年は当たります|くじを買うなら今です]」。[そう言われると|部員に押されて]、売り場の前まで来てしまいました。',
  ],
  choices: [buy(10), buy(30), buy(100), {
    id: 'NONE', label: '買わない', note: 'その分は練習に', run: (f) => f.say(['「[運は、試合にとっておく|部費は大切に]」。監督の一言に、マネージャーは[深く|少し残念そうに]うなずきました。', '売り場を[通り過ぎて|横目に見て]、[いつもの店|八百屋さん]で{food}の[材料|具]を買って帰りました。']),
  }], usual: 'NONE',
};

export function drawTickets(n: number, chance: () => number): { prize: (typeof PRIZES)[number]; count: number }[] {
  const counts = PRIZES.map(() => 0);
  for (let i = 0; i < n; i++) {
    let r = chance();
    for (let k = 0; k < PRIZES.length; k++) {
      if (r < PRIZES[k].rate) { counts[k]++; break; }
      r -= PRIZES[k].rate;
    }
  }
  return PRIZES.map((prize, k) => ({ prize, count: counts[k] })).filter((x) => x.count);
}

const DRAW: Happening = {
  id: 'LOTTERY_DRAW', title: '宝くじの抽選', icon: '🎊', art: 'lottery', group: 'DRAW', stop: true,
  when: (c) => c.s.happen?.lotto?.year === c.date.year,
  open: [
    '大みそか。[こたつを囲んで|ラジオの前で|新聞を広げて]、[ふくふくくじ|くじ]の[当せん番号|結果]を[1枚ずつ|順番に|ふるえる指で]確かめます。',
    '[除夜の鐘の前に|年越しそばを食べながら|大掃除のあとに]、いよいよ[抽選の発表|番号合わせ]です。[マネージャーが読み上げ|みんなが息をのみ]ます。',
  ],
  run: (f) => {
    const { n } = f.s.happen!.lotto!;
    delete f.s.happen!.lotto;
    const won = drawTickets(n, () => f.rng.next());
    const sum = won.reduce((a, w) => a + w.prize.yen * w.count, 0);
    const best = won[0]?.prize.id;
    const list = won.map((w) => `${w.prize.label}${w.count > 1 ? `が${w.count}枚` : ''}`).join('、');
    if (best === 'SUPER') { f.art('lottery-win'); f.say(['番号が…[全部|ひとつ残らず]合っています。[声が出ません|3回見直しました]。超大当たり！！ [一生分の運|こんなことがあるなんて]…！']); }
    else if (best === 'BIG') { f.art('lottery-win'); f.say(['「[当たった|え、これって]…！？」。[マネージャーの声が裏返り|湯のみが倒れ]ました。[見間違いではありません|番号はぴったり]。大当たりです！']); }
    else if (best === 'MIDDLE') f.say(['[おおっ|やりました]、中当たり！ [ボールが買えます|新しい道具に使えそう]。[部室が沸きました|くじに頬ずりしています]。']);
    else if (best) f.say(['小当たりが[出ました|ありました]！ [ジュース代|小さな幸せ]ですが、[うれしい|縁起がいい]ものです。']);
    else f.say(['[見事に|きれいさっぱり]はずれ。「[番号が1つ違い|惜しかった]なのに…」と[天井を見上げて|くじを折り紙にして]います。[来年に期待|夢は買えました]です。', '残念、はずれです。[運は夏まで|厄を落とした]と思うことにして、[そばをすすりました|早めに寝ました]。']);
    f.say([`（${n}枚中：${list || 'はずれ'}）`]);
    if (sum) f.money(sum); else f.cond(f.men, 0);
  },
};

// ---------------------------------------------------------------------------
// 寄付
// ---------------------------------------------------------------------------
const placeWord = (g: { place: number }): string => (g.place === 1 ? '優勝' : g.place === 2 ? '準優勝' : `ベスト${g.place}`);
const pay = (f: Fx, lines: readonly string[]) => { f.say([`${f.gift!.title}${f.gift!.place ? `・${placeWord(f.gift!)}` : 'への出場'}のお祝いです。`]); f.say(lines); f.money(f.gift!.amount); f.cond(f.men, 1); };
const STREET = '[八百屋さん|魚屋さん|パン屋さん|床屋さん|時計屋さん|豆腐屋さん|花屋さん|文房具屋さん]';
const GIFTS: readonly Happening[] = [
  {
    id: 'GIFT_PREF', title: '商店街からの寄付', icon: '🏮', art: 'shopping-street', group: 'FIXED', stop: true,
    open: [`商店街の会長さんと${STREET}が、[のし袋|封筒|小さな木箱]を手に学校へ来てくれました。「[いい試合だった|感動したよ|店のみんなで応援してたよ]！」`, `${STREET}の店先に「[祝|おめでとう]」の[はり紙|のぼり|手書きの札]。[募金箱|貯金箱]にたまったお金を、野球部にと[届けて|持ってきて]くれました。`],
    run: (f) => pay(f, ['「[次はもっと上へ|道具の足しにして]！」。部員全員で、[大きな声で|深く]お礼を言いました。', '[帽子を取って整列|全員で校門までお見送り]。[負けられない理由|応援してくれる人]が、また増えました。']),
  },
  {
    id: 'GIFT_KOSHIEN_ENTRY', title: '甲陽園出場のお祝い', icon: '🎌', art: 'shopping-street', group: 'FIXED', stop: true,
    open: ['甲陽園出場が決まり、商店街は[お祭り|朝から大]さわぎです。[横断幕|くす玉|ちょうちん]の下で、[会長さんが涙ぐんで|太鼓が鳴りひびいて]います。', '「[町の誇りだ|この日を待っていた]！」。[{yrs}十軒のお店|商店街じゅう]から集まった寄付が、[大きな封筒|のし袋の束]になって届きました。'],
    run: (f) => pay(f, ['[遠征|宿]と[応援|道具]に使わせていただきます。[町じゅうの思い|みんなの名前]を背負って、甲陽園へ。', '「[勝っても負けても、胸を張って帰っておいで|アルプスまで行くからね]」。その言葉に、部員の目が[光りました|うるみました]。']),
  },
  {
    id: 'GIFT_SENBATSU_ENTRY', title: 'センバツ出場のお祝い', icon: '🌸', art: 'shopping-street', group: 'FIXED', stop: true,
    open: ['センバツ出場の知らせに、商店街の[シャッター|窓|街灯]が[桜色の紙|花かざり]でいっぱいです。[会長さん|若だんなたち]が寄付を届けてくれました。', '「[春が来た|冬の寒さが吹き飛んだ]！」。[甘酒|紅白まんじゅう]がふるまわれる中、商店街のみなさんから[お祝い|寄付]をいただきました。'],
    run: (f) => pay(f, ['[春の甲陽園|聖地]で、[冬の成果|元気な姿]を見せる番です。', '[寒い中の募金|1軒ずつ回って集めた]と聞いて、部員たちは[言葉が出ません|深く頭を下げました]。']),
  },
  {
    id: 'GIFT_NATIONAL', title: '全国での活躍のお祝い', icon: '🏆', art: 'shopping-street', group: 'FIXED', stop: true,
    open: ['全国での活躍に、商店街から[割れんばかりの|鳴りやまない]拍手。[お帰りなさいの横断幕|紙ふぶき]の下で、寄付の[目録|大きな封筒]を受け取りました。', '[駅前|商店街の入口]に{yrs}百人が集まりました。「[夢をありがとう|テレビの前で泣いたよ]」。お祝いの寄付も、[これまでにない|びっくりする]額です。'],
    run: (f) => pay(f, ['[主将があいさつし|1人ずつ名前を呼ばれ]、[大きな拍手|胴上げ]が起きました。', '[この町で野球ができて良かった|もっと強くなろう]と、[誰もが|みんなが]思った夕方でした。']),
  },
];

// ---------------------------------------------------------------------------
// 卒業生
// ---------------------------------------------------------------------------
const years = (a: Alumnus, s: GameState): string => { const n = Math.max(0, schoolYearOf(s.date) - a.year + (s.date.month < 4 ? 1 : 0)); return n <= 0 ? 'この春の卒業生' : `${a.year}年の卒業生`; };
const intro = (f: { ob?: Alumnus; s: GameState }): string => `%Oは${years(f.ob!, f.s)}で、今は${f.ob!.club ? `${f.ob!.club}の選手` : CAREER_WORD[f.ob!.career]}。${f.ob!.note ? `在学中は${f.ob!.note}。` : ''}`;
const P = (p: Player): boolean => p.position === 'P';
const F = (p: Player): boolean => p.position !== 'P';
/** 力のある卒業生ほど、教わって伸びる量が多い（0.8〜1.5倍） */
const teach = (f: Fx, keys: readonly AbilityKey[]): number => Math.min(1.5, Math.max(0.8, 0.8 + (Math.max(...keys.map((k) => abilityOf(f.ob!, k))) - 50) / 60));
const pitchFor = (s: GameState, card: Pick<Card, 'who' | 'ob'>): BreakingPitch | undefined => {
  const p = s.roster.find((x) => x.id === card.who[0]);
  const can = p ? learnablePitches(p) : [];
  return can.find((t) => card.ob?.pitches.includes(t)) ?? can[0];
};

const OB: readonly Happening[] = [
  {
    id: 'OB_PITCHER', title: '投手のOBが来た', icon: '🧢', art: 'ob-pitch', group: 'OB_P', again: true, ob: 'P',
    cast: (c) => c.some(1, (p) => P(p) && learnablePitches(p).length > 0) ?? c.some(1, P),
    open: [
      '「[お、やってるな|なつかしいマウンドだ|後輩たち、元気か]」。[ふらりと|手みやげを持って|休みを使って]現れたのは、投手だった%O。[ブルペン|マウンド]の%Aを[じっと|うれしそうに]見ています。',
      '%Oが[{sweet}を手に|自分のグラブを持って|昔のジャージ姿で]グラウンドへ。「[今日は1日空いてる|何でも聞いてくれ|1人じっくり見てやるよ]」。%Aの[背すじ|目つき]が変わりました。',
      '[校門の前|ネットの裏]に、[見覚えのある|大きな]背中。投手だった%Oです。%Aが「[教えてください|投げるところを見てください]！」と[走り寄りました|頭を下げました]。',
    ],
    choices: [
      { id: 'PITCH', label: '新しい球種を教わる', note: '覚えきれないこともある', ok: (s, c) => !!pitchFor(s, c), run: (f) => {
        const p = f.who[0]; const type = pitchFor(f.s, { who: [p.id], ob: f.ob })!;
        f.say([intro(f)]);
        const ok = f.rng.chance(Math.min(0.85, 0.35 + p.abilities.breaking / 180 + teach(f, ['breaking']) * 0.12));
        if (ok) { f.say([`「[指をここに|手首は立てたまま|抜くように]」。{yrs}十球目、${type}が[すっと|するどく]曲がりました。%aの[顔がほころびます|目が丸くなります]。`, `%oの${type}を[目に焼きつけて|手の形をまねて]、日暮れまで投げこみました。[もう%aの球です|捕手も「これは打てない」と笑います]。`]); f.pitch(p, type); f.up(p, 'breaking', 0.8); }
        else { f.say([`${type}は[すっぽ抜けて|曲がらずに]ばかり。「[焦るな、あとは回数だ|感じはつかんでる]」と%oに[肩をたたかれ|はげまされ]ました。`]); f.up(p, 'breaking', f.rng.float(1.4, 2.2)); p.learning = { type, progress: Math.min(90, (p.learning?.type === type ? p.learning.progress : 0) + 45) }; }
      } },
      { id: 'FORM', label: 'フォームを見てもらう', note: 'フォームとコントロールが上がる', run: (f) => {
        f.say([intro(f), ]); f.say(['「[左の肩が早く開く|軸足にもう少しためて|腕は勝手についてくる]」。%oの[ひとこと|手ぶり]で、%aの球の[音|伸び]が変わりました。', '鏡の前で{yrs}十回。[%oの手が肩にふれた|「それだ」と言われた]瞬間、%aは[コツ|投げる感じ]をつかんだようです。']);
        const r = teach(f, ['form', 'control']); f.up(f.who[0], 'form', f.rng.float(1.8, 2.8) * r); f.up(f.who[0], 'control', f.rng.float(0.6, 1.2) * r);
      } },
      { id: 'RUN', label: '投手みんなで走る', note: '投手全員のスタミナと度胸', run: (f) => {
        f.say([intro(f)]); f.say(['「[投手は足で投げる|9回に効いてくるぞ]」。%oが[先頭で|後ろから声をかけながら]走り、投手陣は[必死に|歯を食いしばって]ついていきました。', '[坂道|外野のポールの間]を{num}本。[現役より速い|息ひとつ切れない]%oに、%aたちは[言葉を失い|闘志を燃やし]ました。']);
        const r = teach(f, ['stamina', 'guts']); const ps = f.men.filter(P); f.team(['stamina', 'guts'], 0.9 * r, ps, '投手'); f.tired(ps, 14, '投手');
      } },
    ], usual: 'FORM',
  },
  {
    id: 'OB_BATTER', title: '野手のOBが来た', icon: '🧢', art: 'ob-bat', group: 'OB_B', again: true, ob: 'BAT', cast: (c) => c.some(1, F),
    open: [
      '[カキーン|すごい音がして]、[打球がフェンスをこえました|みんなが振り向きました]。[打席|打撃ケージ]に立っていたのは、卒業した%O。「[体がなまってるな|まだいけるな]」と笑っています。',
      '%Oが[バットを1本|{food}を山ほど|サイン入りのボールを]持って遊びに来ました。「[振ってみろよ|スイングを見せてくれ]」と声をかけられ、%Aが[かちこち|大はりきり]です。',
      '「[3年間、ここで泥まみれになったな|ベンチの落書き、まだあるのか]」。%Oが[なつかしそうに|目を細めて]グラウンドを見回します。%Aが[おそるおそる|勢いよく]声をかけました。',
    ],
    choices: [
      { id: 'BAT', label: '1人をじっくり', note: 'その部員の打撃が大きく上がる', run: (f) => {
        f.say([intro(f)]); f.say(['「[球を見すぎるな|へその前で打て|力を入れるのは最後だけ]」。%oの助言で、%aの打球が[ぐんぐん|ひと伸びして]遠くへ。', '%aの[ひじ|腰|トップの位置]を直しながら{yrs}十球。[夕方には別人の打球|最後の1球は%oもうなる当たり]でした。']);
        const r = teach(f, ['contact', 'power']); f.up(f.who[0], 'contact', f.rng.float(1.5, 2.4) * r); f.up(f.who[0], 'power', f.rng.float(0.9, 1.7) * r);
      } },
      { id: 'EYE', label: '球の見きわめを教わる', note: '野手全員の選球眼と判断力', run: (f) => {
        f.say([intro(f)]); f.say(['「[振らない勇気|追いこまれてからが打者の仕事]」。%oの[体験談|失敗談]に、野手陣が[ペンを走らせました|食い入るように聞きました]。', '[ボール球当てクイズ|{num}球連続の見送り練習]で大盛り上がり。[%aは全問正解|%oが一番間違えた]そうです。']);
        const r = teach(f, ['eye', 'judgment']); f.team(['eye', 'judgment'], 0.5 * r, f.men.filter(F), '野手');
      } },
      { id: 'NOCK', label: 'ノックを打ってもらう', note: '野手全員の捕球力と反応。疲れる', run: (f) => {
        f.say([intro(f)]); f.say(['%oのノックは[きわどい所|あと一歩の所]ばかり。「[捕れるぞ|前に出ろ]！」の声に、%aが[飛びつきました|食らいつきました]。', '[容赦のない|心のこもった]ノックが{yrs}十分。[%oの手にもまめ|グラウンドは全員泥だらけ]です。']);
        const r = teach(f, ['fielding', 'reaction']); f.team(['fielding', 'reaction'], 0.5 * r, f.men.filter(F), '野手'); f.tired(f.men.filter(F), 12, '野手');
      } },
    ], usual: 'BAT',
  },
  {
    id: 'OB_DONATE', title: '卒業生からの寄付', icon: '💌', art: 'ob-visit', group: 'OB_GIFT', again: true, w: 3, ob: 'ANY', stop: true,
    open: [
      '%Oから、[分厚い|きれいな字の|なつかしい字の]手紙と寄付が届きました。「[初めてのボーナス|ためたお金|野球で得たもの]の一部です。[後輩のために|ボールの足しに]使ってください」',
      '「[お世話になった|3年間を過ごした]部に、恩返しがしたくて」。%Oが[電話をくれ|封筒を手に訪ねてき]て、寄付をしてくれました。',
      '[同じ学年の仲間と集めた|こつこつためた]という寄付を、%Oが[代表で|照れくさそうに]渡してくれました。「[マネージャーにもよろしく|グラウンドはきれいに使えよ]」',
    ],
    run: (f) => {
      f.say([intro(f)]); f.say(['手紙の最後には「[{virtue}を大切に|{drill}をさぼるな|{food}をいっぱい食べろ]」とありました。', '[部室の壁に手紙をはり|全員でお礼の寄せ書きを送り]ました。[先輩の背中|部の伝統]は大きいものです。']);
      f.money(f.ob!.career === 'PRO' ? f.rng.int(15, 25) * 10_000 : f.ob!.career === 'COMPANY' ? f.rng.int(5, 10) * 10_000 : f.rng.int(2, 6) * 10_000); f.cond(f.men, 1);
    },
  },
  {
    id: 'OB_GOODS', title: '卒業生の差し入れ', icon: '📦', art: 'ob-visit', group: 'OB_GIFT', again: true, w: 1.2, ob: 'ANY', stop: true,
    open: ['[大きな箱|トラック便]が届きました。送り主は%O。中身は、[使わなくなった|ぴかぴかの|よく手入れされた][ボールとグラブ|ネット|バットと手袋]です。', '%Oが[車に積んで|台車で]、[練習用のボール|道具一式]を届けてくれました。「[まだまだ使えるぞ|うちで余ってたから]」'],
    run: (f) => { f.say([intro(f)]); f.say(['[さっそく|その日のうちに]、{drill}に使わせてもらいました。', '「[大事に使います|次の代にも残します]」と、部員が[声をそろえました|手紙を書きました]。']); f.boost(30, 1.15, 'OBの道具'); f.cond(f.men, 1); },
  },
];

export const VISITORS: readonly Happening[] = [LOTTERY, DRAW, ...GIFTS, ...OB];
