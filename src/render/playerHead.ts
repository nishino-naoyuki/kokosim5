import { CPU_CANVAS } from './cpuCanvas';
import type { BufferGeometry, ShaderMaterial, CanvasTexture } from 'three';
import { facePartsFromSeed, type FaceTraits } from '../core/faceParts';
import type { PlayerForms } from '../core/types';
import { CEL_SKIN, createAnimeHeadTexture, drawAnimeHead, shapeCelHead, type FaceMood } from './celStyle';
import { drawHeadFeatures, HAIRS, loadFaceSheets, SKINS } from './facePortrait';

/** 顔を決めるもの（選手のデータをそのまま渡せる） */
export interface PlayerFace extends FaceTraits {
  faceSeed: string;
  /** 監督が変えたフォーム */
  forms?: PlayerForms;
}

/** 食いしばった口の番号（FACE_OPTIONS.mouth） */
const CLENCHED_MOUTH = 11;

/**
 * 3Dの選手1人分の顔と肌の色。画面に出す顔の絵と同じ部品を、頭の絵に描き込む。
 * 顔を決めていない間は、共通の顔にする。
 */
export class PlayerHead {
  readonly focus: CanvasTexture;
  readonly clench: CanvasTexture | null;
  private key = '';
  private disposed = false;
  private outline: number | null = null;
  private geometry: BufferGeometry | null = null;

  constructor(private readonly skinMat: ShaderMaterial, private readonly options: { clench?: boolean; lookX?: number; scale?: number } = {}) {
    const { clench, lookX = 0, scale = 2 } = options;
    this.focus = createAnimeHeadTexture('FOCUS', lookX, scale);
    this.clench = clench ? createAnimeHeadTexture('CLENCH', lookX, scale) : null;
  }

  /** 頭の形を、選手の輪郭に合わせる。geo はこの選手だけのもの */
  attach(geo: BufferGeometry): BufferGeometry {
    this.geometry = geo;
    shapeCelHead(geo, this.outline);
    return geo;
  }

  private reshape(outline: number | null): void {
    if (outline === this.outline) return;
    this.outline = outline;
    if (this.geometry) shapeCelHead(this.geometry, outline);
  }

  set(face: PlayerFace | undefined): void {
    const key = face ? [face.faceSeed, face.position, face.personality].join('|') : '';
    if (key === this.key) return;
    this.key = key;
    if (!face) {
      this.reshape(null);
      this.skinMat.uniforms.uColor.value.set(CEL_SKIN);
      this.repaint((ctx, mood) => drawAnimeHead(ctx, mood, this.options.lookX));
      return;
    }
    const parts = facePartsFromSeed(face.faceSeed, face);
    this.reshape(parts.outline);
    this.skinMat.uniforms.uColor.value.set(SKINS[parts.skin]);
    void loadFaceSheets().then((sheets) => {
      // 読み込む間に、別の選手に替わっていることがある
      if (this.disposed || this.key !== key) return;
      this.repaint((ctx, mood) => {
        drawAnimeHead(ctx, mood, 0, { skin: SKINS[parts.skin], hair: HAIRS[parts.hairColor] });
        drawHeadFeatures(ctx, sheets, parts, mood === 'CLENCH' ? CLENCHED_MOUTH : undefined);
      });
    }).catch(() => { /* 読み込めないときは、共通の顔のまま */ });
  }

  dispose(): void {
    this.disposed = true;
    this.focus.dispose();
    this.clench?.dispose();
    this.geometry?.dispose();
  }

  private repaint(draw: (ctx: CanvasRenderingContext2D, mood: FaceMood) => void): void {
    for (const [tex, mood] of [[this.focus, 'FOCUS'], [this.clench, 'CLENCH']] as const) {
      if (!tex) continue;
      draw((tex.image as HTMLCanvasElement).getContext('2d', CPU_CANVAS)!, mood);
      tex.needsUpdate = true;
    }
  }
}
