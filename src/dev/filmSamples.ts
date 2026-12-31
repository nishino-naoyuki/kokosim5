import type { HeroLine, HeroNote } from '../game/hero';
import { leaderOf } from '../game/ceremony';
import type { GameState } from '../game/state';

/** on なら、ヒーローをお調子者にする */
export function joking(s: GameState, note: HeroNote, on: boolean): HeroNote {
  const man = s.roster.find((p) => p.id === note.hero.id);
  if (on && man) man.personality = 'MOODMAKER';
  return note;
}

/** インタビューの確認用の成績。本番では、戦った試合の記録から作る（game/afterMatch.ts） */
export function sampleHero(s: GameState, pitcher: boolean, final: boolean): HeroNote {
  const captain = leaderOf(s.roster);
  const old = s.roster.filter((p) => p.grade === 3 && p !== captain);
  const man = old.find((p) => (p.position === 'P') === pitcher) ?? old[0];
  const bat: HeroLine = {
    id: man.id, winner: { inning: 8, tile: '2B', swing: '勝ち越し', rbi: 2 },
    bat: {
      ab: 4, h: 3, hr: 1, rbi: 3, turns: [
        { inning: 1, label: '三振', hit: false, rbi: 0, tile: 'K' }, { inning: 3, label: '左本', hit: true, rbi: 1, tile: 'HR' }, { inning: 5, label: '四球', hit: false, rbi: 0, tile: 'BB' },
        { inning: 6, label: '中安', hit: true, rbi: 0, tile: 'HIT' }, { inning: 8, label: '右二', hit: true, rbi: 2, tile: '2B' },
      ],
    },
  };
  const pit: HeroLine = { id: man.id, pit: { outs: 27, pitches: 128, faced: 34, h: 6, k: 11, bb: 2, r: 1, er: 1, win: 1, full: true } };
  return {
    cup: 'KOSHIEN', title: '夏の甲子園', round: final ? '決勝' : '2回戦', final, foe: '青葉台', score: pitcher ? [3, 1] : [5, 3], ...(final ? {} : { next: '3回戦' }), hero: pitcher ? pit : bat,
    ...(final ? { second: { id: captain.id, bat: { ab: 3, h: 1, hr: 0, rbi: 0, turns: [{ inning: 2, label: '一ゴ', hit: false, rbi: 0, tile: 'GROUNDOUT' as const }, { inning: 4, label: '左安', hit: true, rbi: 0, tile: 'HIT' as const }, { inning: 7, label: '遊直', hit: false, rbi: 0, tile: 'LINEOUT' as const }] } } } : {}),
  };
}
