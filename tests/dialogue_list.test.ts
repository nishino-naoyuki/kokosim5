import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createVoice, poolOf, type Said } from '../src/game/wordPool';
import { count, dialogueDoc, POOLS } from './dialogueList';

const FILE = 'doc/dialogue_list.md';
describe('セリフの一覧', () => {
  it('doc/dialogue_list.md は、コードの言葉と同じ', () => {
    if (process.env.WRITE_DIALOGUE) writeFileSync(FILE, dialogueDoc());
    expect(readFileSync(FILE, 'utf8').replace(/\r\n/g, '\n') === dialogueDoc(), 'WRITE_DIALOGUE=1 npx vitest run tests/dialogue_list.test.ts で書き直す').toBe(true);
  });
  it('どの蔵も、20年で使う数より多く、同じ言葉が2つない', () => {
    for (const p of POOLS) {
      expect(count(p), `${p.part} ${p.name}`).toBeGreaterThanOrEqual(p.need);
      const all = poolOf(p.lines, `list/${p.part}/${p.name}`);
      expect(all.length, `${p.part} ${p.name}`).toBe(count(p));
      expect(new Set(all).size, `${p.part} ${p.name}`).toBe(all.length);
      expect(all.some((t) => /[{}]/.test(t)), p.name).toBe(false);
    }
  });
  it('20年、見終えるたびに数を控えながら使っても、同じ言葉は出ない', () => {
    for (const p of POOLS) {
      const heard = new Set<string>();
      let said: Said = {};
      for (let i = 0; i < p.need; i++) {
        const v = createVoice(said, 'twenty');
        heard.add(v.say(`${p.part}/${p.name}`, p.lines));
        said = Object.fromEntries(Object.entries(v.used).map(([k, n]) => [k, (said[k] ?? 0) + n]));
      }
      expect(heard.size, `${p.part} ${p.name}`).toBe(p.need);
    }
  });
});
