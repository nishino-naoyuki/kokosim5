/** 投球フォームを、コマ送りの並びで確かめる（開発用）。ブラウザで import して使う */
import * as THREE from 'three';
import { create3DPitcherRig, type PitchingFormType } from '../render/matchPlayers';

/** ARM 投げる腕の側、GLOVE グラブの側、HOME 本塁から、BACK 二塁から */
export type PitchView = 'ARM' | 'GLOVE' | 'HOME' | 'BACK';
const DIR: Record<PitchView, [number, number]> = { ARM: [-1, 0], GLOVE: [1, 0], HOME: [0, 1], BACK: [0, -1] };

export async function pitchStrip(rows: [PitchingFormType, PitchView][], phases: number[], throws: 'R' | 'L' = 'R', w = 100, h = 140): Promise<void> {
  const rig = create3DPitcherRig({ capColor: 0x1e3a8a, shirtColor: 0xf8fafc, pantsColor: 0xf8fafc, undershirtColor: 0x1e3a8a, accentColor: 0x1e3a8a });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fc58a');
  scene.add(rig.group, new THREE.GridHelper(20, 40, 0x557755, 0x88aa77));
  const cam = new THREE.PerspectiveCamera(24, w / h, 0.1, 100);
  const gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  gl.setPixelRatio(2);
  gl.setSize(w, h, false);
  const sheet = document.createElement('canvas');
  sheet.width = w * 2 * phases.length;
  sheet.height = h * 2 * rows.length;
  const ctx = sheet.getContext('2d')!;
  rig.setThrows!(throws);
  await new Promise((r) => setTimeout(r, 300));
  rows.forEach(([form, view], y) => {
    rig.setPitchingForm!(form);
    phases.forEach((t, x) => {
      rig.setPhase!(t);
      const z = rig.rigBones!.pelvisBone.position.z;
      const [dx, dz] = DIR[view];
      cam.position.set(dx * 5.2 * (throws === 'L' ? -1 : 1), 1.2, z + dz * 5.2);
      cam.lookAt(0, 0.92, z);
      gl.render(scene, cam);
      ctx.drawImage(gl.domElement, x * w * 2, y * h * 2);
      ctx.fillStyle = '#000';
      ctx.font = '20px sans-serif';
      ctx.fillText(x ? String(t) : `${form} ${t}`, x * w * 2 + 6, y * h * 2 + 22);
    });
  });
  gl.dispose();
  document.getElementById('pitch-strip')?.remove();
  sheet.id = 'pitch-strip';
  sheet.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;max-width:100vw;max-height:100vh';
  document.body.append(sheet);
}
