/** 色を塗り替えた部品の置き場。使った画素の合計が上限を超えたら、長く使っていないものから捨てる */
export class PixelCache {
  private readonly items = new Map<string, HTMLCanvasElement>();
  private pixels = 0;

  constructor(private readonly maxPixels: number) {}

  get(key: string): HTMLCanvasElement | undefined {
    const hit = this.items.get(key);
    if (hit) {
      this.items.delete(key);
      this.items.set(key, hit);
    }
    return hit;
  }

  set(key: string, canvas: HTMLCanvasElement): void {
    this.items.set(key, canvas);
    this.pixels += canvas.width * canvas.height;
    for (const [k, c] of this.items) {
      if (this.pixels <= this.maxPixels || k === key) break;
      this.pixels -= c.width * c.height;
      this.items.delete(k);
    }
  }
}

/**
 * 部品の画像の置き場。開いた画像は1枚で約6MBになるので、しばらく使わなければ手放し、圧縮されたまま（約0.1MB）持っておく。
 * もう一度使うときは、通信せずに開き直す。
 */
export class SheetStore {
  private readonly files = new Map<string, Promise<Blob>>();
  private readonly open = new Map<string, Promise<ImageBitmap>>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly urlOf: (name: string) => string, private readonly idleMs = 20_000) {}

  load(name: string): Promise<ImageBitmap> {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.open.clear(), this.idleMs);
    let p = this.open.get(name);
    if (!p) {
      p = this.file(name).then((b) => createImageBitmap(b));
      p.catch(() => this.open.delete(name));
      this.open.set(name, p);
    }
    return p;
  }

  private file(name: string): Promise<Blob> {
    let p = this.files.get(name);
    if (!p) {
      p = fetch(this.urlOf(name)).then((res) => {
        if (!res.ok) throw new Error(`部品の画像を読み込めません: ${name}`);
        return res.blob();
      });
      p.catch(() => this.files.delete(name)); // 次に使うときに、もう一度読む
      this.files.set(name, p);
    }
    return p;
  }
}
