import { graphics, graphicsLevel, type GraphicsLevel } from './graphicsQuality';
import { CPU_CANVAS } from './cpuCanvas';
import { playerStyle } from './uniformStyle';
import * as THREE from 'three';
import type { Player, TrainingMenu, UniformDesign } from '../core/types';
import { buildBaseballField, disposeObjectGroup } from './match3d';
import { buildSky } from './stadiumParts';
import { PRACTICE_STADIUMS } from './stadium';
import { clothSampling } from './celStyle';
import { stillTexture } from './lightTexture';
import { SCHOOL_HOUSE, SCHOOL_LEAVES, schoolNetMaterial } from './schoolGround';
import { buildCampGround, buildMealTable, lodgeFront, moveSteam } from './campScene';
import { Mesher, NET_TILE_M } from './meshKit';
import { calcHumanRunCadenceRadPerSec, createFielderAssetPool, THROW_RELEASE_P, type AnimatedFielder3D, type FielderAssetPool } from './fielderRig';
import { create3DBatterRig, type AnimatedBatter3D } from './batterRig';
import { create3DPitcherRig, createRealisticOfficial, type PlayerStyleOptions } from './matchPlayers';
import { pitchVelocity } from '../core/abilities';
import {
  buildBallFence, buildBarbell, buildBatStand, buildBench, buildBlackSoil, buildCapsule, buildDome, buildIceBox, buildIcePack, buildLadder, buildLightPool, buildLightTower,
  buildPowerRack, buildProteinTable, buildRotorMachine, buildShaker, buildSoilPile, buildSpeedBoard, buildSpeedGun, buildTent, CAPSULE_BED_Y, disposeProps,
  LADDER_STEP_M, poseBody, takeOffGlove, throwHand,
} from './practiceItems';
import { PITCH_RELEASE_MS, PITCH_TOTAL_MS, pitcherPhaseAtMs } from './pitcherMotion';

/**
 * メイン画面の背景。自校のグラウンドで、部員が「練習指示」どおりの練習をしている3Dの風景。
 * 見せるための動きだけを扱う（試合の判定・物理とは関係しない）。
 */

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
/** null は全体を見渡す視点。item: は、買った道具を使っている所 */
export type PracticeFocus = TrainingMenu | `item:${string}` | null;

export interface PracticeInput {
  groups: ReadonlyMap<TrainingMenu, Player[]>;
  jersey: Record<string, number>;
  uniform: UniformDesign;
  season: Season;
  /** 買った道具・設備の id */
  owned: readonly string[];
  /** 合宿の間。校舎の代わりに合宿所が見え、道具の代わりに食堂と宿を映す */
  camp?: boolean;
}
/** 合宿の間だけ見られる所（item: の後ろに付ける） */
export const CAMP_VIEWS = { camp_meal: { icon: '🍚', label: '食事', note: 'たくさん食べるのも、合宿の大事な練習です' }, camp_lodge: { icon: '🏠', label: '合宿所', note: '練習が終わったら、ここへ帰ります' } } as const;

interface Tag { player: Player; at: (out: THREE.Vector3) => void }
/** height は、見ている所で画面の縦に入る長さ（m） */
interface Shot { pos: [number, number, number]; look: [number, number, number]; height: number; sway?: number }
interface Station { root: THREE.Group; tags: Tag[]; shot: Shot; update: (t: number, dt: number) => void; /** 動きを追う場面だけ。向ける所を look に入れ、縦に入る長さを返す */ track?: (cam: THREE.Vector3, look: THREE.Vector3, t: number) => number }
/** 道具を使う所。menu があれば、その練習場所をそのまま映す */
interface ItemView { menu?: TrainingMenu; root?: THREE.Group; tags: Tag[]; shot: Shot; night?: boolean; update?: (t: number, dt: number) => void }

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => { const u = clamp01(v); return u * u * (3 - 2 * u); };

const HOLD_SEC = 9;
const FRAME_MS = 1000 / 32;
const BATTER_SPOT = { x: -0.92, z: 0.18 };

/** 打者の動き。sinceHit は球を捉えた瞬間を 0 とした秒 */
function batterPhase(sinceHit: number): number {
  if (sinceHit < -1.5) return 0;
  if (sinceHit < -0.5) return ease(sinceHit + 1.5) * 0.4316;
  if (sinceHit < -0.24) return 0.4316 + ((sinceHit + 0.5) / 0.26) ** 2 * 0.1084;
  if (sinceHit < 0) return 0.54 + ((sinceHit + 0.24) / 0.24) ** 1.55 * 0.2968;
  if (sinceHit < 0.38) return 0.8368 + (1 - (1 - sinceHit / 0.38) ** 2) * 0.1632;
  if (sinceHit < 1.3) return 1;
  return 1 - ease((sinceHit - 1.3) / 1.1);
}

/** a から b へ sec 秒かけて飛ぶ球の、u（0〜1）の位置。peak は山の高さ */
function arc(out: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, u: number, peak: number): void {
  out.lerpVectors(a, b, u);
  out.y += 4 * peak * u * (1 - u);
}

/** 季節の光の色。画面の上・途中（at の高さ。上が0）・下 */
const TINTS: Record<Season, { top: number; mid: number; bottom: number; at: number } | null> = {
  spring: { top: 0xffe9f1, mid: 0xfff4f8, bottom: 0xffffff, at: 0.5 },
  summer: null,
  autumn: { top: 0xffc489, mid: 0xffe3bf, bottom: 0xffd9a8, at: 0.6 },
  winter: { top: 0xcfdaea, mid: 0xdbe4f0, bottom: 0xe6edf6, at: 0.5 },
};

/**
 * 季節の光。描き終わった絵の全体に色を掛ける。
 * CSS の mix-blend-mode で3Dの上に重ねると、スマホで画面がちらつくことがあるので、3Dの中で掛ける
 */
function buildTint(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { top: { value: new THREE.Vector3() }, mid: { value: new THREE.Vector3() }, bottom: { value: new THREE.Vector3() }, at: { value: 0.5 } },
    vertexShader: 'varying float down; void main() { down = 0.5 - position.y * 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; uniform float at; varying float down; void main() { gl_FragColor = vec4(down < at ? mix(top, mid, down / at) : mix(mid, bottom, (down - at) / (1.0 - at)), 1.0); }',
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.SrcColorFactor,
  }));
  mesh.renderOrder = 1000;
  mesh.frustumCulled = false;
  return mesh;
}

const keyOf = (input: PracticeInput): string =>
  JSON.stringify([input.season, !!input.camp, input.uniform, input.owned, [...input.groups].map(([m, l]) => [m, l.map((p) => [p.id, p.position, input.jersey[p.id], p.forms])])]);

/** 画面の描き直しと操作に、順番を譲る */
const breath = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)));

export class PracticeScene {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(24, 2.4, 0.5, 900);
  private field: THREE.Group | null = null;
  /** 合宿所の景色と、その季節 */
  private campGround: THREE.Group | null = null;
  private campSeason: Season | null = null;
  private pool: FielderAssetPool | null = null;
  private disposers: (() => void)[] = [];
  private stations = new Map<TrainingMenu, Station>();
  private items = new Map<string, ItemView>();
  /** 校庭に置いたままの大きな設備 */
  private facilities = new THREE.Group();
  private towers: ((glow: number) => void)[] = [];
  private owned = new Set<string>();
  private groups: ReadonlyMap<TrainingMenu, Player[]> = new Map();
  /** 練習場所に出ている部員。道具の所には、なるべく出ていない部員を呼ぶ */
  private busy = new Set<string>();
  private readonly ballGeo = new THREE.SphereGeometry(0.075, 12, 8);
  private readonly ballMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  /** 輪郭線。遠くから見渡すときは見えないので描かない */
  private outlines: THREE.Object3D[] = [];
  private quality = 1;
  private slow = 0;
  private readonly tint = buildTint();
  private flakes: THREE.Points | null = null;
  private flakeFall = 0;
  private flakeSize = 0;
  private host: HTMLElement | null = null;
  private tagLayer: HTMLElement | null = null;
  private tagEls: HTMLElement[] = [];
  private key = '';
  private season: Season | null = null;
  private focus: PracticeFocus = null;
  private focusAt = 0;
  private holdSec = HOLD_SEC;
  private clock = 0;
  private last = 0;
  private raf = 0;
  /** first は、画面に出した直後の1回（場面が切り替わったわけではない） */
  onFocus: (f: PracticeFocus, first: boolean) => void = () => undefined;
  /** 作っている回の番号。新しく作り直すとき・片づけるときに進め、古い回をやめさせる */
  private job = 0;
  private ready = false;
  private onReady: () => void = () => undefined;
  /** 作っている間に選ばれた場所 */
  private asked: PracticeFocus = null;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'practice-canvas';
    const sun = new THREE.DirectionalLight(0xfff7e8, 2.5);
    sun.position.set(-20, 52, -26);
    this.scene.add(sun, new THREE.HemisphereLight(0x90caf9, 0x4a3f36, 1.25), new THREE.AmbientLight(0xffffff, 0.45));
    this.scene.add(this.facilities, this.tint);
  }

  // -------------------------------------------------------------------------
  // 画面への取り付け
  // -------------------------------------------------------------------------
  /**
   * 画面に取り付ける。前と同じ内容ならすぐに映る。そうでなければ、画面の操作を止めないよう少しずつ作り、
   * できたら host に映して onReady を呼ぶ（それまで host には何も足さない）
   */
  mount(host: HTMLElement, input: PracticeInput, onReady: () => void = () => undefined): void {
    this.host = host;
    this.onReady = onReady;
    const key = keyOf(input);
    if (key !== this.key) {
      this.key = key;
      this.ready = false;
      this.asked = null;
      cancelAnimationFrame(this.raf);
      void this.prepare(input, ++this.job);
    } else if (this.ready) this.attach();
  }

  /** この内容なら、作り直さずにすぐ映せるか */
  fits(input: PracticeInput): boolean {
    return this.ready && keyOf(input) === this.key;
  }

  private attach(): void {
    const host = this.host!;
    this.tagLayer?.remove();
    this.tagLayer = document.createElement('div');
    this.tagLayer.className = 'practice-tags';
    host.prepend(this.canvas, this.tagLayer);
    if (!this.order().includes(this.focus)) this.focus = null;
    this.resize();
    this.show(this.focus, true);
    cancelAnimationFrame(this.raf);
    this.last = 0;
    this.draw(0);
    this.raf = requestAnimationFrame(this.loop);
    this.onReady();
  }

  /** 少しずつ作る。区切りごとに画面へ処理を返し、途中でやめることになったら抜ける */
  private async prepare(input: PracticeInput, job: number): Promise<void> {
    const stopped = async (): Promise<boolean> => {
      await breath();
      return job !== this.job;
    };
    try {
      if (await stopped()) return;
      if (!this.field) {
        const sky = buildSky();
        if (await stopped()) return disposeObjectGroup(new THREE.Group().add(sky));
        this.field = buildBaseballField(PRACTICE_STADIUMS.schoolGround);
        this.scene.add(sky, this.field);
        if (await stopped()) return;
      }
      this.dressCamp(input);
      if (await stopped()) return;
      for (const step of this.build(input)) {
        step();
        if (await stopped()) return;
      }
      await this.warm(stopped);
      if (job !== this.job) return;
      this.ready = true;
      if (this.host?.isConnected) this.attach();
      if (this.asked) this.select(this.asked);
    } catch (e) {
      if (job !== this.job) return;
      console.error(e);
      this.key = '';
    }
  }

  /** シェーダと絵を、先に少しずつ描画の装置へ送っておく（最初の1コマで固まらないように） */
  private async warm(stopped: () => Promise<boolean>): Promise<void> {
    this.renderer.compile(this.scene, this.camera);
    // compileAsync は、待つ間に片づけるとエラーになり終わらないので、自分で待つ。
    // 聞くまで作り始めない機種があるので、毎回すべてに聞く（途中で打ち切ると1つずつになって遅い）
    let left = 1;
    while (left) {
      if (await stopped()) return;
      left = (this.renderer.info.programs ?? []).filter((p) => !(p as unknown as { isReady(): boolean }).isReady()).length;
    }
    const found = new Set<THREE.Texture>();
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
        const values = [...Object.values(mat), ...Object.values((mat as THREE.ShaderMaterial).uniforms ?? {}).map((u) => u.value)];
        for (const v of values) if (v instanceof THREE.Texture && v.image) found.add(v);
      }
    });
    let from = performance.now();
    for (const t of found) {
      this.renderer.initTexture(t);
      if (performance.now() - from < 8) continue;
      if (await stopped()) return;
      from = performance.now();
    }
  }

  /** 見渡した所の、小さな絵（約0.6MB）。3Dを片づけた後、次にできるまでの間に見せる */
  still(): HTMLCanvasElement | null {
    if (!this.ready || this.renderer.getContext().isContextLost()) return null;
    this.show(null, true);
    this.draw(0);
    const out = document.createElement('canvas');
    out.width = 640;
    out.height = Math.max(1, Math.round((640 * this.canvas.height) / this.canvas.width));
    out.getContext('2d')?.drawImage(this.canvas, 0, 0, out.width, out.height);
    return out;
  }

  /** 見て回る順。練習場所のあとに、買った道具を見せる */
  private order(): PracticeFocus[] {
    return [null, ...this.stations.keys(), ...[...this.items.keys()].map((id) => `item:${id}` as const)];
  }

  /** 次の道具へ */
  nextItem(): void {
    const all = this.order().filter((f) => f?.startsWith('item:'));
    if (all.length) this.select(all[(all.indexOf(this.focus) + 1) % all.length]);
  }

  private item(f: PracticeFocus = this.focus): ItemView | null {
    return f?.startsWith('item:') ? this.items.get(f.slice(5)) ?? null : null;
  }

  /** ボタンで選んだときは、自動の切り替えをしばらく待つ */
  select(f: PracticeFocus): void {
    if (!this.ready) {
      this.asked = f;
      return;
    }
    if (!this.order().includes(f)) return;
    this.show(f);
    this.holdSec = HOLD_SEC * 2.5;
  }

  dispose(): void {
    this.job++;
    this.ready = false;
    cancelAnimationFrame(this.raf);
    this.clearActors();
    this.clearFlakes();
    disposeObjectGroup(this.scene);
    this.ballGeo.dispose();
    this.ballMat.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }

  private drawnLevel: GraphicsLevel = graphicsLevel();
  private resize(): void {
    this.drawnLevel = graphicsLevel();
    const h = this.host!;
    const [w, ht] = [h.clientWidth || 800, h.clientHeight || 340];
    const shown = h.getBoundingClientRect().width / w || 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75, graphics().maxPixelRatio) * shown * this.quality);
    this.renderer.setSize(w, ht);
    this.camera.aspect = w / ht;
  }

  private show(f: PracticeFocus, first = false): void {
    this.focus = f;
    this.focusAt = this.clock;
    this.cut = true;
    this.holdSec = HOLD_SEC;
    const item = this.item(f);
    for (const [m, st] of this.stations) st.root.visible = f === null || f === m || item?.menu === m;
    for (const it of this.items.values()) if (it.root) it.root.visible = it === item;
    // 夜間照明を見せるときだけ、日を落として灯をつける。選手は灯に照らされているので暗くしない
    this.renderer.toneMappingExposure = item?.night ? 0.3 : 1.18;
    this.towers.forEach((glow) => glow(item?.night ? 1 : 0));
    for (const o of this.outlines) o.visible = f !== null;
    this.tagEls.forEach((e) => e.remove());
    const tags = item ? item.tags : f ? this.stations.get(f as TrainingMenu)!.tags : [];
    this.tagEls = tags.map(({ player }) => {
      const b = document.createElement('button');
      b.className = 'practice-tag';
      b.dataset.act = 'pl-detail';
      b.dataset.id = player.id;
      b.textContent = player.name.family;
      this.tagLayer?.append(b);
      return b;
    });
    this.onFocus(f, first);
  }

  private next(): void {
    const order = this.order();
    this.show(order[(order.indexOf(this.focus) + 1) % order.length]);
  }

  private readonly loop = (now: number): void => {
    if (!this.canvas.isConnected) return; // 別の画面へ移ったら止まる
    this.raf = requestAnimationFrame(this.loop);
    if (this.last && now - this.last < FRAME_MS - 2) return;
    const dt = this.last ? Math.min(0.06, (now - this.last) / 1000) : 0.016;
    // 描くのが追いつかない機種では、画素数を減らす
    this.slow = dt > 0.045 ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.slow > 40 && this.quality > 0.55) {
      this.quality *= 0.8;
      this.slow = 0;
      this.resize();
    }
    this.last = now;
    this.clock += dt;
    if (this.clock - this.focusAt > this.holdSec) this.next();
    const h = this.host!;
    if (h.clientWidth && (this.drawnLevel !== graphicsLevel() || Math.abs(this.camera.aspect - h.clientWidth / h.clientHeight) > 0.01)) this.resize();
    this.draw(dt);
    this.placeTags();
  };

  private draw(dt: number): void {
    for (const st of this.stations.values()) if (st.root.visible) st.update(this.clock, dt);
    this.item()?.update?.(this.clock, dt);
    this.moveCamera(dt);
    this.moveFlakes(dt);
    this.renderer.render(this.scene, this.camera);
  }

  private readonly look = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  private frame = 0;
  private cut = true;
  private moveCamera(dt: number): void {
    const st: { shot: Shot; track?: Station['track'] } | null = this.item() ?? (this.focus ? this.stations.get(this.focus as TrainingMenu)! : null);
    // 見渡す所では、カメラを止める。遠くの線は1画素より細く、少しでも動かすと点いたり消えたりしてちらつく
    const shot: Shot = st?.shot ?? { pos: [6, 6.4, 30], look: [-4, 3.2, -52], height: 25, sway: 0 };
    // 見渡す所は近くに物がないので、写し始める距離を遠くして、奥行きの精度が粗いスマホでも遠くの重なりが崩れないようにする
    this.camera.near = st ? 0.5 : 4;
    const t = this.clock - this.focusAt;
    const sway = Math.sin(t * 0.18) * (shot.sway ?? 1);
    this.camera.position.set(shot.pos[0] + sway * 0.35, shot.pos[1], shot.pos[2]);
    this.want.set(shot.look[0] + sway, shot.look[1], shot.look[2]);
    let height = shot.height * (this.item() ? 1.12 : 1) * (st ? 1 - 0.07 * ease(t / HOLD_SEC) : 0.965);
    if (st?.track) height = st.track(this.camera.position, this.want, this.clock);
    // 切り替えた直後だけすぐ合わせ、あとはカメラマンのように遅れて追う
    const k = this.cut ? 1 : 1 - Math.exp(-dt * 3.2);
    this.cut = false;
    this.look.lerp(this.want, k);
    const fov = 2 * Math.atan(height / 2 / this.camera.position.distanceTo(this.want)) * (180 / Math.PI);
    this.frame += (fov - this.frame) * k;
    this.camera.fov = this.frame;
    // 下と左に文字の枠があるので、見せたい所を少し右上へ寄せる
    const [w, h] = [1000 * this.camera.aspect, 1000];
    // 道具を映すときは、右上の日付にかからないよう真ん中に置く
    this.camera.setViewOffset(w, h, w * (this.item() ? 0.01 : -0.05), h * 0.11, w, h);
    this.camera.lookAt(this.look);
  }

  private readonly tmp = new THREE.Vector3();
  private placeTags(): void {
    const st = this.item() ?? (this.focus ? this.stations.get(this.focus as TrainingMenu) : null);
    if (!st || !this.host) return;
    const [w, h] = [this.host.clientWidth, this.host.clientHeight];
    const placed: { x: number; y: number }[] = [];
    this.tagEls.forEach((el, i) => {
      st.tags[i].at(this.tmp);
      this.tmp.project(this.camera);
      const x = ((this.tmp.x + 1) / 2) * w;
      let y = ((1 - this.tmp.y) / 2) * h;
      // 名札どうしが重なるときは、上へずらす
      for (const p of placed) if (Math.abs(p.x - x) < 62 && Math.abs(p.y - y) < 30) y = p.y - 31;
      placed.push({ x, y });
      const seen = this.tmp.z < 1 && x > 20 && x < w - 20 && y > 40 && y < h - 40;
      el.style.visibility = seen ? 'visible' : 'hidden';
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    });
  }

  // -------------------------------------------------------------------------
  // 部員の配置
  // -------------------------------------------------------------------------
  private clearActors(): void {
    for (const st of this.stations.values()) this.scene.remove(st.root);
    this.stations.clear();
    for (const it of this.items.values()) if (it.root) this.scene.remove(it.root);
    this.items.clear();
    this.facilities.clear();
    this.towers = [];
    this.busy.clear();
    this.outlines = [];
    this.disposers.forEach((d) => d());
    this.disposers = [];
    this.pool?.dispose();
    this.pool = null;
  }

  /** 校舎と合宿所を入れ替える */
  private dressCamp(input: PracticeInput): void {
    const house = this.field!.getObjectByName(SCHOOL_HOUSE);
    if (house) house.visible = !input.camp;
    if (this.campGround && (!input.camp || this.campSeason !== input.season)) {
      this.scene.remove(this.campGround);
      disposeObjectGroup(this.campGround);
      this.campGround = null;
    }
    if (!input.camp || this.campGround) return;
    this.campSeason = input.season;
    this.campGround = buildCampGround(PRACTICE_STADIUMS.schoolGround.center, input.season === 'winter');
    this.scene.add(this.campGround);
  }

  /** 合宿所の食事と、宿の全景 */
  private buildCampItems(jersey: Record<string, number>): void {
    const front = lodgeFront(PRACTICE_STADIUMS.schoolGround.center);
    const MEAL_X = -8;
    const root = new THREE.Group();
    root.position.set(MEAL_X, 0, front + 9);
    this.scene.add(root);
    root.updateMatrixWorld(true);
    const table = this.prop(root, buildMealTable(this.season === 'winter'));
    const at = (x: number, y: number, z: number): [number, number, number] => [x + MEAL_X, y, z + front + 9];
    const view: ItemView & { root: THREE.Group } = { root, tags: [], shot: { pos: at(-3.4, 2.3, 7.4), look: at(0.5, 1.35, -0.4), height: 4.2, sway: 0.4 } };
    this.items.set('camp_meal', view);
    const all = [...this.groups.values()].flat().filter((p) => !p.injury);
    const men = [...all].sort((a, b) => Number(this.busy.has(a.id)) - Number(this.busy.has(b.id))).slice(0, 6).map((p, i) => {
      const f = this.fielder(root, p, jersey);
      const back = i < 4;
      takeOffGlove(f.bones);
      f.group.position.set(back ? [-1.6, -0.55, 0.55, 1.6][i] : [-1.6, 1.6][i - 4], 0, back ? -0.95 : 0.95);
      f.group.rotation.y = back ? 0 : Math.PI;
      view.tags.push({ player: p, at: (out) => { f.bones.headBone.getWorldPosition(out); out.y += 0.42; } });
      return { f, off: i * 0.9 };
    });
    view.update = (t) => {
      moveSteam(table, t);
      for (const { f, off } of men) {
        const c = (t + off) % 3.4;
        // はしを口へ運び、かんで、となりと話す
        const up = ease(c / 0.6) * (1 - ease((c - 1.2) / 0.6));
        f.setMotion({ mode: 'RELAX', cycleRad: 0 });
        poseBody(f.bones, { lean: 0.02, spine: 0.16 - 0.06 * up, head: 0.12 - 0.12 * up, turn: (1 - up) * Math.sin(t * 0.6 + off * 3) * 0.4, hip: -1.44, open: 0.14, knee: 1.5, ankle: 0, r: [-0.62 - 0.3 * up, -0.3 * up, 0.12, -1.0 - 1.15 * up], l: [-0.72, 0, 0.1, -1.15] });
      }
    };
    root.visible = false;
    this.items.set('camp_lodge', { tags: [], shot: { pos: [-28, 5, front + 19.5], look: [-8, 5.4, front], height: 17, sway: 0.8 } });
  }

  /** 部員と道具を置く手順。1つずつ順に行う */
  private *build(input: PracticeInput): Generator<() => void> {
    this.clearActors();
    if (this.season !== input.season) this.applySeason(input.season);
    const u = input.uniform;
    const style: PlayerStyleOptions = playerStyle(u);
    this.pool = createFielderAssetPool(style);
    this.owned = new Set(input.owned);
    this.groups = input.groups;
    const make: Record<TrainingMenu, (l: Player[]) => Station> = {
      BATTING: (l) => this.batting(l, style, input.jersey),
      BUNT: (l) => this.bunting(l, style, input.jersey),
      INFIELD: (l) => this.infield(l, style, input.jersey),
      OUTFIELD: (l) => this.outfield(l, input.jersey),
      PITCHING: (l) => this.pitching(l, style, input.jersey),
      PHYSICAL: (l) => this.running(l, input.jersey),
      REST: (l) => this.resting(l, input.jersey),
    };
    for (const [menu, list] of input.groups) {
      if (!list.length) continue;
      yield () => {
        const st = make[menu](list);
        this.stations.set(menu, st);
        this.scene.add(st.root);
        st.tags.forEach((t) => this.busy.add(t.player.id));
      };
    }
    yield () => (input.camp ? this.buildCampItems(input.jersey) : this.buildItems(style, input.jersey));
    for (const root of [...[...this.stations.values()].map((s) => s.root), this.facilities]) root.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m && !Array.isArray(m) && m.side === THREE.BackSide) this.outlines.push(o);
    });
  }

  /** 道具を置き、片づけの予定に入れる */
  private prop<T extends THREE.Object3D>(parent: THREE.Object3D, o: T, at: [number, number, number] = [0, 0, 0], yaw = 0): T {
    o.position.set(...at);
    o.rotation.y += yaw;
    parent.add(o);
    this.disposers.push(() => disposeProps(o));
    return o;
  }

  /** 道具を使う部員を n 人。menus の順に、ほかの場所に出ていない部員から選ぶ。まだ道具の所に呼んでいない部員を優先する */
  private readonly called = new Set<string>();
  private pick(menus: TrainingMenu[], n: number, first: (p: Player) => boolean = () => true): Player[] {
    const all = menus.flatMap((m) => this.groups.get(m) ?? []).filter((p) => !p.injury || menus.includes('REST'));
    const rank = (p: Player) => (first(p) ? 0 : 4) + (this.called.has(p.id) ? 2 : 0) + (this.busy.has(p.id) ? 1 : 0);
    const out = [...all].sort((a, b) => rank(a) - rank(b)).slice(0, n);
    out.forEach((p) => this.called.add(p.id));
    return out;
  }

  /** 買った道具を校庭に並べ、部員に使わせる */
  private buildItems(style: PlayerStyleOptions, jersey: Record<string, number>): void {
    this.called.clear();
    const has = (id: string) => this.owned.has(id);
    const station = (m: TrainingMenu) => this.stations.get(m);
    /** 道具だけの場所。向き yaw の台の上に組み立て、カメラの位置も台を基準に決める */
    const place = (id: string, at: [number, number, number], yaw: number, shot: Shot, night = false) => {
      const root = new THREE.Group();
      root.position.set(...at);
      root.rotation.y = yaw;
      this.scene.add(root);
      root.updateMatrixWorld(true);
      const w = (p: [number, number, number]) => V(...p).applyMatrix4(root.matrixWorld).toArray() as [number, number, number];
      const view: ItemView & { root: THREE.Group } = { root, tags: [], shot: { ...shot, pos: w(shot.pos), look: w(shot.look) }, night };
      this.items.set(id, view);
      return view;
    };
    const man = (view: { root: THREE.Group; tags: Tag[] }, p: Player, x: number, z: number, yaw = 0, up = 0.42) => {
      const f = this.fielder(view.root, p, jersey);
      f.group.position.set(x, 0, z);
      f.group.rotation.y = yaw;
      view.tags.push({ player: p, at: (out) => { f.bones.headBone.getWorldPosition(out); out.y += up; } });
      return f;
    };

    // --- 打撃 ---
    if (station('BATTING')) {
      const tags = station('BATTING')!.tags;
      if (has('new_bat')) this.items.set('new_bat', { menu: 'BATTING', tags, shot: { pos: [15.6, 1.9, -46.5], look: [11.6, 1.0, -56.4], height: 3.9, sway: 0.4 } });
      if (has('rotor_machine')) this.items.set('rotor_machine', { menu: 'BATTING', tags: [], shot: { pos: [15.4, 2.5, -79.5], look: [18.5, 0.75, -67], height: 4.7, sway: 0.3 } });
      if (has('safety_net')) this.items.set('safety_net', { menu: 'BATTING', tags, shot: { pos: [30.5, 3.0, -45], look: [20.4, 2.1, -76], height: 9.5, sway: 0.8 } });
    } else {
      // 打撃練習の部員がいない日は、道具だけを見せる
      if (has('new_bat')) { const v = place('new_bat', [12, 0, -56], 0, { pos: [2, 1.7, 7], look: [0, 0.6, 0], height: 2.6 }); this.prop(v.root, buildBatStand()); }
      if (has('rotor_machine')) { const v = place('rotor_machine', [18, 0, -72], 0, { pos: [3, 2, 6], look: [0, 1.1, 0], height: 2.8 }); this.prop(v.root, buildRotorMachine().group); }
      if (has('safety_net')) { const v = place('safety_net', [21.5, 0, -84], 0, { pos: [8, 2.6, 26], look: [0, 2, 0], height: 8 }); this.prop(v.root, buildBallFence(-14, 14, 4.6)); }
    }

    // --- 投手 ---
    if (has('speed_gun')) {
      if (station('PITCHING')) this.items.set('speed_gun', { menu: 'PITCHING', tags: station('PITCHING')!.tags, shot: { pos: [-7.6, 2.0, -40.4], look: [-13.4, 1.4, -47.2], height: 3.7, sway: 0.3 } });
      else {
        const v = place('speed_gun', [-13, 0, -44], 0, { pos: [1.5, 1.8, 7], look: [0, 1.2, 0], height: 2.8 });
        this.prop(v.root, buildSpeedBoard().group);
      }
    }

    // --- 黒土 ---
    if (has('black_soil')) {
      this.prop(this.facilities, new THREE.Group().add(buildBlackSoil()));
      this.prop(this.facilities, buildSoilPile(), [-15.2, 0, -10.8], 0.45);
      this.items.set('black_soil', { menu: 'INFIELD', tags: station('INFIELD')?.tags ?? [], shot: { pos: [3, 4.4, 9], look: [-8.6, 0.2, -17], height: 11, sway: 0.6 } });
    }

    // --- 夜間照明 ---
    if (has('night_light')) {
      for (const [x, z] of [[-33, -100], [31, -100], [-50, -34], [50, -34]]) {
        const t = buildLightTower();
        this.prop(this.facilities, t.group, [x, 0, z], Math.atan2(-x, -30 - z));
        t.glow(0);
        this.towers.push(t.glow);
      }
      const pool = this.prop(this.facilities, new THREE.Group().add(buildLightPool()));
      this.towers.push((v) => { pool.visible = v > 0; });
      pool.visible = false;
      this.items.set('night_light', { menu: 'INFIELD', tags: [], night: true, shot: { pos: [2, 3, 14], look: [18, 6.6, -60], height: 25, sway: 1.2 } });
    }

    // --- ドーム ---
    if (has('dome')) {
      const at: [number, number, number] = [-38, 0, -80];
      this.prop(this.facilities, buildDome(), at, 0.42);
      const v = place('dome', at, 0.42, { pos: [3.4, 2.1, 15.5], look: [0.5, 1.7, 0], height: 5.6, sway: 0.5 });
      const men = this.pick(['BATTING', 'INFIELD', 'OUTFIELD', 'PHYSICAL', 'PITCHING'], 2).map((p, i) => {
        const x = [-1.7, 1.7][i];
        const rig = this.batter(v.root, { ...style, jerseyNumber: jersey[p.id], face: p }, x, [1.2, -0.6][i], p.bats === 'L' ? 'L' : 'R');
        if (has('new_bat')) recolorBat(rig.group, i ? 0x2a2d35 : 0xc3cad2);
        v.tags.push({ player: p, at: (out) => { rig.headGroup.getWorldPosition(out); out.y += 0.4; } });
        return { rig, off: i * 1.6 };
      });
      v.update = (t) => men.forEach((m) => m.rig.setPhase(batterPhase(((t + m.off) % 3.4) - 1.6)));
    }

    // --- ラダー ---
    if (has('ladder')) {
      const RUNGS = 16;
      const half = (RUNGS * LADDER_STEP_M) / 2;
      const v = place('ladder', [0, 0, -62], 0, { pos: [3.4, 1.9, 9], look: [0, 0.85, 0], height: 3.5, sway: 0.5 });
      this.prop(v.root, buildLadder(RUNGS));
      const men = this.pick(['OUTFIELD', 'PHYSICAL', 'INFIELD'], 3).map((p, i) => ({ f: man(v, p, 0, 0), off: i * 2.9, cyc: 0 }));
      const SPEED = 2.1;
      const run = (half * 2 + 1.2) / SPEED;
      const CYCLE = 8.7;
      v.update = (t, dt) => {
        for (const m of men) {
          const c = (t + m.off) % CYCLE;
          const g = m.f.group;
          const before = g.position.clone();
          // ラダーを細かい足さばきで抜け、奥を回って列へ戻る
          if (c < run) g.position.set(-half - 0.6 + c * SPEED, 0, 0);
          else {
            const u = (c - run) / (CYCLE - run);
            g.position.set(half + 0.6 - ease(u * 1.15) * (half * 2 + 1.2), 0, -1.7 * Math.sqrt(Math.max(0, Math.sin(Math.min(1, u * 1.15) * Math.PI))));
          }
          const [dx, dz] = [g.position.x - before.x, g.position.z - before.z];
          const speed = Math.hypot(dx, dz) / Math.max(dt, 0.001);
          const inside = c < run;
          // 1マスに1歩ずつ
          m.cyc += inside ? (SPEED * dt * Math.PI) / LADDER_STEP_M : calcHumanRunCadenceRadPerSec(Math.min(speed, 6)) * dt;
          const aim = inside || speed < 0.3 ? Math.PI / 2 : Math.atan2(dx, dz);
          g.rotation.y += shortest(aim - g.rotation.y) * Math.min(1, dt * 9);
          m.f.setMotion(!inside && speed < 0.3 ? { mode: 'READY', cycleRad: t * 2, dtSec: dt } : { mode: 'SPRINT', speedMps: inside ? 3.6 : Math.min(speed, 6), stepLenM: inside ? LADDER_STEP_M : undefined, cycleRad: m.cyc, dtSec: dt });
        }
      };
    }

    // --- ウエイト ---
    if (has('weight_rack')) {
      const v = place('weight_rack', [-38, 0, -29], Math.PI * 0.75, { pos: [3.3, 1.75, 6.2], look: [0.35, 1.15, 0], height: 3.0, sway: 0.4 });
      this.prop(v.root, buildPowerRack());
      this.prop(v.root, buildBench(), [2.5, 0, 0.2], Math.PI / 2);
      const [lifter, helper] = this.pick(['PHYSICAL', 'BATTING', 'INFIELD', 'OUTFIELD'], 2);
      const bar = buildBarbell();
      if (lifter) {
        const f = man(v, lifter, 0, 0);
        takeOffGlove(f.bones);
        f.bones.spineBone.add(bar);
        bar.position.set(0, 0.405, -0.075);
        this.disposers.push(() => disposeProps(bar));
        const mate = helper ? man(v, helper, -1.75, 0.5, 1.75) : null;
        v.update = (t, dt) => {
          const d = 0.5 - 0.5 * Math.cos(t * 1.75);
          f.setMotion({ mode: 'RELAX', cycleRad: 0 });
          poseBody(f.bones, { lean: 0.1 + 0.42 * d, spine: 0.03 + 0.16 * d, head: -0.08 - 0.5 * d, hip: -0.1 - 1.55 * d, open: 0.16 + 0.14 * d, knee: 0.1 + 1.72 * d, ankle: -0.08 - 0.52 * d, r: [0.3, 1.2, 0.9, -2.45], l: [0.3, 1.2, 0.9, -2.45] });
          mate?.setMotion({ mode: 'WATCH', cycleRad: t * 1.5, dtSec: dt });
        };
      } else this.prop(v.root, bar, [0, 1.42, 0.62]);
    }

    // --- 体調ケア。1つのテントに並べる ---
    const care: [number, number, number] = [38, 0, -29];
    if (['icing', 'protein', 'o2_capsule'].some(has)) {
      const yaw = -Math.PI * 0.75;
      const tent = new THREE.Group();
      this.prop(tent, buildTent(8.4, 3.6));
      if (has('icing')) { this.prop(tent, buildBench(1.7, 0x3f72a8), [-2.9, 0, -0.2]); this.prop(tent, buildIceBox(), [-1.65, 0, 0.1], -0.2); }
      if (has('protein')) this.prop(tent, buildProteinTable(), [0, 0, -0.7]);
      if (has('o2_capsule')) this.prop(tent, buildCapsule(), [2.75, 0, -0.3]);
      tent.position.set(...care);
      tent.rotation.y = yaw;
      this.facilities.add(tent);

      if (has('icing')) {
        const v = place('icing', care, yaw, { pos: [-1.5, 1.6, 5.4], look: [-2.75, 1.0, -0.2], height: 2.35, sway: 0.25 });
        // 投げ終えた投手が、肩を冷やしながら座る
        this.pick(['REST', 'PITCHING'], 2, (p) => p.position === 'P').filter((p, i) => i === 0 || p.position === 'P').forEach((p, i) => {
          const f = man(v, p, -3.3 + i * 0.85, 0.22, 0.12 - i * 0.2);
          takeOffGlove(f.bones);
          this.prop(f.bones.spineBone, buildIcePack());
          const old = v.update;
          v.update = (t, dt) => {
            old?.(t, dt);
            const b = Math.sin(t * 1.4 + i * 2) * 0.015;
            f.setMotion({ mode: 'RELAX', cycleRad: 0 });
            poseBody(f.bones, { lean: -0.06, spine: 0.16 + b, head: -0.05, turn: Math.sin(t * 0.5 + i * 2.2) * 0.35, hip: -1.44, open: 0.16, knee: 1.5, ankle: 0, r: [-0.45, 0, 0.12, -0.75], l: i ? [-0.45, 0, 0.12, -0.75] : [-1.0, -0.75, -0.1, -1.75] });
          };
        });
      }
      if (has('protein')) {
        const v = place('protein', care, yaw, { pos: [1.1, 1.65, 5.2], look: [0, 1.12, -0.3], height: 2.5, sway: 0.25 });
        this.pick(['PHYSICAL', 'BATTING', 'INFIELD', 'OUTFIELD', 'PITCHING'], 2).forEach((p, i) => {
          const f = man(v, p, [-1.05, 1.1][i], [0.05, 0][i], [0.45, -0.4][i]);
          takeOffGlove(f.bones);
          const cup = this.prop(throwHand(f.bones), buildShaker(), [0, -0.075, -0.06]);
          const old = v.update;
          v.update = (t, dt) => {
            old?.(t, dt);
            const c = (t + i * 2.6) % 5.2;
            const up = ease(c / 0.7) * (1 - ease((c - 2.7) / 0.7));
            f.setMotion({ mode: 'RELAX', cycleRad: 0 });
            poseBody(f.bones, { lean: 0, spine: 0.03 - 0.1 * up, head: -0.04 - 0.3 * up, turn: (1 - up) * 0.25 * (i ? 1 : -1), hip: -0.06, open: 0.09, knee: 0.12, ankle: -0.06, r: [-0.35 - 0.62 * up, 0.1 - 0.5 * up, 0.12, -1.15 - 1.05 * up], l: [0.05, 0, 0.14, -0.3] });
            // 手首の傾きに関係なく、飲むときだけ傾ける
            cup.rotation.set(1.5 - 0.85 * up, 0, 0);
          };
        });
      }
      if (has('o2_capsule')) {
        const v = place('o2_capsule', care, yaw, { pos: [3.9, 2.25, 4.6], look: [2.7, 0.85, -0.3], height: 2.5, sway: 0.25 });
        const [p] = this.pick(['REST', 'PHYSICAL', 'PITCHING', 'BATTING', 'INFIELD', 'OUTFIELD'], 1, (x) => x.fatigue >= 40);
        if (p) {
          const f = this.fielder(v.root, p, jersey);
          takeOffGlove(f.bones);
          // あお向けに寝かせる。頭は枕のある左
          f.group.position.set(2.75 + 0.86, CAPSULE_BED_Y + 0.13, -0.3);
          f.group.rotation.y = Math.PI / 2;
          v.tags.push({ player: p, at: (out) => out.set(2.75, 1.75, -0.3).applyMatrix4(v.root.matrixWorld) });
          v.update = (t) => {
            f.setMotion({ mode: 'RELAX', cycleRad: 0 });
            poseBody(f.bones, { spine: Math.sin(t * 1.3) * 0.012, hip: -0.05, open: 0.09, knee: 0.08, ankle: 0.3, r: [0.05, 0, 0.14, -0.12], l: [0.05, 0, 0.14, -0.12] });
            f.bones.rigRoot.rotation.x = -Math.PI / 2;
            if (f.bones.shadowMesh) f.bones.shadowMesh.visible = false;
          };
        }
      }
    }
    for (const it of this.items.values()) if (it.root) it.root.visible = false;
  }

  private fielder(root: THREE.Group, p: Player, jersey: Record<string, number>, role = 'SS'): AnimatedFielder3D {
    const f = this.pool!.createFielder(role, jersey[p.id], p);
    if (p.throws === 'L') {
      f.group.scale.x = -1;
      // 体ごと裏返すので、背番号の絵は先に裏返しておく
      const torso = (f.bones.spineBone.children[0].children[0] as THREE.Mesh).material as THREE.ShaderMaterial;
      const tex = torso.uniforms.uMap.value as THREE.CanvasTexture;
      const { width, height } = tex.image as HTMLCanvasElement;
      // もとの絵はほかの選手と共有しているので、裏返した絵を別に作る
      const flipped = clothSampling(stillTexture(width, height, (c) => {
        c.translate(width, 0);
        c.scale(-1, 1);
        c.drawImage(tex.image as HTMLCanvasElement, 0, 0);
      }));
      torso.uniforms.uMap.value = flipped;
      this.disposers.push(() => flipped.dispose());
    }
    root.add(f.group);
    return f;
  }

  private batter(root: THREE.Group, opt: PlayerStyleOptions, x: number, z: number, hands: 'R' | 'L'): AnimatedBatter3D {
    const b = create3DBatterRig(opt);
    b.setHandedness(hands);
    b.group.position.set(x + (hands === 'R' ? BATTER_SPOT.x : -BATTER_SPOT.x), 0.02, z + BATTER_SPOT.z);
    root.add(b.group);
    this.disposers.push(() => b.dispose());
    return b;
  }

  private ball(root: THREE.Group): THREE.Mesh {
    const m = new THREE.Mesh(this.ballGeo, this.ballMat);
    m.visible = false;
    root.add(m);
    return m;
  }

  private static above(g: THREE.Object3D, h = 2.05): (out: THREE.Vector3) => void {
    return (out) => out.set(g.position.x, g.position.y + h, g.position.z);
  }

  /** シートノック。ノッカーが順番に打ち、捕って一塁へ送る */
  private infield(list: Player[], style: PlayerStyleOptions, jersey: Record<string, number>): Station {
    const root = new THREE.Group();
    const spots: Record<string, [number, number]> = { SS: [-9, -33], '2B': [9, -33], '3B': [-17.5, -23.5], '1B': [17.6, -20.6] };
    const slots = ['SS', '1B', '2B', '3B'];
    const picked = list.slice(0, 4);
    const roles: string[] = [];
    // 本職の位置を優先し、残りを空いた位置へ
    for (const p of picked) roles.push(slots.includes(p.position) && !roles.includes(p.position) ? p.position : '');
    roles.forEach((r, i) => { if (!r) roles[i] = slots.find((s) => !roles.includes(s))!; });
    const men = picked.map((p, i) => ({ p, role: roles[i], f: this.fielder(root, p, jersey, roles[i]), cyc: i, home: V(spots[roles[i]][0], 0, spots[roles[i]][1]) }));
    const coach = this.batter(root, { ...style, shirtColor: 0x26324d, undershirtColor: 0x26324d, uniformPattern: 'NORMAL', jerseyNumber: 30 }, 0, 0, 'R');
    const first = men.find((m) => m.role === '1B');
    const takers = men.filter((m) => m !== first);
    if (!takers.length) takers.push(men[0]);
    const ball = this.ball(root);
    const CYCLE = 6.2;
    const HIT = 1.6;
    const reachT = HIT + 1.75;
    const from = V(0, 0.7, -0.4);
    const bag = V(19.0, 1.35, -19.6);
    const spot = V(0, 0, 0);
    const release = V(0, 0, 0);
    let thrown = -1;
    return {
      root,
      tags: men.map((m) => ({ player: m.p, at: PracticeScene.above(m.f.group) })),
      shot: { pos: [7.5, 2.7, 12.5], look: [0, 1.2, -10], height: 6 },
      track: (_cam, look, t) => {
        const c = t % CYCLE;
        const who = takers[Math.floor(t / CYCLE) % takers.length];
        if (c < HIT + 0.05 || c > 5.7) { look.set(-0.6, 1.25, 0); return 4.4; }
        if (c < reachT + 1.35 || !first || first === who) { look.copy(who.f.group.position).setY(1.15); return 5.4; }
        look.set(18.4, 1.3, -19.9);
        return 5;
      },
      update: (t, dt) => {
        const n = Math.floor(t / CYCLE);
        const c = t % CYCLE;
        const who = takers[n % takers.length];
        const side = n % 2 ? 1 : -1;
        spot.copy(who.home).add(V(side * 3.1, 0, 1.2));
        const reach = reachT;
        coach.setPhase(batterPhase(c - HIT));
        const far = first && first !== who ? bag : V(0.7, 1.3, 0.6);
        const rel = reach + 0.35 + 0.95 * THROW_RELEASE_P;
        const fly = 1.05;
        for (const m of men) {
          m.cyc += dt;
          const g = m.f.group;
          if (m === who) {
            const run = ease((c - HIT - 0.25) / 1.3);
            const back = ease((c - reach - 1.7) / 1.1);
            g.position.lerpVectors(m.home, spot, run * (1 - back));
            if (c < HIT + 0.25 || c > reach + 2.8) m.f.setMotion({ mode: 'READY', cycleRad: m.cyc * 2, dtSec: dt });
            else if (c < reach - 0.28) m.f.setMotion({ mode: 'SHUFFLE', cycleRad: m.cyc * 9, dtSec: dt });
            else if (c < reach + 0.3) m.f.setMotion({ mode: 'CATCH_GROUND', dtSec: dt });
            else if (c < reach + 1.4) m.f.setMotion({ mode: 'THROW', throwProgress: clamp01((c - reach - 0.35) / 0.95), hasBall: c < rel, dtSec: dt });
            else m.f.setMotion({ mode: 'SHUFFLE', cycleRad: m.cyc * 8, dtSec: dt });
            const aim = c > reach + 0.3 && c < reach + 1.5 ? Math.atan2(far.x - g.position.x, far.z - g.position.z) : Math.atan2(-g.position.x, -g.position.z);
            g.rotation.y += shortest(aim - g.rotation.y) * Math.min(1, dt * 9);
          } else {
            g.position.copy(m.home);
            const taking = m === first && c > reach + 0.7 && c < rel + fly + 0.4;
            if (m === first) g.position.lerp(V(18.4, 0, -19.9), ease((c - HIT) / 1.2) * (1 - ease((c - rel - fly - 0.6) / 0.8)));
            m.f.setMotion({ mode: taking ? 'STRETCH_1B' : 'READY', cycleRad: m.cyc * 2, dtSec: dt });
            const aim = taking ? Math.atan2(spot.x - g.position.x, spot.z - g.position.z) : Math.atan2(-g.position.x, -g.position.z);
            g.rotation.y += shortest(aim - g.rotation.y) * Math.min(1, dt * 7);
          }
        }
        if (c < rel && thrown === n) thrown = -1;
        ball.visible = true;
        if (c < HIT) ball.visible = false;
        else if (c < reach) {
          const u = (c - HIT) / (reach - HIT);
          ball.position.lerpVectors(from, V(spot.x, 0.25, spot.z + 0.45), 1 - (1 - u) ** 1.35);
          ball.position.y = 0.08 + Math.abs(Math.cos(u * Math.PI * 4.5)) * 0.62 * (1 - u) ** 1.2;
        } else if (c < rel) ball.visible = false;
        else if (c < rel + fly) {
          if (thrown !== n) { who.f.getThrowHandWorldPosition(release); thrown = n; }
          arc(ball.position, release, far, (c - rel) / fly, 0.9);
        } else ball.visible = false;
      },
    };
  }

  /** 打撃ケージ。マシンの球を打つ組と、後ろで順番を待つ組 */
  private batting(list: Player[], style: PlayerStyleOptions, jersey: Record<string, number>): Station {
    const root = new THREE.Group();
    const lanes = [18, 25].slice(0, Math.min(2, list.length));
    const Z = -58;
    const kit = new Mesher();
    const net = new Mesher();
    const rotor = this.owned.has('rotor_machine');
    const fence = this.owned.has('safety_net');
    const newBat = this.owned.has('new_bat');
    const machines: ReturnType<typeof buildRotorMachine>[] = [];
    for (const x of lanes) {
      const [a, b, back, front, top] = [x - 2.7, x + 2.7, Z + 2.6, Z - 2.4, 3];
      for (const px of [a, b]) {
        for (const pz of [back, front]) kit.beam([px, 0, pz], [px, top, pz], 0.07, 0x2f5d4a);
        kit.beam([px, top, back], [px, top, front], 0.07, 0x2f5d4a);
        net.quad([px, 0, back], [px, 0, front], [px, top, front], [px, top, back], 0xffffff, [0, 0, 5 / NET_TILE_M, top / NET_TILE_M]);
      }
      kit.beam([a, top, back], [b, top, back], 0.07, 0x2f5d4a);
      kit.beam([a, top, front], [b, top, front], 0.07, 0x2f5d4a);
      net.quad([a, 0, back], [b, 0, back], [b, top, back], [a, top, back], 0xffffff, [0, 0, 5.4 / NET_TILE_M, top / NET_TILE_M]);
      net.quad([a, top, back], [b, top, back], [b, top, front], [a, top, front], 0xffffff, [0, 0, 5.4 / NET_TILE_M, 5 / NET_TILE_M]);
      // 五角形の代わりの白いベースと、投球マシン
      kit.box([x, 0.01, Z], 0.43, 0.03, 0.43, 0, 0xf4f4ee);
      const mz = Z - 14;
      if (rotor) {
        const m = buildRotorMachine();
        this.prop(root, m.group, [x, 0, mz]);
        machines.push(m);
      } else {
        kit.box([x, 0, mz], 0.7, 0.9, 0.9, 0, 0xc4392f);
        kit.box([x, 0.9, mz], 0.35, 0.5, 1.2, 0, 0x3b4450);
        for (const s of [-1, 1]) kit.box([x + s * 0.3, 0.95, mz + 0.35], 0.12, 0.42, 0.42, 0, 0x1f2429);
      }
      kit.box([x + 1.1, 0, mz], 0.6, 0.5, 0.6, 0, 0x2f6fb0);
    }
    const kitMesh = kit.build();
    const netMesh = net.build();
    (netMesh.material as THREE.Material).dispose();
    netMesh.material = schoolNetMaterial();
    root.add(kitMesh, netMesh);
    const FENCE_Z = -84;
    if (fence) this.prop(root, buildBallFence(7.5, 35.5, 4.6), [0, 0, FENCE_Z]);
    if (newBat) this.prop(root, buildBatStand(), [10.9, 0, Z + 3.6], 0.3);
    const BATS = [0xc3cad2, 0x2a2d35];
    const hitters = lanes.map((x, i) => {
      const p = list[i];
      const hands = p.bats === 'L' ? 'L' as const : 'R' as const;
      const rig = this.batter(root, { ...style, jerseyNumber: jersey[p.id], face: p }, x, Z, hands);
      if (newBat) recolorBat(rig.group, BATS[i]);
      return { p, x, off: i * 2.1, rig, feed: this.ball(root) };
    });
    // 新しいバットがあれば、待つ間も素振りをする
    const next = list.slice(lanes.length, lanes.length + 2);
    const swingers = (newBat ? next : []).map((p, i) => {
      const rig = this.batter(root, { ...style, jerseyNumber: jersey[p.id], face: p }, 13.2 - i * 3.1, Z + 0.6 + i * 0.5, p.bats === 'L' ? 'L' : 'R');
      recolorBat(rig.group, BATS[1 - i]);
      return { p, rig, off: i * 1.4 };
    });
    const waiting = (newBat ? [] : next).map((p, i) => {
      const f = this.fielder(root, p, jersey);
      f.group.position.set(13.6 - i * 1.6, 0, Z + 1.2 + i * 0.5);
      f.group.rotation.y = Math.PI * 0.62 + i * 0.25;
      return { p, f, k: i * 1.7 };
    });
    const CYCLE = 4.2;
    const HIT = 1.7;
    const to = V(0, 0, 0);
    return {
      root,
      tags: [
        ...hitters.map((h) => ({ player: h.p, at: PracticeScene.above(h.rig.group) })),
        ...swingers.map((w) => ({ player: w.p, at: PracticeScene.above(w.rig.group) })),
        ...waiting.map((w) => ({ player: w.p, at: PracticeScene.above(w.f.group) })),
      ],
      shot: { pos: [32, 2.3, -40], look: [20, 1.35, -59], height: 6.4, sway: 0.7 },
      update: (t, dt) => {
        for (const h of hitters) {
          const tt = t + h.off;
          const c = tt % CYCLE;
          const n = Math.floor(tt / CYCLE);
          h.rig.setPhase(batterPhase(c - HIT));
          const mound = V(h.x, 1.3, Z - 13.3);
          const plate = V(h.x, 0.95, Z - 0.35);
          h.feed.visible = c > HIT - 0.5 && c < HIT + 1.9;
          if (c < HIT) {
            const u = clamp01((c - HIT + 0.5) / 0.5);
            arc(h.feed.position, mound, plate, u, 0.12);
            // 3ローターは、右へ左へ曲がる球も出す
            if (rotor) h.feed.position.x += [0.55, -0.45, 0][n % 3] * u * u * (1 - u) * 6.75;
          }
          else {
            const dir = ((n * 7 + h.x) % 5 - 2) * 0.12;
            to.set(h.x + Math.sin(dir) * 42, 0.1, Z - Math.cos(dir) * 40);
            const u = clamp01((c - HIT) / 1.9);
            const peak = fence ? 1.4 + (n % 3) * 0.8 : 4 + (n % 3) * 3;
            const hitNet = (FENCE_Z + 0.1 - plate.z) / (to.z - plate.z);
            arc(h.feed.position, plate, to, fence ? Math.min(u, hitNet) : u, peak);
            if (fence && u > hitNet) {
              // 金網に当たって、手前へ落ちる
              const s = (u - hitNet) * 1.9;
              h.feed.position.y = Math.max(0.08, h.feed.position.y - 4.9 * s * s);
              h.feed.position.z += s * 1.6;
            }
          }
        }
        machines.forEach((m, i) => m.spin(t * (21 + i * 2)));
        for (const w of swingers) w.rig.setPhase(batterPhase(((t + w.off) % 3.2) - 1.6));
        for (const w of waiting) w.f.setMotion({ mode: w.k ? 'WATCH' : 'RELAX', cycleRad: t * 1.5 + w.k, dtSec: dt });
      },
    };
  }

  /** バント。打席に並び、来た球を線ぎわへ転がす */
  private bunting(list: Player[], style: PlayerStyleOptions, jersey: Record<string, number>): Station {
    const root = new THREE.Group();
    const Z = -44;
    const kit = new Mesher();
    const men = [7, 11, 15].slice(0, Math.min(3, list.length)).map((x, i) => {
      const p = list[i];
      const rig = this.batter(root, { ...style, jerseyNumber: jersey[p.id], face: p }, x, Z, p.bats === 'L' ? 'L' : 'R');
      kit.box([x, 0.01, Z], 0.43, 0.03, 0.43, 0, 0xf4f4ee);
      return { p, x, rig, off: i * 1.3, feed: this.ball(root) };
    });
    root.add(kit.build());
    const throwers = list.slice(men.length, men.length * 2).map((p, i) => {
      const f = this.fielder(root, p, jersey);
      f.group.position.set(men[i].x, 0, Z - 11);
      return { p, f, k: i };
    });
    const CYCLE = 3.6;
    const HIT = 1.7;
    return {
      root,
      tags: [
        ...men.map((m) => ({ player: m.p, at: PracticeScene.above(m.rig.group) })),
        ...throwers.map((w) => ({ player: w.p, at: PracticeScene.above(w.f.group) })),
      ],
      shot: { pos: [18, 2.2, -33], look: [11, 1.1, -45], height: 5.6, sway: 0.6 },
      update: (t, dt) => {
        for (const m of men) {
          const c = (t + m.off) % CYCLE;
          const n = Math.floor((t + m.off) / CYCLE);
          if (c < HIT - 0.95) m.rig.setPhase(0);
          else m.rig.setBuntPose(clamp01((c - HIT + 0.95) / 0.45));
          m.feed.visible = c > HIT - 0.62 && c < HIT + 1.5;
          const plate = V(m.x, 0.85, Z + 0.1);
          if (c < HIT) arc(m.feed.position, V(m.x, 1.5, Z - 10.6), plate, clamp01((c - HIT + 0.62) / 0.62), 0.25);
          else {
            const u = clamp01((c - HIT) / 1.4);
            const roll = 1 - (1 - u) * (1 - u);
            const side = n % 2 ? 1 : -1;
            m.feed.position.set(m.x + side * roll * 1.7, Math.max(0.05, 0.85 - 9 * u * u), plate.z - roll * 4.6);
          }
        }
        for (const w of throwers) w.f.setMotion({ mode: 'WATCH', cycleRad: t * 1.5 + w.k, dtSec: dt });
      },
    };
  }

  /** ブルペン */
  private pitching(list: Player[], style: PlayerStyleOptions, jersey: Record<string, number>): Station {
    const root = new THREE.Group();
    const Z = -66;
    const kit = new Mesher();
    const lanes = [-15, -18.6, -22.2].slice(0, Math.min(3, list.length)).map((x, i) => {
      const p = list[i];
      const rig = create3DPitcherRig({ ...style, jerseyNumber: jersey[p.id], face: p, throws: p.throws });
      rig.group.position.set(x, 0.03, Z);
      root.add(rig.group);
      const plateZ = Z + 18.44;
      const catcher = createRealisticOfficial('CATCHER', style);
      catcher.position.set(x, 0.02, plateZ + 1.22);
      catcher.rotation.y = Math.PI;
      root.add(catcher);
      kit.box([x, 0.0, Z], 0.61, 0.04, 0.15, 0, 0xf4f4ee);
      kit.box([x, 0.0, plateZ], 0.43, 0.03, 0.43, 0, 0xf4f4ee);
      this.disposers.push(() => rig.dispose());
      return { p, rig, x, plateZ, off: i * 1.9, ball: this.ball(root), blend: new RigBlend(rig.group), from: V(0, 0, 0), sent: false };
    });
    root.add(kit.build());
    const gun = this.owned.has('speed_gun') ? { board: buildSpeedBoard(), last: '' } : null;
    let holder: AnimatedFielder3D | null = null;
    const helper = gun ? list[lanes.length] : undefined;
    if (gun) {
      this.prop(root, gun.board.group, [-12.4, 0, lanes[0].plateZ - 1.6], 0.12);
      const g = buildSpeedGun();
      if (helper) {
        // 捕手の後ろから測る
        holder = this.fielder(root, helper, jersey);
        holder.group.position.set(-13.7, 0, lanes[0].plateZ + 2.6);
        holder.group.rotation.y = Math.PI + 0.07;
        takeOffGlove(holder.bones);
        this.prop(throwHand(holder.bones), g, [0, -0.06, 0.03]);
        g.rotation.x = Math.PI / 2;
      } else {
        // 測る部員がいないときは三脚に載せる
        const leg = new Mesher();
        for (const a of [0.5, 2.6, 4.7]) leg.beam([-13.7, 1.15, -45.2], [-13.7 + Math.cos(a) * 0.4, 0, -45.2 + Math.sin(a) * 0.4], 0.035, 0x2a2d35);
        root.add(leg.build());
        this.prop(root, g, [-13.7, 1.35, -45.2], Math.PI);
      }
    }
    const CYCLE = 5.6;
    const WAIT = 0.9;
    const TOTAL = PITCH_TOTAL_MS / 1000;
    const REL = WAIT + PITCH_RELEASE_MS / 1000;
    const mitt = V(0, 0, 0);
    return {
      root,
      tags: [...lanes.map((l) => ({ player: l.p, at: PracticeScene.above(l.rig.group, 2.2) })), ...(holder ? [{ player: helper!, at: PracticeScene.above(holder.group) }] : [])],
      shot: { pos: [-11.5, 2.3, -41], look: [-18.6, 1.3, -65], height: 5.2, sway: 0.6 },
      update: (t, dt) => {
        if (holder) {
          holder.setMotion({ mode: 'RELAX', cycleRad: t * 1.4, dtSec: dt });
          holder.bones.rShoulderBone.rotation.set(-1.42, 0.1, 0.02);
          holder.bones.rElbowBone.rotation.x = -0.15;
        }
        for (const l of lanes) {
          const c = (t + l.off) % CYCLE;
          // 球が捕手に届くと、その球の速さを出す（最速は選手詳細の数字と同じ）
          if (gun && c > REL + 0.55 && c < REL + 1.2) {
            const n = Math.floor((t + l.off) / CYCLE);
            const a = l.p.abilities;
            gun.board.show(l.p.name.family, Math.round(pitchVelocity(a.arm, a.form, l.p.traits)) - ((n * 3 + a.arm) % 6 | 0));
          }
          const end = WAIT + TOTAL + 0.35;
          if (c < WAIT) l.rig.setPhase(0);
          else if (c < end) {
            l.rig.setPhase(pitcherPhaseAtMs(Math.min(PITCH_TOTAL_MS, (c - WAIT) * 1000)));
            l.blend.capture();
          } else {
            l.rig.setPhase(0);
            l.blend.apply(1 - ease((c - end) / 0.9));
          }
          mitt.set(l.x, 0.62, l.plateZ + 0.75);
          l.ball.visible = c > REL && c < REL + 0.55;
          if (c < REL) l.sent = false;
          else if (l.ball.visible) {
            if (!l.sent) { l.rig.getHandBallWorldPosition(l.from); l.sent = true; }
            arc(l.ball.position, l.from, mitt, (c - REL) / 0.55, 0.22);
          }
        }
      },
    };
  }

  /** 外野ノック。落下点へ走って捕り、内野へ返す */
  private outfield(list: Player[], jersey: Record<string, number>): Station {
    const root = new THREE.Group();
    const men = list.slice(0, 3).map((p, i) => ({
      p, f: this.fielder(root, p, jersey, 'CF'), home: V([0, -10, 10][i], 0, [-92, -88, -88][i]), off: i * 2.3, cyc: 0, ball: this.ball(root), from: V(0, 0, 0), sent: false,
    }));
    const CYCLE = 6.8;
    const CATCH = 3.6;
    const spot = V(0, 0, 0);
    return {
      root,
      tags: men.map((m) => ({ player: m.p, at: PracticeScene.above(m.f.group) })),
      shot: { pos: [5, 2.2, -64], look: [0, 1.5, -90], height: 9 },
      track: (_cam, look, t) => {
        // 捕る人が近い順に追う
        const m = men.reduce((a, b) => (Math.abs(((t + b.off) % CYCLE) - CATCH) < Math.abs(((t + a.off) % CYCLE) - CATCH) ? b : a));
        look.copy(m.f.group.position).setY(2);
        return 7;
      },
      update: (t, dt) => {
        for (const m of men) {
          const c = (t + m.off) % CYCLE;
          const n = Math.floor((t + m.off) / CYCLE);
          const g = m.f.group;
          spot.copy(m.home).add(V(n % 2 ? 4.5 : -4, 0, n % 3 === 0 ? -5 : 2.5));
          const run = ease((c - 0.9) / 2.2);
          const back = ease((c - 5) / 1.7);
          const [px, pz] = [g.position.x, g.position.z];
          g.position.lerpVectors(m.home, spot, run * (1 - back));
          const [vx, vz] = [(g.position.x - px) / dt, (g.position.z - pz) / dt];
          const speed = Math.hypot(vx, vz);
          m.cyc += calcHumanRunCadenceRadPerSec(speed) * dt;
          const rel = CATCH + 0.45 + 0.95 * THROW_RELEASE_P;
          let aim = 0;
          if (c > CATCH - 0.55 && c < CATCH + 0.4) m.f.setMotion({ mode: 'CATCH_HIGH', dtSec: dt });
          else if (c >= CATCH + 0.4 && c < CATCH + 1.45) m.f.setMotion({ mode: 'THROW', throwProgress: clamp01((c - CATCH - 0.45) / 0.95), hasBall: c < rel, dtSec: dt });
          else if (speed > 0.6 && speed < 12) {
            aim = Math.atan2(vx, vz);
            m.f.setMotion({ mode: 'SPRINT', speedMps: speed, cycleRad: m.cyc, dtSec: dt });
          } else m.f.setMotion({ mode: 'READY', cycleRad: t * 2, dtSec: dt });
          g.rotation.y += shortest(aim - g.rotation.y) * Math.min(1, dt * 8);
          m.ball.visible = c < CATCH || (c > rel && c < rel + 1.3);
          if (c < CATCH) { m.sent = false; arc(m.ball.position, V(0, 1, -40), V(spot.x - 0.2, 1.95, spot.z + 0.35), c / CATCH, 14); }
          else if (m.ball.visible) {
            if (!m.sent) { m.f.getThrowHandWorldPosition(m.from); m.sent = true; }
            arc(m.ball.position, m.from, V(0, 1.2, -42), (c - rel) / 1.3, 2.4);
          }
        }
      },
    };
  }

  /** 2列に並んで声を出しながら走る */
  private running(list: Player[], jersey: Record<string, number>): Station {
    const root = new THREE.Group();
    const men = list.slice(0, 6).map((p, i) => ({ p, f: this.fielder(root, p, jersey), row: Math.floor(i / 2), lane: i % 2, ph: i * 0.8 }));
    const SPEED = 3.5;
    const R = 45;
    const SPAN = 0.62; // 左右の折り返しの角度
    const place = (s: number, lane: number, out: THREE.Vector3): number => {
      // 細長い輪をぐるっと回る：手前の弧を右へ、奥の弧を左へ
      const L = SPAN * 2;
      const u = ((s / R) % (L * 2) + L * 2) % (L * 2);
      const outward = u < L ? 0 : 1;
      const k = outward ? L * 2 - u : u;
      const phi = -SPAN + k;
      // 端では、ふくらみながら折り返す
      const edge = Math.min(k, L - k);
      const w = ease(edge / 0.06);
      const r = R + (outward ? 1 : -1) * 2.6 * w + (outward ? 1 : -1) * lane * 1.35 * (0.4 + 0.6 * w);
      out.set(r * Math.sin(phi), 0, -r * Math.cos(phi));
      return phi;
    };
    const ahead = V(0, 0, 0);
    const mid = V(0, 0, 0);
    return {
      root,
      tags: men.map((m) => ({ player: m.p, at: PracticeScene.above(m.f.group) })),
      shot: { pos: [0, 2.4, -24], look: [0, 1.2, -45], height: 5.4, sway: 0 },
      update: (t, dt) => {
        mid.set(0, 0, 0);
        for (const m of men) {
          const s = t * SPEED - m.row * 1.7;
          place(s, m.lane, m.f.group.position);
          place(s + 0.5, m.lane, ahead);
          const yaw = Math.atan2(ahead.x - m.f.group.position.x, ahead.z - m.f.group.position.z);
          m.f.group.rotation.y += shortest(yaw - m.f.group.rotation.y) * Math.min(1, dt * 8);
          m.f.setMotion({ mode: 'SPRINT', speedMps: SPEED, cycleRad: t * calcHumanRunCadenceRadPerSec(SPEED) + m.ph, dtSec: dt });
          mid.addScaledVector(m.f.group.position, 1 / men.length);
        }
      },
      track: (cam, look) => {
        cam.set(mid.x * 0.55 + 6, 3.4, mid.z + 20);
        look.set(mid.x, 1.35, mid.z);
        return 5.4;
      },
    };
  }

  /** ベンチのわきで休む */
  private resting(list: Player[], jersey: Record<string, number>): Station {
    const root = new THREE.Group();
    const [cx, cz] = [11.5, 1.5];
    const spots: [number, number, number][] = [[-1.5, 0, 1.1], [1.4, 0.2, -1.2], [0.1, -1.6, 0.1], [2.9, 1.2, -1.9]];
    const men = list.slice(0, 4).map((p, i) => {
      const f = this.fielder(root, p, jersey);
      f.group.position.set(cx + spots[i][0], 0, cz + spots[i][1]);
      f.group.rotation.y = spots[i][2];
      return { p, f, k: i * 1.9 };
    });
    const kit = new Mesher();
    kit.box([cx + 0.4, 0.42, cz - 3], 5, 0.07, 0.45, 0, 0x3f72a8);
    for (const x of [-1.8, 0.4, 2.6]) kit.box([cx + x, 0, cz - 3], 0.08, 0.42, 0.4, 0, 0x8d9694);
    kit.box([cx - 2.8, 0, cz - 2.6], 0.75, 0.5, 0.5, 0, 0xe0e6ea);
    kit.box([cx - 2.8, 0.5, cz - 2.6], 0.78, 0.09, 0.53, 0, 0x2f6fb0);
    root.add(kit.build());
    return {
      root,
      tags: men.map((m) => ({ player: m.p, at: PracticeScene.above(m.f.group) })),
      shot: { pos: [2.5, 1.9, 15], look: [12, 1.2, 1], height: 4.6, sway: 0.4 },
      update: (t, dt) => {
        for (const m of men) m.f.setMotion({ mode: 'RELAX', cycleRad: t * 1.4 + m.k, headYaw: Math.sin(t * 0.5 + m.k) * 0.45, dtSec: dt });
      },
    };
  }

  // -------------------------------------------------------------------------
  // 季節
  // -------------------------------------------------------------------------
  private applySeason(season: Season): void {
    this.season = season;
    const leaves = this.field!.getObjectByName(SCHOOL_LEAVES) as THREE.InstancedMesh | undefined;
    if (leaves) {
      const c = new THREE.Color();
      for (let i = 0; i < leaves.count; i++) {
        const tree = Math.floor(i / 4);
        const k = ((i * 37) % 10) / 10;
        if (season === 'spring' && tree % 3 !== 1) c.setHSL(0.95 + k * 0.015, 0.62, 0.72 + k * 0.08);
        else if (season === 'autumn' && tree % 4 !== 1) c.setHSL(0.04 + (tree % 3) * 0.035 + k * 0.01, 0.72, 0.33 + k * 0.06);
        else if (season === 'winter') c.setHSL(0.24, 0.16, 0.24 + k * 0.05);
        else c.setHSL(0.28 + k * 0.02, 0.45, 0.2 + k * 0.07);
        leaves.setColorAt(i, c);
      }
      if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    }
    const tint = TINTS[season];
    this.tint.visible = tint !== null;
    if (tint) {
      const u = this.tint.material.uniforms;
      for (const k of ['top', 'mid', 'bottom'] as const) u[k].value.set((tint[k] >> 16) / 255, ((tint[k] >> 8) & 255) / 255, (tint[k] & 255) / 255);
      u.at.value = tint.at;
    }
    this.clearFlakes();
    const look = { spring: [0xffc9d8, 0.1, 0.5], summer: null, autumn: [0xe08a34, 0.12, 0.6], winter: [0xffffff, 0.07, 0.8] }[season];
    if (!look) return;
    const [color, size, fall] = look;
    const N = 170;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) pos.set([(Math.random() - 0.5) * 26, Math.random() * 11, -4 - Math.random() * 26], i * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.flakes = new THREE.Points(geo, new THREE.PointsMaterial({ color, map: petalTexture(season === 'winter'), transparent: true, opacity: 0.85, depthWrite: false }));
    this.flakes.frustumCulled = false;
    this.flakeFall = fall;
    this.flakeSize = size;
    this.scene.add(this.flakes);
  }

  private moveFlakes(dt: number): void {
    if (!this.flakes) return;
    // カメラの前にいつも舞っているよう、かたまりごとカメラに付いていく
    this.flakes.position.set(this.camera.position.x, 0, this.camera.position.z);
    this.flakes.rotation.y = this.camera.rotation.y;
    // 点の大きさは画角で変わらないので、望遠のぶんを掛ける
    (this.flakes.material as THREE.PointsMaterial).size = this.flakeSize / Math.tan((this.camera.fov * Math.PI) / 360);
    const attr = this.flakes.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i++) {
      let y = attr.getY(i) - this.flakeFall * dt * (0.7 + (i % 5) * 0.12);
      let x = attr.getX(i) + Math.sin(this.clock * 1.3 + i) * dt * 0.7 + dt * 0.5;
      if (y < 0) y = 11;
      if (x > 13) x = -13;
      attr.setXY(i, x, y);
    }
    attr.needsUpdate = true;
  }

  private clearFlakes(): void {
    if (!this.flakes) return;
    this.scene.remove(this.flakes);
    this.flakes.geometry.dispose();
    const mat = this.flakes.material as THREE.PointsMaterial;
    mat.map?.dispose();
    mat.dispose();
    this.flakes = null;
  }
}

/** 打者のバット（金色の部品）を塗り替える */
function recolorBat(rig: THREE.Object3D, color: number): void {
  const gold = new THREE.Color('#d9b04a').getHex();
  rig.traverse((o) => {
    const c = ((o as THREE.Mesh).material as THREE.ShaderMaterial | undefined)?.uniforms?.uColor?.value as THREE.Color | undefined;
    if (c && c.getHex() === gold) c.set(color);
  });
}

function petalTexture(round: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d', CPU_CANVAS)!;
  x.fillStyle = '#fff';
  x.translate(16, 16);
  x.rotate(0.7);
  x.beginPath();
  x.ellipse(0, 0, 13, round ? 13 : 7, 0, 0, 7);
  x.fill();
  return new THREE.CanvasTexture(c);
}

function shortest(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** 骨組みの今の姿勢を覚えておき、別の姿勢へなめらかにつなぐ */
class RigBlend {
  private readonly nodes: THREE.Object3D[] = [];
  private readonly pos: THREE.Vector3[] = [];
  private readonly rot: THREE.Quaternion[] = [];
  constructor(private readonly root: THREE.Object3D) {
    root.traverse((o) => {
      if (o === this.root) return;
      this.nodes.push(o);
      this.pos.push(o.position.clone());
      this.rot.push(o.quaternion.clone());
    });
  }
  capture(): void {
    this.nodes.forEach((o, i) => { this.pos[i].copy(o.position); this.rot[i].copy(o.quaternion); });
  }
  /** w=1 で覚えた姿勢、w=0 で今の姿勢 */
  apply(w: number): void {
    if (w <= 0) return;
    this.nodes.forEach((o, i) => { o.position.lerp(this.pos[i], w); o.quaternion.slerp(this.rot[i], w); });
  }
}

