/** 打撃フォームを、コマ送りの並びで確かめる（開発用）。ブラウザで import して使う */
import * as THREE from 'three';
import type { BattingFormId } from '../core/battingForm';
import { createAnimatedBatter } from '../render/matchPlayers';

export type StripView = 'PLATE' | 'PITCHER' | 'CATCHER' | 'BACK';
const VIEW_YAW: Record<StripView, number> = { PLATE: 0, PITCHER: 90, CATCHER: 270, BACK: 180 };

export async function battingStrip(rows: [BattingFormId, StripView][], frames: number[], hands: 'R' | 'L' = 'R', w = 100, h = 140): Promise<void> {
  const rig = createAnimatedBatter({ capColor: 0x1e3a8a, shirtColor: 0xf8fafc, pantsColor: 0xf8fafc, undershirtColor: 0x1e3a8a, accentColor: 0x1e3a8a, jerseyNumber: 5 });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fc58a');
  scene.add(rig.group, new THREE.GridHelper(20, 40, 0x557755, 0x88aa77));
  const cam = new THREE.PerspectiveCamera(22, w / h, 0.1, 100);
  const gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  gl.setPixelRatio(2);
  gl.setSize(w, h, false);
  const sheet = document.createElement('canvas');
  sheet.width = w * 2 * frames.length;
  sheet.height = h * 2 * rows.length;
  const ctx = sheet.getContext('2d')!;
  rig.setHandedness(hands);
  await new Promise((r) => setTimeout(r, 300));
  rows.forEach(([form, view], y) => {
    rig.setBattingForm(form);
    frames.forEach((f, x) => {
      rig.setPhase(f / 95);
      const turn = ((78 + VIEW_YAW[view]) * Math.PI) / 180 * (hands === 'L' ? -1 : 1);
      cam.position.set(Math.sin(turn) * 5.3, 1.25, Math.cos(turn) * 5.3);
      cam.lookAt(0, 0.98, 0);
      gl.render(scene, cam);
      ctx.drawImage(gl.domElement, x * w * 2, y * h * 2);
      ctx.fillStyle = '#000';
      ctx.font = '20px sans-serif';
      ctx.fillText(x ? String(f) : `${form} ${f}`, x * w * 2 + 6, y * h * 2 + 22);
    });
  });
  gl.dispose();
  rig.dispose();
  document.getElementById('batting-strip')?.remove();
  sheet.id = 'batting-strip';
  sheet.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;max-width:100vw;max-height:100vh';
  document.body.append(sheet);
}
