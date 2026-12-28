import type { PlanBand, PlanRoof, PlanSpan, PlanStand, StadiumPlan } from '../stadiumLookKit';
import type { ParkSurvey } from './survey';

const covers = (s: { from: number; to: number }, deg: number) => [-360, 0, 360].some((k) => deg + k >= s.from && deg + k <= s.to);
const first = (v: PlanSpan): number => (typeof v === 'number' ? v : Array.isArray(v) ? (v[0] + v[1]) / 2 : 'r' in v ? v.r : v.rows[0][v.col] + (v.add ?? 0));
const ends = (rows: number[][]) => ({ from: rows[0][0], to: rows[rows.length - 1][0] });
const middle = (rows: number[][]) => rows[rows.length >> 1];

/** 手で置いた客席・屋根・帯を、測量の断面に置きかえる。色や外壁の作りは元の段から借りる */
export function surveyed(plan: StadiumPlan, s: ParkSurvey): StadiumPlan {
  if (plan.stands.length !== s.of) throw new Error(`survey.ts: 段の数が合わない（${plan.stands.length} と ${s.of}）。測量の読み直しが要る`);
  const stands: PlanStand[] = [
    ...s.keep.map((i) => plan.stands[i]),
    ...s.stands.map(([like, rows]): PlanStand => {
      const low = middle(rows)[3] < 4 && rows.some((r) => r[1] < 1);
      return { ...plan.stands[like], ...ends(rows), d0: { rows, col: 1 }, d1: { rows, col: 2 }, y0: low ? undefined : middle(rows)[3], survey: rows };
    }),
  ];
  const old = plan.roofs ?? [];
  const roofs: PlanRoof[] = s.roofs.map((rows) => {
    const { from, to } = ends(rows);
    const like = old.find((r) => covers(r, (from + to) / 2)) ?? old[0];
    const m = middle(rows);
    return { ...like, crown: 0, from, to, d0: { rows, col: 1 }, d1: { rows, col: 2 }, y0: m[3], y1: m[4], survey: rows };
  });
  const kept = old.filter((r) => !roofs.some((n) => covers(n, (r.from + r.to) / 2)));
  // 手すり壁の帯は、いちばん近い段の前面について動く
  const bands = (plan.bands ?? []).flatMap((b): PlanBand[] => {
    const mid = (b.from + b.to) / 2;
    const near = plan.stands
      .filter((st) => covers(st, mid) && first(st.d0) > 4 && Math.abs(first(st.d0) - first(b.d)) < 6 && Math.abs((st.y0 ?? 0) - b.y) < 4)
      .sort((p, q) => Math.abs((p.y0 ?? 0) - b.y) - Math.abs((q.y0 ?? 0) - b.y))[0];
    if (!near) return [b];
    const to = stands.filter((st) => st.survey && first(st.d0) > 4 && Math.abs((st.y0 ?? 0) - (near.y0 ?? 0)) < 6 && Math.max(st.from, b.from) < Math.min(st.to, b.to) - 4);
    if (!to.length) return [b];
    const best = Math.min(...to.map((st) => Math.abs((st.y0 ?? 0) - (near.y0 ?? 0))));
    return to.filter((st) => Math.abs((st.y0 ?? 0) - (near.y0 ?? 0)) < best + 1.6).map((st) => ({
      ...b, from: Math.max(st.from, b.from), to: Math.min(st.to, b.to), d: { rows: st.survey!, col: 1, add: -0.35 }, y: (st.y0 ?? b.y) - 1.05,
    }));
  });
  return { ...plan, stands, roofs: [...kept, ...roofs], bands };
}

