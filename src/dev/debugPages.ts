/** デバッグ用ポータル（/debug.html）に並べる、確認用のページと場面の一覧 */
import { NATIONS } from '../data/nations';
import { HAPPENINGS } from '../game/happenings/list';
import { GRAND_SHOWS, SHOW_NAMES, type ShowCut } from '../match/showcase';
import { CHEER_SCENES } from '../ui/cheerScenes';

export interface DebugPage { name: string; url: string; note?: string }
export interface DebugGroup { title: string; note?: string; pages: DebugPage[] }

const each = (list: Record<string, string>, url: (id: string) => string): DebugPage[] =>
  Object.entries(list).map(([id, name]) => ({ name, url: url(id) }));

const scenes = Object.entries(CHEER_SCENES);
/** 点の入る・入らないにかかわらず、球の行方で見たい場面 */
const PLAYS = ['homeOut', 'homeSafe', 'homeInfield', 'tagUpOut', 'double', 'triple', 'single', 'grounder', 'headOut', 'headSafe', 'fly', 'foul', 'foulC', 'foul1b', 'foul3b', 'foulOf', 'dp'];
/** 守備の追い方・飛びつき・はじき・それた返球 */
const DEFENSE = ['overhead', 'gap', 'runCatch', 'ofDive', 'ofMiss', 'ifDive', 'ifMiss', 'ifDeflect', 'homeWide'];

/** 日程の中で起きるできごと。それぞれ、起きた日のメイン画面から始まる */
const HAPPEN_PAGES: DebugPage[] = HAPPENINGS.filter((h) => h.group !== 'RIVAL').map((h) => ({ name: `${h.icon} ${h.title}`, url: `/?debug=happening&id=${h.id}`, note: h.choices ? '選ぶもの' : h.stop ? '止まるもの' : '小さなできごと' }));

const showName = (cuts: ShowCut[]): string => cuts.map((c) => SHOW_NAMES[c]).join('→');

export const DEBUG_GROUPS: DebugGroup[] = [
  {
    title: '合宿', note: 'メイン画面が合宿所になる。きつさは load=LIGHT・NORMAL・HARD、特別メニューは course=RUN・BAT・DEF・ALL',
    pages: [
      { name: '夏の合宿（2日目）', url: '/?debug=happening&camp=SUMMER' },
      { name: '冬の合宿（2日目）', url: '/?debug=happening&camp=WINTER&course=RUN&load=HARD' },
    ],
  },
  {
    title: '夏の甲子園の抽選会', note: '地方大会で優勝した次の、8月1日から。「進める」を押すと、抽選会の日になる',
    pages: [{ name: '抽選会に参加する', url: '/?debug=screen&date=2026-08-01&champ=1&bench=1#/main', note: 'マネージャーの知らせ → 参加 → ロード画面 → 映像' }],
  },
  {
    title: 'ライバル監督', note: '同じ年度に3度対戦した監督。seed= を変えると、性格と言葉が変わる',
    pages: [
      { name: '3度目の試合の前', url: '/?debug=rival&when=before' },
      { name: '試合のあと（勝ち）', url: '/?debug=rival&when=after' },
      { name: '試合のあと（負け）', url: '/?debug=rival&when=after&win=0' },
      { name: '正月のあいさつ', url: '/?debug=rival&when=newyear' },
      { name: '正月のあいさつ（打者を見てもらった結果）', url: '/?debug=rival&when=newyear&choice=BAT' },
    ],
  },
  {
    title: 'できごと', note: 'seed= を変えると、出る部員と言葉が変わる。choice= を付けると、選んだあとの結果から見られる',
    pages: [...HAPPEN_PAGES, { name: '小さなできごとのまとめ', url: '/?debug=happening&id=TIRE,STARS,YAKIIMO' }],
  },
  {
    title: '特性・球種・リード', note: '/?debug= のページには、traits=記号,記号・lead=数・sharp=数・control=数 を足せる（自校の部員だけ）',
    pages: [
      { name: '数字で比べる', url: '/trait-lab.html', note: '特性・キレ・リードを変えて、試合と同じ計算で打席をくり返す' },
      { name: 'リード90の捕手', url: '/trait-lab.html?lead=90&n=6000', note: '球種の割合と被打率' },
      { name: 'リード20の捕手', url: '/trait-lab.html?lead=20&n=6000' },
      { name: 'キレ85の投手', url: '/trait-lab.html?sharp=85' },
      { name: 'プルヒッター', url: '/trait-lab.html?bat=PULL', note: '引っ張りの割合' },
      { name: '重い球', url: '/trait-lab.html?pit=HEAVY', note: '打球の速さ' },
      { name: '立ち上がり×', url: '/trait-lab.html?pit=OPENING_DOWN&scene=FRESH' },
      { name: '選手一覧（全部の特性）', url: '/?debug=screen&traits=ALL#/players', note: 'パネルを押すと説明' },
      { name: '遊び方：始めの問いかけ', url: '/?debug=screen&tut=ASK', note: '「はじめから」で始めた直後に、マネージャーが聞く' },
      { name: '遊び方：最初から', url: '/?debug=screen&tut=ALL', note: 'tut=YEAR などでその章、page= でページ' },
      { name: '練習指示（みがく球種・配球）', url: '/?debug=screen&sharp=66&control=62#/training', note: '「⚾ 球種」のタブ' },
      { name: '練習試合（自校の投手が全員、ピンチ×・重い球）', url: '/?debug=match&traits=JAM_DOWN,HEAVY' },
      { name: '練習試合（リード90・キレ85）', url: '/?debug=match&lead=90&sharp=85' },
    ],
  },
  {
    title: '打球・投球のテスト', note: '数値を入れて、試合と同じ計算で1球を試す',
    pages: [
      { name: '打球', url: '/ball-lab.html?mode=bat', note: '初速・方向・仰角' },
      { name: '投球', url: '/ball-lab.html?mode=pitch', note: '投げ方・左右・球種・能力' },
    ],
  },
  {
    title: '判定の文字（実際の投球・打球から）', note: '1球投げて、その判定になった瞬間に文字が出る',
    pages: each({
      'want=strike': 'ストライク（見逃し）', 'want=ball': 'ボール', 'strikes=2&want=kSwing': '三振（空振り）', 'strikes=2&want=kLook': '三振（見逃し）',
      'want=out': 'アウト（内野ゴロ）', 'want=fly': 'アウト（外野フライ）', 'want=liner': 'アウト（ライナー）', 'tactic=STEAL&bases=1&want=caught': 'アウト（盗塁失敗）',
      'want=infieldHit': 'セーフ（内野安打）', 'tactic=STEAL&bases=1&want=stolen': 'セーフ（盗塁成功）',
      'want=miss': '空振り', 'want=foul': 'ファウル', 'balls=3&want=walk': 'フォアボール', 'want=hbp': 'デッドボール',
    }, (id) => `/?debug=test-tactic&${id}`),
  },
  {
    title: 'ホームランの文字（実際の打球から）', note: '打って、スタンドに入った瞬間に文字が出る',
    pages: each({
      'bases=&lead=1': 'ソロ', 'bases=1&lead=1': 'ツーラン', 'bases=12&lead=1': 'スリーラン', 'bases=123&lead=1': '満塁',
      'bases=&lead=-1': '同点ソロ', 'bases=1&lead=-2': '同点ツーラン', 'bases=12&lead=-3': '同点スリーラン', 'bases=123&lead=-4': '同点満塁',
      'bases=&lead=0&walkoff=1': 'サヨナラソロ', 'bases=1&lead=-1&walkoff=1': 'サヨナラツーラン', 'bases=12&lead=-1&walkoff=1': 'サヨナラスリーラン', 'bases=123&lead=-3&walkoff=1': 'サヨナラ満塁',
      'bases=1&lead=-1': '逆転ツーラン', 'bases=12&lead=-2': '逆転スリーラン', 'bases=123&lead=-3': '逆転満塁',
    }, (id) => `/?debug=test-tactic&want=homer&${id}`),
  },
  {
    title: '打球の音（実際の打球から）', note: '会心の打球は「カツッ」の0.18秒後にスタンドがどよめく。音が出ないときは、画面を1回押してから開き直す',
    pages: each({
      'want=justOut': '会心の打球（好捕される）', 'want=justHit': '会心の打球（ヒット）', 'want=homer&bases=1&lead=-1': '会心の打球 → 本塁打の大歓声',
      'want=normalHit': '普通の打球', 'tactic=BUNT&bases=1&want=sac': 'バント', 'want=miss': '空振り', 'want=justOut&practice=1': '練習試合の会心の打球（どよめきなし）',
    }, (id) => `/?debug=test-tactic&${id}&sound=1`),
  },
  {
    title: '緊迫の場面', note: '投球の前に入る寄り',
    pages: [
      { name: '通しで見る', url: '/tv-view.html?play=homeSafe&tense=PITCHER,BATTER,RUNNER,PRAY_DEFENSE,PITCHER_BACK,PRAY_ATTACK' },
      ...each({ PITCHER: '投手の顔', BATTER: '打者の顔', RUNNER: '走者の顔', PITCHER_BACK: '投手の背中', PRAY_ATTACK: '祈る生徒（攻める側）', PRAY_DEFENSE: '祈る生徒（守る側）' },
        (id) => `/tv-view.html?play=homeSafe&tense=${id}`),
    ],
  },
  {
    title: '打球の場面（TV中継）', note: 'バックホーム・長打・ゴロなど',
    pages: PLAYS.map((id) => ({ name: CHEER_SCENES[id].name, url: `/tv-view.html?play=${id}` })),
  },
  {
    title: '守備の場面（TV中継）', note: '頭上を越す打球、飛びつき、はじき、それた返球',
    pages: DEFENSE.map((id) => ({ name: CHEER_SCENES[id].name, url: `/tv-view.html?play=${id}` })),
  },
  {
    title: '得点・失策などの場面（TV中継）', note: '生還の喜び、暴投、ファンブルなど',
    pages: scenes.filter(([id]) => !PLAYS.includes(id) && !DEFENSE.includes(id)).map(([id, c]) => ({ name: c.name, url: `/tv-view.html?play=${id}` })),
  },
  {
    title: '緊迫の場面（試合画面）', note: '左右に割る画・ネット裏・内野手・ベンチ・応援団。打席ごとに見せ方が変わる',
    pages: [
      { name: '通しで見る', url: '/?debug=test-tension&cuts=WIDE,FIELDERS,DUEL,BENCH_ATTACK,BENCH_DEFENSE,CHANT_ATTACK,CHANT_DEFENSE' },
      ...each({ DUEL: '左右に割って投手と打者', WIDE: 'ネット裏からの全景', FIELDERS: '待ち構える内野手', BENCH_ATTACK: '見守るベンチ（攻める側）', BENCH_DEFENSE: '見守るベンチ（守る側）', CHANT_ATTACK: 'ハチマキの応援団', CHANT_DEFENSE: 'メガホンの生徒' }, (id) => `/?debug=test-tension&cuts=${id}`),
    ],
  },
  {
    title: '得点のあとの見せ方', note: '全国大会は6通りを順に、地方大会はもとからある喜びの場面だけ',
    pages: [
      ...GRAND_SHOWS.SCORE.map((cuts, i) => ({ name: `その${i + 1}：${showName(cuts)}`, url: `/?debug=test-show&event=SCORE&nth=${i}` })),
      { name: '逆転打から続けて見る', url: '/?debug=test-cheer&scene=hit' },
      { name: '逆転打（地方大会）', url: '/?debug=test-cheer&scene=hit&local=1' },
    ],
  },
  {
    title: '本塁打のあとの見せ方', note: '全国大会は5通りを順に、地方大会はもとからある場面だけ',
    pages: [
      ...GRAND_SHOWS.HOMERUN.map((cuts, i) => ({ name: `その${i + 1}：${showName(cuts)}`, url: `/?debug=test-show&event=HOMERUN&nth=${i}` })),
      { name: '本塁打から続けて見る', url: '/?debug=test-cheer&scene=hr' },
      { name: '本塁打（地方大会）', url: '/?debug=test-cheer&scene=hr&local=1' },
    ],
  },
  {
    title: '本塁タッチアウトのあとの見せ方', note: '判定が出たあとに映す。全国大会は4通り、地方大会は捕手のおたけびだけ',
    pages: [
      ...GRAND_SHOWS.TAG_OUT.map((cuts, i) => ({ name: `その${i + 1}：${showName(cuts)}`, url: `/?debug=test-show&event=TAG_OUT&nth=${i}` })),
      { name: '返球から続けて見る', url: '/?debug=test-cheer&scene=homeOut' },
      { name: '返球から（地方大会）', url: '/?debug=test-cheer&scene=homeOut&local=1' },
    ],
  },
  {
    title: '優勝のあとの見せ方',
    pages: GRAND_SHOWS.VICTORY.map((cuts, i) => ({ name: `その${i + 1}：${showName(cuts)}`, url: `/?debug=test-show&event=VICTORY&nth=${i}` })),
  },
  {
    title: '試合終了',
    pages: [
      { name: '整列・礼・握手（ふつうの試合）', url: '/?debug=test-closing&kind=normal', note: '下に大きな結果。lose=1 で自校が負けた試合、innings=10 で延長' },
      { name: '整列・礼・握手（サヨナラ）', url: '/?debug=test-closing&kind=walkoff', note: '喜ぶ勝者と、うずくまる投手から' },
      { name: '整列・礼・握手（決勝）', url: '/?debug=test-closing&kind=final' },
      { name: 'ハイタッチから整列まで続けて', url: '/?debug=test-game-set&kind=touch&flow=1' },
      { name: '優勝から整列まで続けて', url: '/?debug=test-game-set&kind=final&flow=1' },
      { name: 'ハイタッチ', url: '/tv-view.html?end=touch', note: 'ふつうの試合' },
      { name: 'マウンドに集まる', url: '/tv-view.html?end=gather', note: '決勝' },
      { name: 'ハイタッチ（試合画面）', url: '/?debug=test-game-set&kind=touch', note: '点の表示つき' },
      { name: '練習試合の見せ方（緊迫の寄り・背番号・試合後の場面なし）', url: '/?debug=match&practice=1' },
      { name: '自校が先攻の試合（開始の場面から）', url: '/?debug=opening&first=1' },
      { name: '初優勝（試合画面）', url: '/?debug=test-game-set&kind=final' },
      { name: '3年ぶり3回目の優勝', url: '/?debug=test-game-set&kind=final&wins=2018,2027&year=2030' },
      { name: '2連覇（2年連続2回目の優勝）', url: '/?debug=test-game-set&kind=final&wins=2029&year=2030' },
      { name: '春夏連覇', url: '/?debug=test-game-set&kind=final&other=2030&year=2030', note: 'other はもう一方の甲陽園で優勝した年' },
      { name: '夏春連覇', url: '/?debug=test-game-set&kind=final&cup=SENBATSU&other=2029&year=2030' },
      { name: '3大会連続優勝', url: '/?debug=test-game-set&kind=final&wins=2029&other=2030&year=2030' },
      { name: 'サヨナラの後（得点板）', url: '/?debug=test-game-set&kind=walkoff' },
    ],
  },
  {
    title: '球審の動き',
    pages: each({ STRIKE: 'ふつうのストライク', STRIKE_MANJI: '卍', STRIKE_PUNCH: '正拳突き', STRIKE_BOW: '弓引き' },
      (id) => `/?debug=trigger-demo&pitch=FOUR_SEAM&hit=false&umpire=${id}`),
  },
  {
    title: '三振のあと', note: '打者と投手のしぐさ',
    pages: each({
      'SKY&called=1&pitcher=SMALL': '見逃し：天を仰ぐ・小さく拳', 'SLUMP&pitcher=BIG': '空振り：うなだれる・大きくガッツポーズ', REGRET: '空振り：残念がる（投手は動かない）', 'BUCKLE&pitcher=SMALL': '低めの変化球：腰砕け・小さく拳',
      'NOD&called=1': '見逃し：うなずく', LEAVE: 'すぐに歩いて帰る', DASH: 'すぐに走って帰る', TAP: 'バットで頭をコツン', STARE: 'バットを見つめる', 'BRIM&called=1': '見逃し：つばを深く下げる', PRACTICE: 'その場で振って確かめる', THIGH: '太ももをたたく',
    }, (id) => `/?debug=test-strikeout&batter=${id}`),
  },
  {
    title: '捕球', note: 'ミットに収まるところ',
    pages: [
      ...each({ SLIDER: 'スライダー', CURVE: 'カーブ', FORK: 'フォーク' }, (id) => `/?debug=trigger-demo&pitch=${id}&hit=false&umpire=STRIKE`),
      ...each({ 'x=0.1&z=0.75': '直球（真ん中寄り）', 'x=0.35&z=0.35': '直球（低く外へ）', 'x=-0.2&z=1.15': '直球（高め）' }, (id) => `/?debug=test-strikeout&batter=REGRET&called=1&${id}`),
    ],
  },
  {
    title: '客の入り', note: '練習試合を、客の入りを決めて始める',
    pages: [
      { name: '県予選の1回戦（3%）', url: '/?debug=match&crowd=0.03&name=北九州' },
      { name: '県予選の決勝（80%）', url: '/?debug=match&crowd=0.8&name=北九州' },
      { name: '夏の甲陽園1回戦（50%）', url: '/?debug=match&crowd=0.5' },
      { name: '夏の甲陽園1回戦・S同士（65%）', url: '/?debug=match&crowd=0.65' },
      { name: '夏の甲陽園の決勝（満員）', url: '/?debug=match&crowd=1' },
    ],
  },
  {
    title: '試合の中断と再開', note: 'タイムの「保存して中断」でタイトルへ戻り、「つづきから」で再開する。開いたまま読み込み直しても、続きから始められる',
    pages: [
      { name: 'タイトルの「つづきから」でたずねる', url: '/?debug=suspend&title=1', note: '「はい」で試合の途中から、「いいえ」で試合前から' },
      { name: '練習試合を中断した所から', url: '/?debug=suspend' },
      { name: '公式戦を中断した所から', url: '/?debug=suspend&official=1' },
      { name: '練習試合の中断を作り直す', url: '/?debug=suspend&reset=1' },
      { name: '公式戦の中断を作り直す', url: '/?debug=suspend&official=1&reset=1' },
      { name: '中断データが壊れているとき', url: '/?debug=suspend&broken=1', note: '知らせを出し、その試合だけを捨てる' },
      { name: '中断データの版が古いとき', url: '/?debug=suspend&old=1' },
      { name: '録画（練習試合を2本）', url: '/?debug=video', note: '記録室の「録画」から。本当の録画は変わらない' },
      { name: '録画（公式戦を1本）', url: '/?debug=video&official=1&count=1', note: '整列・礼から始まる' },
      { name: '録画がいっぱい（5本）', url: '/?debug=video&count=5' },
    ],
  },
  {
    title: '文字だけを見る', note: '投球画面の上に、文字だけを出す',
    pages: [
      ...each({ STRIKEOUT: '三振', WALK: '四球', DEADBALL: '死球', STRIKE: 'ストライク', BALL: 'ボール', FOUL: 'ファウル', OUT: 'アウト', SAFE: 'セーフ' }, (id) => `/?debug=test-callout&kind=${id}`),
      ...each({ 'runs=1': 'ソロホームラン', 'runs=3&lead=-1': '逆転スリーランホームラン', 'runs=4': '満塁ホームラン' }, (id) => `/?debug=test-callout&kind=HOMERUN&${id}`),
      { name: '得点の帯（画面の下）', url: '/?debug=test-big-score' },
    ],
  },
  {
    title: '球種・打球（試合画面）',
    pages: [
      ...each({ FOUR_SEAM: 'ストレート 146km/h', SLIDER: 'スライダー 134km/h', CURVE: 'カーブ 116km/h', FORK: 'フォーク 130km/h' }, (id) => `/?debug=trigger-demo&pitch=${id}&hit=false`),
      { name: '単打', url: '/?debug=trigger-demo&pitch=FOUR_SEAM&hit=true' },
      ...each({
        'trigger-demo-foul': 'ファウル', 'trigger-demo-foul-back': '後ろへのファウル（網）', 'trigger-demo-groundout': 'ゴロで一塁アウト',
        'trigger-demo-double': '左中間の二塁打', 'trigger-demo-double-right': '右中間の二塁打', 'trigger-demo-dp': '併殺打', 'trigger-demo-final-out': '最後のアウト',
      }, (id) => `/?debug=${id}`),
      { name: 'ハーフスイング（止めた）', url: '/?debug=trigger-demo-check-swing&swung=0' },
      { name: 'ハーフスイング（右打者・一塁塁審・振っていない）', url: '/?debug=trigger-demo-check-swing&swung=0&ask=1' },
      { name: 'ハーフスイング（右打者・一塁塁審・振った）', url: '/?debug=trigger-demo-check-swing&swung=1&ask=1' },
      { name: 'ハーフスイング（左打者・三塁塁審・振っていない）', url: '/?debug=trigger-demo-check-swing&swung=0&ask=1&side=L' },
      { name: 'ハーフスイング（左打者・三塁塁審・振った）', url: '/?debug=trigger-demo-check-swing&swung=1&ask=1&side=L' },
      { name: 'ハーフスイングで三振（試合の計算から）', url: '/?debug=test-tactic&want=appeal&swung=1&strikes=2' },
      { name: 'ハーフスイングを止めて四球（試合の計算から）', url: '/?debug=test-tactic&want=appeal&swung=0&balls=3&side=L' },
      { name: 'エンタイトル二塁打', url: '/?debug=test-tactic&bases=1&want=ground', note: '弾んでフェンスを越える打球' },
      { name: '打球の数値を決めて打つ', url: '/?debug=panel&tab=PHYSICS_LAB', note: '速度・角度・方向' },
    ],
  },
  {
    title: '攻撃の作戦（試合画面）', note: '結果を決めて再生する',
    pages: each({
      'BUNT&bases=1&want=sac': '送りバント成功', 'BUNT&bases=1&want=lead': '送りバント失敗（二塁アウト）', 'BUNT&bases=1&want=foul': 'バントのファウル', 'BUNT&bases=1&want=miss': 'バントの空振り',
      'SQUEEZE&bases=3&want=run': 'スクイズ成功', 'SQUEEZE&bases=3&want=skip': 'スクイズ失敗（空振り・飛び出してタッチアウト）', 'SQUEEZE&bases=3&want=home': 'スクイズ失敗（本塁アウト）', 'SQUEEZE&bases=3&want=double': 'スクイズ失敗（小フライで併殺）',
      'SAFETY_SQUEEZE&bases=3&want=run': 'セーフティスクイズ成功', 'SAFETY_SQUEEZE&bases=3&want=hold': 'セーフティスクイズ（三塁走者は自重）', 'SAFETY_BUNT&bases=&want=hit': 'セーフティバント成功',
      'HIT_AND_RUN&bases=1&want=hit': 'エンドランでヒット', 'HIT_AND_RUN&bases=1&want=caught': 'エンドランの空振り（二塁アウト）',
      'NORMAL&third=GAMBLE&bases=3&want=run': 'ギャンブルスタートで生還', 'NORMAL&third=GAMBLE&bases=3&want=double': 'ギャンブルスタートでライナー併殺', 'NORMAL&third=GROUND_GO&bases=3&want=home': 'ゴロゴーで本塁アウト',
    }, (id) => `/?debug=test-tactic&tactic=${id}`),
  },
  {
    title: 'チェンジ', note: '三つめのアウトから、回の間の得点板まで',
    pages: [{ name: '内野ゴロでチェンジ', url: '/?debug=test-tactic&outs=2&want=out' }],
  },
  {
    title: '延長・投手の交代', note: '自動で進む',
    pages: [
      { name: '9回裏同点から、タイブレークへ', url: '/?debug=test-tactic&inning=9&outs=2&want=out' },
      { name: '投手に代打を出したあと、次の投手を選ぶ', url: '/?debug=test-tactic&pinch=1&outs=2&want=out' },
    ],
  },
  {
    title: '秋の大会', note: '記録室のトーナメント表',
    pages: [
      ...['北海道', '東北', '関東', '東京', '東海', '北信越', '近畿', '中国', '四国', '九州'].map((a) => ({ name: `秋季${a}大会`, url: `/?debug=screen&date=2026-11-28&tour=AUTUMN_AREA&area=${encodeURIComponent(a)}#/records` })),
      { name: '明治神宮大会', url: '/?debug=screen&date=2026-11-28&tour=JINGU#/records' },
      { name: '背番号の付いたオーダー画面', url: '/?debug=screen&date=2026-07-14&bench=1#/order' },
      { name: '公式戦の日の試合画面', url: '/?debug=screen&date=2026-07-15&bench=1#/match' },
      { name: '大会の期間中の試合画面（練習試合なし）', url: '/?debug=screen&date=2026-07-14#/match' },
    ],
  },
  {
    title: '大会ガイド', note: 'どの大会も、組み合わせが決まったあとの日から開く。上の選択で、ほかの県や大会にも切り替えられる',
    pages: each({
      '2026-05-02&guide=SPRING': '春季県大会（自校の県）', '2026-05-25&guide=SPRING_AREA': '春季地区大会',
      '2026-07-14&guide=SUMMER': '夏の県大会（自校の県）', '2026-07-14&guide=SUMMER&area=大阪府&page=BLOCK': '夏の県大会（大阪・ブロックごとの展望）', '2026-07-14&guide=SUMMER&area=佐賀県&page=MEN': '夏の県大会（佐賀・注目選手）',
      '2026-08-02&guide=KOSHIEN': '夏の甲陽園（全体展望）', '2026-08-02&guide=KOSHIEN&page=BIG': '夏の甲陽園（特集 投手BIG3）', '2027-08-02&seed=l&guide=KOSHIEN&page=BIG': '夏の甲陽園（特集 BIG4）', '2026-08-02&guide=KOSHIEN&page=BLOCK': '夏の甲陽園（ブロックごとの展望）', '2026-08-02&guide=KOSHIEN&page=MEN': '夏の甲陽園（注目選手）', '2026-08-02&guide=KOSHIEN&page=SCHOOLS': '夏の甲陽園（各校紹介）',
      '2026-10-10&guide=AUTUMN&area=千葉県&stage=PRE': '秋季県大会の予選（千葉）', '2026-10-10&guide=AUTUMN&area=千葉県&stage=MAIN': '秋季県大会（千葉）', '2026-11-05&guide=AUTUMN_AREA&area=九州': '秋季地区大会（九州）',
      '2026-11-28&guide=JINGU': '明治神宮大会（全体展望）', '2026-11-28&guide=JINGU&page=BLOCK': '明治神宮大会（ブロックごとの展望）', '2026-11-28&guide=JINGU&page=MEN': '明治神宮大会（注目選手）',
      '2027-03-20&guide=SENBATSU': '春のセンバツ（全体展望）', '2027-03-20&guide=SENBATSU&page=BLOCK': '春のセンバツ（ブロックごとの展望）', '2027-03-20&guide=SENBATSU&page=MEN': '春のセンバツ（注目選手）', '2027-03-20&guide=SENBATSU&page=SCHOOLS': '春のセンバツ（各校紹介）',
      '2026-09-10&guide=SENBATSU': '公開前の表示（ほかに読める記事がある）', '2026-04-10&guide=SPRING': '公開前の表示（まだ1つも記事がない）',
    }, (id) => `/?debug=screen&date=${id.replace(/area=([^&]+)/, (_, a: string) => `area=${encodeURIComponent(a)}`)}#/records`),
  },
  {
    title: '伝令', note: '全国大会は守備5通り・攻撃3通りを順に、地方大会はいつもの1通り',
    pages: each({ 'DEFENSE&style=SALUTE': '守備：敬礼', 'DEFENSE&style=LAUGH': '守備：みんなで笑う', 'DEFENSE&style=SHOULDERS': '守備：肩を組む', 'DEFENSE&style=SWEAT': '守備：汗をぬぐう投手', 'OFFENSE&style=CLAP': '攻撃：手を合わせる', 'OFFENSE&style=FIST': '攻撃：拳で気合いを入れる', OFFENSE: '攻撃の伝令（打者のところへ）', DEFENSE: '守備の伝令（マウンドへ）', 'OFFENSE&foe=1': '相手校の攻撃の伝令', 'DEFENSE&foe=1': '相手校の守備の伝令' }, (id) => `/?debug=test-messenger&kind=${id}`),
  },
  {
    title: '選手交代', note: 'ベンチから出て入れ替わる場面と、札',
    pages: [
      ...each({ PITCHER: '投手交代', PINCH_HIT: '代打', 'PINCH_RUN&base=b1': '代走（一塁）', 'PINCH_RUN&base=b2': '代走（二塁）', 'FIELD&pos=CF': '守備交代（中堅）', 'FIELD&pos=C': '守備交代（捕手）', 'SWAP&pos=SS': '守備位置の入れ替え（遊撃と左翼）' }, (id) => `/?debug=test-change&kind=${id}`),
      { name: '相手校の投手交代', url: '/?debug=test-change&kind=PITCHER&team=foe' },
    ],
  },
  {
    title: '守備の位置取り',
    pages: each({ NORMAL: '定位置', FORWARD: '前進守備', DOUBLE_PLAY: '併殺', DEEP_OUTFIELD: '長打警戒', SHALLOW_OUTFIELD: '外野前進', BUNT_DEFENSE: 'バント警戒' }, (id) => `/?debug=set-shift&val=${id}`),
  },
  {
    title: '試合を通しで見る', note: '練習試合を始める。セーブは変わらない',
    pages: [
      { name: '投球画面から', url: '/?debug=match' },
      { name: '開始の場面から', url: '/?debug=opening', note: '球場の紹介・整列' },
      { name: '開始の場面から（練習試合）', url: '/?debug=opening&practice=1', note: '球場の紹介だけで、整列はしない' },
      { name: '球場ビューの「試合をする」', url: '/?debug=friendly&name=ドジャー#/match', note: '両校のオーダーから。選手は毎回ちがう' },
      { name: '投手能力で9回を試す', url: '/?debug=panel&tab=SIMULATION', note: '球速・成績の試算' },
    ],
  },
  {
    title: '日本代表：アジア大会・世界大会', note: '大会の形式と、監督の依頼から結果まで。セーブは変わらない',
    pages: [
      { name: '監督の依頼', url: '/?debug=national&stage=OFFER' },
      { name: '代表20人の選考', url: '/?debug=national&stage=PICK' },
      { name: '監督の名声度', url: '/?debug=national&records=1&cpu=1&fame=1&year=2026&day=8-31', note: '記録室。夏8強の監督の順位と、点の表' },
      ...(['2026', '2027'] as const).flatMap((year) => {
        const [cup, mid, end] = year === '2026' ? ['アジア大会', '8-31', '9-2'] : ['世界大会', '9-1', '9-4'];
        const at = (rest: string) => `/?debug=national&year=${year}&${rest}`;
        return [
          { name: `${cup}の決まり`, url: at('tab=RULES') },
          { name: `${cup}の日程（開幕前）`, url: at('tab=GAMES') },
          { name: `${cup}の途中（今日は試合）`, url: at(`day=${mid}&tab=TABLE`), note: '順位表。「試合へ」で戦える' },
          { name: `${cup}の結果`, url: at(`day=${end}&tab=TABLE&cpu=1`), note: '別の監督の年。最終順位まで' },
        ];
      }),
    ],
  },
  {
    title: '外国の代表との練習試合', note: '自動で選んだ日本代表で、試合を通しで行う',
    pages: NATIONS.filter((n) => n.code !== 'JPN').map((n) => ({ name: n.name, url: `/?debug=nation&code=${n.code}`, note: n.edge > 0 ? '日本より強い' : n.edge > -1 ? '日本と互角' : n.edge > -5 ? '日本よりやや弱い' : '日本より弱い' })),
  },
  {
    title: 'フォーム',
    pages: [
      { name: '投球フォームを見る', url: '/form-check.html#pitching' },
      { name: '打撃フォームを見る', url: '/form-check.html#batting' },
      { name: '走塁フォームを見る', url: '/form-check.html#running' },
      { name: '投球フォームの編集', url: '/pitch-form-editor.html' },
      { name: '打撃フォームの編集', url: '/batting-form-editor.html' },
      { name: '走塁フォームの編集', url: '/runner-form-editor.html' },
      { name: '投手の姿勢・ユニフォーム', url: '/?debug=panel&tab=FORM_EDITOR', note: '試合画面の上で調整' },
      { name: '打者の姿勢', url: '/?debug=panel&tab=BATTER_EDITOR', note: '試合画面の上で調整' },
      { name: '演出のボタン一覧', url: '/?debug=panel&tab=EFFECTS_TEST', note: '試合画面の「開発用」と同じ' },
    ],
  },
  {
    title: '球場', note: '全球場を選んで見て回れる',
    pages: each({
      阪神甲子園球場: '甲陽園', 明治神宮: '神宮', 東京ドーム: '東京ドーム', マツダ: 'マツダスタジアム', ZOZO: 'ZOZOマリン', モエレ: 'モエレ沼', ビッグN: '長崎ビッグN',
    }, (id) => `/stadium-view.html?name=${encodeURIComponent(id)}`),
  },
  {
    title: '式典',
    pages: [
      ...each({ draw: '抽選会', opening: '開会式', number: '背番号渡し' }, (id) => `/ceremony-view.html?scene=${id}`),
      ...each({ SHOULDER: '肩を組む', CLAP: '手拍子', CAPS: '帽子を中央へ', GROUND: '低く構える' }, (id) => `/ceremony-view.html?scene=huddle&pattern=${id}`).map((p) => ({ ...p, name: `試合前の円陣（${p.name}）` })),
      { name: '校歌（予選で勝ったあと）', url: '/ceremony-view.html?scene=anthem', note: '見本の校歌を合成してから流す' },
      { name: '校歌（決勝で勝ったあと・泣く選手あり）', url: '/ceremony-view.html?scene=anthem&final=1' },
      { name: '校歌のあと、アルプスへ走る（甲子園で優勝）', url: '/ceremony-view.html?scene=anthem&final=1&alps=1', note: 'alps=1 で一塁側、alps=3 で三塁側。&cut=6 から走り出す' },
      { name: '公式戦の途中から校歌まで通しで', url: '/?debug=suspend&official=1&reset=1&anthem=1&school=0&pitches=90', note: '「つづきから」で試合へ。勝つと校歌が流れる' },
      { name: 'ヒーローインタビュー（打者）', url: '/ceremony-view.html?scene=interview' },
      { name: 'ヒーローインタビュー（投手）', url: '/ceremony-view.html?scene=interview&hero=pit' },
      { name: '優勝インタビュー（決勝・屋外）', url: '/ceremony-view.html?scene=interview&final=1' },
      { name: '連覇の優勝インタビュー', url: '/ceremony-view.html?scene=interview&final=1&feat=春夏連覇', note: 'feat=2連覇 など' },
      { name: '優勝した甲陽園の閉会式（夏）', url: '/ceremony-view.html?scene=closing', note: '優勝旗・優勝盾・メダルの授与から、両校がまざった記念写真まで。foe=県名 で相手校' },
      { name: '優勝した甲陽園の閉会式（春）', url: '/ceremony-view.html?scene=closing&cup=SENBATSU' },
      ...each({ LOT: '1位・くじ引き', TOP: '1位・単独', MID: '2位より下', FARM: '育成', THREE: '3人', MISS: '指名なし', NONE: '志望届なし' }, (id) => `/ceremony-view.html?scene=draft&pick=${id}`).map((p) => ({ ...p, name: `ドラフト会議（${p.name}）` })),
      { name: 'ドラフト指名の記者会見（1人）', url: '/ceremony-view.html?scene=draftpress' },
      { name: 'ドラフト指名の記者会見（3人）', url: '/ceremony-view.html?scene=draftpress&pick=THREE' },
      { name: '甲陽園の砂を集める', url: '/ceremony-view.html?scene=sand' },
      { name: '日本代表の監督の記者会見', url: '/ceremony-view.html?scene=press', note: 'あいさつ・20人の読み上げ・質問・礼。face=文字 で監督の顔が変わる' },
      { name: 'ロード画面の犬（現れるたびに替わる）', url: '/ceremony-view.html?scene=loading' },
      { name: 'ロード画面の犬（走る）', url: '/ceremony-view.html?scene=loading&walk=run' },
      { name: 'ロード画面の犬（コケる）', url: '/ceremony-view.html?scene=loading&walk=tumble' },
      { name: 'ロード画面の犬（休む）', url: '/ceremony-view.html?scene=loading&walk=rest' },
      { name: 'ロード画面の犬（ジャンプ）', url: '/ceremony-view.html?scene=loading&walk=jump' },
      { name: '3年生の引退式', url: '/ceremony-view.html?scene=retire' },
      { name: '3年生の引退式（マネージャーもいっしょに引退）', url: '/ceremony-view.html?scene=retire&manager=1' },
      { name: '入学式（新入生の紹介）', url: '/ceremony-view.html?scene=freshmen' },
      { name: '開会式（自校が選手宣誓）', url: '/ceremony-view.html?scene=opening&own=1' },
    ],
  },
  {
    title: '顔',
    pages: [
      { name: '選手の顔ジェネレータ', url: '/face-generator.html' },
      { name: 'マネージャーの顔ジェネレータ', url: '/manager-generator.html' },
      { name: '監督の顔（いろいろな顔を並べる）', url: '/coach-view.html', note: '#list=hair などで、1つの部品の全種類を並べる' },
      { name: '監督の顔（絵と3Dを並べる）', url: '/coach-view.html#solid=1&n=8', note: '絵・3Dの正面・斜め・後ろ。side=1 で真横、cap=1 で帽子、far=1 で胸まで' },
    ],
  },
  {
    title: '監督', note: '名声度の点は見本（大会は計算しない）。セーブは変わらない',
    pages: [
      { name: '名声度のランキング', url: '/?debug=coach' },
      { name: '4月1日の交代のお知らせ（1人）', url: '/?debug=coach&news=1' },
      { name: '4月1日の交代のお知らせ（5人まで）', url: '/?debug=coach&news=5' },
    ],
  },
  {
    title: 'ゲームの各画面', note: '作りたてのチームで開く。セーブは変わらない',
    pages: each({
      title: 'タイトル', coach: '監督の名前と顔（はじめから）', profile: '監督の名前と顔を変える', setup: '高校を選ぶ', entrance: '入部式', main: 'メイン', players: '選手一覧', training: '練習指示', order: 'オーダー',
      facility: '部費・設備', schools: '学校の編集', stadiums: '球場の編集', records: '記録室', cup: '大会', anthem: '校歌作成', match: '練習試合の相手選び',
    }, (id) => `/?debug=screen#/${id}`),
  },
];
