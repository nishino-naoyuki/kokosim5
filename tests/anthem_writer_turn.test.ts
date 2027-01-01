import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const turned: string[] = [];
const native = { on: true };
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => native.on },
  registerPlugin: (name: string) => ({ turn: async (o: { to: string }) => { turned.push(`${name}:${o.to}`); } }),
}));
const locked: string[] = [];

/** 画面の部品の代わり。歌詞を書く画面が使うところだけ */
function fake(field = ''): Record<string, unknown> {
  const el: Record<string, unknown> = {
    dataset: { field }, style: {}, value: '', innerHTML: '', classList: { toggle() {} },
    setAttribute() {}, addEventListener() {}, remove() {}, focus() {}, setSelectionRange() {},
    querySelector: () => fake(), querySelectorAll: (q: string) => (q.includes('data-field') ? [fake('text')] : []),
  };
  return el;
}
beforeEach(() => {
  turned.length = locked.length = 0;
  vi.stubGlobal('document', { createElement: () => fake(), body: { append() {} } });
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('innerHeight', 360);
  vi.stubGlobal('screen', { orientation: { lock: async (t: string) => { locked.push(t); } } });
});
afterEach(() => vi.unstubAllGlobals());

const writer = { sheet: () => 'SING' as const, setSheet() {}, get: () => '', set() {}, count: () => '', tags: [], presets: [], usePreset() {}, done() {} };

it('歌詞を書く間だけ縦にする。アプリ版はアプリの側に頼み、Web版はブラウザに頼む', async () => {
  const { openWriter, closeWriter } = await import('../src/ui/anthemWriter');
  openWriter(writer, 'text');
  closeWriter();
  expect(turned).toEqual(['ScreenTurn:portrait', 'ScreenTurn:landscape']);
  expect(locked).toEqual([]);
  native.on = false;
  openWriter(writer, 'text');
  closeWriter();
  expect(locked).toEqual(['portrait', 'landscape']);
  expect(turned).toHaveLength(2);
});
