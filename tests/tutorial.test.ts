import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { tutorialChapters } from '../src/ui/tutorialText';

const text = (area: string) => tutorialChapters(area).map((c) => c.pages.map((p) => p.text + (p.board ? p.board.title + p.board.rows.flat().join('') : '')).join('')).join('');

describe('遊び方の説明', () => {
  it('頼まれた5つの話がそろっている', () => {
    expect(tutorialChapters('福岡県').map((c) => c.key)).toEqual(expect.arrayContaining(['GOAL', 'YEAR', 'PRACTICE', 'RECORD', 'JAPAN']));
  });
  it('黒板は4行まで、話は3行に収まる長さ', () => {
    for (const c of tutorialChapters('福岡県')) for (const p of c.pages) {
      expect(p.board?.rows.length ?? 0).toBeLessThanOrEqual(4);
      expect(p.text.replace(/<.+?>/g, '').length, p.text).toBeLessThanOrEqual(p.board ? 62 : 93);
    }
  });
  it('夏の予選の月は、地方大会ごとの日程に合う', () => {
    expect(text('福岡県')).toContain('7月<b>夏の地方予選');
    expect(text('沖縄県')).toContain('6月<b>夏の地方予選');
  });
  it('代表監督の選ばれ方と点数は言わない', () => {
    expect(text('福岡県')).not.toMatch(/名声|ベスト8|8強|pt|ポイント/);
  });
  it('記録室のタブの名前が、本物と同じ', () => {
    const src = readFileSync('src/ui/screens/records.ts', 'utf8');
    for (const [k] of tutorialChapters('福岡県').find((c) => c.key === 'RECORD')!.pages.flatMap((p) => p.board?.rows ?? [])) expect(src).toContain(`'${k}'`);
  });
});
