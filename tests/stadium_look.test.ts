import { behind, lenAtDeg, planLoop, planStandY, spanAt, spotAt } from '../src/render/planShape';
import { lightSpots } from '../src/render/stadiumLights';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { buildFenceVision, boardSpans, buildOutfieldNet } from '../src/render/fenceParts';
import { FENCE_NAMES, fenceLookOf, sideNetOf } from '../src/render/stadiumFence';
import { chooseMatchStadium, computeStadiumBoundaryMetrics, fenceDistance, fenceHeightAt, getAllStadiumCatalog, getSideFenceTotalHeightAtS, foulWallAt, PREFECTURE_STADIUMS } from '../src/render/stadium';
import { spectatorEyePosition } from '../src/render/cameraViews';
import { BASE_LOOKS, getStadiumLook, STADIUM_LOOKS } from '../src/render/stadiumLook';
import { RARE_GROUNDS, RARE_LOOKS } from '../src/render/stadiumRare';
import { VENUES } from '../src/render/stadiumVenues';
import { groundProfileOf, isOnDirt } from '../src/render/groundShape';
import { REGIONAL_GROUNDS } from '../src/render/groundRegional';
import { standFloorAt } from '../src/render/standShape';
import { surroundingGroundColor } from '../src/render/stadiumParts';
import { beyondStand, distanceOutsideWall, isOnRoad } from '../src/render/stadiumScenery';
import { simulateBattedBall } from '../src/core/battedBallPhysics';
import { Rng } from '../src/core/rng';

const specs = getAllStadiumCatalog().map((e) => e.spec);

const stubCanvas = () => {
  const pen = new Proxy({}, { get: () => () => undefined, set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
};

describe('球場の外観データ', () => {
  it('公式戦の球場にはすべて個別の外観があり、使われない名前が残っていない', () => {
    const official = specs.filter((s) => s.kind === 'OFFICIAL').map((s) => s.name);
    expect(official.filter((n) => !STADIUM_LOOKS[n])).toEqual([]);
    expect(Object.keys(STADIUM_LOOKS).filter((n) => !official.includes(n))).toEqual([]);
  });

  it('外野席の種類が、写真と資料で確かめたとおりになっている', () => {
    const kinds: Record<string, string[]> = {
      STAND: ['長崎ビッグNスタジアム', 'HARD OFF ECOスタジアム新潟', '倉敷マスカットスタジアム', '坊っちゃんスタジアム', 'ひなたサンマリンスタジアム宮崎'],
      BENCH: ['上毛新聞敷島球場', 'エイジェックスタジアム', '石川県立野球場', '静岡草薙球場', 'ぎふしん長良川球場', '津球場公園内野球場', 'ダイムスタジアム伊勢', '北九州市民球場'],
      BERM: ['オーシャンスタジアム', '長岡市悠久山野球場', '富山市民球場アルペンスタジアム', '津田恒実メモリアルスタジアム', 'レクザムボールパーク丸亀', '埼玉県営大宮公園野球場', '弁慶スタジアム', '平和リース球場', 'ぶんちゃんしまなみ球場'],
      NONE: ['新潟市小針野球場', 'ベーマガSTADIUM', 'みどりと森の運動公園野球場', '高知市野球場', '高崎市城南球場'],
    };
    const wrong = Object.entries(kinds).flatMap(([kind, names]) => names.filter((n) => STADIUM_LOOKS[n]?.outfield !== kind).map((n) => `${n}: ${STADIUM_LOOKS[n]?.outfield}`));
    expect(wrong).toEqual([]);
    // 下が芝生で上が席の外野は、席が外野席の中に収まる
    for (const [n, l] of Object.entries(STADIUM_LOOKS)) {
      if (!l.outUpper) continue;
      expect(l.outfield, n).toBe('BERM');
      expect(l.outUpper.d, n).toBeLessThan(Math.min(...[l.outDepth ?? 0].flat()));
    }
  });

  it('中堅の壁が別に立つ球場では、壁が正面にあり、得点板と重ならない', () => {
    for (const n of ['春日公園野球場', '阿久比球場', '紀三井寺公園野球場', '磐田城山球場', '大野町レインボースタジアム']) expect(STADIUM_LOOKS[n]?.screen, n).toBeDefined();
    for (const [n, { screen, board }] of Object.entries(STADIUM_LOOKS)) {
      if (!screen) continue;
      const spec = specs.find((s) => s.name === n)!;
      // 投手の後ろに来る位置で、フェンスより高い
      expect(Math.abs(screen.deg), n).toBeLessThanOrEqual(8);
      expect(screen.h, n).toBeGreaterThan(spec.fenceHeight + 3);
      const apart = Math.tan((Math.abs((board.deg ?? 0) - screen.deg) * Math.PI) / 180) * spec.center;
      expect(apart, n).toBeGreaterThan((screen.w + board.width) / 2 - 0.5);
    }
  });

  it('センター側の観客席は、壁や得点板の真後ろにならない', () => {
    for (const s of specs) {
      const l = getStadiumLook(s);
      if (!l || l.board.up || l.board.twin) continue;
      const eye = spectatorEyePosition(s, 'CENTER');
      const deg = (Math.atan2(eye.x, -eye.z) * 180) / Math.PI;
      // 実測した球場の得点板は客席の後ろに立つ。席がその前なら、視界はふさがれない
      const behind = Math.hypot(eye.x, eye.z) - fenceDistance(s, (deg * Math.PI) / 180);
      if ((l.plan || l.outline) && (l.board.back ?? 0) > behind + 2) continue;
      for (const [at, w] of [[l.board.deg ?? 0, l.board.width], ...(l.screen ? [[l.screen.deg, l.screen.w]] : [])]) {
        expect(Math.tan((Math.abs(deg - at) * Math.PI) / 180) * s.center, s.name).toBeGreaterThan(w / 2 + 1);
      }
    }
  });

  it('外観データがないのは学校の球場だけで、レア球場は4つとも専用の外観を使う', () => {
    for (const s of specs) expect(getStadiumLook(s) === null, s.name).toBe(Boolean(s.isSchoolGround));
    const rare = specs.filter((s) => s.kind === 'RARE');
    expect(rare.map((s) => s.name).sort()).toEqual(Object.keys(RARE_LOOKS).sort());
    expect(Object.keys(RARE_GROUNDS).sort()).toEqual(Object.keys(RARE_LOOKS).sort());
    for (const s of rare) {
      const l = getStadiumLook(s)!;
      expect(l, s.name).toBe(RARE_LOOKS[s.name]);
      expect(l.plan!.stands.length, s.name).toBeGreaterThan(4);
      expect(l.scenery!.length, s.name).toBeGreaterThan(4);
    }
    for (const key of ['seats', 'wall', 'board'] as const) expect(new Set(rare.map((s) => JSON.stringify(getStadiumLook(s)![key]))).size, key).toBe(4);
  });

  it('レア球場の作り直しで、打球の判定に使う壁の位置・高さと、土の範囲が変わらない', () => {
    // [側壁の幅, ネット裏まで, フェンス]。側壁はポールまで平行
    const kept: Record<string, [number, number, number]> = {
      '牢獄球場（監獄スタジアム）': [11, 15, 20], '縦長球場（オーバルスタジアム）': [20.5, 23, 1.5],
      'ヘンテコ球場（極端左右非対称）': [15.5, 18.5, 3], '長細球場（ニードルスタジアム）': [11, 16, 2],
    };
    for (const s of specs.filter((x) => x.kind === 'RARE')) {
      const m = computeStadiumBoundaryMetrics(s);
      expect([m.foulWallOffset, m.backstopRadius, m.fenceHeight], s.name).toEqual(kept[s.name]);
      expect([m.foulPoleGap, m.backstopWallHeight, m.sideWallHeight, m.outfieldNetHeight], s.name).toEqual([m.foulWallOffset, 3.4, 1.35, 0]);
      expect(sideNetOf(s), s.name).toEqual({ top: 3.45, reach: 36 });
      for (let x = -60; x <= 60; x += 1.5) for (let z = -s.center; z <= 14; z += 1.5) {
        const old = Math.min((Math.hypot(x / 24.8, (z + 18.5) / 23) - 1) * 23, Math.hypot(x, z - 0.2) - 4.3) <= 0;
        if (isOnDirt(s, x, z) !== old) expect.fail(`${s.name} ${x},${z}`);
      }
    }
  });

  it('客席の奥行き・客の入り・得点板の幅が、組み立てられる範囲に収まる', () => {
    for (const s of specs) {
      const l = getStadiumLook(s);
      if (!l) continue;
      expect(l.seats.length, s.name).toBeGreaterThan(0);
      expect(l.depth, s.name).toBeGreaterThanOrEqual(6);
      // 甲子園は、航空写真で測った実際の奥行き
      expect(l.depth, s.name).toBeLessThanOrEqual(l.outline ? 48 : 32);
      expect(l.reach, s.name).toBeGreaterThan(20);
      expect(l.crowd, s.name).toBeGreaterThan(0);
      expect(l.crowd, s.name).toBeLessThanOrEqual(1);
      // 高く掲げる大型ビジョンは、外野席の上に張り出すほど広い
      expect(l.board.width, s.name).toBeLessThanOrEqual(l.board.y !== undefined ? 106 : l.board.twin ? 80 : l.board.up ? 56 : 36);
    }
  });
});

describe('球場のまわりの地面', () => {
  it('どの球場も、外の下地は白くまぶしい色にならない', () => {
    const bright: string[] = [];
    for (const spec of specs) {
      const look = getStadiumLook(spec);
      if (!look) continue;
      const c = surroundingGroundColor(look);
      const luma = Number.isInteger(c) ? (0.2126 * (c >> 16) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255)) / 255 : 1;
      if (luma > 0.64) bright.push(`${spec.name} ${luma.toFixed(2)}`);
    }
    expect(bright).toEqual([]);
  });

  it('道路・広場・川・駐車場などの板が、グラウンドにも客席にも重ならない', () => {
    const wrong: string[] = [];
    let roads = 0;
    for (const s of specs) {
      const l = getStadiumLook(s);
      const plates = (l?.scenery ?? []).filter((o) => o.k === 'ROAD');
      if (!l || plates.length === 0) continue;
      const bm = computeStadiumBoundaryMetrics(s);
      const edge = Array.from({ length: 361 }, (_, i) => beyondStand(s, bm, l, i - 180, 0));
      plates.forEach((road) => {
        roads++;
        for (let x = -200; x <= 200; x += 2.5) for (let y = -120; y <= 200; y += 2.5) {
          if (!isOnRoad(road, x, y)) continue;
          const deg = Math.round((Math.atan2(x, y) * 180) / Math.PI) + 180;
          // 客席の端は1度きざみなので、2m までは同じ所とみなす
          if (distanceOutsideWall(s, bm, x, -y) > 0 && Math.hypot(x, y) > edge[deg] - 2) continue;
          wrong.push(`${s.name} ${road.kind ?? '道路'} ${JSON.stringify(road.pts[0])} の ${x},${y}`);
          return;
        }
      });
    }
    expect(wrong).toEqual([]);
    expect(roads).toBeGreaterThan(40);
  });

  it('板の上かどうかは、描いている幅と長さで決まる', () => {
    const plaza = { k: 'ROAD' as const, pts: [[-20, 0], [20, 0]] as [number, number][], w: 10, kind: 'PLAZA' as const };
    expect([isOnRoad(plaza, 0, 4.9), isOnRoad(plaza, 21.9, 0), isOnRoad(plaza, 0, 5.1), isOnRoad(plaza, 22.1, 0)]).toEqual([true, true, false, false]);
    // 道路は歩道、川は土手のぶんだけ広い
    expect(isOnRoad({ ...plaza, kind: undefined }, 0, 7.9)).toBe(true);
    expect(isOnRoad({ ...plaza, kind: 'RIVER' }, 0, 13.9)).toBe(true);
  });
});

describe('学校の球場', () => {
  const school = specs.find((s) => s.isSchoolGround)!;

  it('バックネット裏と外野の奥に客席はなく、越えた球は地面に落ちる', () => {
    expect(standFloorAt(school, 'BACK', 0, 20)).toBe(0);
    expect(standFloorAt(school, 'OUT', 0, -(school.center + 8))).toBe(0);
  });

  it('外野まで全面が土で、打球も土の上として扱う', () => {
    for (const [x, z] of [[0, -100], [-50, -70], [50, -70], [0, -19], [20, 0]]) expect(isOnDirt(school, x, z)).toBe(true);
    const sim = simulateBattedBall({ exitVelocityKmh: 135, launchAngleDeg: 12, sprayAngleDeg: 10, stadium: school });
    expect(sim.bounces.length).toBeGreaterThan(0);
    expect(sim.bounces.every((b) => b.surface === 'DIRT')).toBe(true);
  });

  it('一・三塁側は芝の土手で、裏へ越えると地面まで下りる', () => {
    const m = computeStadiumBoundaryMetrics(school);
    const at = (sign: number, s: number, d: number) => {
      const p = m.foulWallOffset + d;
      return standFloorAt(school, 'SIDE', (sign * (s + p)) / Math.SQRT2, (-s + p) / Math.SQRT2)!;
    };
    for (const sign of [-1, 1]) {
      expect(at(sign, 45, 9)).toBeGreaterThan(at(sign, 45, 3));
      expect(at(sign, 45, 9)).toBeLessThan(4.2);
      expect(at(sign, 45, 18)).toBe(0);
    }
  });
});

describe('予選で使われた球場', () => {
  it('47都道府県すべてにあり、名前が重ならず、収容人数を持つ', () => {
    const names = VENUES.map((v) => v.spec.name);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
    for (const v of VENUES) {
      expect(PREFECTURE_STADIUMS[v.prefecture], v.spec.name).toBeDefined();
      expect(v.spec.capacity, v.spec.name).toBeGreaterThan(0);
      expect(v.spec.foulLine, v.spec.name).toBeGreaterThanOrEqual(85);
      expect(v.spec.center, v.spec.name).toBeGreaterThan(v.spec.foulLine);
    }
  });

  it('1〜4回戦では県内のどの球場にもなり、準決勝・決勝はメイン球場のまま', () => {
    const rng = new Rng(5);
    const want = new Set(['神奈川県'].flatMap((p) => [PREFECTURE_STADIUMS[p].sub.name, ...VENUES.filter((v) => v.prefecture === p).map((v) => v.spec.name)]));
    const got = new Set<string>();
    for (let i = 0; i < 600; i++) got.add(chooseMatchStadium('OFFICIAL', '神奈川県', false, rng, undefined, undefined, true).name);
    expect(got).toEqual(want);
    expect(chooseMatchStadium('OFFICIAL', '神奈川県', true, rng, undefined, undefined, true).name).toBe(PREFECTURE_STADIUMS['神奈川県'].main.name);
  });
});

describe('実測したフェンスの曲線', () => {
  it('両翼・中堅・測った点を必ず通り、途中で行き過ぎない', () => {
    const measured = specs.filter((s) => s.fenceCurve);
    expect(measured.length).toBeGreaterThan(6);
    for (const s of measured) {
      const at = (deg: number) => fenceDistance(s, (deg * Math.PI) / 180);
      const pts: [number, number][] = [[-45, s.leftFoulLine ?? s.foulLine], [0, s.center], [45, s.rightFoulLine ?? s.foulLine], ...s.fenceCurve!];
      for (const [deg, d] of pts) expect(at(deg), `${s.name} ${deg}`).toBeCloseTo(d, 6);
      const sorted = [...pts].sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < sorted.length; i++) {
        const [lo, hi] = [Math.min(sorted[i - 1][1], sorted[i][1]), Math.max(sorted[i - 1][1], sorted[i][1])];
        for (let k = 0; k <= 8; k++) {
          const d = at(sorted[i - 1][0] + ((sorted[i][0] - sorted[i - 1][0]) * k) / 8);
          expect(d).toBeGreaterThanOrEqual(lo - 1e-6);
          expect(d).toBeLessThanOrEqual(hi + 1e-6);
        }
      }
    }
  });
});

describe('球場の形と判定の一致', () => {
  it('捕手の後ろの壁の高さは外観データと同じ', () => {
    for (const s of specs) {
      const l = getStadiumLook(s);
      if (l) expect(computeStadiumBoundaryMetrics(s).backstopWallHeight, s.name).toBeCloseTo(l.backstop.h, 6);
    }
  });

  it('外野席に落ちる高さはフェンス際から奥へ下がらず、スタンドの外は地面', () => {
    for (const s of specs) {
      const l = getStadiumLook(s);
      if (!l || l.outfield === 'NONE') continue;
      const phi = (20 * Math.PI) / 180;
      const at = (d: number) => {
        const r = fenceDistance(s, phi) + d;
        return standFloorAt(s, 'OUT', r * Math.sin(phi), -r * Math.cos(phi))!;
      };
      expect(at(6), s.name).toBeGreaterThanOrEqual(at(1) - 1e-6);
      expect(at(60), s.name).toBe(0);
    }
  });

  it('実測した球場では、どの客席に入った打球も、描いている席の高さに落ちる', () => {
    let checked = 0;
    for (const s of specs) {
      const look = getStadiumLook(s);
      if (!look?.plan) continue;
      const loop = planLoop(s, look);
      const rows = look.plan.stands.map((st) => ({ st, l0: lenAtDeg(loop, st.from), l1: lenAtDeg(loop, st.to) }));
      for (const { st, l0, l1 } of rows) for (const t of [0.2, 0.5, 0.8]) for (const k of [0.3, 0.7]) {
        const spot = spotAt(loop, l0 + (l1 - l0) * t);
        const [d0, d1] = [spanAt(st.d0, t, spot), spanAt(st.d1, t, spot)];
        const d = d0 + (d1 - d0) * k;
        const p = behind(spot, d);
        const deg = Math.abs((Math.atan2(p.x, -p.z) * 180) / Math.PI);
        const floor = standFloorAt(s, deg < 45 ? 'OUT' : p.z > 0 ? 'BACK' : 'SIDE', p.x, p.z)!;
        // 上に階が重なっていれば、その上に落ちる
        expect(floor, `${s.name} ${st.from}-${st.to} t=${t} k=${k}`).toBeGreaterThan(planStandY(st, spot, t, d, loop.level.get(st)) - 0.7);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(700);
  });

  it('プロ野球の本拠地は、外野席の階の数と奥行きが実際のとおり', () => {
    const at = (name: string, deg: number, d: number) => {
      const s = specs.find((q) => q.name.startsWith(name))!;
      const p = behind(spotAt(planLoop(s, getStadiumLook(s)!), lenAtDeg(planLoop(s, getStadiumLook(s)!), deg)), d);
      return standFloorAt(s, Math.abs(deg) < 80 ? 'OUT' : 'SIDE', p.x, p.z)!;
    };
    // 名古屋と大阪は、外野にも上の階がある
    for (const deg of [-50, 50]) for (const n of ['バンテリン', '京セラ']) expect(at(n, deg, 28), n).toBeGreaterThan(at(n, deg, 10) + 8);
    // マツダは、右翼だけに急な上段席があり、左翼はとても薄い
    expect(at('MAZDA', 47, 30)).toBeGreaterThan(at('MAZDA', 47, 15) + 8);
    expect(at('MAZDA', -60, 25)).toBe(0);
    // 横浜は、両翼のポールぎわだけに増設席が載る
    expect(at('横浜スタジアム', 75, 36)).toBeGreaterThan(20);
    expect(at('横浜スタジアム', -70, 36)).toBeGreaterThan(20);
    expect(at('横浜スタジアム', 30, 36)).toBe(0);
    // 神宮の外野席は、奥行き30mほどの1層
    expect(at('明治神宮', 40, 26)).toBeGreaterThan(8);
    expect(at('明治神宮', 40, 40)).toBe(0);
  });

  it('照明は球場ごとの本数で、塔どうしが重ならない', () => {
    const count = (name: string) => {
      const l = getStadiumLook(specs.find((s) => s.name.includes(name))!)!.lights;
      return l ? lightSpots(l).length : 0;
    };
    expect(['日立市池', 'あいづ', '国府台', 'ZOZO'].map(count)).toEqual([0, 0, 0, 0]);
    expect(['甲子園', 'こまち', '明治神宮野球場', '倉敷'].map(count)).toEqual([4, 4, 6, 2]);
    for (const s of specs) {
      const l = getStadiumLook(s)?.lights;
      if (!l) continue;
      const spots = lightSpots(l);
      expect(spots.length, s.name).toBe(l.count);
      const degs = spots.map(([d]) => d).sort((a, b) => a - b);
      for (let i = 1; i < degs.length; i++) expect(degs[i] - degs[i - 1], s.name).toBeGreaterThan(8);
    }
  });

  it('土と芝の境目は、実際の球場の形どおり', () => {
    const at = (spec: (typeof specs)[number], s: number, p: number) => isOnDirt(spec, (s + p) * Math.SQRT1_2, (-s + p) * Math.SQRT1_2);
    const byName = (n: string) => specs.find((s) => s.name.startsWith(n))!;
    const [koshien, jingu, nagoya, mazda] = ['阪神甲子園', '明治神宮', 'バンテリン', 'MAZDA'].map(byName);
    // 甲子園：土は本塁の後ろ12mまでと、ラインの外13mまで。その先は芝で、フェンスぎわは人工芝
    expect(isOnDirt(koshien, 0, 10)).toBe(true);
    expect(isOnDirt(koshien, 0, 14)).toBe(false);
    expect(at(koshien, 20, 11)).toBe(true);
    expect(at(koshien, 20, 15)).toBe(false);
    expect(isOnDirt(koshien, 0, -52)).toBe(true);
    expect(isOnDirt(koshien, 0, -115)).toBe(false);
    // 神宮：二塁の後ろは弧の形の土、投手と塁のあいだは芝
    expect(isOnDirt(jingu, 0, -44)).toBe(true);
    expect(isOnDirt(jingu, 8, -24)).toBe(false);
    // バンテリンドーム：塁のまわりだけ土
    expect(isOnDirt(nagoya, 0, -39)).toBe(true);
    expect(isOnDirt(nagoya, 0, -44)).toBe(false);
    // マツダ：フェンスぎわと、ファウル側の壁ぎわも土
    expect(isOnDirt(mazda, 0, -119)).toBe(true);
    expect(isOnDirt(mazda, 0, -100)).toBe(false);
    expect(at(mazda, 24, 17)).toBe(true);
  });

  it('地方球場の土は、投手を中心にした円。ファウルゾーンまで土の球場だけ、壁まで続く', () => {
    const at = (spec: (typeof specs)[number], s: number, p: number) => isOnDirt(spec, (s + p) * Math.SQRT1_2, (-s + p) * Math.SQRT1_2);
    const byName = (n: string) => specs.find((s) => s.name.startsWith(n))!;
    const [hachioji, maishima] = ['スリーボンドスタジアム八王子', '大阪シティ信用金庫'].map(byName);
    expect(isOnDirt(hachioji, 0, 9)).toBe(true);
    expect(isOnDirt(hachioji, 0, 13)).toBe(false);
    expect(isOnDirt(hachioji, 0, -46)).toBe(true);
    expect(isOnDirt(hachioji, 0, -49)).toBe(false);
    expect(at(hachioji, 32, 12)).toBe(false);
    expect(at(maishima, 32, 12)).toBe(true);
  });

  it('グラウンドの表の名前はすべて実在し、内野の種類と土の形が食い違わない', () => {
    const names = new Set(specs.map((s) => s.name));
    expect(Object.keys(REGIONAL_GROUNDS).filter((n) => !names.has(n))).toEqual([]);
    for (const s of specs) {
      const g = groundProfileOf(s);
      expect(Boolean(g), s.name).toBe(getStadiumLook(s) !== null);
      if (g) expect(['ROUND', 'FULL', 'EGG', 'OVAL'].includes(g.infield.k), s.name).toBe((s.infieldSurface ?? 'DIRT') === 'DIRT');
    }
  });

  it('捕手の後ろの壁は、写真で確かめた球場を除いて、白くない', () => {
    const luma = (c: number) => 0.3 * ((c >> 16) & 255) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255);
    for (const s of specs) {
      const b = getStadiumLook(s)?.backstop;
      if (b && !b.seen) expect(luma(b.color ?? s.fenceColor ?? 0xffffff), s.name).toBeLessThan(150);
    }
  });

  it('公式戦球場のファウルゾーンはポールへ向けて狭まり、学校とレア球場は平行のまま', () => {
    for (const s of specs) {
      const m = computeStadiumBoundaryMetrics(s);
      for (const sign of [-1, 1] as const) {
        const end = sign < 0 ? m.leftSideWallEndS : m.rightSideWallEndS;
        let before = Infinity;
        for (let k = 0; k <= 20; k++) {
          const p = foulWallAt(m, sign, m.sideWallStartS + ((end - m.sideWallStartS) * k) / 20);
          // 平面図で読んだ球場には、ポール際で一度広がる所（東京ドームなど）もある
          if (!groundProfileOf(s)?.foul?.drawn) expect(p, s.name).toBeLessThanOrEqual(before + 1e-9);
          // ポール際で、壁とフェンスのすき間がほとんどない球場もある
          expect(p, s.name).toBeGreaterThan(m.sideLines ? 0.29 : 1);
          before = p;
        }
        // 航空写真で測った球場には、ポール際が12mほどある所も、フェンスが白線より外へ角ばって続く所もある
        if (!s.isSchoolGround && s.kind !== 'RARE') expect(before, s.name).toBeLessThanOrEqual(m.back ? 23 : 7);
        else expect(before, s.name).toBe(m.foulWallOffset);
      }
    }
  });

  it('狭まっていく壁に当たった打球は、壁の外へ抜けない', () => {
    for (const s of specs.filter((x) => getStadiumLook(x)).slice(0, 40)) {
      const m = computeStadiumBoundaryMetrics(s);
      for (const spray of [-56, -50, 48, 53, 60]) {
        const sim = simulateBattedBall({ exitVelocityKmh: 150, launchAngleDeg: 3, sprayAngleDeg: spray, stadium: s });
        for (const q of sim.samples) {
          const along = (Math.abs(q.x) - q.z) * Math.SQRT1_2;
          const p = (Math.abs(q.x) + q.z) * Math.SQRT1_2;
          if (along > m.sideWallStartS) expect(p, `${s.name} ${spray}`).toBeLessThanOrEqual(foulWallAt(m, q.x < 0 ? -1 : 1, along) + 0.05);
        }
      }
    }
  });

  it('上側が網のフェンスでは、網に当たった打球がラバーより手前に落ちる', () => {
    const jingu = specs.find((s) => s.name === '明治神宮野球場')!;
    expect(jingu.fenceSolid).toBeLessThan(jingu.fenceHeight);
    let seen = 0;
    for (let v = 120; v <= 165; v += 0.5) {
      for (const angle of [16, 19, 22, 25]) {
        const shot = { exitVelocityKmh: v, launchAngleDeg: angle, sprayAngleDeg: 0 };
        const net = simulateBattedBall({ ...shot, stadium: jingu });
        const pad = simulateBattedBall({ ...shot, stadium: { ...jingu, fenceSolid: undefined } });
        expect(net.clearedFenceHR).toBe(pad.clearedFenceHR);
        expect(net.hitFenceWall).toBe(pad.hitFenceWall);
        const back = (r: typeof net) => Math.hypot(r.samples.at(-1)!.x, r.samples.at(-1)!.z);
        if (Math.abs(back(net) - back(pad)) > 1) {
          seen++;
          expect(back(net)).toBeGreaterThan(back(pad));
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('フェンスの表の球場名は、すべて実在の球場データにある', () => {
    const names = new Set(specs.map((s) => s.name));
    for (const n of FENCE_NAMES) expect(names.has(n), n).toBe(true);
  });

  it('公式戦の球場は、2.4m以上のフェンスなら金網の有無が決まっていて、ラバーは全体より低い', () => {
    const noNet: string[] = [];
    for (const s of specs.filter((x) => x.kind === 'OFFICIAL')) {
      if (s.fenceSolid === undefined) {
        if (s.fenceHeight >= 2.4) noNet.push(s.name);
        continue;
      }
      expect(s.fenceSolid, s.name).toBeGreaterThan(0.5);
      expect(s.fenceSolid, s.name).toBeLessThan(s.fenceHeight);
      if (s.fenceHeights) expect(Math.max(...s.fenceHeights), s.name).toBe(s.fenceHeight);
    }
    // 金網がないと分かっている（または金網を確かめられない）高いフェンス
    expect([...new Set(noNet)].sort()).toEqual(['エスコンフィールドHOKKAIDO', 'ZOZOマリンスタジアム', '京セラドーム大阪', 'グレースイン前橋市民球場', 'ナスパ・スタジアム', '横浜スタジアム'].sort());
    for (const s of specs.filter((x) => x.isSchoolGround || x.kind === 'RARE')) expect(s.fenceSolid, s.name).toBeUndefined();
  });

  it('外野の金網は、描いた上の端が本塁打の境目、下の端がラバーの境目と同じ高さ', () => {
    // 金網の絵を描く紙だけ、テスト用の空のものにする
    stubCanvas();
    for (const s of specs.filter((x) => x.kind === 'OFFICIAL')) {
      const m = computeStadiumBoundaryMetrics(s);
      const net = buildOutfieldNet(s, m.outfieldMinPhi, m.outfieldMaxPhi, 0xffffff);
      expect(net !== null, s.name).toBe(s.fenceSolid !== undefined);
      if (!net) continue;
      // ふつうの網と、得点板の前の細い網を合わせて、すき間なく端から端まで続く
      const ends: [number, number][] = [];
      for (const wire of net.children.filter((x) => x.name === 'wire' || x.name === 'wireFaint')) {
        const pos = (wire as THREE.Mesh).geometry.getAttribute('position');
        const at = (i: number) => Math.atan2(pos.getX(i), -pos.getZ(i));
        ends.push([at(0), at(pos.count - 1)]);
        for (let i = 0; i < pos.count; i += 2) {
          const phi = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, at(i)));
          expect(pos.getY(i), s.name).toBeCloseTo(s.fenceSolid!, 3);
          expect(pos.getY(i + 1), s.name).toBeCloseTo(Math.max(s.fenceSolid!, fenceHeightAt(s, phi)), 2);
        }
      }
      ends.sort((p, q) => p[0] - q[0]);
      expect(ends[0][0], s.name).toBeCloseTo(m.outfieldMinPhi, 4);
      expect(ends[ends.length - 1][1], s.name).toBeCloseTo(m.outfieldMaxPhi, 4);
      for (let i = 1; i < ends.length; i++) expect(ends[i][0], s.name).toBeCloseTo(ends[i - 1][1], 4);
      // 得点板の前には支柱を立てない
      const posts = net.getObjectByName('posts') as THREE.InstancedMesh;
      const spans = boardSpans(s);
      const mat = new THREE.Matrix4();
      for (let i = 0; i < posts.count; i++) {
        posts.getMatrixAt(i, mat);
        const phi = Math.atan2(mat.elements[12], -mat.elements[14]);
        expect(spans.some(([p, q]) => phi > p + 1e-4 && phi < q - 1e-4), s.name).toBe(false);
      }
    }
    vi.unstubAllGlobals();
  });

  it('内野の金網は、描画と判定が同じ高さと長さを使う', () => {
    for (const s of specs.filter((x) => x.kind === 'OFFICIAL')) {
      const net = sideNetOf(s);
      expect(net.top, s.name).toBeGreaterThan(1.35);
      expect(getSideFenceTotalHeightAtS(s, 30).totalHeight, s.name).toBeCloseTo(net.top, 6);
      expect(getSideFenceTotalHeightAtS(s, 80).totalHeight, s.name).toBeCloseTo(net.reach > 80 ? net.top : 1.35, 6);
    }
  });

  it('図面を重ねても、外観データにある周りの目印（塔・山・建物など）が消えない', () => {
    // 図面で測り直して、別の種類で置き直してよい組み合わせ
    const same: Record<string, string[]> = { RAIL: ['RAIL', 'VIADUCT'], WATER: ['WATER', 'RIVER'], WOODS: ['WOODS', 'BIG_TREES'] };
    // 航空写真で、その向きにないと確かめた物
    const gone = new Set(['HARD OFF ECOスタジアム新潟 WATER']);
    const kinds = (name: string) => (STADIUM_LOOKS[name].scenery ?? []).map((s) => (s.k === 'ROAD' ? s.kind ?? 'ROAD' : s.k) as string);
    const lost: string[] = [];
    for (const [name, base] of Object.entries(BASE_LOOKS)) {
      for (const k of new Set((base.scenery ?? []).map((s) => s.k as string))) {
        if (!gone.has(`${name} ${k}`) && !kinds(name).some((x) => (same[k] ?? [k]).includes(x))) lost.push(`${name} ${k}`);
      }
    }
    expect(lost).toEqual([]);
  });

  it('全球場の周りの物の種類と数が、記録と同じ（減ったら、意図した変更かを確かめる）', () => {
    const ledger = Object.entries(STADIUM_LOOKS).map(([name, look]) => {
      const n: Record<string, number> = {};
      for (const s of look.scenery ?? []) n[s.k] = (n[s.k] ?? 0) + 1;
      return `${name}: ${[...Object.entries(n).sort().map(([k, v]) => `${k}${v}`), ...look.backdrop].join(' ')}`;
    });
    expect(ledger.sort()).toMatchSnapshot();
    expect(Object.entries(RARE_LOOKS).map(([name, l]) => `${name}: ${(l.scenery ?? []).map((s) => s.k).sort().join(' ')}`)).toMatchSnapshot('レア球場');
  });

  it('春日公園野球場の右翼の後ろに、灰色の塔が立つ', () => {
    const tower = STADIUM_LOOKS['春日公園野球場'].scenery?.find((s) => s.k === 'BUILDING');
    expect(tower).toMatchObject({ deg: 20, h: 38 });
  });

  it('横浜スタジアムのフェンスの上部は、金網ではなく黒い映像装置', () => {
    stubCanvas();
    const s = specs.find((x) => x.name === '横浜スタジアム')!;
    const m = computeStadiumBoundaryMetrics(s);
    expect(s.fenceSolid).toBeUndefined();
    expect(s.fenceHeight).toBe(5);
    expect(fenceLookOf(s)?.vision).toMatchObject({ y: 3 });
    expect(buildOutfieldNet(s, m.outfieldMinPhi, m.outfieldMaxPhi, 0)).toBeNull();
    const box = new THREE.Box3().setFromObject(buildFenceVision(s)!.getObjectByName('screen')!);
    expect(box.min.y).toBeCloseTo(3, 3);
    expect(box.max.y).toBeCloseTo(5, 3);
    vi.unstubAllGlobals();
  });

  it('東京の準決勝・決勝は明治神宮野球場で、東京都のメインとして一覧に出る', () => {
    for (let i = 0; i < 20; i++) expect(chooseMatchStadium('OFFICIAL', '東京都', true, new Rng(`t${i}`)).name).toBe('明治神宮野球場');
    expect(getAllStadiumCatalog().find((e) => e.spec.name === '明治神宮野球場')).toMatchObject({ prefecture: '東京都', roleLabel: 'メイン' });
  });
});
