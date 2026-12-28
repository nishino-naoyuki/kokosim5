import { describe, expect, it } from 'vitest';
import { gameName } from '../src/core/schoolNames';
import { createStadiumMatch, stadiumByName, stadiumMatchUrl, stadiumViewUrl } from '../src/dev/stadiumMatch';
import { getAllStadiumCatalog } from '../src/render/stadium';

const catalog = getAllStadiumCatalog();
const stadium = stadiumByName(catalog, '阪神甲子園球場');
const ids = (ps: { name: { family: string; given: string } }[]) => ps.map((p) => p.name.family + p.name.given).join();

describe('球場ビューの「試合をする」', () => {
  it('大阪桐蔭（自校・後攻）と横浜の、見ている球場での練習試合になる', () => {
    const { game, fixture } = createStadiumMatch(stadium, 0.4, 'a');
    expect([game.school.name, game.school.prefecture]).toEqual([gameName('大阪桐蔭'), '大阪府']);
    expect([fixture.opponent.name, fixture.opponent.prefecture]).toEqual([gameName('横浜'), '神奈川県']);
    expect(fixture.billing.kind).toBe('PRACTICE');
    expect(fixture.stadium).toBe(stadium);
    expect(fixture.crowd).toBe(0.4);
    expect(fixture.starters.length).toBeGreaterThanOrEqual(9);
  });

  it('客の入りを決めなければ、球場のふだんの入りになる', () => {
    expect(createStadiumMatch(stadium, undefined, 'a').fixture.crowd).toBeUndefined();
  });

  it('選手は、押すたびに両校とも新しく作られ、種を決めれば同じ顔ぶれになる', () => {
    const [a, b] = [createStadiumMatch(stadium), createStadiumMatch(stadium)];
    expect(ids(a.game.roster)).not.toBe(ids(b.game.roster));
    expect(ids(a.fixture.roster)).not.toBe(ids(b.fixture.roster));
    expect(ids(createStadiumMatch(stadium, undefined, 'x').fixture.roster)).toBe(ids(createStadiumMatch(stadium, undefined, 'x').fixture.roster));
  });

  it('どの球場も、アドレスの名前から同じ球場が開く', () => {
    for (const { spec } of catalog) {
      const name = new URL(stadiumMatchUrl(spec.name, 'LEFT', 0.25), 'http://x').searchParams.get('name')!;
      expect(stadiumByName(catalog, name).name).toBe(spec.name);
    }
    expect(new URL(stadiumViewUrl('リグレー・フィールド', 'LEFT', 0.25), 'http://x').searchParams.get('view')).toBe('LEFT');
  });
});
