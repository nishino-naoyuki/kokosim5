/**
 * 大会ガイド：高校野球の情報サイトを開いた形で、大会の展望・注目選手・各校紹介を読む。
 * どの画面からも、上に重ねて開く。中身は game/guide.ts が作り、ここでは表示だけを行う。
 */
import { stadiumLabel } from '../core/stadiumNames';
import './guide.css';
import type { GameDate } from '../core/calendar';
import { PREFECTURES, REGION_BLOCKS } from '../core/schools';
import type { Player } from '../core/types';
import { REGION_NAMES } from '../data/cupFormats';
import { fillRoads, guideBlocks, guideState, guideSteps, homeOf, isGrand, readable, stagesOf, type Guide, type GuideKind, type GuideMan, type GuideRef, type SchoolPage } from '../game/guide';
import { currentCup, summerAreas } from '../game/qualifier';
import { game } from '../game/state';
import { PREFECTURE_STADIUMS } from '../render/stadium';
import { actionPhoto, type Place, type Shot } from './actionPhoto';
import { modalHost, openModal, registerActions, schoolFull, schoolName } from './core';
import { faceImg } from './faceImg';
import { esc, HAND, POS_JA, POS_LONG } from './format';
import { fullName, kanaHtml } from './lineupBoard';
import { schoolById } from './schoolPopup';
import { autoNumberColor } from './uniformEditor';
import { uniformFigureSvg, uniformMini } from './uniformSvg';

const KINDS: readonly (readonly [GuideKind, string])[] = [
  ['SPRING', '春季県大会'], ['SPRING_AREA', '春季地区大会'], ['SUMMER', '夏の県大会'], ['KOSHIEN', '夏の甲子園'],
  ['AUTUMN', '秋季県大会'], ['AUTUMN_AREA', '秋季地区大会'], ['JINGU', '明治神宮大会'], ['SENBATSU', '春のセンバツ'],
];
const SITE = '白球ウェブ';
type Tab = 'VIEW' | 'BIG' | 'MEN' | 'SCHOOLS';
/** 開いたときに出すページ（確認用のページから指定する） */
export type GuidePage = Tab | 'BLOCK';
/** 1回に計算する時間（ミリ秒）。画面が止まって見えない長さで区切る */
const SLICE = 24;

let ref: GuideRef = { kind: 'SUMMER', area: '', stage: 'MAIN' };
let tab: Tab = 'VIEW';
/** 各校紹介で見ている地方 */
let block = '';
/** 大会展望で見ているページ。全体展望か、ブロックごとの展望 */
let part: 'ALL' | 'BLOCK' = 'ALL';
let guide: Guide | null = null;
let timer = 0;

const md = (d: GameDate): string => `${d.month}月${d.day}日`;
/** 記事の中の [[学校ID]] を、今の校名に置きかえる。自校には印を付ける */
const text = (s: string): string => esc(s).replace(/\[\[(.+?)\]\]/g, (_, id: string) => nameOf(id));
const nameOf = (id: string): string => {
  const s = schoolById(id);
  return `<b class="${id === game().school.id ? 'mine' : ''}">${esc(s ? schoolName(s.name) : '')}</b>`;
};

/** いちばん読みたいはずの記事。自校の出ている大会か、いちばん新しい記事 */
function latest(): GuideRef {
  const w = game();
  const list = readable(w);
  const cup = currentCup(w);
  const { kind, area, stage } = list.find((r) => r.kind === cup?.kind) ?? list[0] ?? { kind: 'SPRING' as const, area: homeOf(w, 'SPRING'), stage: 'MAIN' as const };
  return { kind, area, stage };
}

/** 大会を選んで開く。段階は、出ている中でいちばん新しいもの */
export function openGuide(kind?: GuideKind, area?: string, at: { stage?: GuideRef['stage']; page?: GuidePage } = {}): void {
  if (kind) choose(kind, area ?? homeOf(game(), kind));
  else ref = latest();
  if (at.stage) ref = { ...ref, stage: at.stage };
  tab = at.page && at.page !== 'BLOCK' ? at.page : 'VIEW';
  block = '';
  load();
  if (at.page === 'BLOCK') part = 'BLOCK';
}
function choose(kind: GuideKind, area: string): void {
  const stages = stagesOf(kind, area);
  const stage = [...stages].reverse().find((s) => guideState(game(), { kind, area, stage: s }).ready) ?? stages[0];
  ref = { kind, area, stage };
}

const isOpen = (): boolean => !!modalHost().querySelector('.gd');
const body = (): HTMLElement | null => modalHost().querySelector<HTMLElement>('.gd-page');

/** 枠を出してから、記事を少しずつ作る。画面を閉じたら、計算もやめる */
function load(): void {
  clearTimeout(timer);
  part = 'ALL';
  guide = null;
  openModal(`<div class="gd" role="dialog" aria-label="大会ガイド">${bar()}<div class="gd-page" tabindex="-1"></div></div>`);
  bind();
  const page = body()!;
  const state = guideState(game(), ref);
  if (!state.ready) {
    page.innerHTML = notYet(state.text);
    return;
  }
  page.innerHTML = '<div class="gd-wait" role="status"><span>記事を読み込んでいます…</span><div><i></i></div></div>';
  const job = guideSteps(game(), ref);
  work(job, (done) => { page.querySelector<HTMLElement>('.gd-wait i')!.style.width = `${Math.round(done * 100)}%`; }, (g) => {
    guide = g;
    if (g) draw(true);
    else page.innerHTML = notYet('出場校がそろうと公開します。');
  });
}

function work<T>(job: Generator<number, T>, tell: (done: number) => void, end: (v: T) => void): void {
  const step = () => {
    if (!isOpen()) return;
    const until = performance.now() + SLICE;
    for (;;) {
      const r = job.next();
      if (r.done) return end(r.value);
      if (performance.now() >= until) {
        tell(r.value);
        break;
      }
    }
    timer = window.setTimeout(step);
  };
  clearTimeout(timer);
  timer = window.setTimeout(step, 30);
}

// ---------------------------------------------------------------------------
// 上の帯（ブラウザの枠）
// ---------------------------------------------------------------------------
const option = (v: string, label: string, on: boolean): string => `<option value="${esc(v)}" ${on ? 'selected' : ''}>${esc(label)}</option>`;
function areaPick(): string {
  const { kind, area } = ref;
  if (kind === 'KOSHIEN' || kind === 'JINGU' || kind === 'SENBATSU') return '';
  if (kind.endsWith('_AREA')) return `<select aria-label="地区" data-gd="area">${REGION_NAMES.map((r) => option(r, r, r === area)).join('')}</select>`;
  const list = (b: string) => PREFECTURES.filter((p) => p.block === b).flatMap((p) => (kind === 'SUMMER' ? summerAreas(p.name).map((a) => option(a.id, a.label.replace(/大会$/, ''), a.id === area)) : [option(p.name, p.name, p.name === area)]));
  return `<select aria-label="${kind === 'SUMMER' ? '地方大会' : '都道府県'}" data-gd="area">${REGION_BLOCKS.map((b) => `<optgroup label="${b}">${list(b).join('')}</optgroup>`).join('')}</select>`;
}
function bar(): string {
  const stages = stagesOf(ref.kind, ref.area);
  return `<div class="gd-bar"><span class="gd-url"><i>🔒</i>hakkyu-web.example/${game().date.year}</span>
    <select aria-label="大会" data-gd="kind">${KINDS.map(([k, l]) => option(k, l, k === ref.kind)).join('')}</select>${areaPick()}
    ${stages.length > 1 ? `<div class="gd-stage">${stages.map((s) => `<button class="${s === ref.stage ? 'on' : ''}" aria-pressed="${s === ref.stage}" data-act="guide-stage" data-v="${s}">${s === 'PRE' ? '予選' : '県大会'}</button>`).join('')}</div>` : ''}
    <button class="gd-x" data-act="close-modal">✕ 閉じる</button></div>`;
}
function bind(): void {
  for (const el of modalHost().querySelectorAll<HTMLSelectElement>('[data-gd]')) {
    el.addEventListener('change', () => {
      if (el.dataset.gd === 'kind') choose(el.value as GuideKind, homeOf(game(), el.value as GuideKind));
      else choose(ref.kind, el.value);
      tab = 'VIEW';
      block = '';
      load();
    });
  }
}

const masthead = (label = '高校野球 大会ガイド'): string => `<div class="gd-site"><b>${SITE}</b><span>${label}</span></div>`;

/** まだ記事がないとき。いま読める記事への入口を並べる */
function notYet(why: string): string {
  const w = game();
  const list = readable(w).filter((r) => r.kind !== ref.kind || r.area !== ref.area || r.stage !== ref.stage);
  const label = KINDS.find(([k]) => k === ref.kind)![1];
  return `${masthead()}<div class="gd-body gd-none"><h1>${esc(label)}のガイドは準備中です</h1><p>${esc(why)}</p>
    ${list.length ? `<h2>いま読める記事</h2><div class="gd-links">${list.map((r) => `<button data-act="guide-go" data-kind="${r.kind}" data-area="${esc(r.area)}" data-stage="${r.stage}"><b>${esc(KINDS.find(([k]) => k === r.kind)![1])}${stagesOf(r.kind, r.area).length > 1 ? `（${r.stage === 'PRE' ? '予選' : '県大会'}）` : ''}</b><span>${esc(r.area.split('/').pop()!)} ${md(r.date)}公開</span></button>`).join('')}</div>`
    : '<p>ほかの大会も、組み合わせが決まるたびに公開します。</p>'}</div>`;
}

// ---------------------------------------------------------------------------
// 記事
// ---------------------------------------------------------------------------
function draw(top = false): void {
  const g = guide;
  const page = body();
  if (!g || !page) return;
  const grand = isGrand(g.ref.kind);
  const tabs: [Tab, string][] = [['VIEW', '大会展望'], ...(g.big ? [['BIG', `特集 ${g.big.name}`] as [Tab, string]] : []), ['MEN', '注目選手'], ...(grand ? [['SCHOOLS', '各校紹介'] as [Tab, string]] : [])];
  if (!tabs.some(([k]) => k === tab)) tab = 'VIEW';
  page.className = `gd-page ${grand ? (g.ref.kind === 'KOSHIEN' ? 'summer' : 'spring') : ''}`;
  page.innerHTML = `${masthead(grand ? '甲子園特別号' : undefined)}<nav class="gd-nav" role="tablist">${tabs.map(([k, l]) => `<button role="tab" class="${k === tab ? 'on' : ''}${k === 'BIG' ? ' big' : ''}" aria-selected="${k === tab}" data-act="guide-tab" data-v="${k}">${l}</button>`).join('')}<span>${esc(titleOf(g))}</span></nav>
    <div class="gd-body">${tab === 'VIEW' ? viewHtml(g) : tab === 'BIG' ? bigHtml(g) : tab === 'MEN' ? menHtml(g) : schoolsHtml(g)}</div>`;
  if (top) page.scrollTop = 0;
  fill(g);
}

/** 夏の甲子園は、出している学校の分だけ、地方大会の成績をあとから書き足す */
function fill(g: Guide): void {
  if (g.ref.kind !== 'KOSHIEN' || tab === 'VIEW') return;
  const ids = tab === 'BIG' ? g.big!.men.map((m) => m.school) : tab === 'MEN' ? g.men.map((m) => m.school) : g.schools.filter((s) => s.block === block).map((s) => s.id);
  if (ids.every((id) => g.filled.has(id))) return;
  const [was, where] = [tab, block];
  work(fillRoads(game(), g, ids), () => undefined, () => {
    if (guide !== g || tab !== was || block !== where) return;
    // 並びも高さも変えずに、成績の行だけを入れる
    for (const el of modalHost().querySelectorAll<HTMLElement>('[data-road]')) el.textContent = g.schools.find((s) => s.id === el.dataset.road)?.road ?? '';
    const men = [...g.men, ...(g.big?.men ?? []), ...g.schools.flatMap((s) => s.men)];
    for (const el of modalHost().querySelectorAll<HTMLElement>('[data-rec-of]')) el.textContent = men.find((m) => m.player.id === el.dataset.recOf && m.record)?.record ?? '';
  });
}

const titleOf = (g: Guide): string => `${g.no ? `第${g.no}回 ` : ''}${g.title}${g.stage ? ` ${g.stage}` : ''}`;

function venue(g: Guide): string {
  if (isGrand(g.ref.kind)) return stadiumLabel('阪神甲子園球場');
  if (g.ref.kind === 'JINGU') return stadiumLabel('明治神宮野球場');
  const v = PREFECTURE_STADIUMS[g.host];
  return v ? `${stadiumLabel(v.main.name)}ほか` : '';
}

function viewHtml(g: Guide): string {
  const pick = `<div class="gd-pick">${([['ALL', '全体展望'], ['BLOCK', g.ref.stage === 'PRE' ? '組ごとの展望' : 'ブロックごとの展望']] as const).map(([k, l]) => `<button class="${k === part ? 'on' : ''}" aria-pressed="${k === part}" data-act="guide-part" data-v="${k}">${l}</button>`).join('')}</div>`;
  return `<article>${isGrand(g.ref.kind) && part === 'ALL' ? coverHtml(g) : ''}${pick}${part === 'ALL' ? wholeHtml(g) : blocksHtml(g)}<p class="gd-note">組み合わせが決まった時点の情報で書いています。</p></article>`;
}

// --- 甲子園の特別号 ---
/** 学校のユニフォームを着た、胸から上の写真。投手は帽子、野手はヘルメット */
function portrait(m: Pick<GuideMan, 'school' | 'player' | 'role'>, width: number): string {
  const s = schoolById(m.school)!;
  const u = s.uniform;
  return uniformFigureSvg({ ...u, numberColor: u.numberColor ?? autoNumberColor(u) }, { mark: schoolName(s.name).slice(0, 4), face: m.player as Player, headwear: m.role === 'P' ? 'CAP' : 'HELMET', crop: 'BUST', stage: false, width });
}
const people = (men: readonly Pick<GuideMan, 'school' | 'player' | 'role'>[]): string =>
  `<div class="gd-people n${men.length}">${men.map((m) => `<figure>${portrait(m, 150)}<figcaption>${nameOf(m.school)}<span>${esc(m.player.name.family)}</span></figcaption></figure>`).join('')}</div>`;

/** 表紙。甲子園球場の写真に、注目の選手を重ねる */
function coverHtml(g: Guide): string {
  const summer = g.ref.kind === 'KOSHIEN';
  return `<header class="gd-cover" style="background-image:url(/guide/koshien-${summer ? 'summer' : 'spring'}.webp)">
    <div class="gd-title"><span>${g.no ? `第${g.no}回` : ''} ${summer ? '夏の甲子園' : '春のセンバツ'}</span><em>${g.teams}校 大展望</em><h1>${text(g.headline).replace('　', '<br>')}</h1></div>${people(g.cover)}</header>`;
}

/** その選手の、2枚の写真。投手は投球、野手は打撃と守備（捕手と、足が売りの選手はほかの場面にする） */
const GLOVE: Partial<Record<Player['position'], true>> = { '1B': true, '2B': true, '3B': true, SS: true, LF: true, CF: true, RF: true };
function shotsOf(m: Pick<GuideMan, 'player' | 'role'>): [Shot, string][] {
  if (m.role === 'P') return [['PITCH', '腕を振る'], ['RAISE', '足を上げて間合いを取る']];
  const pos = m.player.position;
  return [['FINISH', '鋭く振り抜く'], !(pos in GLOVE) ? ['SWING', '球を引きつけて打つ'] : pos.endsWith('F') ? ['DIVE', '打球に飛び込む'] : ['GROUND', '低い姿勢でゴロをさばく']];
}
const photo = (m: Pick<GuideMan, 'school' | 'player'>, [shot, word]: [Shot, string], place: Place): string =>
  actionPhoto(m.player as Player, schoolById(m.school)!.uniform, shot, place, `${esc(m.player.name.family)}の写真。${word}`);

/** 有力校の紹介。看板選手の写真を付ける */
const feature = (m: GuideMan, t: string): string => `<section class="gd-feature"><figure>${photo(m, shotsOf(m)[0], guide?.ref.kind === 'SENBATSU' ? 'spring' : 'mound')}<figcaption>${esc(m.player.name.family)} ${esc(m.player.name.given)}<small>${m.player.grade}年・${POS_LONG[m.player.position]}</small></figcaption></figure>
    <div><h3>${esc(schoolName(schoolById(m.school)!.name))}<small>${esc(schoolById(m.school)!.prefecture)}</small></h3><p>${text(t)}</p></div></section>`;

const versus = ([a, b]: readonly [GuideMan, GuideMan]): string => {
  const one = (m: GuideMan) => `<div>${faceImg(m.player as Player, { size: 64, uniform: schoolById(m.school)!.uniform, insignia: schoolName(schoolById(m.school)!.name)[0] })}<p class="gd-vs">${nameOf(m.school)}<small>${esc(m.player.name.family)}（${m.player.grade}年）</small></p></div>`;
  return `<div class="gd-duel">${one(a)}<i>対</i>${one(b)}</div>`;
};

/** 特集「BIG3」「BIG4」 */
function bigHtml(g: Guide): string {
  const b = g.big!;
  return `<article class="gd-big"><header class="gd-cover dark" style="background-image:url(/guide/koshien-mound.webp)">
      <div class="gd-title"><span>特集　${esc(titleOf(g))}</span><strong>${esc(b.name)}</strong><h1>${esc(b.headline).replace('　', '<br>')}</h1></div>${people(b.men)}</header>
    <div class="gd-lead">${b.lead.map((t) => `<p>${text(t)}</p>`).join('')}</div>
    ${b.men.map((m, i) => {
      const p = m.player as Player;
      return `<section class="gd-hero"><div class="gd-photo"><i>${i + 1}</i>${portrait(m, 190)}</div>
      <div><p class="gd-copy">${esc(m.copy)}</p><h2>${fullName(p)} ${kanaHtml(p)}</h2><p class="gd-who">${nameOf(m.school)}（${esc(schoolById(m.school)!.prefecture)}）・${p.grade}年</p>
        <dl>${m.data.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${text(v)}</dd>`).join('')}${g.ref.kind === 'KOSHIEN' ? `<dt>予選</dt><dd class="gd-line" data-rec-of="${esc(p.id)}">${esc(m.record)}</dd>` : ''}</dl></div>
      <div class="gd-shots">${shotsOf(m).map((s, k) => `<figure>${photo(m, s, k ? 'spring' : 'mound')}<figcaption>${s[1]}${esc(p.name.family)}</figcaption></figure>`).join('')}</div>
      <div class="gd-text">${m.body.map((t) => `<p>${text(t)}</p>`).join('')}</div></section>`;
    }).join('')}
    ${b.duel ? `<aside><h2>直接対決はあるか</h2><p>${text(b.duel)}</p></aside>` : ''}<p class="gd-end">${esc(b.close)}</p></article>`;
}

function wholeHtml(g: Guide): string {
  const row = (k: string, v: string) => (v ? `<span><b>${k}</b>${esc(v)}</span>` : '');
  const wide = isGrand(g.ref.kind) || g.ref.kind === 'JINGU' || g.ref.kind.endsWith('_AREA');
  return `<p class="gd-date">${g.published.year}年${md(g.published)} 公開・大会前の記事です</p>
    ${isGrand(g.ref.kind) ? '' : `<h1>${text(g.headline)}</h1>`}
    <p class="gd-facts">${row('会期', `${md(g.dates[0])}〜${md(g.dates[1])}`)}${row('出場', `${g.teams}校`)}${row('開催', g.ref.kind.endsWith('_AREA') ? g.host : '')}${row('会場', venue(g))}</p>
    ${g.big ? `<button class="gd-teaser" data-act="guide-tab" data-v="BIG"><b>${esc(g.big.name)}</b><span><em>特集</em>${esc(g.big.headline)}</span><i>読む ›</i></button>` : ''}
    <div class="gd-lead">${g.lead.map((t, i) => (g.faces[i - 1] ? feature(g.faces[i - 1], t) : `<p>${text(t)}</p>`)).join('')}</div>
    <h2>${g.ref.stage === 'PRE' ? '注目校' : '優勝争いの注目校'}</h2>
    <div class="gd-marks">${g.marks.map((m, i) => `<div class="${i ? '' : 'top'}"><span class="gd-mark"><i>${m.mark}</i>${m.label}</span>${uniformMini(schoolById(m.id)!.uniform, 40)}<div><h3>${nameOf(m.id)}<small>${esc([wide ? schoolById(m.id)!.prefecture : '', m.past].filter(Boolean).join('　'))}</small></h3>${m.men.map((t) => `<p>${esc(t)}</p>`).join('')}</div></div>`).join('')}</div>
    ${g.cards.length ? `<h2>注目の初戦</h2><div class="gd-cards">${g.cards.map((c) => `<div><span>${esc(c.round)}　${md(c.date)}</span>${c.men ? versus(c.men) : `<p class="gd-vs">${nameOf(c.a)}<i>対</i>${nameOf(c.b)}</p>`}<p>${text(c.text)}</p></div>`).join('')}</div>` : ''}`;
}

const blocksHtml = (g: Guide): string => `<h1>${esc(g.title)}　${g.ref.stage === 'PRE' ? '組ごとの展望' : 'ブロックごとの展望'}</h1>
    ${g.blockNote ? `<p class="gd-sub">${esc(g.blockNote)}</p>` : ''}
    <div class="gd-blocks">${g.blocks.map((b) => `<section><h2>${esc(b.label)}<small>${b.count}校</small></h2><p>${text(b.text)}</p></section>`).join('')}</div>`;

const asPlayer = (m: GuideMan): Player => m.player as Player;
const record = (m: GuideMan): string => (guide?.ref.kind === 'KOSHIEN' ? `<p class="gd-rec" data-rec-of="${esc(m.player.id)}">${esc(m.record)}</p>` : '');
function manCard(m: GuideMan, photo: boolean): string {
  const s = schoolById(m.school)!;
  const p = asPlayer(m);
  return `<div class="gd-man ${photo ? 'photo' : ''}">${photo ? faceImg(p, { size: 104, uniform: s.uniform, insignia: schoolName(s.name)[0] }) : ''}
    <div><h3>${fullName(p)} ${kanaHtml(p)}</h3>
    <p class="gd-who">${nameOf(m.school)}${photo ? `（${esc(s.prefecture)}）` : ''}・${p.grade}年・${POS_LONG[p.position]}・<span>${HAND(p)}</span></p>
    <p><b class="gd-tag">${esc(m.tag)}</b>${esc(m.text)}</p>${record(m)}</div></div>`;
}

function menHtml(g: Guide): string {
  const photo = isGrand(g.ref.kind);
  const group = (role: 'P' | 'F', label: string) => `<h2>${label}</h2><div class="gd-men">${g.men.filter((m) => m.role === role).map((m) => manCard(m, photo)).join('')}</div>`;
  return `<article><h1>${esc(g.title)}の注目選手</h1>${group('P', '投手')}${group('F', '野手')}</article>`;
}

function schoolCard(s: SchoolPage): string {
  const x = schoolById(s.id)!;
  return `<section class="gd-school ${s.id === game().school.id ? 'mine' : ''}" id="gd-${esc(s.id)}">
    <header>${uniformMini(x.uniform, 58)}<div><span>${esc(s.from)}${guide?.ref.kind === 'KOSHIEN' ? '代表' : ''}・${x.isPublic ? '公立' : '私立'}</span><h3>${esc(schoolFull(x.name))}</h3><em>${esc(s.entry)}</em></div></header>
    <div class="gd-cols"><div><p>${text(s.text)}</p>
      <dl><dt>投手</dt><dd>${text(s.pitching)}</dd><dt>打線</dt><dd>${text(s.batting)}</dd><dt>初戦</dt><dd>${text(s.first)}</dd>${guide?.ref.kind === 'KOSHIEN' ? `<dt>予選</dt><dd data-road="${esc(s.id)}">${esc(s.road)}</dd>` : ''}${x.note ? `<dt>近年</dt><dd>${esc(x.note)}</dd>` : ''}</dl></div>
      <div class="gd-key">${s.men.map((m) => `<div>${faceImg(asPlayer(m), { size: 56, uniform: x.uniform, insignia: schoolName(x.name)[0] })}<div><b>${fullName(asPlayer(m))}</b><span>${m.player.grade}年・${POS_JA[m.player.position]}　${esc(m.tag)}</span>${record(m)}</div></div>`).join('')}</div></div></section>`;
}

function schoolsHtml(g: Guide): string {
  const blocks = guideBlocks(g);
  if (!blocks.includes(block)) block = g.schools.find((s) => s.id === game().school.id)?.block ?? blocks[0];
  return `<article><h1>出場${g.teams}校の紹介</h1>
    <div class="gd-pick">${blocks.map((b) => `<button class="${b === block ? 'on' : ''}" aria-pressed="${b === block}" data-act="guide-block" data-v="${b}">${b}<small>${g.schools.filter((s) => s.block === b).length}</small></button>`).join('')}</div>
    ${g.schools.filter((s) => s.block === block).map(schoolCard).join('')}
    <p class="gd-note">出場回数は、ゲームを始める前の10年間からの数です。「近年」は、始める前の10年間の成績です。</p></article>`;
}

/** 記事への入口のボタン。kind を省くと、いちばん新しい記事を開く */
export const guideButton = (kind?: GuideKind, area?: string, label = '📖 大会ガイド'): string =>
  `<button class="btn gd-open" data-act="guide-open"${kind ? ` data-kind="${kind}"` : ''}${area !== undefined ? ` data-area="${esc(area)}"` : ''}>${label}</button>`;

registerActions({
  'guide-open': (el) => openGuide(el.dataset.kind as GuideKind | undefined, el.dataset.area),
  'guide-go': (el) => {
    ref = { kind: el.dataset.kind as GuideKind, area: el.dataset.area!, stage: el.dataset.stage as GuideRef['stage'] };
    tab = 'VIEW';
    load();
  },
  'guide-stage': (el) => {
    ref = { ...ref, stage: el.dataset.v as GuideRef['stage'] };
    load();
  },
  'guide-tab': (el) => {
    tab = el.dataset.v as Tab;
    draw(true);
  },
  'guide-part': (el) => {
    part = el.dataset.v as typeof part;
    draw(true);
  },
  'guide-block': (el) => {
    block = el.dataset.v!;
    draw(true);
  },
});
