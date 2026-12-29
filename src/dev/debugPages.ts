/** デバッグ用ポータル（/debug.html）に並べる、確認用のページと場面の一覧 */
import { CHEER_SCENES } from '../ui/cheerScenes';

export interface DebugPage { name: string; url: string; note?: string }
export interface DebugGroup { title: string; note?: string; pages: DebugPage[] }

const each = (list: Record<string, string>, url: (id: string) => string): DebugPage[] =>
  Object.entries(list).map(([id, name]) => ({ name, url: url(id) }));

const scenes = Object.entries(CHEER_SCENES);
/** 点の入る・入らないにかかわらず、球の行方で見たい場面 */
const PLAYS = ['homeOut', 'homeSafe', 'homeInfield', 'tagUpOut', 'double', 'triple', 'single', 'grounder', 'fly', 'foul', 'dp'];
/** 守備の追い方・飛びつき・はじき・それた返球 */
const DEFENSE = ['overhead', 'gap', 'runCatch', 'ofDive', 'ofMiss', 'ifDive', 'ifMiss', 'ifDeflect', 'homeWide'];

export const DEBUG_GROUPS: DebugGroup[] = [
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
    title: '試合終了',
    pages: [
      { name: 'ハイタッチ', url: '/tv-view.html?end=touch', note: 'ふつうの試合' },
      { name: 'マウンドに集まる', url: '/tv-view.html?end=gather', note: '決勝' },
      { name: 'ハイタッチ（試合画面）', url: '/?debug=test-game-set&kind=touch', note: '点の表示つき' },
      { name: '練習試合の見せ方（緊迫の寄り・背番号・試合後の場面なし）', url: '/?debug=match&practice=1' },
      { name: '優勝（試合画面）', url: '/?debug=test-game-set&kind=final', note: '点の表示つき' },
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
      { name: '夏の甲子園1回戦（50%）', url: '/?debug=match&crowd=0.5' },
      { name: '夏の甲子園1回戦・S同士（65%）', url: '/?debug=match&crowd=0.65' },
      { name: '夏の甲子園の決勝（満員）', url: '/?debug=match&crowd=1' },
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
      { name: 'ハーフスイング（塁審に聞く・振っていない）', url: '/?debug=trigger-demo-check-swing&swung=0&ask=1' },
      { name: 'ハーフスイング（塁審に聞く・空振り）', url: '/?debug=trigger-demo-check-swing&swung=1&ask=1' },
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
    title: '伝令',
    pages: each({ OFFENSE: '攻撃の伝令（打者のところへ）', DEFENSE: '守備の伝令（マウンドへ）', 'OFFENSE&foe=1': '相手校の攻撃の伝令', 'DEFENSE&foe=1': '相手校の守備の伝令' }, (id) => `/?debug=test-messenger&kind=${id}`),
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
    pages: each({ NORMAL: '定位置', FORWARD: '前進守備', DOUBLE_PLAY: '併殺', DEEP_OUTFIELD: '長打警戒', BUNT_DEFENSE: 'バント警戒' }, (id) => `/?debug=set-shift&val=${id}`),
  },
  {
    title: '試合を通しで見る', note: '練習試合を始める。セーブは変わらない',
    pages: [
      { name: '投球画面から', url: '/?debug=match' },
      { name: '開始の場面から', url: '/?debug=opening', note: '球場の紹介・整列' },
      { name: '球場ビューの「試合をする」', url: '/?debug=friendly&name=ドジャー#/match', note: '両校のオーダーから。選手は毎回ちがう' },
      { name: '投手能力で9回を試す', url: '/?debug=panel&tab=SIMULATION', note: '球速・成績の試算' },
    ],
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
      阪神甲子園球場: '甲子園', 明治神宮: '神宮', 東京ドーム: '東京ドーム', マツダ: 'マツダスタジアム', ZOZO: 'ZOZOマリン', モエレ: 'モエレ沼', ビッグN: '長崎ビッグN',
    }, (id) => `/stadium-view.html?name=${encodeURIComponent(id)}`),
  },
  {
    title: '式典',
    pages: [
      ...each({ draw: '抽選会', opening: '開会式', number: '背番号渡し' }, (id) => `/ceremony-view.html?scene=${id}`),
      { name: '開会式（自校が選手宣誓）', url: '/ceremony-view.html?scene=opening&own=1' },
    ],
  },
  {
    title: '顔',
    pages: [
      { name: '選手の顔ジェネレータ', url: '/face-generator.html' },
      { name: 'マネージャーの顔ジェネレータ', url: '/manager-generator.html' },
    ],
  },
  {
    title: 'ゲームの各画面', note: '作りたてのチームで開く。セーブは変わらない',
    pages: each({
      title: 'タイトル', setup: '監督就任', entrance: '入部式', main: 'メイン', players: '選手一覧', training: '練習指示', order: 'オーダー',
      facility: '部費・設備', schools: '学校の編集', records: '記録室', cup: '大会', match: '練習試合の相手選び',
    }, (id) => `/?debug=screen#/${id}`),
  },
];
