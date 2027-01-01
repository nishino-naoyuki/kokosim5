import { describe, expect, it } from 'vitest';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { allSchools } from '../src/core/schools';
import { createLiveMatch, stepPitch } from '../src/match/engine';
import { STADIUMS } from '../src/render/stadium';

const uniform = { capColor: '#000', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#000' };
const team = (id: string, i: number, isPlayerTeam: boolean) => ({ id, name: id, prefecture: '', isPlayerTeam, roster: createOpponentRoster('pause', allSchools()[i], 2026, 'SUMMER', id), uniform });

/** 3試合を進め、一時停止の知らせが出た種類を集める */
function reasons(pinch: boolean, chance: boolean): string[] {
  const seen = new Set<string>();
  for (let g = 0; g < 3; g++) {
    const m = createLiveMatch({ matchId: `p${g}`, tournamentTitle: '', roundName: '', stadium: STADIUMS.koshien, teamA: team('A', 0, false), teamB: team('B', 1, true) });
    m.pauseOnPinch = pinch;
    m.pauseOnChance = chance;
    const rng = new Rng(`pause-${g}`);
    for (let i = 0; i < 600 && !m.isGameOver; i++) {
      stepPitch(m, rng);
      if (m.autoPauseTrigger) seen.add(m.autoPauseTrigger);
    }
  }
  return [...seen].sort();
}

describe('ピンチ・チャンスで一時停止', () => {
  it('両方入れると、チャンス・ピンチ・投手の疲れで知らせる', () => expect(reasons(true, true)).toEqual(['CHANCE', 'PINCH', 'STAMINA']));
  it('チャンスだけなら、ピンチと投手の疲れでは知らせない', () => expect(reasons(false, true)).toEqual(['CHANCE']));
  it('ピンチだけなら、チャンスでは知らせない', () => expect(reasons(true, false)).toEqual(['PINCH', 'STAMINA']));
  it('両方切ると、知らせない', () => expect(reasons(false, false)).toEqual([]));
});
