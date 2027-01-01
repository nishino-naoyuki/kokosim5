/** 球場の編集。画面に出す球場名を変える。タイトルと☰のメニューから開く。寸法や外観は変わらない */
import { defaultStadiumLabel, isStadiumRenamed, renameStadium, STADIUM_NAME_MAX, stadiumLabel } from '../../core/stadiumNames';
import { getAllStadiumCatalog, type StadiumCatalogEntry } from '../../render/stadium';
import { tourPrefecture } from '../../render/stadiumTour';
import { closeModal, go, registerActions, requestRender, toast, type ScreenId } from '../core';
import { esc } from '../format';

const NATIONAL_TEAM = '日本代表の試合';
const areaOf = (e: StadiumCatalogEntry): string => (e.spec.kind === 'MLB' || e.spec.kind === 'FUTURE' ? NATIONAL_TEAM : tourPrefecture(e));

let all: StadiumCatalogEntry[] | null = null;
/** 公式戦と代表戦の球場。2つの役で並ぶ球場は1つにまとめる */
function stadiums(): StadiumCatalogEntry[] {
  return (all ??= [...new Map(getAllStadiumCatalog().filter((e) => e.category !== '練習・レア').map((e) => [e.spec.name, e])).values()]);
}

let area = '全国大会';
let query = '';
let picked: string | null = null;
let onlyEdited = false;
/** 入力の途中の名前。描き直しても消さない */
let draft: string | null = null;
let from: ScreenId = 'title';

function list(): StadiumCatalogEntry[] {
  const q = query.trim();
  // 言葉で探すときは、都道府県をまたぐ
  return stadiums().filter((e) => (onlyEdited ? isStadiumRenamed(e.spec.name) : q !== '' || areaOf(e) === area)
    && (!q || stadiumLabel(e.spec.name).includes(q) || defaultStadiumLabel(e.spec.name).includes(q)));
}

function rows(): string {
  const hit = list();
  if (!hit.length) return `<div class="bd-none">${onlyEdited ? '名前を変えた球場は、まだありません' : '当てはまる球場がありません'}</div>`;
  return hit.map((e) => `<button class="bd-row su-row st-row ${e.spec.name === picked ? 'sel-a' : ''}" data-act="st-pick" data-i="${stadiums().indexOf(e)}"><span class="tr-who"><b>${esc(stadiumLabel(e.spec.name))}</b><span>${esc(areaOf(e))}${isStadiumRenamed(e.spec.name) ? '・✏️変更あり' : ''}</span></span></button>`).join('');
}

function detail(): string {
  const e = stadiums().find((x) => x.spec.name === picked);
  if (!e) return '<div class="bd-panel"><div class="su-empty pane-scroll cf-empty"><b>左の一覧から、名前を変える球場を選んでください</b><span>画面とスコアボードの球場名が変わります。広さや見た目、試合の結果は変わりません。</span><span>球場名はすべて架空のものです。実在する球場・企業・団体とは関係ありません。</span></div></div>';
  const { name, foulLine, center, fenceHeight } = e.spec;
  const edited = isStadiumRenamed(name);
  return `<div class="bd-panel"><div class="bd-head">${esc(stadiumLabel(name))}（${esc(areaOf(e))}）</div>
    <div class="se-form"><div class="se-name"><label for="st-name">球場名</label><input id="st-name" type="text" maxlength="${STADIUM_NAME_MAX}" value="${esc(draft ?? stadiumLabel(name))}"><button class="btn gold" data-act="st-save">変更</button></div>
      <div class="se-now"><div>${edited ? `はじめの名前：${esc(defaultStadiumLabel(name))}<br>` : ''}両翼 ${foulLine}m・中堅 ${center}m・フェンス ${fenceHeight}m</div></div>
      ${edited ? '<div class="se-sub"><button class="btn" data-act="st-reset">↺ はじめの名前に戻す</button></div>' : ''}</div></div>`;
}

export function renderStadiums(): string {
  const areas = [...new Set(stadiums().map(areaOf))].map((a) => `<option ${a === area ? 'selected' : ''}>${esc(a)}</option>`).join('');
  return `<header class="cer-head su-head"><b>🏟️ 球場の編集</b><span class="su-steps">球場名</span></header>
    <div class="cer-body su-body"><div class="board su-board"><div class="bd-panel"><div class="bd-bench pane-scroll su-scroll">
      <div class="su-tools"><select id="st-area" aria-label="都道府県" ${onlyEdited ? 'disabled' : ''}>${areas}</select><input id="st-q" type="search" aria-label="球場名で探す" placeholder="🔍 球場名" value="${esc(query)}"><button class="btn flip ${onlyEdited ? 'on' : ''}" data-act="st-only" aria-pressed="${onlyEdited}">変更済み</button></div>
      <div class="su-rows st-rows" id="st-list" style="margin-top:5px">${rows()}</div></div></div>${detail()}</div></div>
    <footer class="cer-foot"><button class="btn" data-act="st-close">◀ 戻る</button><span>変更は、この端末のすべてのゲームに使われます</span></footer>`;
}

function pick(name: string | null): void {
  picked = name;
  draft = null;
  requestRender();
}

function save(label: string | undefined, done: string): void {
  const kept = renameStadium(picked!, label);
  draft = null;
  toast(kept ? done : 'この端末に保存できませんでした。閉じると元に戻ります');
  requestRender();
}

function saveName(): void {
  if (!picked) return;
  const name = (draft ?? stadiumLabel(picked)).trim();
  if (!name) return toast('球場名を入れてください');
  if (name === stadiumLabel(picked)) {
    draft = null;
    return toast('球場名は変わっていません');
  }
  save(name, `球場名を「${name}」にしました`);
}

export function bindStadiums(root: HTMLElement): void {
  root.querySelector<HTMLSelectElement>('#st-area')?.addEventListener('change', (e) => {
    area = (e.target as HTMLSelectElement).value;
    query = '';
    pick(null);
  });
  root.querySelector<HTMLInputElement>('#st-q')?.addEventListener('input', (e) => {
    query = (e.target as HTMLInputElement).value;
    root.querySelector('#st-list')!.innerHTML = rows();
  });
  const name = root.querySelector<HTMLInputElement>('#st-name');
  name?.addEventListener('input', () => { draft = name.value; });
  name?.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) saveName(); });
}

registerActions({
  'open-stadiums': () => {
    from = (location.hash.slice(2) as ScreenId) || 'title';
    closeModal();
    draft = null;
    go('stadiums');
  },
  'st-close': () => go(from === 'stadiums' ? 'title' : from),
  'st-pick': (el) => pick(stadiums()[Number(el.dataset.i)].spec.name),
  'st-only': () => { onlyEdited = !onlyEdited; pick(null); },
  'st-save': saveName,
  'st-reset': () => { if (picked) save(undefined, 'はじめの名前に戻しました'); },
});
