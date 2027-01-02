/**
 * 録画の置き場所（IndexedDB）。大きいので、セーブデータ（localStorage）には入れない。
 * 録画が壊れても、ゲーム全体のセーブには影響しない。
 *
 *   heads … 一覧に出すあらまし ／ bodies … 中身（見るときだけ読む） ／ live … いま戦っている試合の、ここまでの分
 */
import { isTrial } from './state';
import type { Tape, TapeEntry, TapeHead } from './tape';

/** 残せる録画の数 */
export const VIDEO_MAX = 5;

type Store = 'heads' | 'bodies' | 'live';
interface LiveRow { matchId: string; entry: TapeEntry }

/** 確認用のゲーム（?debug=）は、本当の録画とは別の場所に置く */
const dbName = (): string => (isTrial() ? 'kokosim5.videos.trial' : 'kokosim5.videos');
let opened: { name: string; db: Promise<IDBDatabase> } | null = null;

const ask = <T>(req: IDBRequest<T>): Promise<T> => new Promise((done, fail) => {
  req.onsuccess = () => done(req.result);
  req.onerror = () => fail(req.error);
});

function open(): Promise<IDBDatabase> {
  const name = dbName();
  if (opened?.name === name) return opened.db;
  const db = (async () => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => (['heads', 'bodies', 'live'] as const).forEach((s) => req.result.createObjectStore(s));
    const made = await ask(req);
    made.onclose = made.onversionchange = () => {
      made.close();
      opened = null;
    };
    return made;
  })();
  opened = { name, db };
  db.catch(() => { opened = null; });
  return db;
}

/** ひとまとまりの読み書き。途中で失敗したら、全部なかったことになる */
async function run<T>(stores: Store[], mode: IDBTransactionMode, use: (at: (s: Store) => IDBObjectStore) => Promise<T>): Promise<T> {
  const db = await open();
  // 試合中の控えは、ディスクへの書き込みを待たない（1球ごとに書くため）
  const tx = db.transaction(stores, mode, { durability: stores[0] === 'live' ? 'relaxed' : 'default' });
  const saved = new Promise<void>((done, fail) => {
    tx.oncomplete = () => done();
    tx.onabort = tx.onerror = () => fail(tx.error ?? new Error('録画を書けませんでした'));
  });
  const [out] = await Promise.all([use((s) => tx.objectStore(s)), saved]);
  return out;
}

/** 新しく録った順のあらまし */
export async function videoHeads(): Promise<TapeHead[]> {
  const rows = await run(['heads'], 'readonly', (at) => ask(at('heads').getAll() as IDBRequest<{ at: number; head: TapeHead }[]>));
  return rows.sort((a, b) => b.at - a.at).map((r) => r.head);
}

export type SaveResult = 'OK' | 'FULL' | 'FAIL';
/** 録画を残す。いっぱいなら FULL を返して何も変えない。instead は、代わりに消す録画 */
export async function keepVideo(tape: Tape, instead?: string): Promise<SaveResult> {
  try {
    return await run(['heads', 'bodies'], 'readwrite', async (at) => {
      if (instead !== undefined) {
        void at('heads').delete(instead);
        void at('bodies').delete(instead);
      }
      const keys = await ask(at('heads').getAllKeys());
      if (!keys.includes(tape.head.id) && keys.length >= VIDEO_MAX) return 'FULL';
      void at('bodies').put(tape.entries, tape.head.id);
      void at('heads').put({ at: Date.now(), head: tape.head }, tape.head.id);
      return 'OK';
    });
  } catch (e) {
    console.warn('録画を残せませんでした', e);
    return 'FAIL';
  }
}

/** 中身を読む。無ければ null */
export const videoBody = (id: string): Promise<TapeEntry[] | null> =>
  run(['bodies'], 'readonly', async (at) => (await ask(at('bodies').get(id) as IDBRequest<TapeEntry[] | undefined>)) ?? null).catch(() => null);

export const dropVideo = (id: string): Promise<void> => run(['heads', 'bodies'], 'readwrite', async (at) => {
  void at('heads').delete(id);
  void at('bodies').delete(id);
});

/** まだ書いていない出来事 */
let waiting: [number, LiveRow][] = [];
let writing: Promise<void> | null = null;

/** たまっている分を、1回にまとめて書く。1件ずつ書くと、画面の処理が重い端末で順番待ちがたまっていく */
async function flush(): Promise<void> {
  while (waiting.length) {
    const rows = waiting;
    waiting = [];
    await run(['live'], 'readwrite', async (at) => {
      for (const [no, row] of rows) {
        if (no === 0) void at('live').clear();
        void at('live').put(row, no);
      }
    }).catch(() => undefined);
  }
  writing = null;
}

/** いま戦っている試合の、no 番目の出来事。中断してアプリを閉じても、続きから録れるように1球ごとに書く */
export function putLive(no: number, matchId: string, entry: TapeEntry): void {
  waiting.push([no, { matchId, entry }]);
  // 同じ間に続けて来た分は、いっしょに書く
  writing ??= Promise.resolve().then(flush);
}

/** その試合の、はじめから count 個の出来事。1つでも欠けていれば null */
export async function readLive(matchId: string, count: number): Promise<TapeEntry[] | null> {
  try {
    await writing;
    const rows = await run(['live'], 'readonly', (at) => ask(at('live').getAll(IDBKeyRange.bound(0, count - 1)) as IDBRequest<LiveRow[]>));
    return rows.length === count && rows.every((r) => r.matchId === matchId) ? rows.map((r) => r.entry) : null;
  } catch {
    return null;
  }
}
