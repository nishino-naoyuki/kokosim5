import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { schoolsOf } from '../src/core/schools';
import { COMPANIES, PRO_CLUBS, SPORTS_SHOP, UNIVERSITIES } from '../src/data/proClubs';
import { sampleDraft } from '../src/dev/filmSamples';
import { closingFilm } from '../src/game/afterMatch';
import { careerOf } from '../src/game/alumni';
import { closingShowOf } from '../src/game/closingShow';
import { draftPressShowOf, draftShowOf } from '../src/game/draftShows';
import { draftEntrants, draftedPick, draftOf, ENTRY_LEVEL, runDraft } from '../src/game/proDraft';
import type { Qualifier } from '../src/game/qualifier';
import { advanceGame, createNewGame, game, setGame } from '../src/game/state';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

const same = (name: string) => name;
const make = (want: string, seed = 'draft') => {
  const s = createNewGame(schoolsOf('鳥取県')[0], null, seed);
  sampleDraft(s, want);
  return s;
};

describe('ドラフト会議', () => {
  it('同じ世界なら、同じ結果になる', () => {
    const s = make('TOP');
    expect(runDraft(s)).toEqual(s.proDraft);
  });

  it('1位は12球団が1人ずつで、入札した球団の中からくじで決まる', () => {
    for (const seed of ['a', 'b', 'c']) {
      const r = make('NONE', seed).proDraft!;
      expect(r.bids.map((b) => b.winner).sort((a, b) => a - b)).toEqual(PRO_CLUBS.map((_, i) => i));
      for (const b of r.bids) expect(b.clubs).toContain(b.winner);
      expect(new Set(r.bids.map((b) => b.who)).size).toBe(12);
      // 1回目の入札には、12球団がすべて1度ずつ入る
      expect(r.bids.filter((b) => b.turn === 1).flatMap((b) => b.clubs).sort((a, b) => a - b)).toEqual(PRO_CLUBS.map((_, i) => i));
      expect(r.main).toBeGreaterThanOrEqual(55);
      expect(r.main).toBeLessThanOrEqual(90);
      expect(r.high).toBeLessThan(r.main);
    }
  });

  it('力のある選手は指名され、志望届を出さない選手は指名されない', () => {
    const s = make('THREE');
    const own = s.proDraft!.own;
    expect(own.length).toBeGreaterThanOrEqual(3);
    expect(new Set(own.map((p) => p.who.own)).size).toBe(own.length);
    for (const p of own) expect(s.proDraft!.entered).toContain(p.who.own);
    const weak = make('NONE');
    for (const p of weak.lastGraduates) for (const k of Object.keys(p.abilities) as (keyof typeof p.abilities)[]) p.abilities[k] = Math.min(p.abilities[k], ENTRY_LEVEL - 20);
    expect(draftEntrants(weak)).toEqual([]);
    expect(runDraft(weak).own).toEqual([]);
  });

  it('卒業後の進路は、指名の結果と同じになる。次の年度には持ちこさない', () => {
    const s = make('MISS');
    const [id] = s.proDraft!.entered;
    expect(careerOf(s, s.lastGraduates.find((p) => p.id === id)!)).not.toBe('PRO');
    const t = make('TOP');
    t.date = { year: t.date.year + 1, month: 3, day: 1 };
    for (const p of t.lastGraduates) expect(careerOf(t, p) === 'PRO').toBe(!!draftedPick(t, p.id));
    t.date = { year: t.date.year, month: 10, day: 24 };
    expect(draftOf(t)).toBeNull();
  });

  it('映像は、結果をそのまま出す', () => {
    const s = make('LOT');
    const r = s.proDraft!;
    const show = draftShowOf(s, same)!;
    const clash = r.bids.find((b) => b.who.own && b.clubs.length > 1)!;
    expect(show.lot).toMatchObject({ clubs: clash.clubs, winner: clash.winner });
    expect(show.first).toHaveLength(12);
    expect(show.men[0].card?.club).toBe(r.own[0].club);
    const press = draftPressShowOf(s, same)!;
    expect(press.men[0].club).toBe(PRO_CLUBS[r.own[0].club]);
    expect(JSON.stringify(press)).not.toMatch(/%club%|%family%/);
    const miss = make('MISS');
    expect(draftShowOf(miss, same)!.missed).toBeTruthy();
    expect(draftPressShowOf(miss, same)).toBeNull();
  });

  it('10月24日に会議が開かれ、映像が控えられる', () => {
    const g = createNewGame(schoolsOf('鳥取県')[0], null, 'day');
    g.quota.unlimited = true;
    g.assignments = Object.fromEntries(g.roster.map((p) => [p.id, 'REST' as const]));
    sampleDraft(g, 'TOP');
    delete g.proDraft;
    g.date = { ...g.date, day: 23 };
    setGame(g);
    for (let i = 0; i < 3 && !game().proDraft; i++) advanceGame(1);
    const s = game();
    expect(s.proDraft?.year).toBe(s.date.year);
    const kinds = s.films!.waiting.map((f) => f.kind);
    expect(kinds).toContain('DRAFT');
    expect(kinds.includes('DRAFT_PRESS')).toBe(s.proDraft!.own.length > 0);
  });
});

describe('進路に出る名前', () => {
  it('実在の球団・大学・企業の名前を使わない', () => {
    const real = /ソフトバンク|ホークス|日本ハム|ファイターズ|ロッテ|マリーンズ|楽天|イーグルス|オリックス|バファローズ|西武|ライオンズ|阪神|タイガース|読売|ジャイアンツ|巨人|DeNA|ベイスターズ|カープ|ヤクルト|スワローズ|中日|ドラゴンズ|トヨタ|Honda|ホンダ|ENEOS|日本生命|東京ガス|大阪ガス|東邦ガス|パナソニック|日立|東芝|三菱|NTT|JR|日本通運|日本製鉄|ヤマハ|ミズノ|アシックス|ゼット|デサント|早稲田|慶應|慶応|明治大|法政|立教|東京大|東洋大|亜細亜|駒澤|青山学院|國學院|中央大|日本大|東海大|近畿|関西大|同志社|立命館|九州産業|東北福祉/;
    const names = [...PRO_CLUBS.map((c) => c.name), ...UNIVERSITIES.map((u) => `${u}学`), ...COMPANIES, SPORTS_SHOP];
    for (const n of names) expect(n).not.toMatch(real);
    expect(readFileSync('src/ui/screens/graduation.ts', 'utf8')).not.toMatch(real);
  });
});

describe('優勝した大会の閉会式', () => {
  const foe = schoolsOf('大阪府')[0];
  const cup = (kind: string, round: number, won: boolean) => ({ kind, year: 2026, sim: { bracket: { rounds: 6 } }, path: [{ round, opponent: foe, score: { won, mine: 4, theirs: 2 } }] }) as unknown as Qualifier;
  it('甲子園と選抜の決勝で勝ったときだけ流れる', () => {
    expect(closingFilm(cup('KOSHIEN', 5, true))).toMatchObject({ kind: 'CLOSING', note: { cup: 'KOSHIEN', foeId: foe.id, score: [4, 2] } });
    expect(closingFilm(cup('SENBATSU', 5, true))).not.toBeNull();
    expect(closingFilm(cup('KOSHIEN', 5, false))).toBeNull();
    expect(closingFilm(cup('KOSHIEN', 4, true))).toBeNull();
    expect(closingFilm(cup('SUMMER', 5, true))).toBeNull();
  });
  it('両校の選手と校名がそろう', () => {
    const s = createNewGame(schoolsOf('鳥取県')[0], null, 'closing');
    const show = closingShowOf(s, { cup: 'KOSHIEN', year: 2026, foeId: foe.id, score: [4, 2] }, same)!;
    expect(show).not.toBeNull();
    expect(JSON.stringify(show)).toContain(foe.name);
  });
});
