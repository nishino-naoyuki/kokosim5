/** 学校の編集。全国の学校（自校も）の校名とユニフォームを直す。タイトル・メイン・就任の画面から開く */
import { gameName, swapHead } from '../../core/schoolNames';
import { isNameEdited, SCHOOL_NAME_MAX, schoolEditOf, setSchoolEdit } from '../../core/schoolEdits';
import { findSchool, originalOf, PREFECTURES, REGION_BLOCKS, schoolsOf, type SchoolEntry } from '../../core/schools';
import type { UniformDesign } from '../../core/types';
import { renameInHistory } from '../../game/history';
import { game, hasGame, touch } from '../../game/state';
import { closeModal, go, registerActions, requestRender, schoolFull, rowName, schoolName, toast, type ScreenId } from '../core';
import { formatFacts } from '../cupFormatText';
import { esc } from '../format';
import { openSchoolPopup } from '../schoolPopup';
import { uniformEditor } from '../uniformEditor';
import { uniformFlat, uniformMini } from '../uniformSvg';

let pref = '';
let query = '';
let picked: string | null = null;
let onlyEdited = false;
/** 入力の途中の校名。描き直しても消さない */
let nameDraft: string | null = null;
/** 直している途中のユニフォーム。null なら一覧 */
let draft: UniformDesign | null = null;
let from: ScreenId = 'title';
/** 高校の詳細から来たとき、戻って開き直す学校 */
let backTo: string | null = null;

/** 自分で作った高校は、学校データにはなく、セーブデータの中にだけある */
const own = (): SchoolEntry | null => (hasGame() ? game().school : null);
const isOwn = (id: string): boolean => own()?.id === id;
const entryOf = (id: string | null): SchoolEntry | null => (!id ? null : isOwn(id) ? own() : findSchool(id) ?? null);
const isEdited = (id: string): boolean => schoolEditOf(id) !== undefined;

function list(): SchoolEntry[] {
  const q = query.trim();
  const mine = own();
  const hit = (s: SchoolEntry) => !q || [s.name, swapHead(s.name), originalOf(s).name, swapHead(originalOf(s).name)].some((n) => n.includes(q)) || originalOf(s).name === gameName(q);
  const all = (onlyEdited ? PREFECTURES.flatMap((p) => schoolsOf(p.name)).filter((s) => isEdited(s.id)) : schoolsOf(pref))
    .filter((s) => s.id !== mine?.id && hit(s))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'ja'));
  return mine && !onlyEdited ? [mine, ...all] : all;
}

function rows(): string {
  const all = list();
  if (!all.length) return `<div class="bd-none">${onlyEdited ? '直した学校は、まだありません' : '当てはまる学校がありません'}</div>`;
  return all.map((s) => `<button class="bd-row su-row ${s.isPublic ? 'pub' : ''} ${s.id === picked ? 'sel-a' : ''}" data-act="se-pick" data-id="${esc(s.id)}">${uniformMini(s.uniform, 28)}<span class="tr-who">${rowName(s.name)}<span>${isOwn(s.id) ? '★自校・' : ''}${esc(s.prefecture)}${isEdited(s.id) ? '・✏️変更あり' : ''}</span></span></button>`).join('');
}

function detail(): string {
  const s = entryOf(picked);
  if (!s) return `<div class="bd-panel"><div class="su-empty pane-scroll cf-empty"><b>左の一覧から、直す学校を選んでください</b><span>校名とユニフォームを変えられます。強さや対戦の組み合わせは変わりません。</span>${onlyEdited ? '' : formatFacts(pref)}</div></div>`;
  const base = originalOf(s);
  return `<div class="bd-panel"><div class="bd-head">${esc(schoolFull(s.name))}（${esc(s.prefecture)}）</div>
    <div class="se-form"><div class="se-name"><label for="se-name">校名</label><input id="se-name" type="text" maxlength="${SCHOOL_NAME_MAX}" value="${esc(nameDraft ?? schoolName(s.name))}"><span>高校</span><button class="btn gold" data-act="se-save-name">変更</button></div>
      <div class="se-now">${uniformFlat(s.uniform)}<div>${isNameEdited(s.id) ? `元の校名：${esc(schoolName(base.name))}<br>` : ''}${schoolEditOf(s.id)?.uniform ? 'ユニフォームを変更しています' : s.basis === 'CUSTOM' ? '自分で作った高校です' : s.uniformKnown ? '実際の配色をもとにしています' : '資料が見つからず、配色は推定です'}</div></div>
      <button class="btn primary" data-act="se-uniform">👕 ユニフォームを変える ▶</button>
      ${isEdited(s.id) ? '<div class="se-sub"><button class="btn" data-act="se-reset">↺ 校名とユニフォームを元に戻す</button></div>' : ''}</div></div>`;
}

export function renderSchools(): string {
  pref ||= own()?.prefecture ?? '福岡県';
  const s = entryOf(picked);
  if (!s) draft = null;
  const head = `<header class="cer-head su-head"><b>✏️ 学校の編集</b><span class="su-steps">${draft && s ? `${esc(schoolFull(s.name))}のユニフォーム` : '校名とユニフォーム'}</span></header>`;
  if (draft && s) {
    return `${head}<div class="cer-body su-body">${uniformEditor(draft, (u) => { draft = u; })}</div>
      <footer class="cer-foot"><button class="btn" data-act="se-cancel">◀ 変えずに戻る</button><span></span>${s.basis === 'CUSTOM' ? '' : '<button class="btn" data-act="se-original">↺ 元のユニフォーム</button>'}<button class="btn gold" data-act="se-save-uniform">✔ このユニフォームにする</button></footer>`;
  }
  const prefs = REGION_BLOCKS.map((b) => `<optgroup label="${b}">${PREFECTURES.filter((p) => p.block === b).map((p) => `<option value="${p.name}" ${p.name === pref ? 'selected' : ''}>${p.name}</option>`).join('')}</optgroup>`).join('');
  return `${head}<div class="cer-body su-body"><div class="board su-board"><div class="bd-panel"><div class="bd-bench pane-scroll su-scroll">
      <div class="su-tools"><select id="se-pref" aria-label="都道府県" ${onlyEdited ? 'disabled' : ''}>${prefs}</select><input id="se-q" type="search" aria-label="校名で探す" placeholder="🔍 校名" value="${esc(query)}"><button class="btn flip ${onlyEdited ? 'on' : ''}" data-act="se-only" aria-pressed="${onlyEdited}">変更済み</button></div>
      <div class="su-rows" id="se-list" style="margin-top:5px">${rows()}</div></div></div>${detail()}</div></div>
    <footer class="cer-foot"><button class="btn" data-act="se-close">◀ 戻る</button><span>変更は、この端末のすべてのゲームに使われます</span></footer>`;
}

export function bindSchools(root: HTMLElement): void {
  root.querySelector<HTMLSelectElement>('#se-pref')?.addEventListener('change', (e) => {
    pref = (e.target as HTMLSelectElement).value;
    pick(null);
  });
  root.querySelector<HTMLInputElement>('#se-q')?.addEventListener('input', (e) => {
    query = (e.target as HTMLInputElement).value;
    root.querySelector('#se-list')!.innerHTML = rows();
  });
  const name = root.querySelector<HTMLInputElement>('#se-name');
  name?.addEventListener('input', () => { nameDraft = name.value; });
  name?.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) saveName(); });
}

function pick(id: string | null): void {
  picked = id;
  nameDraft = null;
  draft = null;
  requestRender();
}

/** 学校データと、続けているゲームの両方に書く。change に入れた項目だけを変える（undefined は元に戻す） */
function save(s: SchoolEntry, change: { name?: string; uniform?: UniformDesign }, done: string): void {
  const before = s.name;
  let kept = true;
  if (s.basis === 'CUSTOM') {
    if (change.name) s.name = change.name;
    if (change.uniform) s.uniform = change.uniform;
  } else {
    kept = setSchoolEdit(s.id, change);
    const now = findSchool(s.id);
    if (now && isOwn(s.id)) {
      if ('name' in change) s.name = now.name;
      if ('uniform' in change) s.uniform = { ...now.uniform };
    }
  }
  const after = entryOf(s.id)!.name;
  if (hasGame()) {
    if (after !== before) renameInHistory(game(), s.prefecture, before, after);
    touch();
  }
  nameDraft = null;
  toast(kept ? done : 'この端末に保存できませんでした。閉じると元に戻ります');
  requestRender();
}

function saveName(): void {
  const s = entryOf(picked);
  if (!s) return;
  const name = (nameDraft ?? schoolName(s.name)).trim().replace(/(高等学校|高校)$/, '');
  if (!name) return toast('校名を入れてください');
  if (name === schoolName(s.name)) {
    nameDraft = null;
    return toast('校名は変わっていません');
  }
  // 元の校名を打ち直したら、変更なしに戻す（「反転」中は、見えている元の名前で比べる）
  save(s, { name: s.basis !== 'CUSTOM' && name === schoolName(originalOf(s).name) ? undefined : name }, `校名を「${name}」にしました`);
}

registerActions({
  'open-schools': (el) => {
    from = (location.hash.slice(2) as ScreenId) || 'title';
    const id = el.dataset.id;
    // 就任の前は、高校の詳細を開けない
    backTo = id && from !== 'setup' ? id : null;
    picked = id ?? (from === 'main' ? own()?.id ?? null : null);
    const s = id ? entryOf(id) : null;
    if (s) {
      pref = s.prefecture;
      query = '';
      onlyEdited = false;
    }
    closeModal();
    nameDraft = draft = null;
    go('schools');
  },
  'se-close': () => {
    go(from === 'schools' ? 'title' : from);
    const id = backTo;
    backTo = null;
    // 元の画面を描いたあとで開く
    if (id) setTimeout(() => openSchoolPopup(id), 60);
  },
  'se-pick': (el) => pick(el.dataset.id!),
  'se-only': () => { onlyEdited = !onlyEdited; pick(null); },
  'se-save-name': saveName,
  'se-uniform': () => {
    const s = entryOf(picked);
    if (!s) return;
    draft = { ...s.uniform };
    requestRender();
  },
  'se-cancel': () => { draft = null; requestRender(); },
  'se-original': () => {
    const s = entryOf(picked);
    if (!s) return;
    draft = { ...originalOf(s).uniform };
    requestRender();
  },
  'se-save-uniform': () => {
    const s = entryOf(picked);
    if (!s || !draft) return;
    const same = s.basis !== 'CUSTOM' && JSON.stringify(draft) === JSON.stringify(originalOf(s).uniform);
    const uniform = same ? undefined : draft;
    draft = null;
    save(s, { uniform }, 'ユニフォームを変えました');
  },
  'se-reset': () => {
    const s = entryOf(picked);
    if (s) save(s, { name: undefined, uniform: undefined }, '元の校名とユニフォームに戻しました');
  },
});
