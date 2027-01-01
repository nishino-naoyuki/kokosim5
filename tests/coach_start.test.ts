/** はじめから → 監督の名前と顔 → 高校選び。戻っても、入れた名前と顔が残る */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { COACH_KEYS } from '../src/core/coach';
import { renderTitle } from '../src/ui/screens/title';
import { bindCoach, forgetNewCoach, newCoach, renderCoach } from '../src/ui/screens/coach';
import { renderSetup } from '../src/ui/screens/setup';
import { actions } from '../src/ui/core';

beforeEach(() => {
  forgetNewCoach();
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  vi.stubGlobal('location', { hash: '#/coach' });
  // 顔の画像は読みこまない
  vi.stubGlobal('fetch', () => new Promise(() => undefined));
  vi.stubGlobal('document', { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] });
});
afterEach(() => vi.unstubAllGlobals());

/** 画面の入力欄の代わり。書きこむと、画面と同じように伝わる */
function screen() {
  const html = renderCoach('NEW');
  const box = (id: string) => {
    const on: (() => void)[] = [];
    return { value: html.match(new RegExp(`id="co-${id}"[^>]*value="([^"]*)"`))![1], addEventListener: (_: string, f: () => void) => on.push(f), type(v: string) { this.value = v; on.forEach((f) => f()); } };
  };
  const parts: Record<string, unknown> = { '#co-family': box('family'), '#co-given': box('given'), '.su-go': { disabled: false } };
  bindCoach({ querySelector: (q: string) => parts[q] } as unknown as HTMLElement);
  return { html, family: parts['#co-family'] as ReturnType<typeof box>, given: parts['#co-given'] as ReturnType<typeof box>, next: parts['.su-go'] as { disabled: boolean } };
}
const press = (act: string, data: Record<string, string> = {}) => actions[act]({ dataset: data } as unknown as HTMLElement, {} as Event);

it('「はじめから」は監督の画面を開き、そこから高校選びへ進む', () => {
  expect(renderTitle()).toContain('data-to="coach">はじめから');
  expect(screen().html).toContain('data-act="coach-next"');
  press('coach-next');
  expect(location.hash).toBe('#/setup');
  expect(renderSetup()).toContain('data-to="coach"');
});
it('高校選びから戻っても、タイトルへ戻っても、名前と顔が残る。始めたら忘れる', () => {
  const a = screen();
  // 初めから、おまかせの名前と顔が入っている
  expect(a.family.value && a.given.value).toBeTruthy();
  a.family.type(' 小笠原 ');
  a.given.type('源太');
  press('coach-part', { k: 'hair', v: '1' });
  const made = newCoach();
  expect(made).toMatchObject({ family: '小笠原', given: '源太' });
  renderSetup();
  renderTitle();
  const b = screen();
  expect([b.family.value.trim(), b.given.value]).toEqual(['小笠原', '源太']);
  expect(newCoach()).toEqual(made);
  forgetNewCoach();
  expect(newCoach()).not.toEqual(made);
});
it('名字がないと進めない。部品は、端まで行くと反対の端へ回る', () => {
  const a = screen();
  a.family.type('　');
  expect(a.next.disabled).toBe(true);
  expect(newCoach().family).not.toBe('');
  a.family.type('森');
  expect(a.next.disabled).toBe(false);
  const before = newCoach().face;
  for (const k of COACH_KEYS) press('coach-part', { k, v: '-1' });
  for (const k of COACH_KEYS) press('coach-part', { k, v: '1' });
  expect(newCoach().face).toEqual(before);
});
