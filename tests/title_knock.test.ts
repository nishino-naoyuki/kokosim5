import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { actions } from '../src/ui/core';
import { renderTitle } from '../src/ui/screens/title';
import '../src/ui/screens/stadiums';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  vi.stubGlobal('location', { hash: '#/title' });
  vi.stubGlobal('document', { getElementById: () => ({ innerHTML: '' }), querySelector: () => null, querySelectorAll: () => [] });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const knock = (n: number) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(200); actions['title-knock']({} as HTMLElement, {} as Event); } };

it('球場の編集はタイトルに出さず、絵を続けて7回押すと開く。間があくと数え直す', () => {
  expect(renderTitle()).not.toContain('球場の編集');
  knock(6);
  vi.advanceTimersByTime(1500);
  knock(6);
  expect(location.hash).toBe('#/title');
  knock(1);
  expect(location.hash).toBe('#/stadiums');
});
