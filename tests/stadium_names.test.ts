import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultStadiumLabel, isStadiumRenamed, loadStadiumNames, renameStadium, STADIUM_NAME_MAX, stadiumLabel } from '../src/core/stadiumNames';
import { STADIUM_LABELS } from '../src/data/stadiumLabels';
import { getAllStadiumCatalog } from '../src/render/stadium';
import { findStadiums } from '../src/render/stadiumTour';
import { rulesHtml } from '../src/ui/nationalSheet';

const catalog = getAllStadiumCatalog();
const real = [...new Set(catalog.filter((e) => e.category !== '練習・レア').map((e) => e.spec.name))];
const KOSHIEN = '阪神甲子園球場';

afterEach(() => { renameStadium(KOSHIEN, undefined); vi.unstubAllGlobals(); });

describe('画面に出す球場名', () => {
  it('公式戦・代表戦の全球場に架空の名前があり、余分な行はない', () => {
    expect(Object.keys(STADIUM_LABELS).sort()).toEqual([...real].sort());
  });
  it('名前は重ならず、実在の球場名と同じものがなく、長すぎない', () => {
    const labels = Object.values(STADIUM_LABELS);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels.filter((l) => real.includes(l))).toEqual([]);
    expect(labels.filter((l) => l.length > STADIUM_NAME_MAX)).toEqual([]);
  });
  it('企業・球団・人物の名前が入っていない', () => {
    const banned = /阪神|甲子園|神宮|エスコン|楽天|ベルーナ|ZOZO|バンテリン|京セラ|ほっともっと|MAZDA|マツダ|HARD|くら寿司|セルラー|PayPay|みずほ|ヤフ|ソフトバンク|ジャイアンツ|タイガース|スタルヒン|山田久志|鶴岡一人|津田恒実|島岡|BMW|ANA|[A-Z]{2,}|信金|しんきん|銀行|新聞|ドジャー|ヤンキー|エンゼル|オリオール/;
    expect(Object.values(STADIUM_LABELS).filter((l) => banned.test(l))).toEqual([]);
  });
  it('決めてある名前', () => {
    for (const [name, label] of [
      [KOSHIEN, '甲陽園球場'], ['東京ドーム', '東都ドーム'], ['明治神宮野球場', '外苑の杜球場'], ['横浜スタジアム', '横浜港スタジアム'],
      ['エスコンフィールドHOKKAIDO', '北海道スノードーム'], ['楽天モバイルパーク宮城', '仙台みちのく球場'], ['ベルーナドーム', 'さいたまドーム'],
      ['ZOZOマリンスタジアム', '幕張浜スタジアム'], ['バンテリンドーム ナゴヤ', '愛知ドーム'], ['京セラドーム大阪', 'なにわドーム'],
      ['ほっともっとフィールド神戸', '神戸グリーンフィールド'], ['MAZDA Zoom-Zoom スタジアム', '広島もみじスタジアム'],
      ['HARD OFF ECOスタジアム新潟', '大新潟スタジアム'], ['くら寿司スタジアム堺', '堺みなと球場'], ['沖縄セルラースタジアム那覇', '沖縄南風スタジアム'],
      ['北九州市民球場', '北九州中央球場'], ['久留米市野球場', '久留米市民球場'], ['みずほPayPayドーム福岡', 'はかたドーム'],
    ]) expect(stadiumLabel(name)).toBe(label);
  });
  it('学校のグラウンドの名前は、そのまま出る', () => expect(stadiumLabel('青葉台グラウンド（校舎ビュー）')).toBe('青葉台グラウンド（校舎ビュー）'));
  it('画面の名前からも、球場を探せる', () => {
    for (const word of ['甲陽園', 'はかたドーム']) expect(findStadiums(catalog, '', word).map((i) => stadiumLabel(catalog[i].spec.name)).every((n) => n.includes(word))).toBe(true);
    expect(findStadiums(catalog, '', '甲陽園').length).toBeGreaterThan(0);
  });
  it('国際大会の説明にも、実在の球場名が出ない', () => {
    for (const year of [2026, 2027]) expect(rulesHtml(year)).not.toMatch(/東京ドーム|PayPay|MLB/);
  });
});

describe('球場に描く文字', () => {
  it('3Dの球場を描くコードに、実在の球場名や実在企業をもじった広告を直に書いていない', () => {
    const src = ['Jingu', 'Koshien', 'Scenery', 'Parts'].map((f) => readFileSync(new URL(`../src/render/stadium${f}.ts`, import.meta.url), 'utf8')).join('\n')
      .replace(/^export const (JINGU|KOSHIEN) = .*$/gm, '').replace(/stadiumLabel\('[^']+'\)/g, '').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    const painted = [...src.matchAll(/'([^'\n]*)'/g)].map((m) => m[1]);
    expect(painted.filter((t) => /神宮|甲子園|阪神|JINGU .|MEIJI|KOSHIEN .|HAKKYU|わかさぎ|T\. H\. K/.test(t))).toEqual([]);
  });
});

describe('球場名の変更', () => {
  it('変えた名前が出て、元にも戻せる。球場のデータは変わらない', () => {
    const before = JSON.stringify(catalog.find((e) => e.spec.name === KOSHIEN)!.spec);
    renameStadium(KOSHIEN, '  夢の球場 ');
    expect([stadiumLabel(KOSHIEN), defaultStadiumLabel(KOSHIEN), isStadiumRenamed(KOSHIEN)]).toEqual(['夢の球場', '甲陽園球場', true]);
    expect(JSON.stringify(getAllStadiumCatalog().find((e) => e.spec.name === KOSHIEN)!.spec)).toBe(before);
    for (const back of [undefined, '', '甲陽園球場']) {
      renameStadium(KOSHIEN, '夢の球場');
      renameStadium(KOSHIEN, back);
      expect([stadiumLabel(KOSHIEN), isStadiumRenamed(KOSHIEN)]).toEqual(['甲陽園球場', false]);
    }
  });
  it('端末に残り、次に開いたときに戻る。壊れた値や知らない球場は使わない', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    loadStadiumNames();
    renameStadium(KOSHIEN, '夢の球場');
    const [key, saved] = [...store][0];
    renameStadium(KOSHIEN, undefined);
    store.set(key, saved);
    loadStadiumNames();
    expect(stadiumLabel(KOSHIEN)).toBe('夢の球場');
    store.set(key, JSON.stringify({ [KOSHIEN]: 5, 東京ドーム: 'あ'.repeat(99), 知らない球場: 'X', toString: 'Y' }));
    loadStadiumNames();
    expect([stadiumLabel(KOSHIEN), stadiumLabel('東京ドーム').length, stadiumLabel('知らない球場'), stadiumLabel('toString')]).toEqual(['甲陽園球場', STADIUM_NAME_MAX, '知らない球場', 'toString']);
    for (const bad of ['{', 'null']) {
      store.set(key, bad);
      loadStadiumNames();
      expect(stadiumLabel('東京ドーム')).toBe('東都ドーム');
    }
  });
});
