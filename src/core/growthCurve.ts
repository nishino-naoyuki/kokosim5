import { GROWTH_TYPE_TABLE } from './constants';
import { applyDailyGrowth } from './growth';
import { overall } from './lineup';
import { ABILITY_KEYS, type AbilityKey, type Grade, type Player } from './types';
import { defaultPlan, themeMenu } from './weekPlan';

/** 成長曲線。横は、入学した年の4月からの月数（0〜29。3年生の8月で引退） */
export interface GrowthPoint {
  x: number;
  /** ABILITY_KEYS の順の能力 */
  v: number[];
}
export const RETIRE_X = 29;
const DAYS_PER_MONTH = 365 / 12;

export type CurveMetric = 'OVERALL' | 'BATTING' | 'DEFENSE' | 'RUNNING' | 'SPEEDBALL' | 'CONTROL' | 'BREAKING' | 'STAMINA';
const METRICS: Record<Exclude<CurveMetric, 'OVERALL'>, { label: string; keys: readonly AbilityKey[] }> = {
  BATTING: { label: '打撃', keys: ['contact', 'power', 'eye'] },
  DEFENSE: { label: '守備', keys: ['fielding', 'reaction', 'judgment'] },
  RUNNING: { label: '走力・肩', keys: ['speed', 'arm'] },
  SPEEDBALL: { label: '球の速さ', keys: ['arm', 'form'] },
  CONTROL: { label: 'コントロール', keys: ['control'] },
  BREAKING: { label: '変化球', keys: ['breaking'] },
  STAMINA: { label: 'スタミナ', keys: ['stamina'] },
};
export const metricLabel = (m: CurveMetric): string => (m === 'OVERALL' ? '総合力' : METRICS[m].label);
/** その選手で見る項目 */
export const metricsFor = (p: Pick<Player, 'position'>): CurveMetric[] =>
  p.position === 'P' ? ['OVERALL', 'SPEEDBALL', 'CONTROL', 'BREAKING', 'STAMINA'] : ['OVERALL', 'BATTING', 'DEFENSE', 'RUNNING'];

const abilitiesOf = (v: readonly number[]): Player['abilities'] => Object.fromEntries(ABILITY_KEYS.map((k, i) => [k, v[i]])) as Player['abilities'];
export const valuesOf = (p: Pick<Player, 'abilities'>): number[] => ABILITY_KEYS.map((k) => Math.round(p.abilities[k] * 100) / 100);

export function metricValue(p: Player, v: readonly number[], m: CurveMetric): number {
  const abilities = abilitiesOf(v);
  if (m === 'OVERALL') return overall({ ...p, abilities });
  const { keys } = METRICS[m];
  return keys.reduce((n, k) => n + abilities[k], 0) / keys.length;
}

/**
 * 同じ成長タイプの、ふつうの選手が標準の予定（バランス）で練習したときの線。
 * 性格・調子・道具の影響は入れず、from から引退までを学年ごとの傾きで結ぶ。
 */
export function standardCurve(p: Player, from: GrowthPoint, m: CurveMetric): { x: number; y: number }[] {
  const week = defaultPlan().week.map((t) => themeMenu(t, p, 'REST'));
  const start = metricValue(p, from.v, m);
  const perMonth = (grade: Grade): number => {
    const man: Player = { ...p, grade, personality: 'MYPACE', condition: 0, abilities: abilitiesOf(from.v) };
    for (const menu of week) if (menu !== 'REST') applyDailyGrowth(man, { menu });
    return ((metricValue(p, valuesOf(man), m) - start) / 7) * DAYS_PER_MONTH;
  };
  const out = [{ x: from.x, y: start }];
  for (const grade of [1, 2, 3] as const) {
    const end = Math.min(RETIRE_X, grade * 12);
    const last = out[out.length - 1];
    if (end > last.x) out.push({ x: end, y: Math.min(100, last.y + perMonth(grade) * (end - last.x)) });
  }
  return out;
}

/** 折れ線の、x での高さ */
export function heightAt(line: readonly { x: number; y: number }[], x: number): number {
  const i = line.findIndex((q) => q.x >= x);
  if (i < 0) return line[line.length - 1].y;
  if (i === 0) return line[0].y;
  const [a, b] = [line[i - 1], line[i]];
  return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
}

export type GrowthVerdict = 'GREAT' | 'GOOD' | 'SLOW' | 'EARLY';
export const VERDICTS: Record<GrowthVerdict, { label: string; cls: string }> = {
  GREAT: { label: '▲ よく伸びている', cls: 'red' },
  GOOD: { label: '● 順調', cls: 'green' },
  SLOW: { label: '▼ 伸びなやみ', cls: 'navy' },
  EARLY: { label: 'まだこれから', cls: '' },
};

/** 監督が見てきた間の伸びを、同じタイプの標準と比べる。from は育て始めた時、now は今 */
export function judgeGrowth(p: Player, from: GrowthPoint, now: GrowthPoint, m: CurveMetric = 'OVERALL'): { gain: number; standard: number; verdict: GrowthVerdict } {
  const line = standardCurve(p, from, m);
  const gain = metricValue(p, now.v, m) - line[0].y;
  const standard = heightAt(line, now.x) - line[0].y;
  const ratio = standard > 0 ? gain / standard : 1;
  return { gain, standard, verdict: now.x - from.x < 1 ? 'EARLY' : ratio >= 1.15 ? 'GREAT' : ratio >= 0.85 ? 'GOOD' : 'SLOW' };
}

/** 成長タイプの特徴 */
export function typeHint(p: Pick<Player, 'growthType'>): string {
  const { byGrade } = GROWTH_TYPE_TABLE[p.growthType];
  const best = ([1, 2, 3] as const).reduce((a, b) => (byGrade[b] > byGrade[a] ? b : a));
  return `${best}年生でいちばん伸びる`;
}
