/** 校歌の作曲と歌声の合成を、画面を止めずに行う */
import { KokaEngine, type BackingResult } from './engine';
import type { BaseChord, KokaScore, KokaSongData } from './types';
import { encodeWavBuffer } from './wav';

export interface KokaJobs {
  init: { in: { base: string }; out: true };
  compose: { in: { lyrics: string; styleIndex: number; fixedChords?: BaseChord[] | null; seed?: number }; out: KokaScore };
  backing: { in: { styleIndex: number; bars: number }; out: BackingResult };
  render: { in: RenderJob; out: Float32Array };
  restore: { in: { song: KokaSongData }; out: KokaScore };
  /** 保存する形にする。wav は、そのまま流せる音声 */
  finish: { in: RenderJob & { lyrics: string }; out: { song: KokaSongData; wav: ArrayBuffer; sec: number } };
}
export interface RenderJob { score: KokaScore; voiceCount: number; fxMask: number; omitGuideMelody?: boolean }
export type KokaRequest = { [K in keyof KokaJobs]: { id: number; op: K; data: KokaJobs[K]['in'] } }[keyof KokaJobs];
export type KokaReply = { id: number; ok: true; out: unknown } | { id: number; ok: false; error: string };

const port = self as unknown as { onmessage: ((e: MessageEvent<KokaRequest>) => void) | null; postMessage: (m: KokaReply, move: Transferable[]) => void };
let engine: KokaEngine | null = null;
/** 合いの手を入れる前の、最後に合成した歌。合いの手だけを変えたときは、歌い直さない */
let sung: { key: string; dry: Float32Array; beatSec: number } | null = null;

function render(e: KokaEngine, job: RenderJob): Float32Array {
  const { score, voiceCount, fxMask, omitGuideMelody } = job;
  const key = JSON.stringify([score.styleIndex, score.tempo, score.plan, score.sequence.map((n) => [n.c, n.l, n.p]), voiceCount, !!omitGuideMelody]);
  if (sung?.key !== key) {
    const { dryBuffer, beatSec } = e.renderScore({ score, voiceCount, fxMask: 0, omitGuideMelody });
    sung = { key, dry: dryBuffer, beatSec };
  }
  return e.remixFx(sung.dry, sung.beatSec, score.timings, fxMask);
}

async function work(m: KokaRequest): Promise<{ out: unknown; move?: Transferable[] }> {
  if (m.op === 'init') {
    engine ??= await KokaEngine.init(m.data.base);
    return { out: true };
  }
  if (!engine) throw new Error('音源を読み込んでいません。');
  if (m.op === 'compose') return { out: engine.compose(m.data) };
  if (m.op === 'restore') return { out: engine.restoreScore(m.data.song) };
  if (m.op === 'backing') {
    const out = engine.renderBackingOnly(m.data.styleIndex, m.data.bars);
    return { out, move: [out.buffer.buffer] };
  }
  const samples = render(engine, m.data);
  if (m.op === 'render') return { out: samples, move: [samples.buffer] };
  const { score, lyrics, voiceCount, fxMask } = m.data;
  const wav = encodeWavBuffer(samples);
  return { out: { song: engine.exportSongData(score, lyrics, voiceCount, fxMask), wav, sec: samples.length / 24000 }, move: [wav] };
}

port.onmessage = async ({ data }) => {
  try {
    const { out, move } = await work(data);
    port.postMessage({ id: data.id, ok: true, out }, move ?? []);
  } catch (e) {
    port.postMessage({ id: data.id, ok: false, error: e instanceof Error ? e.message : String(e) }, []);
  }
};
