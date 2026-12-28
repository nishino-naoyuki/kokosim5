import { describe, expect, it } from 'vitest';
import { schoolsOf } from '../src/core/schools';
import { simulateTournament, tournamentRecords } from '../src/core/tournamentSim';
import type { PlayedMatch } from '../src/game/history';
import { packBox, unpackBat } from '../src/ui/boxScore';
import { playedBox, simBoxRows } from '../src/ui/simBox';

const sim = simulateTournament(schoolsOf('鳥取県'), 'simbox', { worldSeed: 'w', schoolYear: 2026 }, undefined, undefined, true);
const boxes = [...sim.results].map(([key, g]) => {
  const [r, i] = key.split('-').map(Number);
  const m = sim.bracket.matches[r][i];
  const squads = [sim.squads.get(m.a!.id)!, sim.squads.get(m.b!.id)!] as const;
  return { g, squads, records: tournamentRecords(sim, r + 1), key };
});
const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);

describe('計算した試合の、回ごとの打撃成績', () => {
  it('打席を足すと、打数・安打・打点・得点・失策がスコアと合う', () => {
    expect(boxes.length).toBeGreaterThan(15);
    for (const { g, squads, records, key } of boxes) {
      const rows = simBoxRows(g, squads, records, key)!;
      const scores = [[g.scoreA, g.hitsA, g.errorsA], [g.scoreB, g.hitsB, g.errorsB]];
      rows.forEach(({ bat }, k) => {
        expect(sum(bat.map((r) => r.runs))).toBe(scores[k][0]);
        expect(sum(bat.map((r) => r.turns.filter((t) => t.hit).length))).toBe(scores[k][1]);
        expect(sum(bat.map((r) => r.errors))).toBe(scores[k][2]);
        expect(sum(rows[1 - k].pit.map((p) => p.faced))).toBe(sum(bat.map((r) => r.turns.length)));
        for (const r of bat) {
          expect(r.turns.length).toBe(r.line.ab + r.line.bb + r.sac);
          expect(sum(r.turns.map((t) => t.rbi))).toBe(r.line.rbi);
          expect(r.turns.filter((t) => t.label === '三振')).toHaveLength(r.line.k);
          expect(r.turns.filter((t) => t.label.endsWith('本'))).toHaveLength(r.line.hr);
          for (const t of r.turns) {
            expect(t.label).toHaveLength(2);
            expect(t.inning).toBeLessThanOrEqual(g.innings);
          }
        }
        // 点の入った回には、必ず打席がある。打席は打順どおりに並ぶ
        const line = k ? g.lineScoreB : g.lineScoreA;
        line.forEach((v, i) => v > 0 && expect(bat.some((r) => r.turns.some((t) => t.inning === i + 1))).toBe(true));
        const n = bat.map((r) => r.turns.length);
        expect(Math.max(...n) - Math.min(...n)).toBeLessThanOrEqual(1);
      });
    }
  });
  it('いつ開いても同じ表になる。記録のない試合は出さない', () => {
    const { g, squads, records, key } = boxes[0];
    expect(simBoxRows(g, squads, records, key)).toEqual(simBoxRows(g, squads, records, key));
    expect(simBoxRows({ ...g, boxA: { ...g.boxA, turns: undefined } }, squads, records, key)).toBeNull();
  });
  it('自校の試合は、戦績に残した本物の記録を使う（練習試合とは取り違えない）', () => {
    const { g, squads, records, key } = boxes[1];
    const [a, b] = simBoxRows(g, squads, records, key)!;
    const [me, foe] = [packBox(b.bat, b.pit), packBox(a.bat, a.pit)];
    const m = { level: 'SUMMER', me: { line: g.lineScoreB, hits: g.hitsB }, foe: { line: g.lineScoreA, hits: g.hitsA }, box: { me, foe } } as unknown as PlayedMatch;
    const found = playedBox([m, { ...m, level: 'PRACTICE', box: { me: foe, foe: me } }], g, false)!;
    expect(unpackBat(found[0].bat).map((r) => r.turns.length)).toEqual(a.bat.map((r) => r.turns.length));
    expect(found[1]).toBe(me);
    expect(playedBox([{ ...m, box: undefined }], g, false)).toBeNull();
  });
});
