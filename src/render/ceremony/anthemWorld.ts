import * as THREE from 'three';
import type { Player, UniformDesign } from '../../core/types';
import { buildBaseballField, disposeObjectGroup } from '../match3d';
import { createRealisticOfficial } from '../matchPlayers';
import { seeded } from '../meshKit';
import { throwHand, type BodyPose } from '../practiceItems';
import type { StadiumSpec } from '../stadium';
import { buildSky, setAttendance } from '../stadiumParts';
import { playerStyle } from '../uniformStyle';
import { loadFaceSheets } from '../facePortrait';
import { disposeScene, pose } from './actors';
import { blend, capOf, createCast, faceY, siteAt } from './cast';
import { createSingFace } from './singFace';
import { ease, glide, type CeremonyWorld, type Cut } from './stage';

/** 公式戦に勝ったあと、本塁の前に一列に並んで校歌を歌う */
export interface AnthemShow {
  school: string;
  /** 曲名。なければ校名だけを出す */
  song: string;
  lines: { at: number; text: string }[];
  /** 歌う音。口の動きを合わせる */
  voice: { at: number; sec: number; sound: string }[];
  /** 曲の長さ（秒） */
  sec: number;
  uniform: UniformDesign;
  /** ベンチ入り。主将が先頭 */
  members: Player[];
  leader: Player;
  jersey: Record<string, number>;
  /** 泣く部員の id（決勝だけ） */
  weep: ReadonlySet<string>;
  final: boolean;
  stadium: StadiumSpec;
  crowd?: number;
  seed: string;
}

/** 列の、本塁からの距離と、隣の人との間（m） */
const [LINE_M, GAP_M] = [1.9, 0.74];
const UMPIRES_BACK_M = 1.9;
const OFFICIAL = { capColor: 0x1e293b, shirtColor: 0x7fb2dd, pantsColor: 0x475569 };
/** 曲のあとの礼の長さ（秒） */
export const BOW_SEC = 3.4;
const CUT_SEC = 5.6;

/** 帽子は右手に持つ */
const CAP_ARM: BodyPose['r'] = [0.04, 0, 0.13, -0.22];
const SING: BodyPose = { spine: -0.09, head: -0.1, r: CAP_ARM, l: [0.02, 0, 0.09, -0.1] };
const BOW: BodyPose = { lean: 0.62, hip: -0.62, spine: 0.34, head: 0.14, r: [-0.5, 0, 0.1, -0.12], l: [-0.5, 0, 0.1, -0.12] };
type Weep = 'WIPE' | 'DOWN' | 'UP';
const WEEPS: readonly Weep[] = ['WIPE', 'UP', 'DOWN'];
const WEEPING: Record<Weep, BodyPose> = {
  // 左の腕で目をぬぐう
  WIPE: { spine: 0.1, head: 0.2, r: CAP_ARM, l: [-1.62, 0.62, 0.06, -2.02] },
  // うつむいて、肩を震わせる
  DOWN: { spine: 0.16, head: 0.42, r: CAP_ARM, l: [0.02, 0, 0.09, -0.12] },
  // 泣きながら、上を向いて歌う
  UP: { spine: -0.13, head: -0.24, r: CAP_ARM, l: [0.02, 0, 0.09, -0.1] },
};

/** 口を閉じて始まる音 */
const LIPS = /^[まみむめもばびぶべぼぱぴぷぺぽんっ]/;
/** その秒に、口を開けているか */
export function mouthOpen(voice: AnthemShow['voice'], sec: number): boolean {
  const v = voice.find((x) => sec >= x.at && sec < x.at + x.sec);
  if (!v || v.sound === 'ん' || v.sound === 'っ') return false;
  const u = sec - v.at;
  return u > (LIPS.test(v.sound) ? 0.1 : 0.03) && u < Math.max(0.12, v.sec - 0.07);
}

export async function buildAnthemWorld(show: AnthemShow, sound: { samples: Float32Array; rate: number }): Promise<CeremonyWorld> {
  // 顔の絵がそろってから始める（読めないときは、いつもの顔のまま）
  await loadFaceSheets().catch(() => undefined);
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.7);
  sun.position.set(-34, 52, -26);
  scene.add(sun, new THREE.HemisphereLight(0xa6d2ff, 0x4a3f36, 1.3), new THREE.AmbientLight(0xffffff, 0.5));
  const field = buildBaseballField(show.stadium);
  setAttendance(field, show.crowd);
  scene.add(buildSky(), field);
  // 列は本塁の前で、センターの旗とスコアボードを向く。場面の座標は、+z がセンターの方向
  const site = siteAt(0, -LINE_M, Math.PI);
  scene.add(site.group);
  const cast = createCast(playerStyle(show.uniform), site.group);
  const rnd = seeded(`${show.seed}/line`);

  const n = show.members.length;
  let weepNo = 0;
  const men = show.members.map((player, i) => {
    const rig = cast.add(player, show.jersey[player.id] ?? 0);
    const own = capOf(rig);
    const cap = own.clone();
    own.visible = false;
    cap.position.set(0, -0.1, 0.03);
    cap.rotation.set(2.6, 0, 0);
    throwHand(rig.bones).add(cap);
    const x = (i - (n - 1) / 2) * GAP_M;
    rig.group.position.set(x, 0.02, (rnd() - 0.5) * 0.08);
    rig.group.rotation.y = (rnd() - 0.5) * 0.08;
    const weep = show.weep.has(player.id) ? WEEPS[weepNo++ % WEEPS.length] : null;
    return { rig, player, x, weep, wait: rnd() * 6, late: rnd() * 0.05, face: createSingFace(rig, player, !!weep) };
  });

  const umpires = [-1.5, -0.5, 0.5, 1.5].map((k) => {
    const u = createRealisticOfficial('BASE_UMPIRE', OFFICIAL);
    u.position.set(k * 2.3, 0.02, -UMPIRES_BACK_M);
    site.group.add(u);
    return u;
  });

  /** 曲の頭からの秒の姿 */
  const act = (sec: number) => {
    const bow = ease((sec - show.sec - 0.35) / 0.5) * (1 - ease((sec - show.sec - 2.2) / 0.7));
    for (const m of men) {
      const sway = Math.sin(sec * 1.25 + m.wait);
      const breath = Math.sin(sec * 2.1 + m.wait * 2);
      let p: BodyPose = { ...SING, spine: SING.spine! + 0.018 * breath, head: SING.head! + 0.02 * sway, turn: 0.03 * Math.sin(sec * 0.5 + m.wait) };
      let sings = true;
      if (m.weep) {
        // しゃくり上げ。ときどき強くなる
        const sob = Math.max(0, Math.sin(sec * 0.9 + m.wait)) * Math.sin(sec * 15 + m.wait);
        const w = WEEPING[m.weep];
        // ぬぐう人は、ぬぐい終えると歌に戻り、またこらえきれなくなる
        const k = m.weep === 'WIPE' ? ease((Math.sin(sec * 0.62 + m.wait) + 0.35) / 0.5) : 1;
        const rub = m.weep === 'WIPE' ? 0.07 * Math.sin(sec * 5.2 + m.wait) * k : 0;
        const full: BodyPose = { ...w, spine: w.spine! + 0.022 * sob, head: w.head! + 0.03 * sob, turn: rub, l: [w.l![0], w.l![1] + rub, w.l![2], w.l![3]] };
        p = blend(p, full, k);
        sings = m.weep === 'UP' || (m.weep === 'WIPE' && k < 0.25);
      }
      if (bow > 0) p = blend(p, BOW, bow);
      pose(m.rig, p);
      m.face.mouth(sings && bow < 0.05 && mouthOpen(show.voice, sec - m.late));
    }
  };

  const { shot } = site;
  const half = ((n - 1) / 2) * GAP_M;
  const near = (id: number | undefined): Cut['cam'] => {
    const m = men[id ?? 0];
    const y = faceY(m.rig) - 0.04;
    const side = m.x > 0 ? -1 : 1;
    return glide(shot([m.x + side * 0.62, y - 0.08, 1.75], [m.x + side * 0.1, y - 0.08, 0], 30), shot([m.x + side * 0.42, y - 0.06, 1.5], [m.x + side * 0.1, y - 0.07, 0], 29));
  };
  const pan = (from: number, to: number): Cut['cam'] => glide(shot([from, 1.42, 3.5], [from + 0.3, 1.32, 0], 32), shot([to, 1.42, 3.5], [to + 0.3, 1.32, 0], 32));
  const views = {
    panRight: pan(-half + 0.6, half - 1.4),
    panLeft: pan(half - 1, -half + 1),
    // 後ろから：審判と選手の背中の向こうに、スコアボード
    back: glide(shot([3.6, 2.5, -7.2], [-0.6, 1.5, 6], 46), shot([1.0, 2.2, -6.4], [-0.2, 1.7, 6], 44)),
    // 列の端から、横顔が並ぶ
    row: glide(shot([-half - 1.7, 1.52, 1.35], [0.5, 1.36, 0.05], 27), shot([-half - 1.3, 1.5, 1.05], [0.9, 1.38, 0.05], 26)),
    high: glide(shot([-4, 7.6, -11.5], [0, 1, 6], 48), shot([-1, 8.6, -12.5], [0, 1, 7], 48)),
    wide: glide(shot([7.5, 3.0, 12], [0.8, 1.9, -1], 40), shot([5.2, 2.4, 10], [0.6, 1.8, -1], 38)),
  };
  const crying = men.flatMap((m, i) => (m.weep ? [i] : []));
  const plain = men.flatMap((m, i) => (!m.weep && i ? [i] : []));
  const at = (list: number[], k: number) => list[Math.floor(list.length * k)];
  const order: (() => Cut['cam'])[] = crying.length
    ? [() => views.panRight, () => near(at(crying, 0)), () => views.back, () => near(at(crying, 0.4)), () => views.row, () => near(0), () => views.wide, () => near(at(crying, 0.75)), () => views.high, () => views.panLeft]
    : [() => views.panRight, () => views.back, () => near(0), () => views.row, () => near(at(plain, 0.35)), () => views.high, () => views.panLeft, () => near(at(plain, 0.7)), () => views.wide];

  const cuts: Cut[] = [];
  let from = 0;
  const add = (sec: number, cam: Cut['cam'], more: Partial<Cut> = {}) => {
    const start = from;
    from += sec;
    cuts.push({ sec, cam, tick: (t) => act(start + t), ...more });
  };
  const intro = Math.min(show.sec * 0.4, (show.lines[0]?.at ?? 3) + 1.4);
  act(0);
  add(intro, glide(shot([-12, 5.6, 17], [1.5, 1.6, -2], 36), shot([-8.5, 4.2, 14], [1.2, 1.5, -2], 35)));
  const count = Math.max(1, Math.round((show.sec - intro) / CUT_SEC));
  for (let i = 0; i < count; i++) add((show.sec - intro) / count, order[i % order.length]());
  add(BOW_SEC, glide(shot([-5.5, 2.4, 9.5], [0, 1.2, 0], 40), shot([-6.5, 3.0, 11.5], [0, 1.2, 0], 40)), { sound: show.final ? 'CHEER' : 'APPLAUSE' });

  return {
    scene, cuts, exposure: 1.1,
    music: { ...sound, heading: [`${show.school}　校歌`, ...(show.song ? [show.song] : [])], lines: show.lines },
    dispose() {
      for (const m of men) m.face.dispose();
      cast.dispose();
      disposeObjectGroup(field);
      scene.remove(field);
      for (const u of umpires) site.group.remove(u), disposeObjectGroup(u);
      disposeScene(scene);
    },
  };
}
