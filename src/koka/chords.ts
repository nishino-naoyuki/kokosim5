import type { BaseChord, KokaStyleDef, SectionPart } from './types';

/** Scale degrees (0..9 in C3..E4) belonging to each basic chord */
export const CHORD_TONES: Record<BaseChord, readonly number[]> = {
  C: [0, 2, 4, 7, 9],
  D: [1, 3, 5, 8],
  E: [2, 4, 6, 9],
  F: [0, 3, 5, 7],
  G: [1, 4, 6, 8],
  A: [0, 2, 5, 7],
};

/** 7th chord scale degrees (adds the 7th degree for jazz/bossa/ballad styles) */
export const CHORD_TONES_7TH: Record<BaseChord, readonly number[]> = {
  C: [0, 2, 4, 6, 7, 9],
  D: [0, 1, 3, 5, 7, 8],
  E: [1, 2, 4, 6, 8, 9],
  F: [0, 2, 3, 5, 7, 9],
  G: [1, 3, 4, 6, 8],
  A: [0, 2, 4, 5, 7],
};

/** Bass root MIDI note for each chord (C2=36 .. A2=45) */
export const CHORD_ROOTS: Record<BaseChord, number> = {
  C: 36,
  D: 38,
  E: 40,
  F: 41,
  G: 43,
  A: 45,
};

export function formatChordName(chord: BaseChord, useSevenths = false): string {
  const isMinor = chord === 'A' || chord === 'D' || chord === 'E';
  if (!useSevenths) {
    return isMinor ? `${chord}m` : chord;
  }
  if (isMinor) return `${chord}m7`;
  if (chord === 'G') return 'G7';
  return `${chord}maj7`;
}

export function getChordTones(chord: BaseChord, useSevenths = false): readonly number[] {
  return useSevenths ? CHORD_TONES_7TH[chord] : CHORD_TONES[chord];
}

/** Generate a bar-by-bar chord progression for a given style and bar count. */
export function generateChordProgression(
  style: KokaStyleDef,
  barCount: number,
  rng: () => number,
  sectionPerBar?: Array<{ part: SectionPart | ''; isFirst: boolean }>
): BaseChord[] {
  const formIndex = Math.floor(rng() * style.chordForms.length);
  const form = style.chordForms[formIndex] as string;
  const chords: BaseChord[] = [];

  for (let b = 0; b < barCount; b++) {
    const sec = sectionPerBar?.[b];
    let chord: BaseChord;

    if (b === barCount - 1) {
      // Natural final cadence on tonic
      chord = style.keyMode === 'minor' && (style.index === 9 || style.index === 12) ? 'A' : 'C';
    } else if (b === barCount - 2) {
      // Dominant preparation before tonic
      chord = style.keyMode === 'minor' && (style.index === 9 || style.index === 12) ? 'E' : 'G';
    } else if (sec?.part === 'サビ' && sec.isFirst) {
      chord = style.keyMode === 'minor' ? 'F' : 'F';
    } else if (sec?.part === 'Bメロ' && sec.isFirst) {
      chord = style.keyMode === 'minor' ? 'D' : 'A';
    } else {
      chord = form[b % form.length] as BaseChord;
    }

    chords.push(chord);
  }

  return chords;
}

/** Build the 2-beat chord plan (intro + song bars + outro). */
export function buildChordPlan(barChords: readonly BaseChord[], style: KokaStyleDef): BaseChord[] {
  const introFirst: BaseChord = style.keyMode === 'minor' ? 'A' : 'C';
  const introSecond: BaseChord = style.keyMode === 'minor' ? 'E' : 'G';
  const outroChord: BaseChord = barChords[barChords.length - 1] ?? introFirst;

  const plan: BaseChord[] = [introFirst, introSecond];
  for (const c of barChords) {
    plan.push(c, c);
  }
  plan.push(outroChord, outroChord);
  return plan;
}
