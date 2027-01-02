import { graphics } from '../graphicsQuality';
import * as THREE from 'three';

/** 式典や行事の映像（抽選会・開会式・背番号渡し・円陣・インタビューなど）の、1つの場面の見せ方 */
export interface Shot {
  pos: [number, number, number];
  look: [number, number, number];
  fov: number;
}

/** 差し込む一枚絵（public/ceremony）。元の画像は ceremony_parts */
export type ArtName = 'number_table' | 'press_room' | 'draw_box' | 'trumpets' | 'number_sewing' | 'flag_hands' | 'cap_chest' | 'bench_out' | 'draw_seats'
  | 'huddle_sky' | 'sand_hands' | 'sand_bag' | 'retire_flowers' | 'retire_glove' | 'freshmen_sakura';

export interface Art {
  name: ArtName;
  /** 絵の見せる高さ（0＝上端、100＝下端）と大きさを、場面の間にゆっくり変える */
  y: [number, number];
  zoom: [number, number];
}

/** 中継のテロップ（ヒーローインタビュー）。bat は打席の結果、pit は投球の成績の [見出し, 数字] */
export interface Telop {
  school: string;
  grade: number;
  family: string;
  given: string;
  kana: string;
  captain: boolean;
  bat?: { no: number; label: string; hit: boolean; rbi: number }[];
  pit?: [string, string][];
}

/** 場面に入ったときの音。歓声・拍手・札・笛・「はいっ！」・掛け声・「お願いします！」・カメラ */
export type CutSound = 'CHEER' | 'APPLAUSE' | 'CARD' | 'WHISTLE' | 'HAI' | 'ROAR' | 'ONEGAI' | 'SHUTTER';

export interface Cut {
  sec: number;
  /** 一枚絵の場面。3Dは描かず、この絵を画面いっぱいに出す */
  art?: Art;
  /** 画面の下に出す言葉。話す人の名前を付けられる */
  text?: string;
  who?: string;
  /** 大きな題字（場面の始まり） */
  title?: string;
  sub?: string;
  /** 左下の名札（選手の紹介） */
  plate?: { main: string; sub: string };
  tv?: Telop;
  /** 記念写真：シャッターの光のあと、白い枠の写真として見せる */
  photo?: { main: string; sub: string; date: string };
  sound?: CutSound | CutSound[];
  /** この場面の間、くり返し流す音。続く場面も同じなら、切れ目なく流れる */
  loop?: 'march' | 'cicada';
  /** u は場面の中の進み（0〜1）、t は場面が始まってからの秒 */
  cam: (u: number, t: number) => Shot;
  enter?: () => void;
  tick?: (t: number, dt: number, u: number) => void;
}

/** 場面と一緒に流す曲（校歌）。場面は、この曲の時計で進む */
export interface CeremonyMusic {
  samples: Float32Array;
  rate: number;
  /** 場面が出てから、曲を始めるまでの秒。最初の場面の長さに入れておく */
  lead: number;
  /** 歌い出しの前に出す題字 */
  heading: string[];
  lines: { at: number; text: string }[];
}

export interface CeremonyWorld {
  music?: CeremonyMusic;
  scene: THREE.Scene;
  cuts: Cut[];
  exposure?: number;
  dispose: () => void;
}

export const ease = (v: number): number => {
  const c = Math.max(0, Math.min(1, v));
  return c * c * (3 - 2 * c);
};
export const mix = (a: number, b: number, w: number): number => a + (b - a) * w;
export const mix3 = (a: readonly number[], b: readonly number[], w: number): [number, number, number] => [mix(a[0], b[0], w), mix(a[1], b[1], w), mix(a[2], b[2], w)];
/** 1つの構図から、もう1つの構図へゆっくり動く */
export const glide = (a: Shot, b: Shot) => (u: number): Shot => ({ pos: mix3(a.pos, b.pos, ease(u)), look: mix3(a.look, b.look, ease(u)), fov: mix(a.fov, b.fov, ease(u)) });

/** 一枚絵だけの場面 */
export const artCut = (art: Art, cut: Omit<Cut, 'cam' | 'art'>): Cut => ({ ...cut, art, cam: () => ({ pos: [0, 2, 5], look: [0, 1, 0], fov: 40 }) });

const FRAME_MS = 1000 / 40;

/** 場面を順に見せる。押すと次の場面へ進む */
export class CeremonyPlayer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 1200);
  private index = -1;
  private t = 0;
  private last = 0;
  private raf = 0;
  private over = false;
  /** 確認用：時間を止める */
  paused = false;
  /** 映像の頭からの秒を返す、曲の時計。あれば、場面はこの時計に合わせて進む */
  clock: (() => number) | null = null;
  /** 場面の始まりの、映像の頭からの秒 */
  private readonly starts: number[];

  constructor(private readonly host: HTMLElement, private readonly world: CeremonyWorld, private readonly on: { cut: (c: Cut, index: number) => void; end: () => void; time?: (sec: number) => void }) {
    let sum = 0;
    this.starts = world.cuts.map((c) => (sum += c.sec) - c.sec);
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = world.exposure ?? 1.15;
    this.renderer.domElement.className = 'film-canvas';
    host.append(this.renderer.domElement);
    this.show(0);
  }

  /** 最初の絵を、描き終わるまで待って出す。重いのはここまで */
  warm(): void {
    this.paint();
    const gl = this.renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  start(): void {
    if (!this.over) this.raf = requestAnimationFrame(this.loop);
  }

  get cuts(): readonly Cut[] { return this.world.cuts; }

  private show(i: number): void {
    this.index = i;
    this.t = 0;
    const cut = this.world.cuts[i];
    cut.enter?.();
    cut.tick?.(0, 0, 0);
    this.on.cut(cut, i);
  }

  next(): void {
    if (this.over) return;
    if (this.index + 1 < this.world.cuts.length) this.show(this.index + 1);
    else {
      this.over = true;
      this.on.end();
    }
  }

  /** 確認用：i 番目の場面の、t 秒の姿を出す */
  seek(i: number, t: number): void {
    for (let k = 0; k <= i; k++) this.show(k);
    const cut = this.world.cuts[i];
    for (let s = 0; s < t; s += 1 / 30) cut.tick?.(s, 1 / 30, s / cut.sec);
    this.t = t;
    this.paint();
  }

  private readonly loop = (now: number): void => {
    if (this.over) return;
    this.raf = requestAnimationFrame(this.loop);
    if (this.last && now - this.last < FRAME_MS - 3) return;
    const dt = this.last ? Math.min(0.06, (now - this.last) / 1000) : 0.016;
    this.last = now;
    if (!this.paused) {
      const before = this.t;
      this.t = this.clock ? Math.max(before, this.clock() - this.starts[this.index]) : before + dt;
      if (this.t >= this.world.cuts[this.index].sec) {
        this.next();
        return;
      }
      const cut = this.world.cuts[this.index];
      cut.tick?.(this.t, this.t - before, this.t / cut.sec);
    }
    this.paint();
  };

  private paint(): void {
    const [w, h] = [this.host.clientWidth || 960, this.host.clientHeight || 540];
    const shown = this.host.getBoundingClientRect().width / w || 1;
    const ratio = Math.min(window.devicePixelRatio, 1.75, graphics().maxPixelRatio) * shown;
    const size = this.renderer.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== h || this.renderer.getPixelRatio() !== ratio) {
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(w, h);
    }
    this.on.time?.(this.starts[this.index] + this.t);
    const cut = this.world.cuts[this.index];
    if (cut.art) return;
    const s = cut.cam(Math.min(1, this.t / cut.sec), this.t);
    this.camera.aspect = w / h;
    this.camera.fov = s.fov;
    this.camera.position.set(...s.pos);
    this.camera.lookAt(...s.look);
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.world.scene, this.camera);
  }

  dispose(): void {
    this.over = true;
    cancelAnimationFrame(this.raf);
    this.world.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
