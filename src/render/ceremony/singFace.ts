import * as THREE from 'three';
import { facePartsFromSeed } from '../../core/faceParts';
import type { Player } from '../../core/types';
import { createHeadTexture } from '../celStyle';
import { loadFaceSheets } from '../facePortrait';
import { drawOwnHead } from '../playerHead';
import type { AnimatedFielder3D } from '../fielderRig';

/** 歌っている口と、泣いている顔。頭の絵を、場面の間だけ差し替える */
export interface SingFace {
  mouth: (open: boolean) => void;
  dispose: () => void;
}

/** 下の2つの絵での、目と口の高さ（中央は x=256） */
const [EYE_Y, MOUTH_Y] = [268, 356];
const SMALL_MOUTH = 6;
const CLOSED_EYES = 6;
const SAD_BROW = 7;

function paintMouth(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(256, MOUTH_Y + 3, 19, 17, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#6e2326';
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(236, MOUTH_Y - 16, 40, 8);
  ctx.fillStyle = '#d5706e';
  ctx.beginPath();
  ctx.ellipse(256, MOUTH_Y + 18, 14, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#532a20';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.restore();
}

/** ほおを伝う涙と、赤くなった目もと */
function paintTears(ctx: CanvasRenderingContext2D): void {
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(256, 0);
    ctx.scale(s, 1);
    ctx.fillStyle = 'rgba(226, 92, 84, .26)';
    ctx.beginPath();
    ctx.ellipse(34, EYE_Y + 14, 24, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    const run = new Path2D(`M 27 ${EYE_Y + 9} Q 24 ${EYE_Y + 44} 29 ${EYE_Y + 78} Q 34 ${EYE_Y + 90} 39 ${EYE_Y + 78} Q 41 ${EYE_Y + 44} 40 ${EYE_Y + 9} Z`);
    ctx.fillStyle = 'rgba(196, 232, 255, .92)';
    ctx.fill(run);
    ctx.strokeStyle = 'rgba(84, 142, 196, .85)';
    ctx.lineWidth = 1.6;
    ctx.stroke(run);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(32, EYE_Y + 72, 2.4, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function createSingFace(rig: AnimatedFielder3D, player: Player, crying: boolean): SingFace {
  const mat = ((rig.bones.headBone.children[0] as THREE.Group).children[0] as THREE.Mesh).material as THREE.ShaderMaterial;
  const calm = mat.uniforms.uMap.value as THREE.Texture;
  let closed: THREE.CanvasTexture | null = null;
  let open: THREE.CanvasTexture | null = null;
  let gone = false;
  let singing = false;
  const put = () => { mat.uniforms.uMap.value = (singing ? open : closed) ?? calm; };
  const parts = facePartsFromSeed(player.faceSeed, player);
  const face = crying ? { ...parts, eye: CLOSED_EYES, brow: SAD_BROW } : parts;
  void loadFaceSheets().then((sheets) => {
    if (gone) return;
    const draw = (sing: boolean) => createHeadTexture(1, (ctx) => {
      drawOwnHead(ctx, 1, face, sheets, { mouth: sing ? SMALL_MOUTH : undefined, bare: !rig.bones.headBone.children.at(-1)!.visible, extra: (c, at) => {
        /** 下の絵の (256, from) を、顔の絵の高さ to に置く */
        const on = (from: number, to: number, draw: (c: CanvasRenderingContext2D) => void) => {
          c.save();
          c.translate(at.cx, to);
          c.scale(1.5, 1.2);
          c.translate(-256, -from);
          draw(c);
          c.restore();
        };
        if (crying) on(EYE_Y, at.eyeY, paintTears);
        if (sing) on(MOUTH_Y, at.mouthY, paintMouth);
      } });
    });
    open = draw(true);
    if (crying) closed = draw(false);
    put();
  }).catch(() => { /* 読めないときは、いつもの顔のまま */ });
  return {
    mouth(next) {
      if (next === singing) return;
      singing = next;
      put();
    },
    dispose() {
      gone = true;
      mat.uniforms.uMap.value = calm;
      open?.dispose();
      closed?.dispose();
    },
  };
}
