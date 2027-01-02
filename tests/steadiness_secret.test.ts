import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { actions } from '../src/ui/core';
import { crest, steadinessNote } from '../src/ui/steadiness';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const knock = (n: number) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(200); actions['crest-knock']({ dataset: {} } as unknown as HTMLElement, {} as Event); } };

it('安定度はふだん出さず、ランクの印を続けて7回押すと出る。もう一度で消え、間があくと数え直す', () => {
  const row = () => steadinessNote({ steadiness: 4 });
  expect(crest('A')).not.toContain('安定度');
  expect(row()).toBe('');
  knock(6);
  vi.advanceTimersByTime(1500);
  knock(6);
  expect(row()).toBe('');
  knock(1);
  expect(row()).toContain('安定度');
  expect(row()).toContain('★★★★<i>★</i>');
  knock(7);
  expect(row()).toBe('');
});
