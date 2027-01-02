import { numberBench } from '../core/bench';
import { buildDhLineup, overall } from '../core/lineup';
import { createOpponentRoster } from '../core/opponents';
import { PREFECTURES, schoolsOf } from '../core/schools';
import type { HeroLine, HeroNote } from '../game/hero';
import { leaderOf } from '../game/ceremony';
import { runDraft } from '../game/proDraft';
import type { GameState } from '../game/state';
import { matchLines, presetLyrics, type Anthem } from '../game/anthem';
import { closeKoka, koka } from '../koka/client';

/** 確認用の校歌。定番の歌詞を、毎回同じ曲にする */
export async function sampleAnthem(school: string, kana = ''): Promise<{ anthem: Anthem; wav: ArrayBuffer }> {
  const { sing, show } = presetLyrics(0, kana, school);
  const score = await koka('compose', { lyrics: sing, styleIndex: 0, seed: 7 });
  const { song, wav, sec } = await koka('finish', { score, lyrics: sing, voiceCount: 6, fxMask: 0 });
  closeKoka();
  return { anthem: { song, title: '栄光の丘', lines: matchLines(score.timings, score.lineLabels, show), sec }, wav };
}

/** on なら、ヒーローをお調子者にする */
export function joking(s: GameState, note: HeroNote, on: boolean): HeroNote {
  const man = s.roster.find((p) => p.id === note.hero.id);
  if (on && man) man.personality = 'SHOWOFF';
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
    cup: 'KOSHIEN', title: '夏の甲陽園', round: final ? '決勝' : '2回戦', final, foe: '青葉台', score: pitcher ? [3, 1] : [5, 3], ...(final ? {} : { next: '3回戦' }), hero: pitcher ? pit : bat,
    ...(final ? { second: { id: captain.id, bat: { ab: 3, h: 1, hr: 0, rbi: 0, turns: [{ inning: 2, label: '一ゴ', hit: false, rbi: 0, tile: 'GROUNDOUT' as const }, { inning: 4, label: '左安', hit: true, rbi: 0, tile: 'HIT' as const }, { inning: 7, label: '遊直', hit: false, rbi: 0, tile: 'LINEOUT' as const }] } } } : {}),
  };
}

/**
 * 確認用のドラフト会議。自校の3年生の力だけを決めて、会議は本番と同じ計算で行う。
 * 見たい形（LOT＝くじ引き、TOP＝1位の単独指名、MID＝2位から、FARM＝育成、MISS＝指名なし、NONE＝志望届なし、THREE＝3人）になる世界を探す。
 */
export function sampleDraft(s: GameState, want: string): void {
  s.date = { year: s.date.year, month: 10, day: 24 };
  s.lastGraduates = s.roster.filter((p) => p.grade === 3);
  s.roster = s.roster.filter((p) => p.grade < 3);
  const men = [...s.lastGraduates].sort((a, b) => overall(b) - overall(a)).slice(0, want === 'THREE' ? 3 : want === 'NONE' ? 0 : 1);
  for (const p of s.lastGraduates) delete p.monster;
  const goal = { LOT: 93, TOP: 91, MID: 86, FARM: 82, MISS: 79, THREE: 88 }[want] ?? 88;
  for (const p of men) {
    for (let i = 0; i < 200 && overall(p) < goal; i++) for (const k of Object.keys(p.abilities) as (keyof typeof p.abilities)[]) p.abilities[k] = Math.min(99, p.abilities[k] + 1);
  }
  const seed = s.worldSeed;
  for (let i = 0; i < 60; i++) {
    s.worldSeed = `${seed}/${i}`;
    const r = (s.proDraft = runDraft(s));
    const [own] = r.own;
    const clash = r.bids.some((b) => b.who.own && b.clubs.length > 2);
    if (want === 'NONE' || (want === 'LOT' ? clash : want === 'TOP' ? own?.round === 1 && !own.farm && !clash : want === 'MID' ? own && own.round > 1 && !own.farm : want === 'FARM' ? own?.farm : want === 'MISS' ? !own : r.own.length >= 3)) return;
  }
  console.warn('見たい形のドラフト会議が見つかりませんでした', want);
}

/** 確認用の日本代表。自校の1人と、各地の強い学校の中心選手で20人をそろえる */
export function samplePress(s: GameState): void {
  const from: Record<string, { schoolId: string; school: string; prefecture: string }> = {};
  const best = [...s.roster].sort((a, b) => overall(b) - overall(a))[0];
  from[best.id] = { schoolId: s.school.id, school: s.school.name, prefecture: s.school.prefecture };
  const roster = [best];
  const need = ['P', 'C', 'SS', 'CF', '1B', 'P', '2B', '3B', 'LF', 'P', 'RF', 'C', 'P', 'SS', 'P', 'CF', 'P', '2B', 'P', '1B', '3B', 'RF'];
  for (const pref of PREFECTURES.filter((_, i) => i % 2 === 1)) {
    if (roster.length === 20) break;
    const school = schoolsOf(pref.name).reduce((a, b) => (b.total > a.total ? b : a));
    if (school.id === s.school.id) continue;
    const man = createOpponentRoster(s.worldSeed, school, s.date.year).filter((p) => p.position === need[roster.length]).sort((a, b) => overall(b) - overall(a))[0];
    if (!man) continue;
    from[man.id] = { schoolId: school.id, school: school.name, prefecture: school.prefecture };
    roster.push(man);
  }
  const lineup = buildDhLineup(roster);
  s.national = { year: s.date.year, status: 'PICKED', games: {}, history: [], team: { roster, from, lineup, dh: true, jersey: numberBench(roster, lineup, roster.map((p) => p.id)) } };
}
