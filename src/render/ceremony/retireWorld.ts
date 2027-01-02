import * as THREE from 'three';
import type { CoachParts } from '../../core/coach';
import type { ManagerParts } from '../../core/manager';
import type { Player, UniformDesign } from '../../core/types';
import { createAnimeCelMaterial, createCelMesh } from '../celStyle';
import { coachFace } from '../playerHead';
import { createFielderAssetPool } from '../fielderRig';
import { buildBaseballField, disposeObjectGroup } from '../match3d';
import { seeded } from '../meshKit';
import { buildBallFence, type BodyPose } from '../practiceItems';
import { PRACTICE_STADIUMS } from '../stadium';
import { buildSky } from '../stadiumParts';
import { playerStyle } from '../uniformStyle';
import { createGirl, disposeScene, dressShirt, pose, SCHOOL_SHIRT, STAND } from './actors';
import { arms, blend, createCast, createHandMic, faceY, mouthOf, gripOf, practiceWear } from './cast';
import { createSingFace, speaking } from './singFace';
import { artCut, ease, glide, mix, type CeremonyWorld, type Cut } from './stage';

/** 最後の夏を終えた3年生の引退式。学校のグラウンドで、後輩が見送る */
export interface RetireShow {
  school: string;
  year: number;
  /** 最後の夏の結果 */
  summer: string;
  uniform: UniformDesign;
  coach: string;
  /** 監督の顔 */
  coachFace: CoachParts;
  /** 使った言葉の数。見終えたら控える */
  said: Record<string, number>;
  /** 監督が3年生へ話す言葉 */
  coachWords: string;
  /** 主将が最後 */
  seniors: { player: Player; name: string; record: string; leader: boolean }[];
  /** leaving … 3年生のマネージャーが、いっしょに引退するときの言葉。引退しなければ null。look は顔と髪 */
  manager: { name: string; family: string; look: ManagerParts; leaving: string | null };
  juniors: Player[];
  junior: { player: Player; text: string } | null;
  speech: string;
  /** 8月いっぱいは、練習に残って後輩を手伝う */
  stay: boolean;
  seed: string;
}

/** ベンチも盛り土もない、二塁の手前 */
const C = { x: 0, z: -29 };
const BOW = (k: number): BodyPose => ({ lean: 0.42 * k, hip: -0.42 * k, spine: 0.4 * k, head: 0.12 * k, r: [-0.4 * k, 0, 0.08, -0.1], l: [-0.4 * k, 0, 0.08, -0.1] });

/** 小さな花束。茎は -Y、花は +Y */
function createBouquet(): THREE.Group {
  const g = new THREE.Group();
  const wrap = new THREE.ConeGeometry(0.1, 0.26, 14, 1, true);
  wrap.rotateX(Math.PI);
  g.add(createCelMesh(wrap, createAnimeCelMaterial({ color: '#fdf3e2' })));
  const put = (r: number, color: string, x: number, y: number, z: number) => {
    const m = createCelMesh(new THREE.SphereGeometry(r, 10, 8), createAnimeCelMaterial({ color }));
    m.position.set(x, y, z);
    g.add(m);
  };
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    put(0.036, i % 2 ? '#ffffff' : '#f7b52c', Math.cos(a) * 0.062, 0.145, Math.sin(a) * 0.062);
  }
  put(0.042, '#f7b52c', 0, 0.165, 0);
  for (let i = 0; i < 5; i++) put(0.026, '#4d8a4a', Math.cos(i * 1.26 + 0.5) * 0.092, 0.118, Math.sin(i * 1.26 + 0.5) * 0.092);
  return g;
}

export function buildRetireWorld(show: RetireShow): CeremonyWorld {
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xffcf94, 2.6);
  sun.position.set(-30, 18, 26);
  scene.add(sun, new THREE.HemisphereLight(0xffd6a8, 0x4a3f36, 1.3), new THREE.AmbientLight(0xffffff, 0.5));
  const sky = buildSky();
  (sky.material as THREE.MeshBasicMaterial).color = new THREE.Color(0xffd9b8);
  const field = buildBaseballField(PRACTICE_STADIUMS.schoolGround);
  scene.add(sky, field);
  const style = playerStyle(show.uniform);
  const shirts = createCast(SCHOOL_SHIRT, scene);
  const practice = createCast(practiceWear(style), scene);
  const staffWear = createFielderAssetPool({ ...style, shirtColor: style.capColor, undershirtColor: style.capColor, pantsColor: 0xe9ebef, uniformPattern: 'NORMAL' });
  const rnd = seeded(`${show.seed}/retire`);

  // 3年生：防球ネットの前に、横一列
  const n = show.seniors.length;
  const GAP = Math.min(0.95, 11 / n);
  const LINE = C.z - 3.4;
  // 主将は、列の真ん中に立つ
  const order = [...show.seniors.slice(0, -1)];
  order.splice(Math.floor(n / 2), 0, show.seniors[n - 1]);
  const old = order.map((s, i) => {
    const rig = shirts.add(s.player, 0, true);
    dressShirt(rig);
    const x = C.x + (i - (n - 1) / 2) * GAP;
    const flower = createBouquet();
    flower.visible = false;
    scene.add(flower);
    return { ...s, rig, x, flower, wait: rnd() * 6 };
  });
  const net = buildBallFence(C.x - 9, C.x + 9, 3.6);
  net.position.z = LINE - 2.2;
  scene.add(net);
  const mic = createHandMic();
  mic.hide();
  scene.add(mic.group);
  // 後輩：向かい合って2列
  const M = Math.min(show.juniors.length, 20);
  const young = show.juniors.slice(0, M);
  if (show.junior && !young.includes(show.junior.player)) young[0] = show.junior.player;
  const rows = Math.ceil(M / 2);
  const kids = young.map((player, i) => {
    const rig = practice.add(player, 0);
    const [x, z] = [C.x + ((i % rows) - (rows - 1) / 2) * 1.0 + (i >= rows ? 0.4 : 0), C.z + 1.0 + (i >= rows ? 1.0 : 0)];
    rig.group.position.set(x, 0.02, z);
    rig.group.rotation.y = Math.PI;
    return { rig, player, x, z, wait: rnd() * 6 };
  });
  const coach = staffWear.createFielder('BENCH', 0, coachFace(show.coachFace));
  coach.bones.lElbowBone.children[2].children[0].visible = false;
  coach.bones.lElbowBone.children[2].add(coach.bones.rElbowBone.children[2].children[0].clone());
  // 監督とマネージャーは、列の左の端の先に立つ
  const K = { x: C.x - ((n - 1) / 2) * GAP - 2.3, z: C.z - 1.5 };
  coach.group.position.set(K.x, 0.02, K.z);
  coach.group.rotation.y = Math.PI - 0.9;
  const { leaving } = show.manager;
  const girl = createGirl({ hat: false, skirt: '#23305a', top: '#ffffff', hair: '#2a2024', vest: false, manager: show.manager.look, mood: 'SMILE', ...(leaving ? { praying: true, awake: true, ribbon: '#2b3f68' } : {}) });
  // 引退する3年生のマネージャーは、選手と同じ列の左の端に並ぶ
  const G = leaving ? { x: C.x - ((n + 1) / 2) * GAP, z: LINE, turn: 0 } : { x: K.x - 0.75, z: K.z - 0.5, turn: Math.PI - 0.9 };
  girl.group.position.set(G.x, 0.02, G.z);
  girl.group.rotation.y = G.turn;
  const gift = createBouquet();
  gift.visible = false;
  scene.add(gift);
  scene.add(coach.group, girl.group);

  const seniorsAt = (t: number, except = -1) => old.forEach((m, i) => {
    m.rig.group.position.set(m.x, 0.02, LINE);
    m.rig.group.rotation.y = 0;
    if (i !== except) pose(m.rig, { ...STAND, head: 0.02 + 0.02 * Math.sin(t * 1.3 + m.wait) });
  });
  const juniorsAt = (t: number, clap = false) => kids.forEach((m) => {
    m.rig.group.position.set(m.x, 0.02, m.z);
    m.rig.group.rotation.y = Math.PI;
    const k = Math.abs(Math.sin(t * 7 + m.wait * 0.3));
    pose(m.rig, clap ? { head: 0.02, ...arms([-0.85, mix(0.05, -0.42, k), 0.02, -1.15]) } : { ...STAND, head: 0.02 + 0.02 * Math.sin(t * 1.1 + m.wait) });
  });
  pose(coach, STAND);
  const coachY = faceY(coach);
  const face = createSingFace(coach, coachFace(show.coachFace), false);
  const staff = (t: number, talking = false) => {
    face.mouth(talking && speaking(t, 5.2));
    pose(coach, talking ? { spine: 0.03 + 0.02 * Math.sin(t * 2), head: 0.05 * Math.sin(t * 4.3), r: [-0.5 - 0.12 * Math.sin(t * 1.7), 0.1, 0.12, -0.9], l: [0.02, 0, 0.09, -0.1] } : { ...STAND, spine: 0.03 });
    if (leaving) girl.pray(Math.sin(t * 0.9) * 0.4, 0);
    // 体の前で、そっと手を重ねる
    else girl.pose(null, 0.33, -0.3, 0.3);
  };
  /** マネージャーが胸の前に持つ花束 */
  const giftAt = () => {
    gift.position.set(girl.group.position.x - 0.03, 1.24, girl.group.position.z + 0.34);
    gift.rotation.set(0.34, 0, 0.2);
  };
  const flowers = (k: number) => {
    gift.visible = k > 0 && !!leaving;
    giftAt();
    old.forEach((m) => {
      m.flower.visible = k > 0;
      if (!k) return;
      pose(m.rig, { head: 0.1, ...arms([-0.72, -0.4, 0.0, -1.1]) });
      m.flower.position.copy(gripOf(m.rig)).y += 0.09;
      m.flower.rotation.set(0.28, 0, 0);
    });
  };

  const chief = old.findIndex((m) => m.leader);
  const lead = old[chief];
  const cuts: Cut[] = [
    {
      sec: 6, title: '3年生 引退式', sub: `${show.school}高校　${show.year}年 夏`,
      enter: () => flowers(0), tick: (t) => { seniorsAt(t); juniorsAt(t); staff(t); },
      cam: glide({ pos: [C.x + 8.6, 3.8, C.z + 7.2], look: [C.x, 1.0, C.z - 2.4], fov: 40 }, { pos: [C.x + 5.6, 2.8, C.z + 5.8], look: [C.x, 1.05, C.z - 2.6], fov: 38 }),
    },
    {
      sec: 6.2, who: show.coach, text: `「${show.summer ? `${show.summer}。` : ''}${show.coachWords}」`,
      tick: (t) => { seniorsAt(t); juniorsAt(t); staff(t, true); },
      cam: glide({ pos: [K.x + 2.5, 1.65, LINE + 0.4], look: [K.x - 0.1, 1.3, K.z], fov: 34 }, { pos: [K.x + 1.45, coachY + 0.03, K.z - 1.0], look: [K.x - 0.02, coachY - 0.13, K.z], fov: 27 }),
    },
  ];
  // 1人ずつ、名前と3年間の記録。人数が多いほど短くして、全体を長くしない
  const each = Math.max(1.5, Math.min(2.9, 26 / n));
  old.forEach((m, i) => {
    if (i === chief) return;
    const side = i % 2 ? -1 : 1;
    const y = faceY(m.rig);
    cuts.push({
      sec: each, plate: { main: m.name, sub: m.record }, sound: i % 4 === 0 ? 'APPLAUSE' : undefined,
      tick: (t) => { seniorsAt(t, i); juniorsAt(t, true); staff(t); pose(m.rig, blend(STAND, BOW(1), ease((t - 0.25) / 0.35) * (1 - ease((t - 1.05) / 0.4)))); },
      cam: glide({ pos: [m.x + side * 0.6, y, LINE + 2.5], look: [m.x, y - 0.2, LINE], fov: 29 }, { pos: [m.x + side * 0.4, y, LINE + 2.35], look: [m.x, y - 0.18, LINE], fov: 27 }),
    });
  });
  const speak = (t: number) => {
    seniorsAt(t, chief);
    juniorsAt(t);
    staff(t);
    lead.rig.group.position.z = LINE + 0.9;
    pose(lead.rig, { spine: 0.02 + 0.01 * Math.sin(t * 2), head: 0.03 + 0.03 * Math.sin(t * 4.7), l: [0.02, 0, 0.09, -0.1] });
    // 口の少し下から、柄を手前の右下へ倒して持つ
    mic.hold(lead.rig, mouthOf(lead.rig, 0.055).add(new THREE.Vector3(-0.012, -0.062, 0)), new THREE.Vector3(0.3, 0.72, -0.62));
  };
  cuts.push({
    sec: 7.6, who: `${lead.player.name.family}主将`, text: show.speech, plate: { main: lead.name, sub: `主将　${lead.record}` }, tick: speak,
    cam: glide({ pos: [lead.x + 1.25, 1.52, LINE + 3.5], look: [lead.x, 1.24, LINE + 0.8], fov: 35 }, { pos: [lead.x + 0.8, 1.5, LINE + 2.9], look: [lead.x, 1.28, LINE + 0.8], fov: 32 }),
  });
  if (leaving) {
    cuts.push({
      sec: 6.4, who: `マネージャー ${show.manager.family}`, text: leaving, plate: { main: show.manager.name, sub: 'マネージャー　3年間、チームを支えた' },
      enter: () => { mic.hide(); }, sound: 'APPLAUSE',
      tick: (t) => { seniorsAt(t); juniorsAt(t); staff(t); },
      cam: glide({ pos: [G.x + 0.75, 1.5, LINE + 2.6], look: [G.x, 1.22, LINE], fov: 33 }, { pos: [G.x + 0.45, 1.48, LINE + 2.2], look: [G.x, 1.27, LINE], fov: 31 }),
    });
  }
  if (kids.length) {
    // 後輩が前へ出て、花を渡す
    const giver = (i: number) => kids[i % kids.length];
    cuts.push({
      sec: 4.2, text: '後輩たちから、花が贈られました。', sound: 'APPLAUSE',
      enter: () => { mic.hide(); },
      tick: (t) => {
        seniorsAt(t);
        juniorsAt(t, true);
        staff(t);
        flowers(1);
        const w = ease((t - 1.2) / 1.0);
        old.slice(0, kids.length).forEach((m, i) => {
          const g = giver(i);
          g.rig.group.position.set(m.x, 0.02, mix(LINE + 0.92, LINE + 1.5, w));
          pose(g.rig, blend({ head: 0.08, ...arms([-1.05, -0.25, 0.0, -0.45]) }, BOW(0.8), w));
          if (w < 0.15) m.flower.position.lerp(gripOf(g.rig), 0.5 * (1 - w / 0.15));
        });
      },
      cam: glide({ pos: [C.x + GAP * n * 0.5 + 1.6, 1.5, LINE + 1.7], look: [C.x - 0.6, 1.05, LINE + 0.4], fov: 36 }, { pos: [C.x + GAP * n * 0.5 + 0.9, 1.5, LINE + 1.9], look: [C.x - 0.6, 1.1, LINE + 0.4], fov: 35 }),
    }, artCut({ name: 'retire_flowers', y: [45, 35], zoom: [1, 1.08] }, { sec: 4, text: '言葉より先に、涙がこぼれた。' }));
  }
  if (show.junior) {
    const j = kids.find((k) => k.player === show.junior!.player)!;
    cuts.push({
      sec: 4.8, who: `${j.player.name.family}（${j.player.grade}年）`, text: show.junior.text, enter: () => { mic.hide(); },
      tick: (t) => { seniorsAt(t); flowers(1); juniorsAt(t); staff(t); pose(j.rig, { ...STAND, spine: -0.02, head: -0.04 + 0.03 * Math.sin(t * 5) }); },
      cam: glide({ pos: [j.x - 0.75, faceY(j.rig), j.z - 2.6], look: [j.x, faceY(j.rig) - 0.22, j.z], fov: 33 }, { pos: [j.x - 0.55, faceY(j.rig), j.z - 2.35], look: [j.x, faceY(j.rig) - 0.2, j.z], fov: 32 }),
    });
  }
  if (kids.length) {
    // 花道：後輩が両側に並び、その間を3年生が歩いて帰る
    cuts.push({
      sec: 7, text: show.stay ? '3年生は、8月の終わりまで練習に残り、後輩を手伝います。' : '3年生が、グラウンドを後にします。', sound: 'APPLAUSE',
      enter: () => { mic.hide(); coach.group.visible = false; girl.group.visible = gift.visible = !!leaving; },
      tick: (t, dt) => {
        kids.forEach((m, i) => {
          const side = i % 2 ? 1 : -1;
          m.rig.group.position.set(C.x + side * 1.35, 0.02, C.z + 1.5 - Math.floor(i / 2) * 1.05);
          m.rig.group.rotation.y = -side * Math.PI / 2;
          const k = Math.abs(Math.sin(t * 7 + m.wait * 0.3));
          pose(m.rig, { head: 0.02, ...arms([-0.85, mix(0.05, -0.42, k), 0.02, -1.15]) });
        });
        // マネージャーは、主将のすぐ後ろを歩く
        if (leaving) {
          girl.group.position.set(C.x - 0.16, 0.02, C.z - 6.6 + 1.15 * t);
          girl.pose(t * 0.95, 0);
          girl.pray(0, 0);
          giftAt();
        }
        old.forEach((m, i) => {
          const at = i === chief ? 0 : (i < chief ? i + 1 : i) + (leaving ? 1 : 0);
          m.rig.group.position.set(C.x + (i % 2 ? 0.16 : -0.16), 0.02, C.z - 5.6 - at + 1.15 * t);
          m.rig.group.rotation.y = 0;
          m.rig.setMotion({ mode: 'SPRINT', speedMps: 1.15, dtSec: dt });
          const b = m.rig.bones;
          for (const [s, e] of [[b.rShoulderBone, b.rElbowBone], [b.lShoulderBone, b.lElbowBone]] as const) { s.rotation.set(-0.72, s === b.rShoulderBone ? -0.4 : 0.4, 0); e.rotation.set(-1.1, 0, 0); }
          m.flower.visible = true;
          m.flower.position.copy(gripOf(m.rig)).y += 0.09;
        });
      },
      cam: glide({ pos: [C.x + 0.5, 1.55, C.z + 4.6], look: [C.x, 1.12, C.z - 3], fov: 38 }, { pos: [C.x - 0.6, 1.7, C.z + 6.4], look: [C.x, 1.1, C.z - 1], fov: 38 }),
    });
  }
  cuts.push(artCut({ name: 'retire_glove', y: [60, 30], zoom: [1.08, 1] }, { sec: 5, title: 'ありがとう、3年生', text: 'その背中を、後輩たちは忘れない。' }));
  if (!kids.length) cuts.push({ sec: 5, title: 'ありがとう、3年生', sub: `${show.school}高校 野球部`, tick: (t) => { mic.hide(); seniorsAt(t); staff(t); }, cam: glide({ pos: [C.x, 1.6, C.z + 3], look: [C.x, 1.2, LINE], fov: 40 }, { pos: [C.x, 3.2, C.z + 6], look: [C.x, 1.4, LINE], fov: 42 }) });
  return {
    scene, cuts, exposure: 1.05,
    dispose() {
      face.dispose();
      shirts.dispose();
      practice.dispose();
      staffWear.dispose();
      girl.dispose();
      disposeObjectGroup(field);
      scene.remove(field);
      disposeScene(scene);
    },
  };
}
