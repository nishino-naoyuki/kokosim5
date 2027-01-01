import * as THREE from 'three';
import type { CoachParts } from '../../core/coach';
import { facePartsFromSeed } from '../../core/faceParts';
import type { Player, UniformDesign } from '../../core/types';
import { linesOf } from '../../core/uniformLines';
import type { PressTalk } from '../../game/pressWords';
import { composeFace, loadFaceSheets } from '../facePortrait';
import { canvasTexture, Mesher, seeded } from '../meshKit';
import { coachFace } from '../playerHead';
import type { BodyPose } from '../practiceItems';
import { createPeople, disposeScene, pose, STAND, SUIT, type Person } from './actors';
import { blend, createCast, createHandMic, createMic, mouthOf } from './cast';
import { createSingFace, speaking } from './singFace';
import { artCut, ease, glide, type CeremonyWorld, type Cut, type Shot } from './stage';
import { dressSuit } from './suit';

/** 日本代表の監督の記者会見。スーツの監督があいさつし、20人を1人ずつ読み上げる */
export interface PressShow {
  title: string;
  year: number;
  /** 名札の文字。「山田太郎 監督」 */
  coach: string;
  face: CoachParts;
  uniform: UniformDesign;
  talk: PressTalk;
  /** 背番号の順 */
  members: { player: Player; number: number; name: string; role: string; school: string; prefecture: string; grade: string; own: boolean }[];
  seed: string;
  /** 使った言葉の数。見終えたら控える */
  said: Record<string, number>;
}

const GOTHIC = '"Yu Gothic UI", "Hiragino Sans", "Noto Sans JP", sans-serif';
const MINCHO = '"Yu Mincho", "Hiragino Mincho ProN", serif';
const NAVY = '#14214a';
const RED = '#c8202f';

/** 背景の板。市松もように、大会と代表の文字だけを並べる（どこの会社の物でもない） */
function boardTexture(): THREE.CanvasTexture {
  const [W, H] = [1680, 720];
  const S = 120;
  return canvasTexture(W, H, (c) => {
    for (let y = 0; y < H / S; y++) for (let x = 0; x < W / S; x++) {
      const dark = (x + y) % 2 === 0;
      c.fillStyle = dark ? NAVY : '#f7f8fb';
      c.fillRect(x * S, y * S, S, S);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const [cx, cy] = [x * S + S / 2, y * S + S / 2];
      if (dark) {
        c.fillStyle = '#ffffff';
        c.font = `900 30px ${GOTHIC}`;
        c.fillText('日本代表', cx, cy - 12);
        c.fillStyle = '#e9c65a';
        c.font = `700 15px ${GOTHIC}`;
        c.fillText('高校野球', cx, cy + 22);
      } else {
        c.fillStyle = RED;
        c.beginPath();
        c.arc(cx, cy - 8, 26, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = NAVY;
        c.font = `800 17px ${GOTHIC}`;
        c.fillText('JAPAN U-18', cx, cy + 36);
      }
    }
  });
}

const LISTEN: BodyPose = { ...STAND, head: 0.02 };
/** 両手を演台に置く */
const LEAN: BodyPose = { spine: 0.08, head: -0.02, r: [-0.5, -0.1, 0.16, -0.62], l: [-0.5, -0.1, 0.16, -0.62] };
/** 名簿を手に持って読む */
const READ: BodyPose = { spine: 0.05, head: 0.1, r: [-0.44, -0.34, 0.06, -1.1], l: [-0.44, -0.34, 0.06, -1.1] };

export async function buildPressWorld(show: PressShow): Promise<CeremonyWorld> {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b2030);
  const rnd = seeded(show.seed);
  const lamp = new THREE.DirectionalLight(0xffffff, 1.9);
  lamp.position.set(-3, 6, 7);
  scene.add(lamp, new THREE.HemisphereLight(0xffffff, 0x8f95a3, 1.2), new THREE.AmbientLight(0xffffff, 0.8));
  const sheets = await loadFaceSheets().catch(() => null);

  const cast = createCast(SUIT, scene);
  const me = cast.add(coachFace(show.face), 0, true);
  const undress = [dressSuit(me)];
  me.group.position.set(0, 0.3, 0);
  const face = createSingFace(me, coachFace(show.face), false);

  const asker = cast.add(undefined, 0, true);
  undress.push(dressSuit(asker, '#26324a', '#2f6f8f'));
  const mic = createHandMic();
  scene.add(mic.group);

  // --- 壇・演台・背景 ---
  const props = new Mesher();
  props.box([0, -0.05, 4], 26, 0.05, 16, 0, 0x5b4a44);
  props.box([0, 0, -2.4], 26, 5, 0.2, 0, 0xd8d3ca);
  props.box([0, 0, 10.5], 26, 5, 0.2, 0, 0xb9b4ab);
  for (let i = 0; i < 7; i++) props.box([-9 + i * 3, 0, 10.36], 0.12, 5, 0.06, 0, 0x948e84);
  props.box([0.8, 0, -0.3], 7.4, 0.3, 2.6, 0, 0x6d5b52);
  props.box([0.8, 0.3, -0.3], 7.4, 0.012, 2.6, 0, 0x7c2f38);
  // 演台：上の板は手前へ傾ける代わりに、縁を立てる
  props.box([0, 0.3, 0.42], 0.86, 0.94, 0.44, 0, 0x6b4a32, 0.94);
  props.box([0, 1.24, 0.42], 1.0, 0.035, 0.54, 0, 0x8a6242);
  props.box([0, 1.275, 0.67], 1.0, 0.03, 0.03, 0, 0x6b4a32);
  // 水差しとコップ
  props.box([-0.36, 1.275, 0.5], 0.07, 0.1, 0.07, 0, 0xcfe6f2, 0.06);
  // 花
  props.box([-1.5, 0.3, 0.35], 0.5, 0.5, 0.4, 0, 0xf2f0ea, 0.56);
  for (let i = 0; i < 46; i++) {
    const [a, h] = [rnd() * Math.PI * 2, 0.8 + rnd() * 0.5];
    const r = 0.34 * Math.sqrt(rnd()) * (1.3 - (h - 0.8));
    props.box([-1.5 + Math.cos(a) * r, h, 0.35 + Math.sin(a) * r * 0.8], 0.1, 0.09, 0.1, rnd() * 3, [0xffffff, 0xe8506a, 0xf6c445, 0x3f8f4f, 0x4fa05c, 0xf3b6c6][i % 6]);
  }
  scene.add(props.build());
  const board = new THREE.Mesh(new THREE.PlaneGeometry(6.3, 2.7), new THREE.MeshBasicMaterial({ map: boardTexture(), color: 0xe8e8e8 }));
  board.position.set(0.5, 1.95, -1.5);
  scene.add(board);
  const emblem = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.42), new THREE.MeshBasicMaterial({ map: canvasTexture(420, 252, (c) => {
    c.fillStyle = NAVY;
    c.fillRect(0, 0, 420, 252);
    c.strokeStyle = '#e9c65a';
    c.lineWidth = 6;
    c.strokeRect(9, 9, 402, 234);
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 62px ${MINCHO}`;
    c.fillText('日本代表', 210, 96);
    c.font = `700 34px ${GOTHIC}`;
    c.fillText('監督・選手発表', 210, 172);
  }) }));
  emblem.position.set(0, 0.84, 0.665);
  scene.add(emblem);
  // 演台のマイク
  for (const [x, lean] of [[-0.1, -0.2], [0, 0], [0.1, 0.2]]) {
    const m = createMic();
    m.scale.setScalar(0.62);
    m.position.set(x, 1.37, 0.56);
    m.rotation.set(-0.5, 0, lean);
    scene.add(m);
  }
  // 手に持つ名簿
  const list = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.28), new THREE.MeshBasicMaterial({ color: 0xfdfdfb, side: THREE.DoubleSide }));
  scene.add(list);

  // --- 名前を映す大きな画面 ---
  const [W, H] = [1024, 640];
  const card = document.createElement('canvas');
  card.width = W;
  card.height = H;
  const tex = new THREE.CanvasTexture(card);
  tex.colorSpace = THREE.SRGBColorSpace;
  const SCREEN = { x: 2.25, y: 1.72, z: -0.75, w: 2.3, h: 2.3 * (H / W) };
  const monitor = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  const rim = new THREE.Mesh(new THREE.BoxGeometry(SCREEN.w + 0.09, SCREEN.h + 0.09, 0.06), new THREE.MeshBasicMaterial({ color: 0x12151d }));
  const screen = new THREE.Group();
  rim.position.z = -0.035;
  screen.add(monitor, rim);
  screen.position.set(SCREEN.x, SCREEN.y, SCREEN.z);
  screen.rotation.y = -0.16;
  scene.add(screen);
  const backdrop = (c: CanvasRenderingContext2D) => {
    const g = c.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#1b2f6b');
    g.addColorStop(1, '#0b1330');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(200,32,47,.92)';
    c.beginPath();
    c.moveTo(0, H);
    c.lineTo(0, H - 190);
    c.lineTo(430, H);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,.06)';
    c.beginPath();
    c.arc(770, 250, 300, 0, Math.PI * 2);
    c.fill();
  };
  const fit = (c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, max: number, font: string, color: string) => {
    c.font = `${font.replace('$', `${size}px`)}`;
    const w = c.measureText(text).width;
    c.font = `${font.replace('$', `${w > max ? Math.floor((size * max) / w) : size}px`)}`;
    c.fillStyle = color;
    c.fillText(text, x, y);
  };
  const kit = show.uniform.style ? linesOf(show.uniform.style).kit : undefined;
  let drawn = -2;
  /** i 番目の選手。-1 は題字 */
  const showCard = (i: number) => {
    if (drawn === i) return;
    drawn = i;
    const c = card.getContext('2d')!;
    backdrop(c);
    c.textBaseline = 'alphabetic';
    c.textAlign = 'center';
    if (i < 0) {
      fit(c, show.title, W / 2, 250, 64, W - 90, `800 $ ${GOTHIC}`, '#ffe9a8');
      fit(c, '日本代表選手 発表', W / 2, 380, 96, W - 90, `900 $ ${MINCHO}`, '#ffffff');
    } else {
      const m = show.members[i];
      if (sheets) {
        const art = composeFace(sheets, facePartsFromSeed(m.player.faceSeed, m.player), {
          headwear: 'CAP', capColor: show.uniform.capColor, brimColor: show.uniform.capBrimColor, shirtColor: show.uniform.shirtColor, underColor: show.uniform.underShirtColor,
          insignia: kit?.cap, insigniaColor: kit?.capColor, insigniaRim: kit?.capRim,
        });
        c.drawImage(art, -14, H - 540, 540, 540);
        art.width = art.height = 0;
      }
      const x = 745;
      c.font = `900 150px ${GOTHIC}`;
      c.fillStyle = '#ffffff';
      c.fillText(`${m.number}`, x - 120, 190);
      fit(c, m.role, x + 95, 180, 46, 250, `800 $ ${GOTHIC}`, '#ffe9a8');
      c.fillStyle = '#e9c65a';
      c.fillRect(x - 240, 222, 480, 5);
      if (m.player.name.kana) fit(c, m.player.name.kana, x, 278, 32, 470, `700 $ ${GOTHIC}`, '#cdd8f5');
      fit(c, m.name, x, 378, 96, 490, `900 $ ${MINCHO}`, '#ffffff');
      fit(c, m.school, x, 462, 50, 480, `800 $ ${GOTHIC}`, '#ffffff');
      fit(c, `${m.prefecture}　${m.grade}`, x, 524, 38, 480, `700 $ ${GOTHIC}`, '#cdd8f5');
    }
    tex.needsUpdate = true;
  };
  showCard(-1);

  // --- 報道陣。後ろ姿で並び、カメラが光る ---
  const press: Person[] = [];
  const cams = new Mesher();
  const flashes: { m: THREE.Mesh; at: number; gap: number }[] = [];
  const glow = canvasTexture(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 1, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(235,244,255,.8)');
    g.addColorStop(1, 'rgba(220,235,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
  for (let row = 0; row < 3; row++) for (let i = 0; i < 9; i++) {
    const [x, z] = [-3.6 + i * 1.0 + (row % 2) * 0.45 + (rnd() - 0.5) * 0.16, 3.9 + row * 1.15];
    // 真ん中は、正面のカメラのために空ける
    if (Math.abs(x - 0.5) < 0.75) continue;
    const yaw = Math.PI - Math.atan2(x, z) * -1;
    const y = -0.28 + row * 0.14;
    press.push({ x, y, z, yaw, shirt: [0x2c3440, 0x4a5568, 0x1f2937, 0x6b7280, 0x8a8f9c][(i + row) % 5], pants: 0x20242d, cap: 0x1a1512, bare: true });
    if ((i + row) % 2) continue;
    const [fx, fz] = [x + Math.sin(yaw) * 0.3, z + Math.cos(yaw) * 0.3];
    cams.box([fx, y + 1.4, fz], 0.16, 0.12, 0.1, yaw, 0x14161b);
    cams.beam([fx, y + 1.46, fz], [fx + Math.sin(yaw) * 0.2, y + 1.46, fz + Math.cos(yaw) * 0.2], 0.085, 0x1c1f26);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }));
    m.position.set(fx + Math.sin(yaw) * 0.16, y + 1.56, fz + Math.cos(yaw) * 0.16);
    m.visible = false;
    scene.add(m);
    flashes.push({ m, at: rnd() * 2, gap: 0.9 + rnd() * 1.9 });
  }
  scene.add(createPeople(press).mesh, cams.build());
  /** フラッシュ。rate が大きいほどよく光る */
  const flash = (t: number, rate: number) => flashes.forEach(({ m, at, gap }) => { m.visible = rate > 0 && ((t * rate + at) % gap) < 0.06 * rate; });

  pose(me, LEAN);
  me.group.updateWorldMatrix(true, true);
  const faceAt = me.bones.headBone.getWorldPosition(new THREE.Vector3()).y + 0.1;

  const body = (to: BodyPose, t: number, talking: number) => {
    const sway = 0.5 + 0.5 * Math.sin(t * 0.7);
    pose(me, { ...to, turn: (to.turn ?? 0) + 0.06 * Math.sin(t * 0.8), head: (to.head ?? 0) + talking * (0.02 * Math.sin(t * 5.1) + 0.02 * Math.sin(t * 7.7)), spine: (to.spine ?? 0) + 0.012 * sway });
    face.mouth(talking > 0 && speaking(t, Infinity));
  };
  const paper = (on: boolean) => {
    list.visible = on;
    if (!on) return;
    me.group.updateWorldMatrix(true, true);
    const p = mouthOf(me, 0.26);
    list.position.set(p.x, p.y - 0.34, p.z + 0.03);
    list.rotation.set(-0.72, 0, 0);
  };
  const hideAsker = () => { asker.group.visible = false; mic.hide(); };
  hideAsker();
  const secOf = (text: string) => Math.min(8, 2.2 + text.length * 0.078);
  const close: [Shot, Shot] = [{ pos: [0.34, faceAt + 0.02, 2.35], look: [0.06, faceAt - 0.15, 0], fov: 23 }, { pos: [0.28, faceAt + 0.02, 2.2], look: [0.05, faceAt - 0.14, 0], fov: 22 }];
  const side: [Shot, Shot] = [{ pos: [-1.3, faceAt + 0.06, 2.0], look: [0.05, faceAt - 0.15, 0], fov: 25 }, { pos: [-1.1, faceAt + 0.05, 2.05], look: [0.05, faceAt - 0.14, 0], fov: 24 }];
  const speech = (text: string, [a, b]: [Shot, Shot], rate: number, more: Partial<Cut> = {}): Cut => ({
    sec: secOf(text), who: show.coach, text: `「${text}」`, enter: () => { hideAsker(); paper(false); },
    tick: (t) => { body(LEAN, t, t < text.length * 0.07 + 0.6 ? 1 : 0); flash(t, rate); }, cam: glide(a, b), ...more,
  });

  const cuts: Cut[] = [artCut({ name: 'press_room', y: [100, 65], zoom: [1, 1.08] }, { sec: 4.6, text: 'カメラの列が、だれもいない演台を見つめています。' }), {
    sec: 5.4, title: '日本代表 監督就任会見', sub: show.title, sound: 'SHUTTER', enter: () => { hideAsker(); paper(false); showCard(-1); },
    tick: (t) => {
      // 一礼してから、演台に手を置く
      const bow = ease((t - 1.4) / 0.5) * (1 - ease((t - 2.6) / 0.5));
      pose(me, blend(blend(STAND, { lean: 0.42, hip: -0.42, spine: 0.3, head: 0.12, r: [-0.34, 0, 0.09, -0.1], l: [-0.34, 0, 0.09, -0.1] }, bow), LEAN, ease((t - 3.4) / 0.7)));
      flash(t, t > 1 ? 2.4 : 1);
    },
    cam: glide({ pos: [0.5, 2.15, 8.4], look: [0.7, 1.35, 0], fov: 38 }, { pos: [0.5, 1.95, 5.6], look: [0.6, 1.5, 0], fov: 38 }),
  },
  speech(show.talk.greet, close, 2, { sound: 'SHUTTER' }),
  speech(show.talk.aim, side, 1.2),
  {
    sec: secOf(show.talk.call) - 0.6, who: show.coach, text: `「${show.talk.call}」`, sound: 'CARD', enter: () => { hideAsker(); showCard(-1); },
    tick: (t) => { body(blend(LEAN, READ, ease(t / 0.8)), t, t > 0.5 && t < 2.6 ? 1 : 0); paper(t > 0.5); flash(t, 1); },
    cam: glide({ pos: [0.9, faceAt + 0.05, 4.3], look: [1.15, 1.72, -0.3], fov: 36 }, { pos: [0.95, faceAt + 0.05, 4.0], look: [1.2, 1.72, -0.3], fov: 36 }),
  }];
  show.members.forEach((m, i) => {
    // 監督と画面を一緒に見せる構図を基本に、ときどき寄る
    const wide: [Shot, Shot] = [{ pos: [1.05, faceAt + 0.02, 3.7], look: [1.28, 1.72, -0.35], fov: 35 }, { pos: [1.12, faceAt + 0.02, 3.55], look: [1.3, 1.72, -0.35], fov: 35 }];
    const near: [Shot, Shot] = [{ pos: [1.5, 1.72, 2.4], look: [2.16, 1.7, -0.75], fov: 36 }, { pos: [1.56, 1.72, 2.25], look: [2.18, 1.7, -0.75], fov: 36 }];
    const [a, b] = m.own || i % 5 === 3 ? near : wide;
    cuts.push({
      sec: m.own ? 4.2 : 3.1, who: show.coach, text: `「背番号<b>${m.number}</b>、${m.role}。${m.prefecture}・${m.school}、${m.name}」`, sound: m.own ? ['CARD', 'APPLAUSE'] : i % 3 === 0 ? ['CARD', 'SHUTTER'] : 'CARD',
      enter: () => { hideAsker(); showCard(i); },
      tick: (t) => { body({ ...READ, head: t < 1.9 ? 0.14 : 0.03 }, t + i, t < 2.3 ? 1 : 0); paper(true); flash(t + i, m.own ? 2.6 : 1); },
      cam: glide(a, b),
    });
  });
  show.talk.asks.forEach(([q, answer], k) => {
    const at = { x: k ? -1.1 : 1.9, z: 3.1 };
    cuts.push({
      sec: secOf(q), who: '記者', text: `「${q}」`, enter: () => { asker.group.visible = true; paper(false); showCard(-1); asker.group.position.set(at.x, 0.02, at.z); asker.group.rotation.y = Math.PI + Math.atan2(at.x, at.z); },
      tick: (t) => {
        body(LISTEN, t, 0);
        pose(asker, { ...STAND, head: 0.02 * Math.sin(t * 5), l: [0.03, 0, 0.1, -0.15] });
        mic.hold(asker, mouthOf(asker, 0.07).add(new THREE.Vector3(0, -0.03, 0)), new THREE.Vector3(0, 0.8, -0.55).applyAxisAngle(new THREE.Vector3(0, 1, 0), asker.group.rotation.y).setY(0.8));
        flash(t, 0);
      },
      // 質問する記者の顔。壇の側から撮る
      cam: glide({ pos: [at.x * 0.45, 1.75, at.z - 1.9], look: [at.x - 0.1, 1.42, at.z], fov: 34 }, { pos: [at.x * 0.5, 1.72, at.z - 1.75], look: [at.x - 0.08, 1.44, at.z], fov: 33 }),
    }, speech(answer, k ? side : close, 1));
  });
  cuts.push(speech(show.talk.close, close, 2.4, { sound: ['SHUTTER', 'APPLAUSE'] }), {
    sec: 5.2, title: '日本代表、始動', sub: show.title, sound: ['APPLAUSE', 'SHUTTER'], enter: () => { hideAsker(); paper(false); showCard(-1); },
    tick: (t) => {
      const bow = ease((t - 0.5) / 0.5) * (1 - ease((t - 1.9) / 0.5));
      pose(me, blend(STAND, { lean: 0.42, hip: -0.42, spine: 0.3, head: 0.12, r: [-0.34, 0, 0.09, -0.1], l: [-0.34, 0, 0.09, -0.1] }, bow));
      face.mouth(false);
      flash(t, 3.2);
    },
    // 壇の後ろから、光るカメラの列を見る
    cam: glide({ pos: [-1.25, 2.3, -1.2], look: [0.5, 1.4, 5], fov: 50 }, { pos: [-0.95, 2.35, -1.3], look: [0.3, 1.4, 5], fov: 53 }),
  });
  return {
    scene, cuts, exposure: 1.0,
    dispose() {
      face.dispose();
      undress.forEach((f) => f());
      cast.dispose();
      disposeScene(scene);
    },
  };
}
