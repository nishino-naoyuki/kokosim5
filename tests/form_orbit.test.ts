import * as THREE from 'three';
import { expect, it } from 'vitest';
import { createOrbit } from '../src/dev/formOrbit';

const center = new THREE.Vector3(0, 0.9, 0);
function setup() {
  const camera = new THREE.PerspectiveCamera(26, 1.6, 0.1, 60);
  camera.updateProjectionMatrix();
  const orbit = createOrbit(camera, center);
  orbit.look(0.7, 0.1, 5);
  const at = (p: THREE.Vector3) => p.clone().project(camera);
  return { camera, orbit, at };
}
/** 画面の (x, y) に映る、選手の中心を通る面の上の点 */
function pointAt(camera: THREE.PerspectiveCamera, x: number, y: number): THREE.Vector3 {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(x, y), camera);
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), center);
  return ray.ray.intersectPlane(plane, new THREE.Vector3())!;
}

it('ピンチで拡大しても、指の間にある所は動かない', () => {
  const { camera, orbit, at } = setup();
  const foot = pointAt(camera, 0.3, -0.7);
  for (let i = 0; i < 6; i++) orbit.zoomAt(0.85, 0.3, -0.7);
  expect(at(foot).x).toBeCloseTo(0.3, 5);
  expect(at(foot).y).toBeCloseTo(-0.7, 5);
  expect(camera.position.distanceTo(foot)).toBeLessThan(2.5);
});

it('2本の指で動かすと、映る所がその分だけ動く。全身の大きさに戻すと、ずれはなくなる', () => {
  const { camera, orbit, at } = setup();
  orbit.zoomAt(0.4);
  const p = pointAt(camera, 0, 0);
  orbit.pan(0.2, 0.1);
  expect(at(p).x).toBeCloseTo(0.2, 5);
  expect(at(p).y).toBeCloseTo(0.1, 5);
  for (let i = 0; i < 20; i++) orbit.pan(1, 1);
  expect(Math.abs(at(center).x)).toBeLessThan(6);
  orbit.zoomAt(2.5);
  expect(at(center).x).toBeCloseTo(0, 5);
  expect(at(center).y).toBeCloseTo(0, 5);
});

it('「＋」は選んだ関節をまん中へ寄せる。近づきすぎず、離れすぎない', () => {
  const { camera, orbit, at } = setup();
  const hand = pointAt(camera, 0.5, 0.6);
  for (let i = 0; i < 12; i++) orbit.zoomTo(1 / 1.3, hand);
  expect(Math.hypot(at(hand).x, at(hand).y)).toBeLessThan(0.05);
  expect(camera.position.distanceTo(hand)).toBeCloseTo(1.2, 1);
  for (let i = 0; i < 30; i++) orbit.zoomAt(1.3);
  expect(camera.position.distanceTo(center)).toBeCloseTo(12, 5);
});

it('拡大しているときは、踏み出す投手を追う。全身が映る大きさでは、カメラは動かない', () => {
  const { orbit, at } = setup();
  const man = new THREE.Vector3(0.9, 0.9, 0.4);
  const was = at(center);
  orbit.follow(man);
  orbit.place();
  expect(at(center).distanceTo(was)).toBeCloseTo(0, 6);
  orbit.zoomAt(0.35);
  expect(Math.hypot(at(man).x, at(man).y)).toBeLessThan(0.1);
});
