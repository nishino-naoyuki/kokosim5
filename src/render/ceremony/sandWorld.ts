import * as THREE from 'three';
import type { ManagerParts } from '../../core/manager';
import type { Player, UniformDesign } from '../../core/types';
import { buildBaseballField, disposeObjectGroup } from '../match3d';
import { seeded } from '../meshKit';
import { STADIUMS } from '../stadium';
import { buildSky, setAttendance } from '../stadiumParts';
import { playerStyle } from '../uniformStyle';
import { createGirl, disposeScene, pose, STAND } from './actors';
import { arms, benchFront, createCast, createSandBag, gripOf, kneel } from './cast';
import { artCut, ease, glide, mix, type CeremonyWorld, type Cut } from './stage';

/** 甲子園で敗れたあと、ベンチの前で土を集める */
export interface SandShow {
  /** 使った言葉の数。見終えたら控える */
  said: Record<string, number>;
  /** マネージャーの顔と髪 */
  manager: ManagerParts;
  title: string;
  sub: string;
  uniform: UniformDesign;
  members: Player[];
  jersey: Record<string, number>;
  speakers: { player: Player; text: string; /** 最後の夏を終えた3年生 */ last: boolean }[];
  /** 3年生の夏が、ここで終わった */
  farewell: boolean;
  crowd?: number;
  seed: string;
}

/** 手ですくって袋へ入れる、1回の長さ（秒） */
const SCOOP_SEC = 3.4;
const SOIL = 0x3d3027;

export function buildSandWorld(show: SandShow): CeremonyWorld {
  const scene = new THREE.Scene();
  // 夕方の近い、低い日
  const sun = new THREE.DirectionalLight(0xffdfae, 2.7);
  sun.position.set(-34, 24, -16);
  scene.add(sun, new THREE.HemisphereLight(0xb4d4f4, 0x4a3f36, 1.15), new THREE.AmbientLight(0xffffff, 0.45));
  const field = buildBaseballField(STADIUMS.koshien);
  setAttendance(field, show.crowd);
  scene.add(buildSky(), field);
  const site = benchFront(STADIUMS.koshien, 5.6);
  scene.add(site.group);
  const cast = createCast(playerStyle(show.uniform), site.group);
  const rnd = seeded(`${show.seed}/sand`);

  // 話す3人は、手前の列の離れた所に置く
  const front = show.members.slice(0, Math.min(9, show.members.length));
  show.speakers.forEach(({ player }, i) => {
    if (front.includes(player)) front.splice(front.indexOf(player), 1);
    else front.pop();
    front.splice(Math.min(front.length, [4, 1, 7][i]), 0, player);
  });
  const back = show.members.filter((p) => !front.includes(p));
  const pile = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const soil = new THREE.MeshLambertMaterial({ color: SOIL });
  const row = front.map((player, i) => {
    const rig = cast.add(player, show.jersey[player.id] ?? 0, i % 3 !== 1 || show.speakers.some((s) => s.player === player));
    const [x, z] = [(i - (front.length - 1) / 2) * 1.02, (rnd() - 0.5) * 0.3];
    rig.group.position.set(x, 0.02, z);
    rig.group.rotation.y = (rnd() - 0.5) * 0.3;
    const bag = createSandBag();
    bag.position.set(x + 0.32, 0.02, z + 0.86);
    const heap = new THREE.Mesh(pile, soil);
    heap.position.set(x - 0.02, 0.015, z + 0.98);
    heap.scale.set(0.2, 0.05, 0.13);
    const clod = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 1), soil);
    clod.scale.set(1.3, 0.6, 1);
    site.group.add(bag, heap, clod);
    return { rig, player, x, z, clod, wait: rnd() * SCOOP_SEC, bag: new THREE.Vector3(x + 0.32, 0.26, z + 0.86) };
  });
  // 手からこぼれる土
  const grains = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.0065, 0), soil, row.length * 16);
  grains.frustumCulled = false;
  site.group.add(grains);
  const standing = back.map((player, i) => {
    const rig = cast.add(player, show.jersey[player.id] ?? 0);
    rig.group.position.set((i - (back.length - 1) / 2) * 0.95 + 0.4, 0.02, -1.5 - (i % 2) * 0.35);
    rig.group.rotation.y = (rnd() - 0.5) * 0.5;
    return { rig, wait: rnd() * 6 };
  });
  const girl = createGirl({ hat: false, skirt: '#23305a', top: '#ffffff', hair: '#2a2024', vest: false, manager: show.manager });
  girl.group.position.set((front.length / 2) * 1.02 + 0.5, 0.02, -0.2);
  girl.group.rotation.y = -0.5;
  const own = createSandBag();
  site.group.add(girl.group, own);

  const m4 = new THREE.Matrix4();
  /** 話している間は、両手に土をのせたまま顔を上げる */
  let speaker = -1;
  const tick = (t: number) => {
    row.forEach((m, i) => {
      if (i === speaker) {
        kneel(m.rig, 0.3, 0.12, { spine: 0.12, head: 0.16 - 0.2 * ease((t - 0.7) / 0.8) + 0.02 * Math.sin(t * 4.6), ...arms([-0.72, -0.45, 0.0, -0.95]) });
        m.rig.bones.spineBone.rotation.y = 0;
        m.clod.visible = true;
        m.clod.position.copy(site.group.worldToLocal(gripOf(m.rig))).y += 0.045;
        m.clod.scale.set(1.5, 0.7, 1.1);
        for (let k = 0; k < 16; k++) grains.setMatrixAt(i * 16 + k, m4.makeTranslation(0, -1, 0));
        return;
      }
      const u = ((t + m.wait) % SCOOP_SEC) / SCOOP_SEC;
      // 0〜.45 両手でかき寄せる、〜.62 すくい上げる、〜.85 袋へ入れる、〜1 戻る
      const lift = ease((u - 0.42) / 0.16) * (1 - ease((u - 0.88) / 0.12));
      const over = ease((u - 0.56) / 0.16) * (1 - ease((u - 0.88) / 0.12));
      const rake = u < 0.45 ? Math.sin((u / 0.45) * Math.PI * 4) : 0;
      kneel(m.rig, 0.42 - 0.12 * (1 - lift), mix(0.98, 0.6, lift) - 0.04 * rake, {
        spine: mix(0.42, 0.2, lift), head: mix(-0.12, 0.28, lift) + 0.03 * Math.sin(t * 1.7 + m.wait), turn: -0.22 * over,
        ...arms([mix(-1.0, -0.86, lift) - 0.12 * rake, mix(-0.12, -0.42, lift), mix(0.0, -0.05, lift) + 0.1 * Math.max(0, rake), mix(-0.32, -0.75, lift)]),
      });
      m.rig.bones.spineBone.rotation.y = 0.26 * over;
      const grip = site.group.worldToLocal(gripOf(m.rig));
      m.clod.visible = u > 0.42 && u < 0.84;
      const s = 1 - 0.75 * ease((u - 0.68) / 0.16);
      m.clod.position.copy(grip).y += 0.02;
      m.clod.scale.set(1.3 * s, 0.6 * s, s);
      for (let k = 0; k < 16; k++) {
        const f = (t * 2.2 + k / 16) % 1;
        const show = u > 0.6 && u < 0.86;
        m4.makeTranslation(grip.x + ((k * 7) % 5 - 2) * 0.012, show ? Math.max(0.03, grip.y - f * f * 0.45) : -1, grip.z + ((k * 3) % 5 - 2) * 0.012);
        grains.setMatrixAt(i * 16 + k, m4);
      }
    });
    grains.instanceMatrix.needsUpdate = true;
    standing.forEach(({ rig, wait }, i) => pose(rig, i % 3 === 0
      // 帽子のつばに手をやって、うつむく
      ? { spine: 0.14, head: 0.42, r: [-1.2, -0.5, 0.12, -2.05], l: [0.05, 0, 0.1, -0.12] }
      : { ...STAND, spine: 0.08 + 0.015 * Math.sin(t * 2.4 + wait), head: 0.34 + 0.05 * Math.sin(t * 0.9 + wait) }));
    girl.pose(null, 0.5, -0.05, 1.25, 0.5);
    own.position.set(girl.group.position.x - 0.12, 0.86, girl.group.position.z + 0.24);
  };

  const { shot } = site;
  const cuts: Cut[] = [
    { sec: 6, title: show.title, sub: show.sub, sound: 'APPLAUSE', tick, cam: glide(shot([-4.6, 2.5, 7.8], [0.4, 0.9, -0.6], 40), shot([-2.4, 1.7, 6.2], [0.3, 0.8, -0.6], 38)) },
    { sec: 4.6, text: 'スタンドから、いつまでも拍手が続いていた。', sound: 'APPLAUSE', tick, cam: glide(shot([5.4, 0.42, 1.6], [-1.5, 0.55, 0.2], 34), shot([4.6, 0.38, 1.9], [-1.5, 0.52, 0.2], 34)) },
    artCut({ name: 'sand_hands', y: [70, 45], zoom: [1, 1.1] }, { sec: 4.4, text: '両手ですくった土は、思っていたより、重かった。' }),
  ];
  for (const { player, text } of show.speakers) {
    const m = row.find((x) => x.player === player)!;
    const side = m.x > 1 ? -1 : 1;
    cuts.push({
      sec: 5.2, who: player.name.family, text, plate: { main: `${player.name.family} ${player.name.given}`, sub: `${player.grade}年` }, enter: () => { speaker = row.indexOf(m); }, tick,
      cam: glide(shot([m.x + side * 0.5, 0.95, m.z + 2.7], [m.x, 0.86, m.z], 33), shot([m.x + side * 0.4, 0.9, m.z + 2.35], [m.x, 0.9, m.z], 31)),
    });
  }
  cuts.push(
    { sec: 6, text: show.farewell ? '3年生の夏が、終わった。' : '必ず、ここへ戻ってくる。', sound: 'APPLAUSE', enter: () => { speaker = -1; }, tick, cam: glide(shot([0.5, 2.0, -3.6], [0.3, 0.7, 3], 44), shot([0.4, 2.9, -4.2], [0, 1.7, 14], 48)) },
    artCut({ name: 'sand_bag', y: [60, 40], zoom: [1.1, 1] }, { sec: 5, text: show.farewell ? 'ありがとう、甲陽園。' : 'この土は、まだ家には飾らない。' }),
  );
  return {
    scene, cuts, exposure: 1.08,
    dispose() {
      cast.dispose();
      girl.dispose();
      disposeObjectGroup(field);
      scene.remove(field);
      disposeScene(scene);
    },
  };
}
