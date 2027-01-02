import * as THREE from 'three';
import type { ManagerParts } from '../../core/manager';
import type { Player, UniformDesign } from '../../core/types';
import { buildBaseballField, disposeObjectGroup } from '../match3d';
import { seeded } from '../meshKit';
import type { BodyPose } from '../practiceItems';
import { PRACTICE_STADIUMS } from '../stadium';
import { buildSky } from '../stadiumParts';
import { playerStyle } from '../uniformStyle';
import { createGirl, disposeScene, pose, STAND } from './actors';
import { blend, faceY, createCast, createCherries, createPetals, practiceWear, stepForward } from './cast';
import { artCut, ease, glide, mix, type CeremonyWorld, type Cut, type Shot } from './stage';

/** 入学式の日。学校のグラウンドに新入生が横一列に並び、1人ずつ名前と守備位置とひとことを言う */
export interface FreshmenShow {
  /** マネージャーの顔と髪 */
  manager: ManagerParts;
  school: string;
  year: number;
  uniform: UniformDesign;
  men: { player: Player; name: string; role: string; word: string; about: string }[];
  /** 向かい側で見守る2・3年生 */
  elders: Player[];
  seed: string;
  /** 使った言葉の数。見終えたら控える */
  said: Record<string, number>;
}

/** 外野の奥。フェンスの向こうに、桜と校舎が見える */
const C = { x: 0, z: -100 };
const LINE = C.z - 3;
/** 前へ出る1歩の秒と長さ (m) */
const STEP_SEC = 0.85;
const STEP_M = 0.55;
/** 1人の長さ（秒）。大人数でも、全体で40秒ほどに収める */
export const introSec = (n: number): number => Math.max(2.4, Math.min(3.6, 38 / n));

const READY: BodyPose = { spine: -0.03, head: -0.03, r: [0.05, 0, 0.05, -0.06], l: [0.05, 0, 0.05, -0.06] };
const BOW: BodyPose = { lean: 0.5, hip: -0.5, spine: 0.42, head: 0.1, r: [-0.45, 0, 0.05, -0.06], l: [-0.45, 0, 0.05, -0.06] };

/** はじめの1歩の間は wide、そのあと close へ寄る */
const stepIn = (wide: Shot, close: (u: number) => Shot) => (u: number, t: number): Shot => glide(wide, close(u))((t - STEP_SEC + 0.05) / 0.55);

export function buildFreshmenWorld(show: FreshmenShow): CeremonyWorld {
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xfff3dc, 2.6);
  sun.position.set(-22, 34, 30);
  scene.add(sun, new THREE.HemisphereLight(0xc4e2ff, 0x6a5a4c, 1.35), new THREE.AmbientLight(0xffffff, 0.55));
  const field = buildBaseballField(PRACTICE_STADIUMS.schoolGround);
  scene.add(buildSky(), field);
  // 真新しい練習着と、白い帽子
  const style = playerStyle(show.uniform);
  const fresh = createCast({ ...practiceWear(style), capColor: 0xfcfcfb, visorColor: 0xfcfcfb, undershirtColor: 0xfbfbfa }, scene);
  const team = createCast(practiceWear(style), scene);
  const rnd = seeded(`${show.seed}/freshmen`);
  const n = show.men.length;
  const GAP = Math.min(1.05, 13 / n);
  const men = show.men.map((m, i) => ({ ...m, rig: fresh.add(m.player, 0), x: C.x + (i - (n - 1) / 2) * GAP, wait: rnd() * 6 }));
  const elders = show.elders.map((player, i) => {
    const rig = team.add(player, 0);
    const x = C.x + (i - (show.elders.length - 1) / 2) * 1.05;
    rig.group.position.set(x, 0.02, C.z + 2.6 + (i % 2) * 0.5);
    rig.group.rotation.y = Math.PI;
    return { rig, wait: rnd() * 6 };
  });
  // 外野のフェンスの外に、桜の並木
  scene.add(createCherries(Array.from({ length: 11 }, (_, i) => ({ x: C.x - 27 + i * 5.4 + (rnd() - 0.5), z: -119.5 - (i % 2) * 2 + Math.abs(i - 5) * 0.55, h: 7.6 + rnd() * 1.8 })), show.seed));
  const petals = createPetals(170, { x: C.x, y: 0, z: C.z - 2, w: 20, h: 5, d: 12 }, show.seed);
  scene.add(petals.mesh);
  const girl = createGirl({ hat: false, skirt: '#23305a', top: '#ffffff', hair: '#2a2024', vest: false, manager: show.manager, mood: 'SMILE' });
  girl.group.position.set(C.x + (n / 2) * GAP + 2.2, 0.02, LINE + 0.6);
  girl.group.rotation.y = -0.9;
  scene.add(girl.group);

  let clock = 0;
  const line = (t: number, dt: number, except = -1) => {
    clock += dt;
    petals.tick(clock);
    girl.pose(null, 0.55, 0.0, 1.2, 0.7);
    men.forEach((m, i) => {
      if (i === except) return;
      m.rig.group.position.set(m.x, 0.02, LINE);
      m.rig.group.rotation.y = 0;
      pose(m.rig, { ...READY, head: -0.02 + 0.015 * Math.sin(t * 1.4 + m.wait) });
    });
    elders.forEach(({ rig, wait }) => pose(rig, { ...STAND, spine: 0.02 + 0.01 * Math.sin(t * 1.3 + wait) }));
  };
  const cuts: Cut[] = [
    artCut({ name: 'freshmen_sakura', y: [30, 60], zoom: [1.1, 1] }, { sec: 4.4, text: '4月。桜の道を抜けて、新しい仲間がやって来た。' }),
    {
      sec: 5, title: `${show.year}年度 新入部員`, sub: `${show.school}高校　${n}名`, sound: 'APPLAUSE', tick: line,
      cam: glide({ pos: [C.x - 8.5, 3.6, C.z + 6.6], look: [C.x, 1.5, LINE - 1], fov: 42 }, { pos: [C.x - 5.4, 2.4, C.z + 4.4], look: [C.x, 1.4, LINE - 1], fov: 40 }),
    },
  ];
  const sec = introSec(n);
  men.forEach((m, i) => {
    const side = [1, -1, 1, -1][i % 4];
    const near = i % 3 !== 1;
    const y = faceY(m.rig);
    const z = LINE + STEP_M;
    cuts.push({
      sec, who: `${m.player.name.family}`, text: `「<b>${m.name.replace(' ', '')}</b>です！　${m.role}です！<br>${m.word}」`, plate: { main: m.name, sub: m.about },
      tick: (t, dt) => {
        line(t, dt, i);
        // 左足から一歩前へ出て、右足をそろえ、最後に礼
        const b = ease((t - sec + 0.7) / 0.3);
        pose(m.rig, blend({ ...READY, head: -0.06 + 0.035 * Math.sin(t * 6.1 + m.wait) }, BOW, b));
        m.rig.group.rotation.y = 0;
        m.rig.group.position.set(m.x, 0.02, LINE + stepForward(m.rig, (t - 0.1) / STEP_SEC, STEP_M));
      },
      // 踏み出す足が見える引きの絵から、顔へ寄る
      cam: stepIn({ pos: [m.x + side * 1.5, 1.05, z + 3.5], look: [m.x + side * 0.1, 0.52, z - 0.2], fov: 42 }, near
        ? glide({ pos: [m.x + side * 0.8, y - 0.02, z + 2.3], look: [m.x, y - 0.3, z], fov: 34 }, { pos: [m.x + side * 0.6, y - 0.02, z + 2.05], look: [m.x, y - 0.27, z], fov: 32 })
        : glide({ pos: [m.x + side * 1.9, y + 0.05, z + 2.4], look: [m.x - side * 0.1, y - 0.33, z], fov: 35 }, { pos: [m.x + side * 1.6, y + 0.03, z + 2.2], look: [m.x - side * 0.08, y - 0.3, z], fov: 33 })),
    });
  });
  cuts.push({
    sec: 5.4, title: 'ようこそ、野球部へ', who: '新入生一同', text: '「<b>よろしくお願いします！！</b>」', sound: ['ONEGAI', 'APPLAUSE'],
    tick: (t, dt) => {
      line(t, dt);
      const b = ease((t - 0.9) / 0.35) * (1 - ease((t - 2.6) / 0.5));
      men.forEach((m) => pose(m.rig, blend(READY, BOW, b)));
      elders.forEach(({ rig, wait }) => { const k = Math.abs(Math.sin(t * 7 + wait * 0.3)); pose(rig, { head: 0.02, r: [-0.85, mix(0.05, -0.42, k), 0.02, -1.15], l: [-0.85, mix(0.05, -0.42, k), 0.02, -1.15] }); });
    },
    cam: glide({ pos: [C.x + 2.6, 1.9, C.z + 1.7], look: [C.x, 1.3, LINE], fov: 46 }, { pos: [C.x + 6.5, 4.2, C.z + 7.6], look: [C.x, 1.8, LINE - 1], fov: 44 }),
  });
  return {
    scene, cuts, exposure: 1.08,
    dispose() {
      fresh.dispose();
      team.dispose();
      girl.dispose();
      disposeObjectGroup(field);
      scene.remove(field);
      disposeScene(scene);
    },
  };
}
