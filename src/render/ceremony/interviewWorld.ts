import * as THREE from 'three';
import type { Player, UniformDesign } from '../../core/types';
import type { AnimatedFielder3D } from '../fielderRig';
import { buildBaseballField, disposeObjectGroup } from '../match3d';
import { canvasTexture, Mesher, seeded } from '../meshKit';
import type { BodyPose } from '../practiceItems';
import { STADIUMS } from '../stadium';
import { buildSky, setAttendance } from '../stadiumParts';
import { coachFace } from '../playerHead';
import { coachPartsFromSeed } from '../../core/coach';
import { playerStyle } from '../uniformStyle';
import { createFlag, createPeople, disposeScene, pose, STAND, SUIT, type Person } from './actors';
import { blend, createCast, createHandMic, mouthOf } from './cast';
import { ease, glide, type CeremonyWorld, type Cut, type CutSound, type Telop } from './stage';
import { dressSuit } from './suit';

export interface Speaker {
  player: Player;
  jersey: number;
  talk: { who: 'ASK' | 'HERO'; text: string }[];
  telop: Telop;
}
/** 甲子園で勝った試合のあとの、ヒーローインタビュー */
export interface InterviewShow {
  title: string;
  round: string;
  /** 優勝。グラウンドの台の上で聞く */
  final: boolean;
  /** 続けて優勝したときの「春夏連覇」など */
  feat?: string;
  foe: string;
  score: [mine: number, theirs: number];
  uniform: UniformDesign;
  hero: Speaker;
  second?: Speaker;
  members: Player[];
  leader: Player;
  jersey: Record<string, number>;
  seed: string;
  /** 使った言葉の数。見終えたら控える */
  said: Record<string, number>;
}

/** 市松もようの背景の板。描いてあるのは、どれも架空の標語と絵 */
function boardTexture(): THREE.CanvasTexture {
  const S = 200;
  return canvasTexture(S * 8, S * 4, (c) => {
    const cells: [string, string][] = [['#2f7fd0', '#ffffff'], ['#ffffff', '#1c2b52'], ['#1f2a63', '#ffffff'], ['#f4dc3a', '#1c2b52']];
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const font = (px: number) => { c.font = `900 ${px}px "Yu Gothic", "Hiragino Kaku Gothic ProN", sans-serif`; };
    for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
      const k = (x + y * 3) % 4;
      const [bg, ink] = cells[k];
      const [cx, cy] = [x * S + S / 2, y * S + S / 2];
      c.fillStyle = bg;
      c.fillRect(x * S, y * S, S, S);
      c.fillStyle = c.strokeStyle = ink;
      c.lineWidth = 7;
      if (k === 0) {
        // 白球
        c.beginPath();
        c.arc(cx, cy - 22, 44, 0, 7);
        c.fill();
        c.strokeStyle = '#d2483c';
        c.lineWidth = 5;
        for (const s of [-1, 1]) {
          c.beginPath();
          c.arc(cx + s * 58, cy - 22, 40, s > 0 ? 2.35 : -0.8, s > 0 ? 3.95 : 0.8);
          c.stroke();
        }
        font(27);
        c.fillText('白球の夏', cx, cy + 58, S - 20);
      } else if (k === 1) {
        font(33);
        c.fillText('一球に、', cx, cy - 22, S - 20);
        c.fillText('全力を。', cx, cy + 24, S - 20);
      } else if (k === 2) {
        // 盾と星
        c.beginPath();
        c.moveTo(cx - 42, cy - 66);
        c.lineTo(cx + 42, cy - 66);
        c.lineTo(cx + 42, cy - 10);
        c.quadraticCurveTo(cx + 36, cy + 22, cx, cy + 38);
        c.quadraticCurveTo(cx - 36, cy + 22, cx - 42, cy - 10);
        c.closePath();
        c.stroke();
        c.beginPath();
        for (let i = 0; i < 10; i++) {
          const [r, a] = [i % 2 ? 12 : 28, (i / 10) * Math.PI * 2 - Math.PI / 2];
          c.lineTo(cx + Math.cos(a) * r, cy - 20 + Math.sin(a) * r);
        }
        c.fill();
        font(24);
        c.fillText('FAIR & BRAVE', cx, cy + 66, S - 18);
      } else {
        // 山と日の出の球場
        c.beginPath();
        c.arc(cx, cy - 4, 40, Math.PI, 0);
        c.fill();
        c.fillRect(cx - 72, cy + 2, 144, 12);
        for (let i = 0; i < 5; i++) c.fillRect(cx - 66 + i * 30, cy + 18, 14, 14);
        font(25);
        c.fillText('球場へ行こう', cx, cy + 62, S - 18);
      }
    }
  });
}

const LISTEN: BodyPose = { head: 0.02, r: [0.06, 0, 0.1, -0.12], l: [0.06, 0, 0.1, -0.12] };

export function buildInterviewWorld(show: InterviewShow): CeremonyWorld {
  const scene = new THREE.Scene();
  const { final } = show;
  const rnd = seeded(`${show.seed}/interview`);
  const sun = new THREE.DirectionalLight(final ? 0xffe9c4 : 0xffffff, final ? 2.8 : 2.0);
  sun.position.set(final ? -26 : -3, final ? 26 : 5, final ? 30 : 6);
  scene.add(sun, new THREE.HemisphereLight(final ? 0xa6d2ff : 0xffffff, final ? 0x4a3f36 : 0x9aa0aa, 1.3), new THREE.AmbientLight(0xffffff, final ? 0.5 : 0.9));
  const cast = createCast(playerStyle(show.uniform), scene);
  const staff = createCast(SUIT, scene);

  // 屋外では、台の上に立つ。帽子はかぶったまま。通路では帽子を取る
  const O = final ? { x: 0, y: 0.34, z: -9 } : { x: 0, y: 0, z: 0 };
  let field: THREE.Group | null = null;
  const props = new Mesher();
  const flags: ReturnType<typeof createFlag>[] = [];
  const mates: { rig: AnimatedFielder3D; wait: number }[] = [];
  if (final) {
    field = buildBaseballField(STADIUMS.koshien);
    setAttendance(field, 1);
    scene.add(buildSky(), field);
    props.box([O.x + 0.3, 0, O.z], 3.4, O.y - 0.02, 1.3, 0, 0xf7f7f4);
    props.box([O.x + 0.3, 0, O.z + 0.66], 3.42, 0.05, 0.03, 0, 0x23315c);
    // 一塁側の後ろに、優勝旗を持った仲間が並ぶ
    show.members.filter((p) => p !== show.hero.player && p !== show.second?.player).slice(0, 12).forEach((p, i) => {
      const rig = cast.add(p, show.jersey[p.id] ?? 0);
      rig.group.position.set(-6.2 + (i % 6) * 0.95, 0.02, O.z - 5.4 - Math.floor(i / 6) * 1.1);
      rig.group.rotation.y = 0.28;
      mates.push({ rig, wait: rnd() * 6 });
    });
    const flag = createFlag('優勝', '#8f1027');
    flag.group.position.set(-6.1, 0.55, O.z - 5.15);
    scene.add(flag.group);
    flags.push(flag);
    // 報道陣：しゃがんだ人の代わりに、少し低く並べる。胸の前に黒いカメラ
    const press: Person[] = [];
    for (let i = 0; i < 9; i++) {
      const a = 0.62 + i * 0.13;
      const [x, z, yaw] = [O.x + Math.sin(a) * 5.2, O.z + Math.cos(a) * 5.2, a + Math.PI];
      press.push({ x, y: -0.12, z, yaw, shirt: [0x2c3440, 0x4a5568, 0x1f2937, 0x6b7280][i % 4], pants: 0x20242d, cap: 0x17171c, bare: i % 3 > 0 });
      props.box([x + Math.sin(yaw) * 0.3, 1.24, z + Math.cos(yaw) * 0.3], 0.17, 0.12, 0.12, yaw, 0x14161b);
      props.beam([x + Math.sin(yaw) * 0.34, 1.3, z + Math.cos(yaw) * 0.34], [x + Math.sin(yaw) * 0.56, 1.3, z + Math.cos(yaw) * 0.56], 0.09, 0x1c1f26);
    }
    scene.add(createPeople(press).mesh);
  } else {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.8), new THREE.MeshBasicMaterial({ map: boardTexture(), color: 0xe4e4e4 }));
    wall.position.set(0, 1.46, -0.85);
    scene.add(wall);
    props.box([0, 0, -1.1], 14, 3.4, 0.2, 0, 0xb9bec6);
    props.box([0, -0.05, 2], 14, 0.05, 8, 0, 0x7d828a);
  }
  scene.add(props.build());

  const heroes = [show.hero, ...(show.second ? [show.second] : [])].map((s, i) => {
    const rig = cast.add(s.player, s.jersey, !final);
    // 決勝では2人が台に並ぶ
    rig.group.position.set(O.x + (show.second ? (i ? -0.6 : 0.42) : 0), O.y + 0.02, O.z);
    rig.group.rotation.y = 0.16;
    return { s, rig };
  });
  // 聞き手。画面の右から、マイクを差し出す
  const asker = staff.add(coachFace(coachPartsFromSeed(`${show.seed}/asker`)), 0, true);
  const undress = dressSuit(asker, '#26324a', '#2f6f8f');
  const mic = createHandMic();
  scene.add(mic.group);
  /** 顔の中心の高さ（背の高さで変わる） */
  const faceOf = (rig: AnimatedFielder3D): number => {
    pose(rig, LISTEN);
    rig.group.updateWorldMatrix(true, true);
    return rig.bones.headBone.getWorldPosition(new THREE.Vector3()).y + 0.1;
  };
  const faces = heroes.map(({ rig }) => faceOf(rig));
  const X = [O.x + (show.second ? 0.42 : 0), O.x - 0.6];
  /** 相手の口もとと、自分の口もとへ向けたときの、マイクの柄から頭への向き */
  const [OUT, OWN] = [new THREE.Vector3(-0.42, 0.88, -0.2), new THREE.Vector3(0.5, 0.82, -0.2)];
  /** 聞く相手を画面の中ほどへ置き、聞き手を、マイクが口もとへ届く所に立たせる */
  const place = (i: number) => {
    heroes.forEach(({ rig }, k) => { rig.group.position.x = k === i ? X[0] : X[1]; });
    asker.group.position.set(X[0] + 0.56, final ? 0.36 : 0.02, O.z + 0.16);
    asker.group.rotation.y = -Math.PI * 0.4;
  };
  /** 話している人の口もとへマイクを向ける */
  const talk = (i: number, asking: boolean, t: number) => {
    const { rig } = heroes[i];
    const to = asking ? 0 : ease(t / 0.4);
    const nod = asking ? 0.05 * Math.sin(t * 2.2) : 0.03 * Math.sin(t * 5.3) + 0.02 * Math.sin(t * 8.1);
    heroes.forEach((h, k) => pose(h.rig, k === i
      ? { ...LISTEN, turn: 0.2 + 0.05 * Math.sin(t * 0.9), head: 0.01 + nod, spine: 0.012 * Math.sin(t * 1.6) }
      : { ...LISTEN, turn: 0.35, head: 0.02 }));
    pose(asker, { ...STAND, l: [0.04, 0, 0.1, -0.2], turn: 0.12, head: asking ? 0.03 * Math.sin(t * 6) : 0.04 + 0.05 * Math.max(0, Math.sin(t * 2)) });
    const own = mouthOf(asker, 0.06).add(new THREE.Vector3(0, -0.035, 0));
    // 差し出したマイクは、相手の頭の揺れには付いていかない
    const out = new THREE.Vector3(rig.group.position.x + 0.07, faces[i] - 0.145, rig.group.position.z + 0.2);
    mic.hold(asker, own.lerp(out, to), OWN.clone().lerp(OUT, to));
  };
  const around = (t: number) => {
    mates.forEach(({ rig, wait }) => pose(rig, blend(STAND, { ...STAND, head: -0.12, r: [-2.5, 0, 0.2, -0.5] }, Math.max(0, Math.sin(t * 1.1 + wait)) ** 8)));
    flags.forEach((f) => f.wave(t));
  };

  const cuts: Cut[] = [];
  const score = `${show.score[0]} - ${show.score[1]}`;
  if (final) cuts.push({
    sec: 5, title: show.feat ?? '全国制覇', sub: `${show.title} 決勝　${show.hero.telop.school} ${score} ${show.foe}`, sound: 'CHEER',
    enter: () => place(0), tick: (t) => { talk(0, true, t); around(t); },
    cam: glide({ pos: [7.5, 3.4, 4.5], look: [-1, 2.4, -14], fov: 44 }, { pos: [4.6, 2.3, -0.5], look: [-0.8, 1.9, -12], fov: 42 }),
  });
  heroes.forEach(({ s }, i) => {
    const at = { x: X[0], z: O.z };
    s.talk.forEach(({ who, text }, k) => {
      const asking = who === 'ASK';
      // 聞かれている間は少し引き、答える間は顔に寄る
      const y = faces[i];
      const wide = final && asking && !k;
      const [a, b] = wide
        ? [{ pos: [at.x + 2.9, y + 0.3, at.z + 4.4] as [number, number, number], look: [at.x - 0.5, y - 0.1, at.z] as [number, number, number], fov: 34 }, { pos: [at.x + 2.3, y + 0.2, at.z + 3.9] as [number, number, number], look: [at.x - 0.35, y - 0.06, at.z] as [number, number, number], fov: 33 }]
        : asking
          ? [{ pos: [at.x + 0.62, y + 0.05, at.z + 2.3] as [number, number, number], look: [at.x + 0.3, y - 0.15, at.z] as [number, number, number], fov: 32 }, { pos: [at.x + 0.56, y + 0.05, at.z + 2.18] as [number, number, number], look: [at.x + 0.29, y - 0.11, at.z] as [number, number, number], fov: 31 }]
          : [{ pos: [at.x + 0.44, y + 0.02, at.z + 1.72] as [number, number, number], look: [at.x + 0.19, y - 0.13, at.z] as [number, number, number], fov: 31 }, { pos: [at.x + 0.38, y + 0.02, at.z + 1.6] as [number, number, number], look: [at.x + 0.18, y - 0.12, at.z] as [number, number, number], fov: 30 }];
      cuts.push({
        sec: Math.min(7.5, 2.4 + text.length * 0.075), who: asking ? 'インタビュアー' : s.player.name.family, text: `「${text}」`, tv: s.telop,
        ...(k === 0 ? { sound: ['SHUTTER', 'APPLAUSE'] as CutSound[] } : !asking && k === 1 && final ? { sound: 'CHEER' as const } : {}),
        enter: () => place(i), tick: (t) => { talk(i, asking, t); around(t); }, cam: glide(a, b),
      });
    });
  });
  const last = heroes[0];
  const p = last.rig.group.position;
  cuts.push(final ? {
    sec: 5.5, title: show.feat ? '頂点に、立ち続ける' : '頂点に、立った', sub: `${show.hero.telop.school}高校`, sound: ['CHEER', 'SHUTTER'],
    enter: () => { mic.hide(); asker.group.visible = false; },
    tick: (t) => {
      const up = ease((t - 0.5) / 0.4);
      heroes.forEach((h) => pose(h.rig, blend(STAND, { head: -0.2, spine: -0.06, r: [-2.9, 0, 0.12, -0.1], l: [0, 0, 0.12, -0.2] }, up)));
      mates.forEach(({ rig, wait }) => { pose(rig, blend(STAND, { head: -0.25, r: [-2.9, 0, 0.14, -0.1], l: [-2.9, 0, 0.14, -0.1] }, ease((t - 0.7 - wait * 0.05) / 0.4))); rig.group.position.y = 0.02 + 0.16 * Math.max(0, Math.sin(t * 5 + wait)) * up; });
      flags.forEach((f) => f.wave(t));
    },
    cam: glide({ pos: [2.6, 1.7, -3.6], look: [-0.7, 2.0, -11], fov: 42 }, { pos: [4.8, 3.6, 2.0], look: [-1, 3.6, -20], fov: 48 }),
  } : {
    sec: 3.6, who: 'インタビュアー', text: `「${last.s.player.name.family}選手でした。ありがとうございました！」`, sound: 'APPLAUSE', tv: show.hero.telop,
    tick: (t) => { talk(0, true, t); const b = ease((t - 0.9) / 0.4) * (1 - ease((t - 2.1) / 0.5)); pose(last.rig, { lean: 0.35 * b, hip: -0.35 * b, spine: 0.35 * b, head: 0.1 * b, turn: 0.2 * (1 - b), r: [-0.3 * b, 0, 0.09, -0.1], l: [-0.3 * b, 0, 0.09, -0.1] }); },
    cam: glide({ pos: [p.x + 0.6, faces[0], 2.3], look: [p.x + 0.3, faces[0] - 0.2, 0], fov: 33 }, { pos: [p.x + 0.7, faces[0], 2.7], look: [p.x + 0.32, faces[0] - 0.24, 0], fov: 34 }),
  });
  return {
    scene, cuts, exposure: final ? 1.1 : 1.0,
    dispose() {
      undress();
      cast.dispose();
      staff.dispose();
      if (field) {
        disposeObjectGroup(field);
        scene.remove(field);
      }
      disposeScene(scene);
    },
  };
}
