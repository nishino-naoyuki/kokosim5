/**
 * 特性のパネルと、押したときの説明。選手の能力を見せる画面では、どこでもこれを使う。
 * プラスとマイナスは、色と、▲▼の印・枠線の形の両方で見分ける。左の1文字は、何に効く特性か（打・投・捕・走・体）。
 */
import './traitPanel.css';
import { canAdd, ROLE_LABEL, TRAIT_IDS, traitDef, traitsOf, type TraitId, type TraitRole } from '../core/traits';
import type { Player } from '../core/types';
import { registerActions } from './core';

const ROLE_MARK: Record<TraitRole, string> = { BAT: '打', PIT: '投', CAT: '捕', RUN: '走', TEAM: '輪', LIFE: '体' };
const isMonster = (id: TraitId): boolean => id === 'MONSTER_P' || id === 'MONSTER_B';

const inner = (id: TraitId): string => {
  const t = traitDef(id);
  return `<i class="tc-roles">${t.roles.map((r) => `<i class="tc-${r}">${ROLE_MARK[r]}</i>`).join('')}</i><b>${t.name}</b><u>${t.tone === 'PLUS' ? '▲' : '▼'}</u>`;
};
const look = (id: TraitId): string => `tc ${isMonster(id) ? 'rare' : traitDef(id).tone === 'PLUS' ? 'plus' : 'minus'}`;
const say = (id: TraitId): string => `${traitDef(id).name}（${traitDef(id).tone === 'PLUS' ? 'プラス' : 'マイナス'}の特性・${traitDef(id).roles.map((r) => ROLE_LABEL[r]).join('と')}）`;

/** 押すと説明が出るパネル */
export const traitChip = (id: TraitId): string => `<button type="button" class="${look(id)}" data-act="trait-open" data-id="${id}" aria-label="${say(id)}の説明">${inner(id)}</button>`;

/** その選手の特性。無ければ none の文 */
export const traitPanel = (p: Pick<Player, 'traits'>, none = '特になし'): string => {
  const ids = traitsOf(p);
  return `<div class="tc-list">${ids.length ? ids.map(traitChip).join('') : `<span class="tc-none">${none}</span>`}</div>`;
};

/** 押せない小さな印。選手の行やカード（それ自体がボタンのもの）の中に使う */
export const traitMarks = (p: Pick<Player, 'traits'>): string => traitsOf(p).map((id) => `<span class="${look(id)} mini" title="${say(id)}">${inner(id)}</span>`).join('');

function close(): void {
  // 一覧の上に説明が重なっているときは、説明だけを閉じる
  (document.querySelector('.tc-back:not(.tc-book)') ?? document.querySelector('.tc-back'))?.remove();
}

/** 説明の窓。ほかの窓の上にも重ねて出せる */
function open(id: TraitId): void {
  document.querySelector('.tc-back:not(.tc-book)')?.remove();
  const t = traitDef(id);
  const foe = TRAIT_IDS.find((x) => !canAdd([id], x) && x !== id);
  const el = document.createElement('div');
  el.className = 'tc-back';
  el.dataset.act = 'trait-close';
  el.innerHTML = `<div class="tc-pop ${t.tone === 'PLUS' ? 'plus' : 'minus'}" role="dialog" aria-label="${say(id)}">
    <div class="tc-top"><span class="${look(id)} big">${inner(id)}</span><em>${t.tone === 'PLUS' ? 'プラスの特性' : 'マイナスの特性'}</em></div>
    <dl><dt>効く人</dt><dd>${t.roles.map((r) => ROLE_LABEL[r]).join('・')}</dd><dt>いつ</dt><dd>${t.when}</dd><dt>効果</dt><dd>${t.what}</dd>${foe ? `<dt>反対</dt><dd>${traitDef(foe).name}</dd>` : ''}</dl>
    <button type="button" class="tc-x" data-act="trait-close">閉じる</button></div>`;
  (document.getElementById('viewport-stage') ?? document.body).appendChild(el);
  el.querySelector<HTMLElement>('.tc-x')!.focus({ preventScroll: true });
}

const BOOK_ROLES: readonly TraitRole[] = ['BAT', 'PIT', 'CAT', 'RUN', 'TEAM', 'LIFE'];
let bookRole: TraitRole = 'BAT';
function bookBody(): string {
  const ids = TRAIT_IDS.filter((id) => traitDef(id).roles.includes(bookRole));
  const group = (tone: 'PLUS' | 'MINUS', label: string): string => {
    const list = ids.filter((id) => traitDef(id).tone === tone);
    return list.length ? `<h3>${label} <small>${list.length}個</small></h3><div class="tc-list">${list.map(traitChip).join('')}</div>` : '';
  };
  return `<div class="tc-tabs" role="tablist">${BOOK_ROLES.map((r) => `<button type="button" role="tab" aria-selected="${r === bookRole}" class="${r === bookRole ? 'on' : ''}" data-act="trait-book-tab" data-v="${r}"><i class="tc-roles"><i class="tc-${r}">${ROLE_MARK[r]}</i></i>${r === 'LIFE' ? '体' : ROLE_LABEL[r]}</button>`).join('')}</div>
    <div class="tc-page">${group('PLUS', 'プラスの特性')}${group('MINUS', 'マイナスの特性')}</div>`;
}
/** 全部の特性の一覧。押すと説明が重なって開く */
function openBook(): void {
  document.querySelectorAll('.tc-back').forEach((e) => e.remove());
  const el = document.createElement('div');
  el.className = 'tc-back tc-book';
  el.dataset.act = 'trait-close';
  el.innerHTML = `<div class="tc-sheet" role="dialog" aria-label="特性の一覧"><div class="tc-bar"><b>特性の一覧</b><span>全${TRAIT_IDS.length}個。押すと説明が出ます</span><button type="button" class="tc-x" data-act="trait-close">✕ 閉じる</button></div><div class="tc-body">${bookBody()}</div></div>`;
  (document.getElementById('viewport-stage') ?? document.body).appendChild(el);
}

registerActions({
  'trait-book': () => openBook(),
  'trait-book-tab': (el) => {
    bookRole = el.dataset.v as TraitRole;
    document.querySelector('.tc-book .tc-body')!.innerHTML = bookBody();
  },
  'trait-open': (el) => open(el.dataset.id as TraitId),
  'trait-close': (el, ev) => {
    // 背景として押されたのは、窓の外を押したときだけ
    if (el.classList.contains('tc-book') && ev.target !== el) return;
    close();
  },
});
// Esc では、下の窓を残して、説明だけを閉じる
if (typeof document !== 'undefined') document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape' || !document.querySelector('.tc-back')) return;
  ev.stopImmediatePropagation();
  close();
}, true);
