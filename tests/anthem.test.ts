import fs from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { schoolsOf } from '../src/core/schools';
import { anthemFilm, anthemId, matchLines, PRESET_NAMES, presetLyrics, toSinging, voiceOf, weepers, type Anthem } from '../src/game/anthem';
import { anthemShowOf } from '../src/game/filmShows';
import { createNewGame } from '../src/game/state';
import { countLyricsStats, MAX_LINES, MAX_SYLLABLES } from '../src/koka/lyrics';
import { KokaEngine } from '../src/koka/engine';
import { wavSamples } from '../src/koka/store';
import { createKokaAssetsFromBuffers } from '../src/koka/voicebank';
import { encodeWavBuffer } from '../src/koka/wav';
import { mouthOpen } from '../src/render/ceremony/anthemWorld';

const file = (n: string) => fs.readFileSync(`public/koka/${n}`);
const bytes = (n: string) => { const b = file(n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const s = createNewGame(schoolsOf('鳥取県')[0], null, 'anthem');
const note = { title: '夏の鳥取大会', round: '決勝', final: true, foe: '青葉台', score: [5, 3] as [number, number], stadium: '阪神甲子園球場' };

let engine: KokaEngine;
let anthem: Anthem;
beforeAll(() => {
  engine = new KokaEngine(createKokaAssetsFromBuffers(JSON.parse(file('voicebank.json').toString()), bytes('voicebank.pcm'), JSON.parse(file('fx.json').toString()), bytes('fx.pcm')));
  const { sing, show } = presetLyrics(0, '', '');
  const score = engine.compose({ lyrics: sing, styleIndex: 0, seed: 3 });
  const { finalBuffer } = engine.renderScore({ score, voiceCount: 1, fxMask: 0 });
  anthem = { song: engine.exportSongData(score, sing, 1, 0), title: '', lines: matchLines(score.timings, score.lineLabels, show), sec: finalBuffer.length / 24000 };
});

describe('校歌', () => {
  it('定番の歌詞は、どれも歌えて、画面に出す歌詞と行数が合う', () => {
    PRESET_NAMES.forEach((_, i) => {
      for (const kana of ['', 'アオバダイ']) {
        const { sing, show } = presetLyrics(i, kana, '青葉台高校');
        const { lines, syllables } = countLyricsStats(sing);
        expect(lines).toBe(show.split('\n').length);
        expect(lines).toBeLessThanOrEqual(MAX_LINES);
        expect(syllables).toBeLessThanOrEqual(MAX_SYLLABLES);
        expect(() => engine.compose({ lyrics: sing, styleIndex: i })).not.toThrow();
        expect(show.includes('青葉台高校')).toBe(kana !== '');
      }
    });
    expect(toSinging('アサヒ[Aメロ]')).toBe('あさひ[Aメロ]');
  });

  it('保存した楽譜から、直した音も含めて同じ音声を作り直せる', () => {
    const score = engine.compose({ lyrics: 'あさひかがやく\nわれらがぼこう', styleIndex: 2, seed: 5 });
    score.marks[2].p = 9;
    const job = { score, voiceCount: 1, fxMask: 0, omitGuideMelody: true };
    const first = engine.renderScore(job).finalBuffer;
    const song = JSON.parse(JSON.stringify(engine.exportSongData(score, 'あさひかがやく\nわれらがぼこう', 1, 0)));
    const back = engine.renderFromSongData(song, true).finalBuffer;
    expect(back.length).toBe(first.length);
    expect(Math.max(...Array.from(back.subarray(0, 100_000), (v, i) => Math.abs(v - first[i])))).toBeLessThan(1e-4);
    const { samples, rate } = wavSamples(encodeWavBuffer(first));
    expect([samples.length, rate]).toEqual([first.length, 24000]);
    expect(Math.abs(samples[50_000] - first[50_000])).toBeLessThan(1e-3);
  }, 20_000);

  it('セーブに入れるのは小さな楽譜だけで、曲を変えると音声の記号が変わる', () => {
    expect(JSON.stringify(anthem).length).toBeLessThan(10_000);
    const other = structuredClone(anthem);
    expect(anthemId(other)).toBe(anthemId(anthem));
    other.song.fxMask = 1;
    expect(anthemId(other)).not.toBe(anthemId(anthem));
  });

  it('校歌があって、公式戦に勝ったときだけ流す', () => {
    const d = { year: 2026, month: 7, day: 20 };
    expect(anthemFilm({ anthem }, d, note)?.kind).toBe('ANTHEM');
    expect(anthemFilm({}, d, note)).toBeNull();
    expect(anthemFilm({ anthem }, d, { ...note, score: [2, 3] })).toBeNull();
    expect(anthemFilm({ anthem, club: {} as never }, d, note)).toBeNull();
    expect(anthemShowOf({ ...s, anthem: undefined }, note, (n) => n)).toBeNull();
  });

  it('歌ったあとアルプスへ走るのは、甲子園で優勝したときだけ', () => {
    expect(anthemShowOf({ ...s, anthem }, note, (n) => n)!.alps).toBeUndefined();
    expect(anthemShowOf({ ...s, anthem }, { ...note, alps: -1 }, (n) => n)!.alps).toBe(-1);
  });

  it('泣く部員がいるのは決勝だけ', () => {
    const show = anthemShowOf({ ...s, anthem }, note, (n) => n)!;
    expect(show.weep.size).toBeGreaterThanOrEqual(2);
    expect(show.weep.size).toBeLessThan(show.members.length / 2);
    expect(weepers(show.members, false, 'x').size).toBe(0);
  });

  it('画面の歌詞の行数が違えば、知らせる。空なら歌う歌詞を出す', () => {
    expect(() => matchLines([1, 2], ['あ', 'い'], '亜')).toThrow('そろえて');
    expect(matchLines([1, 2], ['Aメロ　あ', 'い'], '').map((l) => l.text)).toEqual(['あ', 'い']);
  });

  it('口は、歌い出しの時刻に合わせて開く', () => {
    const voice = voiceOf(anthem);
    expect(Math.abs(voice[0].at - anthem.lines[0].at)).toBeLessThan(0.5);
    expect(mouthOpen(voice, 0.5)).toBe(false);
    expect(mouthOpen(voice, voice[0].at + voice[0].sec / 2)).toBe(true);
    expect(voice.at(-1)!.at + voice.at(-1)!.sec).toBeLessThan(anthem.sec + 0.5);
  });
});
