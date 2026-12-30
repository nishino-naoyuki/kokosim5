import { describe, expect, it } from 'vitest';
import { catchErrorRate, isRunningCatch, isShortHop } from '../src/core/fielderRead';

const state = (over: Partial<Parameters<typeof catchErrorRate>[0]> = {}) => ({ running: false, dive: false, shortHop: false, ...over });

describe('捕球のエラーの倍率', () => {
  it('走りながらは2倍、飛びつきは3倍、ショートバウンドは1.5倍', () => {
    expect(catchErrorRate(state())).toBe(1);
    expect(catchErrorRate(state({ running: true }))).toBe(2);
    expect(catchErrorRate(state({ dive: true }))).toBe(3);
    expect(catchErrorRate(state({ shortHop: true }))).toBe(1.5);
  });

  it('飛びつきに走りながらは重ねず、ショートバウンドは重ねる', () => {
    expect(catchErrorRate(state({ running: true, dive: true }))).toBe(3);
    expect(catchErrorRate(state({ running: true, shortHop: true }))).toBe(3);
    expect(catchErrorRate(state({ dive: true, shortHop: true }))).toBe(4.5);
  });

  it('早く着いて待てる球や、ほとんど動かない球は、走りながらにしない', () => {
    expect(isRunningCatch(6, 0.05)).toBe(true);
    expect(isRunningCatch(6, 0.8)).toBe(false);
    expect(isRunningCatch(0.4, 0.05)).toBe(false);
  });

  it('弾んだ直後の低い球だけをショートバウンドにする', () => {
    const bounces = [{ t: 0.5 }, { t: 1.0 }];
    expect(isShortHop(bounces, 1.05, 0.2, 3)).toBe(true);
    expect(isShortHop(bounces, 1.3, 0.4, 1.5)).toBe(false); // 弾んでから時間がたった
    expect(isShortHop(bounces, 0.98, 0.2, -3)).toBe(false); // 弾む前
    expect(isShortHop(bounces, 1.05, 0.04, 0)).toBe(false); // 転がっている
    expect(isShortHop([], 0.6, 0.3, 2)).toBe(false); // まだ弾んでいない
  });
});
