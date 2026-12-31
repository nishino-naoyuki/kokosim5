import { CHORD_ROOTS, CHORD_TONES } from './chords';
import { MIDI_SCALE, SAMPLE_RATE, type BaseChord, type FxBankData, type KokaNote } from './types';

const hz = (midiNote: number): number => 440 * 2 ** ((midiNote - 69) / 12);
const clip = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export interface AccompanimentParams {
  buffer: Float32Array;
  beatSec: number;
  styleIndex: number;
  plan: readonly BaseChord[];
  sequence: readonly KokaNote[];
  fx: FxBankData;
  /** When true, omit melody guide piano (e.g. fixed backing preview or manual mode) */
  omitGuideMelody?: boolean;
}

/**
 * Synthesize style-specific accompaniment into `buffer` (in-place additive mix).
 * Instruments:
 *  - Piano (6-harmonic inharmonicity + frequency-dependent decay)
 *  - Bass (warm low-end fundamental + harmonics)
 *  - Distorted Electric Guitar (tanh overdrive + cabinet filter)
 *  - Drums & Percussion (kick, snare, hi-hat, handclap)
 *  - Dog Bark Musical Ensemble (pitch-shifted bark samples following chord roots)
 */
export function renderAccompaniment(params: AccompanimentParams): void {
  const { buffer: x, beatSec: B, styleIndex: style, plan, sequence, fx, omitGuideMelody } = params;
  const R = SAMPLE_RATE;

  function pianoHit(midiNote: number, beat: number, durBeats: number, gain: number): void {
    const f = hz(midiNote);
    const start = Math.round((0.2 + beat * B) * R);
    if (start < 0 || start >= x.length) return;
    const N = Math.min(x.length - start, Math.floor((durBeats * B + 0.16) * R));
    const harmonicWeights = [0, 1, 0.52, 0.245, 0.134, 0.066, 0.038];
    for (let h = 1; h <= 6; h++) {
      const phase = (2 * Math.PI * f * h * (1 + 0.00009 * h * h)) / R;
      let amp = gain * harmonicWeights[h];
      const decay = Math.exp(-(0.67 + h * 0.6 + f / 1000) / R);
      for (let k = 0; k < N; k++) {
        x[start + k] += amp * Math.sin(phase * k) * clip(k / 120) * clip((N - k) / 3600);
        amp *= decay;
      }
    }
  }

  function bassHit(midiNote: number, beat: number, durBeats: number, gain: number): void {
    const f = hz(midiNote);
    const start = Math.round((0.2 + beat * B) * R);
    if (start < 0 || start >= x.length) return;
    const N = Math.min(x.length - start, Math.floor((durBeats * B + 0.08) * R));
    const w = (2 * Math.PI * f) / R;
    const decay = Math.exp(-2.1 / R);
    let amp = gain;
    for (let k = 0; k < N; k++) {
      const p = w * k;
      const sample = Math.sin(p) + 0.35 * Math.sin(2 * p) + 0.12 * Math.sin(3 * p);
      x[start + k] += amp * sample * clip(k / 80) * clip((N - k) / 600);
      amp *= decay;
    }
  }

  let noiseSeed = 31;
  /** type: 0 = kick, 1 = snare, 2 = hi-hat, 3 = clap/perc */
  function drumHit(beat: number, type: 0 | 1 | 2 | 3, gain: number): void {
    const start = Math.round((0.2 + beat * B) * R);
    if (start < 0 || start >= x.length) return;
    const lengths = [5400, 3700, 1700, 2900];
    const N = lengths[type];
    let prev = 0;
    for (let k = 0; k < N && start + k < x.length; k++) {
      noiseSeed = (noiseSeed * 16807) % 2147483647;
      const u = noiseSeed / 1073741824 - 1;
      const t = k / R;
      let a: number;
      if (type === 0) {
        a = Math.sin(320 * t + 8 * (1 - Math.exp(-48 * t)));
      } else if (type === 1) {
        a = 0.7 * u + 0.3 * Math.sin(1200 * t);
      } else if (type === 2) {
        a = u - prev;
      } else {
        // Handclap / rimshot percussion with double-burst envelope
        const burst = k < 420 ? 1 : k < 840 ? 0.85 : 0.65;
        a = (u - prev * 0.4) * burst;
      }
      prev = u;
      x[start + k] += gain * a * Math.exp((-5 * k) / N) * clip(k / 12);
    }
  }

  function guitarHit(midiNote: number, beat: number, durBeats: number, gain: number, drive = 3.7): void {
    const start = Math.round((0.2 + beat * B) * R);
    if (start < 0 || start >= x.length) return;
    const N = Math.round(durBeats * B * R);
    const w = (2 * Math.PI * hz(midiNote)) / R;
    let z = 0;
    for (let k = 0; k < N && start + k < x.length; k++) {
      const p = w * k;
      // Power chord (root + 5th + octave + 12th) driven through soft clipping + cabinet lowpass
      const a =
        Math.sin(p) +
        0.76 * Math.sin(1.499 * p) +
        0.46 * Math.sin(2.003 * p) +
        0.21 * Math.sin(3 * p);
      z += 0.36 * (Math.tanh(drive * a) - z);
      x[start + k] +=
        gain * z * clip(k / 55) * clip((N - k) / 380) * Math.exp((-(durBeats < 0.4 ? 2.2 : 0.64) * k) / Math.max(1, N));
    }
  }

  function woofHit(barkIdx: number, beat: number, pitchRatio: number, gain: number): void {
    const y = fx.barks[barkIdx];
    if (!y || y.length < 2) return;
    const start = Math.round((0.2 + beat * B) * R);
    if (start < 0 || start >= x.length) return;
    const N = Math.min(Math.floor((y.length - 1) / pitchRatio), x.length - start);
    for (let k = 0; k < N; k++) {
      const p = k * pitchRatio;
      const l = Math.floor(p);
      x[start + k] += gain * (y[l] + (p - l) * (y[l + 1] - y[l])) * clip((N - k) / 500);
    }
  }

  // Optional subtle melody guide piano (omitted in metal, dog accompaniment, or fixed backing mode)
  if (!omitGuideMelody && style !== 12 && style !== 13) {
    let beatCursor = 0;
    for (const note of sequence) {
      if (note.p != null) {
        const guideGain = style === 10 ? 0.16 : 0.28;
        pianoHit(MIDI_SCALE[note.p] + 12, beatCursor, Math.max(0.13, note.l - 0.16 / B), guideGain);
      }
      beatCursor += note.l;
    }
  }

  // Bar/half-bar accompaniment rendering (each entry in `plan` spans 2 beats)
  plan.forEach((c, i) => {
    const b = i * 2;
    const notes = CHORD_TONES[c].slice(0, 3).map((p) => MIDI_SCALE[p] + 12);
    const last = i === plan.length - 2;
    if (i === plan.length - 1) return;
    const root = CHORD_ROOTS[c];

    // 14: 犬の伴奏 — Pitch-shifted dog bark musical ensemble
    if (style === 13) {
      const r = 2 ** ((root - 40) / 12);
      woofHit(0, b, r * 0.83, 1.15);
      woofHit(1, b + 1, r * 1.24, 0.95);
      if (i % 2 || last) woofHit(0, b + 1.5, r, 0.95);
      if (last) woofHit(1, b + 2.5, r * 0.83, 1.15);
      return;
    }

    // 13: ヘビメタ — Distorted guitar riffs + double-kick drums + bass
    if (style === 12) {
      drumHit(b, 0, 0.84);
      bassHit(root, b, last ? 3.5 : 0.9, 0.28);
      if (last) {
        guitarHit(root, b, 3.8, 0.48, 4.2);
        return;
      }
      drumHit(b + 1, 1, 0.62);
      for (let k = 0; k < 4; k++) {
        drumHit(b + k * 0.5, 2, 0.16);
        if (k === 1 || (k === 3 && i % 2)) drumHit(b + k * 0.5, 0, 0.66);
      }
      const riffOffsets = i % 2 ? [0, 0.5, 0.75, 1, 1.5] : [0, 0.25, 0.5, 1, 1.5, 1.75];
      for (const k of riffOffsets) {
        guitarHit(root, b + k, k === 1 ? 0.44 : 0.22, 0.5, 4.0);
      }
      return;
    }

    // 12: ボサノバ — Syncopated 7th voicings + soft bass + light hi-hat
    if (style === 11) {
      bassHit(root, b, last ? 3.4 : 0.88, 0.34);
      if (!last) bassHit(root + 7, b + 1, 0.76, 0.26);
      const isMinor = c === 'A' || c === 'D' || c === 'E';
      const isMaj7 = c === 'C' || c === 'F';
      const voicing = [root + 12, root + (isMinor ? 15 : 16), root + 19, root + (isMaj7 ? 23 : 22)];
      const pattern = last ? [0] : i % 2 ? [0.5, 1.25] : [0, 0.75, 1.5];
      for (const k of pattern) {
        voicing.forEach((n, j) => pianoHit(n, b + k + j * 0.009, last ? 3.5 : 0.23, 0.135));
      }
      if (!last) {
        for (let k = 0; k < 4; k++) drumHit(b + k * 0.5, 2, k % 2 ? 0.08 : 0.04);
      }
      return;
    }

    // 15: さわやかJPOP — Bouncy piano + crisp drums + bass
    if (style === 14 && !last) {
      drumHit(b, 0, 0.74);
      drumHit(b + 1, 1, 0.48);
      if (i % 2) drumHit(b + 1.5, 0, 0.5);
      for (let k = 0; k < 4; k++) drumHit(b + k * 0.5, 2, k % 2 ? 0.125 : 0.085);
      bassHit(root, b, 0.68, 0.34);
      pianoHit(root + 12, b + 0.75, 0.43, 0.28);
      pianoHit(root + 7, b + 1.5, 0.32, 0.3);
      for (const k of [0, 0.75, 1.5]) {
        notes.forEach((n) => pianoHit(n, b + k, 0.25, 0.155));
      }
      pianoHit(notes[i % 3] + 12, b + 0.5, 0.38, 0.135);
      return;
    }

    // Base piano root for remaining styles
    pianoHit(root, b, last ? 3.7 : 1.7, 0.34);

    if (!last && style === 8) {
      // 09: ロック — Driving 8-beat rock drums + crunchy guitar + piano
      drumHit(b, 0, 0.68);
      drumHit(b + 1, 1, 0.48);
      for (let k = 0; k < 4; k++) {
        drumHit(b + k * 0.5, 2, k % 2 ? 0.12 : 0.08);
        const g = k % 2 ? 0.15 : 0.28;
        pianoHit(root + 12, b + k * 0.5, 0.24, g);
        guitarHit(root + 12, b + k * 0.5, 0.22, g * 0.7, 2.8);
      }
      notes.forEach((n) => pianoHit(n, b + 1, 0.36, 0.21));
    } else if (!last && style === 9) {
      // 10: 演歌 — Triplet-feel emotional arpeggio & deep bass
      [0, 1, 2, 1].forEach((k, j) => pianoHit(notes[k], b + [0, 0.67, 1, 1.67][j], j % 2 ? 0.2 : 0.59, 0.2));
      if (i % 2 === 0) pianoHit(root + 12, b, 1.52, 0.23);
    } else if (!last && style === 10) {
      // 11: ラップ — Hip-hop boom-bap beat + sparse stabs
      drumHit(b, 0, 0.72);
      drumHit(b + 1, 1, 0.52);
      if (i % 2) drumHit(b + 1.5, 0, 0.48);
      for (let k = 0; k < 4; k++) drumHit(b + k * 0.5, 2, k % 2 ? 0.1 : 0.06);
      bassHit(root, b, 0.5, 0.32);
      pianoHit(root + 12, b + 0.75, 0.18, 0.28);
      pianoHit(root, b + 1.5, 0.24, 0.42);
      notes.forEach((n) => pianoHit(n, b + 1, 0.17, 0.26));
      if (i % 2 === 1) pianoHit(notes[1] + 12, b + 1.75, 0.11, 0.12);
    } else if (!last && style >= 4 && style <= 7) {
      // 05: 応援マーチ, 06: 哀愁の歌謡曲, 07: 跳ねるラグタイム, 08: 厳かな式典
      const patterns: Array<Array<[number, number]>> = [
        [[0, 1], [1, 2], [1.5, 1]], // 05 応援マーチ
        [[0, 0], [0.5, 1], [1, 2], [1.5, 1]], // 06 哀愁の歌謡曲
        [[0.5, 2], [1.5, 1]], // 07 跳ねるラグタイム (off-beat emphasis)
        [[0, 0], [0, 1], [0, 2]], // 08 厳かな式典 (thick sustained chords)
      ];
      const pat = patterns[style - 4];
      for (const [o, k] of pat) {
        pianoHit(notes[k], b + o, style === 7 ? 1.75 : 0.34, 0.28);
        if (style === 4 || style === 6) {
          pianoHit(notes[(k + 1) % 3], b + o, 0.35, 0.19);
        }
      }
      if (style === 4) {
        // 応援マーチ handclap & march snare accent
        drumHit(b, 0, 0.42);
        drumHit(b + 1, 3, 0.34);
        pianoHit(root + 7, b + 1, 0.53, 0.24);
      } else if (style === 6) {
        pianoHit(root + 7, b + 1, 0.53, 0.25);
      } else if (style === 7) {
        // Extra deep octave for solemn ceremony thickness
        pianoHit(root + 12, b, 1.75, 0.22);
      }
    } else if (last || style === 0 || style === 2) {
      // 01: 堂々と, 03: 勇ましく, and final cadence for standard styles
      notes.forEach((n, j) => pianoHit(n, b + j * 0.011, last ? 3.8 : 1.32, 0.18));
      if (!last) {
        notes.forEach((n) => pianoHit(n, b + 1, 0.79, style === 2 ? 0.24 : 0.125));
        if (style === 2) {
          // March snare & bass drum
          drumHit(b, 0, 0.44);
          drumHit(b + 1, 1, 0.28);
        }
      }
    } else {
      // 02: 爽やかに, 04: しっとり — Flowing arpeggios
      const order = style === 1 ? [0, 1, 2, 1] : [0, 2, 1, 2];
      order.forEach((j, k) => pianoHit(notes[j], b + k * 0.5, Math.min(0.82, 2 - k * 0.5 - 0.14 / B), 0.21));
    }

    // Intro chime / lead-in note
    if (i < 2) {
      pianoHit(notes[2] + 12, b, 0.95, 0.24);
    }
  });
}
