import { areasOf, createCustomSchool, DEFAULT_NEW_UNIFORM, DIFFICULTIES, PREFECTURES, REGION_BLOCKS, prefectureInfo, schoolsOf, type Difficulty, type SchoolEntry } from '../../core/schools';
import { gameName, isNameFlipped, swapHead } from '../../core/schoolNames';
import { POWER_LABELS, powerTotal, type SchoolPowers } from '../../core/schoolPower';
import type { UniformDesign } from '../../core/types';
import { cupNumber } from '../../game/qualifier';
import { createNewGame, FRESHMEN_YEAR_START, hasSave, loadSave, monsterNews, newWorldSeed, setGame, startingFunds } from '../../game/state';
import { seasonStrength, startOf, type Strength } from '../../game/strength';
import { actions, go, registerActions, requestRender, toast, schoolFull, rowName, schoolName, managerGreeting, showEvent } from '../core';
import { formatFacts } from '../cupFormatText';
import { esc, yen } from '../format';
import { autoNumberColor, uniformEditor } from '../uniformEditor';
import { uniformFigureSvg, uniformMini } from '../uniformSvg';

type Mode = 'REAL' | 'NEW';
type SortKey = 'RANK' | 'NAME' | 'AREA';

interface Draft {
  /** 始めるゲームの種。先に決めておくので、ここで見せる戦力が、そのまま始めたときの戦力になる */
  worldSeed: string;
  step: 1 | 2;
  mode: Mode;
  pref: string;
  query: string;
  /** 一覧の並べ方。back なら逆順（ランクは弱い順） */
  sort: SortKey;
  back: boolean;
  selectedId: string | null;
  newName: string;
  newPref: string;
  /** 県内の地区 */
  newArea: string;
  newPublic: boolean;
  difficulty: Difficulty;
  /** 自分で割り振った戦力 */
  powers: SchoolPowers;
  uniform: UniformDesign;
}

function freshDraft(): Draft {
  return {
    worldSeed: newWorldSeed(), step: 1, mode: 'REAL', pref: '福岡県', query: '', sort: 'RANK', back: false, selectedId: null,
    newName: '青雲', newPref: '福岡県', newArea: areasOf('福岡県')[0], newPublic: false, difficulty: 'NORMAL', powers: { ...DIFFICULTIES.NORMAL.powers },
    uniform: { ...DEFAULT_NEW_UNIFORM },
  };
}

let d: Draft = freshDraft();

/** 新規高校の都道府県を変える。地区は、その県の1つ目にする */
function setNewPref(pref: string): void {
  Object.assign(d, { newPref: pref, newArea: areasOf(pref)[0] });
}

/** 作っている途中の高校 */
const draftSchool = (): SchoolEntry => createCustomSchool(d.newName.trim(), d.newPref, d.newPublic, d.uniform, d.newArea, d.difficulty, d.powers);
/** まだ割り振っていないポイント */
const pointsLeft = (): number => powerTotal(DIFFICULTIES[d.difficulty].powers) - powerTotal(d.powers);
/** 就任するときの部員数 */
const membersOf = (s: SchoolEntry): string => (s.difficulty && DIFFICULTIES[s.difficulty].freshmenOnly ? '10名（1年生だけ）' : '30名（各学年10名）');
const pickedSchool = (): SchoolEntry | null => schoolsOf(d.pref).find((s) => s.id === d.selectedId) ?? null;
/** これから就任する高校。まだ選んでいなければ null */
const currentSchool = (): SchoolEntry | null => (d.mode === 'NEW' ? draftSchool() : pickedSchool());

/** 就任するときの部員から求めた強さ */
const strengthNow = (s: SchoolEntry): Strength => s.difficulty ? startOf(d.worldSeed, s, FRESHMEN_YEAR_START).strength : seasonStrength(d.worldSeed, s, { schoolYear: FRESHMEN_YEAR_START, term: 'SUMMER' });

function visibleSchools(): SchoolEntry[] {
  const q = d.query.trim();
  const byName = (a: SchoolEntry, b: SchoolEntry) => schoolName(a.name).localeCompare(schoolName(b.name), 'ja');
  const byRank = (a: SchoolEntry, b: SchoolEntry) => strengthNow(b).total - strengthNow(a).total;
  const areas = areasOf(d.pref);
  const dir = d.back ? -1 : 1;
  const order: Record<SortKey, (a: SchoolEntry, b: SchoolEntry) => number> = {
    RANK: (a, b) => byRank(a, b) * dir || byName(a, b),
    NAME: (a, b) => byName(a, b) * dir,
    // 同じ地区の中は強い順。地区の分からない学校は、いつも最後
    AREA: (a, b) => Number(!a.area) - Number(!b.area) || (areas.indexOf(a.area ?? '') - areas.indexOf(b.area ?? '')) * dir || byRank(a, b) || byName(a, b),
  };
  return schoolsOf(d.pref)
    // 実際の校名で入れても見つかるように、反転した名前でも探す
    .filter((s) => (q ? s.name.includes(q) || swapHead(s.name).includes(q) || s.name === gameName(q) : true))
    .sort(order[d.sort]);
}

function schoolRows(): string {
  const list = visibleSchools();
  if (!list.length) return '<div class="bd-none">当てはまる学校がありません</div>';
  return list
    .map((s) => `<button class="bd-row su-row ${s.isPublic ? 'pub' : ''} ${s.id === d.selectedId ? 'sel-a' : ''}" data-act="pick-school" data-id="${s.id}">
      <span class="su-rk rk-${strengthNow(s).rank}">${strengthNow(s).rank}</span>${uniformMini(s.uniform, 28)}<span class="tr-who">${rowName(s.name)}<span>総合${strengthNow(s).total}${s.area ? `・${esc(s.area)}` : ''}</span></span></button>`)
    .join('');
}

function prefSelect(cur: string): string {
  return `<select aria-label="都道府県" data-su="pref">${REGION_BLOCKS.map((b) => `<optgroup label="${b}">${PREFECTURES.filter((p) => p.block === b)
    .map((p) => `<option value="${p.name}" ${p.name === cur ? 'selected' : ''}>${p.name}</option>`).join('')}</optgroup>`).join('')}</select>`;
}

/** 1〜20の戦力を、20個の目盛りで見せる */
const powerBar = (label: string, v: number): string => `<div class="pw"><span>${label}</span><i>${Array.from({ length: 20 }, (_, i) => `<u class="${i < v ? 'on' : ''}"></u>`).join('')}</i><b>${v}</b></div>`;

/** 帽子の選手と、ヘルメットの選手の見本 */
const MODELS = { CAP: { faceSeed: 'uniform-model-7', personality: 'MOODMAKER' }, HELMET: { faceSeed: 'uniform-model-9' } } as const;
const figure = (headwear: 'CAP' | 'HELMET', name: string, bust = false): string =>
  uniformFigureSvg({ ...d.uniform, numberColor: autoNumberColor(d.uniform) }, { mark: schoolName(name).slice(0, 4), headwear, face: MODELS[headwear], crop: bust ? 'BUST' : 'FULL', stage: false });

/** 右側のチームプレビュー。選んだ（作っている）高校のユニフォームの選手と、強さを見せる */
function preview(): string {
  const s = currentSchool();
  if (!s) {
    const info = prefectureInfo(d.pref);
    return `<div class="bd-panel su-prev"><div class="bd-head">チームプレビュー</div>
      <div class="su-empty pane-scroll cf-empty"><b>左の一覧から、率いる高校を選んでください</b><span>${info.name}は${schoolsOf(info.name).length}校</span>${formatFacts(info.name)}</div></div>`;
  }
  const now = strengthNow(s);
  const custom = d.mode === 'NEW';
  return `<div class="bd-panel su-prev"><div class="bd-head">${s.name ? esc(schoolFull(s.name)) : '（学校名を入れてください）'}（${s.isPublic ? '公立' : '私立'}・${esc(s.prefecture)}${s.area ? ` ${esc(s.area)}` : ''}）</div>
    <div class="su-prev-body"><div class="su-bust">${figure('CAP', s.name, true)}</div>
      <div class="su-info pane-scroll">
        <div class="su-rank"><b class="su-crest rk-${now.rank}">${now.rank}</b><span>ランク${now.rank}${s.difficulty ? `（${DIFFICULTIES[s.difficulty].label}）` : ''}<br>総合 <b>${now.total}</b>/80</span></div>
        ${POWER_LABELS.map(([k, l]) => powerBar(l, now.powers[k])).join('')}
        <dl class="su-dl"><dt>安定度</dt><dd class="st5">${'★'.repeat(s.steadiness)}<i>${'★'.repeat(5 - s.steadiness)}</i></dd>
          <dt>部費</dt><dd>${yen(startingFunds(s))}</dd><dt>部員</dt><dd>${membersOf(s)}</dd>
          <dt>大会</dt><dd>第${cupNumber(FRESHMEN_YEAR_START)}回 ${esc(['北海道', '東京都'].includes(s.prefecture) ? s.district : s.prefecture)}夏季大会</dd></dl>
        ${s.note ? `<p class="rec-say">「${esc(s.note)}」</p>` : ''}
        <p class="su-src">戦力は、${FRESHMEN_YEAR_START}年4月の部員の平均です。${custom ? '' : `<br>${s.basis === 'RECORD' ? '部員は、2017〜2026年の戦績をもとに作っています。' : '上位の戦績が見つからないため、部員の強さは推定です。'}<br>${s.uniformKnown ? 'ユニフォームは、実際の配色をもとにしています。' : 'ユニフォームは、資料が見つからず推定です。'}`}</p>
        ${custom ? '' : `<button class="btn" data-act="open-schools" data-id="${esc(s.id)}">✏️ 校名・ユニフォームを変える</button>`}
      </div></div></div>`;
}

const modeTabs = (): string => {
  const tab = (m: Mode, l: string) => `<button class="${d.mode === m ? 'on' : ''}" data-act="set-mode" data-mode="${m}">${l}</button>`;
  return `<div class="tabset su-mode">${tab('REAL', '🏫 高校を選ぶ')}${tab('NEW', '✏️ 新規高校を作る')}</div>`;
};

/** 一覧の見出し。押すとその順に並べ、もう一度押すと逆にする */
const SORTS: [SortKey, string][] = [['RANK', 'ランク'], ['NAME', '高校名'], ['AREA', '地区']];

function realSchool(): string {
  return `<div class="board su-board"><div class="bd-panel">
      <div class="bd-bench pane-scroll su-scroll">${modeTabs()}
        <div class="su-tools">${prefSelect(d.pref)}<input id="q" type="search" aria-label="校名で探す" placeholder="🔍 校名" value="${esc(d.query)}"><button class="btn flip ${isNameFlipped() ? 'on' : ''}" data-act="name-flip" title="校名の1文字目と2文字目を入れ替える">⇄ 反転</button></div>
        <div class="su-sort" role="group" aria-label="並び替え">${SORTS.map(([k, l]) => `<button class="${d.sort === k ? 'on' : ''}" data-act="set-sort" data-sort="${k}" aria-pressed="${d.sort === k}">${l}<i>${d.sort !== k ? '' : (k === 'RANK') === d.back ? '▲' : '▼'}</i></button>`).join('')}</div>
        <div class="su-rows" id="school-list">${schoolRows()}</div>
      </div></div>${preview()}</div>`;
}

function newSchool(): string {
  return `<div class="board su-board"><div class="bd-panel">${modeTabs()}
      <div class="su-form pane-scroll">
        <div class="su-field"><label for="newName">学校名</label><input id="newName" type="text" maxlength="12" value="${esc(d.newName)}"><span>高校</span><select class="su-kind" aria-label="学校の種類" data-su="public"><option value="0">私立</option><option value="1" ${d.newPublic ? 'selected' : ''}>公立</option></select></div>
        <div class="su-field"><span>場所</span>${prefSelect(d.newPref)}<select aria-label="地区" data-su="area">${areasOf(d.newPref).map((a) => `<option ${a === d.newArea ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></div>
        <div class="su-field"><span>難易度</span><div class="su-radio" role="radiogroup" aria-label="難易度">${(Object.keys(DIFFICULTIES) as Difficulty[]).map((k) =>
          `<button role="radio" aria-checked="${d.difficulty === k}" data-act="set-difficulty" data-v="${k}"><i></i>${DIFFICULTIES[k].label}</button>`).join('')}</div></div>
        <div class="su-points" role="group" aria-label="戦力の割り振り"><p>戦力の割り振り　<span class="${pointsLeft() ? 'left' : ''}">残り <b>${pointsLeft()}</b> / ${powerTotal(DIFFICULTIES[d.difficulty].powers)}ポイント</span></p>
          ${POWER_LABELS.map(([k, l]) => `<div><span>${l}</span><button aria-label="${l}を下げる" data-act="set-power" data-k="${k}" data-v="-1" ${d.powers[k] <= 1 ? 'disabled' : ''}>−</button><b>${d.powers[k]}</b><button aria-label="${l}を上げる" data-act="set-power" data-k="${k}" data-v="1" ${d.powers[k] >= 20 || !pointsLeft() ? 'disabled' : ''}>＋</button></div>`).join('')}</div>
        <p class="su-src">ユニフォームは、次の画面で決めます。</p>
      </div></div>${preview()}</div>`;
}

function step2(): string {
  return uniformEditor(d.uniform, (u) => { d.uniform = u; });
}

const newReady = (): boolean => d.newName.trim().length > 0 && pointsLeft() === 0;

export function renderSetup(): string {
  if (d.step === 2 && !currentSchool()) d.step = 1;
  const canNext = d.mode === 'REAL' ? !!pickedSchool() : newReady();
  const steps = ['高校を決める', 'ユニフォーム', '監督就任'].map((l, i) => `<i class="${d.step === i + 1 ? 'on' : ''}">${'①②③'[i]} ${l}</i>`).join('<u>➜</u>');
  return `<header class="cer-head su-head"><b>⚾ 監督就任</b><span class="su-steps">${steps}</span></header>
  <div class="cer-body su-body">${d.step === 2 ? step2() : d.mode === 'REAL' ? realSchool() : newSchool()}</div>
  <footer class="cer-foot">
    ${d.step === 1 ? '<button class="btn" data-act="setup-reset">↺ リセット</button>' : '<button class="btn" data-act="setup-back">◀ 高校選びに戻る</button>'}
    <span>${d.step === 2 ? `${esc(schoolFull(currentSchool()!.name))}（${esc(currentSchool()!.prefecture)}）　部員${membersOf(currentSchool()!)}` : ''}</span>
    ${d.step === 1 ? '<button class="btn" data-act="open-schools">✏️ 学校の編集</button>' : ''}
    ${hasSave() && d.step === 1 ? '<button class="btn" data-act="continue-game">セーブデータから続ける</button>' : ''}
    ${d.step === 1
      ? `<button class="btn su-go" data-act="setup-next" ${canNext ? '' : 'disabled'}>次へ：ユニフォーム ▶</button>`
      : '<button class="btn gold" data-act="setup-start">⚾ この高校で監督に就任する！ ▶</button>'}
  </footer>`;
}

export function bindSetup(root: HTMLElement): void {
  // 文字を打つたびに全体を描き直すと入力が切れるので、右のプレビューだけを書き換える
  const refreshPreview = () => {
    const old = root.querySelector('.su-prev');
    if (old) old.outerHTML = preview();
  };
  const q = root.querySelector<HTMLInputElement>('#q');
  q?.addEventListener('input', () => {
    d.query = q.value;
    const list = root.querySelector('#school-list');
    if (list) list.innerHTML = schoolRows();
  });
  root.querySelector<HTMLSelectElement>('[data-su=pref]')?.addEventListener('change', (e) => {
    const p = (e.target as HTMLSelectElement).value;
    if (d.mode === 'NEW') setNewPref(p);
    else Object.assign(d, { pref: p, selectedId: null, query: '' });
    requestRender();
  });
  root.querySelector<HTMLSelectElement>('[data-su=public]')?.addEventListener('change', (e) => {
    d.newPublic = (e.target as HTMLSelectElement).value === '1';
    requestRender();
  });
  root.querySelector<HTMLSelectElement>('[data-su=area]')?.addEventListener('change', (e) => {
    d.newArea = (e.target as HTMLSelectElement).value;
    requestRender();
  });
  root.querySelector<HTMLInputElement>('#newName')?.addEventListener('input', (e) => {
    d.newName = (e.target as HTMLInputElement).value;
    refreshPreview();
    const next = root.querySelector<HTMLButtonElement>('[data-act=setup-next]');
    if (next) next.disabled = !newReady();
  });
}

registerActions({
  'set-mode': (el) => {
    if (d.mode === el.dataset.mode) return;
    d.mode = el.dataset.mode as Mode;
    if (d.mode === 'NEW') {
      if (d.newPref !== d.pref) setNewPref(d.pref);
      d.uniform = { ...DEFAULT_NEW_UNIFORM };
    } else d.selectedId = null;
    requestRender();
  },
  'set-sort': (el) => {
    const k = el.dataset.sort as SortKey;
    d.back = d.sort === k && !d.back;
    d.sort = k;
    requestRender();
  },
  'set-difficulty': (el) => {
    if (d.difficulty === el.dataset.v) return;
    d.difficulty = el.dataset.v as Difficulty;
    d.powers = { ...DIFFICULTIES[d.difficulty].powers };
    requestRender();
  },
  'set-power': (el) => {
    d.powers[el.dataset.k as keyof SchoolPowers] += Number(el.dataset.v);
    requestRender();
  },
  'pick-school': (el) => {
    d.selectedId = el.dataset.id!;
    const s = schoolsOf(d.pref).find((x) => x.id === d.selectedId);
    if (s) d.uniform = { ...s.uniform };
    requestRender();
  },
  'setup-next': () => {
    d.step = 2;
    requestRender();
  },
  'setup-back': () => {
    d.step = 1;
    requestRender();
  },
  'setup-reset': () => {
    d = freshDraft();
    requestRender();
  },
  'continue-game': () => {
    const s = loadSave();
    if (!s) return toast('セーブデータがありません');
    setGame(s);
    actions['title-continue'](document.body, new Event('click'));
  },
  'setup-start': () => {
    const uniform: UniformDesign = { ...d.uniform, numberColor: autoNumberColor(d.uniform) };
    const school = currentSchool();
    if (!school) return toast('学校を選んでください');
    const state = createNewGame({ ...school, uniform }, '監督', d.worldSeed);
    setGame(state);
    d = freshDraft();
    go('entrance');
    const news = monsterNews(state, FRESHMEN_YEAR_START, schoolFull);
    showEvent([...managerGreeting(), ...(news ? [[`📰 <b>高校野球 特報</b>　${esc(news)}`, 'SURPRISE'] as const] : [])]);
  },
});
