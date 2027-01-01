import * as THREE from 'three';
import { computeStadiumBoundaryMetrics, fenceDistance, foulWallAt, type StadiumBoundaryMetrics, type StadiumSpec } from './stadium';
import { spectatorEyePosition, SPECTATOR_SEATS } from './cameraViews';
import { canvasTexture, Mesher, meshNetMaterial, NET_TILE_M, seeded, type P3 } from './meshKit';
import { schoolBank, sideSpan } from './standShape';
import { addDistanceMarks, buildCrowd, buildRidge, SCOREBOARD_FACE, type ScoreboardData, type ScoreboardPainter } from './stadiumParts';

/**
 * 学校の球場。練習試合の会場なので客席は作らず、壁の外側は校庭と校舎にする。
 * 壁・網の位置と高さは判定に使う値（StadiumBoundaryMetrics）のまま。
 */

const NET_GREEN = '20, 72, 52';
const STEEL = 0x7f8b8a;
const STEEL_GREEN = 0x2f5d4a;
const CONCRETE = 0xb9b6ac;
const FONT = '"Yu Gothic", "Hiragino Sans", "Meiryo", sans-serif';

/** 防球ネットの材質（学校の網は緑） */
export const schoolNetMaterial = () => meshNetMaterial(NET_GREEN, 0.5);

/** 外野・一三塁側の塀。鉄の枠に板を張ったもの。1枚の絵が 7.2m 分 */
export const SCHOOL_PANEL_M = 7.2;
export function schoolPanelTexture(hex: number): THREE.CanvasTexture {
  const base = new THREE.Color(hex);
  const rnd = seeded('panel');
  const tone = (k: number) => `#${base.clone().multiplyScalar(k).getHexString()}`;
  const tex = canvasTexture(1024, 256, (c) => {
    for (let i = 0; i < 4; i++) {
      const x = i * 256;
      c.fillStyle = tone(1.12 + rnd() * 0.22);
      c.fillRect(x, 0, 256, 256);
      // 板の継ぎ目と、それを留める枠・ボルト
      c.fillStyle = tone(0.62);
      c.fillRect(x, 0, 5, 256);
      c.fillRect(x, 84, 256, 3);
      c.fillRect(x, 170, 256, 3);
      c.fillStyle = tone(1.6);
      c.fillRect(x + 5, 0, 2, 256);
      for (let k = 0; k < 6; k++) c.fillRect(x + 12, 14 + k * 44, 4, 4);
      // 雨だれと、球の当たった跡
      for (let k = 0; k < 9; k++) {
        c.fillStyle = `rgba(20,24,28,${0.05 + rnd() * 0.08})`;
        c.fillRect(x + rnd() * 250, 0, 2 + rnd() * 5, 50 + rnd() * 200);
      }
      for (let k = 0; k < 3; k++) {
        c.fillStyle = 'rgba(190,170,140,0.22)';
        c.beginPath();
        c.arc(x + 20 + rnd() * 215, 90 + rnd() * 150, 5 + rnd() * 3, 0, 7);
        c.fill();
      }
    }
    // 足もとの土はね
    const g = c.createLinearGradient(0, 190, 0, 256);
    g.addColorStop(0, 'rgba(120,92,62,0)');
    g.addColorStop(1, 'rgba(120,92,62,0.6)');
    c.fillStyle = g;
    c.fillRect(0, 190, 1024, 66);
  });
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

/** 捕手の後ろ。コンクリートブロックの上に緑の板を張った壁と、鉄骨に張った網 */
export function buildSchoolBackstop(spec: StadiumSpec): THREE.Group {
  const g = new THREE.Group();
  const bm = computeStadiumBoundaryMetrics(spec);
  const [R, half, h] = [bm.backstopRadius, bm.backstopHalfArc, bm.backstopWallHeight];
  const top = h + bm.backstopNetHeight;
  const len = half * 2 * R;
  const rnd = seeded('backstop');

  const tex = canvasTexture(1024, 512, (c) => {
    const y0 = Math.round(512 * (1 - 1 / h));
    // 上：縦張りの板（濃い緑のペンキ）
    for (let i = 0; i < 32; i++) {
      const k = 0.94 + rnd() * 0.12;
      c.fillStyle = `rgb(${38 * k},${96 * k},${72 * k})`;
      c.fillRect(i * 32, 0, 32, y0);
      c.fillStyle = 'rgba(0,0,0,0.26)';
      c.fillRect(i * 32, 0, 2, y0);
      for (let n = 0; n < 5; n++) {
        c.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '220,235,215'},${0.04 + rnd() * 0.05})`;
        c.fillRect(i * 32 + rnd() * 28, rnd() * y0, 1.5, 40 + rnd() * 130);
      }
    }
    c.fillStyle = 'rgba(0,0,0,0.32)';
    for (const y of [y0 * 0.33, y0 * 0.68]) c.fillRect(0, y, 1024, 5);
    // 球の跡。投球と見間違えないよう、板より暗い色にする
    for (let i = 0; i < 70; i++) {
      c.fillStyle = `rgba(24,44,34,${0.15 + rnd() * 0.2})`;
      c.beginPath();
      c.arc(rnd() * 1024, y0 * (0.45 + rnd() * 0.55), 3 + rnd() * 4, 0, 7);
      c.fill();
    }
    // 下：ブロック
    c.fillStyle = '#8f8d85';
    c.fillRect(0, y0, 1024, 512 - y0);
    const rows = 5;
    const bh = (512 - y0) / rows;
    for (let r = 0; r < rows; r++) for (let i = -1; i < 20; i++) {
      const k = 150 + rnd() * 26;
      c.fillStyle = `rgb(${k},${k - 3},${k - 12})`;
      c.fillRect(i * 51.2 + (r % 2) * 25.6 + 1.5, y0 + r * bh + 1.5, 48.2, bh - 3);
    }
    const mud = c.createLinearGradient(0, 440, 0, 512);
    mud.addColorStop(0, 'rgba(112,84,56,0)');
    mud.addColorStop(1, 'rgba(112,84,56,0.65)');
    c.fillStyle = mud;
    c.fillRect(0, 440, 1024, 72);
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.x = Math.max(1, Math.round(len / 8));
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(R, R, h, 64, 1, true, -half, half * 2),
    new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }),
  );
  wall.position.y = h / 2;
  g.add(wall);

  const net = new THREE.Mesh(new THREE.CylinderGeometry(R, R, top - h, 64, 1, true, -half, half * 2), schoolNetMaterial());
  (net.material as THREE.MeshBasicMaterial).map!.repeat.set(len / NET_TILE_M, (top - h) / NET_TILE_M);
  net.position.y = (h + top) / 2;
  g.add(net);

  // 鉄骨：柱・横のパイプ・後ろの控え柱
  const m = new Mesher();
  const at = (a: number, r: number, y: number): P3 => [r * Math.sin(a), y, r * Math.cos(a)];
  // 真後ろに柱が立たないよう、間の数は奇数にする
  const n = Math.max(3, Math.round(len / 8.8)) * 2 + 1;
  for (let i = 0; i <= n; i++) {
    const a = -half + (half * 2 * i) / n;
    m.beam(at(a, R + 0.16, 0), at(a, R + 0.16, top), 0.2, STEEL_GREEN);
    if (i % 2 === (i <= n / 2 ? 0 : 1)) {
      m.beam(at(a, R + 2.6, 0), at(a, R + 0.2, h + 5.2), 0.14, STEEL_GREEN);
      m.beam(at(a, R + 1.5, 3), at(a, R + 0.2, 3), 0.1, STEEL_GREEN);
      m.box(at(a, R + 2.6, 0), 0.6, 0.35, 0.6, a, CONCRETE);
    }
    if (i === n) continue;
    const b = -half + (half * 2 * (i + 1)) / n;
    for (const y of [h + 0.06, h + 2.5, h + 7.5, top]) m.beam(at(a, R + 0.12, y), at(b, R + 0.12, y), y > h + 1 ? 0.09 : 0.18, STEEL_GREEN);
  }

  // 撮影・記録用のやぐら（観客席カメラの「バックネット裏」は、この台の上）
  const eye = spectatorEyePosition(spec, 'BACKNET');
  const deck = eye.y - 1.55;
  const [z0, z1, w] = [eye.z - 0.35, eye.z + 3, 2.1];
  for (const x of [-w, w]) for (const z of [z0, z1]) {
    m.beam([x, 0, z], [x, deck + 3, z], 0.11, STEEL);
    m.box([x, 0, z], 0.5, 0.25, 0.5, 0, CONCRETE);
  }
  for (let k = 0; k < 3; k++) {
    const [a, b] = [(deck * k) / 3, (deck * (k + 1)) / 3];
    for (const x of [-w, w]) {
      m.beam([x, a, z0], [x, b, z1], 0.06, STEEL);
      m.beam([x, b, z0], [x, b, z1], 0.08, STEEL);
    }
    m.beam([-w, a, z1], [w, b, z1], 0.06, STEEL);
    m.beam([-w, b, z1], [w, b, z1], 0.08, STEEL);
    m.beam([-w, a, z0], [w, b, z0], 0.06, STEEL);
  }
  m.box([0, deck - 0.12, (z0 + z1) / 2], w * 2 + 0.2, 0.12, z1 - z0 + 0.2, 0, 0x8d7a5c);
  m.box([0, deck + 3, (z0 + z1) / 2 + 0.3], w * 2 + 0.7, 0.08, z1 - z0 + 0.4, 0, 0x5f86a8);
  for (const y of [0.5, 0.95]) {
    for (const x of [-w, w]) m.beam([x, deck + y, z0], [x, deck + y, z1], 0.05, STEEL);
    m.beam([-w, deck + y, z1], [w, deck + y, z1], 0.05, STEEL);
  }
  m.beam([-w, deck + 0.5, z0], [w, deck + 0.5, z0], 0.05, STEEL);
  g.add(m.build());
  return g;
}

/** 壁・フェンスで囲まれた範囲 */
function schoolFieldShape(spec: StadiumSpec, bm: StadiumBoundaryMetrics): THREE.Shape {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 48; i++) {
    const phi = bm.outfieldMinPhi + ((bm.outfieldMaxPhi - bm.outfieldMinPhi) * i) / 48;
    const r = fenceDistance(spec, Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi)));
    pts.push([r * Math.sin(phi), -r * Math.cos(phi)]);
  }
  for (let i = 0; i <= 24; i++) {
    const a = bm.backstopHalfArc * (1 - i / 12);
    pts.push([bm.backstopRadius * Math.sin(a), bm.backstopRadius * Math.cos(a)]);
  }
  // 板は x-y 平面で作ってから寝かせる（y = -z）
  return new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
}

/** 校庭の土。つぶの細かい絵を敷きつめる */
function soilTexture(hex: number, tileM: number): THREE.CanvasTexture {
  const rnd = seeded('soil');
  const base = new THREE.Color(hex);
  const css = (k: number, a: number) => {
    const c = base.clone().multiplyScalar(k).convertLinearToSRGB();
    return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
  };
  const tex = canvasTexture(512, 512, (c) => {
    c.fillStyle = css(1, 1);
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      c.fillStyle = css(i % 2 ? 1.35 : 0.7, 0.16 + rnd() * 0.2);
      const s = 1 + rnd() * 2;
      c.fillRect(rnd() * 512, rnd() * 512, s, s);
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / tileM, 1 / tileM);
  return tex;
}

/** 外野まで全面が土のグラウンド。打球の判定（isOnDirt）も全面を土として扱う */
export function buildSchoolDirt(spec: StadiumSpec, dirtHex: number): THREE.Group {
  const g = new THREE.Group();
  const shape = schoolFieldShape(spec, computeStadiumBoundaryMetrics(spec));
  // 外野は校庭の砂っぽい土。内野は黒土を足して整備しているので濃い
  const outfield = new THREE.Color(0xa78a63);
  const soil = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ map: soilTexture(outfield.getHex(), 9) }));
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = -0.02;
  g.add(soil);

  // 内野の濃い土・トンボの跡・人のよく立つ所・フェンスぎわの草を重ねる
  const [X, Z0, Z1] = [104, -130, 34];
  const K = 10;
  const rnd = seeded('tonbo');
  const dirt = new THREE.Color(dirtHex);
  const rgb = `${Math.round(dirt.clone().convertLinearToSRGB().r * 255)},${Math.round(dirt.clone().convertLinearToSRGB().g * 255)},${Math.round(dirt.clone().convertLinearToSRGB().b * 255)}`;
  const map = canvasTexture(X * 2 * K, (Z1 - Z0) * K, (c) => {
    c.scale(K, K);
    c.translate(X, -Z0);
    const blob = (x: number, z: number, r: number, color: string, a: number, hold = 0) => {
      const f = c.createRadialGradient(x, z, 0, x, z, r);
      f.addColorStop(0, `rgba(${color},${a})`);
      f.addColorStop(hold, `rgba(${color},${a})`);
      f.addColorStop(1, `rgba(${color},0)`);
      c.fillStyle = f;
      c.fillRect(x - r, z - r, r * 2, r * 2);
    };
    // 広いむら
    for (let i = 0; i < 90; i++) blob((rnd() * 2 - 1) * X, Z0 + rnd() * (Z1 - Z0), 5 + rnd() * 14, i % 2 ? '88,66,42' : '214,190,150', 0.05 + rnd() * 0.07);
    blob(0, -18.5, 36, rgb, 0.8, 0.72);
    // トンボをかけた細い筋。内野は投手のまわりを回り、外野は横にかける
    for (let i = 0; i < 300; i++) {
      // 途切れ途切れの短い弧にする（つながった輪にすると、渦の模様に見える）
      const [r, a] = [4.5 + rnd() * 29, rnd() * 6.3];
      c.strokeStyle = i % 2 ? 'rgba(40,26,14,0.05)' : 'rgba(226,200,164,0.045)';
      c.lineWidth = 0.1 + rnd() * 0.16;
      c.beginPath();
      c.arc(rnd() * 1.6 - 0.8, -18.5 + rnd() * 1.6 - 0.8, r, a, a + 0.08 + rnd() * 0.3);
      c.stroke();
    }
    for (let i = 0; i < 260; i++) {
      const [z, x, w] = [-52 - rnd() * 74, (rnd() * 2 - 1) * 80, 10 + rnd() * 26];
      c.strokeStyle = i % 2 ? 'rgba(92,70,44,0.1)' : 'rgba(232,212,176,0.12)';
      c.lineWidth = 0.16;
      c.beginPath();
      c.moveTo(x, z);
      c.quadraticCurveTo(x + w / 2, z + 1.2, x + w, z);
      c.stroke();
    }
    // 守備位置・打席・塁間は、踏まれて色が違う
    for (const [x, z, r] of [[0, 0.6, 5], [19.4, -19.4, 3.4], [-19.4, -19.4, 3.4], [0, -38.8, 3.6], [-9.5, -38, 3], [10, -38, 3], [0, -90, 3.4], [-42, -72, 3.4], [42, -72, 3.4]]) blob(x, z, r, '206,180,140', 0.28, 0.3);
    // フェンスぎわの草
    const pts = shape.getPoints();
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      const len = p.distanceTo(q);
      for (let k = 0; k < len * 9; k++) {
        const t = rnd();
        const [x, y] = [p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t];
        const l = Math.hypot(x, y + 0) || 1;
        const inside = 0.1 + rnd() ** 2.4 * 1.5;
        // 生え方はまだら
        if (Math.sin(x * 0.35) + Math.sin(y * 0.28 + 1) < -0.5) continue;
        c.fillStyle = `rgba(${78 + rnd() * 34},${112 + rnd() * 34},${52 + rnd() * 16},0.62)`;
        c.fillRect(x - (x / l) * inside, -(y - (y / l) * inside), 0.12 + rnd() * 0.22, 0.12 + rnd() * 0.16);
      }
    });
  });
  const over = new THREE.ShapeGeometry(shape);
  const [pos, uv] = [over.getAttribute('position'), over.getAttribute('uv')];
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + X) / (X * 2), (pos.getY(i) + Z1) / (Z1 - Z0));
  const tone = new THREE.Mesh(over, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  tone.rotation.x = -Math.PI / 2;
  tone.position.y = 0.004;
  tone.renderOrder = -1;
  g.add(tone);
  return g;
}

// ---------------------------------------------------------------------------
// 校舎
// ---------------------------------------------------------------------------
const FLOOR_H = 4;
const BAY = 8;

/** 教室の窓 4教室×3階分。上が3階 */
function classroomTexture(): THREE.CanvasTexture {
  const rnd = seeded('classroom');
  return canvasTexture(2048, 730, (c) => {
    const [bw, fh] = [512, 730 / 3];
    c.fillStyle = '#ded7c6';
    c.fillRect(0, 0, 2048, 730);
    for (let f = 0; f < 3; f++) for (let b = 0; b < 4; b++) {
      const [x, y] = [b * bw, f * fh];
      // 腰壁のしみ
      for (let k = 0; k < 14; k++) {
        c.fillStyle = `rgba(90,84,70,${0.03 + rnd() * 0.05})`;
        c.fillRect(x + rnd() * bw, y + 178, 2 + rnd() * 5, 20 + rnd() * 46);
      }
      const [wx, wy, ww, wh] = [x + 34, y + 40, bw - 68, 134];
      const g = c.createLinearGradient(0, wy, 0, wy + wh);
      g.addColorStop(0, '#50677a');
      g.addColorStop(0.55, '#38495a');
      g.addColorStop(1, '#2c3a47');
      c.fillStyle = g;
      c.fillRect(wx, wy, ww, wh);
      // 天井の蛍光灯
      c.fillStyle = 'rgba(246,248,226,0.75)';
      if (rnd() < 0.75) for (let k = 0; k < 3; k++) c.fillRect(wx + 30 + k * 148, wy + 12 + (k % 2) * 4, 92, 4);
      // カーテン。窓ごとに寄せ方が違う
      for (let k = 0; k < 4; k++) {
        const [px, pw] = [wx + (ww / 4) * k, ww / 4];
        const open = rnd();
        const w = open < 0.3 ? pw : open < 0.75 ? pw * 0.24 : 0;
        for (let s = 0; s < w; s += 6) {
          c.fillStyle = s % 12 ? '#e9e4d4' : '#d2ccba';
          c.fillRect(rnd() < 2 && k % 2 ? px + pw - s - 6 : px + s, wy, 6, wh - 6);
        }
        // 空の映り込み
        c.fillStyle = 'rgba(178,208,232,0.26)';
        c.beginPath();
        c.moveTo(px + pw * 0.55, wy);
        c.lineTo(px + pw * 0.85, wy);
        c.lineTo(px + pw * 0.5, wy + wh);
        c.lineTo(px + pw * 0.2, wy + wh);
        c.fill();
      }
      // アルミサッシ（引き違い4組と、上の小窓）
      c.fillStyle = '#d5dadb';
      for (let k = 0; k <= 8; k++) c.fillRect(wx + (ww / 8) * k - (k % 2 ? 2 : 4), wy, k % 2 ? 4 : 8, wh);
      for (const yy of [0, 34, wh - 6]) c.fillRect(wx - 4, wy + yy, ww + 8, 6);
      // 窓台の影
      c.fillStyle = 'rgba(60,58,50,0.4)';
      c.fillRect(wx - 6, wy + wh + 4, ww + 12, 5);
    }
  });
}

/** 縦書き・横書きの幕や看板 */
function textPlate(w: number, h: number, bg: string, fg: string, text: string, vertical: boolean): THREE.Mesh {
  const k = 512 / Math.max(w, h);
  const [cw, ch] = [Math.round(w * k), Math.round(h * k)];
  const map = canvasTexture(cw, ch, (c) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, cw, ch);
    c.fillStyle = fg;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (vertical) {
      const step = (ch - 24) / text.length;
      c.font = `900 ${Math.min(cw * 0.8, step * 0.96)}px ${FONT}`;
      [...text].forEach((t, i) => {
        c.save();
        c.translate(cw / 2, 12 + step * (i + 0.5));
        if (t === 'ー') c.rotate(Math.PI / 2);
        c.fillText(t, 0, 0);
        c.restore();
      });
    } else {
      c.font = `900 ${ch * 0.7}px ${FONT}`;
      c.fillText(text, cw / 2, ch / 2 + ch * 0.03, cw * 0.92);
    }
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }));
}

/** 丸い看板（時計・校章） */
function disc(r: number, draw: (c: CanvasRenderingContext2D) => void): THREE.Mesh {
  return new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ map: canvasTexture(256, 256, (c) => { c.translate(128, 128); draw(c); }) }));
}

/** 日の当たり方を面の向きで決めて焼き込む。グラウンド側の面が影で灰色に沈まないようにするため */
function sunlit(mesh: THREE.Mesh): THREE.Mesh {
  const [col, nor] = [mesh.geometry.getAttribute('color'), mesh.geometry.getAttribute('normal')];
  for (let i = 0; i < col.count; i++) {
    const [x, y, z] = [nor.getX(i), nor.getY(i), nor.getZ(i)];
    const k = 0.62 + 0.3 * Math.max(0, z) + 0.34 * Math.max(0, y) + 0.12 * Math.max(0, -x) - 0.22 * Math.max(0, -y);
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
  }
  const old = mesh.material as THREE.MeshLambertMaterial;
  mesh.material = new THREE.MeshBasicMaterial({ vertexColors: true, map: old.map, side: THREE.DoubleSide });
  old.dispose();
  return mesh;
}

function buildSchoolhouse(spec: StadiumSpec): THREE.Group {
  const g = new THREE.Group();
  const front = -(spec.center + 22);
  const depth = 11;
  const H = FLOOR_H * 3;
  const m = new Mesher();
  const windows = new Mesher();
  const [CREAM, TRIM, ROOF, RAIL] = [0xe4dccb, 0xf0ece1, 0x8b8f8c, 0xc9cfcf];

  // 左の棟 6教室・階段室・右の棟 4教室
  const tower = { x: -20, w: 9 };
  const wings = [{ x0: tower.x - tower.w / 2 - BAY * 6, n: 6 }, { x0: tower.x + tower.w / 2, n: 4 }];
  for (const { x0, n } of wings) {
    const x1 = x0 + n * BAY;
    const cx = (x0 + x1) / 2;
    m.box([cx, 0, front - depth / 2 - 0.05], n * BAY, H, depth, 0, CREAM);
    for (let b = 0; b < n; b++) {
      const u = (b % 4) / 4;
      windows.quad([x0 + b * BAY, 0, front], [x0 + (b + 1) * BAY, 0, front], [x0 + (b + 1) * BAY, H, front], [x0 + b * BAY, H, front], 0xffffff, [u, 0, u + 0.25, 1]);
    }
    // 柱、各階のひさしとベランダ
    for (let b = 0; b <= n; b++) m.box([x0 + b * BAY, 0, front + 0.35], 0.7, H + 0.9, 0.8, 0, TRIM);
    for (let f = 1; f <= 3; f++) {
      m.box([cx, f * FLOOR_H - 0.16, front + 0.75], n * BAY, 0.2, 1.5, 0, TRIM);
      if (f === 3) continue;
      m.box([cx, f * FLOOR_H, front + 1.42], n * BAY, 0.42, 0.1, 0, TRIM);
      m.box([cx, f * FLOOR_H + 1.02, front + 1.42], n * BAY, 0.07, 0.07, 0, RAIL);
      for (let k = 0; k <= n * 8; k++) m.box([x0 + k, f * FLOOR_H + 0.42, front + 1.42], 0.045, 0.62, 0.045, 0, RAIL);
    }
    // 屋上の立ち上がりと柵
    m.box([cx, H, front - depth / 2], n * BAY + 0.3, 0.9, depth + 0.3, 0, TRIM);
    m.box([cx, H + 0.9, front - depth / 2], n * BAY - 0.4, 0.02, depth - 0.4, 0, ROOF);
    for (let k = 0; k <= n * 4; k++) m.box([x0 + k * 2, H + 0.9, front - 0.3], 0.07, 1.5, 0.07, 0, RAIL);
    for (const y of [1.4, 1.9, 2.4]) m.box([cx, H + y, front - 0.3], n * BAY, 0.05, 0.05, 0, RAIL);
    // 雨どい
    for (let b = 1; b < n; b += 2) m.box([x0 + b * BAY + 0.55, 0, front + 0.3], 0.14, H, 0.14, 0, 0xa9a698);
  }

  // 階段室（時計・校章）と昇降口
  const tH = H + 5.4;
  const tf = front + 1.6;
  m.box([tower.x, 0, tf - 6.5], tower.w, tH, 13, 0, TRIM);
  m.box([tower.x, tH, tf - 6.5], tower.w + 0.7, 0.45, 13.7, 0, 0xb4685a);
  for (const x of [-3.4, 3.4]) m.box([tower.x + x, 4.4, tf + 0.1], 0.5, tH - 4.4, 0.35, 0, 0xb4685a);
  for (let k = 0; k < 3; k++) {
    // 踊り場の縦長の窓
    const y = 4.7 + k * 2.5;
    m.box([tower.x, y, tf + 0.02], 4.6, 2.1, 0.08, 0, 0x4a6072);
    for (const x of [-2.3, -0.77, 0.77, 2.3]) m.box([tower.x + x, y, tf + 0.06], 0.12, 2.1, 0.1, 0, 0xdde2e2);
    m.box([tower.x, y + 1.2, tf + 0.06], 4.6, 0.1, 0.1, 0, 0xdde2e2);
  }
  m.box([tower.x, 0, tf + 0.02], 7.6, 3, 0.1, 0, 0x33424f);
  for (let k = 0; k <= 6; k++) m.box([tower.x - 3.8 + k * 1.267, 0, tf + 0.1], 0.13, 3, 0.1, 0, 0xc9cfcf);
  m.box([tower.x, 3.3, tf + 2.2], 10.5, 0.4, 4.6, 0, TRIM);
  for (const x of [-4.7, 4.7]) m.box([tower.x + x, 0, tf + 4], 0.5, 3.3, 0.5, 0, TRIM);
  for (let k = 0; k < 3; k++) m.box([tower.x, 0, tf + 2.6 - k * 0.2], 9.6 - k * 0.4, 0.16 * (k + 1), 4 - k * 0.5, 0, 0xaaa79d);

  // 屋上：給水塔・階段の出口・避雷針
  const tankX = wings[0].x0 + 14;
  for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) m.beam([tankX + dx, H + 0.9, front - 6 + dz], [tankX + dx, H + 3, front - 6 + dz], 0.18, STEEL);
  m.box([tankX, H + 3, front - 6], 4.2, 2.5, 4.2, 0, 0xe8ecea);
  for (let k = -1; k <= 1; k++) m.box([tankX + k * 1.4, H + 3, front - 3.86], 0.08, 2.5, 0.06, 0, 0xb9c2c0);
  m.box([wings[1].x0 + 22, H + 0.9, front - 6], 5, 2.7, 4.5, 0, CREAM);
  m.beam([tower.x, tH, tf - 6], [tower.x, tH + 4.6, tf - 6], 0.12, 0x9aa3a3);
  for (let k = 0; k < 3; k++) m.box([wings[1].x0 + 6 + k * 3, H + 0.9, front - 7], 1.8, 1.5, 1, 0, 0xd6dad8);

  // 体育館。かまぼこ屋根の妻側をグラウンドに向ける
  const gym = { x: 47, w: 30, z: front + 1, d: 38, wall: 7.6, rise: 4.6 };
  m.box([gym.x, 0, gym.z - gym.d / 2], gym.w, gym.wall, gym.d, 0, 0xd8d5ca);
  const arc = (k: number): [number, number] => {
    const a = Math.PI * (k / 16);
    return [gym.x - (gym.w / 2 + 0.7) * Math.cos(a), gym.wall + gym.rise * Math.sin(a)];
  };
  for (let k = 0; k < 16; k++) {
    const [[xa, ya], [xb, yb]] = [arc(k), arc(k + 1)];
    m.quad([xa, ya, gym.z + 1], [xb, yb, gym.z + 1], [xb, yb, gym.z - gym.d - 1], [xa, ya, gym.z - gym.d - 1], k % 2 ? 0x4b7f86 : 0x558b92);
    m.quad([xa, gym.wall, gym.z + 0.02], [xb, gym.wall, gym.z + 0.02], [xb, yb, gym.z + 0.02], [xa, ya, gym.z + 0.02], 0xe6e2d6);
    m.beam([xa, ya, gym.z + 1], [xb, yb, gym.z + 1], 0.5, 0x3a666c);
  }
  for (let k = 0; k < 6; k++) {
    // 上のほうに並ぶ窓と、下の換気窓
    const x = gym.x - 11.5 + k * 4.6;
    m.box([x, 4.9, gym.z + 0.04], 3.7, 2, 0.1, 0, 0x587286);
    for (const dx of [-1.85, -0.6, 0.6, 1.85]) m.box([x + dx, 4.9, gym.z + 0.1], 0.1, 2, 0.1, 0, 0xdfe4e4);
    if (k !== 2 && k !== 3) m.box([x, 0.35, gym.z + 0.04], 3, 0.8, 0.1, 0, 0x3f4f5a);
  }
  for (const s of [-1, 1]) m.box([gym.x + s * 1.75, 0, gym.z + 0.1], 3.4, 3.6, 0.14, 0, s < 0 ? 0x9db0b4 : 0x94a8ac);
  m.box([gym.x, 3.9, gym.z + 1.1], 9, 0.25, 2.4, 0, 0x3a666c);
  // 渡り廊下
  const [c0, c1] = [wings[1].x0 + BAY * 4, gym.x - gym.w / 2];
  m.box([(c0 + c1) / 2, 2.9, front - 3], c1 - c0 + 1, 0.25, 3.2, 0, 0x9aa7a6);
  for (let x = c0 + 1; x < c1; x += 3) for (const dz of [-1.4, 1.4]) m.box([x, 0, front - 3 + dz], 0.18, 2.9, 0.18, 0, STEEL);

  // 旗のポール
  const flags: [number, string, string][] = [[-3.2, '#f7f7f4', '#c8102e'], [0, '#1f4e8c', '#f2c230'], [3.2, '#2c7a4b', '#ffffff']];
  for (const [dx, bg, mark] of flags) {
    const x = -4 + dx;
    m.beam([x, 0, front + 10], [x, 13.5, front + 10], 0.13, 0xdfe3e3);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.8, 8, 1), new THREE.MeshLambertMaterial({
      side: THREE.DoubleSide,
      map: canvasTexture(192, 128, (c) => {
        c.fillStyle = bg;
        c.fillRect(0, 0, 192, 128);
        c.fillStyle = mark;
        c.beginPath();
        c.arc(96, 64, 37, 0, 7);
        c.fill();
      }),
    }));
    const p = flag.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const t = p.getX(i) + 1.35;
      p.setXYZ(i, p.getX(i), p.getY(i) - t * 0.16, Math.sin(t * 2.6) * 0.24);
    }
    flag.geometry.computeVertexNormals();
    flag.position.set(x + 1.42, 12.3, front + 10);
    g.add(flag);
  }

  g.add(sunlit(m.build()), sunlit(windows.build(classroomTexture())));

  const clock = disc(1.55, (c) => {
    c.fillStyle = '#2d3a40';
    c.fillRect(-128, -128, 256, 256);
    c.fillStyle = '#fbfaf4';
    c.beginPath();
    c.arc(0, 0, 112, 0, 7);
    c.fill();
    c.fillStyle = '#20282c';
    for (let i = 0; i < 12; i++) {
      c.rotate(Math.PI / 6);
      c.fillRect(-5, -104, 10, i % 3 === 2 ? 30 : 18);
    }
    const hand = (a: number, l: number, w: number) => {
      c.save();
      c.rotate(a);
      c.fillRect(-w / 2, -l, w, l + 14);
      c.restore();
    };
    // 練習試合の始まる午後1時すぎ
    hand(((13 + 10 / 60) / 12) * Math.PI * 2, 58, 15);
    hand((10 / 60) * Math.PI * 2, 90, 10);
  });
  clock.position.set(tower.x, H + 3.4, tf + 0.08);
  const crest = disc(0.95, (c) => {
    c.fillStyle = '#f0ece1';
    c.fillRect(-128, -128, 256, 256);
    c.fillStyle = '#c39a35';
    for (let i = 0; i < 5; i++) {
      c.save();
      c.rotate((i / 5) * Math.PI * 2);
      c.beginPath();
      c.ellipse(0, -68, 40, 54, 0, 0, 7);
      c.fill();
      c.restore();
    }
    c.fillStyle = '#4a3510';
    c.font = `900 104px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('高', 0, 6);
  });
  crest.position.set(tower.x, H + 0.75, tf + 0.08);
  g.add(clock, crest);

  // 垂れ幕
  const banner = (x: number, text: string, bg: string, fg: string) => {
    const p = textPlate(1.9, 9.6, bg, fg, text, true);
    p.position.set(x, H - 4.9, front + 1.62);
    g.add(p);
  };
  banner(tower.x - tower.w / 2 - 3.9, '目指せ由子園', '#f8f6ee', '#c01f2b');
  banner(tower.x - tower.w / 2 - 6.4, '祝県大会出場　陸上競技部', '#1d3f86', '#ffffff');
  banner(wings[1].x0 + 28, '文武両道', '#f8f6ee', '#1b2b52');
  const sign = textPlate(4.6, 0.9, '#3a666c', '#f6f4ea', '体育館', false);
  sign.position.set(gym.x, 8.5, gym.z + 0.12);
  g.add(sign);
  return g;
}

// ---------------------------------------------------------------------------
// バックスクリーンと手書きのスコアボード
// ---------------------------------------------------------------------------
/** 得点板を立てる方角（右中間寄り） */
const BOARD_PHI = 0.17;

function buildScoreboard(g: THREE.Group, spec: StadiumSpec): ScoreboardPainter {
  const m = new Mesher();
  const z = -(spec.center + 1.6);
  const top = 8.4;
  // 打者から球を見やすくする濃い緑の板。座席はない
  for (let i = 0; i < 9; i++) m.box([-7.2 + i * 1.8, 0.4, z], 1.76, top, 0.12, 0, i % 2 ? 0x1f5540 : 0x1c4e3a);
  for (const x of [-7.4, -2.5, 2.5, 7.4]) {
    m.box([x, 0, z - 0.25], 0.24, top + 0.6, 0.3, 0, 0x4c5a55);
    m.beam([x, 0, z - 4], [x, top * 0.75, z - 0.3], 0.18, 0x4c5a55);
  }

  // 得点板は右中間寄り
  const phi = BOARD_PHI;
  const r = fenceDistance(spec, phi) + 2.6;
  const [w, h, y0] = [11.6, 5, 3.3];
  const b = new THREE.Group();
  b.position.set(r * Math.sin(phi), 0, -r * Math.cos(phi));
  b.rotation.y = -phi;
  const k = new Mesher();
  k.box([0, y0 - 0.15, -0.2], w + 0.5, h + 0.3, 0.35, 0, 0x5b6a63);
  k.box([0, y0 + h + 0.15, 0.1], w + 1, 0.16, 1.3, 0, 0x4a5852);
  k.box([0, y0 - 0.5, 0.55], w + 0.4, 0.1, 1.1, 0, 0x7d7462);
  for (const x of [-w / 2 + 0.6, 0, w / 2 - 0.6]) {
    k.box([x, 0, -0.5], 0.3, y0 + h, 0.3, 0, 0x4c5a55);
    k.beam([x, 0, -3.2], [x, y0 + 2, -0.6], 0.16, 0x4c5a55);
  }
  for (const x of [w / 2 - 0.25, w / 2 + 0.2]) k.beam([x, 0, 0.9], [x, y0 + 0.4, 0.9], 0.07, STEEL);
  for (let y = 0.4; y < y0 + 0.3; y += 0.4) k.beam([w / 2 - 0.25, y, 0.9], [w / 2 + 0.2, y, 0.9], 0.05, STEEL);
  b.add(k.build());
  g.add(m.build(), b);

  const [CW, CH] = [1392, 600];
  let ctx!: CanvasRenderingContext2D;
  const tex = canvasTexture(CW, CH, (c) => { ctx = c; }, true);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
  face.name = SCOREBOARD_FACE;
  face.position.set(0, y0 + h / 2, 0.02);
  b.add(face);

  const paint: ScoreboardPainter = (d: ScoreboardData | null) => {
    const c = ctx;
    c.fillStyle = '#1c4a38';
    c.fillRect(0, 0, CW, CH);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const nameW = 300;
    const n = 9;
    const cell = (CW - nameW - 20) / (n + 3);
    const rows = [16, 96, 256, 416];
    const from = Math.max(0, Math.max(d?.lineA.length ?? 0, d?.lineB.length ?? 0) - n);
    c.strokeStyle = 'rgba(240,245,235,0.8)';
    c.lineWidth = 4;
    for (const y of rows) {
      c.beginPath();
      c.moveTo(10, y);
      c.lineTo(CW - 10, y);
      c.stroke();
    }
    for (let i = 0; i <= n + 3; i++) {
      const x = nameW + 10 + i * cell;
      c.beginPath();
      c.moveTo(x, rows[0]);
      c.lineTo(x, rows[3]);
      c.stroke();
    }
    c.fillStyle = '#f4f6ee';
    c.font = `bold 54px ${FONT}`;
    for (let i = 0; i < n; i++) c.fillText(String(from + i + 1), nameW + 10 + (i + 0.5) * cell, 58);
    ['計', 'H', 'E'].forEach((s, i) => c.fillText(s, nameW + 10 + (n + i + 0.5) * cell, 58));
    const row = (y: number, name: string, line: (string | null)[], sums: (number | undefined)[]) => {
      c.fillStyle = '#f4f6ee';
      c.font = `bold 84px ${FONT}`;
      c.fillText(name, 10 + nameW / 2, y + 82, nameW - 28);
      // 得点は、掛けかえ式の白い札
      for (let i = 0; i < n + sums.length; i++) {
        const v = i < n ? line[from + i] : sums[i - n];
        if (v === null || v === undefined) continue;
        const x = nameW + 10 + i * cell;
        c.fillStyle = i < n ? '#f3f2ea' : '#f0d766';
        c.fillRect(x + 12, y + 14, cell - 24, 132);
        c.fillStyle = '#1a1f1d';
        c.font = '900 108px "Arial Black", Arial, sans-serif';
        c.fillText(String(v), x + cell / 2, y + 86, cell - 34);
      }
    };
    row(rows[1], d?.nameA ?? 'ビジター', d?.lineA ?? [], [d?.totalA, d?.hitsA, d?.errorsA]);
    row(rows[2], d?.nameB ?? 'ホーム', d?.lineB ?? [], [d?.totalB, d?.hitsB, d?.errorsB]);
    const lamps: [string, number, number, string][] = [['B', d?.balls ?? 0, 3, '#48d06a'], ['S', d?.strikes ?? 0, 2, '#f5cf3b'], ['O', d?.outs ?? 0, 2, '#ee4b3c']];
    let x = 60;
    for (const [label, on, max, color] of lamps) {
      c.fillStyle = '#f4f6ee';
      c.font = '900 92px "Arial Black", Arial, sans-serif';
      c.fillText(label, x + 24, 512);
      for (let i = 0; i < max; i++) {
        c.fillStyle = i < on ? color : '#0d2a20';
        c.beginPath();
        c.arc(x + 126 + i * 92, 508, 36, 0, 7);
        c.fill();
      }
      x += 170 + max * 92;
    }
    c.fillStyle = '#f4f6ee';
    c.font = `bold 58px ${FONT}`;
    c.fillText('野球部', CW - 130, 510);
    tex.needsUpdate = true;
  };
  paint(null);
  return paint;
}

// ---------------------------------------------------------------------------
// グラウンドの周り
// ---------------------------------------------------------------------------
/** 木の葉のメッシュ名（メイン画面で季節の色に塗り替える） */
export const SCHOOL_LEAVES = 'school-leaves';

function addTrees(g: THREE.Group, spots: { x: number; z: number; h: number; hue: number }[], rnd: () => number) {
  const crown = new THREE.IcosahedronGeometry(1, 1);
  const v = crown.getAttribute('position');
  for (let i = 0; i < v.count; i++) {
    const k = 0.84 + 0.28 * Math.abs(Math.sin(v.getX(i) * 9 + v.getY(i) * 13 + v.getZ(i) * 7));
    v.setXYZ(i, v.getX(i) * k, v.getY(i) * k, v.getZ(i) * k);
  }
  crown.computeVertexNormals();
  // 1本につき葉のかたまり4つ
  const leaves = new THREE.InstancedMesh(crown, new THREE.MeshLambertMaterial(), spots.length * 4);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.27, 1, 6).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0x5b4a3a }), spots.length);
  const mat = new THREE.Matrix4();
  const c = new THREE.Color();
  spots.forEach((t, i) => {
    trunks.setMatrixAt(i, mat.makeScale(t.h / 7, t.h * 0.6, t.h / 7).setPosition(t.x, 0, t.z));
    for (let k = 0; k < 4; k++) {
      const a = k * 2.1 + rnd();
      const s = t.h * (k === 3 ? 0.24 : 0.29 - rnd() * 0.05);
      const off = k === 3 ? 0 : t.h * 0.17;
      leaves.setMatrixAt(i * 4 + k, mat.makeScale(s, s * 0.85, s).setPosition(t.x + Math.cos(a) * off, t.h * (k === 3 ? 0.86 : 0.58 + rnd() * 0.1), t.z + Math.sin(a) * off));
      leaves.setColorAt(i * 4 + k, c.setHSL(t.hue + rnd() * 0.02, 0.4, 0.2 + (k === 3 ? 0.07 : rnd() * 0.05)));
    }
  });
  leaves.name = SCHOOL_LEAVES;
  leaves.frustumCulled = trunks.frustumCulled = false;
  g.add(leaves, trunks);
}

/** 校舎。合宿の間は隠して、合宿所の景色を置く（campScene.ts） */
export const SCHOOL_HOUSE = 'school-house';

/** 学校の球場の、壁・フェンスより外側 */
export function buildSchoolSurroundings(spec: StadiumSpec): THREE.Group {
  const g = new THREE.Group();
  const bm = computeStadiumBoundaryMetrics(spec);
  const rnd = seeded(spec.name);
  const m = new Mesher();
  const front = -(spec.center + 22);

  // 校庭の土と、校舎の前の舗装
  const soil = soilTexture(0xb39c78, 1);
  soil.repeat.set(90, 90);
  const yard = new THREE.Mesh(new THREE.CircleGeometry(460, 48), new THREE.MeshBasicMaterial({ map: soil }));
  yard.rotation.x = -Math.PI / 2;
  yard.position.y = -0.06;
  g.add(yard);
  m.box([-4, -0.05, front + 5], 150, 0.09, 11, 0, 0x8b8b88);
  m.box([-4, 0, front + 10.7], 150, 0.16, 0.3, 0, 0xc6c3ba);
  // 植え込み
  for (let i = 0; i < 26; i++) {
    const x = -72 + i * 5.2;
    if (Math.abs(x + 20) > 6 && Math.abs(x - 47) > 5) m.box([x, 0, front + 3.2], 4.4, 0.95 + rnd() * 0.15, 1.2, 0, 0x3f6a38, 4.1);
  }

  // 外野の網の柱と、上に渡したワイヤー
  const top = spec.fenceHeight + bm.outfieldNetHeight;
  const n = 32;
  const pole = (i: number, y: number, d = 0.3): P3 => {
    const phi = bm.outfieldMinPhi + ((bm.outfieldMaxPhi - bm.outfieldMinPhi) * i) / n;
    const r = fenceDistance(spec, Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi))) + d;
    return [r * Math.sin(phi), y, -r * Math.cos(phi)];
  };
  for (let i = 0; i <= n; i++) {
    // 得点板の前には柱を立てない（数字に重なる）
    const hidesBoard = Math.abs(bm.outfieldMinPhi + ((bm.outfieldMaxPhi - bm.outfieldMinPhi) * i) / n - BOARD_PHI) < 0.068;
    if (!hidesBoard) m.beam(pole(i, 0), pole(i, top + 0.15), 0.15, STEEL);
    if (i % 4 === 0 && !hidesBoard) m.beam(pole(i, 0, 2.6), pole(i, top * 0.8), 0.09, STEEL);
    if (i < n) for (const y of [spec.fenceHeight + 0.1, spec.fenceHeight + 2.8, top]) m.beam(pole(i, y), pole(i + 1, y), 0.03, STEEL);
  }

  // 一・三塁側の芝の土手（判定・観客席カメラと同じ斜面）
  const grass = new Mesher();
  const fans: { x: number; y: number; z: number }[] = [];
  for (const sign of [-1, 1] as const) {
    const at = (u: number, v: number): P3 => {
      const b = schoolBank(bm, sign, u);
      // v=0〜1 が見える斜面、2 は裏側を下りきった所
      const d = v <= 1 ? b.d0 + (b.d1 - b.d0) * v : b.d1 + b.back;
      const [s0, s1] = sideSpan(bm, sign, d);
      const s = s0 + (s1 - s0) * u;
      const p = bm.foulWallOffset + d;
      return [(sign * (s + p)) / Math.SQRT2, v <= 1 ? b.y(d) : -0.05, (-s + p) / Math.SQRT2];
    };
    const [nu, nv] = [40, 4];
    for (let i = 0; i < nu; i++) {
      const [u0, u1] = [i / nu, (i + 1) / nu];
      for (let j = 0; j < nv; j++) {
        const tone = new THREE.Color(0x55853f).multiplyScalar(0.9 + ((i * 7 + j * 3) % 5) * 0.045).getHex();
        grass.quad(at(u0, j / nv), at(u1, j / nv), at(u1, (j + 1) / nv), at(u0, (j + 1) / nv), tone);
      }
      grass.quad(at(u0, 1), at(u1, 1), at(u1, 2), at(u0, 2), 0x4c7839);
    }
    for (const u of [0.0001, 0.9999]) grass.quad(at(u, 0), at(u, 1), at(u, 2), at(u, 0), 0x4c7839);
    // 土手に座る保護者と部員。まばらに
    for (let i = 0; i < 26; i++) {
      const [x, y, z] = at(0.24 + rnd() * 0.5, 0.25 + Math.floor(rnd() * 3) * 0.28);
      if (!fans.some((f) => Math.hypot(f.x - x, f.z - z) < 0.75)) fans.push({ x, y, z });
    }
  }
  g.add(grass.build());
  g.add(buildCrowd(fans, SPECTATOR_SEATS.map(({ id }) => spectatorEyePosition(spec, id)), rnd));

  /** 側壁に沿った場所（s＝本塁からの距離、d＝壁からの奥行き）と、その向き */
  const beside = (sign: -1 | 1, s: number, d: number): { p: P3; yaw: number } => {
    const p = foulWallAt(bm, sign, s) + d;
    return { p: [(sign * (s + p)) / Math.SQRT2, 0, (-s + p) / Math.SQRT2], yaw: sign > 0 ? -Math.PI * 0.75 : Math.PI * 0.75 };
  };
  /** 建物の中の点（x＝横、z＝正面へ） */
  const local = (o: { p: P3; yaw: number }, x: number, y: number, z: number): P3 => [
    o.p[0] + x * Math.cos(o.yaw) + z * Math.sin(o.yaw), y, o.p[2] - x * Math.sin(o.yaw) + z * Math.cos(o.yaw),
  ];
  const part = (o: { p: P3; yaw: number }, x: number, y: number, z: number, w: number, h: number, d: number, color: number) => m.box(local(o, x, y, z), w, h, d, o.yaw, color);

  // 一塁側の奥：2階建ての部室棟
  const club = beside(1, 44, 21);
  part(club, 0, 0, 0, 30, 5.8, 5, 0xd9d8cf);
  part(club, 0, 5.8, 0.4, 31, 0.3, 7, 0x6d7f8c);
  part(club, 0, 2.8, 3.3, 30, 0.16, 1.7, 0xa7aaa5);
  for (let k = 0; k < 10; k++) {
    const x = -13.5 + k * 3;
    for (const y of [0, 2.96]) {
      part(club, x - 0.55, y + 0.05, 2.55, 0.95, 2.05, 0.08, [0x4f7d9c, 0x4f7d9c, 0x7c9a5e][k % 3]);
      part(club, x + 0.75, y + 1.05, 2.55, 1.1, 0.95, 0.08, 0x44545f);
    }
    part(club, x - 1.5, 2.96, 4.1, 0.06, 1, 0.06, STEEL);
    part(club, x - 1.5, 0, 4.1, 0.12, 5.8, 0.12, 0x8d9694);
  }
  part(club, 0, 3.9, 4.1, 30, 0.07, 0.07, STEEL);
  part(club, 0, 3.4, 4.1, 30, 0.05, 0.05, STEEL);
  m.beam(local(club, 15.4, 2.9, 3.6), local(club, 20, 0, 3.6), 0.5, 0x8d9694);

  // 三塁側の奥：打撃練習用の鳥かごと、用具の倉庫
  const cage = beside(-1, 42, 20);
  const [cw, ch, cd] = [22, 4.2, 5];
  for (let k = 0; k <= 4; k++) {
    const x = -cw / 2 + (cw * k) / 4;
    for (const z of [-cd / 2, cd / 2]) m.beam(local(cage, x, 0, z), local(cage, x, ch, z), 0.1, STEEL_GREEN);
    m.beam(local(cage, x, ch, -cd / 2), local(cage, x, ch, cd / 2), 0.1, STEEL_GREEN);
  }
  for (const z of [-cd / 2, cd / 2]) m.beam(local(cage, -cw / 2, ch, z), local(cage, cw / 2, ch, z), 0.1, STEEL_GREEN);
  const cageNet = new Mesher();
  const uv = (w: number, h: number): [number, number, number, number] => [0, 0, w / NET_TILE_M, h / NET_TILE_M];
  for (const z of [-cd / 2, cd / 2]) cageNet.quad(local(cage, -cw / 2, 0, z), local(cage, cw / 2, 0, z), local(cage, cw / 2, ch, z), local(cage, -cw / 2, ch, z), 0xffffff, uv(cw, ch));
  cageNet.quad(local(cage, -cw / 2, ch, -cd / 2), local(cage, cw / 2, ch, -cd / 2), local(cage, cw / 2, ch, cd / 2), local(cage, -cw / 2, ch, cd / 2), 0xffffff, uv(cw, cd));
  const cageMesh = cageNet.build();
  (cageMesh.material as THREE.Material).dispose();
  cageMesh.material = schoolNetMaterial();
  g.add(cageMesh);
  const shed = beside(-1, 66, 20);
  part(shed, 0, 0, 0, 7, 2.7, 3, 0x7f9fb0);
  part(shed, 0, 2.7, 0.1, 7.4, 0.18, 3.5, 0x55707e);
  for (const x of [-1.7, 1.7]) part(shed, x, 0.1, 1.54, 3.1, 2.2, 0.06, 0x95b2c1);

  // バックネット裏の奥：駐輪場、植え込み、道路との境のフェンス
  const zBack = bm.backstopRadius + 26;
  for (const x of [-22, 22]) {
    m.box([x, 2.3, zBack], 24, 0.12, 3.4, 0, 0x9fb0b0);
    for (let k = 0; k <= 6; k++) m.box([x - 11.5 + k * 3.83, 0, zBack + 1.4], 0.12, 2.3, 0.12, 0, STEEL);
    for (let k = 0; k < 30; k++) {
      const bx = x - 11 + k * 0.76;
      m.box([bx, 0.3, zBack - 0.2], 0.07, 0.62, 1.5, 0, [0x37414a, 0x6d7780, 0x8a3b36, 0x2f5a86][k % 4]);
    }
  }
  for (let k = 0; k <= 60; k++) m.box([-90 + k * 3, 0, zBack + 9], 0.08, 1.8, 0.08, 0, 0x9aa5a2);
  for (const y of [0.6, 1.2, 1.8]) m.box([0, y, zBack + 9], 180, 0.05, 0.05, 0, 0x9aa5a2);

  // 近所の家並み（切妻と寄棟）
  const walls = [0xe6dfd0, 0xd8cdb8, 0xc9d0d0, 0xefe9de, 0xbfae97];
  const roofs = [0x4c5560, 0x6a4a3e, 0x3c4f66, 0x5a5a58, 0x7b5a48];
  const house = (x: number, z: number) => {
    const [w, d, h] = [8 + rnd() * 4, 7 + rnd() * 3, 5.2 + rnd() * 1];
    m.box([x, 0, z], w, h, d, 0, walls[Math.floor(rnd() * 5)]);
    const roof = roofs[Math.floor(rnd() * 5)];
    const [a, b, e] = [w / 2 + 0.6, d / 2 + 0.6, 2 + rnd() * 0.8];
    m.quad([x - a, h, z + b], [x + a, h, z + b], [x + a * 0.6, h + e, z], [x - a * 0.6, h + e, z], roof);
    m.quad([x + a, h, z - b], [x - a, h, z - b], [x - a * 0.6, h + e, z], [x + a * 0.6, h + e, z], roof);
    for (const s of [-1, 1]) m.quad([x + s * a, h, z - b], [x + s * a, h, z + b], [x + s * a * 0.6, h + e, z], [x + s * a * 0.6, h + e, z], roof);
    for (const face of [-1, 1]) for (const wx of [-w * 0.27, w * 0.2]) for (const y of [1, 3.6]) m.box([x + wx, y, z + face * (d / 2 + 0.02)], 1.7, 1.2, 0.06, 0, 0x4c5f6e);
  };
  for (let i = 0; i < 17; i++) house(-112 + i * 14 + rnd() * 3, zBack + 20 + rnd() * 5);
  for (let i = 0; i < 16; i++) house(-118 + i * 15 + rnd() * 3, zBack + 37 + rnd() * 6);
  for (const side of [-1, 1]) for (let i = 0; i < 9; i++) house(side * (118 + rnd() * 24), -125 + i * 17 + rnd() * 4);
  g.add(m.build());

  // 木。校舎の正面は低く間をあけ、両脇は高く
  const spots: { x: number; z: number; h: number; hue: number }[] = [];
  for (const x of [-60, -51, -42, 6, 13, 26]) spots.push({ x: x + rnd() * 2, z: front + 12.5 + rnd(), h: 4.2 + rnd() * 0.8, hue: 0.27 });
  for (const side of [-1, 1]) for (let i = 0; i < 13; i++) {
    const phi = side * (0.6 + i * 0.03);
    const r = fenceDistance(spec, Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi))) + 13 + (i % 2) * 7 + rnd() * 3;
    spots.push({ x: r * Math.sin(phi), z: -r * Math.cos(phi), h: 8 + rnd() * 3.5, hue: 0.28 });
  }
  for (const x of [-78, -84, 70, 77, 84]) spots.push({ x, z: front - 2 - rnd() * 8, h: 11 + rnd() * 3, hue: 0.3 });
  for (let i = 0; i < 20; i++) if (Math.abs(i - 9.5) > 0.6) spots.push({ x: -76 + i * 8 + rnd() * 2, z: zBack + 6 + rnd() * 1.5, h: 5.5 + rnd() * 2.6, hue: 0.27 });
  for (const sign of [-1, 1] as const) for (const s of [6, 14, 78, 86]) {
    const { p } = beside(sign, s, 22 + rnd() * 3);
    spots.push({ x: p[0], z: p[2], h: 7.5 + rnd() * 2.5, hue: 0.28 });
  }
  addTrees(g, spots, rnd);

  const schoolhouse = buildSchoolhouse(spec);
  schoolhouse.name = SCHOOL_HOUSE;
  g.add(schoolhouse);
  g.add(buildRidge(300, 16, 44, 0x4b6f45, 0x5c8053, 2.1), buildRidge(430, 34, 80, 0x7f9bb0, 0x8fa9bd, 0.6));
  addDistanceMarks(g, spec);
  g.userData.paintScoreboard = buildScoreboard(g, spec);
  return g;
}
