import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PREFECTURES, schoolsOf } from '../src/core/schools';
import { champion } from '../src/core/tournament';
import { cupPlainThrows, cupTraits } from '../src/game/cupMonths';
import { lostSummer } from '../src/game/koshien';
import { otherQualifier, summerAreas } from '../src/game/qualifier';
import { schoolCups } from '../src/game/schoolCups';
import { createNewGame, loadSave, setGame, type GameState } from '../src/game/state';

/**
 * 相手校の選手とよその大会は、保存せずに作り直している。選手の作りかたを変えた版に上げたら、終わった県大会の優勝校が変わり、
 * 甲子園に県の準優勝校が出ているように見えた（2027-01-02）。前の版（1.4〜1.6）から続けたセーブでは、前の結果のままにする
 */
const OLD = { 富山県: 's18_氷見', 高知県: 's39_高知', 岩手県: 's03_盛岡大付', 山形県: 's05_日大山形', 石川県: 's19_星稜', 島根県: 's32_開星', 徳島県: 's37_鳴門', 佐賀県: 's41_佐賀北' };
/** 2027-01-02 に数時間だけ使った、外れの大きい幅で始めたゲームの優勝校 */
const FIRST_LUCK = { 富山県: 's18_富山第一', 高知県: 's39_明徳義塾', 岩手県: 's03_花巻東', 山形県: 's05_山形中央', 石川県: 's19_小松大谷', 島根県: 's32_浜田', 徳島県: 's37_鳴門渦潮', 佐賀県: 's41_佐賀北' };
/** 投球フォームの型ごとの補正ができる前（2027-01-03 まで）の優勝校 */
const PLAIN = { 富山県: 's18_高岡商', 高知県: 's39_明徳義塾', 岩手県: 's03_花巻東', 山形県: 's05_日大山形', 石川県: 's19_星稜', 島根県: 's32_開星', 徳島県: 's37_鳴門', 佐賀県: 's41_有田工' };
const NOW = { 富山県: 's18_高岡商', 高知県: 's39_明徳義塾', 岩手県: 's03_盛岡大付', 山形県: 's05_日大山形', 石川県: 's19_日本航空石川', 島根県: 's32_浜田', 徳島県: 's37_阿南光', 佐賀県: 's41_鳥栖' };

/** 同じ種で、1.3 の版が出した優勝校。1.4 で選手の特性が増えて、ここからも変わった */
const V13 = { 富山県: 's18_高岡商', 高知県: 's39_高知農', 岩手県: 's03_盛岡大付', 山形県: 's05_日大山形', 石川県: 's19_星稜', 島根県: 's32_開星', 徳島県: 's37_鳴門', 佐賀県: 's41_唐津商' };

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** 夏の甲子園が始まる前の日まで進んだセーブを、読みこむ */
function opened(change: (s: GameState) => void): GameState {
  const s = createNewGame(schoolsOf('鳥取県')[0], null, 'champ');
  s.date = { year: 2026, month: 8, day: 4 };
  change(s);
  store.set('kokosim5.save.v1', JSON.stringify(s));
  return loadSave()!;
}
const areaOf = (pref: string) => summerAreas(pref)[0];
const winners = (s: GameState) => Object.fromEntries(Object.keys(OLD).map((p) => [p, champion(otherQualifier(s, areaOf(p)).bracket)!.id]));

/** 春の大会を全国で計算しないよう、シードは戦力の順にする */
const noSpring = (s: GameState) => { s.season!.tops = {}; };

/** 投球フォームの型ごとの補正ができる前のセーブ */
const before = (s: GameState) => { delete s.formsSince; };

describe('選手の作りかたを変える前のセーブ', () => {
  it('もう在籍している選手と、終わった県大会の優勝校は変わらない。次の4月の新入生から新しくなる', () => {
    const s = opened((g) => { noSpring(g); before(g); delete g.intakeSince; });
    expect(s.intakeSince).toBe(2027);
    expect(winners(s)).toEqual(OLD);
    setGame(s);
    expect(loadSave()!.intakeSince).toBe(2027);
  }, 60_000);

  it('1.3 で代表が決まり、そのあと版を上げたセーブでも、県大会は1.3の結果に戻る。甲子園からは、今の特性のまま', () => {
    const s = opened((g) => { noSpring(g); before(g); delete g.intakeSince; g.koshienFields = [{ cup: 'SUMMER', year: 2026, ids: Object.values(V13) }]; });
    expect(s.oldTraitsUntil).toBe(2026);
    expect(winners(s)).toEqual(V13);
    expect([cupTraits(s, 'SUMMER', 2026), cupTraits(s, 'SPRING_AREA', 2026)]).toEqual([true, true]);
    expect([cupTraits(s, 'KOSHIEN', 2026), cupTraits(s, 'AUTUMN', 2026), cupTraits(s, 'SUMMER', 2027)]).toEqual([false, false, false]);
  }, 60_000);

  it('1.4〜1.6 で代表が決まったセーブは、1.3 のものと取り違えない', () => {
    const s = opened((g) => { noSpring(g); before(g); delete g.intakeSince; g.koshienFields = [{ cup: 'SUMMER', year: 2026, ids: Object.values(OLD) }]; });
    expect(s.oldTraitsUntil).toBeUndefined();
    expect(winners(s)).toEqual(OLD);
  }, 60_000);

  it('間違って残った県大会の順位は、読みこんだときに捨てる', () => {
    const s = opened((g) => {
      before(g);
      delete g.intakeSince;
      g.koshienFields = [{ cup: 'SUMMER', year: 2026, ids: Object.values(OLD) }];
      g.season!.tops = { 'SUMMER/2026/富山県': `${PLAIN.富山県},${OLD.富山県}`, 'SUMMER/2026/佐賀県': OLD.佐賀県, 'SPRING/2026/富山県': PLAIN.富山県 };
    });
    expect(Object.keys(s.season!.tops)).toEqual(['SUMMER/2026/佐賀県', 'SPRING/2026/富山県']);
  });
});

describe('当たり外れの幅を上下同じにする前に始めたセーブ', () => {
  it('終わった県大会の優勝校は変わらず、次の4月の新入生から今の幅になる', () => {
    const s = opened((g) => { noSpring(g); before(g); delete g.luckSince; });
    expect([s.intakeSince, s.luckSince]).toEqual([0, 2027]);
    expect(winners(s)).toEqual(FIRST_LUCK);
    setGame(s);
    expect(loadSave()!.luckSince).toBe(2027);
  }, 60_000);
});

describe('投球フォームの型ごとの補正ができる前に始めたセーブ', () => {
  it('開幕していた県大会の優勝校は変わらず、次に開幕する大会から補正が入る', () => {
    const s = opened((g) => { noSpring(g); before(g); });
    expect([s.intakeSince, s.luckSince, s.formsSince]).toEqual([0, 0, '2026-08-04']);
    expect(winners(s)).toEqual(PLAIN);
    expect([cupPlainThrows(s, { year: 2026, month: 8, day: 4 }), cupPlainThrows(s, { year: 2026, month: 8, day: 5 })]).toEqual([true, false]);
    // 日付が進んで読みこみ直しても、境の日は動かない
    s.date = { year: 2026, month: 9, day: 1 };
    setGame(s);
    expect(loadSave()!.formsSince).toBe('2026-08-04');
    expect(winners(s)).toEqual(PLAIN);
  }, 60_000);
});

describe('今の作りかたで始めたゲーム', () => {
  /**
   * ここが落ちたら、選手・組み合わせ・試合の計算のどれかが変わっていて、続きから遊ぶ人の、終わった大会の結果まで変わる。
   * 期待する値を書きかえるだけにせず、core/newcomers.ts の useIntakeSince のように、前のセーブでは前の計算を残すこと
   */
  it('県大会の優勝校は、版が変わっても同じ', () => {
    const s = opened(noSpring);
    expect([s.intakeSince, s.luckSince, s.formsSince]).toEqual([0, 0, '']);
    expect(winners(s)).toEqual(NOW);
  }, 60_000);

  it('計算し直した優勝校が、実際の代表校と違うときは、それと分かり、その大会の成績を出さない', () => {
    const s = opened((g) => { noSpring(g); g.koshienFields = [{ cup: 'SUMMER', year: 2026, ids: Object.values({ ...OLD, 佐賀県: PLAIN.佐賀県 }) }]; });
    const check = (p: keyof typeof OLD) => lostSummer(s, areaOf(p).schools, 2026, otherQualifier(s, areaOf(p)).bracket);
    expect(check('富山県')).toBe(OLD.富山県);
    expect(check('佐賀県')).toBeNull();
    const top = schoolsOf('富山県').find((x) => x.id === NOW.富山県)!;
    expect(PREFECTURES.length).toBe(47);
    expect(schoolCups(s, top).some((c) => c.kind === 'SUMMER')).toBe(false);
  }, 60_000);
});
