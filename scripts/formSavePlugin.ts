/**
 * フォームの編集画面の「基準として保存」を、src/data/ のファイルへ書き込む（開発サーバーだけ。公開用のビルドには入らない）。
 * 書けるのは下の3つのファイルだけで、同じサーバーのページからの送信しか受け付けない。
 */
import { writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { basename, join } from 'node:path';

/** Vite の開発サーバーのうち、ここで使う所だけ */
interface DevServer { middlewares: { use: (path: string, fn: (req: IncomingMessage, res: ServerResponse) => void) => unknown } }

export const FORM_SAVE_URL = '/__save-form';
export const FORM_FILES = ['pitchFormEdits.json', 'battingFormEdits.json', 'runnerFormEdits.json'];
const MAX_BYTES = 1_000_000;

/** 書き込む中身。形がおかしければ null */
export function formFileText(body: string): string | null {
  try {
    const data = JSON.parse(body) as unknown;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const ok = Object.values(data).every((list) => Array.isArray(list) && list.every((k) => k && typeof k.t === 'number' && k.joints && typeof k.joints === 'object'));
    return ok ? `${JSON.stringify(data, null, 1)}\n` : null;
  } catch {
    return null;
  }
}

/** 送信を受け付けるか。だめなら HTTP の状態番号 */
export function refuseSave(method: string | undefined, origin: string | undefined, host: string | undefined, file: string | null): number {
  if (method !== 'POST') return 405;
  if (!origin || !host || !URL.canParse(origin) || new URL(origin).host !== host) return 403;
  return file && FORM_FILES.includes(file) ? 0 : 400;
}

export function formSavePlugin(dir: string) {
  return {
    name: 'save-form-edits',
    apply: 'serve' as const,
    configureServer(server: DevServer): void {
      server.middlewares.use(FORM_SAVE_URL, (req, res) => {
        const end = (status: number) => { res.statusCode = status; res.end(); };
        const file = new URL(req.url ?? '', 'http://local').searchParams.get('file');
        const refused = refuseSave(req.method, req.headers.origin, req.headers.host, file);
        if (refused) return end(refused);
        const parts: Buffer[] = [];
        let size = 0;
        req.on('data', (part: Buffer) => {
          size += part.length;
          if (size <= MAX_BYTES) parts.push(part);
        });
        req.on('error', () => end(400));
        req.on('end', () => {
          const text = size <= MAX_BYTES ? formFileText(Buffer.concat(parts).toString('utf8')) : null;
          if (text === null) return end(400);
          writeFile(join(dir, file!), text, 'utf8').then(() => end(204), () => end(500));
        });
      });
    },
    // 書き込んでも、開いている試合や編集画面を読み込み直さない（直しは storage の通知で届く）
    handleHotUpdate: ({ file }: { file: string }) => (FORM_FILES.includes(basename(file)) ? [] : undefined),
  };
}
