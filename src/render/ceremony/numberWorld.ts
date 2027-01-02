import * as THREE from 'three';
import type { CoachParts } from '../../core/coach';
import type { ManagerParts } from '../../core/manager';
import type { Player, UniformDesign } from '../../core/types';
import { coachFace } from '../playerHead';
import { createFielderAssetPool, type AnimatedFielder3D } from '../fielderRig';
import { catchHand, throwHand } from '../practiceItems';
import { buildBaseballField, disposeObjectGroup } from '../match3d';
import { Mesher, seeded } from '../meshKit';
import { PRACTICE_STADIUMS } from '../stadium';
import { buildSky } from '../stadiumParts';
import { playerStyle } from '../uniformStyle';
import { createGirl, createNumberCloth, disposeScene, HOLD_OUT, pose, receivePose, STAND } from './actors';
import { faceY } from './cast';
import { createSingFace, speaking } from './singFace';
import { artCut, ease, glide, mix, type CeremonyWorld, type Cut } from './stage';

/** 背番号を渡す場面。members は背番号の順 */
export interface NumberShow {
  /** マネージャーの顔と髪 */
  manager: ManagerParts;
  school: string;
  uniform: UniformDesign;
  members: { player: Player; number: number; role: string }[];
  /** ベンチに入れなかった3年生 */
  left: Player[];
  coach: string;
  /** 監督の顔 */
  coachFace: CoachParts;
  /** 使った言葉の数。見終えたら控える */
  said: Record<string, number>;
  words: { /** 発表の前 */ open: string; /** 入れなかった3年生へ */ left?: string; /** 仲間から */ promise?: string };
  seed: string;
}

const C = { x: 13, z: 1.5 };
/** 半円に並ぶ部員の i 番目の場所。監督のほうを向く */
function spot(i: number, n: number): { x: number; z: number; yaw: number } {
  const row = i < Math.ceil(n * 0.55) ? 0 : 1;
  const inRow = row ? n - Math.ceil(n * 0.55) : Math.ceil(n * 0.55);
  const k = row ? i - Math.ceil(n * 0.55) : i;
  const a = -1.02 + (2.04 * k) / Math.max(1, inRow - 1);
  const r = row ? 6.7 : 5.6;
  return { x: C.x + Math.sin(a) * r, z: C.z - Math.cos(a) * r, yaw: -a };
}

export function buildNumberWorld(show: NumberShow): CeremonyWorld {
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xffd9a0, 2.6);
  sun.position.set(-30, 22, 24);
  scene.add(sun, new THREE.HemisphereLight(0xffd6a8, 0x4a3f36, 1.3), new THREE.AmbientLight(0xffffff, 0.5));
  // 夕方の空
  const sky = buildSky();
  (sky.material as THREE.MeshBasicMaterial).color = new THREE.Color(0xffe4cc);
  const field = buildBaseballField(PRACTICE_STADIUMS.schoolGround);
  scene.add(sky, field);

  // 練習着：白い上下に、学校の帽子
  const style = playerStyle(show.uniform);
  const practice = createFielderAssetPool({ ...style, shirtColor: 0xfbfbfa, pantsColor: 0xfbfbfa, accentColor: 0xfbfbfa, uniformPattern: 'NORMAL' });
  const staffWear = createFielderAssetPool({ ...style, shirtColor: style.capColor, undershirtColor: style.capColor, pantsColor: 0xe9ebef, uniformPattern: 'NORMAL' });
  const rnd = seeded(`${show.seed}/number`);
  const men: { rig: AnimatedFielder3D; at: ReturnType<typeof spot>; cloth: THREE.Mesh; wait: number }[] = [];
  const all = [...show.members.map((m) => m.player), ...show.left];
  // 並ぶ順は背番号と関係なく、まざっている
  const order = all.map((_, i) => i).sort((a, b) => ((a * 7919) % 31) - ((b * 7919) % 31));
  all.forEach((p, i) => {
    const rig = practice.createFielder('BENCH', 0, p);
    for (const hand of [rig.bones.lElbowBone.children[2]]) hand.children[0].visible = false;
    rig.bones.lElbowBone.children[2].add(rig.bones.rElbowBone.children[2].children[0].clone());
    const at = spot(order.indexOf(i), all.length);
    const cloth = createNumberCloth(show.members[i]?.number ?? 0);
    cloth.visible = false;
    scene.add(rig.group, cloth);
    men.push({ rig, at, cloth, wait: rnd() * 6 });
  });
  const coach = staffWear.createFielder('BENCH', 0, coachFace(show.coachFace));
  coach.bones.lElbowBone.children[2].children[0].visible = false;
  coach.bones.lElbowBone.children[2].add(coach.bones.rElbowBone.children[2].children[0].clone());
  coach.group.position.set(C.x, 0.02, C.z);
  coach.group.rotation.y = Math.PI;
  scene.add(coach.group);
  const girl = createGirl({ hat: false, skirt: '#23305a', top: '#ffffff', hair: '#2a2024', vest: false, manager: show.manager, mood: 'SMILE' });
  girl.group.position.set(C.x + 1.15, 0.02, C.z + 0.25);
  girl.group.rotation.y = Math.PI + 0.25;
  scene.add(girl.group);
  // 番号の布を入れた箱と、長机
  const props = new Mesher();
  props.box([C.x + 1.5, 0.02, C.z - 0.35], 1.3, 0.72, 0.5, 0.25, 0x9a9fa8);
  props.box([C.x + 1.5, 0.74, C.z - 0.35], 1.36, 0.04, 0.56, 0.25, 0xe5e0d2);
  props.box([C.x + 1.4, 0.78, C.z - 0.35], 0.5, 0.14, 0.36, 0.25, 0xfafafa);
  scene.add(props.build());

  const front = { x: C.x, z: C.z - 1.12 };
  const taken = new Set<number>();
  /** 並んでいる部員。受け取った人は、布を胸の前に持つ */
  const line = (t: number, dt: number, except = -1) => men.forEach((m, i) => {
    if (i === except) return;
    m.rig.group.position.set(m.at.x, 0.02, m.at.z);
    m.rig.group.rotation.y = m.at.yaw;
    if (taken.has(i)) hold(i, 1);
    else {
      m.cloth.visible = false;
      m.rig.setMotion({ mode: 'BOW', actionP: 0.02 + 0.015 * Math.sin(t * 1.4 + m.wait), dtSec: dt });
    }
  });
  const hold = (i: number, k: number) => {
    const m = men[i];
    pose(m.rig, { head: 0.12, r: [-0.62 * k, -0.42, 0.02, -1.15 * k], l: [-0.62 * k, -0.42, 0.02, -1.15 * k] });
    hang(i, gripOf(m.rig), m.rig.group.rotation.y, 0);
  };
  /** 両手の真ん中 */
  const gripOf = (f: AnimatedFielder3D): THREE.Vector3 => {
    f.group.updateWorldMatrix(true, true);
    return throwHand(f.bones).getWorldPosition(new THREE.Vector3()).add(catchHand(f.bones).getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
  };
  /** 布の上の端を手に持って、垂らす */
  const hang = (i: number, at: THREE.Vector3, yaw: number, tilt: number) => {
    const { cloth } = men[i];
    cloth.visible = true;
    cloth.position.copy(at);
    cloth.rotation.set(0, yaw, 0);
    cloth.rotateX(-tilt);
    cloth.translateY(-0.13);
    cloth.translateZ(0.045);
  };
  pose(coach, STAND);
  const coachY = faceY(coach);
  const face = createSingFace(coach, coachFace(show.coachFace), false);
  const coachIdle = () => { face.mouth(false); pose(coach, { ...STAND, spine: 0.03 }); girl.pose(null, 0.55, 0.05, 1.1); };

  /** 監督の前で受け取って礼をする。t は前に立ってからの秒 */
  const receive = (i: number, t: number) => {
    face.mouth(false);
    const m = men[i];
    m.rig.group.position.set(front.x, 0.02, front.z);
    m.rig.group.rotation.y = 0;
    const give = ease(t / 0.5);
    const bow = ease((t - 1.2) / 0.4) * (1 - ease((t - 2.0) / 0.45));
    const k = ease((t - 0.25) / 0.5);
    pose(m.rig, receivePose(k, bow));
    const back = ease((t - 0.95) / 0.35);
    pose(coach, { ...HOLD_OUT, r: [mix(0.02, -1.18, give * (1 - back)), 0.3, -0.02, -0.38], l: [mix(0.02, -1.18, give * (1 - back)), 0.3, -0.02, -0.38] });
    // 布は、はじめ監督の手、受け取ると選手の手に移る
    hang(i, gripOf(coach).lerp(gripOf(m.rig), ease((t - 0.65) / 0.3)), 0, 0.35 + 0.35 * bow);
  };

  const name = (p: Player) => `${p.name.family} ${p.name.given}`;
  const cuts: Cut[] = [
    artCut({ name: 'number_table', y: [15, 100], zoom: [1, 1.05] }, { sec: 5, text: '夏の大会を前に、真新しい背番号が用意されました。' }),
    {
      sec: 6, loop: 'cicada', title: '背番号発表', sub: `${show.school}高校　夏の大会`,
      enter: () => taken.clear(),
      tick: (t, dt) => { line(t, dt); coachIdle(); },
      cam: glide({ pos: [C.x + 9.5, 4.6, C.z + 9], look: [C.x, 0.9, C.z - 3], fov: 40 }, { pos: [C.x + 5.5, 3.0, C.z + 6.5], look: [C.x, 1.0, C.z - 3], fov: 40 }),
    },
    {
      sec: 6, who: show.coach, text: `「${show.words.open}」`,
      tick: (t, dt) => { line(t, dt); coachIdle(); pose(coach, { ...STAND, spine: 0.03, head: 0.03 * Math.sin(t * 4.7), turn: 0.1 * Math.sin(t * 0.8) }); face.mouth(speaking(t, 3.4)); },
      cam: glide({ pos: [C.x - 1.6, 1.55, C.z - 4.4], look: [C.x + 0.3, 1.35, C.z], fov: 32 }, { pos: [C.x - 0.55, coachY, C.z - 2.0], look: [C.x + 0.06, coachY - 0.14, C.z], fov: 26 }),
    },
  ];
  show.members.forEach(({ player: p, number, role }, i) => {
    // 1番と最後の1人は、列から走って受け取る所まで見せる。ほかの部員は手渡しの場面だけ
    const full = number === 1 || i === show.members.length - 1;
    const plate = { main: `${number}　${name(p)}`, sub: `${p.grade}年　${role}` };
    if (full) {
      const from = men[i].at;
      cuts.push({
        sec: 3, who: show.coach, text: `「背番号<b>${number}</b>、${name(p)}！」`,
        tick: (t, dt) => {
          line(t, dt, i);
          coachIdle();
          face.mouth(speaking(t, 1.1));
          const m = men[i];
          const w = ease((t - 0.9) / 1.9);
          m.rig.group.position.set(mix(from.x, front.x, w), 0.02, mix(from.z, front.z, w));
          m.rig.group.rotation.y = w > 0.02 && w < 0.97 ? Math.atan2(front.x - from.x, front.z - from.z) : w < 0.5 ? from.yaw : 0;
          m.rig.setMotion(t > 0.9 && w < 0.995 ? { mode: 'SPRINT', speedMps: 3.1 * Math.sin(Math.PI * Math.min(0.98, Math.max(0.12, w))), dtSec: dt } : { mode: 'BOW', actionP: 0, dtSec: dt });
        },
        cam: glide({ pos: [C.x + 2.6, 2.0, C.z + 1.9], look: [mix(C.x, from.x, 0.6), 1.05, C.z - 3.6], fov: 40 }, { pos: [C.x + 2.2, 1.8, C.z + 1.2], look: [front.x, 1.15, front.z - 0.4], fov: 38 }),
      });
    }
    const side = i % 2 ? -1 : 1;
    const close = i % 3 === 2;
    // ときどき、受け取る部員の肩ごしに、渡す監督の顔を見せる
    const over = !full && i % 6 === 4;
    const sec = full ? 4.6 : number < 10 ? 2.9 : 2.4;
    cuts.push({
      sec, plate, ...(full ? { text: '「はいっ！」', who: p.name.family } : {}), sound: full ? ['HAI', 'APPLAUSE'] : undefined,
      tick: (t, dt) => {
        line(t, dt, i);
        receive(i, full ? t : t + 0.35);
        if (t > sec - 0.3) taken.add(i);
      },
      cam: over
        ? glide({ pos: [front.x - 0.62, coachY + 0.1, front.z - 1.15], look: [C.x + 0.05, coachY - 0.16, C.z], fov: 33 }, { pos: [front.x - 0.54, coachY + 0.08, front.z - 1.0], look: [C.x + 0.04, coachY - 0.15, C.z], fov: 31 })
        : close
        ? glide({ pos: [front.x + side * 1.15, 1.6, C.z + 0.5], look: [front.x, 1.26, front.z + 0.15], fov: 35 }, { pos: [front.x + side * 1.05, 1.58, C.z + 0.4], look: [front.x, 1.29, front.z + 0.1], fov: 32 })
        : glide({ pos: [front.x + side * 2.3, 1.5, C.z + 0.1], look: [C.x, 1.22, C.z - 0.6], fov: 36 }, { pos: [front.x + side * 2.0, 1.45, C.z + 0.35], look: [front.x, 1.25, front.z + 0.2], fov: 33 }),
    });
  });
  if (show.left.length) {
    cuts.push({
      sec: 7, who: show.coach, text: `「${show.left.map((p) => p.name.family).join('、')}。${show.words.left}」`,
      enter: () => show.members.forEach((_, i) => taken.add(i)),
      tick: (t, dt) => {
        line(t, dt);
        coachIdle();
        show.left.forEach((_, k) => men[show.members.length + k].rig.setMotion({ mode: 'BOW', actionP: ease((t - 3.4) / 0.8) * (1 - ease((t - 5.4) / 0.8)), dtSec: dt }));
      },
      cam: (u) => {
        const m = men[show.members.length].at;
        return { pos: [mix(C.x, m.x, 0.34) + 0.5 * u, 1.6, mix(C.z, m.z, 0.34)], look: [m.x, 1.3, m.z], fov: 38 - 4 * u };
      },
    }, artCut({ name: 'bench_out', y: [100, 60], zoom: [1.12, 1] }, { sec: 5.4, text: `「${show.words.promise}」` }));
  }
  cuts.push({
    sec: 7, title: `この${show.members.length}人で、夏へ`, sub: `目指せ、甲陽園`, sound: 'CHEER',
    enter: () => show.members.forEach((_, i) => taken.add(i)),
    tick: (t, dt) => { line(t, dt); coachIdle(); },
    cam: glide({ pos: [C.x - 2, 1.5, C.z - 0.6], look: [C.x + 1, 1.2, C.z - 6], fov: 46 }, { pos: [C.x + 1.4, 3.4, C.z + 3.6], look: [C.x, 1.0, C.z - 5.5], fov: 48 }),
  }, artCut({ name: 'number_sewing', y: [70, 55], zoom: [1, 1.12] }, { sec: 5.6, text: 'その夜。もらった背番号を、一針ずつ縫い付けて――。' }));
  return {
    scene, cuts, exposure: 1.05,
    dispose() {
      face.dispose();
      practice.dispose();
      staffWear.dispose();
      girl.dispose();
      disposeObjectGroup(field);
      scene.remove(field);
      disposeScene(scene);
    },
  };
}
