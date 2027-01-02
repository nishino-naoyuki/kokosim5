import { hash32 } from '../core/hash';
import { overall } from '../core/lineup';
import { generateUniqueName } from '../core/names';
import { pitchTypesOf } from '../core/pitchTypes';
import { Rng } from '../core/rng';
import { ABILITY_KEYS, type AbilityKey, type Player, type Position } from '../core/types';
import { totalsOf } from './history';
import { draftedPick, draftOf } from './proDraft';
import type { GameState } from './state';
import { PRO_CLUBS } from '../data/proClubs';

/** 卒業後の進路。画面の「卒業式」と、OBが訪ねてくるイベントで同じものを使う。プロへ進むのは、ドラフト会議で指名された選手だけ */
export type Career = 'PRO' | 'COMPANY' | 'COLLEGE' | 'SHOP' | 'OFFICE';
export function careerOf(s: Pick<GameState, 'date' | 'proDraft'>, p: Player): Career {
  const ov = overall(p);
  // 会議を行う前の版で秋を過ぎたセーブは、これまでどおり力で決める
  if (draftOf(s) ? draftedPick(s, p.id) : ov >= 78 || p.monster) return 'PRO';
  if (ov >= 65) return 'COMPANY';
  if (ov >= 52) return 'COLLEGE';
  return hash32(p.id) % 2 === 0 ? 'SHOP' : 'OFFICE';
}
export const CAREER_WORD: Record<Career, string> = {
  PRO: 'プロ野球の選手', COMPANY: '社会人野球の選手', COLLEGE: '大学の野球部員', SHOP: 'スポーツ用品店の店員', OFFICE: '町の役場の職員',
};

/** 卒業生の控え。訪ねてくるときに、在学中の守備位置・能力・成績をそのまま使う */
export interface Alumnus {
  id: string;
  family: string;
  given: string;
  faceSeed: string;
  position: Position;
  personality: Player['personality'];
  /** 卒業した年（3月） */
  year: number;
  career: Career;
  /** プロへ進んだ人の球団 */
  club?: string;
  /** 卒業した時の能力（ABILITY_KEYS の順） */
  v: number[];
  pitches: string[];
  /** 公式戦の成績のひとこと。出ていなければ空 */
  note: string;
}

/** 残しておく人数。多くなったら、総合力の低い順に忘れる（新しい2年分は残す） */
const KEPT = 60;
const levelOf = (a: Alumnus): number => a.v.reduce((x, y) => x + y, 0);

function noteOf(s: Pick<GameState, 'history'>, p: Player): string {
  const t = totalsOf(s.history ?? [], p.id, ['SPRING', 'SPRING_AREA', 'SUMMER', 'KOSHIEN', 'AUTUMN', 'AUTUMN_AREA', 'JINGU', 'SENBATSU']);
  if (p.position === 'P' && t.pitched) return t.win ? `公式戦で${t.win}勝` : `公式戦で${t.pitched}試合に登板`;
  if (t.hr) return `公式戦で本塁打${t.hr}本`;
  return t.h ? `公式戦で安打${t.h}本` : '';
}

/** 3月に卒業した部員を控える。同じ部員は1度だけ。3年生は9月から3月までは、まだ在学している */
export function keepAlumni(s: GameState): void {
  const { year, month } = s.date;
  if (month < 3 || month > 8 || !s.lastGraduates?.length) return;
  const known = new Set((s.alumni ?? []).map((a) => a.id));
  const fresh = s.lastGraduates.filter((p) => !known.has(p.id));
  if (!fresh.length) return;
  const clubOf = (p: Player): { club?: string } => {
    const pick = draftedPick(s, p.id);
    return pick ? { club: PRO_CLUBS[pick.club].name } : {};
  };
  const list = [...(s.alumni ?? []), ...fresh.map((p): Alumnus => ({
    id: p.id, family: p.name.family, given: p.name.given, faceSeed: p.faceSeed, position: p.position, personality: p.personality,
    year, career: careerOf(s, p), ...clubOf(p), v: ABILITY_KEYS.map((k) => Math.round(p.abilities[k])), pitches: pitchTypesOf(p), note: noteOf(s, p),
  }))];
  if (list.length > KEPT) {
    const old = list.filter((a) => a.year < year - 1).sort((a, b) => levelOf(a) - levelOf(b));
    const drop = new Set(old.slice(0, list.length - KEPT).map((a) => a.id));
    s.alumni = list.filter((a) => !drop.has(a.id));
  } else s.alumni = list;
}

export const abilityOf = (a: Alumnus, k: AbilityKey): number => a.v[ABILITY_KEYS.indexOf(k)] ?? 50;

/**
 * 訪ねてくる卒業生を1人選ぶ。育てた部員がいれば、その中から（力のある人ほど来やすい）。
 * まだいない年は、就任する前に卒業した架空のOBを作る
 */
export function pickAlumnus(s: GameState, rng: Rng, kind: 'P' | 'BAT' | 'ANY', avoid?: string): Alumnus {
  const list = (s.alumni ?? []).filter((a) => kind === 'ANY' || (a.position === 'P') === (kind === 'P'));
  const pool = list.length > 1 ? list.filter((a) => a.id !== avoid) : list;
  if (pool.length) return rng.weighted(pool.map((a) => [a, Math.max(1, levelOf(a) / ABILITY_KEYS.length - 35) ** 1.5] as const));
  const name = generateUniqueName(s.school.prefecture, new Set(s.roster.map((p) => `${p.name.family}${p.name.given}`)), rng);
  const position: Position = kind === 'P' || (kind === 'ANY' && rng.chance(0.4)) ? 'P' : rng.pick(['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'] as const);
  return {
    id: `old-${rng.int(1, 1e9)}`, family: name.family, given: name.given,
    faceSeed: Array.from({ length: 16 }, () => rng.int(0, 15).toString(16)).join(''),
    position, personality: rng.pick(['DILIGENT', 'HOTBLOODED', 'COOL', 'CRAFTSMAN', 'LEADER'] as const),
    year: s.startYear - rng.int(1, 12), career: rng.weighted([['COMPANY', 2], ['COLLEGE', 3], ['SHOP', 3], ['OFFICE', 3]] as const),
    v: ABILITY_KEYS.map(() => rng.int(46, 68)),
    pitches: ['ストレート', rng.pick(['スライダー', 'カーブ', 'フォーク', 'チェンジアップ', 'シンカー'] as const)],
    note: '',
  };
}
