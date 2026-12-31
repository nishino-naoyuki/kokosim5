import type { Player } from '../../core/types';
import { campGains, startCamp } from '../camp';
import { CAMP_COURSES, CAMP_HARD, type CampCourse, type CampLoad } from '../campPlans';
import type { Choice, Fx, Happening } from './types';
import { ABILITY_LABELS } from '../../core/types';

/** 合宿の初めと終わり、合宿中の夜のできごと */
/** 合宿の返事。「BAT-HARD」のように、特別メニューときつさを合わせる。画面では2段に分けて選ぶ（ui/happeningFlow.ts） */
const plans: readonly Choice[] = (Object.keys(CAMP_COURSES) as CampCourse[]).flatMap((course) => (Object.keys(CAMP_HARD) as CampLoad[]).map((load): Choice => ({
  id: `${course}-${load}`, label: `${CAMP_COURSES[course].label}・${CAMP_HARD[load].label}`, note: CAMP_HARD[load].note,
  run: (f) => {
    if (!startCamp(f.s, f.date.month === 12 ? 'WINTER' : 'SUMMER', f.date, course, load)) return f.say(['日が足りず、合宿は見送りになりました。']);
    f.say([
      `[宿の前に整列|荷物をおろすとすぐに集合]。「[{yrs}倍うまくなって帰る|誰よりも声を出す|全員で最後まで]」と[主将|みんな]が宣言し、${CAMP_COURSES[course].label}の日々が始まりました。`,
      `[部屋割りで|まくらの場所で|食堂の席で]ひと騒ぎしたあと、[グラウンド|裏の広場]に集合。${CAMP_COURSES[course].label}の[特別メニュー|予定表]を見て、[ため息と|悲鳴と]笑いが起きました。`,
    ]);
  },
})));
const skip: Choice = { id: 'NONE', label: '合宿はしない', note: 'いつもの練習を続け、体を休める', run: (f) => { f.say(['今回は合宿をせず、[家でゆっくり|家族と過ごす時間に]。「[ちょっと残念|正直ほっとした]」という声が半分ずつです。', '[学校で|いつものグラウンドで]いつも通りに。[よく寝て、よく食べる|体を整える]のも大事な練習です。']); f.tired(f.men, -20); f.cond(f.men, 1); } };

const end = (f: Fx): void => {
  const c = f.s.camp;
  if (!c) return;
  f.art(c.kind === 'SUMMER' ? 'camp-summer' : 'camp-winter');
  const list = campGains(f.s, c);
  const avg = list.reduce((n, x) => n + x.total, 0) / Math.max(1, list.length);
  f.say(['[バスの中は全員が夢の中|帰りの荷物はどろだらけの洗濯物でいっぱい]。[最後のあいさつ|宿の人との別れ]では、[主将の声が少しふるえて|みんなが大きく手を振って]いました。', '「[また来年もおいで|いい顔になったね]」と宿の人。[{food}の味|朝の点呼]も、[もう懐かしい|忘れられない]ものになりました。']);
  for (const x of list.slice(0, 3)) f.up(x.player, x.key, 0.3);
  f.note(`合宿で伸びた能力の合計：1人平均 +${avg.toFixed(1)}`);
  if (list[0]) f.note(`いちばん伸びた部員：${list[0].player.name.family}（${ABILITY_LABELS[list[0].key]} +${list[0].gain.toFixed(1)} など）`);
  f.cond(f.men, 1);
  delete f.s.camp;
};

const up = (p: Player | undefined, f: Fx, key: 'guts' | 'stamina' | 'judgment' | 'reaction', n = 1.3): void => { if (p) f.up(p, key, n); };
const plansOf = [...plans, skip];

export const CAMP_NEWS: readonly Happening[] = [
  {
    id: 'CAMP_SUMMER', title: '夏の強化合宿', icon: '🏕️', art: 'camp-summer', group: 'FIXED', again: true,
    open: ['[山あい|海辺|高原]の合宿所に着きました。[セミの声|入道雲]と、[古い木の床のにおい|食堂のカレーのにおい]。新チームの[夏の|暑い]合宿が始まります。特別メニューを決めましょう。', '「[お世話になります|よろしくお願いします]！」。[{num}時間|トンネルを{num}つ]かけて、夏の合宿所へ。[川の音|風鈴の音]が聞こえます。[何を鍛えますか|どんな合宿にしますか]。', 'バスのまどから[雪をかぶった山|冬がれの田んぼ|小さな温泉街]が見えてきました。[歌声|寝息|{hobby}の話]に包まれて、[5日間|年内最後]の合宿が始まります。特別メニューを選びましょう。', '「[今年の{food}は大盛りだぞ|よく来たねえ|朝は5時に起こすからね]」。[宿の人|食堂のおばさん|まかないのおじさん]に迎えられ、冬の合宿が始まりました。[ひと冬で変わる|春に笑う]ための練習を決めましょう。'],
    choices: plansOf, usual: 'ALL-NORMAL',
  },
  {
    id: 'CAMP_WINTER', title: '冬の強化合宿', icon: '🏔️', art: 'camp-winter', group: 'FIXED', again: true,
    open: ['[白い息をはきながら|大きなかばんを背負って]、冬の合宿所に着きました。[ストーブ|いろり]の火と、[豚汁|おでん]のにおい。[春|夏]へ向けた体づくりです。特別メニューを決めましょう。', '年の瀬の合宿です。[朝は霜|空気がきんと冷えた]グラウンドと、[温かいお風呂|山盛りのごはん]が待っています。[何を鍛えますか|どんな合宿にしますか]。'],
    choices: plansOf, usual: 'ALL-NORMAL',
  },
  { id: 'CAMP_END', title: '合宿の終わり', icon: '🚌', art: 'camp-winter', group: 'CAMP_END', again: true, stop: true, open: ['[長いようで短い|あっという間の|笑いと汗の]合宿が終わり、[バス|電車]で学校へ帰ってきました。[校門の前|校庭]で、みんなが[大きくのび|深呼吸]をしています。', '合宿から戻りました。[日焼けした|引きしまった|少し大人びた]顔と、[重いかばん|どろだらけの靴|おみやげの{sweet}]。[家族が待つ|懐かしい]学校です。', '「[ただいま戻りました|帰ってきたぞ]！」。合宿帰りの部員たちが、[{food}|いつものベンチ|自分のふとん]を[恋しがって|夢に見て]いたと話しています。'], run: end },
  {
    id: 'CAMP_GHOST', title: '合宿所のこわい話', icon: '👻', art: 'camp-summer', group: 'CAMP_SUMMER', cast: 2,
    open: ['消灯のあと、%Aが[合宿所に伝わる|{num}年前の|3階のトイレの]こわい話を始めました。[その時、風で戸が|そこへ見回りの監督が]…%Bの悲鳴がひびきます。', '[肝だめし|夜の見回り]で、%Aが[白い影|光る目]を見たと大さわぎ。正体は[干したユニフォーム|{animal}の置物|寝ぼけた%B]でした。'],
    run: (f) => { f.say(['[その夜は全員が同じ部屋で|みんなで固まって]寝たそうです。', '翌朝は[寝不足の顔|笑い話]がずらりと並びました。']); up(f.who[0], f, 'guts'); f.cond(f.men, 1); },
  },
  {
    id: 'CAMP_BBQ', title: '夜のバーベキュー', icon: '🍖', art: 'camp-summer', group: 'CAMP_SUMMER', cast: 2,
    open: ['合宿の夜は[庭で|川原で]バーベキュー。%Aが[火起こし|肉を焼く係]、%Bが[味見係|うちわ係]です。{food}まで[網の上に|鉄板に]のりました。', '[カレー作り|飯ごう炊さん]に挑戦。%Aの[包丁さばき|火加減]は[プロ級|あやしい]、%Bの担当は[おかわり|皿洗い]でした。'],
    run: (f) => { f.say(['[同じ釜の飯|星空の下のごはん]は、ひと味違います。', '1年生と2年生の[壁|遠慮]が、[煙と一緒に|すっかり]消えました。']); f.cond(f.men, 2); f.tired(f.men, -6); },
  },
  {
    id: 'CAMP_DAWN', title: '夜明けのランニング', icon: '🌅', art: 'camp-summer', group: 'CAMP_SUMMER', cast: 2,
    open: ['[朝4時半|日の出前]に、%Aと%Bが[こっそり|2人で]走りに出ました。[山の上|海の向こう]から昇る朝日を見たそうです。', '点呼の前に[足音|汗だくの2人]。%Aと%Bが[湖を1周|山道を{num}キロ]走ってきたところでした。'],
    run: (f) => { f.say(['翌朝は、[{yrs}人|ほとんどの部員]が一緒に走りました。', '「[一番きつい時に走る|景色がごほうび]」が合言葉になりました。']); for (const p of f.who) up(p, f, 'stamina'); },
  },
  {
    id: 'CAMP_BATH', title: '合宿所の大浴場', icon: '♨️', art: 'camp-winter', group: 'CAMP_WINTER', cast: 2,
    open: ['[雪見|星見|ひのき]の大浴場で、%Aと%Bが[我慢くらべ|背中の流し合い]。[のぼせる寸前|{num}分]で引き分けです。', '筋肉痛の体に、[熱いお湯|薬草の湯]がしみます。%Aの[鼻歌|大きなため息]に、%Bが[合いの手|大笑い]。'],
    run: (f) => { f.say(['[疲れがとけて|体の芯まで温まって]いきました。', '[フルーツ牛乳|冷たい麦茶]で乾杯して、[早めに|ぐっすり]寝ました。']); f.tired(f.men, -14); f.cond(f.men, 1); },
  },
  {
    id: 'CAMP_PILLOW', title: 'まくら投げ', icon: '🛏️', art: 'camp-winter', group: 'CAMP_WINTER', cast: 2,
    open: ['[消灯の5分前|夜9時]、%Aの一投で[まくら投げ|大乱戦]が始まりました。%Bの[見事な{play}|制球力]が光ります。', '[2階の大部屋|ふとんの上]で、%Aと%Bの[投げ合い|にらみ合い]。まくら{num}個が[宙を舞い|廊下まで飛び]ました。'],
    run: (f) => { f.say(['[監督の足音で|ふすまの開く音で]、[全員が寝たふり|一瞬で静か]に。', '翌朝の[雑巾がけ|廊下の掃除]は、2人が[先頭|担当]です。']); up(f.who[0], f, 'reaction'); f.cond(f.men, 2); },
  },
  {
    id: 'CAMP_TALK', title: 'ストーブを囲んで', icon: '🔥', art: 'camp-winter', group: 'CAMP_WINTER', cast: 2,
    open: ['[ストーブ|いろり]を囲んで、夜の話し合い。%Aが「[秋に負けた理由|どうしたら勝てるか]」と切り出し、%Bが[正直に|涙ながらに]話しました。', '[みかんを食べながら|湯のみを手に]、%Aと%Bが[夏の目標|チームの約束]を語り合いました。気づけば[全員|みんな]の輪になっています。'],
    run: (f) => { f.say(['[言えなかったこと|本当の気持ち]が言えて、[心の距離|チーム]が近づきました。', '決まったのは「{virtue}で[負けない|支え合う]」という約束です。']); for (const p of f.who) up(p, f, 'judgment'); f.team('guts', 0.25); },
  },
];
