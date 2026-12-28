import type { BoardFace } from './stadiumLookKit';
import type { BoardLineup, ScoreboardData } from './stadiumParts';

/**
 * 得点板の盤面。表示の方式（磁気反転の札・電球・フルカラーLED・手書きの札）と、並べ方を描き分ける。
 * 並びは、日本の球場でいちばん多い形（上に回ごとの得点、下に「1〜9｜審判｜1〜9」の縦書きの選手名）が基本。
 */
interface Style { slot: string | null; score: string; total: string; name: string; pos: string; font: string }

const SANS = '"Yu Gothic", "Hiragino Sans", sans-serif';
const BRUSH = '"Yu Mincho", "Hiragino Mincho ProN", "MS Mincho", serif';
const STYLES: Record<BoardFace['kind'], Style> = {
  FLIP: { slot: '#14171a', score: '#f1f3e6', total: '#f1f3e6', name: '#f1f3e6', pos: '#f1f3e6', font: SANS },
  LAMP: { slot: '#120f0d', score: '#ff8a3c', total: '#ff8a3c', name: '#ff8a3c', pos: '#ffb35c', font: SANS },
  LED: { slot: null, score: '#ffffff', total: '#ffe14d', name: '#ffffff', pos: '#7fe08a', font: SANS },
  PANEL: { slot: '#101412', score: '#f6f6ef', total: '#f6f6ef', name: '#f6f6ef', pos: '#f6f6ef', font: BRUSH },
};
const YELLOW = '#e6ee7a';
const KANJI = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五'];
const LAMPS = { S: '#ffd23f', B: '#4be07c', O: '#ff5a4a' } as const;

type Side = 'A' | 'B';
type Rect = [x: number, y: number, w: number, h: number];

/** 明るい色か（'#rrggbb'） */
const pale = (css: string) => { const v = parseInt(css.slice(1), 16); return ((v >> 16) + ((v >> 8) & 255) + (v & 255)) / 3 > 130; };

export interface FaceStyle { face: BoardFace; title: string; frame: string; ink: string; clock: (x: number, y: number, r: number) => void }

/** W×H の盤面を描く */
export function paintBoardFace(c: CanvasRenderingContext2D, W: number, H: number, { face, title, frame, ink: own, clock }: FaceStyle, d: ScoreboardData | null) {
  // 1枚の画面の見出しは、額縁の色に関係なく白
  const ink = face.kind === 'LED' ? '#f2f5f4' : own;
  const st = STYLES[face.kind];
  const names = face.names ? STYLES[face.names] : st;
  const digits = face.yellow ? YELLOW : st.score;
  const letters = face.yellow ? YELLOW : names.name;
  c.fillStyle = frame;
  c.fillRect(0, 0, W, H);
  c.textBaseline = 'middle';
  c.textAlign = 'center';

  const text = (str: string, x: number, y: number, size: number, color: string, max?: number, font = SANS) => {
    c.font = `bold ${Math.max(1, Math.round(size))}px ${font}`;
    c.fillStyle = color;
    c.fillText(str, x, y, max);
  };
  /** 札1枚ぶんのくぼみ */
  const slot = (s: Style, [x, y, w, h]: Rect) => {
    if (!s.slot) return;
    c.fillStyle = 'rgba(255,255,255,0.13)';
    c.fillRect(x, y, w, h);
    c.fillStyle = s.slot;
    c.fillRect(x + 1.5, y + 1.5, w - 3, h - 3);
  };
  /** 点の集まりに見せる細かい格子 */
  const dots = (s: Style, [x, y, w, h]: Rect, pitch: number) => {
    if (s === STYLES.PANEL) return;
    c.fillStyle = s.slot ? 'rgba(10,12,13,0.42)' : 'rgba(0,0,0,0.3)';
    const line = Math.max(1, pitch * 0.24);
    for (let k = y; k < y + h; k += pitch) c.fillRect(x, k, w, line);
    for (let k = x; k < x + w; k += pitch) c.fillRect(k, y, line, h);
  };
  const vertical = (str: string, cx: number, top: number, height: number, size: number, color: string, font: string) => {
    const chars = [...str];
    const step = Math.min(size * 1.12, height / Math.max(1, chars.length));
    const y = top + (height - step * chars.length) / 2 + step / 2;
    chars.forEach((ch, i) => text(ch === 'ー' ? '｜' : ch, cx, y + step * i, Math.min(size, step * 0.98), color, undefined, font));
  };
  const short = (name: string) => name.replace(/(高等学校|高校|高)$/, '') || name;
  const teams: [Side, string | undefined, BoardLineup | undefined, (string | null)[] | undefined, (number | undefined)[]][] = [
    ['A', d?.nameA, d?.lineupA, d?.lineA, [d?.totalA, d?.hitsA, d?.errorsA]], ['B', d?.nameB, d?.lineupB, d?.lineB, [d?.totalB, d?.hitsB, d?.errorsB]],
  ];

  /** 回ごとの得点。見出し・先攻・後攻の3段 */
  const score = ([x, y, w, h]: Rect) => {
    const [head, row] = [h * 0.24, h * 0.38];
    const innings = Math.max(9, d?.lineA.length ?? 0, d?.lineB.length ?? 0);
    const cells = face.innings ?? 10;
    // 欄に入りきらない回は、最後のほうを出す
    const from = Math.max(0, innings - cells);
    const sums = face.kanji ? ['計', '安', '失'] : ['R', 'H', 'E'];
    const team = w * 0.17;
    const cell = (w - team) / (cells + 0.5 + sums.length);
    const at = (i: number) => x + team + cell * (i + (i >= cells ? 0.5 : 0));
    const size = Math.min(head * 0.86, cell * 0.8);
    text(face.kanji ? 'チーム' : 'TEAM', x + team * 0.5, y + head * 0.52, size * 0.86, ink, team * 0.9);
    for (let i = 0; i < cells; i++) text(face.kanji ? KANJI[from + i] ?? '' : String(from + i + 1), at(i) + cell / 2, y + head * 0.52, size, ink, cell * 0.95);
    sums.forEach((s, i) => text(s, at(cells + i) + cell / 2, y + head * 0.52, size, ink));
    teams.forEach(([, name, , line, totals], r) => {
      const top = y + head + row * r;
      slot(names, [x, top + row * 0.05, team * 0.94, row * 0.9]);
      if (name) text(short(name), x + team * 0.47, top + row * 0.52, row * 0.62, letters, team * 0.86, names.font);
      for (let i = 0; i < cells + sums.length; i++) {
        const sum = i - cells;
        slot(st, [at(i) + cell * 0.06, top + row * 0.05, cell * 0.88, row * 0.9]);
        const value = sum < 0 ? line?.[from + i] : totals[sum];
        if (value === undefined || value === null) continue;
        text(String(value), at(i) + cell / 2, top + row * 0.53, Math.min(row * 0.84, cell * 1.02), sum < 0 ? digits : face.yellow ? digits : st.total, cell * 0.84, st.font);
      }
    });
    dots(st, [x + team, y + head, w - team, row * 2], Math.max(4, row / 15));
  };

  /** 選手名の縦書き。1校ぶん */
  const column = (k: 0 | 1, [x, y, w, h]: Rect, numbered = true) => {
    const [side, name, lineup] = teams[k];
    const head = numbered ? h * 0.16 : 0;
    const col = w / 10;
    const top = y + head;
    const tall = h - head;
    slot(names, [x, top, col * 0.94, tall]);
    if (name) vertical(short(name), x + col * 0.47, top + tall * 0.04, tall * 0.92, col * 0.74, letters, names.font);
    if (names.slot) for (const [a, b] of [[0, 0.24], [0.25, 0.75]]) slot(names, [x + col, top + tall * a, col * 9, tall * b]);
    for (let i = 0; i < 9; i++) {
      const left = x + col * (i + 1);
      const cx = left + col / 2;
      if (numbered) text(face.kanji ? KANJI[i] : String(i + 1), cx, y + head * 0.46, Math.min(head * 0.88, col * 0.8), ink);
      if (names.slot && i) {
        c.fillStyle = 'rgba(255,255,255,0.12)';
        c.fillRect(left, top, 1.5, tall);
      }
      const b = lineup?.batters[i];
      if (!b) continue;
      if (d?.batting === side && lineup!.current === i) {
        c.fillStyle = '#c9302c';
        c.fillRect(left + col * 0.06, top + tall * 0.01, col * 0.88, tall * 0.22);
      }
      text(b.pos, cx, top + tall * 0.125, Math.min(tall * 0.2, col * 0.72), face.yellow ? YELLOW : names.pos, col * 0.9, names.font);
      vertical(b.name, cx, top + tall * 0.26, tall * 0.72, Math.min(col * 0.86, tall * 0.26), letters, names.font);
    }
    dots(names, [x, top, w, tall], Math.max(3.5, col / 13));
  };

  /** 選手名の横書き。1校ぶんを9段で */
  const list = (k: 0 | 1, [x, y, w, h]: Rect) => {
    const [side, name, lineup] = teams[k];
    const row = h / 10;
    if (name) text(short(name), x + w / 2, y + row * 0.5, row * 0.74, face.kind === 'LED' ? letters : ink, w * 0.94, names.font);
    for (let i = 0; i < 9; i++) {
      const top = y + row * (i + 1);
      text(face.kanji ? KANJI[i] : String(i + 1), x + w * 0.07, top + row * 0.52, row * 0.62, ink);
      slot(names, [x + w * 0.15, top + row * 0.06, w * 0.17, row * 0.88]);
      slot(names, [x + w * 0.34, top + row * 0.06, w * 0.66, row * 0.88]);
      const b = lineup?.batters[i];
      if (!b) continue;
      if (d?.batting === side && lineup!.current === i) {
        c.fillStyle = '#c9302c';
        c.fillRect(x + w * 0.15, top + row * 0.08, w * 0.17, row * 0.84);
      }
      text(b.pos, x + w * 0.235, top + row * 0.53, row * 0.72, face.yellow ? YELLOW : names.pos, w * 0.15, names.font);
      text(b.name, x + w * 0.67, top + row * 0.53, row * 0.74, letters, w * 0.6, names.font);
    }
    dots(names, [x + w * 0.15, y + row, w * 0.85, row * 9], Math.max(3.5, row / 12));
  };

  /** ボール・ストライク・アウトと、安打・失策・野選の灯 */
  const count = ([x, y, w, h]: Rect) => {
    const row = h / 3;
    const size = Math.min(row * 0.72, w * 0.14);
    const rows: ['B' | 'S' | 'O', number, number][] = face.sbo
      ? [['S', d?.strikes ?? 0, 2], ['B', d?.balls ?? 0, 3], ['O', d?.outs ?? 0, 2]]
      : [['B', d?.balls ?? 0, 3], ['S', d?.strikes ?? 0, 2], ['O', d?.outs ?? 0, 2]];
    rows.forEach(([label, on, max], r) => {
      const cy = y + row * (r + 0.5);
      text(label, x + w * 0.08, cy, size, ink);
      for (let i = 0; i < max; i++) {
        c.fillStyle = i < on ? LAMPS[label] : 'rgba(0,0,0,0.55)';
        c.beginPath();
        c.arc(x + w * (0.24 + i * 0.155), cy, Math.min(size * 0.42, w * 0.065), 0, Math.PI * 2);
        c.fill();
      }
      text(['H', 'E', 'Fc'][r], x + w * 0.79, cy, size * 0.9, ink);
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.beginPath();
      c.arc(x + w * 0.94, cy, Math.min(size * 0.38, w * 0.055), 0, Math.PI * 2);
      c.fill();
    });
  };

  /** 審判の欄。名前は試合の情報にないので、見出しと空の札だけ */
  const umpires = ([x, y, w, h]: Rect) => {
    text(face.kanji ? '審判' : 'UMPIRE', x + w / 2, y + h * 0.08, h * 0.13, ink, w);
    const col = w / 4;
    ['PL', '1B', '2B', '3B'].forEach((s, i) => {
      text(face.kanji ? ['球', '一', '二', '三'][i] : s, x + col * (i + 0.5), y + h * 0.22, Math.min(h * 0.11, col * 0.5), ink);
      slot(names, [x + col * i + 1, y + h * 0.3, col - 2, h * 0.7]);
    });
  };

  const pad = Math.min(W * 0.018, H * 0.05);
  const [x0, y0, w0, h0] = [pad, pad, W - pad * 2, H - pad * 2];
  if (face.kind === 'LED') {
    // 額縁の中は、すみずみまで1枚の画面
    // 額縁が明るい球場（那覇など）でも、画面は黒
    c.fillStyle = `rgba(4, 6, 9, ${pale(frame) ? 0.92 : 0.62})`;
    c.fillRect(x0 * 0.7, y0 * 0.7, W - x0 * 1.4, H - y0 * 1.4);
    if (!d) {
      text(title, W / 2, H * 0.5, Math.min(H * 0.26, (W * 0.86) / Math.max(4, [...title].length)), '#ffffff', W * 0.9);
      dots(st, [x0, y0, w0, h0], Math.max(4, H / 110));
      if (face.clock && face.clock !== 'TOP') clock(x0 + h0 * 0.17, y0 + h0 * 0.19, h0 * 0.14);
      return;
    }
  }
  const foot = face.lay === 'SCORE' || face.lay === 'FLANK' || W / H > 5.2 ? 0 : h0 * 0.085;
  if (foot) text(title, W / 2, H - pad - foot * 0.45, foot * 0.8, ink, W * 0.6);
  const body = h0 - foot;
  const ticks = face.clock && face.clock !== 'TOP' && face.clock !== 'MID';
  /** 得点の欄。左右の空いた所に時計とカウントが入る */
  const head = ([x, y, w, h]: Rect) => {
    const r = Math.min(h * 0.44, w * 0.055);
    const left = ticks ? r * 2.5 : 0;
    const right = Math.min(w * 0.17, h * 0.95);
    if (ticks) {
      if (face.clock === 'R') clock(x + w - r * 1.1, y + h * 0.5, r);
      else clock(x + r * 1.1, y + h * 0.5, r);
    }
    const from = x + (face.clock === 'R' ? 0 : left);
    score([from, y, w - left - right - w * 0.015, h]);
    count([from + w - left - right, y + h * 0.1, right, h * 0.86]);
  };
  const lay = face.lay === 'LOW' && W / H > 5.2 ? 'FLANK' : face.lay;
  if (lay === 'SCORE') {
    if (W / H > 3.2) head([x0, y0, w0, h0]);
    else {
      const r = h0 * 0.16;
      count([x0, y0, Math.min(w0 * 0.42, h0 * 1.1), h0 * 0.36]);
      if (face.clock && face.clock !== 'TOP') clock(x0 + w0 * 0.6, y0 + r * 1.1, r);
      score([x0, y0 + h0 * 0.4, w0, h0 * 0.6]);
    }
  } else if (lay === 'FLANK') {
    const side = w0 * 0.28;
    column(0, [x0, y0, side, h0]);
    // まん中は幅が狭いので、得点を上に、時計とカウントをその下に置く
    const [cx, cw] = [x0 + side + w0 * 0.012, w0 - side * 2 - w0 * 0.024];
    const sh = Math.min(h0 * 0.6, cw * 0.26);
    const rest = h0 - sh;
    score([cx, y0, cw, sh]);
    const r = Math.min(rest * 0.42, cw * 0.09);
    if (face.clock && face.clock !== 'TOP') clock(cx + cw * 0.14, y0 + sh + rest * 0.52, r);
    count([cx + cw * 0.3, y0 + sh + rest * 0.12, Math.min(cw * 0.3, rest * 1.5), rest * 0.8]);
    umpires([cx + cw * 0.7, y0 + sh + rest * 0.12, cw * 0.28, rest * 0.84]);
    column(1, [x0 + w0 - side, y0, side, h0]);
  } else if (lay === 'SIDE') {
    const side = w0 * 0.19;
    list(0, [x0, y0, side, body]);
    list(1, [x0 + w0 - side, y0, side, body]);
    const [cx, cw] = [x0 + side + w0 * 0.015, w0 - side * 2 - w0 * 0.03];
    const r = body * 0.13;
    if (face.clock && face.clock !== 'TOP') clock(W / 2, y0 + r * 1.05, r);
    const top = face.clock && face.clock !== 'TOP' ? body * 0.29 : body * 0.06;
    score([cx, y0 + top, cw, body * 0.4]);
    count([cx, y0 + top + body * 0.43, cw * 0.4, body * 0.25]);
    umpires([cx + cw * 0.5, y0 + top + body * 0.43, cw * 0.46, body * 0.27]);
  } else if (lay === 'LEFT' || lay === 'RIGHT') {
    const wide = w0 * 0.4;
    const nx = lay === 'LEFT' ? x0 : x0 + w0 - wide;
    column(0, [nx, y0, wide, body * 0.49]);
    column(1, [nx, y0 + body * 0.51, wide, body * 0.49]);
    const [cx, cw] = [lay === 'LEFT' ? x0 + wide + w0 * 0.015 : x0, w0 - wide - w0 * 0.015];
    const r = body * 0.15;
    if (ticks || face.clock === 'MID') clock(cx + r * 1.1, y0 + body * 0.72, r);
    score([cx, y0, cw, body * 0.5]);
    count([cx + r * 2.8, y0 + body * 0.56, cw * 0.36, body * 0.36]);
    umpires([cx + cw * 0.66, y0 + body * 0.54, cw * 0.33, body * 0.42]);
  } else {
    // LOW と TOP は、得点と選手名の上下が逆
    const [sh, nh] = [body * 0.46, body * 0.52];
    const [sy, ny] = lay === 'TOP' ? [y0 + body - sh, y0] : [y0, y0 + body - nh];
    head([x0, sy, w0, sh]);
    const mid = w0 * 0.15;
    const half = (w0 - mid) / 2 - w0 * 0.01;
    column(0, [x0, ny, half, nh]);
    column(1, [x0 + w0 - half, ny, half, nh]);
    if (face.clock === 'MID') clock(W / 2, ny + nh * 0.5, Math.min(nh * 0.42, mid * 0.42));
    else umpires([x0 + half + w0 * 0.01, ny, mid, nh]);
  }
}
