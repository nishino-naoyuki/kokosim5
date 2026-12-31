import { createAbilities, pitchVelocity } from './abilities';
import { Rng } from './rng';
import type { MonsterKind, Player, SchoolMaster } from './types';

/**
 * 「5年に1人の怪物」システム（設計書 3.2.1）。
 * 1人の新入生が怪物である確率は「1年間の入学者数×5」分の1。全国を合わせると、5年に1度、どこかの高校に1人だけ入る。
 * 学校の強さは関係なく、どの高校も同じ確率（自校も含む）。
 */
export const MONSTER_ANNUAL_PROBABILITY = 0.2;
export const FRESHMEN_PER_SCHOOL = 10;

export interface MonsterAssignment {
  kind: MonsterKind;
  schoolId: string;
  /** その学年内の何番目の新入生か（0〜9） */
  slot: number;
}

/**
 * その年に怪物が誕生するか、誕生する場合はどの学校のどの枠かを決定する。
 * スカウト契約の有無に関わらず抽選は全校一様（安売りしない）。
 */
export function rollAnnualMonster(
  schools: readonly Pick<SchoolMaster, 'id'>[],
  year: number,
  worldSeed: string | number,
): MonsterAssignment | null {
  if (schools.length === 0) return null;
  const rng = new Rng(`${worldSeed}/monster/${year}`);
  if (!rng.chance(MONSTER_ANNUAL_PROBABILITY)) return null;
  const kind: MonsterKind = rng.chance(0.5) ? 'PITCHER' : 'BATTER';
  const school = schools[rng.int(0, schools.length - 1)];
  return { kind, schoolId: school.id, slot: rng.int(0, FRESHMEN_PER_SCHOOL - 1) };
}

/** 怪物としての初期能力・性格・成長タイプ・特性を選手へ上書きする（1年4月時点）。 */
export function applyMonster(player: Pick<Player, 'position' | 'traits' | 'abilities' | 'personality' | 'growthType' | 'monster'>, kind: MonsterKind, rng: Rng): void {
  const a = createAbilities(0);
  const base = (lo: number, hi: number) => rng.float(lo, hi);

  if (kind === 'PITCHER') {
    // 肩・フォーム・変化球・スタミナは95以上、制球は90以上。相手校の部員の上限（97）を超えない範囲で決める。
    // 肩とフォームから出る球速は160〜162km/hで、特性の +5km/h を足すと、1年生から165km/hを超える
    a.arm = base(95, 97);
    a.form = base(95, 97);
    a.control = base(90, 94);
    a.stamina = base(95, 97);
    a.breaking = base(95, 97);
    a.guts = base(70, 85);
    a.power = base(40, 55);
    a.contact = base(40, 55);
    a.eye = base(40, 55);
    a.speed = base(50, 65);
    a.accel = base(50, 65);
    a.fielding = base(55, 70);
    a.judgment = base(60, 75);
    a.reaction = base(55, 70);
    player.position = 'P';
    player.traits = ['MONSTER_P'];
  } else {
    a.power = base(96, 97);
    a.contact = base(96, 97);
    a.speed = base(75, 82);
    a.accel = base(72, 80);
    a.arm = base(72, 80);
    a.fielding = base(72, 80);
    a.eye = base(96, 97);
    a.guts = base(85, 92);
    a.judgment = base(70, 82);
    a.reaction = base(72, 82);
    a.control = base(40, 55);
    a.form = base(40, 55);
    a.breaking = base(30, 45);
    a.stamina = base(65, 80);
    if (player.position === 'P') player.position = 'CF';
    player.traits = ['MONSTER_B'];
  }
  a.bunt = base(40, 60);
  a.lead = player.position === 'C' ? base(55, 70) : base(15, 30);
  player.abilities = a;
  player.personality = 'GENIUS';
  player.growthType = rng.chance(0.5) ? 'SUPER_EARLY' : 'NORMAL';
  player.monster = kind;
}

/** 怪物投手の素の最高球速（検証・表示用） */
export function monsterVelocity(player: Player): number {
  return pitchVelocity(player.abilities.arm, player.abilities.form, player.traits);
}
