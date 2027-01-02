import type { SockType } from './socks';
import type { UniformPattern } from './uniformLines';
/**
 * 選手・学校のドメイン型定義。
 * 設計書 2.1（育成）/ 3.1〜3.2（学校・新入生）/ player_character_design.md に準拠。
 */

/** 選手能力（全項目 0〜100）。球速は肩×フォームから算出（abilities.ts）。 */
export const ABILITY_KEYS = [
  'power', // 長打力
  'contact', // ミート力
  'eye', // 選球眼
  'speed', // 走力
  'accel', // 加速（隠しパラメータ）
  'fielding', // 捕球力
  'guts', // 度胸
  'arm', // 肩の強さ
  'control', // コントロール
  'form', // 投球フォーム
  'judgment', // 判断力
  'reaction', // 反応速度
  'breaking', // 変化球キレ（平均）
  'stamina', // スタミナ・基礎体力
  'bunt', // バント（保存した配列の並びを変えないよう、あとから足した能力は最後に置く）
  'lead', // 捕手リード（配球）
] as const;
export type AbilityKey = (typeof ABILITY_KEYS)[number];
export type Abilities = Record<AbilityKey, number>;

/** 能力の呼び名。画面では3文字にそろえ（フォームだけは、分かりやすさを優先して4文字）、2文字のものは、一覧に出すときだけ真ん中を空ける（format.ts の abilityName） */
export const ABILITY_LABELS: Record<AbilityKey, string> = {
  power: '長打力',
  contact: 'ミート',
  eye: '選球眼',
  speed: '走力',
  accel: '加速',
  fielding: '捕球力',
  guts: '度胸',
  arm: '肩力',
  control: '制球',
  form: 'フォーム',
  judgment: '判断力',
  reaction: '反応力',
  breaking: '変化球',
  stamina: '持久力',
  bunt: 'バント',
  lead: 'リード',
};

/** 10大性格 */
export type Personality =
  | 'DILIGENT' // 努力家
  | 'HOTBLOODED' // 熱血漢
  | 'COOL' // 冷静・クール
  | 'CRAFTSMAN' // 職人気質
  | 'COMPETITIVE' // 負けず嫌い
  | 'SHOWOFF' // お調子者
  | 'LEADER' // キャプテン肌
  | 'MYPACE' // マイペース
  | 'SHY' // 内気・シャイ
  | 'GENIUS'; // 天才肌

/** 5大成長タイプ */
export type GrowthType = 'SUPER_EARLY' | 'EARLY' | 'NORMAL' | 'LATE' | 'SUPER_LATE';

export type Grade = 1 | 2 | 3;

export type Position = 'P' | 'C' | '1B' | '2B' | '3B' | 'SS' | 'LF' | 'CF' | 'RF' | 'DH';

export type Handedness = 'R' | 'L';
export type BatSide = 'R' | 'L' | 'S';

/** 練習メニュー */
export type TrainingMenu = 'BATTING' | 'BUNT' | 'INFIELD' | 'OUTFIELD' | 'PITCHING' | 'PHYSICAL' | 'REST';

export type InjurySeverity = 'MINOR' | 'MODERATE' | 'SEVERE';

export interface Injury {
  severity: InjurySeverity;
  /** 残り治療日数 */
  daysRemaining: number;
  /** 発症時の総治療日数 */
  totalDays: number;
  /** けがではない休み。COLD＝風邪、STUDY＝補習。省けばけが */
  kind?: 'COLD' | 'STUDY';
}

/** 怪物ルーキー種別 */
export type MonsterKind = 'PITCHER' | 'BATTER';

export interface PlayerName {
  family: string;
  given: string;
  /** 読みがな（「さとう けんたろう」） */
  kana?: string;
}

/** 監督が決めた、選手1人のフォーム。form は型、edits は型ごとの「元の形との差」（JSON保存可能） */
export interface FormChoice {
  form: string;
  edits: Partial<Record<string, { t: number; joints: Partial<Record<string, number[]>> }[]>>;
}
/** 決めていない方は、生まれつきのフォームのまま */
export interface PlayerForms {
  pitching?: FormChoice;
  batting?: FormChoice;
}

export interface Player {
  id: string;
  name: PlayerName;
  /** 64bit の顔シード（16桁の16進文字列。JSON保存可能） */
  faceSeed: string;
  grade: Grade;
  position: Position;
  throws: Handedness;
  bats: BatSide;
  personality: Personality;
  growthType: GrowthType;
  abilities: Abilities;
  /** 調子 -5〜+5 */
  condition: number;
  /** 疲労度 0〜100 */
  fatigue: number;
  injury: Injury | null;
  /** 特性の番号（core/traits.ts の TraitId） */
  traits: string[];
  monster?: MonsterKind;
  /** 監督の評判を聞いて、県外から入ってきた部員の出身（都道府県） */
  from?: string;
  /** 能力ごとの限界。自校の部員だけが持つ（core/potential.ts） */
  potential?: Abilities;
  /** 成長の速さ（PACES の番号）。自校の部員だけが持つ */
  pace?: number;
  /** 練習中の新しい球種と、進み具合（0〜100）。core/pitchTypes.ts */
  learning?: { type: string; progress: number };
  /** 練習で覚えた球種 */
  learned?: string[];
  /** 変化球練習でみがいた分。球種ごとの、制球とキレに足す値（core/pitchTypes.ts） */
  polish?: Record<string, { control: number; sharp: number }>;
  /** 変化球練習でみがく球種。省くと、いちばんキレる変化球 */
  polishing?: string;
  /** 監督が変えたフォーム。投球の型だけは能力の補正になる（core/pitchingForm.ts）。打撃の型とコマごとの直しは見た目だけ */
  forms?: PlayerForms;
}

/** ユニフォームデザイン（設計書 2.1 UniformDesign） */
export type { UniformPattern };

export interface UniformDesign {
  /** 柄と線（uniformLines.ts） */
  style: UniformPattern;
  capColor: string;
  capBrimColor?: string;
  helmetColor?: string;
  shirtColor: string;
  pantsColor: string;
  underShirtColor: string;
  accentLineColor?: string;
  /** ソックスのデザイン（socks.ts） */
  socksType: SockType;
  socksBaseColor: string;
  socksLineColor?: string;
  /** ソックスの2色目の線の色。なければ、線は1色 */
  socksTrimColor?: string;
  numberColor: string;
}

/** 試合に渡すユニフォーム。4色だけでも動き、柄や線の色があれば試合の3Dにもそのまま出る */
export type TeamUniform = Pick<UniformDesign, 'capColor' | 'shirtColor' | 'pantsColor' | 'underShirtColor'> & Partial<UniformDesign>;

/** 全国高校マスタ（設計書 3.x / school_master_and_tournament_specification.md 2.1） */
export interface SchoolMaster {
  id: string;
  name: string;
  prefecture: string;
  district: string;
  isPublic: boolean;
  /** 基準戦力値 0〜100 */
  baseRating: number;
  /** 戦力安定度 0〜100 */
  stability: number;
  /** 名声度 0〜100（Rank E〜S） */
  reputation: number;
  uniform: UniformDesign;
}

export type ReputationRank = 'SS' | 'S' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

/** 名声の下限。高校のランク（schoolPower.ts の RANK_FLOOR）と、だいたい同じ割合になるように区切る */
export const REPUTATION_FLOOR: readonly [ReputationRank, number][] = [['SS', 97], ['S', 82], ['A', 66], ['B', 48], ['C', 35], ['D', 25], ['E', 16], ['F', 10], ['G', 0]];

export function reputationRank(reputation: number): ReputationRank {
  return REPUTATION_FLOOR.find(([, min]) => reputation >= min)?.[0] ?? 'G';
}
