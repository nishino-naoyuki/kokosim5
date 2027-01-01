import * as THREE from 'three';
import type { CoachParts } from '../core/coach';
import { capOf } from '../render/ceremony/cast';
import { SUIT } from '../render/ceremony/actors';
import { dressSuit } from '../render/ceremony/suit';
import { createFielderAssetPool } from '../render/fielderRig';
import { coachFace } from '../render/playerHead';
import { poseBody } from '../render/practiceItems';

/** 監督の3Dの顔を、正面・斜め・後ろ斜めから撮る（確認用） */
export async function coachShots(list: CoachParts[], cap: boolean, far = false, side = false): Promise<HTMLCanvasElement[][]> {
  const size = 400;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(size, size);
  renderer.setPixelRatio(1);
  const camera = new THREE.PerspectiveCamera(far ? 26 : 11, 1, 0.1, 50);
  const out: HTMLCanvasElement[][] = [];
  for (const parts of list) {
    const pool = createFielderAssetPool(SUIT);
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 1));
    const rig = pool.createFielder('BENCH', 0, coachFace(parts));
    capOf(rig).visible = cap;
    if (!cap) dressSuit(rig);
    poseBody(rig.bones, { r: [0, 0, 0.1, -0.1], l: [0, 0, 0.1, -0.1] });
    scene.add(rig.group);
    await new Promise((r) => setTimeout(r, 60));
    rig.group.updateWorldMatrix(true, true);
    const head = rig.bones.headBone.getWorldPosition(new THREE.Vector3());
    out.push([0, 0.75, side ? 1.5 : 2.6].map((yaw) => {
      camera.position.set(head.x + Math.sin(yaw) * 2, head.y + (far ? -0.12 : 0.045), head.z + Math.cos(yaw) * 2);
      camera.lookAt(head.x, head.y + (far ? -0.12 : 0.045), head.z);
      renderer.render(scene, camera);
      const c = document.createElement('canvas');
      c.width = c.height = size;
      c.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
      return c;
    }));
    pool.dispose();
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}
