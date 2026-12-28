/** 編集画面で、つかんだ点が target へ来る値を、少しずつ近づけて求める（減衰つき最小二乗） */
import * as THREE from 'three';

/**
 * @param at 値から、つかんだ点の位置を求める
 * @param idx 変えてよい値の番号（3つまで）
 */
export function solveDrag(at: (v: number[]) => THREE.Vector3, start: number[], idx: number[], target: THREE.Vector3, limit = 120): number[] {
  const now = [...start];
  let miss = target.clone().sub(at(now));
  let damp = 1e-6;
  for (let n = 0; n < 24 && miss.length() > 5e-4; n++) {
    const p0 = at(now);
    const cols = idx.map((i) => {
      const v = [...now];
      v[i] += 0.5;
      return at(v).sub(p0).multiplyScalar(2);
    });
    // (JᵀJ + λI) x = Jᵀr を、3行3列にそろえて解く
    const m = [0, 1, 2].map((r) => [0, 1, 2].map((c) => (cols[r] && cols[c] ? cols[r].dot(cols[c]) : 0) + (r === c ? damp : 0)));
    const x = new THREE.Vector3(...[0, 1, 2].map((r) => (cols[r] ? cols[r].dot(miss) : 0)) as [number, number, number])
      .applyMatrix3(new THREE.Matrix3(...(m.flat() as [number, number, number, number, number, number, number, number, number])).invert()).toArray();
    const next = [...now];
    idx.forEach((i, c) => { next[i] = Math.max(-limit, Math.min(limit, now[i] + Math.max(-20, Math.min(20, x[c])))); });
    const after = target.clone().sub(at(next));
    if (after.length() < miss.length() - 1e-6) {
      idx.forEach((i) => { now[i] = next[i]; });
      miss = after;
      damp = Math.max(1e-7, damp * 0.3);
    } else {
      damp *= 8;
      if (damp > 1) break;
    }
  }
  return now.map((n) => Math.round(n * 100) / 100 || 0);
}
