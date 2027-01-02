/**
 * 名声度のために、これから始まるよその大会を、画面の裏で計算しておく（game/fame.ts）。
 * 別のスレッド（Worker）で1つずつ進めるので、画面は止まらない。試合や演出の間は休む。
 * まだ計算していない大会が始まる日まで進めるときだけ、終わるのを待つ。Workerが使えない端末では、その場で計算する
 */
import { cupsToDraft, draftWorld, makeDraft, putDraft, refreshFame, type CupDraft, type FameCupInfo, type FameWorld } from '../game/fame';
import type { FameJob } from '../game/fame.worker';
import { clubGame } from '../game/state';
import type { ScreenId } from './core';

/** 何日先に始まる大会まで計算しておくか。1度に進める日数より長くする */
const AHEAD = 60;
const QUIET: readonly ScreenId[] = ['main', 'players', 'training', 'order', 'facility', 'records', 'bench', 'cup', 'national', 'profile', 'entrance', 'graduation'];
let worker: Worker | null = null;
let broken = false;
let job: { world: FameWorld; cup: FameCupInfo } | null = null;
let quiet = false;
let waiting = false;

function stop(): void {
  broken = true;
  job = null;
  worker?.terminate();
  worker = null;
}
function next(): void {
  if (job || broken || !(quiet || waiting)) return;
  const s = clubGame();
  // 自校の試合のあとに後回しにした分は、今日までの大会がそろったところで作り直す
  if (s.season?.fame?.due && !cupsToDraft(s, 0).length) refreshFame(s);
  const cup = cupsToDraft(s, AHEAD)[0];
  if (!cup) return;
  try {
    if (!worker) {
      worker = new Worker(new URL('../game/fame.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<CupDraft>) => {
        const done = job!;
        job = null;
        // 待つ間に別のゲームを始めていたら、使わない
        if (draftWorld(clubGame()).worldSeed === done.world.worldSeed) putDraft(done.world, done.cup, data);
        next();
      };
      worker.onerror = stop;
    }
    job = { world: draftWorld(s), cup };
    worker.postMessage(job satisfies FameJob);
  } catch {
    stop();
  }
}

/** 画面を描くたびに呼ぶ */
export function keepFameReady(screen: ScreenId): void {
  quiet = QUIET.includes(screen);
  next();
}

/** days 日進めるのに要る計算が残っているか */
export const fameWaits = (days: number): boolean => cupsToDraft(clubGame(), days).length > 0;
/** 残りの計算が終わったら then を呼ぶ。待つ間は、済んだ割合（0〜1）を show に渡す */
export function waitFame(days: number, show: (done: number) => void, then: () => void): void {
  const total = cupsToDraft(clubGame(), days).length;
  waiting = true;
  const step = () => {
    let left = cupsToDraft(clubGame(), days);
    if (broken && left.length) {
      putDraft(clubGame(), left[0], makeDraft(draftWorld(clubGame()), left[0]));
      left = left.slice(1);
    }
    if (!left.length) {
      waiting = false;
      return then();
    }
    show(1 - left.length / total);
    next();
    setTimeout(step, broken ? 0 : 50);
  };
  step();
}
