import { describe, expect, it } from 'vitest';
import { formFileText, refuseSave } from '../scripts/formSavePlugin';

describe('フォームの保存（開発サーバー）', () => {
  it('同じサーバーのページから、決まった3つのファイルだけに書ける', () => {
    const [o, h] = ['http://localhost:5173', 'localhost:5173'];
    expect(refuseSave('POST', o, h, 'runnerFormEdits.json')).toBe(0);
    expect(refuseSave('GET', o, h, 'runnerFormEdits.json')).toBe(405);
    expect(refuseSave('POST', 'http://example.com', h, 'runnerFormEdits.json')).toBe(403);
    expect(refuseSave('POST', undefined, h, 'runnerFormEdits.json')).toBe(403);
    expect(refuseSave('POST', 'null', h, 'runnerFormEdits.json')).toBe(403);
    for (const f of ['../main.ts', 'schoolData.ts', '', null]) expect(refuseSave('POST', o, h, f)).toBe(400);
  });
  it('フォームの直しでないものは書かない', () => {
    expect(formFileText('{}')).toBe('{}\n');
    expect(JSON.parse(formFileText('{"RUN":[{"t":0,"joints":{"neck":[1,2]}}]}')!)).toEqual({ RUN: [{ t: 0, joints: { neck: [1, 2] } }] });
    for (const bad of ['', '[]', 'null', '{"RUN":3}', '{"RUN":[{"t":"0","joints":{}}]}', '{"RUN":[null]}']) expect(formFileText(bad)).toBeNull();
  });
});
