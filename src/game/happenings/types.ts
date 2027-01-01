import type { GameDate } from '../../core/calendar';
import type { BreakingPitch } from '../../core/pitchTypes';
import type { Rng } from '../../core/rng';
import type { TraitId } from '../../core/traits';
import type { AbilityKey, Player } from '../../core/types';
import type { Alumnus } from '../alumni';
import type { GameState } from '../state';
import type { ArtName } from './art';
import type { RivalFace } from '../rivals';
import type { Said } from '../wordPool';

/** 日程を進める中で起きるできごと（季節・部員・お金・卒業生など）。進め方は engine.ts */

/** 結果の小さな札。「山田 ミート力 +1.4」 */
export interface Chip { text: string; tone: 'up' | 'down' | 'money' | 'info' }

/** 1回分のできごと。中身を作った時の言葉と結果を残すので、読み直しても同じものが出る */
export interface Card {
  key: string;
  id: string;
  date: string;
  /** 出てくる部員 */
  who: string[];
  /** 訪ねてきた卒業生 */
  ob?: Alumnus;
  /** できごとの文。«» は太字にする名前 */
  open: string;
  /** 監督が選んだもの */
  choice?: string;
  /** 結果。選ぶ前は無い */
  result?: { text: string; chips: Chip[]; art?: ArtName };
  /** お礼や寄付の額・順位など */
  gift?: Gift;
  /** あいさつに来たライバル監督 */
  rival?: RivalFace;
}

/** 商店街からの寄付の予定 */
export interface Gift { key: string; date: string; kind: 'PREF' | 'KOSHIEN_ENTRY' | 'SENBATSU_ENTRY' | 'NATIONAL'; title: string; place: number; amount: number }

export interface Boost { from: string; until: string; rate: number; keys?: AbilityKey[]; label: string }

export interface HappenState {
  /** この日までの分は、もう調べた。同じ日を2度調べない */
  upto: string;
  /** 監督の返事か、読むのを待っているもの */
  waiting: Card[];
  /** 進行を止めなかった小さなできごと。次に画面を開いたときに、まとめて見せる */
  news: Card[];
  /** 行事や試合と重なって、先送りした予定 */
  late: { key: string; group: string; tries: number }[];
  /** できごとごとの、最後に起きた年度 */
  last: Record<string, number>;
  /** 言葉ごとの、使った数 */
  said: Said;
  boosts: Boost[];
  gifts: Gift[];
  /** 寄付を決めた大会 */
  given: string[];
  /** 買った宝くじ */
  lotto?: { year: number; n: number };
  /** 前に来た卒業生 */
  lastOb?: string;
  /** できごとを起こさない（計測と確認用） */
  off?: boolean;
}

/** 起きるかどうかを決めるときに見るもの */
export interface Ctx {
  s: GameState;
  date: GameDate;
  /** 年度 */
  year: number;
  rng: Rng;
  /** けがをしていない、学校にいる部員 */
  men: Player[];
  /** 次の公式戦までの日数。冬は春の大会まで */
  toMatch: () => number;
  /** 条件に合う部員を n 人選ぶ。足りなければ null */
  some: (n: number, ok?: (p: Player) => boolean) => Player[] | null;
}

/** 結果を作る道具 */
export interface Fx {
  s: GameState;
  date: GameDate;
  rng: Rng;
  who: Player[];
  /** 動ける部員全員 */
  men: Player[];
  ob?: Alumnus;
  gift?: Gift;
  rival?: RivalFace;
  say: (lines: readonly string[]) => void;
  up: (p: Player, key: AbilityKey, amount: number) => void;
  /** 全員（または list）の能力。札は1枚にまとめる */
  team: (keys: AbilityKey | AbilityKey[], amount: number, list?: Player[], label?: string) => void;
  cond: (p: Player | Player[], n: number, label?: string) => void;
  tired: (p: Player | Player[], n: number, label?: string) => void;
  money: (n: number) => void;
  /** 練習を休む。大会が近いときは、休まずにすむ */
  out: (p: Player, days: number, kind?: 'COLD' | 'STUDY') => boolean;
  /** しばらくの間、練習の効き目が上がる */
  boost: (days: number, rate: number, label: string, keys?: AbilityKey[]) => void;
  pitch: (p: Player, type: BreakingPitch) => void;
  /** 特性を付ける・消す */
  trait: (p: Player, id: TraitId, on: boolean) => void;
  /** 覚醒。限界も能力も、いっしょに上がる */
  awake: (p: Player, keys: readonly AbilityKey[], amount: number) => void;
  /** 知らせだけの札 */
  note: (text: string) => void;
  /** 結果の絵を差し替える */
  art: (name: ArtName) => void;
}

export interface Choice {
  id: string;
  label: string;
  /** 何が起こりそうか */
  note: string;
  cost?: number;
  /** 選べるとき */
  ok?: (s: GameState, card: Card) => boolean;
  run: (fx: Fx) => void;
}

export interface Happening {
  id: string;
  title: string;
  icon: string;
  /** 絵の名前（public/events/） */
  art: ArtName;
  /** 起きる月。group があるときは省ける */
  m?: readonly number[];
  /** 起きやすさ。ふつうは 1 */
  w?: number;
  /** 決まった時期の枠の名前。無ければ、毎月の枠で起きる */
  group?: string;
  /** 同じ年度に何度も起きてよい */
  again?: boolean;
  /** 選ぶものが無くても、日程を止めて知らせる */
  stop?: boolean;
  when?: (c: Ctx) => boolean;
  /** 出てくる部員の人数か、選び方 */
  cast?: number | ((c: Ctx) => Player[] | null);
  /** 訪ねてくる卒業生 */
  ob?: 'P' | 'BAT' | 'ANY';
  open: readonly string[];
  choices?: readonly Choice[];
  /** 返事を待たずに進んだときの選び方。無ければ最後の選択肢 */
  usual?: string;
  run?: (fx: Fx) => void;
}
