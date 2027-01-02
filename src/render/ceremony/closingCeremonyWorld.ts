import * as THREE from 'three';
import { coachPartsFromSeed, type CoachParts } from '../../core/coach';
import type { ManagerParts } from '../../core/manager';
import type { Player, UniformDesign } from '../../core/types';
import { createAnimeCelMaterial, createCelMesh } from '../celStyle';
import type { AnimatedFielder3D } from '../fielderRig';
import { buildBaseballField, disposeObjectGroup } from '../match3d';
import { canvasTexture, Mesher, seeded } from '../meshKit';
import { coachFace, type PlayerFace } from '../playerHead';
import type { BodyPose } from '../practiceItems';
import { STADIUMS } from '../stadium';
import { buildSky, setAttendance } from '../stadiumParts';
import { playerStyle } from '../uniformStyle';
import { createGirl, createPeople, createPlacard, disposeScene, dressShirt, pose, SCHOOL_SHIRT, STAND, type Person } from './actors';
import { blend, capOf, createCast, crouch, faceY, reachHand, type Cast } from './cast';
import { createGreatFlag } from './greatFlag';
import { createSmile } from './singFace';
import { ease, glide, mix, type CeremonyWorld, type Cut, type Shot } from './stage';
import { planStrides, STEP_SEC, strideAt, strideCount, walkStrides, type Strides } from './strides';
import { chestZ, cloth } from './suit';

export interface ClosingTeam {
  name: string;
  prefecture: string;
  uniform: UniformDesign;
  /** ベンチ入り。主将が先頭 */
  members: Player[];
  jersey: Record<string, number>;
  coachFace: CoachParts;
}
/** 優勝した甲子園の閉会式。優勝旗・盾・メダルを受け取り、最後は両校で記念写真を撮る */
export interface ClosingCeremonyShow {
  title: string;
  /** 春の選抜（優勝旗は紫紺）。夏は深紅 */
  spring: boolean;
  own: ClosingTeam;
  foe: ClosingTeam;
  score: [mine: number, theirs: number];
  manager: ManagerParts;
  date: string;
  seed: string;
}

const GROUND = 0.03;
const LINE = { z: -14.2, x: 2.6, gap: 0.8 };
/** 賞を受け取る所（選手）と、渡す役員の所 */
const TAKE = { x: 0, z: -7.2 };
const GIVE = { x: 0, z: -6.34 };
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const BOW: BodyPose = { lean: 0.5, hip: -0.5, spine: 0.3, head: 0.14, r: [-0.36, 0, 0.09, -0.1], l: [-0.36, 0, 0.09, -0.1] };
const MINCHO = '"Yu Mincho", "Hiragino Mincho ProN", serif';

/**
 * 両手の手首を、2つの点へ。p は体の -X 側（正面を向いた人の右手の側）、q は +X 側の手。
 * 手の分けかたを距離で選ぶと、竿が立ったときに左右が毎コマ入れ替わって震えるので、体の向きだけで決める。
 * w は、今の構え（0）から握った形（1）までの進み
 */
export function grab(f: AnimatedFielder3D, p: THREE.Vector3, q: THREE.Vector3, w = 1): void {
  if (w <= 0) return;
  f.group.updateWorldMatrix(true, true);
  const b = f.bones;
  const across = b.rShoulderBone.getWorldPosition(new THREE.Vector3()).sub(b.lShoulderBone.getWorldPosition(new THREE.Vector3()));
  const yaw = f.group.rotation.y;
  const straight = across.x * Math.cos(yaw) - across.z * Math.sin(yaw) < 0;
  const arms = [b.rShoulderBone, b.rElbowBone, b.lShoulderBone, b.lElbowBone];
  const rest = arms.map((a) => a.quaternion.clone());
  reachHand(f, straight ? p : q);
  reachHand(f, straight ? q : p, 'l');
  if (w < 1) arms.forEach((a, i) => { const to = a.quaternion.clone(); a.quaternion.slerpQuaternions(rest[i], to, w); });
}

/** 首に掛けたメダル */
function wearMedal(f: AnimatedFielder3D, ribbon: THREE.Material, gold: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const rows = [[0.452, 0.056, 0.082], [0.41, 0.044, 0.07], [0.33, 0.022, 0.047], [0.235, -0.007, 0.016]].map(([y, a, b]): [number, number, number] => (s > 0 ? [y, a, b] : [y, -b, -a]));
    g.add(new THREE.Mesh(cloth(rows, s > 0 ? 0.0075 : 0.006), ribbon));
  }
  const disc = createCelMesh(new THREE.CylinderGeometry(0.038, 0.038, 0.009, 26), gold);
  disc.rotation.x = Math.PI / 2;
  disc.position.set(0, 0.2, chestZ(0, 0.2) + 0.013);
  g.add(disc);
  f.bones.spineBone.add(g);
  g.visible = false;
  return g;
}

/** 盾。黒い板に、丸いかざり */
function createShield(label: string, metal: number): THREE.Group {
  const g = new THREE.Group();
  const put = (geo: THREE.BufferGeometry, color: number, y: number, z: number) => { const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color })); m.position.set(0, y, z); g.add(m); return m; };
  put(new THREE.BoxGeometry(0.5, 0.6, 0.035), 0x2a1712, 0, 0);
  put(new THREE.BoxGeometry(0.46, 0.56, 0.006), 0x120c0b, 0, 0.019);
  const disc = put(new THREE.CylinderGeometry(0.155, 0.155, 0.02, 36), metal, 0.06, 0.03);
  disc.rotation.x = Math.PI / 2;
  const ring = put(new THREE.TorusGeometry(0.155, 0.012, 8, 40), 0xfff0b8, 0.06, 0.036);
  ring.material.color.set(metal).lerp(new THREE.Color(0xffffff), 0.4);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.11), new THREE.MeshBasicMaterial({ map: canvasTexture(360, 110, (c) => {
    c.fillStyle = `#${metal.toString(16).padStart(6, '0')}`;
    c.fillRect(0, 0, 360, 110);
    c.fillStyle = '#1c120c';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 74px ${MINCHO}`;
    c.fillText(label, 180, 59, 330);
  }) }));
  plate.position.set(0, -0.2, 0.024);
  g.add(plate);
  return g;
}

interface Man { rig: AnimatedFielder3D; player: Player; own: boolean; medal: THREE.Group; x: number }

export function buildClosingCeremonyWorld(show: ClosingCeremonyShow): CeremonyWorld {
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xffecd0, 2.6);
  sun.position.set(-26, 40, 30);
  scene.add(sun, new THREE.HemisphereLight(0xb9dbff, 0x4a3f36, 1.2), new THREE.AmbientLight(0xffffff, 0.5));
  const field = buildBaseballField(STADIUMS.koshien);
  setAttendance(field, 1);
  scene.add(buildSky(), field);
  const rnd = seeded(show.seed);
  const mats = { gold: createAnimeCelMaterial({ color: '#f2c744' }), silver: createAnimeCelMaterial({ color: '#d5dbe4' }), red: createAnimeCelMaterial({ color: '#e2502a' }), violet: createAnimeCelMaterial({ color: '#6a3fa0' }) };
  for (const m of [mats.red, mats.violet]) m.side = THREE.DoubleSide;

  // --- 両校の20人ずつ。優勝校は右、準優勝校は左に、主将を内側にして並ぶ ---
  const casts: Cast[] = [];
  const lineup = (team: ClosingTeam, own: boolean): Man[] => {
    const cast = createCast(playerStyle(team.uniform), scene);
    casts.push(cast);
    return team.members.map((player, i) => {
      const rig = cast.add(player, team.jersey[player.id] ?? 0);
      return { rig, player, own, medal: wearMedal(rig, own ? mats.red : mats.violet, own ? mats.gold : mats.silver), x: (own ? 1 : -1) * (LINE.x + i * LINE.gap) };
    });
  };
  const own = lineup(show.own, true);
  const foe = lineup(show.foe, false);
  const men = [...own, ...foe];
  const coaches = [show.own, show.foe].map((team, i) => {
    const rig = casts[i].add(coachFace(team.coachFace), 30);
    return rig;
  });
  const smiles = men.map((m) => createSmile(m.rig, m.player));
  const smile = (on: boolean) => smiles.forEach((s) => s.show(on));

  // --- 役員とプラカード係 ---
  const office = createCast(SCHOOL_SHIRT, scene);
  const elder = (k: number): PlayerFace => coachFace(coachPartsFromSeed(`${show.seed}/office/${k}`));
  const officer = office.add(elder(0), 0, true);
  dressShirt(officer);
  const girls = [show.own, show.foe].map((team, i) => {
    const girl = createGirl({ hat: true, skirt: '#22305e', top: '#ffffff', hair: i ? '#3a2a22' : '#241c20', vest: true });
    const board = createPlacard(team.name, 1.3, 0.4, 0.95);
    const s = i ? -1 : 1;
    board.position.set(s * 0.85, 2.06, LINE.z + 0.48);
    scene.add(girl.group, board);
    return { girl, board };
  });
  const helper = createGirl({ hat: true, skirt: '#22305e', top: '#ffffff', hair: '#2a2024', vest: true });
  const tray = new THREE.Group();
  const onTray: THREE.Group[] = [];
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.025, 0.3), new THREE.MeshLambertMaterial({ color: 0x1a1316 }));
  tray.add(plate);
  for (let i = 0; i < 8; i++) {
    const d = createCelMesh(new THREE.CylinderGeometry(0.036, 0.036, 0.01, 18), mats.gold);
    d.position.set(-0.165 + (i % 4) * 0.11, 0.02, i < 4 ? -0.07 : 0.07);
    tray.add(d);
    onTray.push(d);
  }
  scene.add(helper.group, tray);
  const manager = createGirl({ hat: false, skirt: '#23305a', top: '#ffffff', hair: '#2a2024', vest: false, praying: true, awake: true, manager: show.manager });
  scene.add(manager.group);

  // --- 本塁側の、白い台・役員・報道陣 ---
  const props = new Mesher();
  props.box([2.6, 0, -4.4], 2.4, 0.78, 0.7, 0, 0xffffff);
  props.box([2.6, 0.78, -4.4], 2.5, 0.03, 0.78, 0, 0xf1f5f9);
  props.box([-2.4, 0, -4.4], 0.8, 1.08, 0.5, 0, 0xffffff);
  props.beam([-2.4, 1.08, -4.5], [-2.4, 1.32, -4.6], 0.025, 0x22252e);
  const around: Person[] = [];
  for (let i = 0; i < 7; i++) around.push({ x: 4.8 + i * 0.75, y: GROUND, z: -4.2, yaw: Math.PI - 0.3, shirt: 0xfdfdfd, pants: 0x232733, cap: i % 3 ? 0x8a8f9c : 0x1a1512, bare: true });
  for (let i = 0; i < 26; i++) {
    const s = i % 2 ? 1 : -1;
    const [x, z] = [s * (7.5 + (i >> 1) * 0.62 + rnd() * 0.3), -2.2 - rnd() * 1.6];
    const yaw = Math.PI + s * 0.5;
    around.push({ x, y: GROUND, z, yaw, shirt: [0x2c3440, 0x4a5568, 0x6b7280, 0xd8dde6][i % 4], pants: 0x20242d, cap: 0x17171c, bare: i % 3 > 0 });
    props.box([x + Math.sin(yaw) * 0.3, 1.38, z + Math.cos(yaw) * 0.3], 0.16, 0.12, 0.22, yaw, 0x14161b);
  }
  scene.add(props.build(), createPeople(around).mesh);

  const flag = createGreatFlag(show.spring ? '選抜高校野球大会' : '全国高校野球選手権大会', show.spring ? '#3b2060' : '#8d0f26', show.spring ? '#8f79b8' : '#6d4a9c');
  scene.add(flag.group);
  const shield = createShield('優勝', 0xe3b53a);
  const second = createShield('準優勝', 0xc3cad4);
  scene.add(shield, second);

  // 両手に持って、首に掛けるメダル
  const held = new THREE.Group();
  const bands = [0, 1].map((k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.024, 1), mats.red); m.userData.k = k; held.add(m); return m; });
  const heldDisc = createCelMesh(new THREE.CylinderGeometry(0.038, 0.038, 0.009, 26), mats.gold);
  held.add(heldDisc);
  scene.add(held);

  const captain = own[0];
  const vice = own[1] ?? own[0];
  const rival = foe[0];

  const caps = (on: boolean) => { for (const m of men) capOf(m.rig).visible = on; };
  const medals = (mine: number, theirs: number) => { own.forEach((m, i) => { m.medal.visible = i < mine; }); foe.forEach((m, i) => { m.medal.visible = i < theirs; }); };
  /** 整列。skip の選手は、列を離れている */
  const inLine = (t: number, skip?: Man) => {
    girls.forEach(({ girl, board }) => { girl.group.position.set(board.position.x, GROUND, LINE.z + 0.15); girl.group.rotation.y = 0; girl.pose(null, 0.62, 0.02, 1.35, 1.0); });
    men.forEach((m, i) => {
      if (m === skip) return;
      m.rig.group.position.set(m.x, GROUND, LINE.z);
      m.rig.group.rotation.y = 0;
      pose(m.rig, { ...STAND, spine: 0.01 * Math.sin(t * 1.8 + i) });
    });
  };
  /** 場面の始めに、出す物だけを出す */
  const set = (o: { flag?: boolean; shield?: boolean; second?: boolean; held?: boolean; officer?: boolean; helper?: boolean; photo?: boolean; caps?: boolean; line?: boolean } = {}) => {
    flag.group.visible = !!o.flag;
    shield.visible = !!o.shield;
    second.visible = !!o.second;
    held.visible = !!o.held;
    officer.group.visible = !!o.officer;
    helper.group.visible = tray.visible = !!o.helper;
    coaches.forEach((c) => { c.group.visible = !!o.photo; });
    manager.group.visible = !!o.photo;
    girls.forEach(({ board }) => { board.visible = !o.photo; });
    for (const m of men) m.rig.group.visible = o.line !== false;
    caps(!!o.caps);
    smile(!!o.photo);
  };
  const RIGHT = V(1, 0, 0);
  const LEFT = V(-1, 0, 0);
  /** 竿を、体の前で斜めに持つ。center は両手の真ん中 */
  const diagonal = (center: THREE.Vector3, k: number): [base: THREE.Vector3, dir: THREE.Vector3] => {
    // k が 1 で、ほぼ真っすぐに立てる
    const dir = V(mix(0.74, 0.1, k), mix(0.67, 0.99, k), mix(0.04, 0.08, k)).normalize();
    return [center.clone().addScaledVector(dir, -mix(0.72, 0.9, k)), dir];
  };
  const GRIP = 0.17;
  /** 竿を握る。主将は左手が上、向かい合う役員は右手が上（竿は主将から見て左上へ傾く） */
  const onPole = (f: AnimatedFielder3D, mid: number, back: THREE.Vector3, w = 1) => {
    const [low, top] = [flag.at(mid - GRIP).add(back), flag.at(mid + GRIP).add(back)];
    if (f === officer) grab(f, top, low, w);
    else grab(f, low, top, w);
  };
  const stand = (f: AnimatedFielder3D, x: number, z: number, yaw: number) => { f.group.position.set(x, GROUND, z); f.group.rotation.y = yaw; };

  // 主将が列から歩み出て、戻る道
  const goWay = planStrides([{ x: captain.x, z: LINE.z }, { x: 0.35, z: -11.2 }, { x: TAKE.x, z: TAKE.z }], [1.4]);
  const backWay = planStrides([{ x: TAKE.x, z: TAKE.z }, { x: 0.5, z: -10.6 }, { x: captain.x, z: LINE.z - 0.1 }], [1.4]);
  const carry = (t: number, w: Strides, from: number) => walkStrides(captain.rig, w, from + t / STEP_SEC);

  /** 盾を役員から受け取る。t は場面の秒 */
  const handShield = (obj: THREE.Group, man: Man, t: number) => {
    const bow = ease((t - 0.2) / 0.4) * (1 - ease((t - 0.9) / 0.4));
    const k = ease((t - 1.3) / 0.9);
    stand(man.rig, TAKE.x, TAKE.z, 0);
    stand(officer, GIVE.x, GIVE.z, Math.PI);
    const give = ease((t - 1.1) / 0.5) * (1 - ease((t - 2.3) / 0.5));
    pose(man.rig, blend({ ...STAND, lean: 0.14 * give, hip: -0.14 * give, spine: 0.15 * give, head: 0.08 }, { ...BOW, lean: 0.34, hip: -0.34 }, bow));
    pose(officer, { ...STAND, lean: 0.14 * give, hip: -0.14 * give, spine: 0.15 * give, head: 0.06 });
    // 受け取ったあとは、体の前に立てて見せる
    const turn = ease((t - 2.5) / 0.9);
    obj.position.set(0, mix(1.2, 1.26, k), mix(GIVE.z - 0.29, TAKE.z + 0.29, k));
    obj.rotation.set(0, mix(Math.PI, 0, turn), 0);
    const edge = (s: number, back: number) => V(obj.position.x + s * 0.23, obj.position.y - 0.1, obj.position.z + back);
    grab(man.rig, edge(-1, -0.05), edge(1, -0.05), ease((t - 1.1) / 0.5));
    grab(officer, edge(1, 0.05), edge(-1, 0.05), 1 - ease((t - 1.85) / 0.5));
  };

  /** 役員がメダルを man の首へ掛ける。c は 0（胸の前に持つ）→1（首の後ろ）、gone で手を放す */
  const award = (man: Man, t: number, start: number) => {
    const x = man.rig.group.position.x;
    const z = LINE.z;
    const k = ease((t - start) / 1.3);
    const gone = t > start + 1.55;
    const bow = ease((t - start + 0.5) / 0.5) * (1 - ease((t - start - 1.9) / 0.6));
    pose(man.rig, blend(STAND, { lean: 0.2, hip: -0.2, spine: 0.24, head: 0.3, r: [-0.1, 0, 0.09, -0.1], l: [-0.1, 0, 0.09, -0.1] }, bow));
    stand(officer, x, z + 0.66, Math.PI);
    pose(officer, { ...STAND, lean: 0.12 * k, hip: -0.12 * k, spine: 0.08, head: 0.12 });
    man.medal.visible = gone;
    held.visible = !gone;
    man.rig.group.updateWorldMatrix(true, true);
    const neck = man.rig.bones.headBone.getWorldPosition(new THREE.Vector3());
    // 胸の前 → 頭の上 → 首の横
    const lift = Math.sin(Math.PI * Math.min(1, k * 1.05));
    const hand = (s: number): THREE.Vector3 => {
      if (gone) return V(x + s * mix(0.09, 0.2, ease((t - start - 1.55) / 0.5)), mix(neck.y - 0.02, 1.0, ease((t - start - 1.55) / 0.5)), mix(neck.z + 0.05, z + 0.5, ease((t - start - 1.55) / 0.5)));
      return V(x + s * mix(0.09, 0.13, lift), mix(1.2, neck.y - 0.02, k) + 0.26 * lift, mix(z + 0.4, neck.z + 0.05, k));
    };
    const [a, b] = [hand(-1), hand(1)];
    grab(officer, b, a);
    if (gone) return;
    const low = a.clone().add(b).multiplyScalar(0.5).add(V(0, -0.24, mix(0.03, 0.17, k)));
    heldDisc.position.copy(low);
    heldDisc.rotation.set(Math.PI / 2, 0, 0);
    [a, b].forEach((h, i) => {
      const band = bands[i];
      const d = h.clone().sub(low);
      band.position.copy(h).add(low).multiplyScalar(0.5);
      band.scale.y = d.length();
      band.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
    });
  };
  const ribbonOf = (mine: boolean) => { bands.forEach((b) => { b.material = mine ? mats.red : mats.violet; }); for (const d of [heldDisc, ...onTray]) (d.children[0] as THREE.Mesh).material = mine ? mats.gold : mats.silver; };
  /** メダルのお盆を持って、役員のななめ後ろに立つ */
  const carryTray = (x: number, side: number) => {
    helper.group.position.set(x + side * 0.72, GROUND, LINE.z + 1.15);
    helper.group.rotation.y = Math.PI + side * 0.35;
    helper.pose(null, 0.5, 0.04, 1.0);
    const yaw = helper.group.rotation.y;
    tray.position.set(x + side * 0.72 + Math.sin(yaw) * 0.34, 1.05, LINE.z + 1.15 + Math.cos(yaw) * 0.34);
    tray.rotation.y = yaw;
  };

  // --- 記念写真の並び。両校が1人おきに混ざり、4列 ---
  const FRONT = -11.2;
  const ROWS = [{ n: 11, z: FRONT, gap: 0.68 }, { n: 10, z: FRONT - 0.8, gap: 0.7 }, { n: 10, z: FRONT - 1.55, gap: 0.7 }, { n: 9, z: FRONT - 2.25, gap: 0.72 }];
  const shuffle = <T>(list: T[]): T[] => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };
  // 主将たちと盾の選手は、場所を決めておく。ほかは学校ごとにばらして、1人おきに入れる
  const fixed = new Map<string, Man>([['3/4', captain], ['0/5', rival], ...(vice !== captain ? [['0/4', vice] as const] : [])]);
  const rest = { own: shuffle(own.filter((m) => ![...fixed.values()].includes(m))), foe: shuffle(foe.filter((m) => m !== rival)) };
  const spots: { man: Man; row: number; x: number; z: number; k: number }[] = [];
  ROWS.forEach((r, row) => {
    for (let i = 0; i < r.n; i++) {
      const pick = fixed.get(`${row}/${i}`) ?? ((i + row) % 2 ? rest.own.pop() ?? rest.foe.pop() : rest.foe.pop() ?? rest.own.pop());
      if (pick) spots.push({ man: pick, row, x: (i - (r.n - 1) / 2) * r.gap, z: r.z, k: rnd() });
    }
  });
  /** 歩き終えて立った姿（walkStrides の最後と同じ） */
  const ARRIVED: BodyPose = { spine: 0.03, r: [0.02, 0, 0.1, -0.24], l: [0.02, 0, 0.1, -0.24] };
  /** 両ひざを地面につく。sit は、かかとのほうへ腰を落とす角度 */
  const onKnees = (sit: number, lean: number, more: BodyPose): BodyPose => ({ ...more, lean, hip: -sit - lean, knee: Math.PI / 2 + sit, ankle: 1.1, open: 0.16 });
  const facing = (s: (typeof spots)[number]) => -s.x * 0.03;
  /** 写真の構え。w は、立った姿（0）から構え（1）までの進み */
  const photoPose = (s: (typeof spots)[number], t: number, w = 1) => {
    const { rig } = s.man;
    stand(rig, s.x, s.z, facing(s));
    const sway = 0.012 * Math.sin(t * 2.4 + s.k * 6);
    const cheer: BodyPose['r'] = s.k < 0.3 ? [-2.55, 0, 0.2, -0.5] : s.k < 0.55 ? [-0.75, -0.2, 0.2, -2.1] : [-0.5, -0.15, 0.1, -0.8];
    let to: BodyPose = { ...STAND, spine: sway, r: cheer };
    if (s.row === 0) to = onKnees(0.95, 0.02, { spine: 0.02 + sway, head: 0, r: s.k < 0.55 ? [-0.75, -0.2, 0.2, -2.1] : [-0.5, -0.1, 0.1, -0.7], l: [-0.5, -0.1, 0.1, -0.7] });
    else if (s.row === 1) to = onKnees(0.1, 0, { spine: 0.03 + sway, head: 0, r: s.k < 0.5 ? [-0.75, -0.2, 0.2, -2.1] : STAND.r, l: STAND.l });
    else if (s.row === 2) to = crouch(0.2, 0.2, { spine: 0.06 + sway, head: -0.08, r: cheer, l: STAND.l });
    const now = blend(ARRIVED, to, w);
    pose(rig, now);
    // ひざをつく途中は、つま先立ちになる分だけ体が上がる
    rig.group.position.y += Math.max(0, 0.17 * Math.sin(now.lean! + now.hip! + now.knee! + now.ankle!) - 0.08);
  };
  /** 立っている2列は、となりの選手と肩を組む */
  const shoulders = (ready: (s: (typeof spots)[number]) => number) => spots.forEach((s, i) => {
    const q = spots[i + 1];
    if (s.row < 2 || !q || q.row !== s.row || i % 2 || s.man === captain || q.man === captain) return;
    // 2人とも着いてから、腕を回す
    const w = Math.min(ready(s), ready(q));
    if (w <= 0) return;
    s.man.rig.group.updateWorldMatrix(true, true);
    q.man.rig.group.updateWorldMatrix(true, true);
    // 右に立つ人から見て近い肩へ、後ろから手を回す
    const near = [q.man.rig.bones.rShoulderBone, q.man.rig.bones.lShoulderBone].map((b) => b.getWorldPosition(new THREE.Vector3())).sort((a, b) => a.x - b.x);
    const mine = s.man.rig.bones;
    const left = mine.lShoulderBone.getWorldPosition(new THREE.Vector3()).x > mine.rShoulderBone.getWorldPosition(new THREE.Vector3()).x;
    const arm = left ? [mine.lShoulderBone, mine.lElbowBone] : [mine.rShoulderBone, mine.rElbowBone];
    const rest = arm.map((a) => a.quaternion.clone());
    reachHand(s.man.rig, near[0].add(V(0.03, 0.05, -0.05)), left ? 'l' : 'r');
    arm.forEach((a, n) => a.quaternion.slerpQuaternions(rest[n], a.quaternion.clone(), w));
  });
  const edge = ROWS[2].gap * 5 + 0.25;
  const photo = (t: number, ready: (s: (typeof spots)[number]) => number = () => 1) => {
    for (const s of spots) photoPose(s, t, ready(s));
    shoulders(ready);
    coaches.forEach((c, i) => { stand(c, (i ? -1 : 1) * edge, FRONT - 1.35, (i ? 1 : -1) * 0.1); pose(c, { ...STAND, spine: 0.01 }); });
    girls.forEach(({ girl }, i) => { girl.group.position.set((i ? -1 : 1) * (edge + (i ? 0.56 : 1.02)), GROUND, FRONT - 0.95); girl.group.rotation.y = (i ? 1 : -1) * 0.14; girl.pose(null, 0.16, 0.06, 0.5, 0); });
    manager.group.position.set(edge + 0.53, GROUND, FRONT - 1.1);
    manager.group.rotation.y = -0.1;
    manager.pray(0, 0);
    // 旗は後ろの真ん中で、みんなの頭の上に掲げる
    const at = captain.rig.group.position;
    flag.put(V(at.x + 0.19, 0.78, at.z + 0.27), V(0.04, 1, 0.02), RIGHT, t);
    onPole(captain.rig, 0.62, V(0, 0, -0.05));
    for (const [obj, man] of [[shield, vice], [second, rival]] as const) {
      const p = man.rig.group.position;
      obj.position.set(p.x, 0.62, p.z + 0.36);
      obj.rotation.set(-0.08, 0, 0);
      obj.scale.setScalar(0.86);
      grab(man.rig, V(p.x - 0.21, 0.68, p.z + 0.31), V(p.x + 0.21, 0.68, p.z + 0.31));
    }
  };
  // 集まる：列の並びの側から、それぞれの場所へ歩く
  const walks = spots.map((s) => {
    // 遠い人は、もう近くまで来ている所から見せる
    const far = s.man.x * 0.42 + Math.sign(s.man.x) * 1.6 - s.x;
    const x0 = s.x + Math.sign(far) * Math.min(Math.abs(far), 2.9);
    const way = planStrides([{ x: x0, z: s.z - 1.4 + s.k * 2.4 }, { x: s.x, z: s.z }], []);
    const n = strideCount(way);
    const yaw = strideAt(way, n).yaw;
    const swing = Math.atan2(Math.sin(facing(s) - yaw), Math.cos(facing(s) - yaw));
    const moves = s.man !== captain && s.man !== vice && s.man !== rival;
    // 着いたら、その場で足を踏みかえて正面を向き、それから構える
    const steps = Math.max(1, Math.round(Math.abs(swing) / 0.7));
    const arrive = s.k * 1.1 + n * STEP_SEC;
    return { s, way, lag: s.k * 1.1, n, yaw, swing, moves, steps, arrive, turned: arrive + steps * 0.28 };
  });
  const walkOf = new Map(walks.map((w) => [w.s, w]));
  const SETTLE = 0.8;
  /** 構えに入った進み */
  const settled = (s: (typeof spots)[number], t: number) => { const w = walkOf.get(s)!; return w.moves ? ease((t - w.turned + 0.1) / SETTLE) : 1; };
  /** 全員が構え終わる時刻 */
  const gathered = Math.max(...walks.map((w) => (w.moves ? w.turned + SETTLE : 0)));

  const high = (name: string) => (/高校$|高等学校$/.test(name) ? name : `${name}高校`);
  const [mine, theirs] = [high(show.own.name), high(show.foe.name)];
  const flagName = show.spring ? '紫紺の大優勝旗' : '深紅の大優勝旗';
  set({ caps: true });
  inLine(0);
  const capY = faceY(captain.rig);
  const hands = (center: THREE.Vector3, k: number, side: THREE.Vector3, t: number) => { const [b, d] = diagonal(center, k); flag.put(b, d, side, t); };
  const closeOn = (x: number, y: number, dist: number, fov: number, dx: number): Shot => ({ pos: [x + dx, y + 0.05, LINE.z + dist], look: [x, y - 0.27, LINE.z], fov });
  const pan = (group: Man[], a: number, b: number) => (u: number): Shot => {
    const at = mix(group[a].x, group[Math.min(b, group.length - 1)].x, ease(u));
    const s = Math.sign(group[0].x);
    return { pos: [at - s * 1.5, 1.5, LINE.z + 2.1], look: [at + s * 0.25, 1.32, LINE.z], fov: 38 };
  };

  const cuts: Cut[] = [{
    sec: 6.4, title: show.title, sub: `閉会式　優勝 ${mine}`, sound: 'CHEER', enter: () => { set({ caps: true }); medals(0, 0); inLine(0); },
    cam: glide({ pos: [-7, 11, 13], look: [0, 1.5, -17], fov: 46 }, { pos: [0, 5.2, 3.5], look: [0, 1.6, -18], fov: 46 }),
  }, {
    sec: 5.4, text: `決勝は <b>${show.score[0]} - ${show.score[1]}</b>。戦い終えた両校が、内野に整列しました。`, enter: () => set({ caps: true }), tick: (t) => inLine(t),
    cam: glide({ pos: [-7.5, 1.7, LINE.z + 3.6], look: [-3, 1.25, LINE.z], fov: 42 }, { pos: [6.2, 1.7, LINE.z + 3.2], look: [4, 1.25, LINE.z], fov: 42 }),
  }, {
    sec: Math.min(5.4, strideCount(goWay) * STEP_SEC), who: '場内アナウンス', text: `「優勝、${show.own.prefecture}、<b>${mine}</b>」`, sound: 'APPLAUSE', enter: () => set({ officer: true, flag: true }),
    tick: (t) => {
      inLine(t, captain);
      const n = strideCount(goWay);
      carry(t, goWay, Math.max(0, n - 5.4 / STEP_SEC));
      captain.rig.group.position.y += GROUND;
      stand(officer, GIVE.x, GIVE.z, Math.PI);
      pose(officer, { ...STAND, spine: 0.03 });
      hands(V(0, 1.26, GIVE.z - 0.27), 0.35, LEFT, t);
      onPole(officer, 0.78, V(0, 0, 0.05));
    },
    cam: glide({ pos: [2.9, 1.75, -4.2], look: [0.5, 1.2, -10.5], fov: 40 }, { pos: [2.5, 1.6, -4.4], look: [0.1, 1.25, -7.6], fov: 40 }),
  }, {
    // 一礼して、両手で受け取る
    sec: 6.4, text: `${flagName}が、<b>${captain.player.name.family}主将</b>の手へ――。`, enter: () => set({ officer: true, flag: true }),
    tick: (t) => {
      inLine(t, captain);
      const bow = ease((t - 0.3) / 0.5) * (1 - ease((t - 1.3) / 0.5));
      const k = ease((t - 2.3) / 1.4);
      stand(captain.rig, TAKE.x, TAKE.z, 0);
      stand(officer, GIVE.x, GIVE.z, Math.PI);
      const give = ease((t - 2) / 0.6) * (1 - ease((t - 3.9) / 0.6));
      pose(captain.rig, blend({ ...STAND, head: 0.02, lean: 0.14 * give, hip: -0.14 * give, spine: 0.16 * give }, BOW, bow));
      pose(officer, { ...STAND, lean: 0.14 * give, hip: -0.14 * give, spine: 0.03 + 0.15 * give, head: 0.05 });
      // 竿は、渡す人の胸の前から、受け取る人の胸の前へ動く
      hands(V(0, 1.26, mix(GIVE.z - 0.27, TAKE.z + 0.27, k)), 0.35 * (1 - ease((t - 1.6) / 0.8)), RIGHT, t);
      onPole(captain.rig, 0.72, V(0, 0, -0.05), ease((t - 2) / 0.6));
      onPole(officer, 0.72, V(0, 0, 0.05), 1 - ease((t - 3.3) / 0.6));
    },
    cam: glide({ pos: [2.9, 1.65, -3.9], look: [0.25, 1.35, -6.8], fov: 42 }, { pos: [2.2, 1.55, -3.7], look: [0.3, 1.42, -6.9], fov: 42 }),
  }, {
    sec: 5.2, plate: { main: `${captain.player.name.family} ${captain.player.name.given}`, sub: `優勝 ${mine}　主将（${captain.player.grade}年）` }, sound: ['CHEER', 'APPLAUSE'], enter: () => set({ flag: true }),
    tick: (t) => {
      inLine(t, captain);
      stand(captain.rig, TAKE.x, TAKE.z, 0);
      const k = ease((t - 0.6) / 1.6);
      pose(captain.rig, { ...STAND, spine: -0.03 * k, head: -0.04 * k });
      hands(V(mix(0, 0.04, k), 1.26, TAKE.z + 0.27), k, RIGHT, t);
      onPole(captain.rig, mix(0.72, 0.9, k), V(0, 0, -0.05));
    },
    cam: glide({ pos: [-0.3, 1.5, TAKE.z + 2.5], look: [0.2, 1.55, TAKE.z], fov: 40 }, { pos: [-0.5, 1.15, TAKE.z + 3.3], look: [0.35, 1.72, TAKE.z], fov: 44 }),
  }, {
    sec: Math.min(4.4, strideCount(backWay) * STEP_SEC), text: '旗を高く掲げて、仲間の待つ列へ。', sound: 'APPLAUSE', enter: () => set({ flag: true }),
    tick: (t) => {
      inLine(t, captain);
      const at = carry(t, backWay, 0.6);
      captain.rig.group.position.y += GROUND;
      const ahead = V(Math.sin(at.yaw), 0, Math.cos(at.yaw));
      const base = V(at.x, 0.26, at.z).addScaledVector(ahead, 0.18);
      flag.put(base, V(0, 1, 0).addScaledVector(ahead, 0.1), LEFT, t);
      onPole(captain.rig, 1.02, ahead.multiplyScalar(-0.05));
    },
    cam: glide({ pos: [3.0, 1.45, -14.5], look: [0.5, 1.6, -7], fov: 42 }, { pos: [3.0, 1.5, -14.9], look: [1.7, 1.65, -11], fov: 50 }),
  }, {
    sec: 4.8, text: `優勝盾は、<b>${vice.player.name.family}選手</b>が受け取りました。`, sound: 'APPLAUSE', enter: () => set({ officer: true, shield: true }), tick: (t) => { inLine(t, vice); handShield(shield, vice, t); },
    cam: glide({ pos: [2.3, 1.6, -4.4], look: [0.1, 1.22, -6.9], fov: 38 }, { pos: [1.75, 1.5, -5.0], look: [0.0, 1.27, -7.1], fov: 38 }),
  }, {
    sec: 4.8, text: `準優勝、<b>${theirs}</b>。最後まで戦い抜いた相手にも、大きな拍手が送られます。`, sound: 'APPLAUSE', enter: () => set({ officer: true, second: true }), tick: (t) => { inLine(t, rival); handShield(second, rival, t); },
    cam: glide({ pos: [-2.3, 1.6, -4.4], look: [-0.1, 1.22, -6.9], fov: 38 }, { pos: [-1.75, 1.5, -5.0], look: [0.0, 1.27, -7.1], fov: 38 }),
  }, {
    sec: 5.4, text: '続いて、メダルの授与です。', enter: () => { set({ officer: true, helper: true, held: true }); medals(0, 0); ribbonOf(true); }, tick: (t) => { inLine(t, captain); stand(captain.rig, captain.x, LINE.z, 0); award(captain, t, 1.3); carryTray(captain.x, 1); },
    cam: glide({ pos: [captain.x - 1.3, 1.72, LINE.z + 2.1], look: [captain.x + 0.3, 1.26, LINE.z + 0.3], fov: 40 }, { pos: [captain.x - 1.25, 1.66, LINE.z + 1.4], look: [captain.x + 0.1, 1.34, LINE.z + 0.28], fov: 40 }),
  }, {
    // 首に掛かったメダルに、寄る
    sec: 4.2, text: '金色のメダルが、胸に光る。', sound: 'CHEER', enter: () => { set(); medals(1, 0); }, tick: (t) => { inLine(t); pose(captain.rig, { ...STAND, head: 0.34 * ease((t - 0.5) / 0.6) * (1 - ease((t - 2.5) / 0.6)) }); },
    cam: glide(closeOn(captain.x, capY, 1.75, 31, -0.5), closeOn(captain.x, capY, 1.5, 30, -0.3)),
  }, {
    sec: 5.2, text: '一人、また一人。背番号に関係なく、全員の首へ。', sound: 'APPLAUSE', enter: () => { const i = Math.min(4, own.length - 1); set({ officer: true, helper: true, held: true }); medals(i, 0); ribbonOf(true); },
    tick: (t) => { const i = Math.min(4, own.length - 1); inLine(t, own[i]); stand(own[i].rig, own[i].x, LINE.z, 0); award(own[i], t, 1.5); carryTray(own[i].x, 1); },
    cam: pan(own, 0, 3),
  }, {
    sec: 5.2, text: `${theirs}の選手たちにも、準優勝のメダルが贈られました。`, sound: 'APPLAUSE', enter: () => { const i = Math.min(2, foe.length - 1); set({ officer: true, helper: true, held: true }); medals(own.length, i); ribbonOf(false); },
    tick: (t) => { const i = Math.min(2, foe.length - 1); inLine(t, foe[i]); stand(foe[i].rig, foe[i].x, LINE.z, 0); award(foe[i], t, 1.4); carryTray(foe[i].x, -1); },
    cam: glide({ pos: [foe[0].x + 1.2, 1.6, LINE.z + 2.3], look: [foe[0].x - 0.8, 1.3, LINE.z], fov: 40 }, { pos: [foe[0].x + 0.7, 1.55, LINE.z + 2.0], look: [foe[0].x - 1.1, 1.32, LINE.z], fov: 38 }),
  }, {
    sec: 5.4, text: 'ともに戦った夏を、忘れない。'.replace('夏', show.spring ? '春' : '夏'), sound: 'CHEER', enter: () => { set(); medals(own.length, foe.length); }, tick: (t) => inLine(t), cam: pan(own, 1, 12),
  }, {
    sec: Math.max(5.6, gathered + 0.3), who: 'カメラマン', text: '「両校の皆さん、いっしょに撮りましょう！　まざって、まざって！」', enter: () => { set({ photo: true, flag: true, shield: true, second: true }); medals(own.length, foe.length); },
    tick: (t) => {
      photo(t, (s) => settled(s, t));
      for (const { s, way, lag, moves, yaw, swing, steps, arrive, turned } of walks) {
        if (!moves || t >= turned) continue;
        const { rig } = s.man;
        if (t < arrive) {
          walkStrides(rig, way, (t - lag) / STEP_SEC);
          rig.group.position.y += GROUND;
          continue;
        }
        const u = (t - arrive) / (turned - arrive);
        rig.group.rotation.y = yaw + swing * ease(u);
        // 左右の足を代わるがわる上げる
        const at = u * steps;
        const up = 0.26 * Math.sin(Math.PI * (at % 1)) ** 2;
        const b = rig.bones;
        const [hip, knee, ankle] = Math.floor(at) % 2 ? [b.rHipBone, b.rKneeBone, b.rAnkleBone] : [b.lHipBone, b.lKneeBone, b.lAnkleBone];
        hip.rotation.x -= up;
        knee.rotation.x += up * 2;
        ankle.rotation.x -= up;
      }
    },
    cam: glide({ pos: [-3.6, 2.5, -4.4], look: [-0.3, 1.1, FRONT - 1], fov: 42 }, { pos: [-1.6, 2.3, -4.0], look: [0, 1.3, FRONT - 1], fov: 42 }),
  }, {
    sec: 3.6, who: 'カメラマン', text: '「撮りますよー！　はい、<b>チーズ！</b>」', sound: 'ROAR', enter: () => { set({ photo: true, flag: true, shield: true, second: true }); medals(own.length, foe.length); }, tick: (t) => photo(t),
    cam: glide({ pos: [0, 2.0, -3.6], look: [0, 1.35, FRONT - 1], fov: 34 }, { pos: [0, 2.0, -4.2], look: [0, 1.4, FRONT - 1], fov: 34 }),
  }, {
    sec: 8, sound: ['SHUTTER', 'APPLAUSE'], photo: { main: `優勝 ${mine}`, sub: `準優勝 ${theirs}`, date: show.date }, enter: () => { set({ photo: true, flag: true, shield: true, second: true }); medals(own.length, foe.length); photo(0.4); },
    cam: () => ({ pos: [0, 2.05, -3.5], look: [0, 1.27, FRONT - 1], fov: 34 }),
  }];
  return {
    scene, cuts,
    dispose() {
      smiles.forEach((s) => s.dispose());
      casts.forEach((c) => c.dispose());
      office.dispose();
      [...girls.map((g) => g.girl), helper, manager].forEach((g) => g.dispose());
      disposeObjectGroup(field);
      scene.remove(field);
      disposeScene(scene);
    },
  };
}
