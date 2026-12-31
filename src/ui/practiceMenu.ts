/** 練習メニューの見せ方（名前・絵・説明・色）と、選ぶときの分類 */
import { AUTO_IDS, baseMenu, isAuto, type AutoId, type DrillId, type MenuId } from '../core/drills';
import type { TeamTheme } from '../core/weekPlan';

export interface MenuLook { icon: string; title: string; sub: string }

const DRILL_LOOK: Record<DrillId, MenuLook> = {
  CONTACT: { icon: '🏏', title: 'ミート', sub: 'ティー打撃。ミート力が大きく伸び、選球眼も少し' },
  POWER: { icon: '💥', title: '長打', sub: 'ロングティー。長打力が大きく伸び、ミート力も少し' },
  EYE: { icon: '👁', title: '選球眼', sub: '見きわめ打撃。選球眼が大きく伸びる。疲れは少ない' },
  CATCH: { icon: '🧤', title: '捕球', sub: 'ノック。捕球力が大きく伸び、反応速度も少し' },
  REACTION: { icon: '⚡', title: '反応', sub: '近い距離のノック。反応速度が大きく伸びる' },
  JUDGE: { icon: '🧠', title: '判断', sub: '場面を決めたノック。判断力が大きく伸びる。疲れは少ない' },
  SPRINT: { icon: '🏃', title: '走力', sub: 'ダッシュとベースランニング。走力と加速が伸びる' },
  ARM: { icon: '☄️', title: '肩', sub: '遠投。肩の強さが大きく伸びる' },
  CONTROL: { icon: '🎯', title: '制球', sub: '的をねらう投球。コントロールが大きく伸びる' },
  VELOCITY: { icon: '🔥', title: '球速', sub: '全力の投げ込み。投球フォームと肩が伸び、球が速くなる' },
  BREAKING: { icon: '🌀', title: '変化球全般', sub: '投げられる変化球を、まんべんなく投げ込む。全部のキレが少しずつ上がる' },
  POLISH: { icon: '💎', title: '変化球練習', sub: '1つの球種だけを投げ込み、その制球とキレを大きく伸ばす。球種は「球種」で選ぶ' },
  LEAD: { icon: '🧩', title: '配球', sub: '捕手の配球の勉強。リードが大きく伸び、判断力も少し。疲れは少ない' },
  NEWPITCH: { icon: '✨', title: '新球種', sub: '新しい変化球を覚える練習。覚える球種は「球種」で選ぶ' },
  STAMINA: { icon: '👟', title: '走り込み', sub: '長い距離を走る。スタミナが大きく伸びる。疲れやすい' },
  WEIGHT: { icon: '🏋️', title: '筋トレ', sub: 'ウエイト。長打力と肩の強さが伸びる。疲れやすい' },
  GUTS: { icon: '🥵', title: '特守', sub: '猛ノック。度胸が大きく伸び、捕球力も少し。とても疲れる' },
};
const AUTO_LOOK: Record<AutoId, MenuLook> = {
  AUTO_GOOD: { icon: '🌟', title: '長所', sub: 'おまかせ。部員ごとに、得意な能力を3つ選んで日替わりで伸ばす' },
  AUTO_WEAK: { icon: '🩹', title: '短所', sub: 'おまかせ。部員ごとに、苦手な能力を3つ選んで日替わりで伸ばす' },
  AUTO_EVEN: { icon: '⚖️', title: '均等', sub: 'おまかせ。全部の能力を順番に、まんべんなく伸ばす' },
};
const BUNT: MenuLook = { icon: '🥢', title: 'バント', sub: 'バント練習。早くうまくなり、疲れは少ない。度胸も少し伸びる' };
const BODY: MenuLook = { icon: '💪', title: '体力', sub: '度胸とスタミナ、少し長打・肩・走力も。とても疲れる' };
const REST: MenuLook = { icon: '🍵', title: '休養', sub: '休む。疲労が約40%抜ける' };

/** 野手全体の1日 */
export const THEME_LOOK: Record<TeamTheme, MenuLook> = {
  ...DRILL_LOOK, ...AUTO_LOOK, BUNT, REST, PHYSICAL: BODY,
  BATTING: { icon: '⚾', title: '打撃', sub: '全員で打撃。ミート・長打力・選球眼が、まとめて伸びる' },
  DEFENSE: { icon: '🧤', title: '守備', sub: '内野手と捕手は内野、外野手は外野の守備' },
  AUTO: { icon: '🔀', title: '分かれて', sub: '打撃と守備の、半分ずつに分かれる' },
};
/** 部員1人の1日 */
export const MENU_LOOK: Record<MenuId, MenuLook> = {
  ...DRILL_LOOK, ...AUTO_LOOK, BUNT, REST, PHYSICAL: BODY,
  BATTING: { icon: '⚾', title: '打撃', sub: '打撃練習。ミート・長打力・選球眼が、まとめて伸びる' },
  INFIELD: { icon: '🧤', title: '内野', sub: '内野の守備。捕球・反応・判断・制球が、まとめて伸びる' },
  OUTFIELD: { icon: '🏟️', title: '外野', sub: '外野の守備と走塁。走力と肩が、まとめて伸びる' },
  PITCHING: { icon: '🥎', title: '投球', sub: '投げ込み。肩・フォーム・制球・変化球が、まとめて伸びる' },
};

/** 色分け（app.css の mn-）。細かい練習は、もとの練習と同じ色 */
export const menuTone = (m: MenuId): string => `mn-${isAuto(m) ? 'AUTO' : baseMenu(m)}`;
export const themeTone = (t: TeamTheme): string => (t === 'AUTO' || t === 'DEFENSE' ? `th-${t}` : menuTone(t));

export type MenuGroup = 'WIDE' | 'BAT' | 'FIELD' | 'PITCH' | 'BODY' | 'AUTO';
export const GROUP_LABELS: Record<MenuGroup, string> = { WIDE: 'まとめて', BAT: '打撃', FIELD: '守備・走塁', PITCH: '投球', BODY: '体づくり', AUTO: 'おまかせ' };
const FINE: Record<Exclude<MenuGroup, 'WIDE'>, readonly (DrillId | AutoId | 'BUNT')[]> = {
  BAT: ['CONTACT', 'POWER', 'EYE', 'BUNT'],
  FIELD: ['CATCH', 'REACTION', 'JUDGE', 'SPRINT', 'ARM', 'LEAD'],
  PITCH: ['CONTROL', 'VELOCITY', 'BREAKING', 'POLISH', 'NEWPITCH'],
  BODY: ['STAMINA', 'WEIGHT', 'GUTS'],
  AUTO: AUTO_IDS,
};
/** 分類ごとの練習。休養は、どの分類からも選べる */
export const themesIn = (g: MenuGroup): TeamTheme[] => [...(g === 'WIDE' ? (['BATTING', 'DEFENSE', 'PHYSICAL', 'AUTO'] as const) : FINE[g]), 'REST'];
export const pitcherMenusIn = (g: MenuGroup): MenuId[] => [...(g === 'WIDE' ? (['PITCHING', 'BATTING', 'INFIELD', 'PHYSICAL'] as const) : FINE[g]), 'REST'];
export const menusIn = (g: MenuGroup): MenuId[] => [...(g === 'WIDE' ? (['BATTING', 'INFIELD', 'OUTFIELD', 'PITCHING', 'PHYSICAL'] as const) : FINE[g]), 'REST'];
export const FIELDER_GROUPS: readonly MenuGroup[] = ['WIDE', 'BAT', 'FIELD', 'BODY', 'AUTO'];
export const PITCHER_GROUPS: readonly MenuGroup[] = ['WIDE', 'PITCH', 'BAT', 'FIELD', 'BODY', 'AUTO'];
export const ALL_GROUPS: readonly MenuGroup[] = ['WIDE', 'BAT', 'FIELD', 'PITCH', 'BODY', 'AUTO'];
/** おまかせの方針の、長い名前 */
export const AUTO_NAMES: Record<AutoId, string> = { AUTO_GOOD: '長所をのばす', AUTO_WEAK: '短所を克服', AUTO_EVEN: 'まんべんなく' };
