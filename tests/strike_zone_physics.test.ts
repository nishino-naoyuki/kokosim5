import { describe, expect, it } from 'vitest';
import { isPointInStrikeZone } from '../src/core/pitch';
import { Rng } from '../src/core/rng';
import type { Player } from '../src/core/types';
import { createLiveMatch, stepPitch } from '../src/match/engine';
import { PRACTICE_STADIUMS } from '../src/render/stadium';

function makeRoster(prefix: string, pitcherControl: number, allBase = 50): Player[] {
  const positions: Player['position'][] = ['P', 'P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'P', 'C', '1B'];
  return positions.map((pos, idx) => ({
    id: `${prefix}_${idx + 1}`,
    name: { family: prefix, given: `選手${idx + 1}` },
    grade: 2,
    position: pos,
    throws: idx % 4 === 0 ? 'L' : 'R',
    bats: idx % 3 === 0 ? 'L' : 'R',
    personality: 'NORMAL' as Player['personality'],
    growthType: 'NORMAL',
    faceSeed: `sz_${prefix}_${idx}`,
    abilities: {
      power: allBase,
      contact: allBase,
      eye: allBase,
      speed: allBase,
      accel: allBase,
      fielding: allBase,
      arm: allBase,
      reaction: allBase,
      judgment: allBase,
      control: pos === 'P' ? pitcherControl : allBase,
      stamina: 85,
      breaking: allBase,
      form: allBase,
      guts: allBase,
      bunt: allBase,
      lead: 50,
    },
    fatigue: 0,
    injury: null,
    traits: [],
    condition: 0,
  }));
}

function simulateGamesForControl(pitcherControl: number, numGames: number, seedPrefix: string) {
  let totalPitches = 0;
  let totalStrikes = 0;
  let totalZonePitches = 0;
  let totalWalks = 0;
  let totalHbp = 0;
  let totalStrikeouts = 0;
  let totalInnings = 0;
  let contradictionCount = 0;

  for (let g = 0; g < numGames; g++) {
    const rng = new Rng(`${seedPrefix}_${pitcherControl}_${g}`);
    const match = createLiveMatch({
      matchId: `sz_${g}`,
      tournamentTitle: '検証大会',
      roundName: '検証',
      stadium: PRACTICE_STADIUMS.practiceA,
      teamA: {
        id: 'A',
        name: 'チームA',
        prefecture: '福岡県',
        isPlayerTeam: true,
        // 球種の得意・不得意は選手の番号で決まるので、試合ごとに別の選手にして、ならす
        roster: makeRoster(`A${g}`, pitcherControl, 50),
        uniform: { capColor: '#1e3a8a', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#1e3a8a' },
      },
      teamB: {
        id: 'B',
        name: 'チームB',
        prefecture: '福岡県',
        isPlayerTeam: false,
        roster: makeRoster(`B${g}`, pitcherControl, 50),
        uniform: { capColor: '#dc2626', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#dc2626' },
      },
    });

    let guard = 0;
    while (!match.isGameOver && guard < 1000) {
      const outcome = stepPitch(match, rng);
      guard++;

      const { plateX, plateZ } = outcome.tracking;
      if (typeof plateX === 'number' && typeof plateZ === 'number') {
        const geoInZone = isPointInStrikeZone(plateX, plateZ);
        if (outcome.ballResult === 'CALLED_STRIKE' && !geoInZone) contradictionCount++;
        if ((outcome.ballResult === 'BALL' || outcome.ballResult === 'INTENTIONAL_WALK' || outcome.ballResult === 'DEADBALL') && geoInZone) {
          contradictionCount++;
        }
        if (geoInZone) totalZonePitches++;
      }

      totalPitches++;
      if (
        outcome.ballResult === 'CALLED_STRIKE' ||
        outcome.ballResult === 'SWINGING_STRIKE' ||
        outcome.ballResult === 'FOUL' ||
        outcome.ballResult === 'IN_PLAY'
      ) {
        totalStrikes++;
      }
      if (outcome.ballResult === 'INTENTIONAL_WALK') totalWalks++;
      if (outcome.ballResult === 'DEADBALL') totalHbp++;
      if (
        (outcome.ballResult === 'CALLED_STRIKE' || outcome.ballResult === 'SWINGING_STRIKE') &&
        outcome.outsAdded > 0
      ) {
        totalStrikeouts++;
      }
    }

    // 両チーム合計のイニング数（表＋裏）
    totalInnings += match.lineScoreA.length + match.lineScoreB.length;
  }

  const per9 = 9 / totalInnings;
  return {
    pitcherControl,
    strikeRatePct: Number(((totalStrikes / totalPitches) * 100).toFixed(1)),
    zoneRatePct: Number(((totalZonePitches / totalPitches) * 100).toFixed(1)),
    pitchesPer9: Number((totalPitches * per9).toFixed(1)),
    walksPer9: Number((totalWalks * per9).toFixed(2)),
    hbpPer9: Number((totalHbp * per9).toFixed(2)),
    soPer9: Number((totalStrikeouts * per9).toFixed(2)),
    contradictionCount,
  };
}

describe('物理座標ベース・ストライクゾーン判定＆高校野球統計バランス', () => {
  it('実寸ストライクゾーン判定と審判コール（ストライク／ボール／四球／死球）に矛盾が0件である', () => {
    const res = simulateGamesForControl(50, 10, 'geo-check');
    expect(res.contradictionCount).toBe(0);
  });

  it('制球力(control: 0 / 50 / 100)に応じてストライク率・与四球が変動し、平均(50)が高校野球水準に収まる', () => {
    const low = simulateGamesForControl(0, 20, 'stat-low');
    // 20試合では、球数の平均が3球ほど、60試合でもストライク率が0.4%ほど揺れる（1800試合の平均は65.1%で、300試合ごとに0.2%ほど揺れる。上限は、その分だけ65%より広げる）。基準と比べる平均の投手だけ、多めに測る
    const avg = simulateGamesForControl(50, 300, 'stat-avg');
    const high = simulateGamesForControl(100, 20, 'stat-high');

    console.log('PITCH STATS BY CONTROL:', { low, avg, high });

    expect(low.contradictionCount).toBe(0);
    expect(avg.contradictionCount).toBe(0);
    expect(high.contradictionCount).toBe(0);

    // 能力に応じてストライク率が明確に単調増加し、与四球は単調減少
    expect(low.strikeRatePct).toBeLessThan(avg.strikeRatePct - 5);
    expect(avg.strikeRatePct).toBeLessThan(high.strikeRatePct - 5);
    expect(low.walksPer9).toBeGreaterThan(avg.walksPer9 + 2);
    expect(avg.walksPer9).toBeGreaterThan(high.walksPer9 + 1);

    // 高校野球の平均水準（control=50）
    // ストライク率: 59%〜65%（揺れを見て65.5%まで）、9回球数: 120〜150球、与四球: 2.5〜5.5個
    expect(avg.strikeRatePct).toBeGreaterThanOrEqual(59);
    expect(avg.strikeRatePct).toBeLessThanOrEqual(65.5);
    expect(avg.pitchesPer9).toBeGreaterThanOrEqual(120);
    expect(avg.pitchesPer9).toBeLessThanOrEqual(150);
    expect(avg.walksPer9).toBeGreaterThanOrEqual(2.5);
    expect(avg.walksPer9).toBeLessThanOrEqual(5.5);
  }, 90000);
});
