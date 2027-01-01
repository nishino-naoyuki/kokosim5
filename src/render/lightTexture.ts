import * as THREE from 'three';
import { CPU_CANVAS } from './cpuCanvas';

/**
 * 描いたあとは変わらない絵の、メモリの節約。
 *
 * canvas は、GPU に送ったあとも同じ大きさのメモリを使い続ける（1024×1024 で 4MB）。スマホでは合計の上限も低い。
 * そこで、送り終えたら中身を手放し、もう一度要るとき（画面の復帰で GPU の絵が消えたとき、別の画面で使うとき）だけ描き直す。
 * あとから描き足す絵（得点板など）には使わない。
 */
export function dropAfterUpload(tex: THREE.Texture, painted: HTMLCanvasElement | null, paint: () => HTMLCanvasElement): void {
  tex.onUpdate = holdLightly(tex.source, painted, paint);
}

/** source の絵を、要るときに描くものにする。戻り値を呼ぶと、いまの canvas を手放す */
export function holdLightly(source: THREE.Source, painted: HTMLCanvasElement | null, paint: () => HTMLCanvasElement): () => void {
  let canvas = painted;
  Object.defineProperty(source, 'data', {
    configurable: true,
    enumerable: true,
    get: () => (canvas ??= paint()),
    set: (next: HTMLCanvasElement | null) => { canvas = next; },
  });
  return () => {
    // 参照を切るだけでは、しばらく残る。大きさを0にすると、すぐに空く
    if (canvas) canvas.width = canvas.height = 0;
    canvas = null;
  };
}

export function paintCanvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d', CPU_CANVAS)!);
  return canvas;
}

/** 描いたあとは変わらない絵 */
export function stillTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const paint = () => paintCanvas(w, h, draw);
  const canvas = paint();
  const tex = new THREE.CanvasTexture(canvas);
  dropAfterUpload(tex, canvas, paint);
  return tex;
}

/** 絵を作る関数（同じ関数で、同じ引数なら、同じ絵になる） */
type Make = unknown;
interface Shared { tex: THREE.CanvasTexture; users: number }
const shared = new Map<Make, Map<string, Shared>>();

/** 服の絵の置き場。同じ見た目の絵は、全員で1枚を使う。使う人がいなくなったら捨てる */
export class TextureSlot {
  private key = '';
  private make: Make = null;
  private tex: THREE.CanvasTexture | null = null;

  use<A extends unknown[]>(make: (...args: A) => THREE.CanvasTexture, ...args: A): THREE.CanvasTexture {
    const key = JSON.stringify(args);
    if (this.tex && key === this.key && this.make === make) return this.tex;
    let group = shared.get(make);
    if (!group) shared.set(make, group = new Map());
    let entry = group.get(key);
    if (!entry) group.set(key, entry = { tex: make(...args), users: 0 });
    entry.users++;
    this.dispose();
    this.key = key;
    this.make = make;
    this.tex = entry.tex;
    return entry.tex;
  }

  dispose(): void {
    if (!this.tex) return;
    const group = shared.get(this.make)!;
    const entry = group.get(this.key)!;
    if (--entry.users === 0) {
      entry.tex.dispose();
      group.delete(this.key);
    }
    this.tex = this.make = null;
  }
}
