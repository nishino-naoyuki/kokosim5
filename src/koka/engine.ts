import { renderAccompaniment } from './accompaniment';
import { buildChordPlan, generateChordProgression } from './chords';
import { composeSong, createRng, randomSeed } from './composer';
import { mixFx } from './fx';
import { parseLyrics } from './lyrics';
import { getStyle } from './styles';
import {
  SAMPLE_RATE,
  type BaseChord,
  type KokaNote,
  type KokaScore,
  type KokaSongData,
} from './types';
import { renderVocals } from './vocal';
import { loadKokaAssets, type KokaAssets } from './voicebank';
import { encodeWavBlob, encodeWavBuffer, masterBuffer } from './wav';

export interface RenderSongResult {
  score: KokaScore;
  /** Dry audio buffer (vocals + accompaniment, before FX) */
  dryBuffer: Float32Array;
  /** Final audio buffer (with FX mixed) */
  finalBuffer: Float32Array;
  beatSec: number;
  voiceCount: number;
  fxMask: number;
}

export interface BackingResult {
  styleIndex: number;
  tempo: number;
  seed: number;
  barChords: BaseChord[];
  plan: BaseChord[];
  buffer: Float32Array;
  beatSec: number;
}

/**
 * High-level facade for both 校歌工房 UI and KokoSim 5 game integration.
 * Game code can call `KokaEngine.createFromConfig(...)` or `KokaEngine.renderFromJson(...)`
 * to generate and play school songs directly.
 */
export class KokaEngine {
  constructor(public readonly assets: KokaAssets) {}

  static async init(baseUrl = '/koka'): Promise<KokaEngine> {
    const assets = await loadKokaAssets(baseUrl);
    return new KokaEngine(assets);
  }

  /** Compose a score from lyrics text and style without rendering audio yet. */
  compose(params: {
    lyrics: string;
    styleIndex: number;
    fixedChords?: readonly BaseChord[] | null;
    seed?: number;
  }): KokaScore {
    const lines = parseLyrics(params.lyrics, this.assets.voicebank.dict);
    return composeSong({
      lines,
      styleIndex: params.styleIndex,
      validSyllables: this.assets.voicebank.dict,
      fixedChords: params.fixedChords ?? null,
      seed: params.seed,
    });
  }

  /** Generate accompaniment-only backing track (for "伴奏から作曲" mode). */
  renderBackingOnly(styleIndex: number, barCount: number, seed = randomSeed()): BackingResult {
    const style = getStyle(styleIndex);
    const rng = createRng(seed);
    const barChords = generateChordProgression(style, barCount, rng);
    const plan = buildChordPlan(barChords, style);
    const beatSec = 60 / style.bpm;
    const totalBeats = 8 + barCount * 4;
    const raw = new Float32Array(Math.ceil((totalBeats * beatSec + 0.6) * SAMPLE_RATE));

    renderAccompaniment({
      buffer: raw,
      beatSec,
      styleIndex: style.index,
      plan,
      sequence: [],
      fx: this.assets.fx,
      omitGuideMelody: true,
    });

    const buffer = masterBuffer(raw, 0.62, 0.88);
    return {
      styleIndex: style.index,
      tempo: style.bpm,
      seed,
      barChords,
      plan,
      buffer,
      beatSec,
    };
  }

  /** Render vocals + accompaniment + FX from an existing score (supports edited melodies!). */
  renderScore(params: {
    score: KokaScore;
    voiceCount: number;
    fxMask: number;
    omitGuideMelody?: boolean;
  }): RenderSongResult {
    const { score, voiceCount, fxMask, omitGuideMelody } = params;
    const beatSec = 60 / score.tempo;
    const totalBeats = score.sequence.reduce((sum, n) => sum + n.l, 0);
    const raw = new Float32Array(Math.ceil((totalBeats * beatSec + 0.6) * SAMPLE_RATE));

    renderVocals({
      buffer: raw,
      sequence: score.sequence,
      tempo: score.tempo,
      styleIndex: score.styleIndex,
      voiceCount,
      voicebank: this.assets.voicebank,
    });

    renderAccompaniment({
      buffer: raw,
      beatSec,
      styleIndex: score.styleIndex,
      plan: score.plan,
      sequence: score.sequence,
      fx: this.assets.fx,
      omitGuideMelody,
    });

    const dryBuffer = masterBuffer(raw, 0.25, 0.91);
    const finalBuffer = mixFx({
      dryBuffer,
      beatSec,
      lineTimings: score.timings,
      fxMask,
      fx: this.assets.fx,
      isBackingOnly: false,
    });

    return {
      score,
      dryBuffer,
      finalBuffer,
      beatSec,
      voiceCount,
      fxMask,
    };
  }

  /** One-shot compose & render helper for game integration. */
  createSong(params: {
    lyrics: string;
    styleIndex: number;
    voiceCount?: number;
    fxMask?: number;
    seed?: number;
  }): RenderSongResult {
    const score = this.compose({
      lyrics: params.lyrics,
      styleIndex: params.styleIndex,
      seed: params.seed,
    });
    return this.renderScore({
      score,
      voiceCount: params.voiceCount ?? 18,
      fxMask: params.fxMask ?? 0,
    });
  }

  /** Re-mix FX on an already rendered song without re-synthesizing vocals/accompaniment. */
  remixFx(dryBuffer: Float32Array, beatSec: number, lineTimings: readonly number[], fxMask: number): Float32Array {
    return mixFx({
      dryBuffer,
      beatSec,
      lineTimings,
      fxMask,
      fx: this.assets.fx,
      isBackingOnly: false,
    });
  }

  /** Export a song to a deterministic JSON-serializable object for KokoSim 5 save data. */
  exportSongData(score: KokaScore, lyrics: string, voiceCount: number, fxMask: number): KokaSongData {
    const style = getStyle(score.styleIndex);
    return {
      version: 1,
      styleIndex: style.index,
      styleId: style.id,
      styleName: style.name,
      tempo: score.tempo,
      lyrics,
      chordProgression: [...score.barChords],
      notes: score.sequence.map((n) => ({
        c: n.c,
        l: n.l,
        b: n.b,
        ...(n.p != null ? { p: n.p } : {}),
      })),
      voiceCount,
      fxMask,
      seed: score.seed,
    };
  }

  /** Reconstruct a KokaScore from saved KokaSongData JSON (keeps manual piano-roll edits). */
  restoreScore(data: KokaSongData): KokaScore {
    const style = getStyle(data.styleIndex);
    const lines = parseLyrics(data.lyrics, this.assets.voicebank.dict);
    const baseScore = composeSong({
      lines,
      styleIndex: style.index,
      validSyllables: this.assets.voicebank.dict,
      fixedChords: data.chordProgression,
      seed: data.seed,
    });

    // Apply exact saved notes (preserves manual piano-roll edits!)
    const sequence: KokaNote[] = data.notes.map((n, idx) => ({
      c: n.c,
      l: n.l,
      b: n.b,
      p: n.p,
      chord: n.b >= 0 && n.b < data.chordProgression.length ? data.chordProgression[n.b] : undefined,
      part: n.b >= 0 && n.b < baseScore.barInfo.length ? baseScore.barInfo[n.b].part : undefined,
      idx,
    }));
    const marks = sequence.filter((n) => n.p != null);

    return {
      ...baseScore,
      tempo: data.tempo || style.bpm,
      sequence,
      marks,
    };
  }

  /** Reconstruct a KokaScore and render audio directly from saved KokaSongData JSON. */
  renderFromSongData(data: KokaSongData, omitGuideMelody?: boolean): RenderSongResult {
    return this.renderScore({
      score: this.restoreScore(data),
      voiceCount: data.voiceCount,
      fxMask: data.fxMask,
      omitGuideMelody,
    });
  }

  toWavBlob(samples: Float32Array): Blob {
    return encodeWavBlob(samples, SAMPLE_RATE);
  }

  toWavBuffer(samples: Float32Array): ArrayBuffer {
    return encodeWavBuffer(samples, SAMPLE_RATE);
  }
}

export { encodeWavBlob, encodeWavBuffer };
