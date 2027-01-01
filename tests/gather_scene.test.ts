import type * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startTrialGame } from '../src/game/state';
import { createStadiumMatch } from '../src/dev/stadiumMatch';
import type { LiveMatchState } from '../src/match/types';
import { initMatch3D, setCameraSettings, type InPlayCameraStyle, type Match3DScene } from '../src/render/match3d';
import { getAllStadiumCatalog, PRACTICE_STADIUMS } from '../src/render/stadium';
import { sceneClock } from '../src/render/substitution';
import { actions } from '../src/ui/core';
import { getActiveMatch, mountMatch3D, openDebugMatch } from '../src/ui/screens/match';

/** 試合の画面のテストで、3D画面の代わりにする物（null なら本物を作る）と、投球の直前に試合の場面を決める物 */
const fake = vi.hoisted(() => ({ scene: null as unknown, before: null as ((m: LiveMatchState) => void) | null }));
vi.mock('../src/match/cpuTactics', async (original) => ({
  ...(await original<typeof import('../src/match/cpuTactics')>()),
  manageCpuTactics: (m: LiveMatchState) => fake.before?.(m),
}));
vi.mock('../src/render/match3d', async (original) => {
  const real = await original<typeof import('../src/render/match3d')>();
  return { ...real, initMatch3D: (...args: Parameters<typeof real.initMatch3D>) => fake.scene ?? real.initMatch3D(...args) };
});
vi.mock('three', async (original) => {
  const element = { parentElement: null, parentNode: null, isConnected: false };
  class WebGLRenderer {
    domElement = element;
    shadowMap = {};
    setPixelRatio() {}
    setSize() {}
    dispose() {}
    forceContextLoss() {}
  }
  return { ...(await original<typeof THREE>()), WebGLRenderer };
});

let nowMs = 0;
let frames: ((t: number) => void)[] = [];
/** 画面を、場面が終わる（done が呼ばれる）まで描く。長くても sec 秒 */
function play(sec: number, done: ReturnType<typeof vi.fn>, look: () => void): void {
  for (const end = nowMs + sec * 1000; nowMs < end && !done.mock.calls.length;) {
    nowMs += 50;
    frames.splice(0).forEach((f) => f(nowMs));
    look();
  }
}
const host = { clientWidth: 844, clientHeight: 390, appendChild: () => undefined, getBoundingClientRect: () => ({ width: 844 }) };

beforeEach(() => {
  nowMs = 1000;
  frames = [];
  fake.scene = fake.before = null;
  const pen: object = new Proxy({}, { get: (_, key) => (key === 'measureText' ? () => ({ width: 10 }) : () => ({ addColorStop: () => undefined, data: new Uint8ClampedArray(4) })), set: () => true });
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { if (id > 0) frames[id - 1] = () => undefined; });
  vi.stubGlobal('window', { devicePixelRatio: 1, innerHeight: 390, addEventListener: () => undefined, removeEventListener: () => undefined, setTimeout, clearTimeout, setInterval: () => 1, clearInterval: () => undefined });
  vi.stubGlobal('document', {
    createElement: () => ({ getContext: () => pen, style: {}, dataset: {}, classList: { add: () => undefined }, remove: () => undefined, append: () => undefined }),
    getElementById: (id: string) => (id === 'match-canvas-host' ? host : null),
    querySelector: () => null, querySelectorAll: () => [], body: { append: () => undefined, appendChild: () => undefined },
  });
  vi.stubGlobal('Path2D', class {});
  vi.stubGlobal('fetch', () => Promise.reject(new Error('顔の画像は使わない')));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.stubGlobal('location', { hash: '#/match', href: '', assign: vi.fn() });
});
afterEach(() => {
  setCameraSettings({ style: 'TV_BROADCAST' });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const MOUND = { x: 0.12, z: -18.44 };
const near = (o: THREE.Object3D, at = MOUND) => Math.hypot(o.position.x - at.x, o.position.z - at.z);
/** 見えている選手のうち、マウンドのまわりにいる人数。本塁でしゃがむ捕手は、いてはいけない */
function gathered(m: Match3DScene, radius: number): number {
  expect(m.catcherMesh.visible).toBe(false);
  return players(m).filter((o) => near(o) < radius).length;
}
/** 投手と、見えている野手（捕手の立ち姿と、ベンチから出た選手もふくむ） */
const players = (m: Match3DScene) => m.scene.children.filter((o) => o.visible && (o === m.pitcherMesh || bodies.has(o)));
let bodies = new Set<THREE.Object3D>();
function open(style: InPlayCameraStyle): Match3DScene {
  setCameraSettings({ style });
  const m = initMatch3D(host as unknown as HTMLElement, PRACTICE_STADIUMS.practiceA);
  m.setCameraMode('IN_PLAY_WIDE');
  // 打球の画面で出る、守備位置の7人と立ち姿の捕手
  const wide = new Set(m.scene.children.filter((o) => o.visible));
  m.setCameraMode('RUNNER_SIDE_VIEW');
  bodies = new Set([...wide].filter((o) => !o.visible && o !== m.pitcherMesh && typeof o.userData.setPose !== 'function'));
  expect(bodies.size).toBe(8);
  m.setCameraMode('PITCH_VIEW');
  m.setPlaybackSpeed(1);
  return m;
}
const STYLES: InPlayCameraStyle[] = ['TV_BROADCAST', 'DYNAMIC', 'SPECTATOR', 'FIRST_PERSON'];
const MATE = { face: undefined, jerseyNumber: 12 } as unknown as Parameters<Match3DScene['playMessenger']>[1];

describe('打者の顔', () => {
  it('打者を替えると、顔を描くまでは準備中で、絵を読めなくても準備は終わる', async () => {
    const m = open('TV_BROADCAST');
    const face = (faceSeed: string) => ({ face: { faceSeed } }) as Parameters<Match3DScene['setBatterUniform']>[0];
    m.setBatterUniform(face('a'));
    expect(m.isBatterFaceReady()).toBe(false);
    await vi.waitFor(() => expect(m.isBatterFaceReady()).toBe(true));
    // 同じ打者のままなら、待たない
    m.setBatterUniform(face('a'));
    expect(m.isBatterFaceReady()).toBe(true);
    m.setBatterUniform(face('b'));
    expect(m.isBatterFaceReady()).toBe(false);
  });
});

describe('マウンドに集まる場面', () => {
  for (const style of STYLES) {
    it(`守りの伝令では、内野手と捕手が集まり、歩いて守備位置へ戻る（${style}）`, () => {
      const m = open(style);
      const home = new Map([...bodies].map((o) => [o, o.position.clone()]));
      const done = vi.fn();
      m.playMessenger('DEFENSE', MATE, false, done);
      let most = 0;
      let step = 0;
      const last = new Map([...bodies].map((o) => [o, o.position.clone()]));
      play(20, done, () => {
        if (!done.mock.calls.length) most = Math.max(most, gathered(m, 2));
        // 途中で画面を描き直しても、設定を変えても、集まったまま
        if (nowMs % 1000 === 0) { m.resize(); m.refreshCameraView(); }
        for (const o of bodies) {
          step = Math.max(step, o.position.distanceTo(last.get(o)!));
          last.get(o)!.copy(o.position);
        }
      });
      expect(most).toBe(6);
      expect(done).toHaveBeenCalledTimes(1);
      expect(step).toBeLessThan(0.5);
      for (const [o, at] of home) expect(near(o, at)).toBeLessThan(0.1);
      m.dispose();
    }, 30_000);
    it(`試合終了では内野手が、優勝では9人が集まる（${style}）`, () => {
      const m = open(style);
      for (const [kind, men] of [['TOUCH', 6], ['GATHER', 9]] as const) {
        let most = 0;
        const done = vi.fn();
        m.playGameSet(kind, Array.from({ length: 6 }, () => MATE), true, done);
        play(25, done, () => {
          if (nowMs % 1000 === 0) m.resize();
          if (!done.mock.calls.length) most = Math.max(most, gathered(m, 5.2));
        });
        expect(most, kind).toBe(men);
        expect(done).toHaveBeenCalledTimes(1);
      }
      m.dispose();
    }, 30_000);
  }
  it('画面が隠れている間は進まず、続きから歩く', () => {
    const clock = sceneClock(2);
    expect(clock(5000).t).toBe(0);
    expect(clock(5050).t).toBeCloseTo(0.1);
    expect(clock(65_050).t).toBeLessThan(0.6);
  });
});

describe('試合の流れの中の、集まる場面', () => {
  type Done = () => void;
  /** 相手校を選ぶ乱数（0〜1）。県内の強い順の8校から選ばれる */
  const OPPONENT = 0;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    Object.assign(window, { setTimeout, clearTimeout });
  });
  afterEach(() => { vi.useRealTimers(); });
  function start(practice = false, opening = false): Record<string, unknown[][]> {
    const calls: Record<string, unknown[][]> = {};
    fake.scene = new Proxy({ renderer: { domElement: {} } } as Record<string, unknown>, {
      get: (o, key: string) => o[key] ?? ((...args: unknown[]) => { (calls[key] ??= []).push(args); return false; }),
      set: (o, key: string, v) => { o[key] = v; return true; },
    });
    // 相手校は Math.random で選ばれ、試合の運の種も相手校で決まる。固定して、毎回同じ試合にする
    vi.spyOn(Math, 'random').mockReturnValue(OPPONENT);
    startTrialGame(createStadiumMatch(getAllStadiumCatalog()[0].spec, undefined, 'a').game);
    openDebugMatch({ opening, hold: true, speed: 1, practice });
    mountMatch3D(true);
    return calls;
  }
  const click = (act: string) => actions[act](document.body, { isTrusted: false } as Event);
  /** 1球進める。伝令が先に出たら、それを見せ終えて戻る。cut が false なら、プレーのあとのカットは終わらせない */
  async function step(calls: Record<string, unknown[][]>, cut = true): Promise<void> {
    const count = (key: string) => calls[key]?.length ?? 0;
    const [sent, thrown, shown] = ['playMessenger', 'playPitchAnimation', 'playShowcase'].map(count);
    click('step-pitch');
    if (count('playMessenger') > sent) return (calls.playMessenger.at(-1)![3] as Done)();
    // 前の場面が終わらず、投げられないまま回り続けない
    expect(count('playPitchAnimation')).toBe(thrown + 1);
    await (calls.playPitchAnimation.at(-1)![1] as Done)();
    await vi.advanceTimersByTimeAsync(500);
    // 本塁でアウトになったときなどのカット
    if (cut && count('playShowcase') > shown) (calls.playShowcase.at(-1)![1] as Done)();
  }
  it('プレーの途中で出した伝令は、そのプレーが終わってから見せる', async () => {
    const calls = start();
    click('step-pitch');
    expect(calls.playPitchAnimation).toHaveLength(1);
    click('send-msg');
    expect(calls.playMessenger).toBeUndefined();
    await (calls.playPitchAnimation[0][1] as Done)();
    await vi.runAllTimersAsync();
    click('step-pitch');
    expect(calls.playMessenger).toHaveLength(1);
    expect(calls.playPitchAnimation).toHaveLength(1);
    (calls.playMessenger[0][3] as Done)();
    click('step-pitch');
    expect(calls.playPitchAnimation).toHaveLength(2);
  });
  it('TV中継で打者が替わるときは、投球画面へ戻さず、次の打者の顔を描いてからつなぐ', async () => {
    const calls = start();
    const up = () => {
      const m = getActiveMatch()!;
      const t = m.isBottom ? m.teamB : m.teamA;
      return t.lineup[t.currentBatterIndex % t.lineup.length].id;
    };
    const seen = { same: 0, next: 0 };
    for (let i = 0; i < 30; i++) {
      const thrown = calls.playPitchAnimation?.length ?? 0;
      const before = up();
      const prepared = calls.prepareBatterFace?.length ?? 0;
      await step(calls);
      if (calls.playPitchAnimation.length > thrown) {
        const changed = up() !== before;
        seen[changed ? 'next' : 'same']++;
        expect((calls.playPitchAnimation.at(-1)![4] as { holdEnd: boolean }).holdEnd).toBe(changed);
        if (changed) expect((calls.prepareBatterFace.at(-1)![0] as { id: string }).id).toBe(up());
        else expect(calls.prepareBatterFace?.length ?? 0).toBe(prepared);
      }
      click('close-inning-board');
    }
    expect(Math.min(seen.same, seen.next)).toBeGreaterThan(2);
  });
  for (const [name, scoreB, gathers] of [['リードを広げて決めたコールドでは、得点板だけで終わらず集まる', 6, 1], ['サヨナラは、本塁で喜んだあとなので集まらない', 0, 0]] as const) it(name, async () => {
    const calls = start();
    let over = () => false;
    // 満塁の7回裏・9回裏から、点が入って終わるまで投げる
    fake.before = (m) => {
      const men = (m.isBottom = true) && m.teamB.lineup;
      Object.assign(m, {
        inning: scoreB ? 7 : 9, mercyRule: true, outs: 0, scoreA: 0, scoreB, lineScoreA: Array(9).fill(0), lineScoreB: Array(9).fill(0),
        bases: Object.fromEntries([1, 2, 3].map((b) => [`b${b}`, men[(m.teamB.currentBatterIndex + 9 - b) % 9]])),
      });
      over = () => m.isGameOver;
    };
    // 1球目から、画面にも7回裏・9回裏として見せる（投球の途中で変えると、1回表の球として扱われる）
    fake.before(getActiveMatch()!);
    for (let i = 0; i < 200 && !over(); i++) {
      await step(calls);
      if (!over()) click('close-inning-board');
    }
    expect(over()).toBe(true);
    expect(calls.playGameSet?.length ?? 0).toBe(gathers);
    (calls.playGameSet?.[0][3] as Done | undefined)?.();
    // 喜んだあとは、両校の整列・礼・握手をはさんでから結果へ進む
    await vi.runAllTimersAsync();
    if (!calls.playClosing) click('skip-game-set');
    expect(calls.playClosing).toHaveLength(1);
    const [show, hooks] = calls.playClosing[0] as [{ walkOff: boolean }, { onEnd: Done }];
    expect(show.walkOff).toBe(!gathers);
    hooks.onEnd();
    await vi.runAllTimersAsync();
    expect(calls.playClosing).toHaveLength(1);
  });
  it('試合前の整列は、公式戦だけで見せる。球場の紹介は、どちらも同じ長さ', () => {
    expect(start(false, true).playOpening[0][2]).toEqual({ ceremony: true, quick: false });
    expect(start(true, true).playOpening[0][2]).toEqual({ ceremony: false, quick: false });
  });
  it('練習試合では、サヨナラの出迎えも、試合後の場面も出さず、結果へ進む', async () => {
    const calls = start(true);
    fake.before = (m) => {
      m.isBottom = true;
      const men = m.teamB.lineup;
      Object.assign(m, {
        inning: 9, outs: 0, scoreA: 0, scoreB: 0, lineScoreA: Array(9).fill(0), lineScoreB: Array(9).fill(0),
        bases: Object.fromEntries([1, 2, 3].map((b) => [`b${b}`, men[(m.teamB.currentBatterIndex + 9 - b) % 9]])),
      });
    };
    fake.before(getActiveMatch()!);
    for (let i = 0; i < 200 && !getActiveMatch()!.isGameOver; i++) {
      await step(calls);
      if (!getActiveMatch()!.isGameOver) click('close-inning-board');
    }
    expect(getActiveMatch()!.isGameOver).toBe(true);
    expect((calls.playPitchAnimation.at(-1)![4] as { cheer?: unknown }).cheer).toBeUndefined();
    await vi.runAllTimersAsync();
    for (const scene of ['playGameSet', 'playClosing', 'playShowcase']) expect(calls[scene]).toBeUndefined();
  });
  it('点が入ったあとのカットの間は次の球を投げず、終わると試合が続く', async () => {
    const calls = start();
    fake.before = (m) => {
      const { lineup } = m.isBottom ? m.teamB : m.teamA;
      Object.assign(m, { inning: 3, outs: 0, scoreA: 0, scoreB: 0, bases: { b1: null, b2: lineup[7], b3: lineup[8] } });
    };
    // 1球目から3回の球にする（投球の途中で変えると、回が替わったことになり、得点板が出る）
    fake.before(getActiveMatch()!);
    for (let i = 0; i < 200 && !calls.playShowcase; i++) {
      await step(calls, false);
      if (!calls.playShowcase) click('close-inning-board');
    }
    expect(calls.playShowcase).toHaveLength(1);
    const before = { ...getActiveMatch()! };
    const thrown = calls.playPitchAnimation.length;
    click('step-pitch');
    expect(calls.playPitchAnimation).toHaveLength(thrown);
    (calls.playShowcase[0][1] as Done)();
    // 見せ方は、点・アウト・走者を変えない
    const { scoreA, scoreB, outs, bases } = getActiveMatch()!;
    expect({ scoreA, scoreB, outs, bases }).toEqual({ scoreA: before.scoreA, scoreB: before.scoreB, outs: before.outs, bases: before.bases });
    click('step-pitch');
    expect(calls.playPitchAnimation).toHaveLength(thrown + 1);
  });
});
