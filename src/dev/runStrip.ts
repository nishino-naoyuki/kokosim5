/** 開始の場面の走りを、コマ送りの並びで確かめる（開発用）。ブラウザで import して使う */
import * as THREE from 'three';
import { createFielderAssetPool } from '../render/fielderRig';
import { planOpening } from '../render/openingPlan';
import { STADIUMS } from '../render/stadium';

export async function runStrip(slot = 0, from = 0, step = 0.05, count = 24, view: 'SIDE' | 'BACK' | 'FRONT' = 'SIDE', team: 'A' | 'B' = 'B', cols = 8): Promise<void> {
  const [w, h] = [150, 200];
  const spec = Object.values(STADIUMS)[0] as never;
  const plan = planOpening(spec, 'B');
  const actor = plan.actors.filter((a) => a.team === team)[slot];
  const pool = createFielderAssetPool({ capColor: 0x1e3a8a, shirtColor: 0xf8fafc, pantsColor: 0xf8fafc });
  const rig = pool.createFielder(actor.role, undefined, { faceSeed: `strip${slot}` });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fc58a');
  scene.add(rig.group, new THREE.GridHelper(120, 240, 0x557755, 0x88aa77));
  const cam = new THREE.PerspectiveCamera(24, w / h, 0.1, 200);
  const gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  gl.setSize(w, h, false);
  const sheet = document.createElement('canvas');
  sheet.width = w * cols;
  sheet.height = h * Math.ceil(count / cols);
  const ctx = sheet.getContext('2d')!;
  await new Promise((r) => setTimeout(r, 300));
  const dt = 1 / 60;
  let yaw: number | null = null;
  let n = 0;
  for (let sec = 0; n < count && sec < plan.endSec; sec += dt) {
    const m = actor.sample(sec);
    const want = Math.atan2(m.dirX, m.dirZ);
    yaw = yaw === null ? want : yaw + Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * (1 - Math.exp(-dt * 11));
    rig.group.position.set(m.x, 0, m.z);
    rig.group.rotation.y = yaw;
    if (m.speedMps > 0.25) rig.setMotion({ mode: 'SPRINT', speedMps: m.speedMps, dtSec: dt });
    else if (sec < actor.startSec) rig.setMotion({ mode: 'READY', cycleRad: sec * 3, dtSec: dt });
    else rig.setMotion({ mode: 'RELAX', cycleRad: sec * 1.9, dtSec: dt });
    if (sec < actor.startSec + from + n * step) continue;
    const a = yaw + (view === 'SIDE' ? Math.PI / 2 : view === 'BACK' ? Math.PI : 0.3);
    cam.position.set(m.x + Math.sin(a) * 5.4, 1.2, m.z + Math.cos(a) * 5.4);
    cam.lookAt(m.x, 0.92, m.z);
    gl.render(scene, cam);
    const [x, y] = [(n % cols) * w, Math.floor(n / cols) * h];
    ctx.drawImage(gl.domElement, x, y);
    ctx.fillStyle = '#000';
    ctx.font = '13px sans-serif';
    const off = Math.round((Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * 180) / Math.PI);
    ctx.fillText(`${(sec - actor.startSec).toFixed(2)}s ${m.speedMps.toFixed(1)}m/s ${off}°`, x + 4, y + 14);
    n++;
  }
  gl.dispose();
  pool.dispose();
  document.getElementById('run-strip')?.remove();
  sheet.id = 'run-strip';
  sheet.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;max-width:100vw;max-height:100vh';
  document.body.append(sheet);
}
