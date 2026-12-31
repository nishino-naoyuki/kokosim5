/**
 * 特性のパネルと、押したときの説明。選手の能力を見せる画面では、どこでもこれを使う。
 * プラスとマイナスは、色と、▲▼の印・枠線の形の両方で見分ける。左の1文字は、何に効く特性か（打・投・捕・走・体）。
 */
import './traitPanel.css';
import { canAdd, ROLE_LABEL, TRAIT_IDS, traitDef, traitsOf, type TraitId, type TraitRole } from '../core/traits';
import type { Player } from '../core/types';
import { registerActions } from './core';

const ROLE_MARK: Record<TraitRole, string> = { BAT: '打', PIT: '投', CAT: '捕', RUN: '走', LIFE: '体' };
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
  document.querySelector('.tc-back')?.remove();
}

/** 説明の窓。ほかの窓の上にも重ねて出せる */
function open(id: TraitId): void {
  close();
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

registerActions({
  'trait-open': (el) => open(el.dataset.id as TraitId),
  'trait-close': () => close(),
});
// Esc では、下の窓を残して、説明だけを閉じる
if (typeof document !== 'undefined') document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape' || !document.querySelector('.tc-back')) return;
  ev.stopImmediatePropagation();
  close();
}, true);
