import type { GameResult } from '../core/matchSim';
import { champion, type Bracket, type TournamentTeam } from '../core/tournament';
import { esc } from './format';

/**
 * 校数が多くても崩れないトーナメント表。
 * 1枚に出すのは最大16校までと決め、大きな大会は「全体図（各ブロックの勝者から優勝まで）」と
 * 「ブロックごとの表」に分ける。どちらも同じ描き方なので、180校でも8校でも見え方がそろう。
 */

/** 表の1枚分。from〜to は最初の回の試合番号、baseRound は左端に並ぶ学校がそろう回 */
export interface BracketPage {
  key: string;
  label: string;
  baseRound: number;
  /** 左端の枠の範囲（baseRound の回の枠番号。1試合に2枠） */
  first: number;
  count: number;
}

const PAGE_ROWS = 16;
/** 校数がこれ以下なら、枠が32でも1枚に出す（秋の東北は18校、北海道は20校） */
const PAGE_TEAMS = 20;

export function bracketPages(b: Bracket): BracketPage[] {
  if (b.size <= PAGE_ROWS || b.slots.filter(Boolean).length <= PAGE_TEAMS) return [{ key: 'ALL', label: '全体', baseRound: 0, first: 0, count: b.size }];
  // 途中で抽選をやり直す大会は、そのブロックより大きく区切らない
  const unit = b.redraw ? b.size / b.redraw.labels.length : b.size;
  const block = Math.min(unit, b.size >= 128 ? 16 : 8);
  const blocks = b.size / block;
  const top = Math.max(8, blocks); // 校数の少ない大会でも、全体図には8強から出す
  const pages: BracketPage[] = [{ key: 'ALL', label: '全体', baseRound: Math.log2(b.size / top), first: 0, count: top }];
  const parts = unit / block;
  const name = (i: number) => (b.redraw ? `${b.redraw.labels[Math.floor(i / parts)]}${parts > 1 ? (i % parts) + 1 : ''}` : String.fromCharCode(65 + i));
  const cut = Array.from({ length: blocks }, (_, i): BracketPage => ({ key: name(i), label: name(i), baseRound: 0, first: i * block, count: block }));
  // ブロックの名前の順に並べる。並び順どおりに出すと、抽選の前に当たる相手が分かってしまう
  if (b.redraw) cut.sort((x, y) => (x.key < y.key ? -1 : 1));
  return [...pages, ...cut];
}

/** すべての試合が終わった回の数 */
const roundsDone = (b: Bracket): number => {
  const at = b.matches.findIndex((round) => round.some((m) => !m.winner && (m.a || m.b)));
  return at < 0 ? b.rounds : at;
};

/** 学校がいるブロックのページ */
export function pageOfTeam(b: Bracket, teamId: string): string {
  const slot = b.slots.findIndex((t) => t?.id === teamId);
  return bracketPages(b).find((p) => p.baseRound === 0 && slot >= p.first && slot < p.first + p.count)?.key ?? 'ALL';
}

/** 回の呼び名。後ろから数えて決勝・準決勝・準々決勝。予選のブロックでは「1回戦…ブロック決勝」、1試合だけの組ではその名前 */
export function roundName(b: Bracket, round: number, short = false, stage?: string): string {
  const left = b.rounds - 1 - round;
  if (stage === 'PRE') return left ? `${round + 1}回戦` : short ? '決勝' : 'ブロック決勝';
  if (stage) return stage;
  if (left === 0) return '決勝';
  if (left === 1) return short ? '準決' : '準決勝';
  if (left === 2) return short ? '準々' : '準々決勝';
  return `${round + 1}回戦`;
}

export interface BracketViewOptions {
  bracket: Bracket;
  results: Map<string, GameResult>;
  pageKey: string;
  mineId: string | null;
  activeKey: string | null;
  /** 画面に出す校名 */
  label: (t: TournamentTeam) => string;
  /** 校名の右に添える短い文字（全国大会の都道府県名など） */
  sub?: (t: TournamentTeam) => string;
  prize: string;
  /** 予選なら 'PRE'、1試合だけの組ならその名前（回の呼び名が変わる） */
  stage?: string;
  /** 表の横幅（px）。省くと、いちばん狭い幅で描く */
  width?: number;
  /** 画面に見えている高さ（px）。校数の少ない表は、ここまで行の間をあける */
  height?: number;
}

/** 1マスが実寸の1px。文字を16pxで出し、画面に入りきらない分は縦に送る */
const MIN_W = 480;
const MIN_H = 232;
const TOP = 24;
const CHAR = 16;
/** 右端に置く、優勝校の札 */
const PRIZE = { w: 104, h: 46 };
/** スコアを押せる広さ */
const HIT = { w: 48, h: 48 };

export function bracketPageSvg(o: BracketViewOptions): string {
  const { bracket: b } = o;
  const W = Math.max(MIN_W, Math.round(o.width ?? MIN_W));
  const NAME_W = Math.round(Math.min(230, Math.max(132, W * 0.28)));
  const page = bracketPages(b).find((p) => p.key === o.pageKey) ?? bracketPages(b)[0];
  const isTop = page.key === 'ALL';
  const champ = champion(b);
  const pages = bracketPages(b);
  const done = roundsDone(b);
  /** この回から先は、まだ抽選していない */
  const hidden = (isTop && b.redraw?.from.find((r) => done < r)) || Infinity;

  /** 左端に並ぶ学校。空き枠は詰めるので、校数の少ないブロックほど文字の間隔が広くなる */
  const slotTeam = (i: number): TournamentTeam | null => {
    if (page.baseRound === 0) return b.slots[i];
    const m = b.matches[page.baseRound][Math.floor(i / 2)];
    return i % 2 === 0 ? m.a : m.b;
  };
  const rows: { slot: number; team: TournamentTeam | null }[] = [];
  for (let i = page.first; i < page.first + page.count; i++) {
    const team = slotTeam(i);
    if (page.baseRound === 0 && !team) continue;
    rows.push({ slot: i, team });
  }
  if (isTop && b.redraw && done < b.redraw.from[0]) {
    const { labels } = b.redraw;
    const label = (r: { slot: number }) => labels[Math.floor((r.slot * labels.length) / page.count)];
    rows.sort((x, y) => (label(x) === label(y) ? x.slot - y.slot : label(x) < label(y) ? -1 : 1));
  }
  const minH = Math.max(MIN_H, Math.round(o.height ?? MIN_H));
  const step = Math.max(34, Math.min(o.height ? 60 : 46, (minH - TOP) / rows.length));
  const H = TOP + Math.max(MIN_H - TOP, step * rows.length);
  const y0 = TOP + (H - TOP - step * rows.length) / 2;
  const rowY = new Map(rows.map((r, i) => [r.slot, y0 + step * (i + 0.5)]));

  const rounds = Math.log2(page.count);
  // 学校名と優勝校の札の間を、縦線で等分する
  const colW = (W - NAME_W - PRIZE.w - 1) / (rounds + 1);
  const colX = (r: number) => NAME_W + colW * (r + 1);

  const base: string[] = [];
  const win: string[] = [];
  const mine: string[] = [];
  const nodes: string[] = [];
  // pos[k]：その回の k 番目の枠から伸びてくる線の位置（学校がいなければ undefined）
  // won：そこまでに勝ってきた学校の線（次の縦線の手前まで赤）
  let pos: ({ x: number; y: number; won?: TournamentTeam } | undefined)[] = Array.from({ length: page.count }, (_, i) => {
    const y = rowY.get(page.first + i);
    return y === undefined ? undefined : { x: NAME_W, y };
  });
  for (let r = 0; r < rounds; r++) {
    const round = page.baseRound + r;
    const offset = page.first / 2 ** (r + 1);
    if (round >= hidden) break;
    const next: typeof pos = [];
    for (let k = 0; k < pos.length / 2; k++) {
      const [p, q] = [pos[k * 2], pos[k * 2 + 1]];
      if (!p || !q) {
        next.push(p ?? q); // 不戦勝：線を次の回までまっすぐ通す
        continue;
      }
      const m = b.matches[round][offset + k];
      const x = colX(r);
      const y = (p.y + q.y) / 2;
      const red = (id: string) => (id === o.mineId ? mine : win);
      const aWon = m.winner && m.winner.id === m.a?.id;
      for (const [e, team, won] of [[p, m.a, !!aWon], [q, m.b, !!m.winner && !aWon]] as const) {
        if (won) red(team!.id).push(`M${e.x} ${e.y}H${x}V${y}`);
        else {
          if (e.won) red(e.won.id).push(`M${e.x} ${e.y}H${x}`);
          base.push(`M${e.x} ${e.y}H${x}V${y}`);
        }
      }
      const key = `${round}-${m.index}`;
      const g = o.results.get(key);
      // 勝ち上がりの横線を、上の学校と下の学校の点ではさむ
      if (g && m.winner) nodes.push(`<g class="rb-node ${key === o.activeKey ? 'on' : ''}" data-act="bk-match" data-key="${key}" transform="translate(${x} ${y})"><title>${roundName(b, round, false, o.stage)}の詳しい結果</title>
          <rect x="1" y="${-HIT.h / 2}" width="${Math.min(HIT.w, colW - 2)}" height="${HIT.h}" rx="6" class="rb-hit"/><text x="7" y="-6" class="rb-score ${aWon ? 'w' : ''}">${g.scoreA}</text><text x="7" y="19" class="rb-score ${aWon ? '' : 'w'}">${g.scoreB}</text></g>`);
      next.push({ x, y, won: m.winner ?? undefined });
    }
    pos = next;
  }
  const waiting = hidden < page.baseRound + rounds;
  const end = waiting ? { x: W - PRIZE.w - 1, y: H / 2 } : pos[0]!;
  if (waiting) for (const p of pos) if (p) (p.won ? (p.won.id === o.mineId ? mine : win) : base).push(`M${p.x} ${p.y}h${Math.min(24, colW / 2)}`);
  const last = page.baseRound + rounds - 1;
  const out = isTop ? champ : b.matches[last][page.first / 2 ** rounds].winner;
  const prizeY = Math.max(TOP, Math.min(H - PRIZE.h - 1, end.y - PRIZE.h / 2));
  if (!waiting) (out ? (out.id === o.mineId ? mine : win) : base).push(`M${end.x} ${end.y}H${W - PRIZE.w - 1}`);

  const teamRow = ({ slot, team }: (typeof rows)[number]) => {
    const y = rowY.get(slot)!;
    const h = Math.min(32, step - 3);
    const name = team ? o.label(team) : '未定';
    const sub = team ? (o.sub?.(team) ?? '') : '';
    const from = (slot * b.size) / page.count;
    const blockKey = isTop && page.baseRound > 0 ? pages.find((p) => p.key !== 'ALL' && from >= p.first && from < p.first + p.count)!.key : '';
    const tag = blockKey || (team?.seed ? String(team.seed) : '');
    const x = tag ? (tag.length > 1 ? 40 : 24) : 6;
    const room = NAME_W - x - (sub ? sub.length * CHAR + 6 : 4);
    const wide = name.length * CHAR > room;
    return `<g class="${team?.id === o.mineId ? 'mine' : team?.seed ? 'seed' : ''} ${blockKey ? 'rb-open' : ''}" ${blockKey ? `data-act="bk-page" data-page="${blockKey}"` : ''}>
      <rect x="1" y="${y - h / 2}" width="${NAME_W - 1}" height="${h}" rx="4" class="rb-team"/>${tag ? `<text x="${tag.length > 1 ? 20 : 11}" y="${y + 6}" class="rb-tag">${tag}</text>` : ''}
      <text x="${x}" y="${y + 6}" class="rb-nm" ${wide ? `textLength="${room}" lengthAdjust="spacingAndGlyphs"` : ''}>${esc(name)}</text>${sub ? `<text x="${NAME_W - 3}" y="${y + 6}" class="rb-sub">${esc(sub)}</text>` : ''}</g>`;
  };

  const outName = out ? o.label(out) : '未定';
  const fit = (t: string, room: number) => (t.length * CHAR > room ? `textLength="${room}" lengthAdjust="spacingAndGlyphs"` : '');
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="rec-bracket rb-page" role="img" aria-label="トーナメント表 ${page.label}">
    ${Array.from({ length: rounds }, (_, r) => `<text x="${colX(r)}" y="16" class="rb-round">${roundName(b, page.baseRound + r, true, o.stage)}</text>`).join('')}
    <path d="${base.join('')}" class="rb-lose"/><path d="${win.join('')}" class="rb-win"/><path d="${mine.join('')}" class="rb-mine"/>
    ${rows.map(teamRow).join('')}
    ${waiting ? `<text x="${(Math.max(...pos.map((p) => p?.x ?? 0)) + 30 + W - PRIZE.w) / 2}" y="${H / 2 + 6}" class="rb-wait">${roundName(b, hidden)}は、これから抽選</text>` : ''}
    <g class="${out?.id === o.mineId ? 'mine' : ''}" transform="translate(${W - PRIZE.w - 1} ${prizeY})"><rect width="${PRIZE.w}" height="${PRIZE.h}" rx="7" class="rb-prize"/>
      <text x="${PRIZE.w / 2}" y="19" class="rb-name">${isTop ? esc(o.prize) : 'ブロック勝者'}</text><text x="${PRIZE.w / 2}" y="39" class="rb-champ" ${fit(outName, PRIZE.w - 8)}>${esc(outName)}</text></g>
    ${nodes.join('')}
  </svg>`;
}

/** 全体・A・B・C…の切り替え。自校のいるブロックに印をつける */
export function bracketTabs(b: Bracket, pageKey: string, mineId: string | null): string {
  const pages = bracketPages(b);
  if (pages.length === 1) return '';
  const mine = mineId ? pageOfTeam(b, mineId) : '';
  return `<div class="bk-tabs">${pages.map((p) => `<button class="${p.key === pageKey ? 'on' : ''} ${p.key === mine ? 'mine' : ''}" data-act="bk-page" data-page="${p.key}">${p.label}</button>`).join('')}</div>`;
}
