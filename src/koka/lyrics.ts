import type { LyricToken, ParsedLine, SectionPart } from './types';

export const MAX_SYLLABLES = 96;
export const MAX_LINES = 12;

export const DEFAULT_LYRICS = `[Aメロ]あおいそら　くもわながれ
[Bメロ]きゅうじのこえが　ひびく
[サビ]ともよ　[ためる]ともよ
ああ　あさひこう[伸ばす]`;

/** Split a raw hiragana string (without tags) into syllable units, treating yoon as 1 unit. */
export function splitSyllableUnits(text: string): string[] {
  const cleaned = text.replace(/\s/g, '');
  const matches = cleaned.match(/[きぎしじちぢにひびぴみり][ゃゅょ]|./gu);
  if (!matches) return [];
  return matches.map((c) => (c.length === 2 ? c.replace('ぢ', 'じ') : c));
}

export interface LyricsStats {
  syllables: number;
  lines: number;
}

/** Compute live syllable count and line count for the UI counter. */
export function countLyricsStats(rawText: string, validSyllables?: Record<string, unknown>): LyricsStats {
  const normalized = rawText
    .normalize('NFKC')
    .replace(/【/g, '[')
    .replace(/】/g, ']')
    .replace(/[、。!?，,]/g, '\n')
    .replace(/\[(Aメロ|Bメロ|サビ|さび)\]/gi, '\n[$1]\n');

  let syllables = 0;
  let lines = 0;

  for (let s of normalized.split(/\n+/)) {
    s = s.replace(/\s/g, '');
    if (!s) continue;
    if (/^\[(Aメロ|Bメロ|サビ|さび)\]$/i.test(s)) continue;
    const stripped = s.replace(/\[[^\]]*\]/g, '');
    if (!stripped) continue;
    lines++;
    const units = splitSyllableUnits(stripped);
    for (const u of units) {
      if (u === 'ー') continue;
      if (!validSyllables || validSyllables[u] || u === 'っ') {
        syllables++;
      }
    }
  }

  return { syllables, lines };
}

/**
 * Parse and validate hiragana lyrics with section and timing tags.
 * Throws a Japanese Error message if invalid characters or limits are exceeded.
 */
export function parseLyrics(rawText: string, validSyllables: Record<string, unknown>): ParsedLine[] {
  const lines: ParsedLine[] = [];
  let part: SectionPart = 'Aメロ';
  let totalUnits = 0;

  const normalized = rawText
    .normalize('NFKC')
    .replace(/【/g, '[')
    .replace(/】/g, ']')
    .replace(/[、。!?，,]/g, '\n')
    .replace(/\[(Aメロ|Bメロ|サビ|さび)\]/gi, '\n[$1]\n');

  for (let s of normalized.split(/\n+/)) {
    s = s.replace(/\s/g, '');
    if (!s) continue;

    if (/^\[(Aメロ|Bメロ|サビ|さび)\]$/i.test(s)) {
      const inner = s.slice(1, -1).toUpperCase().replace('さび', 'サビ');
      if (inner === 'Aメロ' || inner === 'Bメロ' || inner === 'サビ') {
        part = inner;
      }
      continue;
    }

    const tokens: LyricToken[] = [];
    let label = '';
    const matches = s.match(/\[[^\]]*\]|[きぎしじちぢにひびぴみり][ゃゅょ]|./gu) ?? [];

    for (let token of matches) {
      if (/^\[(ため|貯める|溜める|ためる|休み)\]$/.test(token)) {
        tokens.push({ c: '_', n: 2 });
        continue;
      }

      if (token === 'ー' || /^\[(伸ばす|のばす|伸)\]$/.test(token)) {
        const prev = tokens[tokens.length - 1];
        if (!prev || !validSyllables[prev.c]) {
          throw new Error('伸ばしたい音の直後に「ー」または [伸ばす] を置いてください。');
        }
        prev.n = Math.min(6, prev.n + 2);
        label += 'ー';
        continue;
      }

      if (token.startsWith('[')) {
        throw new Error(`未対応のタグ「${token}」があります。[Aメロ][Bメロ][サビ][ためる][伸ばす] を使用してください。`);
      }

      if (token.length === 2) {
        token = token.replace('ぢ', 'じ');
      }

      if (!validSyllables[token] && token !== 'っ') {
        throw new Error(`「${token}」は対応していない文字です。歌詞はひらがなで入力してください。`);
      }

      tokens.push({ c: token, n: 1 });
      totalUnits++;
      label += token;
    }

    if (!label || !tokens.some((o) => Boolean(validSyllables[o.c]))) {
      throw new Error('[ためる] は歌詞と同じ行に指定してください。');
    }

    lines.push({ part, tokens, label });
  }

  if (totalUnits === 0) {
    throw new Error('歌詞を入力してください。');
  }
  if (totalUnits > MAX_SYLLABLES) {
    throw new Error(`歌詞は${MAX_SYLLABLES}音以内にしてください（現在 ${totalUnits}音）。`);
  }
  if (lines.length > MAX_LINES) {
    throw new Error(`歌詞は${MAX_LINES}行以内にしてください（現在 ${lines.length}行）。`);
  }

  return lines;
}
