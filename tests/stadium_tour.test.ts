import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Vec3Like } from '../src/render/broadcastCamera';
import type { CameraPlacement } from '../src/render/cameraViews';
import { splashPlacement, splashSec } from '../src/render/openingScene';
import { getAllStadiumCatalog } from '../src/render/stadium';
import { dragTour, findStadiums, panTour, startTour, TOUR_VIEWS, tourPlacement, tourViewsOf, zoomTour } from '../src/render/stadiumTour';

const specs = getAllStadiumCatalog().map((e) => e.spec);
const finite = (o: object) => Object.values(o).every(Number.isFinite);

describe('球場を見るモードの視点', () => {
  it('どの球場・場所でも、地面より上から有効な向きで見る', () => {
    for (const spec of specs) for (const { id } of TOUR_VIEWS) {
      const p = tourPlacement(spec, startTour(spec, id, 16 / 9), 16 / 9);
      expect(finite(p.pos) && finite(p.lookAt), `${spec.name} ${id}`).toBe(true);
      expect(p.pos.y).toBeGreaterThan(1.5);
      expect(p.fov).toBeGreaterThan(5);
      expect(p.fov).toBeLessThan(90);
    }
  });

  it('右へドラッグすると左を向き、いくら動かしても裏返らない', () => {
    const s = startTour(specs[0], 'BACKNET', 16 / 9);
    expect(dragTour(s, 0.3, 0).yaw).toBeLessThan(s.yaw);
    expect(Math.abs(dragTour(s, 0, 99).pitch)).toBeLessThan(Math.PI / 2);
    const air = startTour(specs[0], 'AIR', 16 / 9);
    for (const dy of [-99, 99]) {
      const p = tourPlacement(specs[0], dragTour(air, 0, dy), 16 / 9);
      expect(p.pos.y).toBeGreaterThan(5);
    }
  });

  it('拡大・縮小は決まった範囲で止まる', () => {
    for (const view of ['AIR', 'HOME'] as const) {
      const s = startTour(specs[0], view, 16 / 9);
      expect(zoomTour(s, 1e-6)).toEqual(zoomTour(s, 1e-9));
      expect(zoomTour(s, 1e6)).toEqual(zoomTour(s, 1e9));
    }
  });

  /** 画面の高さを1とした、画面の中心からの位置（右と下が正） */
  const onScreen = (p: CameraPlacement, at: Vec3Like) => {
    const cam = new THREE.PerspectiveCamera(p.fov, 1);
    cam.position.copy(p.pos as THREE.Vector3);
    cam.lookAt(p.lookAt.x, p.lookAt.y, p.lookAt.z);
    cam.updateMatrixWorld();
    const v = new THREE.Vector3(at.x, at.y, at.z).project(cam);
    return { x: v.x / 2, y: -v.y / 2 };
  };
  const ASPECT = 16 / 9;

  it('右ドラッグでは向きを変えずに動き、つかんだ場所がマウスについてくる', () => {
    for (const { id } of TOUR_VIEWS) for (const zoom of [1, 0.4]) {
      const s = zoomTour(startTour(specs[0], id, ASPECT), zoom);
      const before = tourPlacement(specs[0], s, ASPECT);
      const f = new THREE.Vector3().subVectors(before.lookAt as THREE.Vector3, before.pos as THREE.Vector3).normalize();
      const grab = { x: before.pos.x + f.x * 40, y: before.pos.y + f.y * 40, z: before.pos.z + f.z * 40 };
      const after = panTour(specs[0], s, 0.05, 0.03, ASPECT, grab);
      const p = tourPlacement(specs[0], after, ASPECT);
      expect([after.yaw, after.pitch, after.fov, after.dist]).toEqual([s.yaw, s.pitch, s.fov, s.dist]);
      const at = onScreen(p, grab);
      expect(at.x, `${id} 横`).toBeCloseTo(0.05, 3);
      expect(at.y, `${id} 縦`).toBeCloseTo(0.03, 3);
    }
  });

  it('上空で回る中心が地面まで下がっても、つかんだ場所はついてくる', () => {
    const s = startTour(specs[0], 'AIR', ASPECT);
    const grab = { x: 0, y: 0, z: tourPlacement(specs[0], s, ASPECT).lookAt.z };
    let now = panTour(specs[0], s, 0, -0.04, ASPECT, grab);
    expect(tourPlacement(specs[0], now, ASPECT).lookAt.y).toBe(0);
    const start = onScreen(tourPlacement(specs[0], now, ASPECT), grab).y;
    for (let i = 0; i < 10; i++) now = panTour(specs[0], now, 0, -0.01, ASPECT, grab);
    expect(onScreen(tourPlacement(specs[0], now, ASPECT), grab).y - start).toBeCloseTo(-0.1, 1);
  });

  it('いくら動かしても、地面の下や球場から遠くへは行かず、見る場所を選び直すと戻る', () => {
    for (const spec of specs) for (const { id } of TOUR_VIEWS) {
      const s = startTour(spec, id, ASPECT);
      const home = tourPlacement(spec, s, ASPECT);
      for (const [dx, dy] of [[99, 0], [-99, 0], [0, 99], [0, -99], [99, 99], [-99, -99]]) {
        const p = tourPlacement(spec, panTour(spec, s, dx, dy, ASPECT, home.lookAt), ASPECT);
        const c = id === 'AIR' ? p.lookAt : p.pos;
        expect(p.pos.y, `${spec.name} ${id}`).toBeGreaterThanOrEqual(0.5);
        expect(p.pos.y).toBeLessThan(300);
        expect(Math.hypot(c.x, c.z + spec.center * 0.42), `${spec.name} ${id}`).toBeLessThan(190);
      }
      expect(tourPlacement(spec, startTour(spec, id, ASPECT), ASPECT)).toEqual(home);
    }
  });

  it('Ctrl＋右ドラッグは、上で前へ、下で後ろへ動き、範囲からは出ない', () => {
    for (const { id } of TOUR_VIEWS) {
      const s = startTour(specs[0], id, ASPECT);
      const a = tourPlacement(specs[0], s, ASPECT);
      const f = new THREE.Vector3().subVectors(a.lookAt as THREE.Vector3, a.pos as THREE.Vector3).normalize();
      const grab = { x: a.pos.x + f.x * 30, y: a.pos.y + f.y * 30, z: a.pos.z + f.z * 30 };
      const go = (dy: number) => {
        const p = tourPlacement(specs[0], panTour(specs[0], s, 0.3, dy, ASPECT, grab, true), ASPECT);
        return { p, by: new THREE.Vector3().subVectors(p.pos as THREE.Vector3, a.pos as THREE.Vector3) };
      };
      expect(go(-0.02).by.dot(f), id).toBeGreaterThan(0.5);
      expect(go(0.02).by.dot(f), id).toBeLessThan(-0.5);
      if (id === 'AIR') expect(go(-0.02).by.y).toBeCloseTo(0, 6);
      else expect(go(-0.02).by.normalize().dot(f), id).toBeCloseTo(1, 6);
      for (const dy of [-99, 99]) {
        const { p } = go(dy);
        const c = id === 'AIR' ? p.lookAt : p.pos;
        expect(p.pos.y).toBeGreaterThanOrEqual(0.5);
        expect(Math.hypot(c.x, c.z + specs[0].center * 0.42), id).toBeLessThan(190);
      }
    }
  });

  it('動かしたあとも、見回しと拡大はその場で働く', () => {
    const s = startTour(specs[0], 'BACKNET', ASPECT);
    const m = panTour(specs[0], s, 0.2, 0.1, ASPECT, { x: 0, y: 0, z: -20 });
    const eye = tourPlacement(specs[0], m, ASPECT).pos;
    expect(tourPlacement(specs[0], zoomTour(dragTour(m, 0.3, 0.1), 0.5), ASPECT).pos).toEqual(eye);
  });
});

describe('球場の見どころ（平和リースの桜島）', () => {
  const heiwa = specs.find((s) => s.name === '平和リース球場')!;
  const other = specs.find((s) => s.name === '阪神甲子園球場')!;
  /** 見ている向き。0が中堅、左がマイナス */
  const facing = (p: CameraPlacement) => Math.atan2(p.lookAt.x - p.pos.x, p.pos.z - p.lookAt.z) * (180 / Math.PI);

  it('見どころのある球場だけ、ボタンが増える', () => {
    expect(tourViewsOf(heiwa).map((v) => v.label)).toContain('桜島');
    expect(tourViewsOf(other)).toBe(TOUR_VIEWS);
    expect(startTour(other, 'FEATURE', 16 / 9).view).toBe('AIR');
  });

  it('試合前の紹介は桜島から始まり、途切れずに上空の眺めへ移る', () => {
    expect(facing(splashPlacement(heiwa, 0, 16 / 9))).toBeCloseTo(-100, -1);
    expect(splashSec(heiwa, true)).toBeGreaterThan(splashSec(other, true));
    let before = splashPlacement(heiwa, 0, 16 / 9);
    for (let t = 0.05; t <= splashSec(heiwa, true); t += 0.05) {
      const p = splashPlacement(heiwa, t, 16 / 9);
      expect(p.pos.y).toBeGreaterThan(20);
      expect(Math.hypot(p.pos.x - before.pos.x, p.pos.y - before.pos.y, p.pos.z - before.pos.z), `${t}秒`).toBeLessThan(9);
      expect(Math.abs(p.fov - before.fov), `${t}秒`).toBeLessThan(1);
      before = p;
    }
    const end = splashSec(heiwa, true);
    expect(splashPlacement(heiwa, end, 16 / 9)).toEqual(splashPlacement({ ...heiwa, feature: undefined }, end, 16 / 9));
  });
});

describe('球場の絞り込み', () => {
  const list = getAllStadiumCatalog();
  const names = (pref: string, word: string) => [...new Set(findStadiums(list, pref, word).map((i) => list[i].spec.name))];

  it('名前の一部で見つかり、ひらがなや旧名・説明の言葉でも探せる', () => {
    for (const word of ['モエレ', 'もえれ', 'ﾓｴﾚ', ' モエレ沼 ', 'モエレ山']) expect(names('', word), word).toEqual(['札幌市モエレ沼公園野球場']);
    expect(names('', '釧路市民球場')).toEqual(['ウインドヒルひがし北海道スタジアム']);
    expect(names('', 'j:com')).toEqual(names('', 'Ｊ：ＣＯＭ'));
    expect(names('', 'そんな球場はない')).toEqual([]);
  });

  it('都道府県で絞れて、北海道は南北をまとめる', () => {
    expect(findStadiums(list, '', '')).toHaveLength(list.length);
    const hokkaido = names('北海道', '');
    for (const n of ['旭川スタルヒン球場', 'エスコンフィールドHOKKAIDO', '札幌市モエレ沼公園野球場']) expect(hokkaido).toContain(n);
    expect(names('福岡県', 'モエレ')).toEqual([]);
  });
});
