/**
 * 特性。能力の高い低いとは関係なく付く、その選手だけの持ち味（良いものも悪いものもある）。
 *
 * 名前・説明・効果・付きやすさは、すべてこのファイルで決める。試合や練習の計算は、下の関数から効果を受け取る。
 * 効果は、能力・制球・キレ・打球の向きや速さ・スタートの時刻に少しだけ足すもので、打席や盗塁の結果は決めない。
 */
import { formEffect, formMatchup, type FormHolder } from './pitchingForm';
import { clamp, type Rng } from './rng';
import type { AbilityKey, Player, Position, TrainingMenu } from './types';

export type TraitTone = 'PLUS' | 'MINUS';
/** 何に効くか。BAT＝打者、PIT＝投手、CAT＝捕手、RUN＝走塁、TEAM＝チームの仲間、LIFE＝体と暮らし */
export type TraitRole = 'BAT' | 'PIT' | 'CAT' | 'RUN' | 'TEAM' | 'LIFE';
export const ROLE_LABEL: Record<TraitRole, string> = { BAT: '打者', PIT: '投手', CAT: '捕手', RUN: '走塁', TEAM: 'チーム', LIFE: '体・暮らし' };

export interface TraitDef {
  name: string;
  tone: TraitTone;
  roles: readonly TraitRole[];
  /** 効果が出るとき */
  when: string;
  /** 効果 */
  what: string;
  /** 付きやすさ。野手（bat）と投手（pit）で別。0 なら、生まれつきでは付かない */
  bat: number;
  pit: number;
  /** 同時には付かない特性 */
  against?: string;
}

const T = (name: string, tone: TraitTone, roles: readonly TraitRole[], bat: number, pit: number, when: string, what: string, against?: string): TraitDef =>
  ({ name, tone, roles, when, what, bat, pit, ...(against ? { against } : {}) });

/** 効き目の大きさ。能力（0〜100）に足す値は、伝令（1打席だけ +10）より小さいものがほとんど */
export const TRAIT_POWER = {
  monsterKmh: 5,
  chance: 7, loaded: 8, pinchHit: 8, behind: 5, presence: 3,
  high: 15, course: 10, first: 18, twoStrikes: 7, leftArm: 7, away: 7,
  opening: 6, openingPitches: 30, jam: 6, strikeoutSharp: 12, lead: 6,
  /** 打球の速さの倍率 */
  heavy: 0.97, light: 1.03, sweet: 1.07, awaySpeed: 1.04,
  /** 引っ張る向きへ寄せる角度 */
  pullDeg: 11, awayDeg: 10,
  /** 飛球のうち、25〜30度に上がる割合を足す分 */
  arch: 0.45,
  /** 盗塁のスタートと、投手が始動してから放すまでの時間 (s) */
  startSec: 0.04, quickSec: 0.04,
  /** けがのしやすさと、治る速さの倍率 */
  frail: 2, frailOwn: 0.0004, tough: 0.4, toughHeal: 1.5,

  // 打者（足す値）
  leadOff: 6, twoOut: 6, walkOff: 8, adapt: 6, firstPa: 6, link: 5, bigPower: 6, bigContact: 4, inside: 9, hitBreak: 8, hitFast: 6, badBall: 12, bunt: 15, fullEye: 14,
  // 投手（足す値）
  lefty: 5, closer: 5, relief: 4, head: 6, threeBalls: 8, ride: 8, killer: 5, killerPower: 70, gas: 12,
  /** 1球で使う体力の倍率 */
  saver: 0.9,
  // 打者と投手、捕手、走者
  nerve: 4, timid: 5, holy: 4, partner: 4, leadMinus: 4, disturb: 3,
  // ベンチから、チーム全員へ
  mood: 2, voice: 2,
  // 練習（倍率）
  bug: 1.12, lazy: 0.92, dexterity: 1.3, eater: 1.2, season: 1.15, teacher: 1.08,
  // 疲れと調子（倍率）
  summerTired: 1.2, recover: 1.25, weary: 1.12, steady: 0.7, moody: 1.5,
} as const;
/** 割合の言い方。1.12 → 12% */
const pct = (rate: number): string => `${Math.round(Math.abs(rate - 1) * 100)}%`;
const W = TRAIT_POWER;

export const TRAITS = {
  MONSTER_P: T('怪物投手', 'PLUS', ['PIT'], 0, 0, 'いつも', `球速が${W.monsterKmh}km/h速い。変化球・持久力・肩力・フォームは95以上、制球は90以上で入学する、全国で5年に1人の投手`),
  MONSTER_B: T('怪物打者', 'PLUS', ['BAT'], 0, 0, 'いつも', 'ミート・長打力・選球眼が、すべて96以上で入学する。全国で5年に1人の打者'),

  PULL: T('プルヒッター', 'PLUS', ['BAT'], 10, 1.5, '打ったとき', '引っ張った打球が多くなる'),
  ARTIST: T('アーティスト', 'PLUS', ['BAT'], 7, 1, 'フライを打ったとき', '打球が、いちばん遠くへ飛ぶ25〜30度に上がりやすく、少し速い'),
  CHANCE_UP: T('チャンス○', 'PLUS', ['BAT'], 9, 1.5, '二塁か三塁に走者がいる打席', `ミートと選球眼が${W.chance}上がる`, 'CHANCE_DOWN'),
  CHANCE_DOWN: T('チャンス×', 'MINUS', ['BAT'], 8, 1.5, '二塁か三塁に走者がいる打席', `ミートと選球眼が${W.chance}下がる`, 'CHANCE_UP'),
  OPPO: T('流し○', 'PLUS', ['BAT'], 7, 1, '外角の球を打つとき', `ミートが${W.away}上がり、逆方向へ強い打球を打てる`),
  PRESENCE: T('威圧感', 'PLUS', ['BAT', 'PIT'], 4, 4, '打席に立つとき・マウンドにいるとき', `相手をひるませる。打者なら相手投手の制球とキレ、投手なら相手打者のミートと選球眼が${W.presence}下がる`),
  PINCH_HIT: T('代打○', 'PLUS', ['BAT'], 7, 0, '代打で出た打席', `ミート・長打力・選球眼が${W.pinchHit}上がる`),
  BEHIND: T('逆境○', 'PLUS', ['BAT', 'PIT'], 6, 6, 'チームが負けているとき', `打者ならミート・長打力・選球眼、投手なら制球とキレが${W.behind}上がる`),
  HIGH_BALL: T('ハイボールヒッター', 'PLUS', ['BAT'], 6, 1, '高めの球を打つとき', `ミートが${W.high}上がる`),
  LOW_BALL: T('ローボールヒッター', 'PLUS', ['BAT'], 6, 1, '低めの球を打つとき', `ミートが${W.course}上がる`),
  LOADED: T('満塁男', 'PLUS', ['BAT'], 5, 1, '満塁の打席', `ミート・長打力・選球眼が${W.loaded}上がる`),
  FIRST_BALL: T('初球○', 'PLUS', ['BAT'], 6, 1, '打席の1球目を打つとき', `ミートが${W.first}上がる`),
  STICKY: T('粘り打ち', 'PLUS', ['BAT'], 6, 1, '2ストライクに追い込まれてから', `ミートが${W.twoStrikes}上がり、しぶとく当てる`, 'WHIFF'),
  WHIFF: T('三振ぐせ', 'MINUS', ['BAT'], 7, 1, '2ストライクに追い込まれてから', `大振りになり、ミートが${W.twoStrikes}下がる`, 'STICKY'),
  VS_LEFT: T('左投手○', 'PLUS', ['BAT'], 6, 0.5, '左投手と対戦する打席', `ミートが${W.leftArm}上がる`, 'VS_LEFT_BAD'),

  LEADOFF: T('切り込み隊長', 'PLUS', ['BAT'], 5, 0.5, 'ノーアウト・走者なしの打席', `ミートと選球眼が${W.leadOff}上がる`),
  TWO_OUT: T('二死から○', 'PLUS', ['BAT'], 4, 0.5, '2アウトの打席', `ミートと選球眼が${W.twoOut}上がる`),
  WALKOFF: T('サヨナラ男', 'PLUS', ['BAT'], 4, 0.5, '9回以降の裏、同点か負けている打席', `ミート・長打力・選球眼が${W.walkOff}上がる`),
  ADAPT: T('対応力', 'PLUS', ['BAT'], 5, 0.5, 'その試合の3打席目から', `相手の球に目が慣れて、ミートと選球眼が${W.adapt}上がる`),
  FIRST_PA: T('第一打席○', 'PLUS', ['BAT'], 5, 0.5, 'その試合の最初の打席', `ミートと長打力が${W.firstPa}上がる`),
  LINK: T('つなぎ役', 'PLUS', ['BAT'], 5, 0.5, '一塁に走者がいる打席', `ミートが${W.link}上がり、後ろの打者へつなぐ`),
  BIG_SWING: T('フルスイング', 'PLUS', ['BAT'], 5, 1, 'いつも', `長打力が${W.bigPower}上がるかわりに、ミートが${W.bigContact}下がる`),
  INSIDE: T('内角打ち', 'PLUS', ['BAT'], 5, 0.5, '内角の球を打つとき', `ミートが${W.inside}上がる`),
  BREAK_HIT: T('変化球打ち', 'PLUS', ['BAT'], 5, 0.5, '変化球を打つとき', `ミートが${W.hitBreak}上がる`, 'BREAK_MISS'),
  BREAK_MISS: T('変化球×', 'MINUS', ['BAT'], 5, 1, '変化球を打つとき', `ミートが${W.hitBreak}下がる`, 'BREAK_HIT'),
  FAST_HIT: T('速球に強い', 'PLUS', ['BAT'], 5, 0.5, 'ストレートを打つとき', `ミートが${W.hitFast}上がる`),
  BAD_BALL: T('悪球打ち', 'PLUS', ['BAT'], 4, 0.5, 'ストライクから外れた球を打つとき', `ミートが${W.badBall}上がり、くさい球にも食らいつく`),
  VS_LEFT_BAD: T('左投手×', 'MINUS', ['BAT'], 5, 0.5, '左投手と対戦する打席', `ミートが${W.leftArm}下がる`, 'VS_LEFT'),
  BUNT_ACE: T('バント職人', 'PLUS', ['BAT'], 5, 2, 'バントをするとき', `バントのうまさが${W.bunt}上がる`),
  SHARP_EYE: T('四球をもぎ取る', 'PLUS', ['BAT'], 5, 0.5, '3ボールになってから', `選球眼が${W.fullEye}上がる`),

  NERVE: T('強心臓', 'PLUS', ['BAT', 'PIT'], 4, 4, '7回以降、2点差以内のとき', `打者ならミートと選球眼、投手なら制球とキレが${W.nerve}上がる。相手の「威圧感」も、いつでも効かない`, 'TIMID'),
  TIMID: T('あがり症', 'MINUS', ['BAT', 'PIT'], 4, 4, '7回以降、2点差以内のとき', `打者ならミートと選球眼、投手なら制球とキレが${W.timid}下がる`, 'NERVE'),
  HOLY: T('聖地の申し子', 'PLUS', ['BAT', 'PIT'], 3, 3, '甲陽園での試合', `打者ならミートと長打力、投手なら制球とキレが${W.holy}上がる`),

  LATE_RISE: T('しり上がり', 'PLUS', ['PIT'], 0, 6, '長い回を投げて、疲れてきたとき', '疲れても、制球が乱れない。球速とキレは、ふつうに落ちる', 'GAS'),
  GAS: T('ガス欠', 'MINUS', ['PIT'], 0, 5, '長い回を投げて、疲れてきたとき', `ふつうの投手より制球が乱れる。体力を使い切るころには、制球が${W.gas}ほど下がる`, 'LATE_RISE'),
  SAVER: T('省エネ投法', 'PLUS', ['PIT'], 0, 5, '投げるとき', `1球で使う体力が${pct(W.saver)}少なく、長く投げられる`),
  VS_LEFTY: T('左打者○', 'PLUS', ['PIT'], 0, 5, '左打席の打者に投げるとき', `制球とキレが${W.lefty}上がる`),
  KILLER: T('強打者キラー', 'PLUS', ['PIT'], 0, 4, `長打力${W.killerPower}以上の打者に投げるとき`, `燃えて、制球とキレが${W.killer}上がる`),
  CLOSER: T('守護神', 'PLUS', ['PIT'], 0, 5, '7回以降、3点差以内で勝っているとき', `制球とキレが${W.closer}上がる`),
  RELIEF: T('火消し役', 'PLUS', ['PIT'], 0, 5, '先発ではなく、途中から投げるとき', `制球とキレが${W.relief}上がる`),
  HEAD_UP: T('先頭打者○', 'PLUS', ['PIT'], 0, 5, 'ノーアウト・走者なしのとき', `制球とキレが${W.head}上がる`, 'HEAD_DOWN'),
  HEAD_DOWN: T('先頭打者×', 'MINUS', ['PIT'], 0, 5, 'ノーアウト・走者なしのとき', `制球とキレが${W.head}下がる`, 'HEAD_UP'),
  FULL_UP: T('勝負度胸', 'PLUS', ['PIT'], 0, 5, '3ボールになってから', `制球が${W.threeBalls}上がり、四球を出しにくい`, 'FULL_DOWN'),
  FULL_DOWN: T('四球ぐせ', 'MINUS', ['PIT'], 0, 5, '3ボールになってから', `制球が${W.threeBalls}下がり、四球を出しやすい`, 'FULL_UP'),
  RIDE: T('ノビ○', 'PLUS', ['PIT'], 0, 5, 'ストレートを投げるとき', `球のノビが${W.ride}上がる。球速は変わらない`, 'FLAT'),
  FLAT: T('棒球', 'MINUS', ['PIT'], 0, 5, 'ストレートを投げるとき', `球のノビが${W.ride}下がる。球速は変わらない`, 'RIDE'),

  HEAVY: T('重い球', 'PLUS', ['PIT'], 0, 9, '打たれたとき', '打球の速さが3%落ち、打たれても飛びにくい', 'LIGHT'),
  LIGHT: T('軽い球', 'MINUS', ['PIT'], 0, 8, '打たれたとき', '打球の速さが3%上がり、当たると飛びやすい', 'HEAVY'),
  GOPHER: T('一発病', 'MINUS', ['PIT'], 0, 6, 'ど真ん中に入った球を打たれたとき', '打球の速さが7%上がる。甘い球が長打になりやすい'),
  OPENING_UP: T('立ち上がり○', 'PLUS', ['PIT'], 0, 8, `マウンドに上がってから${W.openingPitches}球まで`, `制球とキレが${W.opening}上がる`, 'OPENING_DOWN'),
  OPENING_DOWN: T('立ち上がり×', 'MINUS', ['PIT'], 0, 9, `マウンドに上がってから${W.openingPitches}球まで`, `制球とキレが${W.opening}下がる`, 'OPENING_UP'),
  JAM_UP: T('ピンチ○', 'PLUS', ['PIT'], 0, 8, '二塁か三塁に走者を背負ったとき', `制球とキレが${W.jam}上がる`, 'JAM_DOWN'),
  JAM_DOWN: T('ピンチ×', 'MINUS', ['PIT'], 0, 8, '二塁か三塁に走者を背負ったとき', `制球とキレが${W.jam}下がる`, 'JAM_UP'),
  DR_K: T('ドクターK', 'PLUS', ['PIT'], 0, 7, '2ストライクに追い込んでからの変化球', `キレが${W.strikeoutSharp}上がる`),
  QUICK_UP: T('クイック○', 'PLUS', ['PIT'], 0, 6, '走者が盗塁をしかけたとき', `投げるまでが${W.quickSec}秒早く、走られにくい`, 'QUICK_DOWN'),
  QUICK_DOWN: T('クイック×', 'MINUS', ['PIT'], 0, 6, '走者が盗塁をしかけたとき', `投げるまでが${W.quickSec}秒遅く、走られやすい`, 'QUICK_UP'),

  LEAD_PLUS: T('リード＋', 'PLUS', ['CAT'], 0, 0, '捕手として守っているとき', `投手が投げやすくなり、制球が${W.lead}上がる。能力の「リード」とは別に働く`, 'LEAD_MINUS'),

  LEAD_MINUS: T('リード−', 'MINUS', ['CAT'], 0, 0, '捕手として守っているとき', `配球が読まれやすく、投手の制球が${W.leadMinus}下がる。能力の「リード」とは別に働く`, 'LEAD_PLUS'),
  PARTNER: T('恋女房', 'PLUS', ['CAT'], 0, 0, '捕手として守り、二塁か三塁に走者がいるとき', `投手を落ち着かせて、制球とキレを${W.partner}上げる`),

  DISTURB: T('かく乱', 'PLUS', ['RUN'], 5, 0.5, '塁に出ているとき', `大きなリードで気をそらし、相手投手の制球を${W.disturb}下げる`),
  STEAL_UP: T('盗塁○', 'PLUS', ['RUN'], 7, 0.5, '盗塁するとき', `スタートが${W.startSec}秒早い。走力は変わらない`, 'STEAL_DOWN'),
  STEAL_DOWN: T('盗塁×', 'MINUS', ['RUN'], 6, 0.5, '盗塁するとき', `スタートが${W.startSec}秒遅れる。走力は変わらない`, 'STEAL_UP'),

  MOODMAKER: T('ムードメーカー', 'PLUS', ['TEAM'], 5, 5, '試合に出ず、ベンチにいるとき', `チームが負けていると、味方の打者のミート・長打力・選球眼と、投手の制球・キレが、全員${W.mood}ずつ上がる。「逆境○」と重なる。ふだんは、部のみんなの調子も少し上がりやすい`),
  VOICE: T('応援団長', 'PLUS', ['TEAM'], 5, 5, '試合に出ず、ベンチにいるとき', `味方のチャンス（二塁か三塁に走者）で、打者のミートと選球眼が${W.voice}上がる`),
  TEACHER: T('教え上手', 'PLUS', ['TEAM'], 4, 4, '同じ種類の練習をしているとき', `いっしょに練習する1年生の伸びが${pct(W.teacher)}増える`),

  PRACTICE_BUG: T('練習の虫', 'PLUS', ['LIFE'], 6, 6, '練習のとき', `練習の伸びが${pct(W.bug)}増える。ときどきチームメートを誘って、いっしょに練習する`, 'LAZY'),
  LAZY: T('サボりぐせ', 'MINUS', ['LIFE'], 5, 5, '練習のとき', `練習の伸びが${pct(W.lazy)}減る`, 'PRACTICE_BUG'),
  DEXTERITY: T('器用な指先', 'PLUS', ['LIFE', 'PIT'], 0, 5, '新しい球種・変化球の練習のとき', `球種を覚える速さと、みがく速さが${pct(W.dexterity)}増える`),
  EATER: T('大食い', 'PLUS', ['LIFE'], 5, 5, 'フィジカルの練習のとき', `長打力と持久力の伸びが${pct(W.eater)}増える`),
  SUMMER: T('夏男', 'PLUS', ['LIFE'], 4, 4, '6〜9月の練習', `暑いほど燃えて、練習の伸びが${pct(W.season)}増える`, 'SUMMER_BAD'),
  SUMMER_BAD: T('夏バテ', 'MINUS', ['LIFE'], 5, 5, '6〜9月の練習', `たまる疲れが${pct(W.summerTired)}増える`, 'SUMMER'),
  WINTER: T('冬の鬼', 'PLUS', ['LIFE'], 4, 4, '12〜2月の練習', `寒さに負けず、練習の伸びが${pct(W.season)}増える`),
  RECOVER: T('寝つきがいい', 'PLUS', ['LIFE'], 5, 5, '休養の日と日曜', `疲れの取れ方が${pct(W.recover)}増える`),
  WEARY: T('疲れやすい', 'MINUS', ['LIFE'], 5, 5, '練習のとき', `たまる疲れが${pct(W.weary)}増える`),
  STEADY: T('安定感', 'PLUS', ['LIFE'], 5, 5, 'いつも', `調子が下がる日が、${pct(W.steady)}少ない`, 'MOODY'),
  MOODY: T('ムラっ気', 'MINUS', ['LIFE'], 5, 5, 'いつも', '調子の上がり下がりが激しい。絶好調にも絶不調にもなりやすい', 'STEADY'),

  RICH: T('金持ち', 'PLUS', ['LIFE'], 3, 3, '部にいる間', '家が裕福で、お父さんが、ときどき部へ寄付をしてくれる'),
  FRAIL: T('虚弱体質', 'MINUS', ['LIFE'], 6, 6, 'いつも', '練習でけがをしやすい。疲れがたまると、けがの心配は2倍になる', 'TOUGH'),
  TOUGH: T('タフガイ', 'PLUS', ['LIFE'], 7, 7, 'いつも', 'けがをしにくい。けがをしても、1.5倍の速さで治る', 'FRAIL'),
} as const satisfies Record<string, TraitDef>;
export type TraitId = keyof typeof TRAITS;
export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];
export const traitDef = (id: TraitId): TraitDef => TRAITS[id];

/** 特性を作り直す前のセーブの名前 → 今の特性。能力の高さから付いていたものは、今は付けない（null） */
const OLD_NAMES: Record<string, TraitId | null> = {
  怪童: 'MONSTER_P', ドクターK: 'DR_K', マウンドの威圧感: 'PRESENCE', 怪力アーチスト: 'ARTIST', スラッガーの威圧感: 'PRESENCE', 勝負師: 'CHANCE_UP',
  奪三振: 'DR_K', 'キャッチャー◎': 'LEAD_PLUS', パワーヒッター: 'ARTIST', アベレージヒッター: 'OPPO', キレ味鋭いスライダー: null,
};
const isTrait = (id: string): id is TraitId => Object.prototype.hasOwnProperty.call(TRAITS, id);

type Holder = Pick<Player, 'traits'>;
/** その選手の特性。古い名前は、今の特性に読み替える */
export function traitsOf(p: Holder): TraitId[] {
  if (!p.traits.length) return [];
  const ids = p.traits.flatMap((t) => (isTrait(t) ? [t] : OLD_NAMES[t] ? [OLD_NAMES[t]] : []));
  return [...new Set(ids)];
}
export const hasTrait = (p: Holder | null | undefined, id: TraitId): boolean =>
  Boolean(p?.traits.length) && (p!.traits.includes(id) || (p!.traits.some((t) => OLD_NAMES[t] === id)));

// ---------------------------------------------------------------------------
// 付け方
// ---------------------------------------------------------------------------
/** 1つ以上の特性を持つ選手の割合。5人に1人 */
export const TRAIT_RATE = 0.2;
/** 持つ選手の、特性の数 */
const HOW_MANY = [[1, 76], [2, 20], [3, 4]] as const;
/** 捕手だけに付く特性。捕手が少ない分だけ重くする */
const CATCHER_WEIGHT: Partial<Record<TraitId, number>> = { LEAD_PLUS: 14, LEAD_MINUS: 9, PARTNER: 12 };

/** その守備位置の選手に付く特性と、付きやすさ */
export const traitPool = (position: Position): (readonly [TraitId, number])[] => TRAIT_IDS
  .map((id) => [id, CATCHER_WEIGHT[id] ? (position === 'C' ? CATCHER_WEIGHT[id]! : 0) : position === 'P' ? TRAITS[id].pit : TRAITS[id].bat] as const)
  .filter(([, w]) => w > 0);

/** 今の特性に加えられるか。同じものと、相反するものは付けない */
export const canAdd = (have: readonly TraitId[], id: TraitId): boolean => !have.includes(id) && !have.some((t) => traitDef(id).against === t);

/** 1.4 で足した特性。1.3 までの版で行った大会を作り直すときは、これを除いて付ける（game/cupMonths.ts の cupTraits） */
const FIRST_TRAITS: ReadonlySet<TraitId> = new Set<TraitId>([
  'MONSTER_P', 'MONSTER_B', 'PULL', 'ARTIST', 'CHANCE_UP', 'CHANCE_DOWN', 'OPPO', 'PRESENCE', 'PINCH_HIT', 'BEHIND', 'HIGH_BALL', 'LOW_BALL', 'LOADED', 'FIRST_BALL', 'STICKY', 'WHIFF', 'VS_LEFT',
  'HEAVY', 'LIGHT', 'GOPHER', 'OPENING_UP', 'OPENING_DOWN', 'JAM_UP', 'JAM_DOWN', 'DR_K', 'QUICK_UP', 'QUICK_DOWN', 'LEAD_PLUS', 'STEAL_UP', 'STEAL_DOWN', 'RICH', 'FRAIL', 'TOUGH',
]);

/** 新入生に、生まれつきの特性を付ける。能力は見ない。能力を決める乱数とは別の枝を渡す。old は、1.3 までの特性だけで付ける */
export function rollTraits(position: Position, rng: Rng, old = false): TraitId[] {
  if (!rng.chance(TRAIT_RATE)) return [];
  const out: TraitId[] = [];
  for (let n = rng.weighted(HOW_MANY); n > 0; n--) out.push(rng.weighted(traitPool(position).filter(([id]) => canAdd(out, id) && (!old || FIRST_TRAITS.has(id)))));
  return out;
}

// ---------------------------------------------------------------------------
// 効果
// ---------------------------------------------------------------------------
/** 打席の場面。どこまで投げたか・何点差かなど、1球ごとには変わらないもの */
export interface AtBat {
  /** 二塁か三塁に走者がいる */
  scoring: boolean;
  loaded: boolean;
  /** 攻撃側から見た得点差 */
  lead: number;
  pinchHit: boolean;
  /** 投手が、この試合で投げた球数 */
  thrown: number;
  /** 回。7回制の試合では、最後の回が9になるようにずらした数（matchRules.ts の gameStage） */
  inning?: number;
  outs?: number;
  /** 一塁に走者がいる */
  first?: boolean;
  /** 塁が空いている */
  empty?: boolean;
  /** 今のボールの数。簡易計算では分からない（simUp でならす） */
  balls?: number;
  /** この試合で何打席目か */
  turn?: number;
  /** この試合で、今の投手と何度目の対戦か。投手が代わると、また1度目になる */
  meet?: number;
  /** 後攻の攻撃 */
  bottom?: boolean;
  /** 先発ではない投手 */
  relief?: boolean;
  /** 甲子園球場 */
  koshien?: boolean;
  /** 塁上に「かく乱」の走者がいる */
  disturb?: boolean;
  /** 攻撃側・守備側のベンチにいる、特性のある選手 */
  batBench?: BenchCheer;
  pitBench?: BenchCheer;
}
/** ベンチからチームを助ける特性。同じ特性が何人いても、効果は1人分 */
export interface BenchCheer { mood: boolean; voice: boolean }
export const benchCheer = (men: readonly Holder[]): BenchCheer => ({ mood: men.some((p) => hasTrait(p, 'MOODMAKER')), voice: men.some((p) => hasTrait(p, 'VOICE')) });
const late = (at: AtBat): boolean => (at.inning ?? 0) >= 7 && Math.abs(at.lead) <= 2;
const headOf = (at: AtBat): boolean => at.outs === 0 && at.empty === true;
type BatUp = { contact: number; power: number; eye: number };
type PitUp = { control: number; breaking: number };

/** 打者の能力に足す値。pitcher の威圧感も入れる */
export function batterUp(batter: Holder, pitcher: Pick<Player, 'traits' | 'throws'>, at: AtBat): BatUp {
  const up = { contact: 0, power: 0, eye: 0 };
  if (at.lead < 0 && at.batBench?.mood) up.contact += W.mood, up.power += W.mood, up.eye += W.mood;
  if (at.scoring && at.batBench?.voice) up.contact += W.voice, up.eye += W.voice;
  if (hasTrait(pitcher, 'PRESENCE') && !hasTrait(batter, 'NERVE')) up.contact -= W.presence, up.eye -= W.presence;
  if (!batter.traits.length) return up;
  const has = (id: TraitId) => hasTrait(batter, id);
  const add = (v: number, keys: readonly (keyof BatUp)[]) => { for (const k of keys) up[k] += v; };
  if (at.scoring && has('CHANCE_UP')) add(W.chance, ['contact', 'eye']);
  if (at.scoring && has('CHANCE_DOWN')) add(-W.chance, ['contact', 'eye']);
  if (at.loaded && has('LOADED')) add(W.loaded, ['contact', 'power', 'eye']);
  if (at.pinchHit && has('PINCH_HIT')) add(W.pinchHit, ['contact', 'power', 'eye']);
  if (at.lead < 0 && has('BEHIND')) add(W.behind, ['contact', 'power', 'eye']);
  if (pitcher.throws === 'L' && has('VS_LEFT')) add(W.leftArm, ['contact']);
  if (pitcher.throws === 'L' && has('VS_LEFT_BAD')) add(-W.leftArm, ['contact']);
  if (headOf(at) && has('LEADOFF')) add(W.leadOff, ['contact', 'eye']);
  if (at.outs === 2 && has('TWO_OUT')) add(W.twoOut, ['contact', 'eye']);
  if (at.bottom && (at.inning ?? 0) >= 9 && at.lead <= 0 && has('WALKOFF')) add(W.walkOff, ['contact', 'power', 'eye']);
  if ((at.turn ?? 0) >= 3 && has('ADAPT')) add(W.adapt, ['contact', 'eye']);
  if (at.turn === 1 && has('FIRST_PA')) add(W.firstPa, ['contact', 'power']);
  if (at.first && has('LINK')) add(W.link, ['contact']);
  if (has('BIG_SWING')) add(W.bigPower, ['power']), add(-W.bigContact, ['contact']);
  if (at.balls === 3 && has('SHARP_EYE')) add(W.fullEye, ['eye']);
  if (late(at) && has('NERVE')) add(W.nerve, ['contact', 'eye']);
  if (late(at) && has('TIMID')) add(-W.timid, ['contact', 'eye']);
  if (at.koshien && has('HOLY')) add(W.holy, ['contact', 'power']);
  return up;
}

/** 投手の制球とキレに足す値。打者の威圧感と、捕手のリード＋、投球フォームの相性も入れる */
export function pitcherUp(pitcher: Holder & FormHolder & Partial<Pick<Player, 'throws'>>, batter: Holder & Partial<Pick<Player, 'bats' | 'abilities'>>, catcher: Holder | null | undefined, at: AtBat): PitUp {
  const up = { control: 0, breaking: 0 };
  const both = (v: number) => { up.control += v; up.breaking += v; };
  both(formMatchup(pitcher, batter.bats, at.meet));
  if (at.lead > 0 && at.pitBench?.mood) both(W.mood);
  if (at.disturb) up.control -= W.disturb;
  if (hasTrait(batter, 'PRESENCE') && !hasTrait(pitcher, 'NERVE')) both(-W.presence);
  if (hasTrait(catcher, 'LEAD_PLUS')) up.control += W.lead;
  if (hasTrait(catcher, 'LEAD_MINUS')) up.control -= W.leadMinus;
  if (at.scoring && hasTrait(catcher, 'PARTNER')) both(W.partner);
  if (!pitcher.traits.length) return up;
  const has = (id: TraitId) => hasTrait(pitcher, id);
  if (at.thrown < W.openingPitches) {
    if (has('OPENING_UP')) both(W.opening);
    if (has('OPENING_DOWN')) both(-W.opening);
  }
  if (at.scoring) {
    if (has('JAM_UP')) both(W.jam);
    if (has('JAM_DOWN')) both(-W.jam);
  }
  if (at.lead > 0 && has('BEHIND')) both(W.behind);
  if (has('VS_LEFTY') && (batter.bats === 'L' || (batter.bats === 'S' && pitcher.throws === 'R'))) both(W.lefty);
  if (has('KILLER') && (batter.abilities?.power ?? 0) >= W.killerPower) both(W.killer);
  if (has('CLOSER') && (at.inning ?? 0) >= 7 && at.lead < 0 && at.lead >= -3) both(W.closer);
  if (has('RELIEF') && at.relief) both(W.relief);
  if (headOf(at)) {
    if (has('HEAD_UP')) both(W.head);
    if (has('HEAD_DOWN')) both(-W.head);
  }
  if (at.balls === 3) {
    if (has('FULL_UP')) up.control += W.threeBalls;
    if (has('FULL_DOWN')) up.control -= W.threeBalls;
  }
  if (late(at) && has('NERVE')) both(W.nerve);
  if (late(at) && has('TIMID')) both(-W.timid);
  if (at.koshien && has('HOLY')) both(W.holy);
  return up;
}

/** この1球のキレに足す値。追い込んでからの変化球（ドクターK）と、直球のノビ（ノビ○・棒球） */
export const finishSharp = (pitcher: Holder, strikes: number, isBreaking: boolean): number => (isBreaking
  ? strikes === 2 && hasTrait(pitcher, 'DR_K') ? W.strikeoutSharp : 0
  : hasTrait(pitcher, 'RIDE') ? W.ride : hasTrait(pitcher, 'FLAT') ? -W.ride : 0);

/** 疲れで乱れる制球の割合。しり上がりは、疲れても乱れない */
export const tiredWild = (pitcher: Holder): number => (hasTrait(pitcher, 'LATE_RISE') ? 0 : 1);
/** 疲れたときに、制球に足す値（ガス欠）。left は残りの体力（0〜1） */
export const tiredControl = (pitcher: Holder, left: number): number => (hasTrait(pitcher, 'GAS') ? -W.gas * (1 - left) : 0);
/** 1球で使う体力の倍率。特性と、投球フォームの型 */
export const pitchCost = (pitcher: Holder & FormHolder): number => (hasTrait(pitcher, 'SAVER') ? W.saver : 1) * formEffect(pitcher).stamina;
/** バントのうまさに足す値 */
export const buntUp = (batter: Holder): number => (hasTrait(batter, 'BUNT_ACE') ? W.bunt : 0);

/** 高めと低めの境（ホームベースの上での球の高さ、m） */
const HIGH_Z = 0.84;
const LOW_Z = 0.64;
/** この1球への、ミート力に足す値。away は外角の球、inside は内角の球、outside はストライクから外れた球か */
export function contactOnPitch(batter: Holder, ball: { balls: number; strikes: number; plateZ: number; away: boolean; inside?: boolean; breaking?: boolean; outside?: boolean }): number {
  if (!batter.traits.length) return 0;
  const has = (id: TraitId) => hasTrait(batter, id);
  return (ball.plateZ >= HIGH_Z && has('HIGH_BALL') ? W.high : 0) + (ball.plateZ <= LOW_Z && has('LOW_BALL') ? W.course : 0)
    + (ball.balls === 0 && ball.strikes === 0 && has('FIRST_BALL') ? W.first : 0)
    + (ball.strikes === 2 ? (has('STICKY') ? W.twoStrikes : 0) - (has('WHIFF') ? W.twoStrikes : 0) : 0)
    + (ball.away && has('OPPO') ? W.away : 0) + (ball.inside && has('INSIDE') ? W.inside : 0) + (ball.outside && has('BAD_BALL') ? W.badBall : 0)
    + (ball.breaking === true ? (has('BREAK_HIT') ? W.hitBreak : 0) - (has('BREAK_MISS') ? W.hitBreak : 0) : 0)
    + (ball.breaking === false && has('FAST_HIT') ? W.hitFast : 0);
}

/** 打球の出方。pullDeg は引っ張る向きを正とした角度、arch は飛球が25〜30度に上がる割合を足す分 */
export interface LaunchTrait { pullDeg: number; arch: number; speed: number; /** 逆方向へ飛んだ打球だけの、速さの倍率 */ oppoSpeed: number }
export function launchTrait(batter: Holder, pitcher: Holder, ball: { away: boolean; middle: boolean }): LaunchTrait {
  const oppo = ball.away && hasTrait(batter, 'OPPO');
  return {
    pullDeg: (hasTrait(batter, 'PULL') ? W.pullDeg : 0) - (oppo ? W.awayDeg : 0),
    arch: hasTrait(batter, 'ARTIST') ? W.arch : 0,
    speed: (hasTrait(pitcher, 'HEAVY') ? W.heavy : hasTrait(pitcher, 'LIGHT') ? W.light : 1) * (ball.middle && hasTrait(pitcher, 'GOPHER') ? W.sweet : 1),
    oppoSpeed: oppo ? W.awaySpeed : 1,
  };
}

/** 球速に足す分 (km/h) */
export const speedBonus = (traits: readonly string[]): number => (traits.includes('MONSTER_P') || traits.includes('怪童') ? W.monsterKmh : 0);

/** 盗塁のスタートに足す時間 (s)。マイナスなら早い */
export const stealStartSec = (runner: Holder): number => (hasTrait(runner, 'STEAL_UP') ? -W.startSec : hasTrait(runner, 'STEAL_DOWN') ? W.startSec : 0);
/** 走者がいるときの、投手が放すまでの時間に足す分 (s) */
export const quickSec = (pitcher: Holder & FormHolder): number => formEffect(pitcher).quickSec + (hasTrait(pitcher, 'QUICK_UP') ? -W.quickSec : hasTrait(pitcher, 'QUICK_DOWN') ? W.quickSec : 0);

/** けがのしやすさの倍率。投手は、投球フォームの型でも変わる */
export const injuryRate = (p: Holder & FormHolder & { position?: Position }): number =>
  (hasTrait(p, 'FRAIL') ? W.frail : hasTrait(p, 'TOUGH') ? W.tough : 1) * (p.position === 'P' ? formEffect(p).injury : 1);
/** 疲れていなくても、練習でけがをする割合（虚弱体質だけ） */
export const frailRate = (p: Holder): number => (hasTrait(p, 'FRAIL') ? W.frailOwn : 0);
/** けがが、1日で何日分治るか */
export const healSpeed = (p: Holder): number => (hasTrait(p, 'TOUGH') ? W.toughHeal : 1);

/**
 * 他校どうしの簡易計算（matchSim.ts）で使う、1打席をならした効果。場面で決まるものは batterUp と pitcherUp をそのまま使い、
 * 1球ごとに決まるものだけを、エンジンの試合で数えた割合でならす。
 */
export function simUp(batter: Holder, pitcher: Holder): { contact: number; eye: number; breaking: number; control: number; homer: number; hit: number } {
  const b = (id: TraitId) => (batter.traits.length && hasTrait(batter, id) ? 1 : 0);
  const p = (id: TraitId) => (pitcher.traits.length && hasTrait(pitcher, id) ? 1 : 0);
  return {
    // 高め・低め・外角・初球・追い込まれてからの球が、振った球に占める割合
    contact: 0.3 * W.high * b('HIGH_BALL') + 0.38 * W.course * b('LOW_BALL') + 0.18 * W.first * b('FIRST_BALL') + 0.5 * W.twoStrikes * (b('STICKY') - b('WHIFF')) + 0.4 * W.away * b('OPPO')
      + 0.3 * W.inside * b('INSIDE') + 0.2 * W.badBall * b('BAD_BALL') + 0.5 * W.hitBreak * (b('BREAK_HIT') - b('BREAK_MISS')) + 0.5 * W.hitFast * b('FAST_HIT'),
    eye: 0.2 * W.fullEye * b('SHARP_EYE'),
    control: 0.2 * W.threeBalls * (p('FULL_UP') - p('FULL_DOWN')),
    // 追い込んでからの変化球の分と、直球の分
    breaking: 0.3 * W.strikeoutSharp * p('DR_K') + 0.5 * W.ride * (p('RIDE') - p('FLAT')),
    // 打球の速さと角度の違いは、本塁打と安打の出やすさ（ロジスティック回帰の値）に直す
    homer: 0.55 * (p('LIGHT') - p('HEAVY')) + 0.25 * p('GOPHER') + 0.3 * b('ARTIST') + 0.1 * b('PULL'),
    hit: 0.06 * (p('LIGHT') - p('HEAVY')) + 0.02 * p('GOPHER') + 0.04 * b('OPPO'),
  };
}

// ---------------------------------------------------------------------------
// 練習・疲れ・調子
// ---------------------------------------------------------------------------
const isSummer = (month: number): boolean => month >= 6 && month <= 9;
const isWinter = (month: number): boolean => month === 12 || month <= 2;
/** 練習の伸びの倍率。month が 0 なら、季節の特性は効かない */
export function growthRate(p: Holder, menu: TrainingMenu, ability: AbilityKey, month: number): number {
  if (!p.traits.length) return 1;
  return (hasTrait(p, 'PRACTICE_BUG') ? W.bug : hasTrait(p, 'LAZY') ? W.lazy : 1)
    * (menu === 'PHYSICAL' && (ability === 'power' || ability === 'stamina') && hasTrait(p, 'EATER') ? W.eater : 1)
    * (month && isSummer(month) && hasTrait(p, 'SUMMER') ? W.season : 1) * (month && isWinter(month) && hasTrait(p, 'WINTER') ? W.season : 1);
}
/** 新しい球種を覚える速さと、球種をみがく速さの倍率 */
export const pitchLearnRate = (p: Holder): number => (hasTrait(p, 'DEXTERITY') ? W.dexterity : 1);
/** 教え上手の部員と、同じ種類の練習をする1年生の伸びの倍率 */
export const TEACH_RATE = W.teacher;
/** 練習でたまる疲れの倍率 */
export const tiredRate = (p: Holder, month: number): number => (hasTrait(p, 'WEARY') ? W.weary : 1) * (month && isSummer(month) && hasTrait(p, 'SUMMER_BAD') ? W.summerTired : 1);
/** 休養の日と日曜の、疲れの取れ方の倍率 */
export const restRate = (p: Holder): number => (hasTrait(p, 'RECOVER') ? W.recover : 1);
/** 調子の、上がりやすさと下がりやすさの倍率 */
export const moodSwing = (p: Partial<Holder>): { up: number; down: number } => {
  const has = (id: TraitId) => Boolean(p.traits) && hasTrait(p as Holder, id);
  return has('MOODY') ? { up: W.moody, down: W.moody } : { up: 1, down: has('STEADY') ? W.steady : 1 };
};

/** 能力に足して、0〜100に収める */
export const plus = (value: number, up: number): number => (up ? clamp(value + up, Math.min(0, value), Math.max(100, value)) : value);
