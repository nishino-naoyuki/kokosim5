import * as THREE from 'three';
import type { HuddlePattern } from '../../game/filmWords';
import type { Player, UniformDesign } from '../../core/types';
import { buildBaseballField, disposeObjectGroup } from '../match3d';
import { seeded } from '../meshKit';
import { throwHand, type BodyPose } from '../practiceItems';
import type { StadiumSpec } from '../stadium';
import { buildSky, setAttendance } from '../stadiumParts';
import { playerStyle } from '../uniformStyle';
import { disposeScene, pose } from './actors';
import { arms, benchFront, blend, capOf, createCast, crouch } from './cast';
import { artCut, ease, glide, mix, type CeremonyWorld, type Cut } from './stage';

/** 大事な試合の前に、ベンチの前で組む円陣 */
export interface HuddleShow {
  /** 使った言葉の数。見終えたら控える */
  said: Record<string, number>;
  title: string;
  sub: string;
  foe: string;
  school: string;
  uniform: UniformDesign;
  /** ベンチ入り。主将が先頭 */
  members: Player[];
  leader: Player;
  jersey: Record<string, number>;
  pattern: HuddlePattern;
  words: { talk: string; call: string; reply: string; roar: string };
  stadium: StadiumSpec;
  crowd?: number;
  seed: string;
}

type Phase = 'TALK' | 'CALL' | 'REPLY' | 'ROAR' | 'DASH';
const FIST_UP: BodyPose = { spine: -0.1, head: -0.3, r: [-2.95, 0, 0.12, -0.12], l: [-0.35, 0, 0.22, -1.7] };
/** 肩を組む。腕は、隣の人の首の後ろへ回す */
const LINK = arms([0.12, 0.16, 1.32, -0.5]);

export function buildHuddleWorld(show: HuddleShow): CeremonyWorld {
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.7);
  sun.position.set(-34, 58, -20);
  scene.add(sun, new THREE.HemisphereLight(0xa6d2ff, 0x4a3f36, 1.3), new THREE.AmbientLight(0xffffff, 0.5));
  const field = buildBaseballField(show.stadium);
  setAttendance(field, show.crowd);
  scene.add(buildSky(), field);
  const site = benchFront(show.stadium, 5.2);
  scene.add(site.group);
  const cast = createCast(playerStyle(show.uniform), site.group);
  const rnd = seeded(`${show.seed}/huddle`);
  const n = show.members.length;
  const wide = show.pattern === 'CLAP' || show.pattern === 'GROUND';
  /** 二重の輪にするときの、内側の人数 */
  const inner = wide ? n : Math.min(n, 12);
  const men = show.members.map((p, i) => {
    const rig = cast.add(p, show.jersey[p.id] ?? 0);
    // 主将は、カメラから顔が見える奥の真ん中（輪の角度 π）に立つ
    const row = i < inner ? 0 : 1;
    const count = row ? n - inner : inner;
    const a = Math.PI + ((row ? i - inner + 0.5 : i % 2 ? (i + 1) / 2 : -i / 2) * Math.PI * 2) / count;
    let cap: THREE.Object3D | null = null;
    if (show.pattern === 'CAPS') {
      // 帽子を取って、右手に持つ
      const own = capOf(rig);
      cap = own.clone();
      own.visible = false;
      cap.position.set(0, -0.1, 0.03);
      cap.rotation.set(2.6, 0, 0);
      throwHand(rig.bones).add(cap);
    }
    return { rig, a, row, wait: rnd(), cap };
  });
  const R0 = wide ? Math.max(2.1, (n * 0.8) / (Math.PI * 2)) : Math.max(1.0, (inner * 0.62) / (Math.PI * 2));

  const put = (m: (typeof men)[number], r: number, hop = 0) => {
    m.rig.group.position.set(Math.sin(m.a) * r, 0.02 + hop, Math.cos(m.a) * r);
    m.rig.group.rotation.y = m.a + Math.PI;
  };
  const hopAt = (t: number, wait: number) => {
    const u = (t - wait * 0.12) / 0.52;
    return u > 0 && u < 1 ? 0.42 * 4 * u * (1 - u) : 0;
  };

  /** 前の輪は肩を組み、後ろの人は前の人の背中に手を置く */
  const shoulder = (m: (typeof men)[number], ph: Phase, t: number) => {
    const deep = ph === 'TALK' ? 0.5 : ph === 'CALL' ? mix(0.5, 0.95, ease(t / 0.8)) : ph === 'REPLY' ? 0.95 + 0.12 * Math.sin(t * 13) * Math.exp(-t) : 0.95;
    const hug: BodyPose = crouch(deep * 0.75, 0.16 + deep * 0.2, { spine: deep * 0.45, head: ph === 'TALK' ? -0.35 : -0.1, ...(m.row ? arms([-1.35, 0.1, 0.1, -0.3]) : LINK) });
    if (ph !== 'ROAR') return { p: hug, r: R0 + (m.row ? 0.72 : 0), hop: ph === 'REPLY' ? hopAt(t, m.wait * 0.4) * 0.12 : 0 };
    const up = ease((t - 0.35) / 0.3);
    return { p: blend(hug, FIST_UP, up), r: mix(R0, R0 + 0.12, up) + (m.row ? 0.72 : 0), hop: hopAt(t - 0.55, m.wait) };
  };
  /** 低く構えて手拍子をそろえ、中央へ集まって手を突き上げる */
  const clap = (m: (typeof men)[number], ph: Phase, t: number, i: number) => {
    const rate = ph === 'TALK' ? 0 : ph === 'CALL' ? 1.5 + t * 0.5 : 3.2;
    const hit = rate ? Math.abs(Math.sin(Math.PI * rate * t)) : 1;
    const low: BodyPose = rate
      ? crouch(0.5, 0.42, { open: 0.24, spine: 0.15, head: -0.45, ...arms([-1.15, 0.36 * (1 - hit) + 0.1, mix(-0.24, 0.3, hit), -0.75]) })
      : crouch(0.62, 0.4, { open: 0.24, spine: 0.12, head: -0.5, ...arms([-0.75, 0.05, 0.16, -0.25]) });
    if (ph !== 'ROAR') return { p: low, r: R0, hop: 0 };
    const go = ease(t / 0.75);
    const up = ease((t - 0.95) / 0.25);
    const reach: BodyPose = { spine: 0.25, head: -0.1, r: [-1.75, 0, 0.05, -0.1], l: [-0.3, 0, 0.2, -0.5] };
    return { p: blend(blend(low, reach, go), FIST_UP, up), r: mix(R0, i % 2 ? 1.95 : 1.12, go), hop: hopAt(t - 1.0, m.wait) };
  };
  /** 胸の前の帽子を、空へ掲げる */
  const caps = (m: (typeof men)[number], ph: Phase, t: number) => {
    const chest: BodyPose = { spine: 0.05, head: 0.12, r: [-0.62, -0.75, 0.02, -1.75], l: [0.05, 0, 0.12, -0.15] };
    const center: BodyPose = { spine: 0.2, head: 0, r: [-1.7, -0.1, 0.02, -0.1], l: [0.05, 0, 0.16, -0.2] };
    const high: BodyPose = { ...FIST_UP, r: [-3.0, 0, 0.1, -0.04] };
    const r = R0 + (m.row ? 0.78 : 0.15);
    if (ph === 'TALK') return { p: chest, r, hop: 0 };
    if (ph === 'CALL') return { p: blend(chest, center, ease((t - 0.3) / 0.6)), r, hop: 0 };
    if (ph === 'REPLY') return { p: blend(center, { ...center, spine: 0.36, r: [-1.45, -0.1, 0.02, -0.1] }, Math.abs(Math.sin(t * 5)) * Math.exp(-t * 0.8)), r, hop: 0 };
    const up = ease((t - 0.25) / 0.25);
    return { p: blend(center, high, up), r, hop: hopAt(t - 0.4, m.wait) + hopAt(t - 1.1, m.wait) * 0.6 };
  };
  /** しゃがんで両手で地面をたたき、いっせいに跳ぶ */
  const ground = (m: (typeof men)[number], ph: Phase, t: number) => {
    const squat = (hand: number): BodyPose => crouch(0.55, 1.02, { open: 0.42, spine: 0.35, head: -0.6, ...arms([-0.95 - 0.7 * hand, 0.05, 0.04, -0.1 - 0.5 * hand]) });
    if (ph === 'TALK') return { p: squat(0.35), r: R0, hop: 0 };
    if (ph === 'CALL') return { p: squat(0.3 + 0.12 * Math.sin(t * 6)), r: R0, hop: 0 };
    if (ph === 'REPLY') return { p: squat(Math.max(0, Math.sin((t / 0.62) * Math.PI)) * (t < 1.24 ? 1 : 0.2)), r: R0, hop: 0 };
    const up = ease((t - 0.3) / 0.28);
    return { p: blend(squat(0), FIST_UP, up), r: mix(R0, R0 * 0.8, up), hop: hopAt(t - 0.42, m.wait) * 1.25 };
  };
  const act = { SHOULDER: shoulder, CLAP: clap, CAPS: caps, GROUND: ground }[show.pattern];

  const play = (ph: Exclude<Phase, 'DASH'>) => (t: number) => men.forEach((m, i) => {
    const { p, r, hop } = act(m, ph, t, i);
    put(m, r, hop);
    const talk = ph === 'TALK' && !i;
    pose(m.rig, talk ? { ...p, spine: (p.spine ?? 0) - 0.08 + 0.03 * Math.sin(t * 5), head: (p.head ?? 0) - 0.05 + 0.06 * Math.sin(t * 4.1) } : { ...p, head: (p.head ?? 0) + 0.015 * Math.sin(t * 2 + m.wait * 6) });
  });
  /** 輪がほどけて、守備位置へ駆け出す */
  const dash = {
    enter: () => men.forEach((m) => { if (m.cap) { m.cap.visible = false; capOf(m.rig).visible = true; } }),
    tick: (t: number, dt: number) => men.forEach((m, i) => {
      const go = Math.max(0, t - 0.1 - m.wait * 0.45);
      const v = Math.min(6.4, go * 5.5);
      const d = go < 1.16 ? 2.75 * go * go : 3.7 + 6.4 * (go - 1.16);
      const aim = ((i % 7) - 3) * 0.16;
      const r = R0 * 1.1 + (m.row ? 0.7 : 0);
      m.rig.group.position.set(Math.sin(m.a) * r + Math.sin(aim) * d, 0.02, Math.cos(m.a) * r + Math.cos(aim) * d);
      m.rig.group.rotation.y = aim;
      m.rig.setMotion(v > 0.3 ? { mode: 'SPRINT', speedMps: v, dtSec: dt } : { mode: 'RELAX', dtSec: dt });
    }),
  };

  const { shot } = site;
  const name = `${show.leader.name.family}主将`;
  const faceY = show.pattern === 'GROUND' ? 0.75 : show.pattern === 'CAPS' ? 1.5 : 1.2;
  const cuts: Cut[] = [
    { sec: 4.6, title: show.title, sub: show.sub, tick: play('TALK'), cam: glide(shot([-7.5, 3.6, 10.5], [0.6, 1.1, 0], 38), shot([-5.2, 2.6, 8.2], [0.2, 1.1, 0], 36)) },
    { sec: 5.4, who: name, text: `「${show.words.talk}」`, plate: { main: `${show.leader.name.family} ${show.leader.name.given}`, sub: `${show.school}高校 主将` }, tick: play('TALK'), cam: glide(shot([0.34, faceY - 0.12, R0 * 0.3 + 0.1], [-0.04, faceY + 0.06, -R0], 44), shot([0.2, faceY - 0.1, R0 * 0.2], [-0.02, faceY + 0.08, -R0], 40)) },
    artCut({ name: 'huddle_sky', y: [50, 50], zoom: [1.14, 1] }, { sec: 2.8, text: '一瞬、音が消える。' }),
    { sec: 3.4, who: name, text: `「<b>${show.words.call}</b>」`, tick: play('CALL'), cam: glide(shot([-3.6, 0.7, 4.4], [0, 1.0, -0.2], 38), shot([-2.7, 0.6, 3.6], [0, 1.05, -0.3], 36)) },
    { sec: 2.2, who: '全員', text: `「<b>${show.words.reply}</b>」`, sound: /ドン/.test(show.words.reply) ? undefined : 'ROAR', tick: play('REPLY'), cam: glide(shot([0.6, 5.6, 4.6], [0, 0.6, 0], 40), shot([0.4, 5.0, 3.9], [0, 0.7, 0], 40)) },
    { sec: 3.4, who: name, text: `「<b>${show.words.roar}</b>」`, sound: 'ROAR', tick: play('ROAR'), cam: glide(shot([2.4, 3.4, 5.2], [0, 1.0, -0.2], 38), shot([1.8, 3.0, 4.7], [0, 1.45, -0.3], 38)) },
    { sec: 3.0, text: `さあ、${show.foe}戦へ。`, sound: 'CHEER', ...dash, cam: glide(shot([-3.4, 1.1, 12.5], [0, 1.2, 1], 44), shot([-3.0, 1.5, 14.5], [0, 1.1, 5], 46)) },
  ];
  return {
    scene, cuts, exposure: 1.1,
    dispose() {
      cast.dispose();
      disposeObjectGroup(field);
      scene.remove(field);
      disposeScene(scene);
    },
  };
}
