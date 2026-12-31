import { aptitude } from '../core/aptitude';
import type { Player, Position } from '../core/types';
import { POS_ALL } from '../game/lineup';
import { game } from '../game/state';
import { ownTired, staminaLeft } from '../game/mound';
import { ownStatRows } from '../game/playerStats';
import { condIcon } from './condIcon';
import { registerActions, requestRender, tabbed } from './core';
import { jerseyTag, POS_JA, esc, posGroup } from './format';
import { BAT_ROWS, LEAD_ROW, PITCH_ROWS, playerPanel } from './playerPanel';

/** スタメンから1人か2人、または「スタメン1人と控え1人」を選んだ状態 */
export class LineupPick {
  a: number | null = null; // 0始まりの打順
  b: number | null = null;
  bench: string | null = null;

  clear(): void {
    this.a = this.b = this.bench = null;
  }

  /** 打順を押した。控えを選んでいる間は、交代させる相手の選び直しになる */
  starter(idx: number): void {
    if (this.a === idx) {
      this.a = this.b;
      this.b = null;
    } else if (this.b === idx) this.b = null;
    else if (this.a === null || this.bench !== null) this.a = idx;
    else this.b = idx;
  }

  /** 控えを押した。続けて別の控えを押すと、比べる相手だけが替わる */
  benchPlayer(id: string): void {
    this.b = null;
    this.bench = this.bench === id ? null : id;
  }
}

const FIT = {
  '◎': { color: '#15803d', cls: '' },
  '○': { color: '#0f766e', cls: 'fit-ok' },
  '△': { color: '#b45309', cls: 'fit-weak' },
  '×': { color: '#dc2626', cls: 'fit-bad' },
} as const;
/** その守備位置をどれだけ守れるか（印・文字の色・バッジの種類） */
export function posFit(p: Player, pos: Position): { sym: string; color: string; cls: string } {
  const sym = aptitude(p, pos);
  return { sym, ...FIT[sym] };
}

/** スタメンの並べ方：打順か守備位置か */
let view: 'order' | 'pos' = 'order';
registerActions({
  'board-view': (el) => {
    view = el.dataset.view === 'pos' ? 'pos' : 'order';
    requestRender();
  },
});

/** 本職ごとの行の色。控えのタブと同じ3つに分ける（捕手は内野手に含む） */
export const tone = (p: Player): string => ({ P: 'tone-p', C: 'tone-if', IF: 'tone-if', OF: 'tone-of' })[posGroup(p.position)];

export const fullName = (p: Player): string => `${esc(p.name.family)} ${esc(p.name.given)}`;
/** 名前の横に小さく添える読みがな */
export const kanaHtml = (p: Player): string => (p.name.kana ? `<small class="kana">${esc(p.name.kana)}</small>` : '');

type Row = (typeof BAT_ROWS)[number];
/** 投手には投手能力も足す */
const rowsFor = (ps: Player[]): Row[] => [...(ps.some((p) => p.position === 'P') ? PITCH_ROWS : []), ...(ps.some((p) => p.position === 'C') ? [LEAD_ROW] : []), ...BAT_ROWS];

interface Picked {
  player: Player;
  /** 「3番」「控え」 */
  tag: string;
  /** 就いている（控えは、交代して就く）守備位置 */
  pos: Position;
}

const onePlayer = ({ player, tag, pos }: Picked, stamina?: number, jersey?: number): string =>
  playerPanel({ player, tag, pos, jersey, uniform: game().school.uniform, stats: ownStatRows(game(), player.id), stamina: player.position === 'P' || pos === 'P' ? stamina ?? staminaLeft(ownTired(game()), player) : undefined });

function twoPlayers(x: Picked, y: Picked): string {
  const fit = (q: Picked) => {
    const f = posFit(q.player, q.pos);
    return `<b style="color:${f.color}">${POS_JA[q.pos]} ${f.sym}</b>`;
  };
  const row = (l: string, label: string, r: string) => `<div>${l}</div><span>${label}</span><div>${r}</div>`;
  return `<div class="bd-vs">
      ${row(condIcon(x.player.condition, true), '調子', condIcon(y.player.condition, true))}
      ${rowsFor([x.player, y.player])
        .map(([k, v]) => row(v(x.player), k, v(y.player)))
        .join('')}
      ${row(fit(x), '守備', fit(y))}
    </div>`;
}

export interface LineupBoardOptions {
  /** タブの開き具合を覚えるための名前 */
  id: string;
  starters: { player: Player; pos: Position }[];
  bench: Player[];
  pick: LineupPick;
  /** 操作名（スタメンを押す・控えを押す・選択をやめる） */
  acts: { starter: string; bench: string; clear: string };
  /** スタメン2人を選んだときのボタン */
  swapButtons: string;
  /** 控えと交代するボタンの操作名 */
  subAct: string;
  /** 選んでいる2人がいないときに、右下に出すボタン */
  footer: string;
  /** ボタンの上に、いつも出しておくもの（対戦相手の名前など） */
  above?: string;
  /** 背番号。省くと出さない（背番号を決める前と、練習試合の前） */
  jersey?: (id: string) => number | undefined;
  /** だれも選んでいないときに、右の説明の下に出すもの */
  idle?: string;
  /** 投手の残り体力（%）。試合中は、いまの値を渡す */
  stamina?: (p: Player) => number;
}

/** 左にスタメン、中央に控え、右に選んだ選手の能力を並べる */
export function lineupBoard(o: LineupBoardOptions): string {
  const { a, b } = o.pick;
  const benchSel = o.bench.find((p) => p.id === o.pick.bench) ?? null;
  // 指名打者を使うと、打順に入らない投手が10行目に来る
  const no = (idx: number) => (idx > 8 ? '－' : idx + 1);
  const rows = o.starters.map(({ player, pos }, idx) => {
    const fit = posFit(player, pos);
    const badge = `<span class="bd-pos ${fit.cls}">${POS_JA[pos]}${fit.cls ? fit.sym : ''}</span>`;
    const name = `${jerseyTag(o.jersey?.(player.id))}<span class="bd-name">${fullName(player)}</span>`;
    return {
      pos,
      html: `<button class="bd-row ${tone(player)} ${a === idx ? 'sel-a' : b === idx ? 'sel-b' : ''}" data-act="${o.acts.starter}" data-idx="${idx}">
        ${view === 'pos' ? `${badge}${name}${condIcon(player.condition)}<span class="bd-no" title="打順">${no(idx)}</span>` : `<span class="bd-no">${no(idx)}</span>${name}${condIcon(player.condition)}${badge}`}
      </button>`,
    };
  });
  if (view === 'pos') rows.sort((x, y) => (POS_ALL.indexOf(x.pos) + 10) % 10 - (POS_ALL.indexOf(y.pos) + 10) % 10);
  const starters = rows.map((r) => r.html).join('');
  const viewBtn = (v: typeof view, label: string) =>
    `<button class="${view === v ? 'on' : ''}" aria-pressed="${view === v}" data-act="board-view" data-view="${v}">${label}</button>`;

  const benchPane = (key: string, label: string, groups: string[]) => {
    const list = o.bench.filter((p) => groups.includes(posGroup(p.position)));
    return {
      key,
      label,
      html: `<div class="bd-bench pane-scroll">${
        list
          .map(
            (p) => `<button class="bd-row ${tone(p)} ${benchSel === p ? (a === null ? 'sel-a' : 'sel-b') : ''}" data-act="${o.acts.bench}" data-id="${p.id}">
              ${jerseyTag(o.jersey?.(p.id))}<span class="bd-name">${fullName(p)}</span>${condIcon(p.condition)}<span class="bd-pos">${POS_JA[p.position]}</span>
            </button>`,
          )
          .join('') || '<div class="bd-none">控えはいません</div>'
      }</div>`,
    };
  };

  const slot = (idx: number): Picked => ({ ...o.starters[idx], tag: idx > 8 ? '投手' : `${idx + 1}番` });
  const first = a !== null ? slot(a) : null;
  const second: Picked | null =
    b !== null ? slot(b) : benchSel ? { player: benchSel, tag: '控え', pos: first ? first.pos : benchSel.position } : null;
  const cancel = `<button class="btn" data-act="${o.acts.clear}" aria-label="選択をやめる">✕</button>`;
  let info: string;
  let head = '<div class="bd-head">選手の能力</div>';
  let buttons = o.footer;
  if (first && second) {
    info = twoPlayers(first, second);
    head = `<div class="bd-head two"><span>${first.tag} ${jerseyTag(o.jersey?.(first.player.id))}${esc(first.player.name.family)}</span><span>${second.tag} ${jerseyTag(o.jersey?.(second.player.id))}${esc(second.player.name.family)}</span></div>`;
    buttons = `${b !== null ? o.swapButtons : `<button class="btn gold" data-act="${o.subAct}">🔄 この2人を交代する</button>`}${cancel}`;
  } else if (first || second) {
    info = onePlayer((first ?? second)!, o.stamina?.((first ?? second)!.player), o.jersey?.((first ?? second)!.player.id));
  } else {
    info = '<div class="bd-none">選手を押すと、ここに能力が出ます。<br>2人を選ぶと、能力を比べて入れ替えられます。<div class="bd-legend"><b>守備位置の色</b><span><i class="bd-pos fit-ok">○</i>守れる</span><span><i class="bd-pos fit-weak">△</i>苦手</span><span><i class="bd-pos fit-bad">×</i>守れない</span></div></div>' + (o.idle ?? '');
  }

  return `<div class="fit"><div class="board">
    <div class="bd-panel"><div class="tabset bd-view" aria-label="スタメンの並べ方">${viewBtn('order', '打順')}${viewBtn('pos', '守備位置')}</div><div class="bd-starters ${view === 'pos' ? 'by-pos' : ''} ${rows.length > 9 ? 'ten' : ''}">${starters}</div></div>
    <div class="bd-panel"><div class="bd-head">控え</div>${tabbed(`${o.id}-bench`, [
      benchPane('if', '内野', ['C', 'IF']),
      benchPane('of', '外野', ['OF']),
      benchPane('p', '投手', ['P']),
    ])}</div>
    <div class="bd-panel">${head}<div class="bd-info pane-scroll">${info}</div>${o.above ?? ''}<div class="bd-btns">${buttons}</div></div>
  </div></div>`;
}
