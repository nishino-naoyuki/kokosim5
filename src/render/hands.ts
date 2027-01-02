import * as THREE from 'three';
import { createCelMesh, createCelOpenHandGeometry, createCelPointGeometry } from './celStyle';
import type { AnimatedFielder3D } from './fielderRig';
import { catchHand, throwHand } from './practiceItems';

/** 握りこぶしの代わりに付ける、形のちがう手 */

export type HandSide = 'r' | 'l';
/** 体の肌と同じ塗り */
export const skinOf = (f: AnimatedFielder3D): THREE.Material => (f.bones.headBone.parent!.children[0].children[0] as THREE.Mesh).material as THREE.Material;

const made = new Map<string, THREE.BufferGeometry>();
const once = (key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry => {
  let g = made.get(key);
  if (!g) made.set(key, (g = make()));
  return g;
};

/** その手のこぶしを、別の形に替える。返した手の visible を下ろしても、こぶしには戻らない */
function wear(f: AnimatedFielder3D, side: HandSide, geo: THREE.BufferGeometry, mirror: boolean): THREE.Object3D {
  const wrist = side === 'r' ? throwHand(f.bones) : catchHand(f.bones);
  for (const c of wrist.children) c.visible = false;
  const hand = createCelMesh(geo, skinOf(f));
  if (mirror) hand.scale.x = -1;
  wrist.add(hand);
  return hand;
}

/** 右手を、人さし指だけ立てた形にする。腕を上げると手のひらが前を向き、ほかの3本は親指で押さえて見える */
export const pointHand = (f: AnimatedFielder3D): THREE.Object3D => wear(f, 'r', once('point', () => createCelPointGeometry().rotateY(Math.PI)), false);

/** 手を開く。腕を上げると、手のひらが前を向く */
export const openHand = (f: AnimatedFielder3D, side: HandSide): THREE.Object3D => wear(f, side, once('open', () => createCelOpenHandGeometry().rotateX(Math.PI)), side === 'r');
