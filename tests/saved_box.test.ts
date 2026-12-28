import { describe, expect, it } from 'vitest';
import { addPlayed, FULL_BOX_KEEP, type PlayedMatch } from '../src/game/history';
import { boxBatting, packBox, unpackBat, unpackPit, type BoxBatter, type BoxPitcher } from '../src/ui/boxScore';

const bat = {
  player: { name: { family: '山田', given: '太郎' } }, pos: '(遊)', sub: false, total: { h: 5, ab: 12 }, line: { ab: 3, h: 2, rbi: 1, k: 1, bb: 1, hr: 1 },
  runs: 1, hbp: 0, sac: 0, steals: 1, errors: 0,
  turns: [{ inning: 1, label: '左安', rbi: 0, hit: true }, { inning: 3, label: '三振', rbi: 0, hit: false }, { inning: 3, label: '右本', rbi: 1, hit: true }],
} as unknown as BoxBatter;
const pit = { player: { name: { family: '佐藤', given: '次郎' } }, line: { outs: 27, h: 4, hr: 0, bb: 1, k: 9, r: 1, er: 1, pitches: 131, win: 1, loss: 0 }, total: { er: 3, outs: 54 }, faced: 33, hbp: 0 } as unknown as BoxPitcher;

describe('戦績に残す成績表', () => {
  it('残して読み戻しても、試合直後の表と同じになる', () => {
    const saved = JSON.parse(JSON.stringify(packBox([bat], [pit])));
    expect(boxBatting(unpackBat(saved.bat), 9)).toBe(boxBatting([bat], 9));
    expect(unpackPit(saved.pit)[0]).toMatchObject({ faced: 33, line: { outs: 27, pitches: 131, win: 1 }, total: { er: 3, outs: 54 } });
  });

  it('打席ごとの記録は新しい試合だけに残し、古い試合は得点と主な成績だけにする', () => {
    const s = { history: [] as PlayedMatch[], date: { year: 2026, month: 7, day: 1 } };
    const box = { me: packBox([bat], [pit]), foe: packBox([bat], [pit]) };
    for (let i = 0; i < FULL_BOX_KEEP + 3; i++) addPlayed(s, { level: 'PRACTICE', title: `${i}`, box } as unknown as PlayedMatch);
    expect(s.history).toHaveLength(FULL_BOX_KEEP + 3);
    expect(s.history.filter((m) => m.box)).toHaveLength(FULL_BOX_KEEP);
    expect(s.history[2].box).toBeUndefined();
    expect(s.history[3].box).toBeDefined();
  });
});
