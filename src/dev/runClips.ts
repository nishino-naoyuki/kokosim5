/** 走塁の確認画面で再生する動き。試合と同じ計画（playDirector）から作る */
import {
  BASE_POINTS, LEAD_POINTS, linePath, planBaseRunner, planBatterRunner, planStealRunner, RunnerTimeline,
  type P2, type PlayRunContext, type RunnerPosture,
} from '../render/playDirector';

export interface RunClip {
  name: string;
  /** 打席から始まる（打席の左右で走り出しが変わる） */
  fromBox: boolean;
  startSec: number;
  endSec: number;
  timeline: RunnerTimeline;
  /** 顔を向ける先 */
  watch: P2;
  /** 見る向きをそろえる方向。無ければ、走る向きについて回る */
  heading?: number;
}

export type RunClipId = 'STEAL' | 'FIRST' | 'HEAD' | 'SINGLE' | 'DOUBLE' | 'HR' | 'TAG' | 'RETURN' | 'SPRINT' | 'RUN' | 'JOG' | 'SHUFFLE' | 'LEAD' | 'STAND';
export const RUN_CLIP_NAMES: Record<RunClipId, string> = {
  STEAL: '盗塁（リード→走る→滑り込み）', FIRST: '一塁を駆け抜ける', HEAD: '一塁へ頭から滑り込む', SINGLE: '単打（一塁を回って戻る）', DOUBLE: '二塁打（一塁を回って二塁へ）',
  HR: '本塁打（流して一周）', TAG: 'タッチアップ（三塁から本塁）', RETURN: '少し出て塁に戻る',
  SPRINT: '全力疾走（同じ速さ）', RUN: '流して走る', JOG: 'ゆっくり走る', SHUFFLE: '横歩き', LEAD: 'リードの構え', STAND: '塁上で待つ',
};
export const POSTURE_NAMES: Record<RunnerPosture, string> = {
  LEAD: 'リード', SHUFFLE: '横歩き', RUN: '走る', SLIDE: '滑り込み', HEAD_SLIDE: '頭からの滑り込み', STAND: '立つ', TAG_UP: 'タッチアップの構え', BATTING: '振り抜き', CHEER: '喜ぶ',
};

const MOUND: P2 = { x: 0, z: -18.44 };
const OUTFIELD: P2 = { x: 14, z: -75 };
const headingOf = (a: P2, b: P2) => Math.atan2(b.x - a.x, b.z - a.z);

/** ability は走力（0〜100） */
export function runClip(id: RunClipId, ability: number, bats: 'R' | 'L'): RunClip {
  const can = { speed: ability, accel: ability, reaction: ability };
  const ctx: PlayRunContext = {
    isFoul: false, bats, firstBaseArrivalSec: 4.9 - ability * 0.011, interceptSec: 2.6, firstImpactSec: 1.4, hasInfieldThrow: false, ballAtBase: {}, outsBefore: 0, isAirBall: false,
  };
  const clip = (timeline: RunnerTimeline, endSec: number, over: Partial<RunClip> = {}): RunClip => ({ name: RUN_CLIP_NAMES[id], fromBox: false, startSec: 0, endSec, timeline, watch: OUTFIELD, ...over });
  const first = LEAD_POINTS[1];
  const toSecond = headingOf(first, BASE_POINTS[2]);
  const steady = (mps: number) => {
    const path = linePath(first, BASE_POINTS[2]);
    const tl = new RunnerTimeline().jog(path, mps);
    return clip(tl, tl.endSec, { heading: toSecond, watch: BASE_POINTS[2] });
  };
  switch (id) {
    case 'STEAL': {
      const tl = planStealRunner({ from: 1, to: 2, out: false, ...can }, { startSec: -1.1 });
      // 構えて待つ時間は、走り出す前の 0.8 秒だけ見せる
      let go = -3;
      while (go < tl.arriveSec && tl.sample(go).posture === 'LEAD') go += 1 / 60;
      return clip(tl, tl.arriveSec + 1.5, { startSec: go - 0.8, heading: toSecond, watch: MOUND });
    }
    case 'FIRST': {
      const tl = planBatterRunner({ ...ctx, outcome: 'GROUNDOUT', hasInfieldThrow: true }, { from: 0, to: 1, out: false, ...can });
      return clip(tl, tl.arriveSec + 2.4, { fromBox: true });
    }
    case 'HEAD': {
      const tl = planBatterRunner({ ...ctx, outcome: 'GROUNDOUT', hasInfieldThrow: true, headFirst: true }, { from: 0, to: 1, out: true, ...can });
      return clip(tl, tl.arriveSec + 2.4, { fromBox: true });
    }
    case 'SINGLE': {
      const tl = planBatterRunner({ ...ctx, outcome: '1B' }, { from: 0, to: 1, out: false, ...can });
      return clip(tl, tl.endSec - 29, { fromBox: true });
    }
    case 'DOUBLE': {
      const tl = planBatterRunner({ ...ctx, outcome: '2B', ballAtBase: { 2: 8 } }, { from: 0, to: 2, out: false, ...can });
      return clip(tl, tl.arriveSec + 1.2, { fromBox: true });
    }
    case 'HR': {
      const tl = planBatterRunner({ ...ctx, outcome: 'HR', firstImpactSec: 4.5 }, { from: 0, to: 4, out: false, ...can });
      return clip(tl, tl.arriveSec + 1, { fromBox: true });
    }
    case 'TAG': {
      const tl = planBaseRunner({ ...ctx, outcome: 'SAC_FLY', isAirBall: true, ballAtBase: { 4: 6.6 } }, { from: 3, to: 4, out: false, ...can });
      return clip(tl, tl.arriveSec + 2, { heading: headingOf(BASE_POINTS[3], BASE_POINTS[4]) });
    }
    case 'RETURN': {
      const tl = planBaseRunner({ ...ctx, outcome: 'GROUNDOUT' }, { from: 1, to: 1, out: false, ...can });
      return clip(tl, tl.endSec - 29, { heading: toSecond });
    }
    case 'SPRINT': return steady(6.6 + ability * 0.022);
    case 'RUN': return steady(5);
    case 'JOG': return steady(2.6);
    case 'SHUFFLE': {
      const tl = new RunnerTimeline().jog(linePath(BASE_POINTS[1], { x: (first.x + BASE_POINTS[1].x) / 2 - 3, z: BASE_POINTS[1].z - 4 }), 2.2, 'SHUFFLE');
      return clip(tl, tl.endSec, { heading: toSecond, watch: MOUND });
    }
    case 'LEAD': return clip(new RunnerTimeline().hold(4, first, -first.x, -first.z, 'LEAD'), 4, { watch: MOUND });
    case 'STAND': return clip(new RunnerTimeline().hold(4, BASE_POINTS[1], -1, 0, 'STAND'), 4, { watch: MOUND });
  }
}

/** 途中で姿勢が変わる時刻（秒）。先頭は動きの始まり。走り出しの一瞬だけの「立つ」は数えない */
export function postureChanges(c: RunClip): { sec: number; posture: RunnerPosture }[] {
  const out: { sec: number; posture: RunnerPosture }[] = [];
  for (let sec = c.startSec; sec < c.endSec; sec += 1 / 60) {
    const { posture } = c.timeline.sample(sec);
    if (out.at(-1)?.posture !== posture) out.push({ sec, posture });
  }
  const lasts = (i: number) => (out[i + 1]?.sec ?? c.endSec) - out[i].sec;
  return out.filter((_, i) => i === 0 || lasts(i) > 0.1);
}
