import { BATTING_FORM_NAMES, isSpecialBattingForm } from '../../core/battingForm';
import { formEffect } from '../../core/pitchingForm';
import { topSpeed } from '../../core/abilities';
import { paceOf } from '../../core/potential';
import type { AbilityKey, Player } from '../../core/types';
import { game, overall } from '../../game/state';
import { closeModal, openModal, registerActions, requestRender, schoolName, setTab, shell, tabbed } from '../core';
import { officialOf, totalsOf, type Totals } from '../../game/history';
import { polishTarget } from '../../core/pitchTypes';
import { pitchTable } from '../pitchTable';
import { traitPanel } from '../traitPanel';
import { subPositions } from '../../core/aptitude';
import { HAND, POS_JA, POS_LONG, esc, growthLabel, personalityLabel, posGroup, promise, rank, rankOverall } from '../format';
import { currentBattingForm, PITCHING_FORM_NAMES, pitchingFormOf } from '../../render/playerForms';
import { faceImg } from '../faceImg';
import { openFormScreen } from '../formScreen';
import { growthHtml } from '../growthChart';
import { condIcon } from '../condIcon';
import { fullName, kanaHtml, tone } from '../lineupBoard';
import { avgText, eraText, inningsText } from '../statTable';
import { uniformFigureSvg } from '../uniformSvg';

type PosFilter = 'ALL' | 'P' | 'C' | 'IF' | 'OF';
type GradeFilter = 'ALL' | '3' | '2' | '1';
type SortKey = 'overall' | 'batting' | 'defense' | 'velocity' | 'lead' | 'grade' | 'jersey';

let posF: PosFilter = 'ALL';
let gradeF: GradeFilter = 'ALL';
let sortK: SortKey = 'overall';
let sortDesc = true;

function sortValue(p: Player, jersey: Record<string, number>): number {
  const a = p.abilities;
  switch (sortK) {
    case 'overall': return overall(p);
    case 'batting': return a.power * 0.45 + a.contact * 0.45 + a.eye * 0.1;
    case 'defense': return a.fielding * 0.35 + a.arm * 0.25 + a.speed * 0.2 + a.reaction * 0.2;
    case 'velocity': return p.position === 'P' ? topSpeed(p) : 0;
    case 'lead': return a.lead;
    case 'grade': return p.grade;
    case 'jersey': return -(jersey[p.id] ?? 99);
  }
}

const GRADE_CLS: Record<number, string> = { 3: 'gold', 2: 'navy', 1: 'green' };

/** 能力の1行（名前・棒・ランク）。limit を渡すと、限界までの伸びしろを棒に薄く重ねる */
export function abilityBar(label: string, val: number, cls = '', limit = 0): string {
  const v = Math.round(val);
  return `<div class="pd-ab"><span>${label}</span><div class="ab-bar ${cls || (v >= 80 ? 'hot' : '')}"><i style="width:${v}%"></i>${limit > v ? `<em style="width:${Math.round(limit) - v}%"></em>` : ''}</div><span>${rank(v)}</span></div>`;
}

/** 選手1人ぶんの詳細。選手一覧の右側と、グラウンドで名札を押したときの窓で同じものを使う */
function playerDetail(p: Player): string {
  const s = game();
  const a = p.abilities;
  const jNo = s.jersey[p.id] ?? 99;
  const kmh = topSpeed(p);
  const bar = (label: string, k: AbilityKey) => abilityBar(label, a[k], '', p.potential?.[k]);

  // 実際に戦った試合の成績。通算には練習試合も入る
  const played = s.history ?? [];
  const cols = [totalsOf(played, p.id), totalsOf(officialOf(played), p.id), totalsOf(played, p.id, ['KOSHIEN', 'SENBATSU'])];
  const statTable = (rows: [string, (t: Totals) => string | number][]) => `<table class="pd-stat"><thead><tr><th></th><th>通算</th><th>公式戦</th><th>甲陽園</th></tr></thead>
    <tbody>${rows.map(([k, f]) => `<tr><th>${k}</th>${cols.map((t) => `<td>${f(t)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const batting: [string, (t: Totals) => string | number][] = [
    ['打率', (t) => avgText(t)], ['出塁率', (t) => avgText({ h: t.h + t.bb, ab: t.ab + t.bb })], ['試合', (t) => t.games], ['打数', (t) => t.ab], ['安打', (t) => t.h],
    ['二塁打', (t) => t.d2], ['本塁打', (t) => t.hr], ['打点', (t) => t.rbi], ['三振', (t) => t.k], ['四球', (t) => t.bb],
  ];
  const pitching: [string, (t: Totals) => string | number][] = [
    ['防御率', (t) => eraText(t)], ['登板', (t) => t.pitched], ['勝ち', (t) => t.win], ['負け', (t) => t.loss],
    ['投球回', (t) => inningsText(t.outs)], ['奪三振', (t) => t.pk], ['与四球', (t) => t.pbb],
  ];
  const tables = p.position === 'P' || cols[0].pitched ? [pitching, batting] : [batting.slice(0, 5), batting.slice(5)];

  return `<div class="pd">
    <div class="pd-top ${tone(p)}">
      ${faceImg(p, { size: 60, uniform: s.school.uniform })}
      <div class="pd-id"><b>${fullName(p)}${kanaHtml(p)}</b>
        <span><i class="badge ${GRADE_CLS[p.grade]}">${p.grade}年</i> #${jNo}・${POS_LONG[p.position]}・${HAND(p)}</span></div>
      <div class="pd-state">${condIcon(p.condition, true)}
        <span class="${p.injury ? 'dg' : ''}">${p.injury ? p.injury.kind === 'COLD' ? `🤧 風邪 あと${p.injury.daysRemaining}日` : p.injury.kind === 'STUDY' ? `📝 補習 あと${p.injury.daysRemaining}日` : `🚑 全治${p.injury.daysRemaining}日` : `疲労 ${Math.round(p.fatigue)}%`}</span></div>
    </div>
    ${tabbed('player-detail', [
      { key: 'ability', label: '能力', html: `<div class="pd-abs pane-scroll">
          <div class="pd-traits"><b>特性</b>${traitPanel(p)}</div>
          ${bar('ミート力', 'contact')}${bar('走力', 'speed')}
          ${bar('長打力', 'power')}${bar('肩の強さ', 'arm')}
          ${bar('選球眼', 'eye')}${bar('捕球力', 'fielding')}
          ${bar('度胸', 'guts')}${bar('反応速度', 'reaction')}
          ${bar('判断力', 'judgment')}${bar('バント', 'bunt')}
          ${bar('制球', 'control')}${bar('リード', 'lead')}
          <p class="pd-note">棒の薄い部分は、限界までの伸びしろです。</p>
        </div>` },
      { key: 'pitch', label: '投手', html: `<div class="pane-scroll">
          <div class="pd-speed">最高球速 <b>${Math.round(kmh)}</b> km/h <small>肩の強さ ${Math.round(a.arm)} × 投球フォーム ${Math.round(a.form)}${formEffect(p).kmh ? `、投げ方 ${formEffect(p).kmh}` : ''}</small></div>
          <div class="pd-abs pd-arm">${bar('コントロール', 'control')}${bar('スタミナ', 'stamina')}${bar('変化球', 'breaking')}${bar('投球フォーム', 'form')}</div>
          ${pitchTable(p, { type: p.position === 'P' ? polishTarget(p) : null, text: '💎' })}
          <p class="pd-note">試合では、球種ごとの制球とキレで投げます。直球のキレは、手元での伸びです。💎は、変化球練習でみがく球。</p>
        </div>` },
      { key: 'growth', label: '成長', html: growthHtml(p) },
      { key: 'stats', label: '成績', html: `<div class="pd-stats pane-scroll">${tables.map(statTable).join('')}</div>` },
      { key: 'profile', label: '人物', html: `<div class="pd-prof pane-scroll"><div>
          <div class="pd-line"><b>守れる位置</b> ${POS_LONG[p.position]}◎ ${subPositions(p)}</div>
          ${p.position === 'P' ? `<div class="pd-line"><b>投げ方</b> <span class="badge navy">${PITCHING_FORM_NAMES[pitchingFormOf(p)]}</span></div>` : ''}
          <div class="pd-line"><b>打撃フォーム</b> <span class="badge ${isSpecialBattingForm(currentBattingForm(p)) ? 'gold' : 'navy'}">${BATTING_FORM_NAMES[currentBattingForm(p)]}</span></div>
          <div class="pd-line"><b>性格</b> <span class="badge navy">${esc(personalityLabel(p))}</span></div>
          <div class="pd-line"><b>成長型</b> <span class="badge pink">${esc(growthLabel(p))}</span></div>
          <div class="pd-line"><b>成長の速さ</b> <span class="badge pink">${paceOf(p).label}</span></div>
          <div class="pd-line"><b>将来性</b> ${promise(p)}</div>
        </div>${uniformFigureSvg(s.school.uniform, { mark: schoolName(s.school.name).slice(0, 4), number: jNo, width: 120, stage: true, face: p })}</div>` },
    ], `<button class="btn gold pd-form" data-act="pl-form" data-id="${p.id}">フォーム</button>`)}
  </div>`;
}

export function openPlayerDetailModal(playerId: string): void {
  const p = game().roster.find((x) => x.id === playerId);
  if (!p) return;
  openModal(`<div class="modal-back" data-act="close-modal-bg">
    <div class="modal pd-modal">
      <button class="x pd-x" data-act="close-modal">✕ 閉じる</button>
      ${playerDetail(p)}
    </div>
  </div>`);
}

const POS_TABS: [PosFilter, string][] = [['ALL', '全員'], ['P', '投手'], ['C', '捕手'], ['IF', '内野手'], ['OF', '外野手']];
const GRADES: [GradeFilter, string][] = [['ALL', '全学年'], ['3', '3年'], ['2', '2年'], ['1', '1年']];
const SORTS: [SortKey, string][] = [['overall', '総合力順'], ['batting', '打力順'], ['defense', '守備力順'], ['velocity', '球速順'], ['lead', 'リード順'], ['grade', '学年順'], ['jersey', '背番号順']];

let selected: string | null = null;

export function renderPlayers(): string {
  const s = game();
  const list = s.roster
    .filter((p) => (posF === 'ALL' ? true : posGroup(p.position) === posF))
    .filter((p) => (gradeF === 'ALL' ? true : String(p.grade) === gradeF))
    .slice()
    .sort((a, b) => (sortDesc ? 1 : -1) * (sortValue(b, s.jersey) - sortValue(a, s.jersey)));
  const cur = list.find((p) => p.id === selected) ?? list[0];

  // 並べ替えに使った値を、そのまま行に出す
  const shown = (p: Player): string =>
    sortK === 'velocity' ? (p.position === 'P' ? `<b>${Math.round(sortValue(p, s.jersey))}</b>km/h` : '—')
      : sortK === 'lead' ? rank(p.abilities.lead)
        : sortK === 'batting' || sortK === 'defense' ? rank(sortValue(p, s.jersey)) : rankOverall(overall(p));
  const rows = list.map((p) => `<button class="bd-row pl-row ${tone(p)} ${p === cur ? 'sel-a' : ''}" data-act="pl-select" data-id="${p.id}">
      ${faceImg(p, { size: 44, uniform: s.school.uniform })}
      <span class="pl-no">${s.jersey[p.id] ?? 99}</span>
      <span class="bd-name">${fullName(p)}</span>
      <span class="pl-sub">${p.grade}年 ${POS_JA[p.position]}</span>
      <span class="pl-val">${shown(p)}</span>
    </button>`).join('');
  const options = <T extends string>(all: [T, string][], now: T) => all.map(([k, l]) => `<option value="${k}" ${k === now ? 'selected' : ''}>${l}</option>`).join('');

  const body = `<div class="fit"><div class="board pl-board">
    <div class="bd-panel">
      <div class="bd-head pl-head"><span>部員 ${list.length}名</span>
        <select aria-label="学年" data-pl="grade">${options(GRADES, gradeF)}</select>
        <select aria-label="並べ方" data-pl="sort">${options(SORTS, sortK)}</select>
        <button class="pl-book" data-act="trait-book" aria-label="特性の一覧を開く">特性</button>
        <button data-act="pl-dir" aria-label="${sortDesc ? '低い順にする' : '高い順にする'}">${sortDesc ? '▼' : '▲'}</button></div>
      <div class="tabset bd-view pl-tabs">${POS_TABS.map(([k, l]) => `<button class="${posF === k ? 'on' : ''}" data-act="pl-pos" data-v="${{ ALL: 'ALL', P: 'p', C: 'if', IF: 'if', OF: 'of' }[k]}" data-pos="${k}">${l}</button>`).join('')}</div>
      <div class="bd-bench pane-scroll">${rows || '<div class="bd-none">当てはまる部員はいません</div>'}</div>
    </div>
    <div class="bd-panel pl-detail">${cur ? playerDetail(cur) : ''}</div>
  </div></div>`;
  return shell('players', null, body);
}

export function bindPlayers(root: HTMLElement): void {
  root.querySelectorAll<HTMLSelectElement>('[data-pl]').forEach((sel) => sel.addEventListener('change', () => {
    if (sel.dataset.pl === 'grade') gradeF = sel.value as GradeFilter;
    else {
      sortK = sel.value as SortKey;
      sortDesc = true;
    }
    requestRender();
  }));
}

registerActions({
  'pl-pos': (el) => {
    posF = el.dataset.pos as PosFilter;
    requestRender();
  },
  'pl-dir': () => {
    sortDesc = !sortDesc;
    requestRender();
  },
  'pl-select': (el) => {
    selected = el.dataset.id!;
    requestRender();
  },
  'pl-detail': (el) => {
    if (el.dataset.tab) setTab('player-detail', el.dataset.tab);
    openPlayerDetailModal(el.dataset.id!);
  },
  'pl-form': (el) => {
    // 能力が下がって並び順が変わっても、同じ部員を選んだままにする
    selected = el.dataset.id!;
    closeModal();
    openFormScreen(el.dataset.id!);
  },
});
