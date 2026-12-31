/**
 * 決定した校歌の音声（WAV）の置き場所。
 * 数MBあって localStorage には入らないので、IndexedDB に1曲だけ置く。セーブデータには楽譜（KokaSongData）だけが入り、
 * 音声が消えていたり、別の曲のものだったりすれば、楽譜から作り直す。
 */
import { anthemId, type Anthem } from '../game/anthem';
import { closeKoka, koka } from './client';
import { SAMPLE_RATE } from './types';

const DB = 'kokosim5.anthem';
const STORE = 'wav';
interface Kept { id: string; wav: ArrayBuffer }
let hot: Kept | null = null;

const ask = <T>(req: IDBRequest<T>): Promise<T> => new Promise((done, fail) => {
  req.onsuccess = () => done(req.result);
  req.onerror = () => fail(req.error);
});
async function withStore<T>(mode: IDBTransactionMode, use: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const open = indexedDB.open(DB, 1);
  open.onupgradeneeded = () => open.result.createObjectStore(STORE);
  const db = await ask(open);
  try {
    const tx = db.transaction(STORE, mode);
    const saved = new Promise<void>((done, fail) => {
      tx.oncomplete = () => done();
      tx.onabort = tx.onerror = () => fail(tx.error);
    });
    const [out] = await Promise.all([ask(use(tx.objectStore(STORE))), saved]);
    return out;
  } finally {
    db.close();
  }
}

/** slot は、確認用のゲームが本当のセーブの音声を上書きしないための名前 */
export async function keepWav(slot: string, anthem: Anthem, wav: ArrayBuffer): Promise<boolean> {
  hot = { id: anthemId(anthem), wav };
  try {
    await withStore('readwrite', (s) => s.put(hot, slot));
    return true;
  } catch (e) {
    console.warn('校歌の音声を保存できませんでした。流すときに作り直します', e);
    return false;
  }
}

export async function dropWav(slot: string): Promise<void> {
  hot = null;
  await withStore('readwrite', (s) => s.delete(slot)).catch(() => undefined);
}

export async function wavOf(slot: string, anthem: Anthem): Promise<ArrayBuffer> {
  const id = anthemId(anthem);
  if (hot?.id === id) return hot.wav;
  const kept = await withStore('readonly', (s) => s.get(slot) as IDBRequest<Kept | undefined>).catch(() => undefined);
  if (kept?.id === id) {
    hot = kept;
    return kept.wav;
  }
  try {
    const { song, omitGuide } = anthem;
    const score = await koka('restore', { song });
    const { wav } = await koka('finish', { score, lyrics: song.lyrics, voiceCount: song.voiceCount, fxMask: song.fxMask, omitGuideMelody: omitGuide });
    await keepWav(slot, anthem, wav);
    return wav;
  } finally {
    closeKoka();
  }
}

/** encodeWavBuffer で作った WAV（16ビット・モノラル）の中身 */
export function wavSamples(wav: ArrayBuffer): { samples: Float32Array; rate: number } {
  const view = new DataView(wav);
  const pcm = new Int16Array(wav, 44);
  return { samples: Float32Array.from(pcm, (v) => v / 32768), rate: view.getUint32(24, true) || SAMPLE_RATE };
}
