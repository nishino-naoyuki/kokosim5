/**
 * 月が変わったら、全国のランキングを画面の裏で作り直しておく（game/playerRanking.ts）。
 * 1回に少しずつ進め、試合や入学式などの演出の間は休む。続きは、次にふつうの画面が出たときに進める。
 */
import { prepareRanking } from '../game/playerRanking';
import { game } from '../game/state';
import type { ScreenId } from './core';

/** 1回に計算する時間と、次までの休み（ミリ秒）。動いている背景がかくつかない長さにする */
const SLICE = 10;
const REST = 16;
/** 画面を出したすぐあとは、その画面の準備を先にする */
const FIRST_REST = 800;
const QUIET: readonly ScreenId[] = ['main', 'players', 'training', 'order', 'facility', 'records', 'bench', 'cup'];
let timer = 0;

/** 画面を描くたびに呼ぶ。もうできていれば、何もしない */
export function keepRanking(screen: ScreenId): void {
  clearTimeout(timer);
  if (!QUIET.includes(screen)) return;
  const step = () => {
    // 記録室で待っている間は、そちらが速く進める（playerRankView.ts）
    const waiting = document.querySelector('.pr-wait') !== null;
    if (!waiting && prepareRanking(game(), null, SLICE) >= 1) return;
    timer = window.setTimeout(step, waiting ? FIRST_REST : REST);
  };
  timer = window.setTimeout(step, FIRST_REST);
}
