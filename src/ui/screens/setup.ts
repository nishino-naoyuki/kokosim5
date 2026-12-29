import { createCustomSchool, DEFAULT_NEW_UNIFORM, DIFFICULTIES, PREFECTURES, REGION_BLOCKS, prefectureInfo, schoolsOf, type Difficulty, type SchoolEntry } from '../../core/schools';
import { gameName, isNameFlipped, swapHead } from '../../core/schoolNames';
import { POWER_LABELS, powerTotal, type SchoolPowers } from '../../core/schoolPower';
import type { UniformDesign } from '../../core/types';
import { cupNumber } from '../../game/qualifier';
import { createNewGame, FRESHMEN_YEAR_START, hasSave, loadSave, monsterNews, newWorldSeed, setGame, startingFunds } from '../../game/state';
import { seasonStrength, startOf, type Strength } from '../../game/strength';
import { go, registerActions, requestRender, toast, schoolFull, schoolName, managerGreeting, showEvent } from '../core';
import { esc, yen } from '../format';
import { autoNumberColor, uniformEditor } from '../uniformEditor';
import { uniformFigureSvg, uniformMini } from '../uniformSvg';

type Mode = 'REAL' | 'NEW';
type Filter = 'ALL' | 'PRIVATE' | 'PUBLIC' | 'ELITE';

interface Draft {
  /** 始めるゲームの種。先に決めておくので、ここで見せる戦力が、そのまま始めたときの戦力になる */
  worldSeed: string;
  step: 1 | 2;
  mode: Mode;
  pref: string;
  filter: Filter;
  query: string;
  selectedId: string | null;
  newName: string;
  newPref: string;
  newPublic: boolean;
  difficulty: Difficulty;
  /** 自分で割り振った戦力 */
  powers: SchoolPowers;
  motto: string;
  uniform: UniformDesign;
}

function freshDraft(): Draft {
  return {
    worldSeed: newWorldSeed(), step: 1, mode: 'REAL', pref: '福岡県', filter: 'ALL', query: '', selectedId: null,
    newName: '青雲', newPref: '福岡県', newPublic: false, difficulty: 'NORMAL', powers: { ...DIFFICULTIES.NORMAL.powers }, motto: '不屈の闘志・甲子園初出場を目指す',
    uniform: { ...DEFAULT_NEW_UNIFORM },
  };
}

let d: Draft = freshDraft();

/** 作っている途中の高校 */
const draftSchool = (): SchoolEntry => createCustomSchool(d.newName.trim(), d.newPref, d.newPublic, d.uniform, d.motto, d.difficulty, d.powers);
/** まだ割り振っていないポイント */
const pointsLeft = (): number => powerTotal(DIFFICULTIES[d.difficulty].powers) - powerTotal(d.powers);
/** 就任するときの部員数 */
const membersOf = (s: SchoolEntry): string => (s.difficulty && DIFFICULTIES[s.difficulty].freshmenOnly ? '10名（1年生だけ）' : '30名（各学年10名）');
const pickedSchool = (): SchoolEntry | null => schoolsOf(d.pref).find((s) => s.id === d.selectedId) ?? null;
/** これから就任する高校。まだ選んでいなければ null */
const currentSchool = (): SchoolEntry | null => (d.mode === 'NEW' ? draftSchool() : pickedSchool());

/** 就任するときの部員から求めた強さ */
const strengthNow = (s: SchoolEntry): Strength => s.difficulty ? startOf(d.worldSeed, s, FRESHMEN_YEAR_START).strength : seasonStrength(d.worldSeed, s, { schoolYear: FRESHMEN_YEAR_START, term: 'SUMMER' });
const isElite = (s: SchoolEntry): boolean => 'SAB'.includes(strengthNow(s).rank);

function visibleSchools(): SchoolEntry[] {
  const q = d.query.trim();
  return schoolsOf(d.pref)
    .filter((s) => (d.filter === 'PRIVATE' ? !s.isPublic : d.filter === 'PUBLIC' ? s.isPublic : d.filter === 'ELITE' ? isElite(s) : true))
    // 実際の校名で入れても見つかるように、反転した名前でも探す
    .filter((s) => (q ? s.name.includes(q) || swapHead(s.name).includes(q) || s.name === gameName(q) : true))
    .sort((a, b) => strengthNow(b).total - strengthNow(a).total || a.name.localeCompare(b.name, 'ja'));
}

function schoolRows(): string {
  const list = visibleSchools();
  if (!list.length) return '<div class="bd-none">当てはまる学校がありません</div>';
  return list
    .map((s) => `<button class="bd-row su-row ${s.isPublic ? 'pub' : ''} ${s.id === d.selectedId ? 'sel-a' : ''}" data-act="pick-school" data-id="${s.id}">
      <span class="su-rk">${strengthNow(s).rank}</span>${uniformMini(s.uniform, 42)}<span class="tr-who"><b>${esc(schoolName(s.name))}</b><span>${s.area ? `${esc(s.area)}・` : ''}${s.isPublic ? '公立' : '私立'}・総合${strengthNow(s).total}${s.note ? `　${esc(s.note)}` : ''}</span></span></button>`)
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
      <div class="su-empty"><i>🏫</i><b>左の一覧から、率いる高校を選んでください</b><span>${info.name}は${schoolsOf(info.name).length}校。<br>夏の大会：${esc(info.summer)}</span></div></div>`;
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
          <dt>大会</dt><dd>第${cupNumber(FRESHMEN_YEAR_START)}回 ${esc(s.prefecture)}夏季大会</dd></dl>
        ${s.note ? `<p class="rec-say">「${esc(s.note)}」</p>` : ''}
        <p class="su-src">戦力は、${FRESHMEN_YEAR_START}年4月の部員の平均です。${custom ? '' : `<br>${s.basis === 'RECORD' ? '部員は、2017〜2026年の戦績をもとに作っています。' : '上位の戦績が見つからないため、部員の強さは推定です。'}<br>${s.uniformKnown ? 'ユニフォームは、実際の配色をもとにしています。' : 'ユニフォームは、資料が見つからず推定です。'}`}</p>
        ${custom ? '' : `<button class="btn" data-act="open-schools" data-id="${esc(s.id)}">✏️ 校名・ユニフォームを変える</button>`}
      </div></div></div>`;
}

const modeTabs = (): string => {
  const tab = (m: Mode, l: string) => `<button class="${d.mode === m ? 'on' : ''}" data-act="set-mode" data-mode="${m}">${l}</button>`;
  return `<div class="tabset su-mode">${tab('REAL', '🏫 高校を選ぶ')}${tab('NEW', '✏️ 新規高校を作る')}</div>`;
};

function realSchool(): string {
  const cnt = (f: Filter) => schoolsOf(d.pref).filter((s) => (f === 'PRIVATE' ? !s.isPublic : f === 'PUBLIC' ? s.isPublic : f === 'ELITE' ? isElite(s) : true)).length;
  const filters: [Filter, string][] = [['ALL', 'すべて'], ['PRIVATE', '私立'], ['PUBLIC', '公立'], ['ELITE', '強豪']];
  return `<div class="board su-board"><div class="bd-panel">${modeTabs()}
      <div class="bd-bench pane-scroll su-scroll">
        <div class="su-tools">${prefSelect(d.pref)}<input id="q" type="search" aria-label="校名で探す" placeholder="🔍 校名" value="${esc(d.query)}"><button class="btn flip ${isNameFlipped() ? 'on' : ''}" data-act="name-flip" title="校名の1文字目と2文字目を入れ替える">⇄ 反転</button></div>
        <div class="tabset su-filter">${filters.map(([k, l]) => `<button class="${d.filter === k ? 'on' : ''}" data-act="set-filter" data-filter="${k}">${l} ${cnt(k)}</button>`).join('')}</div>
        <div class="su-rows" id="school-list">${schoolRows()}</div>
      </div></div>${preview()}</div>`;
}

function newSchool(): string {
  return `<div class="board su-board"><div class="bd-panel">${modeTabs()}
      <div class="su-form pane-scroll">
        <div class="su-field"><label for="newName">学校名</label><input id="newName" type="text" maxlength="12" value="${esc(d.newName)}"><span>高校</span></div>
        <div class="su-field"><span>都道府県</span>${prefSelect(d.newPref)}<div class="su-radio" role="radiogroup" aria-label="学校の種類">${([[false, '私立'], [true, '公立']] as const).map(([v, l]) =>
          `<button role="radio" aria-checked="${d.newPublic === v}" data-act="set-public" data-v="${v ? 1 : 0}"><i></i>${l}</button>`).join('')}</div></div>
        <div class="su-field"><span>難易度</span><div class="su-radio" role="radiogroup" aria-label="難易度">${(Object.keys(DIFFICULTIES) as Difficulty[]).map((k) =>
          `<button role="radio" aria-checked="${d.difficulty === k}" data-act="set-difficulty" data-v="${k}"><i></i>${DIFFICULTIES[k].label}</button>`).join('')}</div></div>
        <div class="su-points" role="group" aria-label="戦力の割り振り"><p>戦力の割り振り　<span class="${pointsLeft() ? 'left' : ''}">残り <b>${pointsLeft()}</b> / ${powerTotal(DIFFICULTIES[d.difficulty].powers)}ポイント</span></p>
          ${POWER_LABELS.map(([k, l]) => `<div><span>${l}</span><button aria-label="${l}を下げる" data-act="set-power" data-k="${k}" data-v="-1" ${d.powers[k] <= 1 ? 'disabled' : ''}>−</button><b>${d.powers[k]}</b><button aria-label="${l}を上げる" data-act="set-power" data-k="${k}" data-v="1" ${d.powers[k] >= 20 || !pointsLeft() ? 'disabled' : ''}>＋</button></div>`).join('')}</div>
        <div class="su-field"><label for="motto">モットー</label><input id="motto" type="text" maxlength="30" value="${esc(d.motto)}"></div>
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
    if (d.mode === 'NEW') d.newPref = p;
    else Object.assign(d, { pref: p, selectedId: null, query: '' });
    requestRender();
  });
  root.querySelector<HTMLInputElement>('#newName')?.addEventListener('input', (e) => {
    d.newName = (e.target as HTMLInputElement).value;
    refreshPreview();
    const next = root.querySelector<HTMLButtonElement>('[data-act=setup-next]');
    if (next) next.disabled = !newReady();
  });
  root.querySelector<HTMLInputElement>('#motto')?.addEventListener('input', (e) => {
    d.motto = (e.target as HTMLInputElement).value;
    refreshPreview();
  });
}

registerActions({
  'set-mode': (el) => {
    if (d.mode === el.dataset.mode) return;
    d.mode = el.dataset.mode as Mode;
    if (d.mode === 'NEW') {
      d.newPref = d.pref;
      d.uniform = { ...DEFAULT_NEW_UNIFORM };
    } else d.selectedId = null;
    requestRender();
  },
  'set-filter': (el) => {
    d.filter = el.dataset.filter as Filter;
    requestRender();
  },
  'set-public': (el) => {
    d.newPublic = el.dataset.v === '1';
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
    go('main');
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
