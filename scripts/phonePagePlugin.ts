/**
 * 「スマホで遊ぶ」のページ（/phone.html）。開くたびに、PCのいまの住所でQRコードを作る（開発サーバーだけ。公開用のビルドには入らない）。
 * PCの住所はルーターの都合で変わるので、ファイルには書き残さない。
 */
import { createSocket } from 'node:dgram';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';

interface DevServer { middlewares: { use: (path: string, fn: (req: IncomingMessage, res: ServerResponse) => void) => unknown } }

/** 外へ出るときに使う住所。つなぐ先を決めるだけで、何も送らない */
function mainAddress(): Promise<string | null> {
  return new Promise((resolve) => {
    const s = createSocket('udp4');
    const done = (v: string | null) => { s.close(); resolve(v); };
    s.once('error', () => done(null));
    s.connect(53, '8.8.8.8', () => done(s.address().address));
  });
}

/** PCの住所。使う見込みの高いものが先 */
export function sortAddresses(all: string[], main: string | null): string[] {
  const score = (a: string) => (a === main ? 4 : 0) + (a.startsWith('192.168.') ? 2 : a.startsWith('10.') ? 1 : 0) - (a.startsWith('169.254.') ? 8 : 0);
  return [...new Set(all)].sort((a, b) => score(b) - score(a));
}

const CSS = `body { max-width: 760px; margin: 0 auto; padding: 24px 16px; font-family: 'Yu Gothic UI', 'Hiragino Sans', sans-serif; line-height: 1.8; color: #0f172a; background: #fff; }
h1 { font-size: 26px; } h2 { margin-top: 28px; font-size: 19px; } h3 { margin: 8px 0; font-size: 18px; }
.qr { text-align: center; } .qr svg { width: min(320px, 80vw); height: auto; border: 1px solid #cbd5e1; border-radius: 12px; } .qr a { display: block; font-size: 22px; font-weight: 700; overflow-wrap: anywhere; }
.qrs { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 24px; } .qrs a { font-size: 16px; }`;

/** ページの中身。addresses の先頭をQRコードにし、残りは予備として並べる */
export function phoneHtml(addresses: string[], port: number, qr: (url: string) => string): string {
  const [main, ...rest] = addresses;
  const url = (a: string, path = '') => `http://${a}:${port}/${path}`;
  const link = (u: string) => `<a href="${u}">${u}</a>`;
  const card = (title: string, path: string) => `<div class="qr"><h3>${title}</h3>${qr(url(main, path))}${link(url(main, path))}</div>`;
  const body = !main ? '<p><b>PCがネットワークにつながっていません。</b>Wi-FiかLANにつないでから、このページを読み直してください。</p>' : `${card('ゲーム本体', '')}
${rest.length ? `<p>つながらないときは、こちらの住所も試してください：${rest.map((a) => link(url(a))).join('、')}</p>` : ''}
<h2>確認用のページ</h2>
<p>間違えて読み取らないよう、読まないほうのQRコードは手で隠してください。</p>
<div class="qrs">${card('球場ビュー', 'stadium-view.html')}${card('デバッグのポータル', 'debug.html')}</div>`;
  return `<!DOCTYPE html>
<html lang="ja"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>スマホで遊ぶ - KokoSim5</title><style>${CSS}</style></head>
<body><h1>スマホで遊ぶ</h1>
${body}
<h2>遊び方</h2>
<ol><li>スマホを、PCと同じWi-Fiにつなぐ。</li><li>スマホのカメラで「ゲーム本体」のQRコードを読み取って開き、スマホを横向きにする。</li></ol>
<p>終わるときは、PCの黒い窓を閉じます。QRコードは、起動するたびにこのページで読み直してください（PCの住所は変わることがあります）。</p>
<h2>つながらないとき</h2>
<ul><li>PCの黒い窓が開いたままか、スマホがモバイル回線やゲスト用Wi-Fiになっていないかを見る。</li>
<li>上の住所がPCでは開けるのにスマホで開けないときは、Windowsのファイアウォールが止めていることが多いです。「Windows ファイアウォールによるアプリケーションの許可」で Node.js を許可し、Wi-Fiの設定を「プライベート ネットワーク」にしてください。</li></ul>
<h2>気をつけること</h2>
<ul><li>動かしている間は、同じWi-Fiの人なら誰でも開けます。家のWi-Fiだけで使ってください。</li><li>セーブはPCとスマホで別々です。</li></ul>
</body></html>`;
}

async function page(port: number): Promise<string> {
  const { default: qrcode } = await import('qrcode-generator');
  const all = Object.values(networkInterfaces()).flatMap((l) => l ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
  return phoneHtml(sortAddresses(all, await mainAddress()), port, (url) => {
    const q = qrcode(0, 'M');
    q.addData(url);
    q.make();
    return q.createSvgTag({ cellSize: 8, margin: 32, scalable: true });
  });
}

export function phonePagePlugin() {
  return {
    name: 'phone-page',
    apply: 'serve' as const,
    configureServer(server: DevServer) {
      server.middlewares.use('/phone.html', (req, res) => {
        page(req.socket.localPort ?? 5180).then(
          (html) => { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(html); },
          (e: unknown) => { res.statusCode = 500; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end(`ページを作れませんでした。npm install をしてから、起動し直してください。\n${String(e)}`); },
        );
      });
    },
  };
}
