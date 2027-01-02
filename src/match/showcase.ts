/**
 * プレーが決まったあとに、何を映すか（得点・本塁打・本塁でのタッチアウト・優勝・伝令）。
 * 見せ方を選ぶだけで、判定・得点・走者には関わらない。
 * 地方大会ではいつも同じ見せ方、全国大会（甲子園・センバツ・神宮）では何通りもの見せ方を、続けて同じにならないように回す。
 */
import { Rng } from '../core/rng';
import type { PitchOutcome } from './types';

export type ShowCut =
  /** スタンド：メガホンの生徒・ハチマキの応援団・制服の女子・ベンチに入れなかった部員 */
  | 'STAND_MEGA' | 'STAND_DAN' | 'STAND_GIRLS' | 'STAND_MATES'
  /** ベンチ：身を乗り出して喜ぶ・ハイタッチの列・監督 */
  | 'BENCH_JOY' | 'BENCH_FIVE' | 'MANAGER'
  /** グラウンド：がっくりする投手・塁上の打者・得点板（点の入った回へ寄る） */
  | 'PITCHER_DOWN' | 'BATTER_BASE' | 'SCOREBOARD'
  /** 本塁打：拳を上げて走る打者・打った瞬間のスロー再生（VTR） */
  | 'HR_TROT' | 'HR_SWING'
  /** 本塁タッチアウト：捕手のおたけび・投げた野手の拳・投手が野手を指さす・倒れこんだ走者・守る側のベンチ・スタンド */
  | 'TAG_CATCHER' | 'TAG_THROWER' | 'TAG_POINT' | 'TAG_RUNNER' | 'TAG_BENCH' | 'TAG_STAND'
  /** 優勝：天を指す人さし指・敗れた側 */
  | 'WIN_FINGERS' | 'WIN_LOSERS';

/** カットの短い名前（確認用の一覧に出す） */
export const SHOW_NAMES: Record<ShowCut, string> = {
  STAND_MEGA: 'メガホンの生徒', STAND_DAN: 'ハチマキ応援団', STAND_GIRLS: '制服の女子', STAND_MATES: '肩を組む部員', BENCH_JOY: 'ベンチ', BENCH_FIVE: 'ハイタッチの列', MANAGER: '監督',
  PITCHER_DOWN: 'うなだれる投手', BATTER_BASE: '塁上の打者', SCOREBOARD: '得点板', HR_TROT: '拳を上げて走る打者', HR_SWING: '打った瞬間のVTR',
  TAG_CATCHER: '捕手のおたけび', TAG_THROWER: '投げた野手の拳', TAG_POINT: '野手を指さす投手', TAG_RUNNER: '倒れこんだ走者', TAG_BENCH: '守る側のベンチ', TAG_STAND: '守る側のスタンド',
  WIN_FINGERS: '天を指す人さし指', WIN_LOSERS: '敗れた側',
};

export type ShowEvent = 'SCORE' | 'HOMERUN' | 'TAG_OUT' | 'VICTORY';

/** 地方大会の見せ方（1通り）。空なら、もとからある場面だけ */
export const LOCAL_SHOW: Record<ShowEvent, ShowCut[]> = {
  SCORE: [], HOMERUN: [], TAG_OUT: ['TAG_CATCHER'], VICTORY: ['WIN_FINGERS', 'WIN_LOSERS'],
};
/** 全国大会の見せ方 */
export const GRAND_SHOWS: Record<ShowEvent, ShowCut[][]> = {
  SCORE: [
    ['BENCH_JOY', 'STAND_MEGA'],
    ['STAND_DAN', 'PITCHER_DOWN'],
    ['BATTER_BASE', 'STAND_GIRLS'],
    ['BENCH_FIVE', 'SCOREBOARD'],
    ['MANAGER', 'STAND_MATES'],
    ['PITCHER_DOWN', 'BATTER_BASE', 'STAND_DAN'],
  ],
  HOMERUN: [
    ['HR_TROT', 'STAND_MEGA', 'BENCH_FIVE'],
    ['HR_SWING', 'STAND_DAN'],
    ['PITCHER_DOWN', 'HR_TROT', 'SCOREBOARD'],
    ['STAND_GIRLS', 'BENCH_JOY', 'HR_SWING'],
    ['STAND_MATES', 'MANAGER', 'HR_TROT'],
  ],
  TAG_OUT: [
    ['TAG_CATCHER', 'TAG_STAND'],
    ['TAG_THROWER', 'TAG_POINT'],
    ['TAG_RUNNER', 'TAG_BENCH'],
    ['TAG_CATCHER', 'TAG_THROWER', 'TAG_BENCH'],
  ],
  VICTORY: [
    ['WIN_FINGERS', 'STAND_DAN', 'WIN_LOSERS'],
    ['WIN_FINGERS', 'STAND_MATES', 'WIN_LOSERS'],
    ['STAND_MEGA', 'WIN_FINGERS', 'WIN_LOSERS'],
  ],
};

/** 試合ごとに順番を混ぜ、n 回目に使う番号を返す。ひと回りするまで同じものは出ず、回の変わり目でも続けて同じにならない */
export function rotate(count: number, seed: string, n: number): number {
  const order = (round: number): number[] => {
    const rng = new Rng(`${seed}/${round}`);
    const list = Array.from({ length: count }, (_, i) => i);
    for (let i = count - 1; i > 0; i--) {
      const j = rng.int(0, i);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  const round = Math.floor(n / count);
  const list = order(round);
  if (round > 0 && count > 1 && order(round - 1)[count - 1] === list[0]) [list[0], list[1]] = [list[1], list[0]];
  return list[n % count];
}

export interface ShowRequest {
  event: ShowEvent;
  /** 全国大会か */
  grand: boolean;
  seed: string;
  /** この試合で、同じ出来事が何回目か（0 から） */
  nth: number;
  /** 打者が塁に残っているか */
  onBase: boolean;
}
export function showcaseCuts({ event, grand, seed, nth, onBase }: ShowRequest): ShowCut[] {
  if (!grand) return LOCAL_SHOW[event];
  const list = GRAND_SHOWS[event];
  return list[rotate(list.length, `${seed}/${event}`, nth)].filter((c) => c !== 'BATTER_BASE' || onBase);
}

/** 本塁で刺したプレーなら、本塁へ投げた野手の守備位置。そうでなければ null */
export function homeTagThrower(o: PitchOutcome): string | null {
  const t = o.tracking;
  const out = t.runnerMoves?.some((r) => r.out && r.to === 4);
  if (!out || o.ballResult !== 'IN_PLAY') return null;
  // 外野からの返球は、base がなければ本塁へ投げたもの
  if (!(t.homeThrow && t.homeThrow.base === undefined) && t.throwBase !== 4) return null;
  return t.primaryFielderRole ?? null;
}

/** そのプレーのあとに見せる出来事。サヨナラは、すでに喜ぶ場面と整列があるので出さない */
export function showEventOf(o: PitchOutcome, gameOver: boolean): Exclude<ShowEvent, 'VICTORY'> | null {
  if (gameOver) return null;
  if (o.inPlayOutcome === 'HR') return 'HOMERUN';
  if (o.runsScored > 0) return 'SCORE';
  return homeTagThrower(o) ? 'TAG_OUT' : null;
}

/**
 * 伝令の見せ方。BASIC は耳打ちや話を聞いてうなずく。
 * 守備：敬礼して来て敬礼で帰る・みんなで笑う・肩を組んで輪になる・投手が汗をぬぐう。攻撃：手を合わせて送り出す・拳で気合いを入れる
 */
export type MessengerStyle = 'BASIC' | 'SALUTE' | 'LAUGH' | 'SHOULDERS' | 'SWEAT' | 'CLAP' | 'FIST';
const GRAND_MESSENGERS: Record<'OFFENSE' | 'DEFENSE', MessengerStyle[]> = {
  OFFENSE: ['BASIC', 'CLAP', 'FIST'],
  DEFENSE: ['BASIC', 'SALUTE', 'LAUGH', 'SHOULDERS', 'SWEAT'],
};
export const messengerStyles = (kind: 'OFFENSE' | 'DEFENSE', grand: boolean): MessengerStyle[] => (grand ? GRAND_MESSENGERS[kind] : ['BASIC']);
export function messengerStyle(kind: 'OFFENSE' | 'DEFENSE', grand: boolean, seed: string, nth: number): MessengerStyle {
  const list = messengerStyles(kind, grand);
  return list[rotate(list.length, `${seed}/${kind}`, nth)];
}
