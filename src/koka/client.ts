/** 校歌の合成を裏で行うWorkerの窓口。音源（約11MB）は、初めて使うときにだけ読み込む */
import type { KokaJobs, KokaReply } from './koka.worker';

let worker: Worker | null = null;
let ready: Promise<true> | null = null;
let serial = 0;
const waiting = new Map<number, { done: (out: never) => void; fail: (e: Error) => void }>();

function drop(why: string): void {
  worker?.terminate();
  worker = null;
  ready = null;
  for (const w of waiting.values()) w.fail(new Error(why));
  waiting.clear();
}

function post<K extends keyof KokaJobs>(op: K, data: KokaJobs[K]['in']): Promise<KokaJobs[K]['out']> {
  if (!worker) {
    worker = new Worker(new URL('./koka.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: r }: MessageEvent<KokaReply>) => {
      const w = waiting.get(r.id);
      waiting.delete(r.id);
      if (r.ok) w?.done(r.out as never);
      else w?.fail(new Error(r.error));
    };
    worker.onerror = () => drop('歌声の合成を始められませんでした。');
  }
  const id = ++serial;
  return new Promise((done, fail) => {
    waiting.set(id, { done, fail });
    worker!.postMessage({ id, op, data });
  });
}

/** 音源を読み込む。読めなかったときは、次に呼ぶとやり直す */
export function openKoka(): Promise<true> {
  ready ??= post('init', { base: new URL(`${import.meta.env.BASE_URL}koka`, location.origin).href }).catch((e: Error) => {
    ready = null;
    throw e;
  });
  return ready;
}

export async function koka<K extends Exclude<keyof KokaJobs, 'init'>>(op: K, data: KokaJobs[K]['in']): Promise<KokaJobs[K]['out']> {
  await openKoka();
  return post(op, data);
}

/** 音源のメモリーを空ける。待っている合成は取りやめる */
export const closeKoka = (): void => drop('取りやめました。');
