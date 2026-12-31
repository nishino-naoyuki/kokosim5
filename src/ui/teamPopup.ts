import type { Player, Position, UniformDesign } from '../core/types';
import type { StatRow } from '../game/playerStats';
import { condIcon } from './condIcon';
import { openModal, registerActions, schoolFull } from './core';
import { faceImg } from './faceImg';
import { backNo, esc, POS_JA } from './format';
import { playerPanel } from './playerPanel';
import { uniformMini } from './uniformSvg';

/** 学校名を押すと出る、その学校の選手の一覧と、選んだ選手の顔・能力・成績 */
export interface TeamPopup {
  name: string;
  prefecture: string;
  uniform: UniformDesign;
  /** 打順どおりのスタメン（試合中は、いま出ている9人）。指名打者を使うチームは、10人目が投手 */
  lineup: { player: Player; pos: Position }[];
  /** 打順に入っていない、いまの投手 */
  bench: Player[];
  /** ベンチに退いた選手 */
  left?: Player[];
  jersey: (id: string) => number | undefined;
  stats: (p: Player) => StatRow[];
  /** 成績の説明（どの大会の分か、なければその理由） */
  statNote?: (p: Player) => string;
  /** 投手の残り体力（%）。試合に関係のない所から開いたときは、出さない */
  stamina?: (p: Player) => number;
  /** 高校の詳細から開いたとき、戻る学校のID */
  back?: string;
  /** 今日の成績。試合中だけ */
  today?: (p: Player) => string;
}

const counted = new Set<string>();
/**
 * 相手校の成績を集計してから開く。よその県や全国大会の試合を初めて計算するときは2秒ほどかかるので、その間は集計中と出す。
 * 同じ日に一度開いた学校（key）は、控えがあるのですぐに開く
 */
export function afterCounting(key: string, show: () => void): void {
  if (counted.has(key)) return show();
  openModal('<div class="modal-back"><div class="modal tp-wait"><p>成績を集計しています…</p></div></div>');
  setTimeout(() => {
    // 待つ間に閉じられたり、別の画面が開いたりしていたら、出さない
    if (!document.querySelector('.tp-wait')) return;
    counted.add(key);
    show();
  }, 40);
}

let open: TeamPopup | null = null;
let picked = '';

export function openTeamPopup(t: TeamPopup, id = ''): void {
  open = t;
  picked = id || t.lineup[0].player.id;
  draw();
}

function draw(): void {
  const t = open!;
  const at = t.lineup.findIndex((l) => l.player.id === picked);
  const all = [...t.lineup.map((l) => l.player), ...t.bench, ...(t.left ?? [])];
  const p = all.find((x) => x.id === picked) ?? all[0];
  const no = (x: Player) => t.jersey(x.id);
  const row = (x: Player, tag: string, pos: string) => `<button class="tp-row ${x === p ? 'on' : ''}" data-act="team-pick" data-id="${x.id}">
      <i>${tag}</i><em>${pos}</em>${faceImg(x, { size: 30, uniform: t.uniform })}${backNo(no(x))}<b>${esc(x.name.family)} ${esc(x.name.given)}</b>${condIcon(x.condition)}</button>`;
  const pos = at < 0 ? p.position : t.lineup[at].pos;
  const role = at > 8 ? '投手' : at >= 0 ? `${at + 1}番` : t.left?.includes(p) ? '退いた選手' : '控え';
  const list = document.querySelector('.tp-list')?.scrollTop ?? 0;
  openModal(`<div class="modal-back" data-act="close-modal-bg"><div class="team-pop">
    <div class="tp-head">${uniformMini(t.uniform, 34)}<b>${esc(schoolFull(t.name))}</b><span>${esc(t.prefecture)}</span>${t.back ? `<button data-act="open-school" data-id="${esc(t.back)}">◀ 高校の詳細</button>` : ''}<button data-act="close-modal" aria-label="閉じる">✕ 閉じる</button></div>
    <div class="tp-body">
      <div class="tp-list pane-scroll"><h4>${t.today ? 'いま出ている選手' : 'スタメン'}</h4>${t.lineup.map((l, i) => row(l.player, i > 8 ? '－' : String(i + 1), POS_JA[l.pos])).join('')}
        <h4>控え</h4>${t.bench.map((x) => row(x, '', POS_JA[x.position])).join('') || '<p>なし</p>'}
        ${t.left?.length ? `<h4>退いた選手</h4>${t.left.map((x) => row(x, '', POS_JA[x.position])).join('')}` : ''}</div>
      <div class="tp-info pane-scroll bd-info">${playerPanel({
        player: p, tag: role, jersey: no(p), pos, uniform: t.uniform, stats: t.stats(p), statNote: t.statNote?.(p),
        stamina: t.stamina && (p.position === 'P' || pos === 'P') ? t.stamina(p) : undefined, today: t.today?.(p),
      })}</div>
    </div></div></div>`);
  const el = document.querySelector('.tp-list');
  if (el) el.scrollTop = list;
}

registerActions({
  'team-pick': (el) => {
    picked = el.dataset.id!;
    draw();
  },
});
