import type { ScoreboardData } from '../stadiumParts';

/**
 * 大リーグの球場の得点板の絵。どれも幅1024の割り付け。広告・ロゴは描かず、色の面だけを置く。
 */
type Ctx = CanvasRenderingContext2D;

const fit = (c: Ctx, text: string, x: number, y: number, max: number) => c.fillText(text, x, y, max);

/** 1〜9回と R・H・E の得点表 */
function linescore(c: Ctx, x: number, y: number, w: number, h: number, d: ScoreboardData | null, o: { bg: string; head: string; ink: string; font?: string; grid?: string }) {
  c.fillStyle = o.bg;
  c.fillRect(x, y, w, h);
  const row = h / 3;
  const name = w * 0.24;
  const cell = (w - name) / 12.6;
  const cx = (i: number) => x + name + cell * (i + 0.5) + (i > 8 ? cell * 0.4 : 0);
  const n = Math.max(9, d?.lineA.length ?? 0, d?.lineB.length ?? 0);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `bold ${Math.round(Math.min(row * 0.72, cell * 1.15))}px ${o.font ?? 'sans-serif'}`;
  c.fillStyle = o.head;
  for (let i = 0; i < 9; i++) c.fillText(String(n - 8 + i), cx(i), y + row * 0.52);
  ['R', 'H', 'E'].forEach((s, i) => c.fillText(s, cx(9 + i), y + row * 0.52));
  if (o.grid) {
    c.strokeStyle = o.grid;
    c.lineWidth = 2;
    for (let i = 0; i <= 3; i++) { c.beginPath(); c.moveTo(x, y + row * i); c.lineTo(x + w, y + row * i); c.stroke(); }
    for (let i = 0; i <= 12; i++) { const gx = cx(i) - cell / 2; c.beginPath(); c.moveTo(gx, y); c.lineTo(gx, y + h); c.stroke(); }
  }
  if (!d) return;
  c.fillStyle = o.ink;
  ([[d.nameA, d.lineA, d.totalA, d.hitsA, d.errorsA], [d.nameB, d.lineB, d.totalB, d.hitsB, d.errorsB]] as const).forEach(([team, line, ...sum], r) => {
    const cy = y + row * (r + 1.52);
    fit(c, team, x + name * 0.5, cy, name * 0.92);
    for (let i = 0; i < 9; i++) c.fillText(line[n - 9 + i] ?? '', cx(i), cy);
    sum.forEach((v, i) => c.fillText(String(v), cx(9 + i), cy));
  });
}

function count(c: Ctx, x: number, y: number, w: number, h: number, d: ScoreboardData | null, ink: string) {
  const items: [string, number, number, string][] = [['B', d?.balls ?? 0, 3, '#55e07e'], ['S', d?.strikes ?? 0, 2, '#ffd23f'], ['O', d?.outs ?? 0, 2, '#ff5a4a']];
  const s = w / 3;
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  c.font = `bold ${Math.round(Math.min(h * 0.8, s * 0.3))}px sans-serif`;
  items.forEach(([label, on, max, lit], i) => {
    c.fillStyle = ink;
    c.fillText(label, x + s * (i + 0.16), y + h / 2);
    for (let k = 0; k < max; k++) {
      c.fillStyle = k < on ? lit : 'rgba(255,255,255,0.16)';
      c.beginPath();
      c.arc(x + s * (i + 0.36 + k * 0.2), y + h / 2, Math.min(h * 0.3, s * 0.075), 0, Math.PI * 2);
      c.fill();
    }
  });
}

function lineup(c: Ctx, x: number, y: number, w: number, h: number, name: string | undefined, l: ScoreboardData['lineupA'], batting: boolean, tint: string) {
  c.fillStyle = 'rgba(6,10,16,0.92)';
  c.fillRect(x, y, w, h);
  const head = h * 0.13;
  c.fillStyle = tint;
  c.fillRect(x, y, w, head);
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  c.fillStyle = '#ffffff';
  c.font = `bold ${Math.round(head * 0.72)}px sans-serif`;
  if (name) fit(c, name, x + w / 2, y + head * 0.54, w * 0.92);
  const row = (h - head) / 9;
  c.font = `bold ${Math.round(Math.min(row * 0.74, w * 0.13))}px sans-serif`;
  for (let i = 0; i < 9; i++) {
    const cy = y + head + row * (i + 0.52);
    if (batting && l?.current === i) {
      c.fillStyle = '#c98a1c';
      c.fillRect(x, cy - row * 0.5, w, row);
    } else if (i % 2) {
      c.fillStyle = 'rgba(255,255,255,0.06)';
      c.fillRect(x, cy - row * 0.5, w, row);
    }
    c.fillStyle = '#f3f5f4';
    c.textAlign = 'left';
    c.fillText(String(i + 1), x + w * 0.05, cy);
    const b = l?.batters[i];
    if (!b) continue;
    fit(c, b.name, x + w * 0.2, cy, w * 0.54);
    c.textAlign = 'right';
    fit(c, b.pos, x + w * 0.95, cy, w * 0.18);
  }
}

/** 映像の面。打者の紹介か、試合前は球場の色の模様 */
function video(c: Ctx, x: number, y: number, w: number, h: number, tint: string, d: ScoreboardData | null) {
  const g = c.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, tint);
  g.addColorStop(0.55, '#0d1524');
  g.addColorStop(1, tint);
  c.fillStyle = g;
  c.fillRect(x, y, w, h);
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = 'rgba(255,255,255,0.06)';
  for (let i = -2; i < 9; i++) {
    const s = w / 6;
    c.beginPath();
    c.moveTo(x + s * i, y + h);
    c.lineTo(x + s * (i + 0.5), y + h);
    c.lineTo(x + s * (i + 1.4), y);
    c.lineTo(x + s * (i + 0.9), y);
    c.fill();
  }
  const side = d?.batting === 'A' ? d.lineupA : d?.lineupB;
  const now = side?.batters[side.current];
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#ffffff';
  if (now && side) {
    c.font = `bold ${Math.round(Math.min(h * 0.16, w * 0.09))}px sans-serif`;
    c.fillStyle = '#ffd84d';
    c.fillText('AT BAT', x + w / 2, y + h * 0.2);
    c.fillStyle = '#ffffff';
    c.font = `bold ${Math.round(Math.min(h * 0.34, w * 0.18))}px sans-serif`;
    fit(c, now.name, x + w / 2, y + h * 0.5, w * 0.9);
    c.font = `bold ${Math.round(Math.min(h * 0.16, w * 0.09))}px sans-serif`;
    c.fillText(`${side.current + 1}  ${now.pos}`, x + w / 2, y + h * 0.8);
  } else {
    // 白球の絵
    const r = Math.min(w, h) * 0.3;
    c.beginPath();
    c.arc(x + w / 2, y + h / 2, r, 0, Math.PI * 2);
    c.fillStyle = '#eef0ec';
    c.fill();
    c.strokeStyle = '#c03a35';
    c.lineWidth = Math.max(2, r * 0.06);
    for (const s of [-1, 1]) {
      c.beginPath();
      c.arc(x + w / 2 + s * r * 1.35, y + h / 2, r * 0.95, s > 0 ? Math.PI * 0.74 : -Math.PI * 0.26, s > 0 ? Math.PI * 1.26 : Math.PI * 0.26);
      c.stroke();
    }
  }
  c.restore();
}

/** 大きな映像装置。横長は左右に両校の打順、縦長は上に映像と打順、下に得点 */
export function paintLed(c: Ctx, H: number, tint: string, d: ScoreboardData | null) {
  const W = 1024;
  c.fillStyle = '#07090d';
  c.fillRect(0, 0, W, H);
  const score = (x: number, y: number, w: number, h: number) => {
    linescore(c, x, y, w, h * 0.78, d, { bg: '#0b1018', head: '#9fb4c8', ink: '#ffffff' });
    count(c, x, y + h * 0.79, w, h * 0.2, d, '#dfe6ec');
  };
  if (H < 430) {
    const side = Math.min(230, H * 0.9);
    lineup(c, 0, 0, side, H, d?.nameA, d?.lineupA, d?.batting === 'A', tint);
    lineup(c, W - side, 0, side, H, d?.nameB, d?.lineupB, d?.batting === 'B', tint);
    video(c, side + 5, 0, W - side * 2 - 10, H * 0.52, tint, d);
    score(side + 5, H * 0.53, W - side * 2 - 10, H * 0.47);
    return;
  }
  const top = H * 0.6;
  lineup(c, 0, 0, 236, top, d?.nameA, d?.lineupA, d?.batting === 'A', tint);
  lineup(c, W - 236, 0, 236, top, d?.nameB, d?.lineupB, d?.batting === 'B', tint);
  video(c, 241, 0, W - 482, top, tint, d);
  score(0, top + 5, W, H - top - 5);
}

/** 手で札を差し替える、濃い緑の板（リグレー：上に時計が載る） */
export function paintHand(c: Ctx, H: number, d: ScoreboardData | null) {
  const W = 1024;
  c.fillStyle = '#1f4a38';
  c.fillRect(0, 0, W, H);
  const [cream, dim] = ['#f1ecd2', 'rgba(240,236,210,0.55)'];
  // まん中がこの試合、左右はほかの球場の経過（札は空）
  const side = W * 0.27;
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  c.font = `bold ${Math.round(H * 0.07)}px sans-serif`;
  for (const [x, label] of [[0, 'NATIONAL'], [W - side, 'AMERICAN']] as const) {
    c.fillStyle = cream;
    c.fillText(label, x + side / 2, H * 0.07, side * 0.9);
    for (let r = 0; r < 12; r++) for (let i = 0; i < 10; i++) {
      c.fillStyle = i === 0 ? 'rgba(10,30,22,0.8)' : 'rgba(10,30,22,0.55)';
      c.fillRect(x + side * 0.05 + (i === 0 ? 0 : side * (0.24 + (i - 1) * 0.077)), H * (0.14 + r * 0.071), side * (i === 0 ? 0.22 : 0.066), H * 0.058);
    }
  }
  const [x, w] = [side + 6, W - side * 2 - 12];
  count(c, x, H * 0.02, w, H * 0.14, d, cream);
  linescore(c, x, H * 0.2, w, H * 0.42, d, { bg: 'rgba(8,26,19,0.85)', head: cream, ink: '#ffffff', grid: dim });
  c.fillStyle = 'rgba(8,26,19,0.6)';
  c.fillRect(x, H * 0.66, w, H * 0.3);
  const batter = d?.batting === 'A' ? d.lineupA : d?.lineupB;
  c.fillStyle = cream;
  c.font = `bold ${Math.round(H * 0.11)}px sans-serif`;
  c.fillText('AT BAT', x + w * 0.27, H * 0.81);
  c.fillStyle = '#ffffff';
  if (batter) c.fillText(String(batter.current + 1), x + w * 0.7, H * 0.81);
}

/** 塀の中に組み込まれた、横長の手動の得点板（フェンウェイの左翼） */
export function paintWallBoard(c: Ctx, H: number, d: ScoreboardData | null) {
  c.fillStyle = '#1d4a39';
  c.fillRect(0, 0, 1024, H);
  c.strokeStyle = 'rgba(240,240,225,0.8)';
  c.lineWidth = 3;
  c.strokeRect(6, 6, 1012, H - 12);
  linescore(c, 20, H * 0.1, 640, H * 0.8, d, { bg: 'rgba(8,28,20,0.7)', head: '#f1f0e2', ink: '#fff6b8', grid: 'rgba(240,240,225,0.5)' });
  count(c, 690, H * 0.12, 310, H * 0.3, d, '#f1f0e2');
  for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) {
    c.fillStyle = 'rgba(8,28,20,0.7)';
    c.fillRect(690 + i * 52, H * (0.5 + r * 0.22), 46, H * 0.18);
  }
}
