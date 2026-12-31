import { buildChordPlan, generateChordProgression, getChordTones } from './chords';
import { getStyle } from './styles';
import type {
  BarInfo,
  BaseChord,
  KokaNote,
  KokaScore,
  LyricToken,
  ParsedLine,
  SectionPart,
} from './types';

/** Deterministic Mulberry32 PRNG */
export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 0x7fffffff) + 1;
}

interface BarBucket {
  row: number;
  part: SectionPart;
  group: LyricToken[];
  size: number;
}

/** Group parsed lyric lines into 4-beat (8 half-beat) bars. */
export function groupLyricsIntoBars(lines: readonly ParsedLine[]): BarBucket[] {
  const bars: BarBucket[] = [];
  for (let row = 0; row < lines.length; row++) {
    const line = lines[row];
    let group: LyricToken[] = [];
    let size = 0;
    for (const token of line.tokens) {
      if (size + token.n > 7 || group.length >= 6) {
        bars.push({ row, part: line.part, group, size });
        group = [];
        size = 0;
      }
      group.push(token);
      size += token.n;
    }
    if (group.length > 0) {
      bars.push({ row, part: line.part, group, size });
    }
  }
  return bars;
}

export interface ComposeOptions {
  lines: readonly ParsedLine[];
  styleIndex: number;
  validSyllables: Record<string, unknown>;
  /** Fixed chord progression (for "伴奏から作曲" mode) */
  fixedChords?: readonly BaseChord[] | null;
  /** Deterministic seed; if omitted, a fresh random seed is generated */
  seed?: number;
}

/**
 * Music-theory-based automatic melody & arrangement composer.
 * - 4/4 time with 1-bar intro and 1-bar outro
 * - Strong beats prioritize chord tones; weak beats allow stepwise passing tones
 * - Suppresses unnatural leaps and excessive pitch repetition
 * - Aメロ lower register -> Bメロ rising -> サビ high register
 * - Longer notes at phrase endings, resolves to tonic on final note
 */
export function composeSong(options: ComposeOptions): KokaScore {
  const style = getStyle(options.styleIndex);
  const seed = options.seed ?? randomSeed();
  const rng = createRng(seed);
  const tempo = style.bpm;
  const fixedChords = options.fixedChords ?? null;

  const bars = groupLyricsIntoBars(options.lines);
  if (fixedChords && bars.length > fixedChords.length) {
    throw new Error(
      `この歌詞には${bars.length}小節必要です。小節数を増やして伴奏を作り直すか、歌詞を短くしてください。`
    );
  }

  const barCount = fixedChords ? fixedChords.length : bars.length;
  if (barCount === 0 || barCount > 32) {
    throw new Error('32小節以内に収まるように歌詞を調整してください。');
  }

  const sectionPerBar = Array.from({ length: barCount }, (_, b) => {
    const info = bars[b];
    const row = info?.row;
    const isFirst = b === 0 || bars[b - 1]?.row !== row;
    return {
      part: (info?.part ?? '') as SectionPart | '',
      isFirst,
    };
  });

  const barChords: BaseChord[] = fixedChords
    ? [...fixedChords]
    : generateChordProgression(style, barCount, rng, sectionPerBar);

  const plan = buildChordPlan(barChords, style);
  const sequence: KokaNote[] = [{ c: '_', l: 4, b: -1 }];
  const marks: KokaNote[] = [];
  const barInfo: BarInfo[] = [];
  const timings: number[] = [];

  let prevPitch = style.keyMode === 'minor' ? 5 : 2;
  let samePitchRun = 0;
  const melodicBias = (rng() * 2 - 1) * 1.1 + style.melodyProfile.registerOffset;
  const contourPhase = rng() * Math.PI;

  for (let b = 0; b < barCount; b++) {
    const info = bars[b];
    const row = info?.row;
    const part: SectionPart | '' = info?.part ?? '';
    const isPhraseEnd = bars[b + 1]?.row !== row;
    const isPhraseStart = b === 0 || bars[b - 1]?.row !== row;

    if (isPhraseStart && info) {
      timings.push(0.2 + (4 + b * 4) * (60 / tempo));
    }

    const chord = barChords[b];
    barInfo.push({ part, chord });

    const arr = info?.group ?? [];
    let left = (isPhraseEnd ? 7 : 8) - (info?.size ?? 0);
    const lens = arr.map((a) => a.n);

    // Style-specific rhythmic shaping
    if (style.melodyProfile.syncopate && left >= 1 && arr.length >= 3 && arr[1].n === 1 && options.validSyllables[arr[1].c]) {
      lens[1]++;
      left--;
    }

    // Distribute remaining half-beats, preferring longer notes at phrase endings
    while (left > 0) {
      const choices = arr
        .map((_, idx) => idx)
        .filter((idx) => Boolean(options.validSyllables[arr[idx].c]) && lens[idx] < 5 && arr[idx].n === 1);
      if (choices.length === 0) break;

      let chosenIdx: number;
      if (isPhraseEnd && left % 2 === 1) {
        chosenIdx = choices[choices.length - 1];
      } else {
        chosenIdx = choices[Math.floor(rng() * choices.length)];
      }
      lens[chosenIdx]++;
      left--;
    }

    const chordTones = getChordTones(chord, style.useSevenths);
    const lastSingableBar = bars.length - 1;
    let pos = 0;

    arr.forEach((tok, i) => {
      const dur = lens[i] / 2;
      const beatInBar = pos;
      const isStrongBeat = Math.abs(beatInBar % 2) < 0.01; // beat 0 or beat 2
      const note: KokaNote = {
        c: tok.c,
        l: dur,
        b,
        chord,
        part,
        beat: 4 + b * 4 + pos,
        idx: sequence.length,
      };

      if (options.validSyllables[tok.c]) {
        const frac = arr.length > 1 ? i / (arr.length - 1) : 0.5;
        let baseRegister = part === 'サビ' ? 5.6 : part === 'Bメロ' ? 3.5 : 2.1;
        // Bメロ rises gradually toward サビ
        if (part === 'Bメロ') {
          baseRegister += frac * 1.4;
        }
        let target = baseRegister + Math.sin(frac * Math.PI + contourPhase * 0.25) * 1.9 + melodicBias;

        // Style-specific melodic contour shaping
        switch (style.melodyProfile.accentPattern) {
          case 'rap':
            target = (part === 'サビ' ? 4.2 : 2.2) + (i % 4 === 3 ? 1.5 : 0);
            break;
          case 'rock':
          case 'metal':
            target += i % 3 === 0 ? 1.2 : -0.25;
            break;
          case 'enka':
            target += 1.3 * Math.cos(i * 1.5);
            break;
          case 'march':
            target += isStrongBeat ? 0.6 : -0.3;
            break;
          case 'ragtime':
          case 'bossa':
            target += i % 2 === 1 ? 0.8 : -0.3;
            break;
          default:
            break;
        }

        // Candidate pitches: chord tones on strong beats; chord tones + passing scale tones on weak beats
        const candidates: number[] = [...chordTones];
        if (!isStrongBeat && style.melodyProfile.passingToneBias > 0) {
          for (const step of [prevPitch - 1, prevPitch + 1]) {
            if (step >= 0 && step <= 9 && !candidates.includes(step)) {
              candidates.push(step);
            }
          }
        }

        const scored = candidates.map((p) => {
          const isChordTone = chordTones.includes(p);
          const distFromTarget = Math.abs(p - target);
          const leap = Math.abs(p - prevPitch);
          const leapCost =
            leap * style.melodyProfile.leapWeight +
            (leap > 4 ? (leap - 4) * 1.8 : 0); // strongly suppress unnatural leaps

          let repeatCost = 0;
          if (p === prevPitch) {
            repeatCost =
              samePitchRun >= 2 && style.melodyProfile.accentPattern !== 'rap'
                ? 3.2
                : style.melodyProfile.repeatPenalty;
          }

          const passingPenalty = isChordTone ? 0 : (1 - style.melodyProfile.passingToneBias) * 1.6;
          const jitter = rng() * 1.7;

          return { p, cost: distFromTarget + leapCost + repeatCost + passingPenalty + jitter };
        });

        scored.sort((a, b) => a.cost - b.cost);
        let chosenPitch = scored[0].p;

        // Final singable note in the song resolves to tonic
        const isFinalNote =
          b === lastSingableBar && !arr.slice(i + 1).some((a) => Boolean(options.validSyllables[a.c]));
        if (isFinalNote) {
          if (chord === 'C') {
            chosenPitch = prevPitch >= 4 ? 7 : 0;
          } else if (chord === 'A') {
            chosenPitch = 5;
          }
        }

        note.p = chosenPitch;
        samePitchRun = chosenPitch === prevPitch ? samePitchRun + 1 : 0;
        prevPitch = chosenPitch;
        marks.push(note);
      }

      pos += dur;
      sequence.push(note);
    });

    if (pos < 4) {
      sequence.push({ c: '_', l: 4 - pos, b });
    }
  }

  sequence.push({ c: '_', l: 4, b: barCount });

  return {
    styleIndex: style.index,
    tempo,
    seed,
    plan,
    barChords,
    barInfo,
    sequence,
    marks,
    timings,
    lineLabels: options.lines.map((l) => `${l.part}　${l.label}`),
  };
}
