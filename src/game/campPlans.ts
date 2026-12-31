import type { Practice } from '../core/drills';

/** 合宿の特別メニューときつさの表。どこからでも読めるよう、ほかの処理を読み込まない */
export const CAMP_COURSES = {
  RUN: { label: '走り込み', icon: '🏃', note: '走力・スタミナ・度胸', menus: ['STAMINA', 'SPRINT', 'GUTS'], pitcher: ['STAMINA', 'GUTS', 'SPRINT'] },
  BAT: { label: '打ち込み', icon: '🏏', note: 'ミート力・長打力・選球眼（投手は投げ込み）', menus: ['CONTACT', 'POWER', 'EYE'], pitcher: ['CONTROL', 'BREAKING', 'VELOCITY'] },
  DEF: { label: '守備特訓', icon: '🧤', note: '捕球力・反応速度・肩（投手は制球）', menus: ['CATCH', 'REACTION', 'ARM'], pitcher: ['CONTROL', 'CATCH', 'BREAKING'] },
  ALL: { label: '総合', icon: '⚾', note: '走・攻・守を日替わりで', menus: ['CONTACT', 'CATCH', 'STAMINA', 'POWER', 'REACTION'], pitcher: ['CONTROL', 'STAMINA', 'BREAKING', 'VELOCITY', 'GUTS'] },
} as const satisfies Record<string, { label: string; icon: string; note: string; menus: readonly Practice[]; pitcher: readonly Practice[] }>;
export type CampCourse = keyof typeof CAMP_COURSES;

export const CAMP_HARD = {
  LIGHT: { label: '軽め', rate: 2, tired: 0.8, hurt: 0, rest: 60, note: '伸び2倍。疲れにくい' },
  NORMAL: { label: 'ふつう', rate: 3.2, tired: 1.1, hurt: 0.001, rest: 70, note: '伸び3.2倍。疲れは少し多い' },
  HARD: { label: '追い込み', rate: 4.5, tired: 1.4, hurt: 0.004, rest: 88, note: '伸び4.5倍。疲れがたまり、けがも出やすい' },
} as const;
export type CampLoad = keyof typeof CAMP_HARD;
