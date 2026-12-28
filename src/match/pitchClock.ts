import type { MatchSpeed } from './types';

/** 自動で投げる間隔の既定 (ms) */
export const PITCH_INTERVAL_MS = 3000;
/** 設定で選べる間隔（秒） */
export const PITCH_INTERVAL_CHOICES = [1, 2, 3, 5, 8] as const;

/** 速さごとの間隔。ふつうに見る2倍までは設定した間隔（既定3秒）、4倍からは速さに合わせて縮める */
export function pitchIntervalOf(speed: MatchSpeed, baseMs: number): number {
  return Math.min(baseMs, (baseMs * 2) / (speed === 'FAST' ? 10 : speed));
}
export const pitchIntervalMs = (speed: MatchSpeed): number => pitchIntervalOf(speed, PITCH_INTERVAL_MS);

/** 次の1球を待たせる理由。1つでも当てはまる間は、間隔を数えない */
export interface PitchHolds {
  /** 投球・打球・判定の演出中 */
  playing: boolean;
  /** チェンジの得点板を出している */
  changing: boolean;
  gameOver: boolean;
  /** タイム画面を開いている */
  time: boolean;
  /** 作戦を選んでいる */
  tactics: boolean;
  /** 開発用の画面・球場を見る画面・ほかの画面を開いている */
  away: boolean;
}

export const isHeld = (h: PitchHolds): boolean => Object.values(h).some(Boolean);

/**
 * 自動投球の時計。投げられる状態が間隔のぶん途切れずに続いたら、1球投げてよい。
 * 途中で止まったら（プレー・タイムなど）、次に投げられるようになってから数え直す。
 */
export class PitchClock {
  private since: number | null = null;

  reset(): void {
    this.since = null;
  }

  /** 投げる時が来たら true を返し、数え直す */
  tick(now: number, ready: boolean, intervalMs: number): boolean {
    if (!ready) {
      this.since = null;
      return false;
    }
    this.since ??= now;
    if (now - this.since < intervalMs) return false;
    this.since = null;
    return true;
  }

  /** 次の1球までの進み具合 0〜1 */
  progress(now: number, intervalMs: number): number {
    return this.since === null ? 0 : Math.min(1, (now - this.since) / intervalMs);
  }
}
