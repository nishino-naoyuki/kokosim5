/**
 * 本塁の後ろの壁の形。
 *
 * 実際の球場には、丸い壁の球場と、平らな壁の両端に角がある球場がある（groundFoul.ts で1球場ずつ決める）。
 * どちらも、真後ろの点とダグアウトの手前の側壁を、1本の線で結ぶ。
 * 描画・打球のはね返り・客席の並びが、この同じ線を使う。
 */

/** なめらかな壁が側壁に変わる所。ダグアウト（s=9.2 から）のすぐ手前 m */
export const BACK_WALL_JOIN_S = 8.5;
/** 客席の並びを均等にする奥行き m */
const EVEN_AT = 8;

export interface WallSample {
  x: number;
  z: number;
  /** 外向き */
  nx: number;
  nz: number;
  /** 奥行き EVEN_AT の線に沿った長さ（端から端までを 0〜1） */
  u: number;
}

export interface BackWall {
  /** 三塁側の端から一塁側の端まで */
  pts: WallSample[];
  /** 本塁から見た角度 1度ごと（真後ろが0）の、壁までの距離 */
  polar: number[];
  /** 端から端までの角度の半分 rad */
  half: number;
}

const H = Math.SQRT1_2;

const made = new Map<string, BackWall>();

/** 平らな壁の角を丸める長さ m（角の両側） */
const CORNER = 1.6;

/**
 * back＝本塁から真後ろの壁まで、wide＝側壁へのつなぎ目（s=BACK_WALL_JOIN_S）での、ファウルラインから壁まで m。
 * flat＝捕手の後ろの平らな所の、半分の幅 m（0 は丸い壁）、lean＝つないだ先の側壁の傾き
 * bow＝角の所が、真後ろよりどれだけ本塁側（前）にあるか m（弓なりの壁。0 はまっすぐ）
 */
export function makeBackWall(back: number, wide: number, flat = 0, lean = 0, bow = 0): BackWall {
  const key = `${back}/${wide}/${flat}/${lean.toFixed(4)}/${bow}`;
  let w = made.get(key);
  if (!w) made.set(key, (w = shape(back, wide, flat, lean, bow)));
  return w;
}

/** 直線 a→b と c→d が交わる点 */
function meet(a: { s: number; p: number }, b: { s: number; p: number }, c: { s: number; p: number }, d: { s: number; p: number }) {
  const [us, up, vs, vp] = [b.s - a.s, b.p - a.p, d.s - c.s, d.p - c.p];
  const t = ((c.s - a.s) * vp - (c.p - a.p) * vs) / (us * vp - up * vs);
  return { s: a.s + us * t, p: a.p + up * t };
}

function shape(back: number, wide: number, flat: number, lean: number, bow: number): BackWall {
  // 右半分を「真後ろの点 → 角 → 側壁へのつなぎ目」の折れ線で考え、角を丸める。s＝ライン沿い、p＝ラインから外へ
  const join = { s: BACK_WALL_JOIN_S, p: wide };
  const mid = { s: -back * H, p: back * H };
  // 丸い壁の角は、真後ろの壁と側壁をまっすぐ延ばして交わる所
  const x = flat || Math.max(3, (Math.SQRT2 * (wide - lean * join.s) - back * (1 + lean)) / (1 - lean));
  const deep = back - (flat ? bow : 0);
  const corner = { s: (x - deep) * H, p: (x + deep) * H };
  const toJoin = Math.hypot(join.s - corner.s, join.p - corner.p);
  const cut = flat ? Math.min(CORNER, x, toJoin) : Math.min(x, toJoin);
  const toward = (q: { s: number; p: number }, len: number) => {
    const all = Math.hypot(q.s - corner.s, q.p - corner.p);
    return { s: corner.s + ((q.s - corner.s) * len) / all, p: corner.p + ((q.p - corner.p) * len) / all };
  };
  const b = toward(join, cut);
  // 弓なりの壁（真後ろから横へ x² で前へ出る線）の、角を丸め始める所。turn は、そこでの壁の向きと側壁の線が交わる点
  const curved = flat > 0 && bow > 0;
  const xa = x - cut;
  const a = curved ? onBow(xa) : toward(mid, cut);
  const turn = curved ? meet(a, { s: a.s + (onBow(xa + 1e-3).s - onBow(xa - 1e-3).s), p: a.p + (onBow(xa + 1e-3).p - onBow(xa - 1e-3).p) }, corner, join) : corner;
  function onBow(at: number) {
    const z = back - bow * (at / x) ** 2;
    return { s: (at - z) * H, p: (at + z) * H };
  }
  const right: { s: number; p: number; ns: number; np: number }[] = [];
  const add = (s: number, p: number, ds: number, dp: number) => {
    const len = Math.hypot(ds, dp);
    right.push({ s, p, ns: -dp / len, np: ds / len });
  };
  const straight = (from: typeof a, to: typeof a) => {
    const len = Math.hypot(to.s - from.s, to.p - from.p);
    const n = Math.ceil(len - 1e-6);
    for (let i = 0; i < n; i++) add(from.s + ((to.s - from.s) * i) / n, from.p + ((to.p - from.p) * i) / n, to.s - from.s, to.p - from.p);
  };
  if (curved) {
    const n = Math.max(1, Math.ceil(xa));
    for (let i = 0; i < n; i++) {
      const [o, q, r] = [(i - 1e-3) / n, i / n, (i + 1e-3) / n].map((t) => onBow(t * xa));
      add(q.s, q.p, r.s - o.s, r.p - o.p);
    }
  } else straight(mid, a);
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const at = (v0: number, v1: number, v2: number) => (1 - t) ** 2 * v0 + 2 * t * (1 - t) * v1 + t * t * v2;
    const to = (v0: number, v1: number, v2: number) => (1 - t) * (v1 - v0) + t * (v2 - v1);
    add(at(a.s, turn.s, b.s), at(a.p, turn.p, b.p), to(a.s, turn.s, b.s), to(a.p, turn.p, b.p));
  }
  if (toJoin - cut > 1e-6) {
    right.pop();
    straight(b, join);
    add(join.s, join.p, join.s - corner.s, join.p - corner.p);
  }
  const xz = right.map(({ s, p, ns, np }) => ({ x: (s + p) * H, z: (p - s) * H, nx: (ns + np) * H, nz: (np - ns) * H, u: 0 }));
  Object.assign(xz[0], { x: 0, z: back, nx: 0, nz: 1 });
  const pts: WallSample[] = [...xz.slice(1).reverse().map((q) => ({ ...q, x: -q.x, nx: -q.nx })), ...xz];
  let run = 0;
  const lens = pts.map((q, i) => {
    if (i > 0) {
      const o = pts[i - 1];
      run += Math.hypot(q.x + q.nx * EVEN_AT - o.x - o.nx * EVEN_AT, q.z + q.nz * EVEN_AT - o.z - o.nz * EVEN_AT);
    }
    return run;
  });
  pts.forEach((q, i) => { q.u = lens[i] / run; });

  const last = xz[xz.length - 1];
  const half = Math.atan2(last.x, last.z);
  const polar: number[] = [];
  for (let deg = 0, i = 0; deg <= 91; deg++) {
    const a = Math.min((deg * Math.PI) / 180, half);
    while (i < xz.length - 2 && Math.atan2(xz[i + 1].x, xz[i + 1].z) < a) i++;
    const [o, q] = [xz[i], xz[i + 1]];
    const [ex, ez] = [q.x - o.x, q.z - o.z];
    polar.push((o.x * ez - o.z * ex) / (Math.sin(a) * ez - Math.cos(a) * ex));
  }
  return { pts, polar, half };
}

/** 本塁から見た角度 rad（真後ろが0）の、壁までの距離 */
export function polarRadius(w: BackWall, a: number): number {
  const deg = Math.min(90, (Math.min(Math.abs(a), w.half) * 180) / Math.PI);
  const i = Math.floor(deg);
  return w.polar[i] + (w.polar[i + 1] - w.polar[i]) * (deg - i);
}

/** 端から端までの u（0〜1）の所 */
export function wallSampleAt(w: BackWall, u: number): WallSample {
  const { pts } = w;
  let [lo, hi] = [0, pts.length - 1];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].u <= u) lo = mid;
    else hi = mid;
  }
  const [a, b] = [pts[lo], pts[hi]];
  const t = Math.max(0, Math.min(1, (u - a.u) / Math.max(1e-9, b.u - a.u)));
  const mix = (p: number, q: number) => p + (q - p) * t;
  const [nx, nz] = [mix(a.nx, b.nx), mix(a.nz, b.nz)];
  const len = Math.hypot(nx, nz);
  return { x: mix(a.x, b.x), z: mix(a.z, b.z), nx: nx / len, nz: nz / len, u };
}

/** 壁から外への距離（内側は負）と、いちばん近い所 */
export function fromBackWall(w: BackWall, x: number, z: number): { d: number; at: WallSample } {
  const { pts } = w;
  // 点を通る法線の足。順に進むと「行きすぎ」の向きが1度だけ変わる
  const past = (q: WallSample) => (x - q.x) * -q.nz + (z - q.z) * q.nx;
  let [lo, hi] = [0, pts.length - 1];
  const sign = Math.sign(pts[hi].x - pts[lo].x) || 1;
  // 接線の向き（三塁側→一塁側）は (nz, -nx)
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (-past(pts[mid]) * sign > 0) lo = mid;
    else hi = mid;
  }
  const [fa, fb] = [-past(pts[lo]) * sign, -past(pts[hi]) * sign];
  const t = Math.max(0, Math.min(1, fa / Math.max(1e-9, fa - fb)));
  const at = wallSampleAt(w, pts[lo].u + (pts[hi].u - pts[lo].u) * t);
  return { d: (x - at.x) * at.nx + (z - at.z) * at.nz, at };
}
