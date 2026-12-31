import { SAMPLE_RATE, type FxBankData } from './types';

const clip = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export interface FxMixParams {
  dryBuffer: Float32Array;
  beatSec: number;
  lineTimings: readonly number[];
  fxMask: number;
  fx: FxBankData;
  isBackingOnly?: boolean;
}

/**
 * Mix selected 合いの手 (11 kinds, bitmask 0..2047) into a copy of `dryBuffer`.
 * Does NOT alter the melody or dry buffer so FX can be toggled freely after composition.
 *
 * Bit mapping:
 *  bit 0 (1):    01 犬の合いの手
 *  bit 1 (2):    02 猫の合いの手
 *  bit 2 (4):    03 応援席の手拍子
 *  bit 3 (8):    04 先生の笛
 *  bit 4 (16):   05 最後にワンワン
 *  bit 5 (32):   06 お寺の鐘
 *  bit 6 (64):   07 クイーカ
 *  bit 7 (128):  08 オイ！オイ！オイ！
 *  bit 8 (256):  09 男子の笑い声
 *  bit 9 (512):  10 女子の笑い声
 *  bit 10 (1024): 11 監督の笑い声
 */
export function mixFx(params: FxMixParams): Float32Array {
  const { dryBuffer, beatSec: B, lineTimings, fxMask: mask, fx, isBackingOnly } = params;
  if (isBackingOnly || !mask) {
    return dryBuffer.slice();
  }

  const R = SAMPLE_RATE;
  const x = dryBuffer.slice();
  const end = x.length / R - 0.4 - 4 * B;

  function mixBark(timeSec: number, idx: number, vol: number): void {
    const y = fx.barks[idx];
    if (!y) return;
    const pos = Math.round(timeSec * R);
    if (pos < 0) return;
    for (let k = 0; k < y.length && pos + k < x.length; k++) {
      x[pos + k] = Math.max(-0.98, Math.min(0.98, x[pos + k] * 0.88 + y[k] * vol));
    }
  }

  function mixExtra(timeSec: number, idx: number, gain: number): void {
    const a = fx.extras[idx];
    if (!a) return;
    const o = Math.round(timeSec * R);
    if (o < 0) return;
    const n = Math.min(x.length - o, a.length);
    for (let k = 0; k < n; k++) {
      x[o + k] += a[k] * gain * Math.min(1, (n - k) / 1800);
    }
  }

  // 01 犬の合いの手 & 02 猫の合いの手
  const dog = (mask & 1) !== 0;
  const cat = (mask & 2) !== 0;
  if (dog) {
    mixBark(0.2 + B, 0, 0.44);
    if (!cat) mixBark(0.2 + 2 * B, 1, 0.4);
    mixBark(end - 0.44 * B, 0, 0.42);
  }
  lineTimings.forEach((t, j) => {
    if (cat && (!dog || j % 2 === 0)) {
      mixBark(t - 1.2 * B, 2, 0.31);
    } else if (dog && j > 0) {
      mixBark(t - 0.44 * B, j % 2, 0.43);
    }
  });
  if (cat) {
    mixBark(end + 0.12, 2, 0.35);
  }

  // 05 最後にワンワン
  if (mask & 16) {
    mixBark(end + 2.5 * B, 0, 0.47);
    mixBark(end + 3 * B, 1, 0.46);
  }

  // 06 お寺の鐘
  if (mask & 32) {
    mixExtra(0.13, 0, 0.56);
    mixExtra(end, 0, 0.45);
  }

  // 07 クイーカ
  if (mask & 64) {
    mixExtra(0.2 + 1.5 * B, 1, 0.52);
    lineTimings.slice(1).forEach((t, i) => mixExtra(t - 0.6 * B, 1 + (i % 2), 0.43));
    mixExtra(end + 0.55 * B, 1, 0.54);
  }

  // 08 オイ！オイ！オイ！
  if (mask & 128) {
    for (let j = 0; j < 3; j++) {
      mixExtra(0.2 + (j + 1) * B, 3 + j, 0.48);
      mixExtra(end + (j + 1) * B, 3 + j, 0.55);
    }
  }

  // 03 応援席の手拍子 & 04 先生の笛 (synthesized in tempo)
  if (mask & 12) {
    let seed = 51;
    for (let i = 0; i < (end - 0.2) / B; i++) {
      const pos = Math.round((0.2 + i * B) * R);
      if (mask & 4 && i % 2 === 1) {
        for (let k = 0; k < 3500 && pos + k < x.length; k++) {
          seed = (seed * 16807) % 2147483647;
          x[pos + k] += (seed / 1073741824 - 1) * 0.23 * Math.exp(-k / 715);
        }
      }
      if (mask & 8 && i % 8 === 2) {
        for (let k = 0; k < 5800 && pos + k < x.length; k++) {
          x[pos + k] += 0.083 * Math.sin(0.72 * k + Math.sin(k * 0.02) * 1.6) * Math.sin((Math.PI * k) / 5800);
        }
      }
    }
    for (let i = 0; i < x.length; i++) {
      x[i] = Math.min(0.99, Math.max(-0.99, x[i]));
    }
  }

  // 09 男子の笑い声, 10 女子の笑い声, 11 監督の笑い声 (sequenced without overlap)
  if (mask & 1792) {
    const picks = fx.laughs.filter((_, j) => (mask & (256 << j)) !== 0);
    const slots = [0.12, ...lineTimings.slice(1), Math.min(end, x.length / R - 2.05)];
    picks.forEach((clipData, j) => {
      const t =
        slots.length >= picks.length
          ? slots[Math.round((j * (slots.length - 1)) / Math.max(1, picks.length - 1))]
          : 0.12 + ((end - 0.12) * j) / Math.max(1, picks.length - 1);
      const o = Math.max(0, Math.round(t * R));
      const N = Math.min(clipData.length, x.length - o);
      for (let k = 0; k < N; k++) {
        x[o + k] += 0.53 * clipData[k] * clip((N - k) / 700);
      }
    });
  }

  // Prevent clipping after additive FX mixing
  if (mask & 2016) {
    let peak = 1;
    for (let i = 0; i < x.length; i++) {
      const abs = Math.abs(x[i]);
      if (abs > peak) peak = abs;
    }
    if (peak > 1) {
      const scale = 0.96 / peak;
      for (let i = 0; i < x.length; i++) {
        x[i] *= scale;
      }
    }
  }

  return x;
}
