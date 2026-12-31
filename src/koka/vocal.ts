import { getStyle } from './styles';
import { MIDI_SCALE, SAMPLE_RATE, type KokaNote, type VoicebankData } from './types';

const hz = (midiNote: number): number => 440 * 2 ** ((midiNote - 69) / 12);
const clip = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Per-voicebank cache of pitch-smoothed grain banks for PSOLA synthesis */
const smoothCache = new WeakMap<Int16Array, Map<string, Float32Array>>();

export function clearSmoothCacheForSyllable(pcm: Int16Array, syllable: string): void {
  smoothCache.get(pcm)?.delete(syllable);
}

function getSmoothedBank(voicebank: VoicebankData, syllable: string): Float32Array {
  let map = smoothCache.get(voicebank.pcm);
  if (!map) {
    map = new Map<string, Float32Array>();
    smoothCache.set(voicebank.pcm, map);
  }
  const existing = map.get(syllable);
  if (existing) return existing;

  const [off, , peaks] = voicebank.dict[syllable];
  const Y = voicebank.pcm;
  const bank = new Float32Array(peaks.length * 320);
  const weights = [0.2, 0.176, 0.121, 0.065, 0.028, 0.01];

  for (let i = 0; i < peaks.length; i++) {
    for (let j = -5; j <= 5; j++) {
      const idx = Math.max(0, Math.min(peaks.length - 1, i + j));
      const pos = off + peaks[idx];
      const g = weights[Math.abs(j)];
      const base = i * 320 + 160;
      for (let d = -160; d < 160; d++) {
        bank[base + d] += (Y[pos + d] || 0) * g;
      }
    }
  }

  map.set(syllable, bank);
  return bank;
}

export interface VocalRenderParams {
  buffer: Float32Array;
  sequence: readonly KokaNote[];
  tempo: number;
  styleIndex: number;
  voiceCount: number;
  voicebank: VoicebankData;
}

/**
 * PSOLA (Pitch-Synchronous Overlap-Add) vocal synthesizer.
 * - Maintains natural formants & voice quality across pitch shifts
 * - Preserves unshifted consonant attack for Japanese syllable clarity
 * - Seamless ping-pong vowel looping for long sustained notes
 * - Legato overlap & click-free raised-cosine envelopes
 * - Solo (1) or Chorus (up to 18 singers) with per-singer pitch, timing,
 *   volume, timbre/formant, and vibrato variation
 */
export function renderVocals(params: VocalRenderParams): number[] {
  const { buffer: x, sequence, tempo, styleIndex, voicebank } = params;
  const voices = Math.max(1, Math.min(18, Math.round(params.voiceCount)));
  const R = SAMPLE_RATE;
  const B = 60 / tempo;
  const Y = voicebank.pcm;
  const D = voicebank.dict;
  const style = getStyle(styleIndex);
  const vp = style.vocalProfile;

  let time = 0;
  const starts: number[] = [];

  for (let ii = 0; ii < sequence.length; ii++) {
    const { c, p, l } = sequence[ii];
    const start = time + 0.2;
    starts.push(start);
    time += l * B;

    if (!D[c] || p == null) continue;

    const [off, lead, peaks] = D[c];
    const next = sequence[ii + 1];
    const nextIsPlosive = next && D[next.c] && /^[かきくけこたちつてとぱぴぷぺぽ]$/.test(next.c);
    const tail = next && D[next.c] ? (nextIsPlosive ? 0.05 : 0.09) : 0.015;
    const L = Math.floor((l * B + tail) * R) + lead;
    const v = lead + (lead >= 2160 ? 880 : 420);
    const bank = getSmoothedBank(voicebank, c);
    const hard = c.length === 2 || 'かきくけこたちつてとさしすせそざじずぜぞ'.includes(c);

    for (let j = 0; j < voices; j++) {
      // Per-singer natural variation for rich chorus texture
      const ratio = voices === 1 ? 0 : Math.sin(2.4 * j + 0.3);
      const timingJitter = voices === 1 ? 0 : Math.cos(j * 4.1) * 215;
      const volJitter = voices === 1 ? 1 : 0.88 + 0.24 * Math.abs(Math.sin(j * 1.73 + 0.5));
      const vibPhase = j * 1.217;
      const vibRateScale = voices === 1 ? 1 : 0.92 + 0.16 * Math.sin(j * 2.9);

      const step = R / hz(MIDI_SCALE[p] + ratio * 0.084);
      const k0 = Math.round(start * R - lead + timingJitter);
      const z = new Float32Array(L + 300);
      let pi = 0;

      const interval = (t: number): number => {
        const a = (t - v) / R;
        let bend =
          vp.attackBend * Math.exp(-a * 16) +
          vp.vibratoDepth * Math.sin(vp.vibratoRate * vibRateScale * a + vibPhase);

        if (vp.kobushi) {
          bend +=
            0.012 * clip((a - 0.12) * 5) * Math.sin(34 * vibRateScale * a) +
            0.048 * Math.exp(-(((a - 0.31) / 0.045) ** 2));
        }
        if (vp.rapCadence) {
          bend += 0.065 * (t / L - 0.45) - 0.03 * Math.exp(-a * 30);
        }
        return step * (1 + bend);
      };

      // PSOLA overlap-add synthesis over vowel region
      for (let t = v; t < L + 130; t += interval(t)) {
        // Ping-pong sustain loop for long vowels
        const u = t < 41000 ? t : 11000 + Math.abs(((t - 41000) % 60000) - 30000);
        while (pi < peaks.length - 2 && peaks[pi] < u) pi++;
        while (pi > 0 && peaks[pi - 1] > u) pi--;

        const wet = 0.89 * clip((t - v) / 1900);
        const mid = pi * 320 + 160;
        const kStart = Math.max(0, Math.floor(t) - 123);
        const kEnd = Math.min(z.length - 1, Math.ceil(t + 123));

        for (let k = kStart; k < kEnd; k++) {
          const d = k - t;
          // Formant/timbre shift per chorus singer
          const q = d * (1 + ratio * 0.062);
          const a = Math.floor(q);
          const frac = q - a;
          const m = mid + a;
          const r = off + peaks[pi] + a;

          const bankVal = (bank[m] || 0) + frac * ((bank[m + 1] || 0) - (bank[m] || 0));
          const rawVal = (Y[r] || 0) + frac * ((Y[r + 1] || 0) - (Y[r] || 0));
          const val = bankVal * wet + rawVal * (1 - wet);
          z[k] += val * (0.5 + 0.5 * Math.cos((d * Math.PI) / 123));
        }
      }

      // Crossfade consonant + vowel, apply anti-click envelope and warm tone filter
      let lo = 0;
      let lo2 = 0;
      let lo3 = 0;
      const voiceScale = volJitter / 6200 / Math.sqrt(voices);

      for (let k = 0; k < L; k++) {
        const idx = k0 + k;
        if (idx < 0 || idx >= x.length) continue;

        const w = clip((k - v) / 235);
        const y = w * z[k] + (1 - w) * (Y[off + k] || 0);

        const attackRamp = vp.softAttack ? 2800 : 2112;
        const att = hard
          ? clip(k / 360) * (0.72 + 0.28 * clip((k - lead + 816) / attackRamp))
          : Math.sin(1.5708 * clip((k - lead + 816) / attackRamp));
        let env = att * Math.sin(1.5708 * clip((L - k) / (tail * R + 792)));

        if (vp.staccatoShort && l <= 1) {
          env *= clip((L - k - 0.17 * L) / (0.08 * L));
        }

        lo += 0.64 * (y - lo);
        lo2 += 0.64 * (lo - lo2);
        lo3 += 0.64 * (lo2 - lo3);

        x[idx] += (y + (lo3 - y) * clip((k - v) / 1440)) * env * voiceScale;
      }
    }
  }

  return starts;
}

/** Synthesize a short raw preview of a single syllable from the voicebank. */
export function renderSyllablePreview(voicebank: VoicebankData, syllable: string): Float32Array {
  const entry = voicebank.dict[syllable];
  if (!entry) return new Float32Array(0);
  const [off, lead] = entry;
  const len = Math.min(lead + 18000, voicebank.pcm.length - off);
  const out = new Float32Array(len);
  for (let k = 0; k < len; k++) {
    out[k] = (voicebank.pcm[off + k] / 31000) * clip(k / 120) * clip((len - k) / 1200);
  }
  return out;
}
