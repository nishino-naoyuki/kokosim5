/**
 * 特性。能力の高い低いとは関係なく付く、その選手だけの持ち味（良いものも悪いものもある）。
 *
 * 名前・説明・効果・付きやすさは、すべてこのファイルで決める。試合や練習の計算は、下の関数から効果を受け取る。
 * 効果は、能力・制球・キレ・打球の向きや速さ・スタートの時刻に少しだけ足すもので、打席や盗塁の結果は決めない。
 */
import { clamp, type Rng } from './rng';
import type { Player, Position } from './types';

export type TraitTone = 'PLUS' | 'MINUS';
/** 何に効くか。BAT＝打者、PIT＝投手、CAT＝捕手、RUN＝走塁、LIFE＝体と暮らし */
export type TraitRole = 'BAT' | 'PIT' | 'CAT' | 'RUN' | 'LIFE';
export const ROLE_LABEL: Record<TraitRole, string> = { BAT: '打者', PIT: '投手', CAT: '捕手', RUN: '走塁', LIFE: '体・暮らし' };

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
} as const;
const W = TRAIT_POWER;

export const TRAITS = {
  MONSTER_P: T('怪物投手', 'PLUS', ['PIT'], 0, 0, 'いつも', `球速が${W.monsterKmh}km/h速い。変化球・スタミナ・肩・フォームは95以上、制球は90以上で入学する、全国で5年に1人の投手`),
  MONSTER_B: T('怪物打者', 'PLUS', ['BAT'], 0, 0, 'いつも', 'ミート力・長打力・選球眼が、すべて96以上で入学する。全国で5年に1人の打者'),

  PULL: T('プルヒッター', 'PLUS', ['BAT'], 10, 1.5, '打ったとき', '引っ張った打球が多くなる'),
  ARTIST: T('アーティスト', 'PLUS', ['BAT'], 7, 1, 'フライを打ったとき', '打球が、いちばん遠くへ飛ぶ25〜30度に上がりやすく、少し速い'),
  CHANCE_UP: T('チャンス○', 'PLUS', ['BAT'], 9, 1.5, '二塁か三塁に走者がいる打席', `ミート力と選球眼が${W.chance}上がる`, 'CHANCE_DOWN'),
  CHANCE_DOWN: T('チャンス×', 'MINUS', ['BAT'], 8, 1.5, '二塁か三塁に走者がいる打席', `ミート力と選球眼が${W.chance}下がる`, 'CHANCE_UP'),
  OPPO: T('流し○', 'PLUS', ['BAT'], 7, 1, '外角の球を打つとき', `ミート力が${W.away}上がり、逆方向へ強い打球を打てる`),
  PRESENCE: T('威圧感', 'PLUS', ['BAT', 'PIT'], 4, 4, '打席に立つとき・マウンドにいるとき', `相手をひるませる。打者なら相手投手の制球とキレ、投手なら相手打者のミート力と選球眼が${W.presence}下がる`),
  PINCH_HIT: T('代打○', 'PLUS', ['BAT'], 7, 0, '代打で出た打席', `ミート力・長打力・選球眼が${W.pinchHit}上がる`),
  BEHIND: T('逆境○', 'PLUS', ['BAT', 'PIT'], 6, 6, 'チームが負けているとき', `打者ならミート力・長打力・選球眼、投手なら制球とキレが${W.behind}上がる`),
  HIGH_BALL: T('ハイボールヒッター', 'PLUS', ['BAT'], 6, 1, '高めの球を打つとき', `ミート力が${W.high}上がる`),
  LOW_BALL: T('ローボールヒッター', 'PLUS', ['BAT'], 6, 1, '低めの球を打つとき', `ミート力が${W.course}上がる`),
  LOADED: T('満塁男', 'PLUS', ['BAT'], 5, 1, '満塁の打席', `ミート力・長打力・選球眼が${W.loaded}上がる`),
  FIRST_BALL: T('初球○', 'PLUS', ['BAT'], 6, 1, '打席の1球目を打つとき', `ミート力が${W.first}上がる`),
  STICKY: T('粘り打ち', 'PLUS', ['BAT'], 6, 1, '2ストライクに追い込まれてから', `ミート力が${W.twoStrikes}上がり、しぶとく当てる`, 'WHIFF'),
  WHIFF: T('三振ぐせ', 'MINUS', ['BAT'], 7, 1, '2ストライクに追い込まれてから', `大振りになり、ミート力が${W.twoStrikes}下がる`, 'STICKY'),
  VS_LEFT: T('左投手○', 'PLUS', ['BAT'], 6, 0.5, '左投手と対戦する打席', `ミート力が${W.leftArm}上がる`),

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

  LEAD_PLUS: T('リード＋', 'PLUS', ['CAT'], 0, 0, '捕手として守っているとき', `投手が投げやすくなり、制球が${W.lead}上がる。能力の「リード」とは別に働く`),

  STEAL_UP: T('盗塁○', 'PLUS', ['RUN'], 7, 0.5, '盗塁するとき', `スタートが${W.startSec}秒早い。走力は変わらない`, 'STEAL_DOWN'),
  STEAL_DOWN: T('盗塁×', 'MINUS', ['RUN'], 6, 0.5, '盗塁するとき', `スタートが${W.startSec}秒遅れる。走力は変わらない`, 'STEAL_UP'),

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
/** 捕手だけに付く特性は、捕手が少ない分だけ重くする */
const CATCHER_WEIGHT = 14;

/** その守備位置の選手に付く特性と、付きやすさ */
export const traitPool = (position: Position): (readonly [TraitId, number])[] => TRAIT_IDS
  .map((id) => [id, id === 'LEAD_PLUS' ? (position === 'C' ? CATCHER_WEIGHT : 0) : position === 'P' ? TRAITS[id].pit : TRAITS[id].bat] as const)
  .filter(([, w]) => w > 0);

/** 今の特性に加えられるか。同じものと、相反するものは付けない */
export const canAdd = (have: readonly TraitId[], id: TraitId): boolean => !have.includes(id) && !have.some((t) => traitDef(id).against === t);

/** 新入生に、生まれつきの特性を付ける。能力は見ない。能力を決める乱数とは別の枝を渡す */
export function rollTraits(position: Position, rng: Rng): TraitId[] {
  if (!rng.chance(TRAIT_RATE)) return [];
  const out: TraitId[] = [];
  for (let n = rng.weighted(HOW_MANY); n > 0; n--) out.push(rng.weighted(traitPool(position).filter(([id]) => canAdd(out, id))));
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
}
type BatUp = { contact: number; power: number; eye: number };
type PitUp = { control: number; breaking: number };

/** 打者の能力に足す値。pitcher の威圧感も入れる */
export function batterUp(batter: Holder, pitcher: Pick<Player, 'traits' | 'throws'>, at: AtBat): BatUp {
  const up = { contact: 0, power: 0, eye: 0 };
  if (hasTrait(pitcher, 'PRESENCE')) up.contact -= W.presence, up.eye -= W.presence;
  if (!batter.traits.length) return up;
  const has = (id: TraitId) => hasTrait(batter, id);
  const add = (v: number, keys: readonly (keyof BatUp)[]) => { for (const k of keys) up[k] += v; };
  if (at.scoring && has('CHANCE_UP')) add(W.chance, ['contact', 'eye']);
  if (at.scoring && has('CHANCE_DOWN')) add(-W.chance, ['contact', 'eye']);
  if (at.loaded && has('LOADED')) add(W.loaded, ['contact', 'power', 'eye']);
  if (at.pinchHit && has('PINCH_HIT')) add(W.pinchHit, ['contact', 'power', 'eye']);
  if (at.lead < 0 && has('BEHIND')) add(W.behind, ['contact', 'power', 'eye']);
  if (pitcher.throws === 'L' && has('VS_LEFT')) add(W.leftArm, ['contact']);
  return up;
}

/** 投手の制球とキレに足す値。打者の威圧感と、捕手のリード＋も入れる */
export function pitcherUp(pitcher: Holder, batter: Holder, catcher: Holder | null | undefined, at: AtBat): PitUp {
  const up = { control: 0, breaking: 0 };
  const both = (v: number) => { up.control += v; up.breaking += v; };
  if (hasTrait(batter, 'PRESENCE')) both(-W.presence);
  if (hasTrait(catcher, 'LEAD_PLUS')) up.control += W.lead;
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
  return up;
}

/** ドクターK。追い込んでからの変化球のキレに足す値 */
export const finishSharp = (pitcher: Holder, strikes: number, isBreaking: boolean): number => (strikes === 2 && isBreaking && hasTrait(pitcher, 'DR_K') ? W.strikeoutSharp : 0);

/** 高めと低めの境（ホームベースの上での球の高さ、m） */
const HIGH_Z = 0.84;
const LOW_Z = 0.64;
/** この1球への、ミート力に足す値。away は外角の球か */
export function contactOnPitch(batter: Holder, ball: { balls: number; strikes: number; plateZ: number; away: boolean }): number {
  if (!batter.traits.length) return 0;
  const has = (id: TraitId) => hasTrait(batter, id);
  return (ball.plateZ >= HIGH_Z && has('HIGH_BALL') ? W.high : 0) + (ball.plateZ <= LOW_Z && has('LOW_BALL') ? W.course : 0)
    + (ball.balls === 0 && ball.strikes === 0 && has('FIRST_BALL') ? W.first : 0)
    + (ball.strikes === 2 ? (has('STICKY') ? W.twoStrikes : 0) - (has('WHIFF') ? W.twoStrikes : 0) : 0)
    + (ball.away && has('OPPO') ? W.away : 0);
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
export const quickSec = (pitcher: Holder): number => (hasTrait(pitcher, 'QUICK_UP') ? -W.quickSec : hasTrait(pitcher, 'QUICK_DOWN') ? W.quickSec : 0);

/** けがのしやすさの倍率 */
export const injuryRate = (p: Holder): number => (hasTrait(p, 'FRAIL') ? W.frail : hasTrait(p, 'TOUGH') ? W.tough : 1);
/** 疲れていなくても、練習でけがをする割合（虚弱体質だけ） */
export const frailRate = (p: Holder): number => (hasTrait(p, 'FRAIL') ? W.frailOwn : 0);
/** けがが、1日で何日分治るか */
export const healSpeed = (p: Holder): number => (hasTrait(p, 'TOUGH') ? W.toughHeal : 1);

/**
 * 他校どうしの簡易計算（matchSim.ts）で使う、1打席をならした効果。場面で決まるものは batterUp と pitcherUp をそのまま使い、
 * 1球ごとに決まるものだけを、エンジンの試合で数えた割合でならす。
 */
export function simUp(batter: Holder, pitcher: Holder): { contact: number; breaking: number; homer: number; hit: number } {
  const b = (id: TraitId) => (batter.traits.length && hasTrait(batter, id) ? 1 : 0);
  const p = (id: TraitId) => (pitcher.traits.length && hasTrait(pitcher, id) ? 1 : 0);
  return {
    // 高め・低め・外角・初球・追い込まれてからの球が、振った球に占める割合
    contact: 0.3 * W.high * b('HIGH_BALL') + 0.38 * W.course * b('LOW_BALL') + 0.18 * W.first * b('FIRST_BALL') + 0.5 * W.twoStrikes * (b('STICKY') - b('WHIFF')) + 0.4 * W.away * b('OPPO'),
    // 追い込んでからの変化球の分
    breaking: 0.3 * W.strikeoutSharp * p('DR_K'),
    // 打球の速さと角度の違いは、本塁打と安打の出やすさ（ロジスティック回帰の値）に直す
    homer: 0.55 * (p('LIGHT') - p('HEAVY')) + 0.25 * p('GOPHER') + 0.3 * b('ARTIST') + 0.1 * b('PULL'),
    hit: 0.06 * (p('LIGHT') - p('HEAVY')) + 0.02 * p('GOPHER') + 0.04 * b('OPPO'),
  };
}

/** 能力に足して、0〜100に収める */
export const plus = (value: number, up: number): number => (up ? clamp(value + up, Math.min(0, value), Math.max(100, value)) : value);
