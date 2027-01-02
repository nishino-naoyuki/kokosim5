import { hash32 } from '../core/hash';
import type { Player } from '../core/types';
import type { KokaSongData } from '../koka/types';
import { dateKey, type GameDate } from '../core/calendar';
import type { Film } from './films';
import type { GameState } from './state';

/** 自校の校歌。音声そのものは入れない（koka/store.ts） */
export interface Anthem {
  song: KokaSongData;
  /** 「伴奏から作曲」で作った曲。伴奏に、メロディーをなぞる音を重ねない */
  omitGuide?: boolean;
  /** 曲名。省くと「校歌」だけを出す */
  title: string;
  /** 画面に出す歌詞と、歌い出しの秒 */
  lines: AnthemLine[];
  /** 曲の長さ（秒） */
  sec: number;
}
export interface AnthemLine { at: number; text: string }

/** 音声が、この曲のものかを確かめる記号 */
export const anthemId = (a: Pick<Anthem, 'song' | 'omitGuide'>): string => {
  const { notes, tempo, styleIndex, chordProgression, voiceCount, fxMask } = a.song;
  const text = JSON.stringify([notes, tempo, styleIndex, chordProgression, voiceCount, fxMask, !!a.omitGuide]);
  return `${hash32(text).toString(36)}-${text.length}`;
};

/** 合成した歌の、最初の音までの間（秒）。koka/vocal.ts と同じ */
const VOICE_LEAD_SEC = 0.2;
/** 1つ1つの音を歌う時刻 */
export function voiceOf(a: Pick<Anthem, 'song'>): { at: number; sec: number; sound: string }[] {
  let beat = 0;
  return a.song.notes.flatMap((n) => {
    const at = VOICE_LEAD_SEC + (beat * 60) / a.song.tempo;
    beat += n.l;
    return n.c === '_' ? [] : [{ at, sec: (n.l * 60) / a.song.tempo, sound: n.c }];
  });
}

/** 勝って校歌を歌う試合 */
export interface AnthemNote {
  title: string;
  round: string;
  final: boolean;
  foe: string;
  score: [mine: number, theirs: number];
  stadium: string;
  crowd?: number;
  /** 甲子園で優勝した試合。歌ったあと、自校のアルプススタンドへ走る（1＝一塁側、-1＝三塁側） */
  alps?: 1 | -1;
}

/** 公式戦に勝ったあとの校歌。校歌を作っていないときと、日本代表の試合では流さない */
export function anthemFilm(s: Pick<GameState, 'anthem' | 'club'>, date: GameDate, note: AnthemNote): Film | null {
  if (!s.anthem || s.club || note.score[0] <= note.score[1]) return null;
  return { kind: 'ANTHEM', key: `ANTHEM/${dateKey(date)}`, note };
}

/** 泣く部員。決勝だけで、最後の学年ほど多い。人数は、並ぶ部員の3分の1ほど */
export function weepers(members: readonly Player[], final: boolean, seed: string): Set<string> {
  if (!final) return new Set();
  const worth = (p: Player) => (hash32(`${seed}/weep/${p.id}`) % 1000) / 1000 + (p.grade === 3 ? 0.55 : 0) + (p.personality === 'HOTBLOODED' || p.personality === 'LEADER' ? 0.2 : 0) - (p.personality === 'COOL' ? 0.3 : 0);
  return new Set(members.slice().sort((a, b) => worth(b) - worth(a)).slice(0, Math.max(2, Math.round(members.length / 3))).map((p) => p.id));
}

// ---------------------------------------------------------------------------
// 歌詞
// ---------------------------------------------------------------------------
/** カタカナをひらがなにし（[サビ] などのタグは除く）、合成できない同じ音の字を置きかえる */
export const toSinging = (text: string): string =>
  text.replace(/\[[^\]\n]*\]|[ァ-ヶ]/g, (c) => (c[0] === '[' ? c : String.fromCharCode(c.charCodeAt(0) - 0x60))).replace(/[ゐ]/g, 'い').replace(/[ゑ]/g, 'え').replace(/ゔ/g, 'ぶ');

/** タグを除いた、画面に出す歌詞。1行が1つの歌い出しに当たる */
export const showLines = (text: string): string[] => text.split('\n').map((l) => l.trim()).filter(Boolean);

export interface LyricPreset { name: string; sing: string; show: string }
/** 定番の歌詞。{校} は校名の読み（省くと「ぼこう」）、[校] は校名 */
const PRESETS: readonly LyricPreset[] = [
  {
    name: '王道',
    sing: '[Aメロ]あさひかがやく　おかのうえ\nみどりのかぜに　むねをはり\n[Bメロ]まなびのみちを　ともにゆく\n[サビ]ああ　{校}\nわれらが　ぼこう[伸ばす]',
    show: '朝日輝く　丘の上\n緑の風に　胸を張り\n学びの道を　共に行く\nああ　[校]\n我らが母校',
  },
  {
    name: '青春',
    sing: '[Aメロ]あおいそら　くもはながれて\nしろいボール　おいかけた\n[Bメロ]なみだもあせも　たからもの\n[サビ]はばたけ　{校}\nゆめのむこうへ[伸ばす]',
    show: '青い空　雲は流れて\n白いボール　追いかけた\n涙も汗も　宝物\n羽ばたけ　[校]\n夢の向こうへ',
  },
  {
    name: '勇壮',
    sing: '[Aメロ]あらなみこえて　すすむもの\nいしずえかたき　わがまなびや\n[Bメロ]ちからのかぎり　たたかわん\n[サビ]いざたて　{校}\nえいこうのひは　きたる[伸ばす]',
    show: '荒波越えて　進む者\n礎固き　我が学び舎\n力の限り　戦わん\nいざ立て　[校]\n栄光の日は　来たる',
  },
  {
    name: 'ふるさと',
    sing: '[Aメロ]やまなみはるか　かわきよく\nはなさくさとに　かねがなる\n[Bメロ]ともとかたりし　まどのそと\n[サビ]わすれじ　{校}\nこころの　ふるさと[伸ばす]',
    show: '山並み遥か　川清く\n花咲く里に　鐘が鳴る\n友と語りし　窓の外\n忘れじ　[校]\n心のふるさと',
  },
];
export const PRESET_NAMES = PRESETS.map((p) => p.name);
export function presetLyrics(i: number, kana: string, school: string): { sing: string; show: string } {
  const p = PRESETS[i % PRESETS.length];
  const read = toSinging(kana.trim());
  return { sing: toSinging(p.sing.replace('{校}', read || 'ぼこう')), show: p.show.replace('[校]', read ? school : '母校') };
}

/** 歌い出しの秒と、画面に出す歌詞を合わせる。行数が合わなければ、わけを投げる。空なら、歌うひらがなを出す */
export function matchLines(timings: readonly number[], sung: readonly string[], shown: string): AnthemLine[] {
  const list = showLines(shown);
  if (list.length && list.length !== timings.length) throw new Error(`画面に出す歌詞は${list.length}行ですが、歌う歌詞は${timings.length}行です。行の数をそろえてください。`);
  return timings.map((at, i) => ({ at: Math.round(at * 100) / 100, text: list[i] ?? sung[i].replace(/^(Aメロ|Bメロ|サビ)　/, '') }));
}
