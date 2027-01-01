import * as THREE from 'three';
import type { BufferGeometry, ShaderMaterial } from 'three';
import { facePartsFromSeed, type FaceParts, type FaceTraits } from '../core/faceParts';
import type { CoachParts } from '../core/coach';
import type { PlayerForms } from '../core/types';
import { CEL_SKIN, clothSampling, drawSpreadHead, paintHeadCanvas, shapeCelHead, type FaceMood } from './celStyle';
import { drawHeadFeatures, hairTone, headShapeFor, loadFaceSheets, neckWidthFor, SKINS, type HeadDrawing } from './facePortrait';
import { coachHeadShape, drawCoachHead } from './coachHead';
import { holdLightly } from './lightTexture';

/** 顔を決めるもの（選手のデータをそのまま渡せる） */
export interface PlayerFace extends FaceTraits {
  faceSeed: string;
  /** 監督が変えたフォーム */
  forms?: PlayerForms;
  /** 監督。渡すと、選手の顔ではなく、この部品の顔になる */
  coach?: CoachParts;
}

/** 食いしばった口の番号（FACE_OPTIONS.mouth） */
const CLENCHED_MOUTH = 11;

type Sheets = Awaited<ReturnType<typeof loadFaceSheets>>;

/** 頭の絵1枚。同じ選手の同じ表情は、打者・走者などで1枚を使い回す */
interface HeadArt {
  source: THREE.Source;
  release: () => void;
  users: Set<THREE.Texture>;
}
const arts = new Map<string, HeadArt>();

/** 選手の顔の、頭の絵。ctx は 512×512 の scale 倍 */
export function drawOwnHead(ctx: CanvasRenderingContext2D, scale: number, parts: FaceParts, sheets: Sheets, drawing: HeadDrawing): void {
  drawSpreadHead(ctx, scale, 'FOCUS', 0, { skin: SKINS[parts.skin], hair: hairTone(sheets, parts) });
  drawHeadFeatures(ctx, sheets, parts, drawing);
}

/** 選手か監督の顔の、頭の絵 */
export function drawFaceHead(ctx: CanvasRenderingContext2D, scale: number, face: PlayerFace, sheets: Sheets, drawing: HeadDrawing, change?: Partial<FaceParts>): void {
  if (face.coach) drawCoachHead(ctx, scale, face.coach, sheets, drawing);
  else drawOwnHead(ctx, scale, { ...facePartsFromSeed(face.faceSeed, face), ...change }, sheets, drawing);
}
/** 監督の顔を、選手の顔と同じ所へ渡せる形にする */
export const coachFace = (coach: CoachParts): PlayerFace => ({ faceSeed: 'coach', coach });

interface HeadLook { mood: FaceMood; lookX: number; scale: number; bare?: boolean }

/** 共通の顔（face なし）か、選手の顔を描く */
function paintHead({ mood, lookX, scale, bare }: HeadLook, face: PlayerFace | null, sheets: Sheets | null): HTMLCanvasElement {
  return paintHeadCanvas(scale, (ctx) => {
    if (!face || !sheets) return drawSpreadHead(ctx, scale, mood, lookX);
    drawFaceHead(ctx, scale, face, sheets, { mouth: mood === 'CLENCH' ? CLENCHED_MOUTH : undefined, bare });
  });
}

function artOf(id: string, look: HeadLook, face: PlayerFace | null, sheets: Sheets | null): HeadArt {
  const known = arts.get(id);
  if (known) return known;
  const source = new THREE.Source(null);
  const users = new Set<THREE.Texture>();
  const art: HeadArt = {
    source, users,
    release: holdLightly(source, paintHead(look, face, sheets), () => {
      // 部品の画像は手放しているので、描き直すときは読み直す。それまでは共通の顔を出す
      if (face) {
        void loadFaceSheets().then((s) => {
          source.data = paintHead(look, face, s);
          source.needsUpdate = true;
          for (const t of users) t.version++;
        }).catch(() => { /* 読み込めないときは、共通の顔のまま */ });
      }
      return paintHead(look, null, null);
    }),
  };
  source.needsUpdate = true;
  arts.set(id, art);
  return art;
}

/** 使う人がいなくなった絵は捨てる */
function dropUser(id: string, art: HeadArt, user: THREE.Texture): void {
  art.users.delete(user);
  if (art.users.size) return;
  art.release();
  if (arts.get(id) === art) arts.delete(id);
}

/** 1人が持つ頭の絵の枠。材質に渡したまま、中の絵だけを差し替える */
class HeadTexture {
  readonly tex = clothSampling(new THREE.Texture());
  private id = '';

  constructor(private readonly look: HeadLook) {
    this.show('', null, null);
  }

  private idOf(key: string, face: PlayerFace | null, bare: boolean): string {
    const { mood, lookX, scale } = this.look;
    return [mood, face ? 0 : lookX, scale, key, face && bare ? 'BARE' : ''].join('|');
  }

  /** もう描いてあるか */
  has(key: string, face: PlayerFace, bare: boolean): boolean {
    return arts.has(this.idOf(key, face, bare));
  }

  /** 先に描いて、取っておく。戻り値を呼ぶと手放す */
  reserve(key: string, face: PlayerFace, sheets: Sheets, bare: boolean): () => void {
    const id = this.idOf(key, face, bare);
    const art = artOf(id, { ...this.look, bare }, face, sheets);
    const holder = new THREE.Texture();
    art.users.add(holder);
    return () => dropUser(id, art, holder);
  }

  show(key: string, face: PlayerFace | null, sheets: Sheets | null, bare = false): void {
    const look = { ...this.look, bare };
    const id = this.idOf(key, face, bare);
    if (id === this.id) return;
    const art = artOf(id, look, face, sheets);
    this.leave();
    this.id = id;
    art.users.add(this.tex);
    this.tex.source = art.source;
    this.tex.onUpdate = art.release;
    // needsUpdate を使うと、共有している絵まで描き直しになる
    this.tex.version++;
  }

  /** いまの絵から離れる */
  leave(): void {
    this.tex.dispose();
    const art = arts.get(this.id);
    if (!art) return;
    dropUser(this.id, art, this.tex);
    this.id = '';
  }
}

const keyOf = (face: PlayerFace): string => [face.faceSeed, face.position, face.personality, face.coach ? Object.values(face.coach).join('.') : ''].join('|');

/**
 * 3Dの選手1人分の顔と肌の色。画面に出す顔の絵と同じ部品を、頭の絵に描き込む。
 * 顔を決めていない間は、共通の顔にする。
 */
export class PlayerHead {
  readonly focus: THREE.Texture;
  readonly clench: THREE.Texture | null;
  private readonly faces: HeadTexture[];
  private key = '';
  private painted = true;
  private disposed = false;
  /** 次に出る選手の、先に描いておく顔（1人ぶん） */
  private next: { key: string; done: Promise<void>; drop: (() => void)[] } | null = null;
  private face: PlayerFace | undefined;
  private outline: number | null = null;
  private bare = false;
  private geometry: BufferGeometry | null = null;
  private neck: THREE.Object3D[] = [];

  constructor(private readonly skinMat: ShaderMaterial, options: { clench?: boolean; lookX?: number; scale?: number } = {}) {
    // 512×512。倍の1024にしても、いちばん寄ったアップで見分けがつかず、メモリだけ4倍になる
    const { clench, lookX = 0, scale = 1 } = options;
    this.faces = (clench ? ['FOCUS', 'CLENCH'] as const : ['FOCUS'] as const).map((mood) => new HeadTexture({ mood, lookX, scale }));
    this.focus = this.faces[0].tex;
    this.clench = this.faces[1]?.tex ?? null;
  }

  /** いまの選手の顔を描き終えたか。描くまでは、前の選手の顔が残っている */
  get ready(): boolean {
    return this.painted;
  }

  /** 頭の形を、選手の輪郭に合わせる。geo はこの選手だけのもの */
  attach(geo: BufferGeometry): BufferGeometry {
    this.geometry = geo;
    this.reshape();
    return geo;
  }

  /** 帽子を取ると、髪型のふくらみが出る */
  setBare(bare: boolean): void {
    if (bare === this.bare) return;
    this.bare = bare;
    this.reshape();
    this.paint();
  }

  /** 首とえりの太さを、選手に合わせる */
  attachNeck(...parts: THREE.Object3D[]): void {
    this.neck = parts;
    this.fitNeck();
  }

  private fitNeck(): void {
    const w = this.outline === null ? 1 : neckWidthFor(this.outline, this.face?.coach ? 1.42 : undefined);
    for (const o of this.neck) o.scale.set(w, 1, (1 + w) / 2);
  }

  private reshape(): void {
    const coach = this.face?.coach;
    const parts = coach ?? (this.face ? facePartsFromSeed(this.face.faceSeed, this.face) : null);
    this.outline = parts?.outline ?? null;
    this.fitNeck();
    if (this.geometry) shapeCelHead(this.geometry, coach ? coachHeadShape(coach, this.bare) : parts && headShapeFor(parts.outline, this.bare ? parts.hair : undefined, parts.nose));
  }

  private paint(): void {
    const { face, key, bare } = this;
    if (!face) return;
    if (this.faces.every((f) => f.has(key, face, bare))) {
      // もう描いてあるので、その場で替えられる
      for (const f of this.faces) f.show(key, face, null, bare);
      this.painted = true;
      return;
    }
    this.painted = false;
    const stale = () => this.disposed || this.key !== key || this.bare !== bare;
    void loadFaceSheets().then((sheets) => {
      // 読み込む間に、別の選手に替わったり、帽子をかぶり直したりしていることがある
      if (stale()) return;
      for (const f of this.faces) f.show(key, face, sheets, bare);
      this.painted = true;
    }).catch(() => {
      // 読み込めないときは、前の選手の顔を残さず、共通の顔にする
      if (stale()) return;
      for (const f of this.faces) f.show('', null, null);
      this.painted = true;
    });
  }

  /** 次に出る選手の顔を、先に描いておく。取っておくのは1人ぶんだけで、次に呼ぶか、その選手が出ると手放す */
  prepare(face: PlayerFace): Promise<void> {
    const key = keyOf(face);
    if (key === this.key && this.painted) return Promise.resolve();
    if (this.next?.key === key) return this.next.done;
    this.dropNext();
    const next = { key, done: Promise.resolve(), drop: [] as (() => void)[] };
    this.next = next;
    next.done = loadFaceSheets().then((sheets) => {
      if (this.next === next) next.drop = this.faces.map((f) => f.reserve(key, face, sheets, this.bare));
    }).catch(() => { if (this.next === next) this.next = null; });
    return next.done;
  }

  private dropNext(): void {
    this.next?.drop.forEach((f) => f());
    this.next = null;
  }

  set(face: PlayerFace | undefined): void {
    const key = face ? keyOf(face) : '';
    if (key === this.key) return;
    this.key = key;
    this.face = face;
    this.reshape();
    if (!face) {
      this.skinMat.uniforms.uColor.value.set(CEL_SKIN);
      for (const f of this.faces) f.show('', null, null);
      this.painted = true;
      return;
    }
    this.skinMat.uniforms.uColor.value.set(SKINS[(face.coach ?? facePartsFromSeed(face.faceSeed, face)).skin]);
    this.paint();
    if (this.next?.key === key) this.dropNext();
  }

  dispose(): void {
    this.disposed = true;
    this.dropNext();
    for (const f of this.faces) f.leave();
    this.geometry?.dispose();
  }
}
