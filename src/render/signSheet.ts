import { stillTexture } from './lightTexture';
import * as THREE from 'three';
import type { P3 } from './meshKit';

export interface SignStyle {
  text: string;
  /** 地の色。null なら文字だけ */
  paper: string | null;
  ink: string;
  /** 実物の幅と高さ m（絵の縦横比と、細かさを決める） */
  w: number;
  h: number;
  serif?: boolean;
  vertical?: boolean;
  /** 文字を幅いっぱいまで広げる */
  fit?: boolean;
  /** 下の端の色の帯 */
  band?: string;
  /** 丸い札 */
  round?: boolean;
  /** 両端に並ぶ白い横線 */
  bars?: boolean;
}

const [W, H] = [4096, 2048];
/** 絵の細かさ。外野フェンスに寄ると画数の多い字が少しにじむが、メモリを優先して半分にする */
const SIGN_SCALE = 0.5;

/** たくさんの看板を1枚の絵にまとめて、1回の描画で出す */
export class SignSheet {
  private marks: [SignStyle, number, number, number, number][] = [];
  private cells = new Map<string, [number, number, number, number]>();
  private x = 4;
  private y = 4;
  private row = 0;
  private pos: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];

  /** a＝左下, b＝右下, c＝右上, d＝左上（見る人から）。part は、横に切り分けて貼るときの範囲 */
  quad(a: P3, b: P3, c: P3, d: P3, style: SignStyle, shade = 1, part: [number, number] = [0, 1]) {
    const [x, y, w, h] = this.cell(style);
    const [u0, u1] = [(x + w * part[0]) / W, (x + w * part[1]) / W];
    const [v0, v1] = [1 - (y + h) / H, 1 - y / H];
    this.pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
    for (let i = 0; i < 6; i++) this.col.push(shade, shade, shade);
  }

  private cell(s: SignStyle): [number, number, number, number] {
    const key = JSON.stringify([s.text, s.paper, s.ink, (s.w / s.h).toFixed(1), s.vertical]);
    const known = this.cells.get(key);
    if (known) return known;
    // 小さい札ほど細かくはしない。横長の文字は高さで、縦長の看板は幅で決める
    const short = Math.min(120, Math.max(72, Math.min(s.w, s.h) * 60));
    const k = Math.min(short / Math.min(s.w, s.h), 1400 / Math.max(s.w, s.h));
    const [w, h] = [Math.round(s.w * k), Math.round(s.h * k)];
    if (this.x + w + 4 > W) [this.x, this.y, this.row] = [4, this.y + this.row + 6, 0];
    if (this.y + h + 4 > H) throw new Error(`看板の絵が1枚に収まらない: ${s.text}`);
    const cell: [number, number, number, number] = [this.x, this.y, w, h];
    this.marks.push([s, ...cell]);
    this.x += w + 6;
    this.row = Math.max(this.row, h);
    this.cells.set(key, cell);
    return cell;
  }

  private draw(c: CanvasRenderingContext2D, s: SignStyle, x: number, y: number, w: number, h: number) {
    c.save();
    c.translate(x, y);
    if (s.paper) {
      c.fillStyle = s.paper;
      c.beginPath();
      if (s.round) c.arc(w / 2, h / 2, w / 2, 0, 7);
      else c.rect(0, 0, w, h);
      c.fill();
    }
    const foot = s.band ? h * 0.16 : 0;
    if (s.band) {
      c.fillStyle = s.band;
      c.fillRect(0, h - foot, w, foot);
    }
    const body = h - foot;
    c.fillStyle = s.ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const face = s.serif ? '"Yu Mincho", "Hiragino Mincho ProN", serif' : '"Yu Gothic", "Hiragino Sans", "Meiryo", sans-serif';
    let [left, wide] = [0, w];
    if (s.bars) {
      for (const at of [0.012, 0.898]) for (let i = 0; i < 4; i++) c.fillRect(w * at, h * (0.1 + i * 0.22), w * 0.09, h * 0.14);
      [left, wide] = [w * 0.11, w * 0.78];
    }
    if (s.vertical) {
      const chars = [...s.text];
      const step = (body * 0.94) / chars.length;
      c.font = `900 ${Math.round(Math.min(step * 0.9, w * 0.72))}px ${face}`;
      chars.forEach((ch, i) => c.fillText(ch, w / 2, body * 0.03 + step * (i + 0.53)));
    } else {
      let size = body * (s.fit ? 0.94 : s.bars ? 0.86 : 0.66);
      const weight = s.serif ? 600 : 900;
      c.font = `${weight} ${Math.round(size)}px ${face}`;
      const room = wide * (s.fit ? 0.98 : 0.88);
      const need = c.measureText(s.text).width;
      if (need > room) c.font = `${weight} ${Math.round((size *= room / need))}px ${face}`;
      if (s.bars) [...s.text].forEach((ch, i, all) => c.fillText(ch, left + (wide * (i + 0.5)) / all.length, body * 0.53));
      else c.fillText(s.text, w / 2, body * 0.53);
    }
    c.restore();
  }

  build(): THREE.Mesh {
    // 絵は、使ったところまでの高さで作る
    const high = Math.min(H, Math.ceil((this.y + this.row + 4) / 64) * 64);
    for (let i = 1; i < this.uv.length; i += 2) this.uv[i] = 1 - ((1 - this.uv[i]) * H) / high;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const map = stillTexture(W * SIGN_SCALE, high * SIGN_SCALE, (c) => {
      c.scale(SIGN_SCALE, SIGN_SCALE);
      for (const m of this.marks) this.draw(c, ...m);
    });
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, vertexColors: true, alphaTest: 0.4 }));
  }
}
