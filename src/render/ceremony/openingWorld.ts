import * as THREE from 'three';
import type { Player, UniformDesign } from '../../core/types';
import { createFielderAssetPool, type AnimatedFielder3D } from '../fielderRig';
import { buildBaseballField, disposeObjectGroup } from '../match3d';
import { Mesher, seeded, type P3 } from '../meshKit';
import { catchHand, throwHand } from '../practiceItems';
import { STADIUMS } from '../stadium';
import { startTour, tourPlacement } from '../stadiumTour';
import { buildSky } from '../stadiumParts';
import { playerStyle } from '../uniformStyle';
import { createFlag, createGirl, createPeople, createPlacard, disposeScene, MARCH_CYCLE_SEC, MARCH_MPS, marchPose, pose, STAND, type People, type Person } from './actors';
import { artCut, ease, glide, mix, type CeremonyWorld, type Cut } from './stage';

interface OpeningTeam {
  name: string;
  prefecture: string;
  uniform: UniformDesign;
}

export interface OpeningShow {
  title: string;
  /** 入場する順。自校も入っている */
  teams: OpeningTeam[];
  ownIndex: number;
  /** 自校のベンチ入り（主将が先頭） */
  members: Player[];
  jersey: Record<string, number>;
  /** 選手宣誓をする学校と主将。くじで決まり、自校のこともある */
  oath: { team: OpeningTeam; leader: Player; number: number; own: boolean };
  seed: string;
}

const RED = '#8f1027';
const num = (hex: string): number => parseInt(hex.slice(1), 16);
const GROUND = 0.03;

/** 遠くの1校分：プラカード係・主将・部員。先頭の人が (x, z) に立ち、+z を向く */
function column(team: OpeningTeam, x: number, z: number, wide: number, rows: number, gap: number, phase: number): Person[] {
  const u = team.uniform;
  const man = { shirt: num(u.shirtColor), pants: num(u.pantsColor), cap: num(u.capColor), yaw: 0, y: GROUND, phase };
  const out: Person[] = [
    { x, z, y: GROUND, yaw: 0, shirt: 0xffffff, pants: 0x24305a, cap: 0xffffff, phase, scale: 0.92 },
    { ...man, x, z: z - 1.7 },
  ];
  for (let r = 0; r < rows; r++) for (let i = 0; i < wide; i++) out.push({ ...man, x: x + (i - (wide - 1) / 2) * gap, z: z - 3 - r * 1.05 });
  return out;
}

/** 遠くの校旗（1枚の板）と竿 */
function farFlag(m: Mesher, x: number, z: number, yaw = 0): void {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const at = (a: number, y: number): P3 => [x + a * c, y, z - a * s];
  m.beam([x, 0.9, z], [x, 2.95, z], 0.03, 0xe8d9a8);
  m.quad(at(0, 2.28), at(0.72, 2.2), at(0.72, 2.8), at(0, 2.9), 0x8f1027);
  m.quad(at(0, 2.86), at(0.72, 2.76), at(0.72, 2.8), at(0, 2.9), 0xe8b93a);
}

export function buildOpeningWorld(show: OpeningShow): CeremonyWorld {
  const scene = new THREE.Scene();
  const spec = STADIUMS.koshien;
  const sun = new THREE.DirectionalLight(0xfff7e8, 2.7);
  sun.position.set(-30, 60, 34);
  scene.add(sun, new THREE.HemisphereLight(0x9fd0ff, 0x4a3f36, 1.25), new THREE.AmbientLight(0xffffff, 0.5));
  const field = buildBaseballField(spec);
  scene.add(buildSky(), field);
  const own = show.teams[show.ownIndex];
  const n = show.teams.length;
  const rnd = seeded(`${show.seed}/opening`);

  // ---- 自校の行進（先頭のプラカード係の位置が marchers の原点。+z へ進む） ----
  const marchers = new THREE.Group();
  scene.add(marchers);
  const girl = createGirl({ hat: true, skirt: '#22305e', top: '#ffffff', hair: '#2a2024', vest: true });
  const placard = createPlacard(own.name, 1.3, 0.4, 0.95);
  marchers.add(girl.group, placard);
  const pool = createFielderAssetPool(playerStyle(own.uniform));
  const men: { rig: AnimatedFielder3D; x: number; z: number }[] = show.members.map((p, i) => {
    const rig = pool.createFielder('BENCH', show.jersey[p.id] ?? 0, p);
    const hand = rig.bones.lElbowBone.children[2];
    hand.children[0].visible = false;
    hand.add(rig.bones.rElbowBone.children[2].children[0].clone());
    marchers.add(rig.group);
    return { rig, x: i ? ((i - 1) % 3 - 1) * 1.05 : 0, z: i ? -3.9 - Math.floor((i - 1) / 3) * 1.25 : -2.1 };
  });
  const flag = createFlag(own.name, RED);
  marchers.add(flag.group);
  const march = (t: number, step: boolean) => {
    const phase = t / MARCH_CYCLE_SEC;
    girl.pose(step ? phase : null, 0.62, 0.02, 1.35, 1.0);
    placard.position.set(0, 2.06 + (step ? 0.012 * Math.cos(phase * Math.PI * 4) : 0), 0.33);
    men.forEach(({ rig, x, z }, i) => {
      rig.group.position.set(x, GROUND, z);
      rig.group.rotation.y = 0;
      if (step) marchPose(rig.bones, phase + (i ? 0.5 : 0), i > 0);
      else pose(rig, STAND);
      // 主将は、体の前で旗の竿を両手に持つ
      if (!i) {
        const b = rig.bones;
        b.rShoulderBone.rotation.set(-0.62, -0.5, 0.04);
        b.rElbowBone.rotation.set(-1.3, 0, 0);
        b.lShoulderBone.rotation.set(-0.3, 0.5, -0.04);
        b.lElbowBone.rotation.set(-1.3, 0, 0);
      }
    });
    const lead = men[0];
    lead.rig.group.updateWorldMatrix(true, true);
    const hand = throwHand(lead.rig.bones).getWorldPosition(new THREE.Vector3());
    hand.add(catchHand(lead.rig.bones).getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
    marchers.worldToLocal(hand);
    flag.group.position.set(hand.x, 0.72, hand.z + 0.02);
    flag.group.rotation.set(0.05, 0, 0);
    flag.wave(t);
  };

  // ---- 自校の前後を歩く学校 ----
  const near: Person[] = [];
  const nearBoards = new THREE.Group();
  const nearFlags = new Mesher();
  for (const d of [-2, -1, 1, 2]) {
    const team = show.teams[(show.ownIndex + d + n) % n];
    const z = -d * 15.5;
    near.push(...column(team, 0, z, 3, 6, 1.05, rnd() * 0.12));
    const b = createPlacard(team.name, 1.3, 0.4, 0.95);
    b.position.set(0, 2.02, z + 0.34);
    nearBoards.add(b);
    farFlag(nearFlags, 0.12, z - 1.55);
  }
  const nearPeople = createPeople(near);
  const nearGroup = new THREE.Group();
  nearGroup.add(nearPeople.mesh, nearBoards, nearFlags.build());
  marchers.add(nearGroup);

  // ---- 外野に並んだ全校 ----
  const lines = new THREE.Group();
  scene.add(lines);
  const GAP = Math.min(2.05, 98 / n);
  const all: Person[] = [];
  const flags = new Mesher();
  show.teams.forEach((team, i) => {
    const x = (i - (n - 1) / 2) * GAP;
    all.push(...column(team, x, 0, 2, 9, 0.62, rnd() * 0.05));
    const b = createPlacard(team.name, Math.min(1.3, GAP * 0.86), 0.38, 0.9);
    b.position.set(x, 1.98, 0.34);
    lines.add(b);
    farFlag(flags, x + 0.12, -1.55);
  });
  const allPeople: People = createPeople(all);
  lines.add(allPeople.mesh, flags.build());

  // ---- 選手宣誓：台とマイク、主将、半円に並ぶ校旗 ----
  const oath = new THREE.Group();
  scene.add(oath);
  const O = { x: 0, z: -13 };
  const stand = new Mesher();
  stand.box([O.x, 0, O.z], 1.5, 0.3, 1.2, 0, 0xffffff);
  stand.beam([O.x, 0.3, O.z + 0.5], [O.x, 1.66, O.z + 0.5], 0.03, 0x22252e);
  stand.beam([O.x, 1.66, O.z + 0.5], [O.x, 1.74, O.z + 0.36], 0.05, 0x111318);
  const bearers: Person[] = [];
  const half = Math.min(n, 49);
  for (let i = 0; i < half; i++) {
    const a = -1.32 + (2.64 * i) / (half - 1);
    const r = 13.5 + (i % 2) * 1.5;
    const [x, z] = [O.x + Math.sin(a) * r, O.z - Math.cos(a) * r];
    const u = show.teams[i].uniform;
    bearers.push({ x, y: GROUND, z, yaw: -a, shirt: num(u.shirtColor), pants: num(u.pantsColor), cap: num(u.capColor) });
    farFlag(stand, x + Math.sin(-a) * 0.25, z + Math.cos(a) * 0.25, -a);
  }
  const speakerPool = show.oath.own ? null : createFielderAssetPool(playerStyle(show.oath.team.uniform));
  const speaker = (speakerPool ?? pool).createFielder('BENCH', show.oath.number, show.oath.leader);
  speaker.bones.lElbowBone.children[2].children[0].visible = false;
  speaker.bones.lElbowBone.children[2].add(speaker.bones.rElbowBone.children[2].children[0].clone());
  speaker.bones.headBone.children.at(-1)!.visible = false; // 帽子を取って誓う
  speaker.group.position.set(O.x, 0.3, O.z);
  oath.add(stand.build(), createPeople(bearers).mesh, speaker.group);

  const only = (g: 'MARCH' | 'LINES' | 'OATH' | 'NONE') => {
    marchers.visible = g === 'MARCH';
    lines.visible = g === 'LINES' || g === 'OATH';
    oath.visible = g === 'OATH';
  };
  /** 行進の場面。x・z は、場面の始めのプラカード係の場所 */
  let clock = 0;
  const walkFrom = (x: number, z: number) => ({
    enter: () => {
      only('MARCH');
      marchers.position.set(x, 0, z);
      clock = rnd() * 0.2;
      march(clock, true);
      nearPeople.set(clock, 1);
    },
    tick: (_t: number, dt: number) => {
      clock += dt;
      marchers.position.z += MARCH_MPS * dt;
      march(clock, true);
      nearPeople.set(clock, 1);
    },
  });
  const air = startTour(spec, 'AIR', 16 / 9);
  const bow = (t: number, from: number, to: number) => ease((t - from) / 0.5) * (1 - ease((t - to) / 0.6));
  const lead = show.oath.leader;
  const captain = show.members[0];
  const cuts: Cut[] = [
    {
      sec: 7, title: show.title, sub: '開会式', sound: 'CHEER',
      enter: () => { only('LINES'); lines.position.z = -66; allPeople.set(0, 0); },
      cam: (u) => {
        const p = tourPlacement(spec, { ...air, yaw: air.yaw - 0.35 + u * 0.42, dist: air.dist * (0.95 - 0.12 * u) }, 16 / 9);
        return { pos: [p.pos.x, p.pos.y, p.pos.z], look: [p.lookAt.x, p.lookAt.y, p.lookAt.z], fov: p.fov };
      },
    },
    artCut({ name: 'trumpets', y: [45, 12], zoom: [1, 1.1] }, { sec: 4.2, text: 'ファンファーレが、甲陽園の空に響く。', sound: 'APPLAUSE' }),
    {
      sec: 6, text: '行進曲にのって、代表校の入場です。', sound: 'APPLAUSE', loop: 'march', ...walkFrom(9, -42),
      cam: (u) => ({ pos: [mix(-1.6, -0.2, u), 1.35, -29], look: [7.4, mix(1.9, 1.75, u), -43], fov: 33 }),
    },
    {
      sec: 6.5, who: '場内アナウンス', text: `「${own.prefecture}代表、<b>${own.name}高校</b>」`, sound: 'CHEER', loop: 'march', ...walkFrom(9, -34),
      cam: (u) => ({ pos: [8.1 + 0.5 * u, 1.35, mix(-27.6, -22.2, u)], look: [9, 1.42, mix(-36, -29, u)], fov: 33 }),
    },
    {
      sec: 6, plate: { main: `${own.name}高校`, sub: `主将 ${captain.name.family} ${captain.name.given}（${captain.grade}年）` }, loop: 'march', ...walkFrom(9, -30),
      cam: (u) => { const z = -30 + MARCH_MPS * 6 * u; return { pos: [6.0 - 0.4 * u, 1.5, z + 0.3], look: [9.1, 1.42, z - 2.7], fov: 36 }; },
    },
    {
      sec: 6, text: '腕を振り、胸を張って。', loop: 'march', ...walkFrom(9, -28),
      cam: (u) => { const z = -28 + MARCH_MPS * 6 * u; return { pos: [13.6 - 0.7 * u, 2.3, z - 2.4 - 1.4 * u], look: [8.8, 1.0, z - 6.4], fov: 40 }; },
    },
    {
      sec: 6, sound: 'APPLAUSE', loop: 'march', ...walkFrom(9, -30),
      cam: (u) => { const z = -30 + MARCH_MPS * 6 * u; return { pos: [9.6, 3.2 + 1.8 * u, z - 16 + u], look: [8.4, 1.2, z + 10], fov: 44 }; },
    },
    {
      sec: 8, text: `全${n}校が、いっせいに前へ――。`, sound: 'CHEER', loop: 'march',
      enter: () => { only('LINES'); lines.position.z = -66; clock = 0; allPeople.set(0, 1); },
      tick: (t, dt) => {
        clock += dt;
        const go = t < 7.2 ? 1 : 1 - ease((t - 7.2) / 0.6);
        lines.position.z += MARCH_MPS * 1.15 * dt * go;
        allPeople.set(clock, go);
      },
      cam: glide({ pos: [-19, 2.6, -53], look: [4, 1.2, -69], fov: 44 }, { pos: [-6, 8.5, -38], look: [3, 0.5, -62], fov: 48 }),
    },
    artCut({ name: 'cap_chest', y: [35, 20], zoom: [1.1, 1] }, { sec: 4.4, text: '帽子を胸に。選手たちが、旗の掲揚を見守る。' }),
    artCut({ name: 'flag_hands', y: [75, 30], zoom: [1.02, 1.1] }, { sec: 4.6, text: '前の大会の優勝旗が、返還されます。', sound: 'APPLAUSE' }),
    {
      sec: 5, who: '選手宣誓', text: `「${show.oath.own ? 'うちの' : ''}${show.oath.team.name}高校 主将、${lead.name.family} ${lead.name.given}」`,
      plate: { main: `${lead.name.family} ${lead.name.given}`, sub: `${show.oath.team.prefecture}代表　${show.oath.team.name}高校 主将` },
      enter: () => { only('OATH'); lines.position.z = -44; allPeople.set(0, 0); },
      tick: (t) => { const b = bow(t, 2.2, 3.4); pose(speaker, { lean: 0.42 * b, spine: 0.45 * b, hip: -0.42 * b, r: [-0.4 * b, 0, 0.09, -0.1], l: [-0.4 * b, 0, 0.09, -0.1] }); },
      cam: glide({ pos: [5.4, 2.0, -3.2], look: [0, 1.7, -15], fov: 40 }, { pos: [3.4, 1.7, -5.8], look: [0, 1.65, -14], fov: 36 }),
    },
    {
      sec: 6.5, who: `${lead.name.family}主将`, text: '「<b>宣誓！</b>　私たち選手一同は、野球ができる喜びと、支えてくださったすべての方への感謝を胸に」',
      tick: (t) => { const k = ease(t / 0.45); pose(speaker, { head: -0.1 * k, spine: -0.03, r: [-2.86 * k, 0, 0.09, -0.06], l: [0.02, 0, 0.09, -0.1] }); },
      cam: glide({ pos: [1.7, 1.5, -10.2], look: [0, 1.86, -13], fov: 36 }, { pos: [1.0, 1.62, -10.6], look: [0, 1.88, -13], fov: 33 }),
    },
    {
      sec: 6.5, who: `${lead.name.family}主将`, text: '「最後の一球まであきらめず、正々堂々と戦い抜くことを、<b>誓います！</b>」', sound: 'CHEER',
      tick: () => pose(speaker, { head: -0.1, spine: -0.03, r: [-2.86, 0, 0.09, -0.06], l: [0.02, 0, 0.09, -0.1] }),
      cam: glide({ pos: [-3.6, 2.1, -20.5], look: [0.6, 1.9, -8], fov: 44 }, { pos: [-6.5, 5.2, -4.5], look: [0, 1.4, -17], fov: 46 }),
    },
    {
      sec: 6, title: '熱い夏が、始まる', sound: 'CHEER',
      cam: glide({ pos: [0, 7, 14], look: [0, 3, -40], fov: 46 }, { pos: [0, 21, 34], look: [0, 4, -50], fov: 50 }),
    },
  ];
  return {
    scene, cuts,
    dispose() {
      pool.dispose();
      speakerPool?.dispose();
      girl.dispose();
      disposeObjectGroup(field);
      scene.remove(field);
      disposeScene(scene);
    },
  };
}
