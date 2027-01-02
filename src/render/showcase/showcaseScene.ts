import { sfx } from '../../audio/sfx';
import * as THREE from 'three';
import type { Player } from '../../core/types';
import { computeDefenseAlignmentPositions } from '../../core/fieldingPhysics';
import type { ShowCut } from '../../match/showcase';
import type { AnimatedBatter3D } from '../batterRig';
import type { CameraPlacement } from '../cameraViews';
import { pose } from '../ceremony/actors';
import { arms, capOf, crouch, handAt, kneel, reachHand } from '../ceremony/cast';
import { createSingFace, type SingFace } from '../ceremony/singFace';
import { createFielderAssetPool, type AnimatedFielder3D, type FielderAssetPool } from '../fielderRig';
import { jumpAt } from '../gameSet';
import { openHand, pointHand } from '../hands';
import type { PlayerStyleOptions } from '../matchPlayers';
import { dugoutOf, lineToField, type Side } from '../openingPlan';
import { takeOffGlove, type BodyPose } from '../practiceItems';
import { MOUND_DISTANCE, type StadiumSpec } from '../stadium';
import { PrayingFans } from '../tvTension';
import { meetBat, REPLAY_SEC, replayAt, replayBall, SAMPLE_HIT, swingAt, type ReplayHit } from './replay';
import type { ScoreboardData } from '../stadiumParts';
import { StandCrew, type CrewKind } from './crew';

export interface ShowTeam {
  style: PlayerStyleOptions;
  /** 守備位置ごとの選手と、ベンチの選手 */
  men: Partial<Record<string, Player>>;
  bench: Player[];
  jersey: (p: Player) => number | undefined;
  side: Side;
}
/** 緊迫の場面で借りるカット。長さは、呼んだ側が決める */
export type WatchCut = 'BENCH_ATTACK' | 'BENCH_DEFENSE' | 'CHANT_ATTACK' | 'CHANT_DEFENSE';
export const isWatchCut = (c: string): c is WatchCut => /^(BENCH|CHANT)_(ATTACK|DEFENSE)$/.test(c);
export interface ShowcaseShow {
  cuts: (ShowCut | WatchCut)[];
  /** 点を取った（取ろうとした）側と、守っていた側。優勝では、勝った側と敗れた側 */
  attack: ShowTeam;
  defense: ShowTeam;
  /** 打者のいる塁 */
  base: 1 | 2 | 3;
  /** 本塁へ投げた野手の守備位置 */
  thrower?: string;
  /** 本塁でアウトになった走者 */
  out?: { face?: Player; jerseyNumber?: number };
  /** 点が入った回と、点が入る前・入ったあとの得点板 */
  run?: BoardRun;
  /** カットが替わったとき（画面に「VTR」などを出すため） */
  onCut?: (cut: ShowCut | WatchCut) => void;
  seed: string;
}
export interface BoardRun { side: 'A' | 'B'; inning: number; before: ScoreboardData; after: ScoreboardData }
export interface ShowcaseOptions extends ShowcaseShow {
  scene: THREE.Scene;
  spec: StadiumSpec;
  /** 試合の打者と走者を借りる */
  batter: AnimatedBatter3D;
  runner: AnimatedBatter3D;
  bats: 'R' | 'L';
  aspect: () => number;
  /** 得点板の画。t はカットが始まってからの秒 */
  board: (t: number) => THREE.PerspectiveCamera;
  /** 本塁にしゃがむ捕手と球審。再生にも映す */
  battery: THREE.Object3D[];
  /** いま打った1球。なければ見本 */
  hit: ReplayHit | null;
  onEnd: () => void;
}

/** 1カットの秒。ここにないものは CUT_SEC */
const CUT_SEC = 1.9;
const LONG: Partial<Record<ShowCut | WatchCut, number>> = { BENCH_ATTACK: 60, BENCH_DEFENSE: 60, CHANT_ATTACK: 60, CHANT_DEFENSE: 60, HR_SWING: REPLAY_SEC, SCOREBOARD: 4.2, HR_TROT: 2.4, WIN_FINGERS: 3.6, WIN_LOSERS: 3, BENCH_FIVE: 2.3, TAG_CATCHER: 2.1 };
export const showCutSec = (cut: ShowCut | WatchCut): number => LONG[cut] ?? CUT_SEC;

const CREW: Partial<Record<ShowCut | WatchCut, CrewKind>> = { CHANT_ATTACK: 'DAN', CHANT_DEFENSE: 'MEGA', STAND_MEGA: 'MEGA', STAND_DAN: 'DAN', STAND_GIRLS: 'GIRLS', STAND_MATES: 'MATES', TAG_STAND: 'MEGA' };
const DIAG = 27.431 * Math.SQRT1_2;
const BASES = { 1: { x: DIAG, z: -DIAG }, 2: { x: 0, z: -DIAG * 2 }, 3: { x: -DIAG, z: -DIAG } } as const;
const UP: NonNullable<BodyPose['r']> = [-2.85, 0, 0.16, -0.12];
const REST: NonNullable<BodyPose['r']> = [0.02, 0, 0.12, -0.2];
const ON_RAIL: NonNullable<BodyPose['r']> = [-0.85, 0, 0.16, -0.65];

/** 本塁の手前で止められた走者。三塁から来たので、頭と手が本塁へ向く */
const DOWN_AT = { x: -0.84, z: -0.84 };
const DOWN_YAW = Math.PI / 4;

/** バットの握りから芯まで */
const SWEET_M = 0.62;

const ease = (v: number): number => {
  const c = Math.max(0, Math.min(1, v));
  return c * c * (3 - 2 * c);
};
const mix = (a: number, b: number, w: number): number => a + (b - a) * w;
const mixArm = (a: NonNullable<BodyPose['r']>, b: NonNullable<BodyPose['r']>, k: number) => a.map((v, i) => mix(v, b[i], k)) as [number, number, number, number];
const groundY = (x: number, z: number): number => 0.02 + 0.23 * Math.max(0, Math.min(1, (3.4 - Math.hypot(x, z + MOUND_DISTANCE)) / 0.7));

interface Playing {
  update: (t: number, dtSec: number) => void;
  shot: (u: number) => CameraPlacement | THREE.PerspectiveCamera;
  end: () => void;
}

/** その球場で見せられるカットだけにする。スタンドのない学校のグラウンドには、応援団がいない */
export const playableCuts = (cuts: readonly (ShowCut | WatchCut)[], spec: StadiumSpec): (ShowCut | WatchCut)[] =>
  cuts.filter((c) => (CREW[c] ? PrayingFans.spotOf(spec, 1) !== null : true) && (/^(BENCH|TAG_BENCH|MANAGER)/.test(c) ? dugoutOf(spec, 1) !== null : true));

/** プレーが決まったあとの、短いカットの続き。見た目だけで、試合の計算には関わらない */
export class ShowcaseScene {
  readonly showsUmpires = false;
  camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 1200);
  private readonly own = this.camera;
  private readonly pools = new Map<ShowTeam, FielderAssetPool>();
  private readonly crews = new Map<string, StandCrew>();
  private readonly cuts: (ShowCut | WatchCut)[];
  private playing: Playing | null = null;
  private at = -1;
  private sec = 0;
  private done = false;

  constructor(private readonly o: ShowcaseOptions) {
    this.cuts = playableCuts(o.cuts, o.spec);
    if (this.cuts.length) this.cut(0);
  }

  /** 表に出しておく試合の選手 */
  get keeps(): THREE.Object3D[] {
    const c = this.cuts[this.at];
    if (c === 'HR_SWING') return [this.o.batter.group, ...this.o.battery];
    return c === 'HR_TROT' || c === 'BATTER_BASE' ? [this.o.batter.group] : c === 'TAG_RUNNER' || c === 'TAG_CATCHER' ? [this.o.runner.group] : [];
  }

  update(dtSec: number): void {
    if (this.done) return;
    this.sec += dtSec;
    const len = this.at < 0 ? 0 : showCutSec(this.cuts[this.at]);
    if (this.sec >= len) {
      this.next();
      return;
    }
    this.play(dtSec, len);
  }

  private play(dtSec: number, len: number): void {
    this.playing!.update(this.sec, dtSec);
    const s = this.playing!.shot(this.sec / len);
    if (s instanceof THREE.PerspectiveCamera) {
      this.camera = s;
      return;
    }
    this.camera = this.own;
    this.own.aspect = this.o.aspect();
    this.own.fov = s.fov;
    this.own.position.set(s.pos.x, s.pos.y, s.pos.z);
    this.own.lookAt(s.lookAt.x, s.lookAt.y, s.lookAt.z);
    this.own.updateProjectionMatrix();
  }

  /** 次のカットへ */
  next(): void {
    if (this.at + 1 >= this.cuts.length) this.finish();
    else this.cut(this.at + 1);
  }

  finish(): void {
    if (this.done) return;
    this.done = true;
    this.o.onEnd();
  }

  dispose(): void {
    this.done = true;
    this.playing?.end();
    this.playing = null;
    for (const c of this.crews.values()) {
      this.o.scene.remove(c.group);
      c.dispose();
    }
    for (const p of this.pools.values()) p.dispose();
    this.crews.clear();
    this.pools.clear();
  }

  private cut(i: number): void {
    this.playing?.end();
    this.at = i;
    this.sec = 0;
    this.playing = this.build(this.cuts[i]);
    this.o.onCut?.(this.cuts[i]);
    this.play(0, showCutSec(this.cuts[i]));
  }

  private build(cut: ShowCut | WatchCut): Playing {
    const { o } = this;
    const crew = CREW[cut];
    if (crew) return this.stand(crew, cut === 'TAG_STAND' || cut === 'CHANT_DEFENSE' ? o.defense : o.attack);
    switch (cut) {
      case 'BENCH_ATTACK': return this.watch(o.attack);
      case 'BENCH_DEFENSE': return this.watch(o.defense);
      case 'BENCH_JOY': return this.bench(o.attack);
      case 'TAG_BENCH': return this.bench(o.defense);
      case 'BENCH_FIVE': return this.highFive();
      case 'MANAGER': return this.manager();
      case 'PITCHER_DOWN': return this.pitcherDown();
      case 'BATTER_BASE': return this.batterOnBase();
      case 'HR_TROT': return this.trot();
      case 'HR_SWING': return this.swing();
      case 'TAG_CATCHER': return this.tagCatcher();
      case 'TAG_THROWER': return this.thrower();
      case 'TAG_POINT': return this.pitcherPoints();
      case 'TAG_RUNNER': return this.runnerDown();
      case 'WIN_FINGERS': return this.fingers();
      case 'WIN_LOSERS': return this.losers();
      default: return { update: () => undefined, shot: () => o.board(this.sec), end: () => undefined };
    }
  }

  // -------------------------------------------------------------------------
  // 出る人を作る
  // -------------------------------------------------------------------------
  private man(team: ShowTeam, role: string, player: Player | undefined, at: { x: number; z: number }, look: { x: number; z: number }, bare = false): AnimatedFielder3D {
    let pool = this.pools.get(team);
    if (!pool) this.pools.set(team, (pool = createFielderAssetPool(team.style)));
    const rig = pool.createFielder(role, (player && team.jersey(player)) ?? 0, player);
    if (bare) takeOffGlove(rig.bones);
    rig.group.position.set(at.x, groundY(at.x, at.z), at.z);
    rig.group.rotation.y = Math.atan2(look.x - at.x, look.z - at.z);
    this.o.scene.add(rig.group);
    return rig;
  }
  private clear(list: AnimatedFielder3D[], faces: SingFace[] = []): () => void {
    return () => {
      faces.forEach((f) => f.dispose());
      list.forEach((m) => this.o.scene.remove(m.group));
    };
  }
  /** ベンチの柵のすぐ内側に並ぶ所。i は本塁に近いほうから */
  private rail(team: ShowTeam, i: number, inward = 0.5): { x: number; z: number } {
    const d = dugoutOf(this.o.spec, team.side)!;
    const s = d.gateS - 1.7 - i * 0.78;
    return lineToField(team.side, s, d.wallAt(s) + inward);
  }

  // -------------------------------------------------------------------------
  // スタンドとベンチ
  // -------------------------------------------------------------------------
  private stand(kind: CrewKind, team: ShowTeam): Playing {
    const key = `${kind}/${team.side}`;
    let crew = this.crews.get(key);
    if (!crew) {
      // ベンチに入れなかった部員の顔は、名簿にいない生徒として作る
      crew = new StandCrew(kind, team.style, `${this.o.seed}/${key}`);
      this.crews.set(key, crew);
      crew.place(PrayingFans.spotOf(this.o.spec, team.side)!);
      this.o.scene.add(crew.group);
    }
    const c = crew;
    c.group.visible = true;
    return { update: (t, dt) => c.update(t, dt), shot: (u) => c.shot(Math.min(1, u)), end: () => { c.group.visible = false; } };
  }

  /** 柵から身を乗り出して、拳を突き上げる仲間 */
  private bench(team: ShowTeam): Playing {
    const men = team.bench.slice(0, 6).map((p, i) => this.man(team, 'BENCH', p, this.rail(team, i), { x: 0, z: -12 }, true));
    const [a, b] = [this.rail(team, 1.9, -6), this.rail(team, 2.5)];
    return {
      update: (t, dtSec) => men.forEach((m, i) => {
        m.setMotion({ mode: 'RELAX', cycleRad: t + i, dtSec });
        const k = Math.abs(Math.sin(t * (4.6 + (i % 3) * 0.35) + i * 0.8));
        m.group.position.y = 0.02 + (i % 2 ? 0.1 * k : 0);
        pose(m, { spine: 0.12, head: -0.16, r: mixArm([-1.7, 0, 0.2, -1.3], UP, k), l: i % 2 ? mixArm([-1.6, 0, 0.3, -1.2], UP, k) : ON_RAIL });
      }),
      shot: (u) => ({ pos: { x: a.x + 0.5 * u, y: 1.6, z: a.z + 0.5 * u }, lookAt: { x: b.x, y: 1.66, z: b.z }, fov: 23 - 2 * u }),
      end: this.clear(men),
    };
  }

  /** ベンチの前に並んだ仲間と、順に手を合わせていく選手 */
  private highFive(): Playing {
    const team = this.o.attack;
    const d = dugoutOf(this.o.spec, team.side)!;
    const at = (i: number, off: number) => { const s = d.gateS + 2 - i * 0.95; return lineToField(team.side, s, d.wallAt(s) - off); };
    const line = team.bench.slice(0, 5).map((p, i) => this.man(team, 'BENCH', p, at(i, 0.9), at(i, 3), true));
    const hero = this.man(team, 'BENCH', team.bench[5] ?? team.bench[0], at(-1.4, 1.75), at(3, 1.75), true);
    const eye = at(7.4, 3.4);
    // 本塁のほうへ走るので、ベンチは一塁側なら左、三塁側なら右。走る選手はベンチ側の手、並ぶ仲間は走ってくる側の手を出す
    const [own, theirs] = team.side === 1 ? (['l', 'r'] as const) : (['r', 'l'] as const);
    openHand(hero, own);
    line.forEach((m) => openHand(m, theirs));
    const touch = new THREE.Vector3();
    let clapped = 0;
    return {
      update: (t, dtSec) => {
        const now = -1.4 + t * 2.7;
        // 1人ずつ、手が合うところで鳴らす
        if (clapped < line.length && now >= clapped) {
          clapped++;
          sfx.play('high_five');
        }
        const p = at(now, 1.75);
        hero.group.position.set(p.x, 0.02, p.z);
        hero.setMotion({ mode: 'SPRINT', speedMps: 2.6, dtSec });
        // 走る選手は手をかかげたまま進み、並ぶ仲間の手が、そこへ来て合う
        const near = Math.max(...line.map((_, i) => 1 - Math.min(1, Math.abs(now - i) / 0.4)));
        const palm = at(now + 0.16, 1.34);
        touch.set(palm.x, 1.6 + 0.1 * ease(near), palm.z);
        reachHand(hero, touch, own);
        line.forEach((m, i) => {
          m.setMotion({ mode: 'RELAX', cycleRad: t + i, dtSec });
          const after = now > i + 0.4 ? Math.abs(Math.sin((t + i) * 5)) : 0;
          const ready = mixArm([-1.5, 0, 0.15, -1.3], UP, after * 0.7);
          pose(m, { spine: 0.05, head: -0.08, [theirs]: ready, [own]: [-0.9, 0, 0.2, -1.3] });
          const k = ease((0.55 - Math.abs(now - i)) / 0.4);
          if (k > 0) reachHand(m, handAt(m, theirs).lerp(touch, k), theirs);
        });
      },
      shot: (u) => { const l = at(1.6 - u * 0.6, 1.3); return { pos: { x: eye.x, y: 1.62, z: eye.z }, lookAt: { x: l.x, y: 1.35, z: l.z }, fov: 27 }; },
      end: this.clear([...line, hero]),
    };
  }

  /** 腕を組んで見守る監督と、柵にもたれて祈るように見る控え */
  private watch(team: ShowTeam): Playing {
    const boss = this.man(team, 'BENCH', undefined, this.rail(team, 2, 0.65), { x: 0, z: -8 }, true);
    const mates = team.bench.slice(0, 4).map((p, i) => this.man(team, 'BENCH', p, this.rail(team, [0.3, 1.15, 2.9, 3.7][i], 0.45), { x: 0, z: -8 }, true));
    const [a, b] = [this.rail(team, 1.2, -6.4), this.rail(team, 2)];
    return {
      update: (t, dtSec) => {
        for (const m of [boss, ...mates]) m.setMotion({ mode: 'RELAX', cycleRad: t, dtSec });
        const breath = Math.sin(t * 2.2);
        pose(boss, { spine: 0.05 + 0.008 * breath, head: 0.05, ...arms([-0.62, -0.95, 0.12, -1.6]) });
        // 手を組んで口もとに当てる控えと、柵に両手をつく控え
        mates.forEach((m, i) => pose(m, { spine: 0.16 + 0.012 * Math.sin(t * 2 + i), head: i % 2 ? -0.05 : 0.14, ...arms(i % 2 ? ON_RAIL : [-0.95, -0.55, 0.1, -1.75]) }));
      },
      shot: (u) => { const w = Math.min(1, u * 37); return { pos: { x: a.x, y: 1.6, z: a.z }, lookAt: { x: b.x, y: 1.62, z: b.z }, fov: 20.5 - 3 * w }; },
      end: this.clear([boss, ...mates]),
    };
  }

  /** 腕を組んでいた監督が、うなずいて手をたたく */
  private manager(): Playing {
    const team = this.o.attack;
    const boss = this.man(team, 'BENCH', undefined, this.rail(team, 2, 0.6), { x: 0, z: -10 }, true);
    const mates = team.bench.slice(0, 2).map((p, i) => this.man(team, 'BENCH', p, this.rail(team, 0.6 + i * 2.8, 0.85), { x: 0, z: -10 }, true));
    const [a, b] = [this.rail(team, 1.4, -6), this.rail(team, 2)];
    return {
      update: (t, dtSec) => {
        for (const m of [boss, ...mates]) m.setMotion({ mode: 'RELAX', cycleRad: t, dtSec });
        const claps = ease((t - 0.75) / 0.3);
        const c = 0.5 + 0.5 * Math.sin(t * 17);
        const nod = 0.22 * Math.max(0, Math.sin((t - 0.15) * 6)) * (1 - claps);
        const fold: NonNullable<BodyPose['r']> = [-0.62, -0.95, 0.12, -1.6];
        const clap: NonNullable<BodyPose['r']> = [-0.85, -0.3 - 0.22 * c, 0.1, -1.1];
        pose(boss, { spine: 0.04, head: nod - 0.02, ...arms(mixArm(fold, clap, claps)) });
        mates.forEach((m, i) => pose(m, { spine: 0.08, head: -0.1, r: mixArm([-1.7, 0, 0.2, -1.3], UP, Math.abs(Math.sin(t * 5 + i))), l: ON_RAIL }));
      },
      shot: (u) => ({ pos: { x: a.x, y: 1.5, z: a.z }, lookAt: { x: b.x, y: 1.58, z: b.z }, fov: 17.5 - 2 * u }),
      end: this.clear([boss, ...mates]),
    };
  }

  // -------------------------------------------------------------------------
  // グラウンド
  // -------------------------------------------------------------------------
  /** ひざに手をつく投手に、捕手が歩み寄る */
  private pitcherDown(): Playing {
    const team = this.o.defense;
    const mound = { x: 0.12, z: -MOUND_DISTANCE };
    const p = this.man(team, 'P', team.men.P, mound, { x: -0.6, z: -4 });
    const c = this.man(team, 'C', team.men.C, { x: 1.5, z: -13.2 }, mound);
    return {
      update: (t, dtSec) => {
        p.setMotion({ mode: 'WATCH', cycleRad: t * 1.6, dtSec });
        p.bones.headBone.rotation.x = 0.25 + 0.05 * Math.sin(t * 2);
        const go = Math.min(1, t / 2.4);
        c.group.position.set(mix(1.5, 0.95, go), groundY(1, mix(-13.2, -16.6, go)), mix(-13.2, -16.6, go));
        c.setMotion({ mode: 'RELAX', dtSec });
      },
      shot: (u) => ({ pos: { x: -2.6, y: 1.25, z: -7.6 }, lookAt: { x: 0.55, y: 1.08, z: mound.z }, fov: 15 - 1.4 * u }),
      end: this.clear([p, c]),
    };
  }

  /** 塁の上で拳を握る打者 */
  private batterOnBase(): Playing {
    const { batter, base } = this.o;
    const b = BASES[base];
    const bench = this.rail(this.o.attack, 2, -1);
    const yaw = Math.atan2(bench.x - b.x, bench.z - b.z);
    batter.setBatVisible(false);
    batter.group.position.set(b.x, 0.08, b.z);
    batter.group.rotation.set(0, yaw, 0);
    const d = Math.hypot(b.x, b.z);
    return {
      update: (t, dtSec) => batter.setRunnerMotion({ posture: 'CHEER', cheer: { kind: 'FIST', t }, cycleRad: 0, speedMps: 0, dtSec: t === 0 ? 0 : dtSec }),
      shot: (u) => ({ pos: { x: b.x - (b.x / d) * 8 + Math.sin(yaw) * 2, y: 1.3, z: b.z - (b.z / d) * 8 + Math.cos(yaw) * 2 }, lookAt: { x: b.x, y: 1.15, z: b.z }, fov: 19 - 2.5 * u }),
      end: () => { batter.setBatVisible(true); },
    };
  }

  /** 二塁を回りながら、拳を突き上げる打者 */
  private trot(): Playing {
    const { batter } = this.o;
    const [from, to] = [{ x: 9.6, z: -29.6 }, { x: 1.2, z: -37.6 }];
    const len = Math.hypot(to.x - from.x, to.z - from.z);
    const dir = { x: (to.x - from.x) / len, z: (to.z - from.z) / len };
    batter.setBatVisible(false);
    batter.group.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
    const at = (t: number) => ({ x: from.x + dir.x * 4.3 * t, z: from.z + dir.z * 4.3 * t });
    return {
      update: (t, dtSec) => {
        const p = at(t);
        batter.group.position.set(p.x, 0.02, p.z);
        batter.setRunnerMotion({ posture: 'RUN', cycleRad: t * 9, speedMps: 4.3, fist: ease((t - 0.3) / 0.35), pump: ease((t - 1.2) / 0.3), dtSec: t === 0 ? 0 : dtSec });
      },
      shot: (u) => { const p = at(u * showCutSec('HR_TROT')); return { pos: { x: -5.2, y: 1.35, z: -45.5 }, lookAt: { x: p.x, y: 1.25, z: p.z }, fov: 9.5 + 8 * u }; },
      end: () => { batter.setBatVisible(true); },
    };
  }

  /** 打った瞬間のスロー再生。投球が来て、捉えて、飛び出すまでを、実際の1球の値で見せる */
  private swing(): Playing {
    const { batter, bats, battery, scene } = this.o;
    const pitched = this.o.hit ?? SAMPLE_HIT;
    const x = bats === 'L' ? 0.92 : -0.92;
    const aim = pitched.pitchAt(0);
    batter.setBatVisible(true);
    batter.group.position.set(x, 0.02, 0.18);
    batter.group.rotation.set(0, 0, 0);
    batter.setHandedness(bats);
    batter.setSwingTarget(aim.x, aim.y);
    // 当たる瞬間のバットの芯。球はその投手側の面に当たる
    batter.setPhase(swingAt(0, pitched.flightSec));
    const [at, turn] = [new THREE.Vector3(), new THREE.Quaternion()];
    batter.getBatWorldTransform(at, turn);
    at.add(new THREE.Vector3(0, SWEET_M, 0).applyQuaternion(turn)).add({ x: 0, y: 0, z: -0.065 } as THREE.Vector3);
    const hit = meetBat(pitched, at);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0375, 18, 14), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x555555 }));
    scene.add(ball);
    const [catcher, umpire] = battery;
    umpire.userData.setPose?.('CROUCH');
    const s = bats === 'L' ? -1 : 1;
    return {
      update: (t, dtSec) => {
        const sec = replayAt(t);
        batter.setImpactGlow(sec >= 0 && sec < 0.009);
        batter.setPhase(swingAt(sec, pitched.flightSec));
        const p = replayBall(hit, sec);
        ball.visible = p !== null;
        if (p) ball.position.set(p.x, p.y, p.z);
        // 捕手も、捕るつもりでミットを出している
        catcher.userData.setTarget?.(at.x, at.y, ease(1 + sec / (hit.flightSec * 0.85)));
        umpire.userData.update?.(dtSec * 0.2);
      },
      // 当たる所へ寄っていき、捉えた瞬間をいちばん大きく見せる
      shot: (u) => {
        const sec = replayAt(u * REPLAY_SEC);
        const near = ease((sec + 0.3) / 0.27);
        const away = ease((sec - 0.03) / 0.3);
        const look = { x: mix(x * 0.7, mix(x * 0.3, at.x, 0.6), near), y: mix(1.05, at.y + 0.1, near) + 0.35 * away, z: mix(0.1, at.z + 0.1, near) };
        return { pos: { x: s * 4.1, y: 1.15, z: -3.7 }, lookAt: look, fov: mix(27, 12, near) + 14 * away };
      },
      end: () => {
        scene.remove(ball);
        ball.geometry.dispose();
        (ball.material as THREE.Material).dispose();
        batter.setImpactGlow(true);
        batter.setPhase(0);
        catcher.userData.resetTarget?.();
        umpire.userData.setPose?.('STAND');
      },
    };
  }

  // -------------------------------------------------------------------------
  // 本塁タッチアウト
  // -------------------------------------------------------------------------
  /** 球をつかんだまま、拳を引いてほえる捕手。足もとに走者が倒れている */
  private tagCatcher(): Playing {
    const team = this.o.defense;
    const c = this.man(team, 'C', team.men.C, { x: 0.62, z: -0.5 }, { x: 1.9, z: -9 });
    this.lie(DOWN_AT, DOWN_YAW);
    return {
      update: (t, dtSec) => {
        c.setMotion({ mode: 'FIST_BIG', actionP: Math.max(0, t - 0.12), hasBall: true, dtSec });
        this.lieStill(t, dtSec);
      },
      shot: (u) => ({ pos: { x: 2.1, y: 0.85, z: -7.2 }, lookAt: { x: 0.25, y: 1.0, z: -0.5 }, fov: 25 - 3 * u }),
      end: this.clear([c]),
    };
  }
  private lie(at: { x: number; z: number }, yaw: number): void {
    const { runner } = this.o;
    runner.setBatVisible(false);
    runner.group.position.set(at.x, 0.02, at.z);
    runner.group.rotation.set(0, yaw, 0);
  }
  private lieStill(t: number, dtSec: number): void {
    this.o.runner.setRunnerMotion({ posture: 'HEAD_SLIDE', slideP: 1, cycleRad: 0, speedMps: 0, dtSec: t === 0 ? 0 : dtSec });
  }

  /** 本塁へ投げた野手が、拳を握って叫ぶ */
  private thrower(): Playing {
    const { defense: team, thrower = 'CF', spec } = this.o;
    const spots = computeDefenseAlignmentPositions(spec) as Record<string, [number, number, number]>;
    const [x, , z] = spots[thrower] ?? spots.CF;
    const m = this.man(team, thrower, team.men[thrower], { x, z }, { x: 0, z: 0 });
    const d = Math.hypot(x, z);
    const k = 1 - 9 / d;
    return {
      update: (t, dtSec) => m.setMotion({ mode: 'FIST_BIG', actionP: t, dtSec }),
      shot: (u) => ({ pos: { x: x * k + 2, y: 1.2, z: z * k }, lookAt: { x, y: 1.12, z }, fov: 17 - 2 * u }),
      end: this.clear([m]),
    };
  }

  /** 投手がふり返り、投げた野手を指さして、帽子のつばに手をやる */
  private pitcherPoints(): Playing {
    const { defense: team, thrower = 'CF', spec } = this.o;
    const spots = computeDefenseAlignmentPositions(spec) as Record<string, [number, number, number]>;
    const [tx, , tz] = spots[thrower] ?? spots.CF;
    const at = { x: 0.6, z: -8.6 };
    const len = Math.hypot(tx - at.x, tz - at.z) || 1;
    const dir = { x: (tx - at.x) / len, z: (tz - at.z) / len };
    const p = this.man(team, 'P', team.men.P, at, { x: tx, z: tz });
    pointHand(p);
    return {
      update: (t, dtSec) => {
        p.setMotion({ mode: 'RELAX', cycleRad: t * 2, dtSec });
        const point = ease(t / 0.3) * (1 - ease((t - 1.15) / 0.3));
        const brim = ease((t - 1.2) / 0.3);
        pose(p, { spine: 0.02, head: 0.16 * brim, r: mixArm(mixArm(REST, [-1.62, -0.05, 0.05, -0.06], point), [-1.75, -0.4, 0.15, -1.75], brim), l: [-0.3, 0, 0.15, -0.8] });
      },
      shot: (u) => ({ pos: { x: at.x + dir.x * 7.4 + dir.z * 2.6, y: 1.35, z: at.z + dir.z * 7.4 - dir.x * 2.6 }, lookAt: { x: at.x, y: 1.22, z: at.z }, fov: 19 - 2.4 * u }),
      end: this.clear([p]),
    };
  }

  /** 倒れたまま起き上がれない走者。次の打者が手を差し出す */
  private runnerDown(): Playing {
    const team = this.o.attack;
    this.lie(DOWN_AT, DOWN_YAW);
    const [from, to] = [{ x: -2.6, z: 1.9 }, { x: -1.12, z: 0.42 }];
    const mate = this.man(team, 'BENCH', team.bench[0], from, { x: -0.55, z: -0.5 }, true);
    return {
      update: (t, dtSec) => {
        this.lieStill(t, dtSec);
        const go = ease(t / 1.1);
        mate.group.position.set(mix(from.x, to.x, go), 0.02, mix(from.z, to.z, go));
        mate.setMotion({ mode: 'RELAX', dtSec });
        if (go >= 1) pose(mate, crouch(0.5, 0.55, { spine: 0.35, head: 0.15, r: [-1.1, 0, 0.05, -0.1], l: [-0.5, 0, 0.1, -0.6] }));
      },
      shot: (u) => ({ pos: { x: 4.2, y: 1.15, z: -4.2 }, lookAt: { x: -0.6, y: 0.66, z: -0.35 }, fov: 27 - 2.5 * u }),
      end: this.clear([mate]),
    };
  }

  // -------------------------------------------------------------------------
  // 優勝
  // -------------------------------------------------------------------------
  /** マウンドの輪が、いっせいに人さし指を空へ突き上げる。下から見上げて写す */
  private fingers(): Playing {
    const team = this.o.attack;
    const c = { x: 0.12, z: -MOUND_DISTANCE };
    const roles = ['P', 'C', '1B', '2B', 'SS', '3B', 'RF', 'CF', 'LF'];
    const list = [...roles.map((r) => team.men[r]), ...team.bench.slice(0, 5)];
    const men = list.map((p, i) => {
      const inner = i < 5;
      const a = inner ? (i / 5) * Math.PI * 2 : Math.PI * (0.42 + ((i - 5) / 8) * 1.16);
      const r = i === 0 ? 0.12 : inner ? 0.72 : 1.55;
      const rig = this.man(team, 'BENCH', p, { x: c.x + Math.sin(a) * r, z: c.z + Math.cos(a) * r }, { x: c.x * 1.2, z: c.z + 5 }, true);
      // 真ん中を向きつつ、顔は少し手前へ
      rig.group.rotation.y = Math.sin(a) * -0.7 + 0.1;
      if (i % 4 === 2) capOf(rig).visible = false;
      pointHand(rig);
      return rig;
    });
    return {
      update: (t, dtSec) => men.forEach((m, i) => {
        const up = ease((t - (i % 5) * 0.06) / 0.4);
        const j = t > 1.3 ? jumpAt(t, (i % 3) * 0.12) : { air: 0, dip: 0 };
        m.setMotion({ mode: 'JOY', actionP: j.dip, dtSec });
        m.group.position.y = groundY(m.group.position.x, m.group.position.z) + j.air * 0.2;
        const thrust = 0.1 * Math.sin(t * 8 + i);
        m.bones.rShoulderBone.rotation.set(mix(-1.4, -3.02 + thrust, up), 0, 0.1);
        m.bones.rElbowBone.rotation.set(mix(-1.7, -0.05, up), 0, 0);
        m.bones.lShoulderBone.rotation.set(i % 3 ? -1.2 : -2.7, 0, i % 3 ? -0.9 : -0.3);
        m.bones.lElbowBone.rotation.set(-0.5, 0, 0);
        m.bones.headBone.rotation.x = -0.34;
      }),
      shot: (u) => {
        const w = ease(u);
        return { pos: { x: c.x + mix(2, 0.5, w), y: mix(1.05, 0.6, w), z: c.z + mix(5, 4.2, w) }, lookAt: { x: c.x, y: mix(1.65, 2.25, w), z: c.z }, fov: mix(33, 27, w) };
      },
      end: this.clear(men),
    };
  }

  /** 敗れた側のベンチの前。立ち尽くす選手と、うずくまる選手に寄り添う仲間 */
  private losers(): Playing {
    const team = this.o.defense;
    const d = dugoutOf(this.o.spec, team.side);
    const at = (i: number, off: number) => { const s = (d?.gateS ?? 18) - 3 + i * 0.95; return lineToField(team.side, s, (d ? d.wallAt(s) : 14) - off); };
    const ps = [team.men.P, team.men.SS, team.bench[0], team.men.C, team.men['1B']];
    const men = ps.map((p, i) => this.man(team, 'BENCH', p, at(i - 2, i === 1 ? 1.9 : 1.3), { x: 0, z: -MOUND_DISTANCE }, true));
    const faces = [0, 1, 3].flatMap((i) => (ps[i] ? [createSingFace(men[i], ps[i]!, true)] : []));
    const [eye, mid] = [at(-3.2, 8), at(0, 1.4)];
    return {
      update: (t, dtSec) => men.forEach((m, i) => {
        m.setMotion({ mode: 'RELAX', cycleRad: t + i, dtSec });
        const sob = Math.max(0, Math.sin(t * 1.3 + i)) * Math.sin(t * 15 + i);
        if (i === 1) kneel(m, 0.55, 0.5, { spine: 0.42 + 0.03 * sob, head: 0.42, ...arms([-0.85, 0.1, 0.12, -0.3]) });
        else if (i === 2) pose(m, crouch(0.5, 0.4, { spine: 0.25, head: 0.2, r: [-0.8, 0.1, 0.35, -0.2], l: [-0.3, 0, 0.1, -0.6] }));
        else if (i === 0) pose(m, { spine: 0.14 + 0.025 * sob, head: 0.24, r: [0.04, 0, 0.13, -0.2], l: [-1.5, -0.55 + 0.05 * Math.sin(t * 5), 0.12, -2.02] });
        else pose(m, { spine: i === 3 ? 0.18 + 0.02 * sob : 0.02, head: i === 3 ? 0.42 : -0.04, r: REST, l: REST });
      }),
      shot: (u) => ({ pos: { x: eye.x, y: 1.35, z: eye.z }, lookAt: { x: mid.x, y: 1.0, z: mid.z }, fov: 24 - 2.5 * u }),
      end: this.clear(men, faces),
    };
  }
}
