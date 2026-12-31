import { describe, expect, it } from 'vitest';
import { simulateBattedBall } from '../src/core/battedBallPhysics';
import { Rng } from '../src/core/rng';
import { BACK_WALL_JOIN_S, fromBackWall } from '../src/render/backWall';
import { SPECTATOR_SEATS, spectatorEyePosition } from '../src/render/cameraViews';
import { FOUL_GROUNDS, FOUL_KNOTS, foulGroundOf } from '../src/render/groundFoul';
import { FENCE_SHAPES } from '../src/render/fenceShapes';
import { PRO_FOULS, proFoulOf } from '../src/render/groundPro';
import { behind, lenAtDeg, planLoop, planStandY, spanAt, spotAt } from '../src/render/planShape';
import {
  backWallPoint, backWallRadius, chooseMatchStadium, clampFieldPositionToWalls, computeStadiumBoundaryMetrics, fenceDistance, foulWallAt, getAllStadiumCatalog, type StadiumSpec,
} from '../src/render/stadium';
import { getStadiumLook } from '../src/render/stadiumLook';
import { distanceOutsideWall, towerPanel, towerSpots, towersInWay } from '../src/render/stadiumScenery';
import { REGIONAL_PLANS } from '../src/render/stadiumPlansRegional';
import { findStadiums } from '../src/render/stadiumTour';
import { backFront, backStandY, sideStandY } from '../src/render/standShape';
import { tvRigs } from '../src/render/tvDirector';

const specs = [...new Map(getAllStadiumCatalog().map((e) => [e.spec.name, e.spec])).values()];
const lit = specs.filter((s) => getStadiumLook(s)?.lights);
const smooth = specs.filter((s) => computeStadiumBoundaryMetrics(s).back);

describe('照明塔', () => {
  it('どの球場でも、柱も灯の面も、フェアゾーンとファウルゾーンに入らない', () => {
    const inside: string[] = [];
    for (const s of lit) {
      const bm = computeStadiumBoundaryMetrics(s);
      for (const t of towerSpots(s, bm, getStadiumLook(s)!)) {
        const gap = Math.min(...[t, ...towerPanel(t)].map((q) => distanceOutsideWall(s, bm, q.x, q.z)));
        if (gap < 1.4) inside.push(`${s.name} ${t.deg}° ${gap.toFixed(1)}m`);
      }
    }
    expect(inside).toEqual([]);
  });

  it('どの球場でも、中継カメラと観客席の目の前に立たない', () => {
    const blocked: string[] = [];
    for (const s of lit) {
      const towers = towerSpots(s, computeStadiumBoundaryMetrics(s), getStadiumLook(s)!);
      const rigs = tvRigs(s);
      const eyes = [['一塁側', rigs.main], ['三塁側', rigs.across], ['本塁', rigs.home], ['低い所', rigs.hero.pos], ...rigs.low.map((l) => [l.id, l.pos]),
        ...SPECTATOR_SEATS.map(({ id }) => [id, spectatorEyePosition(s, id)])] as [string, { x: number; z: number }][];
      for (const [name, eye] of eyes) for (const t of towersInWay(s, towers, eye)) blocked.push(`${s.name} ${name} ${t.deg}°`);
    }
    expect(blocked).toEqual([]);
  });

  it('カメラのすぐ前に立つ塔は見つけ、外野の奥の塔は数えない', () => {
    const s = specs.find((x) => x.name === '青森県営野球場')!;
    const eye = tvRigs(s).main;
    const k = 1 - 4 / Math.hypot(eye.x, eye.z);
    const tower = (x: number, z: number) => ({ x, z, deg: 0, fore: 0, half: 4.5 });
    expect(towersInWay(s, [tower(eye.x * k, eye.z * k)], eye)).toHaveLength(1);
    expect(towersInWay(s, [tower(0, -140), tower(eye.x * 1.3, eye.z * 1.3)], eye)).toHaveLength(0);
  });
});

describe('客席の形', () => {
  it('段は端から端まで水平で、壁に沿って折り返したり重なったりしない', () => {
    let checked = 0;
    for (const s of smooth) {
      const plan = getStadiumLook(s)!.plan;
      if (!plan) continue;
      const loop = planLoop(s, getStadiumLook(s)!);
      for (const st of plan.stands) {
        const level = loop.level.get(st);
        if (level === undefined) continue;
        checked++;
        const [l0, l1] = [lenAtDeg(loop, st.from), lenAtDeg(loop, st.to)];
        for (const d of [1, 5, 10, 15]) {
          const row = Array.from({ length: 25 }, (_, i) => {
            const w = spotAt(loop, l0 + ((l1 - l0) * i) / 24);
            return { ...behind(w, d), y: planStandY(st, w, i / 24, spanAt(st.d0, i / 24, w) + d, level), w };
          });
          const ys = row.map((q) => q.y);
          expect(Math.max(...ys) - Math.min(...ys), `${s.name} ${st.from} 高さ`).toBeLessThan(0.02);
          for (let i = 1; i < row.length; i++) {
            const [a, b] = [row[i - 1], row[i]];
            const wall = Math.hypot(b.w.x - a.w.x, b.w.z - a.w.z);
            const along = ((b.x - a.x) * (b.w.x - a.w.x) + (b.z - a.z) * (b.w.z - a.w.z)) / wall;
            // 奥の列は、壁と同じ向きに、壁の 0.6〜2.4 倍の長さで並ぶ
            expect(along / wall, `${s.name} ${st.from} ${i} d=${d}`).toBeGreaterThan(0.6);
            expect(along / wall, `${s.name} ${st.from} ${i} d=${d}`).toBeLessThan(2.4);
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(250);
  });

  it('本塁の後ろと一・三塁側で、同じ奥行きの段が同じ高さになる', () => {
    for (const s of smooth) {
      const look = getStadiumLook(s)!;
      if (look.plan) continue;
      const bm = computeStadiumBoundaryMetrics(s);
      for (let d = Math.ceil(backFront(bm, look.rake?.[0] ?? 0.66)) + 1; d < look.depth; d++) for (const u of [0, 0.03, 0.08, 0.15]) {
        expect(sideStandY(s, bm, look, 1, u, d), `${s.name} ${d}`).toBeCloseTo(backStandY(bm, look, d), 5);
      }
    }
  });

  it('本塁の後ろの壁は側壁へ切れ目なくつながり、内側へ折れない。丸い壁の球場には角がない', () => {
    expect(smooth.length).toBeGreaterThan(250);
    for (const s of smooth) {
      const bm = computeStadiumBoundaryMetrics(s);
      const pts = Array.from({ length: 61 }, (_, i) => backWallPoint(bm, i / 60));
      for (const sign of [1, -1] as const) for (const q of [9.5, 10.5]) {
        const p = foulWallAt(bm, sign, q);
        pts[sign > 0 ? 'push' : 'unshift']({ x: (sign * (q + p)) / Math.SQRT2, z: (p - q) / Math.SQRT2 });
      }
      const dir = pts.slice(1).map((q, i) => Math.atan2(q.z - pts[i].z, q.x - pts[i].x));
      for (let i = 1; i < dir.length; i++) {
        const turn = Math.abs(Math.atan2(Math.sin(dir[i] - dir[i - 1]), Math.cos(dir[i] - dir[i - 1])));
        expect((turn * 180) / Math.PI, `${s.name} ${i}`).toBeLessThan((proFoulOf(s) ?? foulGroundOf(s)).flat ? 66 : 9);
      }
    }
  });
});

describe('ファウルグラウンド', () => {
  it('表の球場はすべて実在し、測った値がそのまま壁の位置になる。測れていない球場は推定と分かる', () => {
    const byName = new Map(specs.map((s) => [s.name, s]));
    for (const [name, f] of Object.entries(FOUL_GROUNDS)) {
      const s = byName.get(name);
      expect(s, name).toBeDefined();
      expect(f.source, name).not.toBe('ESTIMATE');
      expect(f.back, name).toBeGreaterThan(9);
      expect(f.back, name).toBeLessThan(28);
      const m = computeStadiumBoundaryMetrics(s!);
      expect(m.backstopRadius, name).toBe(f.back);
      // 左右それぞれ、測った6か所がそのまま壁の位置になる
      ([-1, 1] as const).forEach((sign, i) => {
        expect(foulWallAt(m, sign, BACK_WALL_JOIN_S), name).toBeCloseTo(f.wide, 6);
        FOUL_KNOTS.forEach((k, j) => {
          const [len, end] = i ? [m.rightLineLen, m.rightSideWallEndS] : [m.leftLineLen, m.leftSideWallEndS];
          // 図面から折れ目ごとに読んだ壁は、下の2行で折れ目を確かめる
          if (!f.drawn || j === 5) expect(foulWallAt(m, sign, j === 5 ? end : k < 0 ? len + k : k), `${name} ${sign} ${k}`).toBeCloseTo(f.sides[i][j], j === 5 ? 6 : 1);
        });
        const end = i ? m.rightSideWallEndS : m.leftSideWallEndS;
        for (const [q, p] of f.drawn?.[i] ?? []) if (q < end - 1) expect(foulWallAt(m, sign, q), `${name} ${sign} ${q}`).toBeCloseTo(p, 1);
      });
      // 平らな壁は、真後ろの両わきも同じ奥行き。弓なりの壁は、角へ向かって前へ出る
      if (f.flat) for (const x of [0.3, 0.6, 0.85]) {
        const z = f.back - (f.bow ?? 0) * x * x;
        expect(Math.abs(backWallRadius(m, x * f.flat, z) - Math.hypot(x * f.flat, z)), name).toBeLessThan(0.15);
      }
      expect(backWallPoint(m, 0.5).z, name).toBeCloseTo(f.back, 6);
    }
    expect(foulGroundOf({ name: 'どこかの球場', foulLine: 95, center: 120, fenceHeight: 2 } as StadiumSpec).source).toBe('ESTIMATE');
  });

  it('打球・野手・描画が、同じ壁の線を使う', () => {
    for (const s of smooth.filter((_, i) => i % 6 === 0)) {
      const m = computeStadiumBoundaryMetrics(s);
      for (const spray of [180, 160, -150, 135, -125]) {
        const sim = simulateBattedBall({ exitVelocityKmh: 110, launchAngleDeg: 5, sprayAngleDeg: spray, stadium: s });
        const far = Math.max(...sim.samples.map((q) => ((Math.abs(q.x) - q.z) / Math.SQRT2 < BACK_WALL_JOIN_S ? fromBackWall(m.back!, q.x, q.z).d : -9)));
        // 壁の手前ではね返る（外へ抜けない・手前の空中で止まらない）
        expect(far, `${s.name} ${spray}`).toBeLessThan(0.05);
        expect(far, `${s.name} ${spray}`).toBeGreaterThan(-1.2);
      }
      for (let a = -100; a <= 100; a += 7) {
        const [x, z] = [40 * Math.sin((a * Math.PI) / 180), 40 * Math.cos((a * Math.PI) / 180)];
        const c = clampFieldPositionToWalls(x, z, s, 0.65);
        expect(distanceOutsideWall(s, m, c.x, c.z), `${s.name} ${a}`).toBeLessThan(-0.3);
      }
    }
  });
});

describe('唐津市野球場', () => {
  const list = getAllStadiumCatalog();
  const s = list.find((e) => e.spec.name === '唐津市野球場')!;

  it('佐賀県の球場として一覧にあり、唐津市民球場でも探せる', () => {
    expect(s.prefecture).toBe('佐賀県');
    expect(findStadiums(list, '', '唐津市民球場')).toEqual([list.indexOf(s)]);
    expect([s.spec.foulLine, s.spec.center, s.spec.capacity]).toEqual([96, 121, 3701]);
    expect(towerSpots(s.spec, computeStadiumBoundaryMetrics(s.spec), getStadiumLook(s.spec)!)).toHaveLength(4);
  });

  it('佐賀大会の序盤の会場に選ばれる', () => {
    const rng = new Rng('karatsu');
    const used = new Set(Array.from({ length: 60 }, () => chooseMatchStadium('OFFICIAL', '佐賀県', false, rng, undefined, undefined, true).name));
    expect(used).toContain('唐津市野球場');
  });
});

describe('外野フェンスの曲線', () => {
  const rad = Math.PI / 180;
  const byName = new Map(specs.map((s) => [s.name, s]));

  it('写真や平面図で測った球場は、その曲線を使う。両翼と中堅は公表の距離のままで、左右対称', () => {
    for (const [name, curve] of Object.entries(FENCE_SHAPES)) {
      const s = byName.get(name)!;
      expect(s, name).toBeDefined();
      expect(s.fenceCurve ?? s.fenceLine, name).toBeUndefined();
      expect(fenceDistance(s, 0), name).toBeCloseTo(s.center, 6);
      expect(fenceDistance(s, 45 * rad), name).toBeCloseTo(s.rightFoulLine ?? s.foulLine, 6);
      for (const [deg, m] of curve) expect(fenceDistance(s, deg * rad), `${name} ${deg}`).toBeCloseTo(m, 6);
      for (let d = 1; d <= 45; d++) {
        const r = fenceDistance(s, d * rad);
        expect(r, `${name} ${d}`).toBeCloseTo(fenceDistance(s, -d * rad), s.rightFoulLine ? 0 : 6);
        // 中堅からポールへ向かって、近くなるだけ（へこみや出っ張りがない）
        expect(r, `${name} ${d}`).toBeLessThanOrEqual(fenceDistance(s, (d - 1) * rad) + 0.06);
      }
    }
  });

  it('しまなみ球場と明石は、左中間・右中間が中堅とほぼ同じ深さの卵形。長良川と大宮公園は、左中間・右中間が浅い', () => {
    const drop = (name: string) => {
      const s = byName.get(name)!;
      return (s.center - fenceDistance(s, 22.5 * rad)) / (s.center - s.foulLine);
    };
    for (const n of ['ぶんちゃんしまなみ球場', '明石トーカロ球場']) expect(drop(n), n).toBeLessThan(0.15);
    for (const n of ['ぎふしん長良川球場', '埼玉県営大宮公園野球場']) expect(drop(n), n).toBeGreaterThan(0.4);
  });
});

describe('左右の形と、客席のつながり', () => {
  it('地方球場のファウルグラウンドは左右対称。左右差があるのは、平面図と写真で確かめたメジャーの球場だけ', () => {
    const uneven = specs.filter((s) => s.kind !== 'RARE' && (s.leftFoulLine ?? s.foulLine) === (s.rightFoulLine ?? s.foulLine)).filter((s) => {
      const m = computeStadiumBoundaryMetrics(s);
      return [8.5, 26.5, 45, 60, 75, 85, 92].some((at) => Math.abs(foulWallAt(m, -1, at) - foulWallAt(m, 1, at)) > 0.01);
    }).map((s) => s.name);
    const byKind = new Map(specs.map((s) => [s.name, s.kind]));
    expect(uneven.filter((n) => !PRO_FOULS[n])).toEqual([]);
    const pro = Object.entries(PRO_FOULS).filter(([, p]) => p.walls[0].join() !== p.walls[1].join()).map(([n]) => n);
    expect(pro.length).toBe(9);
    expect(pro.filter((n) => byKind.get(n) !== 'MLB')).toEqual([]);
    expect(Object.entries(FOUL_GROUNDS).filter(([, p]) => p.sides[0].join() !== p.sides[1].join()).map(([n]) => n)).toEqual([]);
  });

  it('地方球場のポール際の空きが、片側だけにならない', () => {
    const around = (d: number) => ((d % 360) + 360) % 360;
    const uneven = specs.filter((s) => {
      const stands = REGIONAL_PLANS[s.name] && getStadiumLook(s)?.plan?.stands;
      if (!stands) return false;
      const open = (side: number) => {
        let n = 0;
        for (let d = 70; d < 100; d += 0.5) if (!stands.some((c) => around(side * d - c.from) < c.to - c.from)) n += 0.5;
        return n;
      };
      return Math.abs(open(1) - open(-1)) > 4;
    });
    // 城南球場は、一塁側の奥だけが芝の土手（航空写真）
    expect(uneven.map((s) => s.name)).toEqual(['高崎市城南球場']);
  });

  it('プロとメジャーの客席にも、細い切れ込みがない', () => {
    const slits = specs.filter((s) => {
      const stands = getStadiumLook(s)?.plan?.stands;
      if (!stands || REGIONAL_PLANS[s.name]) return false;
      const around = (d: number) => ((d % 360) + 360) % 360;
      return stands.some((a) => stands.some((b) => {
        const gap = around(b.from - a.to);
        return gap > 0.01 && gap <= 3 && !stands.some((c) => around(a.to + gap / 2 - c.from) < c.to - c.from);
      }));
    });
    expect(slits.map((s) => s.name)).toEqual([]);
  });

  it('地方球場の客席に、図面の書き分けでできた細い切れ込みがない', () => {
    const aisles = new Set<string>();
    for (const s of specs) {
      const look = getStadiumLook(s);
      if (s.kind !== 'OFFICIAL' || !look?.plan || !REGIONAL_PLANS[s.name]) continue;
      const around = (d: number) => ((d % 360) + 360) % 360;
      const { stands } = look.plan;
      for (const a of stands) for (const b of stands) {
        const gap = around(b.from - a.to);
        if (a === b || gap < 0.01 || gap > 3) continue;
        if (stands.some((c) => c !== a && c !== b && around(a.to + gap / 2 - c.from) < c.to - c.from)) continue;
        aisles.add(s.name);
      }
    }
    // この2球場だけは、ネット裏と一・三塁側の間に本物の通路がある
    expect([...aisles].sort()).toEqual(['さきがけ八橋球場', '弘前市運動公園はるか夢球場'].sort());
  });
});
