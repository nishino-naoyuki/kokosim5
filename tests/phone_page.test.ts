import { describe, expect, it } from 'vitest';
import { phoneHtml, sortAddresses } from '../scripts/phonePagePlugin';

describe('スマホで遊ぶページ', () => {
  it('外へ出るときの住所を先に、つながらない仮の住所を最後にする', () => {
    expect(sortAddresses(['169.254.1.2', '172.20.0.1', '192.168.56.1', '192.168.0.12'], '192.168.0.12')).toEqual(['192.168.0.12', '192.168.56.1', '172.20.0.1', '169.254.1.2']);
  });
  it('QRコードと文字の住所が同じで、予備の住所も出る', () => {
    const made: string[] = [];
    const html = phoneHtml(['192.168.0.12', '172.20.0.1'], 5180, (u) => { made.push(u); return '<svg></svg>'; });
    expect(made).toEqual(['http://192.168.0.12:5180/', 'http://192.168.0.12:5180/stadium-view.html', 'http://192.168.0.12:5180/debug.html']);
    for (const u of [...made, 'http://172.20.0.1:5180/']) expect(html).toContain(`href="${u}"`);
  });
  it('ネットワークにつながっていなければ、そう伝える', () => {
    expect(phoneHtml([], 5180, () => '')).toContain('つながっていません');
  });
});
