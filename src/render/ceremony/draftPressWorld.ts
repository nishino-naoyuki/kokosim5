import * as THREE from 'three';
import type { CoachParts } from '../../core/coach';
import type { Player } from '../../core/types';
import type { ProClub } from '../../data/proClubs';
import { canvasTexture, Mesher, seeded } from '../meshKit';
import { coachFace } from '../playerHead';
import type { BodyPose } from '../practiceItems';
import { disposeScene, pose, STAND, SUIT } from './actors';
import { blend, createCast, createHandMic, createMic, faceY, mouthOf, reachHand } from './cast';
import { seated } from './draftWorld';
import { createPressCorps } from './pressCorps';
import { createSingFace, speaking } from './singFace';
import { ease, glide, mix, type CeremonyWorld, type Cut, type Shot } from './stage';
import { dressSuit } from './suit';

/** プロ野球に指名された3年生の、学校での記者会見 */
export interface DraftPressShow {
  year: number;
  school: string;
  prefecture: string;
  /** 制服のネクタイの色。背景の板にも使う */
  tie: string;
  /** 指名の早い順。talk は、質問と答え */
  men: { player: Player; club: ProClub; round: string; role: string; talk: { ask: string; answer: string }[] }[];
  coach: string;
  coachFace: CoachParts;
  coachWords: string;
  seed: string;
  said: Record<string, number>;
}

const MINCHO = '"Yu Mincho", "Hiragino Mincho ProN", serif';
const DESK = { z: 0.62, h: 0.72 };

/** 校名と「野球部」を、市松もように並べた板 */
function boardTexture(school: string, color: string): THREE.CanvasTexture {
  const [W, H, S] = [1680, 720, 120];
  const short = school.replace(/高校$|高等学校$/, '');
  return canvasTexture(W, H, (c) => {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let y = 0; y < H / S; y++) for (let x = 0; x < W / S / 2; x++) {
      const on = (x + y) % 2 === 0;
      c.fillStyle = on ? color : '#fbfbfc';
      c.fillRect(x * S * 2, y * S, S * 2, S);
      c.fillStyle = on ? '#ffffff' : color;
      c.font = `900 52px ${MINCHO}`;
      c.fillText(on ? short : '野球部', x * S * 2 + S, y * S + S / 2 + 2, S * 2 - 24);
    }
  });
}

export function buildDraftPressWorld(show: DraftPressShow): CeremonyWorld {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b2030);
  const lamp = new THREE.DirectionalLight(0xffffff, 1.9);
  lamp.position.set(-3, 6, 7);
  scene.add(lamp, new THREE.HemisphereLight(0xffffff, 0x8f95a3, 1.2), new THREE.AmbientLight(0xffffff, 0.75));
  const rnd = seeded(show.seed);
  const cast = createCast(SUIT, scene);
  const undress: (() => void)[] = [];
  // 本人たちと、右の端に監督。真ん中にそろえて座る
  const n = show.men.length;
  const GAP = n > 3 ? 0.86 : 1.0;
  const xOf = (i: number) => (i - n / 2) * GAP;
  const men = show.men.map((m, i) => {
    const rig = cast.add(m.player, 0, true);
    undress.push(dressSuit(rig, '#26324a', show.tie));
    return { ...m, rig, x: xOf(i), face: createSingFace(rig, m.player, false) };
  });
  const coach = cast.add(coachFace(show.coachFace), 0, true);
  undress.push(dressSuit(coach, '#3a3f4b', '#2f6f8f'));
  const boss = { rig: coach, x: xOf(n), face: createSingFace(coach, coachFace(show.coachFace), false) };
  const all = [...men, boss];
  for (const a of all) a.rig.group.position.set(a.x, 0, 0);
  const asker = cast.add(undefined, 0, true);
  undress.push(dressSuit(asker, '#26324a', '#2f6f8f'));
  const mic = createHandMic();
  scene.add(mic.group);

  // --- 板・長机・いす ---
  const props = new Mesher();
  props.box([0, -0.05, 4], 20, 0.05, 16, 0, 0x8f7a63);
  props.box([0, 0, -2.2], 20, 4.2, 0.2, 0, 0xe3dccd);
  props.box([0, 0, 10.5], 20, 4.2, 0.2, 0, 0xcfc7b7);
  for (const s of [-1, 1]) props.box([s * 10, 0, 4], 0.2, 4.2, 14, 0, 0xd8d0c0);
  const wide = (n + 1) * GAP + 0.5;
  props.box([0, 0, DESK.z], wide, DESK.h, 0.55, 0, 0xffffff);
  props.box([0, DESK.h, DESK.z], wide + 0.06, 0.03, 0.62, 0, 0xf4f5f8);
  for (let i = 0; i < 24; i++) props.box([-wide / 2 + (i + 0.5) * (wide / 24), 0, DESK.z + 0.285], 0.03, DESK.h, 0.02, 0, 0xe2e5ec);
  for (const a of all) {
    props.box([a.x, 0.4, -0.42], 0.44, 0.04, 0.42, 0, 0x4a5568);
    props.box([a.x, 0.6, -0.66], 0.42, 0.34, 0.04, 0, 0x4a5568);
    props.box([a.x, 0, -0.42], 0.34, 0.4, 0.32, 0, 0x39414f);
  }
  scene.add(props.build());
  const board = new THREE.Mesh(new THREE.PlaneGeometry(7, 3), new THREE.MeshBasicMaterial({ map: boardTexture(show.school, show.tie), color: 0xe6e6e6 }));
  board.position.set(0, 1.5, -1.5);
  scene.add(board);
  // 前に置かれた、たくさんのマイク。風よけの色はばらばら
  const sponge = [0xe8842c, 0x3a3f48, 0x9aa3ae, 0x2f6fb0, 0xc8404a].map((color) => new THREE.MeshLambertMaterial({ color }));
  const ball = new THREE.SphereGeometry(0.034, 14, 10);
  for (const m of men) for (let i = 0; i < (n > 2 ? 3 : 5); i++) {
    const k = i - (n > 2 ? 1 : 2);
    const g = createMic();
    g.scale.setScalar(0.72);
    g.position.set(m.x + k * 0.085, DESK.h + 0.1, DESK.z + 0.02 + (i % 2) * 0.07);
    g.rotation.set(-0.85, 0, -k * 0.16);
    const head = new THREE.Mesh(ball, sponge[(i + Math.round(m.x * 3) + 9) % sponge.length]);
    head.position.y = 0.145;
    head.scale.setScalar(1.35);
    g.add(head);
    scene.add(g);
  }
  // 名札
  all.forEach((a, i) => {
    const text = i < n ? `${show.men[i].player.name.family} ${show.men[i].player.name.given}` : '監督';
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.13), new THREE.MeshBasicMaterial({ map: canvasTexture(400, 104, (c) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 400, 104);
      c.strokeStyle = show.tie;
      c.lineWidth = 8;
      c.strokeRect(4, 4, 392, 96);
      c.fillStyle = '#14161c';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `900 60px ${MINCHO}`;
      c.fillText(text, 200, 55, 360);
    }) }));
    tag.position.set(a.x, 0.56, DESK.z + 0.3);
    scene.add(tag);
  });
  const { flash } = createPressCorps(scene, rnd, 0.2);

  /** 座っている全員。talk の人が話し、ほかの人はその人のほうを向く */
  const HANDS: BodyPose = { ...seated(1), spine: 0.09, head: 0, r: [-0.72, -0.5, 0.1, -0.86], l: [-0.72, -0.5, 0.1, -0.86] };
  const sitAll = (t: number, talk: number, sec: number, nod = 0) => all.forEach((a, i) => {
    const on = i === talk && t < sec;
    const turn = talk >= 0 && i !== talk ? Math.sign(all[talk].x - a.x) * 0.28 : 0.05 * Math.sin(t * 0.8 + i);
    a.rig.group.position.set(a.x, 0, 0);
    a.rig.group.rotation.y = 0;
    pose(a.rig, { ...HANDS, turn, spine: 0.09 + 0.012 * Math.sin(t * 1.6 + i), head: nod * 0.24 + (on ? 0.02 * Math.sin(t * 5.1) + 0.02 * Math.sin(t * 7.7) : 0) });
    a.face.mouth(on && speaking(t, Infinity));
  });
  const hide = () => { asker.group.visible = false; mic.hide(); };
  hide();
  sitAll(0, -1, 0);
  const eyes = all.map((a) => faceY(a.rig));
  const close = (i: number, k: number): [Shot, Shot] => {
    const [x, y] = [all[i].x, eyes[i]];
    const s = k % 2 ? -1 : 1;
    return [{ pos: [x + s * 0.42, y + 0.05, 2.35], look: [x, y - 0.13, 0], fov: 25 }, { pos: [x + s * 0.34, y + 0.04, 2.15], look: [x, y - 0.12, 0], fov: 24 }];
  };
  const pair = (i: number): [Shot, Shot] => {
    const x = (all[i].x + boss.x) / 2;
    const w = Math.max(1, boss.x - all[i].x);
    return [{ pos: [x - 0.5, 1.5, 2.2 + w], look: [x, 1.02, 0], fov: 32 }, { pos: [x - 0.3, 1.48, 2.0 + w], look: [x, 1.04, 0], fov: 32 }];
  };
  const secOf = (text: string) => Math.min(8, 2.3 + text.length * 0.078);
  const nameOf = (i: number) => `${show.men[i].player.name.family} ${show.men[i].player.name.given}`;
  const plateOf = (i: number) => ({ main: nameOf(i), sub: `${show.men[i].club.name} ${show.men[i].round}指名　${show.school}・${show.men[i].role}` });
  const answer = (i: number, text: string, k: number, more: Partial<Cut> = {}): Cut => ({
    sec: secOf(text), who: i < n ? nameOf(i) : show.coach, text: `「${text}」`, enter: hide, tick: (t) => { sitAll(t, i, 0.5 + text.length * 0.07); flash(t, 1.3); }, cam: glide(...(k % 3 === 1 ? pair(i < n ? i : 0) : close(i, k))), ...more,
  });
  let side = 0;
  const ask = (q: string, to: number): Cut => {
    const at = { x: side++ % 2 ? -1.5 : 1.7, z: 3.0 };
    const yaw = Math.PI + Math.atan2(at.x - all[to].x, at.z);
    return {
      sec: Math.min(5, 1.6 + q.length * 0.07), who: '記者', text: `「${q}」`, enter: () => { asker.group.visible = true; asker.group.position.set(at.x, 0, at.z); asker.group.rotation.y = yaw; },
      tick: (t) => {
        sitAll(t, -1, 0, ease((t - 1.6) / 0.3) * (1 - ease((t - 2) / 0.3)));
        pose(asker, { ...STAND, head: 0.02 * Math.sin(t * 5), l: [0.03, 0, 0.1, -0.15] });
        mic.hold(asker, mouthOf(asker, 0.07).add(new THREE.Vector3(0, -0.03, 0)), new THREE.Vector3(0, 0.8, -0.55).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).setY(0.8));
        flash(t, 0.5);
      },
      // 記者の肩ごしに、答える本人を見る
      cam: glide({ pos: [at.x + Math.sign(at.x) * 0.62, 1.86, at.z + 1.25], look: [all[to].x * 0.7 + at.x * 0.3, 1.16, 0.5], fov: 38 }, { pos: [at.x + Math.sign(at.x) * 0.55, 1.82, at.z + 1.1], look: [all[to].x * 0.75 + at.x * 0.25, 1.16, 0.5], fov: 37 }),
    };
  };

  const cuts: Cut[] = [{
    sec: 5.4, title: 'プロ野球ドラフト会議 指名会見', sub: `${show.prefecture}・${show.school}`, sound: ['SHUTTER', 'APPLAUSE'], enter: hide,
    tick: (t) => { sitAll(t, -1, 0, ease((t - 1.6) / 0.5) * (1 - ease((t - 2.8) / 0.5))); flash(t, 2.6); },
    cam: glide({ pos: [0.2, 2.1, 8.0], look: [0, 1.15, 0], fov: 38 }, { pos: [0.2, 1.75, 5.2], look: [0, 1.15, 0], fov: 37 }),
  }];
  men.forEach((m, i) => {
    if (!m.talk.length) return;
    m.talk.slice(0, 2).forEach((q, k) => cuts.push(ask(q.ask, i), answer(i, q.answer, k + i, { ...(k ? {} : { plate: plateOf(i), sound: 'SHUTTER' as const }) })));
  });
  cuts.push(ask(`監督から見て、${show.men[0].player.name.family}選手は、どんな選手でしたか？`, n), answer(n, show.coachWords, 0));
  const last = show.men[0].talk[2];
  if (last) cuts.push(ask(last.ask, 0), answer(0, last.answer, 2, { sound: 'APPLAUSE' }));

  /** 立って、机の前へ出た並び。監督は、いちばん早く指名された選手のとなり */
  const line = [boss, ...men];
  const standX = (i: number) => (i - n / 2) * 0.72;
  const front = (t: number, f: (i: number) => BodyPose) => line.forEach((a, i) => {
    a.rig.group.position.set(standX(i), 0, 1.3);
    a.rig.group.rotation.y = 0;
    a.face.mouth(false);
    pose(a.rig, { ...f(i), head: (f(i).head ?? 0) + 0.01 * Math.sin(t * 2 + i) });
  });
  const GUTS: BodyPose = { spine: -0.02, head: -0.03, r: [-0.62, -0.25, 0.14, -2.15], l: STAND.l };
  cuts.push({
    sec: 5.2, text: '監督と、固い握手。', sound: ['SHUTTER', 'APPLAUSE'], enter: hide,
    tick: (t) => {
      front(t, () => STAND);
      const [a, b] = [boss.rig, men[0].rig];
      const mid = (standX(0) + standX(1)) / 2;
      const grip = ease((t - 0.2) / 0.6);
      // 向かい合って握り、顔はカメラへ
      a.group.rotation.y = 1.25;
      b.group.rotation.y = -1.25;
      pose(a, { ...STAND, lean: 0.12, hip: -0.12, spine: 0.14, turn: -0.75 });
      pose(b, { ...STAND, lean: 0.12, hip: -0.12, spine: 0.14, turn: 0.75 });
      for (const [rig, s] of [[a, -1], [b, 1]] as const) {
        rig.group.updateWorldMatrix(true, true);
        reachHand(rig, new THREE.Vector3(mid + s * 0.03, mix(0.8, 1.09 + 0.015 * Math.sin(t * 7), grip), 1.36));
      }
      flash(t, 3);
    },
    cam: glide({ pos: [(standX(0) + standX(1)) / 2 + 0.2, 1.5, 4.5], look: [(standX(0) + standX(1)) / 2, 1.24, 1.3], fov: 32 }, { pos: [(standX(0) + standX(1)) / 2, 1.46, 4.1], look: [(standX(0) + standX(1)) / 2, 1.26, 1.3], fov: 31 }),
  }, {
    sec: 5.6, title: n > 1 ? '夢の舞台へ' : `${show.men[0].player.name.family}、夢の舞台へ`, sub: show.men.length > 1 ? `${show.school}から、${n}人がプロへ` : `${show.men[0].club.name} ドラフト${show.men[0].round}`, sound: ['SHUTTER', 'APPLAUSE'], enter: hide,
    tick: (t) => { front(t, (i) => blend(STAND, i ? GUTS : { ...STAND, spine: 0.02 }, ease((t - 0.5) / 0.5))); flash(t, 3.4); },
    cam: glide({ pos: [0.3, 1.4, 4.9 + n * 0.25], look: [0, 1.12, 1.3], fov: 36 }, { pos: [-0.2, 1.4, 4.3 + n * 0.25], look: [0, 1.14, 1.3], fov: 36 }),
  });
  return {
    scene, cuts, exposure: 1.0,
    dispose() {
      for (const a of all) a.face.dispose();
      undress.forEach((f) => f());
      cast.dispose();
      disposeScene(scene);
    },
  };
}
