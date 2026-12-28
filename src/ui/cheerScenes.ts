import { Rng } from '../core/rng';
import { stepPitch } from '../match/engine';
import type { LiveMatchState, PitchOutcome } from '../match/types';

/** 喜ぶ場面の確認用。どれも9回で、点差・走者・欲しい結果を決めておく */
export const CHEER_SCENES: Record<string, { name: string; bottom: boolean; diff: number; on: number[]; zero?: boolean; balls?: number; strikes?: number; outs?: number; /** めったに出ない場面を探す回数 */ tries?: number; want: (o: PitchOutcome, m: LiveMatchState) => boolean }> = {
  hr: { name: '逆転2ラン', bottom: false, diff: -1, on: [1], want: (o) => o.inPlayOutcome === 'HR' },
  hrWalkoff: { name: 'サヨナラ2ラン', bottom: true, diff: -1, on: [1], want: (o) => o.inPlayOutcome === 'HR' },
  hit: { name: '逆転タイムリー', bottom: false, diff: -1, on: [2, 3], want: (o) => /^[12]B$/.test(o.inPlayOutcome ?? '') && o.runsScored === 2 },
  first: { name: '先制タイムリー', bottom: false, diff: 0, zero: true, on: [2], want: (o) => /^[12]B$/.test(o.inPlayOutcome ?? '') && o.runsScored === 1 },
  add: { name: '追加点', bottom: false, diff: 3, on: [3], want: (o) => o.inPlayOutcome === '1B' && o.runsScored === 1 },
  walkoff: { name: 'サヨナラ打', bottom: true, diff: 0, on: [3], want: (o, m) => o.inPlayOutcome === '1B' && m.isGameOver },
  push: { name: '勝ち越し押し出し', bottom: false, diff: 0, on: [1, 2, 3], balls: 3, want: (o) => o.ballResult === 'INTENTIONAL_WALK' },
  wild: { name: '暴投で生還', bottom: false, diff: 2, on: [3], want: (o) => o.ballResult !== 'IN_PLAY' && Boolean(o.tracking.loose) && o.runsScored > 0 },
  passed: { name: '暴投・捕逸で進塁', bottom: false, diff: 2, on: [1], want: (o) => o.ballResult !== 'IN_PLAY' && Boolean(o.tracking.loose) && !o.tracking.droppedThird },
  dropped: { name: '振り逃げ', bottom: false, diff: 2, on: [], strikes: 2, want: (o) => Boolean(o.tracking.droppedThird) },
  fumble: { name: 'ファンブル', bottom: false, diff: 2, on: [1], want: (o) => o.tracking.loose?.[0]?.kind === 'FUMBLE' },
  drop: { name: '外野の落球', bottom: false, diff: 2, on: [1], want: (o) => o.tracking.loose?.[0]?.kind === 'DROP' },
  throwErr: { name: '悪送球で進塁', bottom: false, diff: 2, on: [1], want: (o) => o.inPlayOutcome === 'ERROR' && o.tracking.loose?.[0]?.kind === 'WILD_THROW' && Boolean(o.tracking.runnerMoves?.some((r) => r.steps)) },
  self1b: { name: '一塁手が自分で踏む', bottom: false, diff: 2, on: [], want: (o) => o.inPlayOutcome === 'GROUNDOUT' && o.tracking.selfTouchLeaveSec !== undefined },
  cover1b: { name: '一塁カバーへ送球', bottom: false, diff: 2, on: [], want: (o) => o.inPlayOutcome === 'GROUNDOUT' && o.tracking.selfTouchLeaveSec === undefined && Boolean(o.tracking.firstCover) },
  dp: { name: '併殺打', bottom: false, diff: 2, on: [1], want: (o) => o.inPlayOutcome === 'DOUBLE_PLAY' },
  homeOut: { name: 'バックホームでアウト', bottom: false, diff: 0, on: [2], outs: 1, want: (o) => o.inPlayOutcome === '1B' && o.outsAdded > 0 },
  homeSafe: { name: 'バックホームもセーフ', bottom: false, diff: 0, on: [2], outs: 2, want: (o) => o.inPlayOutcome === '1B' && Boolean(o.tracking.homeThrow) && o.runsScored === 1 && !o.tracking.loose },
  homeInfield: { name: '内野ゴロで本塁アウト', bottom: false, diff: 0, on: [3], want: (o) => o.tracking.throwBase === 4 && o.outsAdded > 0 },
  homeChoice: { name: '本塁送球も野選', bottom: false, diff: 0, on: [3], want: (o) => o.inPlayOutcome === 'FIELDERS_CHOICE' },
  tagUpOut: { name: 'タッチアップを刺す', bottom: false, diff: 0, on: [3], outs: 0, want: (o) => o.inPlayOutcome === 'FLYOUT' && o.outsAdded === 2 },
  comeback: { name: 'ピッチャー強襲', bottom: false, diff: 2, on: [1], want: (o) => Boolean(o.tracking.deflected) && o.tracking.primaryFielderRole === 'P' },
  overhead: { name: '外野手が読み違えて頭上を越す', bottom: false, diff: 2, on: [1], want: (o) => /^[23]B$/.test(o.inPlayOutcome ?? '') && (o.tracking.chase?.falseM ?? 0) > 1.2 },
  gap: { name: '左中間・右中間を破る', bottom: false, diff: 2, on: [1], want: (o) => /^[23]B$/.test(o.inPlayOutcome ?? '') && (o.tracking.launchAngleDeg ?? 0) > 10 && Math.abs(Math.abs(o.tracking.sprayAngleDeg ?? 0) - 13) < 4 },
  ofDive: { name: '外野手の飛びつき捕球', bottom: false, diff: 2, on: [], want: (o) => Boolean(o.tracking.dived) && /F$/.test(o.tracking.primaryFielderRole ?? '') && o.tracking.interceptPos!.y < 1.5 },
  ofMiss: { name: '外野手が飛びつくも後ろへ', bottom: false, diff: 2, on: [], want: (o) => o.tracking.diveSec !== undefined && /F$/.test(o.tracking.diveFielderRole ?? '') },
  ifDive: { name: '内野手の飛びつき捕球', bottom: false, diff: 2, on: [], want: (o) => Boolean(o.tracking.dived) && o.inPlayOutcome === 'GROUNDOUT' },
  ifMiss: { name: '内野手が飛びつくも抜ける', bottom: false, diff: 2, on: [], want: (o) => o.tracking.diveSec !== undefined && /B$|SS/.test(o.tracking.diveFielderRole ?? '') },
  ifDeflect: { name: '内野手が強い打球をはじく', bottom: false, diff: 2, on: [], want: (o) => Boolean(o.tracking.deflected) && o.tracking.primaryFielderRole !== 'P' },
  runCatch: { name: '走りながら捕るライナー・飛球', bottom: false, diff: 2, on: [], want: (o) => /^(LINEOUT|FLYOUT)$/.test(o.inPlayOutcome ?? '') && !o.tracking.dived && (o.tracking.launchAngleDeg ?? 90) < 20 },
  homeWide: { name: '本塁への返球がそれる', bottom: false, diff: 0, on: [2], outs: 1, want: (o) => { const p = o.tracking.homeThrow?.plan; const s = p?.leg2Scatter ?? p?.leg1Scatter; return Boolean(s) && !s!.isWildError && Math.abs(s!.sideM) > 1.6; } },
  fullCount: { name: '二死3-2でスタート', bottom: false, diff: 2, on: [1], outs: 2, balls: 3, strikes: 2, want: (o) => /^[12]B$/.test(o.inPlayOutcome ?? '') },
  fullFoul: { name: '3-2のスタートでファウル', bottom: false, diff: 2, on: [1], outs: 2, balls: 3, strikes: 2, want: (o) => o.ballResult === 'FOUL' },
  strikeDp: { name: '三振ゲッツー', bottom: false, diff: 2, on: [1], outs: 0, balls: 3, strikes: 2, want: (o) => Boolean(o.tracking.steal) && o.outsAdded === 2 },
  triple: { name: '三塁打', bottom: false, diff: 2, on: [], want: (o) => o.inPlayOutcome === '3B' },
  infieldRbi: { name: '内野安打で生還（一塁へ送球）', bottom: false, diff: 2, on: [3], outs: 2, tries: 40000, want: (o) => o.inPlayOutcome === '1B' && o.runsScored === 1 && Boolean(o.tracking.hasInfieldThrow) },
  infieldRbiSpill: { name: '内野手がはじいて生還', bottom: false, diff: 0, on: [3], want: (o) => o.inPlayOutcome === '1B' && o.runsScored === 1 && !o.tracking.hasInfieldThrow && /^(P|[123]B|SS)$/.test(o.tracking.primaryFielderRole ?? '') },
  single: { name: '単打', bottom: false, diff: 2, on: [], want: (o) => o.inPlayOutcome === '1B' },
  grounder: { name: '内野ゴロ', bottom: false, diff: 2, on: [], want: (o) => o.inPlayOutcome === 'GROUNDOUT' },
  fly: { name: '外野フライ', bottom: false, diff: 2, on: [], want: (o) => o.inPlayOutcome === 'FLYOUT' },
  foul: { name: 'ファウル', bottom: false, diff: 2, on: [], want: (o) => o.ballResult === 'FOUL' },
  double: { name: '二塁打', bottom: false, diff: 2, on: [], want: (o) => o.inPlayOutcome === '2B' },
};

/** 試合の写しの上で、欲しい結果が出るまで投げる。base は投げる前、m は投げた後 */
export function makeCheerScene(match: LiveMatchState, id: string, seed: string) {
  const c = CHEER_SCENES[id];
  const base = structuredClone(match);
  const [scoreA, scoreB] = c.zero ? [0, 0] : c.bottom ? [4, 4 + c.diff] : [4 + c.diff, 4];
  Object.assign(base, { inning: 9, isBottom: c.bottom, outs: c.outs ?? 1, balls: c.balls ?? 0, strikes: c.strikes ?? 0, scoreA, scoreB, isGameOver: false, offenseTactic: 'NORMAL' });
  const bat = c.bottom ? base.teamB : base.teamA;
  const at = (n: number) => (c.on.includes(n) ? bat.lineup[(bat.currentBatterIndex + 9 - n) % 9] : null);
  base.bases = { b1: at(1), b2: at(2), b3: at(3) };
  const batter = bat.lineup[bat.currentBatterIndex % 9];
  for (let i = 0; i < (c.tries ?? 6000); i++) {
    const m = structuredClone(base);
    const outcome = stepPitch(m, new Rng(`cheer-${id}-${i}-${seed}`));
    if (c.want(outcome, m)) return { base, m, outcome, batter };
  }
  return null;
}
