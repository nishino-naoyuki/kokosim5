import './happening.css';
import { sfx } from '../audio/sfx';
import { answer, canChoose, HAPPENING_BY_ID, parseDate } from '../game/happenings/engine';
import { artFiles, ARTS, type ArtName } from '../game/happenings/art';
import type { Card, Choice } from '../game/happenings/types';
import { named } from '../game/happenings/words';
import { CAMP_COURSES, CAMP_HARD, type CampCourse, type CampLoad } from '../game/camp';
import { clubGame, hasGame, touch } from '../game/state';
import type { Player } from '../core/types';
import { advanceHold, modalHost, registerActions, requestRender, type ScreenId } from './core';
import { coachImg, faceImg } from './faceImg';
import { findSchool } from '../core/schools';
import { showRivalAfter } from './rivalTalk';
import { esc, yen } from './format';
import { managerImg } from './managerImg';

/**
 * 日程の中で起きたできごとを見せる。
 * 監督が選ぶものは1枚ずつのカードで、小さなできごとは1枚にまとめて出す。
 * 絵は public/events/ にあれば出し、無ければ、季節の色と顔の絵で見せる
 */
const BASE = import.meta.env?.BASE_URL ?? '/';
/** 1度読めなかった絵は、開き直すまで探さない */
const missing = new Set<string>();
const rich = (text: string): string => esc(text).replace(/«/g, '<b>').replace(/»/g, '</b>');
export const loadEventArt = loadArt;
const jp = (key: string): string => { const d = parseDate(key); return `${d.month}月${d.day}日`; };
const castOf = (card: Card): Player[] => { const s = clubGame(); return card.who.flatMap((id) => s.roster.find((p) => p.id === id) ?? []); };

function facesHtml(card: Card): string {
  const s = clubGame();
  const who = castOf(card).map((p) => ({ name: p.name.family, img: faceImg(p, { size: 88, uniform: s.school.uniform }) }));
  if (card.ob) who.unshift({ name: `${card.ob.family}（OB）`, img: faceImg(card.ob, { size: 88, headwear: 'NONE' }) });
  if (card.rival) who.unshift({ name: `${card.rival.name}監督`, img: coachImg(card.rival.face, { size: 88, uniform: findSchool(card.rival.id)?.uniform }) });
  if (!who.length) who.push({ name: '', img: managerImg('JERSEY', card.result ? 'JOY' : 'SMILE', 'FACE') });
  return who.slice(0, 3).map((x) => `<figure>${x.img}${x.name ? `<figcaption>${esc(x.name)}</figcaption>` : ''}</figure>`).join('');
}

function artHtml(card: Card): string {
  const name = (card.result?.art ?? HAPPENING_BY_ID.get(card.id)?.art ?? '') as ArtName;
  const look = ARTS[name];
  return `<div class="hp-art tone-${look?.tone ?? 'sky'}"><div class="hp-emoji" aria-hidden="true">${HAPPENING_BY_ID.get(card.id)?.icon ?? '📖'}</div>
    ${missing.has(name) ? '' : `<img class="hp-pic" data-art="${name}" alt="" hidden>`}<div class="hp-faces">${facesHtml(card)}</div></div>`;
}
/** 絵があれば出す。jpg、png の順に探す */
function loadArt(root: HTMLElement): void {
  root.querySelectorAll<HTMLImageElement>('.hp-pic').forEach((img) => {
    const name = img.dataset.art!;
    const files = artFiles(name as ArtName).flatMap((f) => [`${f}.jpg`, `${f}.png`]);
    const next = () => {
      const file = files.shift();
      if (file) img.src = `${BASE}events/${file}`;
      else { missing.add(name); img.remove(); }
    };
    img.onload = () => { img.hidden = false; };
    img.onerror = next;
    next();
  });
}

const chipsHtml = (card: Card): string => (card.result?.chips.length ? `<div class="hp-chips">${card.result.chips.map((c) => `<span class="${c.tone}">${esc(c.text)}</span>`).join('')}</div>` : '');
const open = (html: string): void => { modalHost().innerHTML = html; loadArt(modalHost()); };

// ---------------------------------------------------------------------------
// 選ぶカード
// ---------------------------------------------------------------------------
let plan: { course: CampCourse; load: CampLoad } = { course: 'ALL', load: 'NORMAL' };
const isCamp = (card: Card): boolean => card.id === 'CAMP_SUMMER' || card.id === 'CAMP_WINTER';

function choiceHtml(card: Card, c: Choice): string {
  const s = clubGame();
  const ok = canChoose(s, card, c);
  return `<button class="hp-choice" data-act="hp-choose" data-key="${esc(card.key)}" data-id="${c.id}" ${ok ? '' : 'disabled'}><b>${rich(named(c.label, castOf(card), card.ob))}</b><small>${esc(c.note)}${ok ? '' : s.funds < (c.cost ?? 0) ? '（部費が足りません）' : '（今は選べません）'}</small></button>`;
}
function campHtml(card: Card): string {
  const pick = (kind: string, id: string, on: boolean, label: string) => `<button class="${on ? 'on' : ''}" data-act="hp-camp" data-kind="${kind}" data-v="${id}">${label}</button>`;
  const [c, l] = [CAMP_COURSES[plan.course], CAMP_HARD[plan.load]];
  return `<div class="hp-camp"><div class="hp-pick four">${(Object.keys(CAMP_COURSES) as CampCourse[]).map((k) => pick('course', k, k === plan.course, `${CAMP_COURSES[k].icon} ${CAMP_COURSES[k].label}`)).join('')}</div>
    <p>${esc(c.note)}</p>
    <div class="hp-pick three">${(Object.keys(CAMP_HARD) as CampLoad[]).map((k) => pick('load', k, k === plan.load, CAMP_HARD[k].label)).join('')}</div>
    <p>${esc(l.note)}</p></div>
    <div class="hp-foot"><button class="btn" data-act="hp-choose" data-key="${esc(card.key)}" data-id="NONE">合宿はしない</button><button class="btn gold" data-act="hp-choose" data-key="${esc(card.key)}" data-id="${plan.course}-${plan.load}">この予定で始める ▶</button></div>`;
}

function showCard(card: Card): void {
  const def = HAPPENING_BY_ID.get(card.id);
  const s = clubGame();
  const paid = def?.choices?.some((c) => c.cost);
  const body = card.result
    ? `<div class="hp-text">${def?.choices ? '' : `<p>${rich(card.open)}</p>`}<p>${rich(card.result.text)}</p></div>${chipsHtml(card)}<div class="hp-foot"><button class="btn primary" data-act="hp-close" data-key="${esc(card.key)}">閉じる ▶</button></div>`
    : `<div class="hp-text"><p>${rich(card.open)}</p></div>${isCamp(card) ? campHtml(card) : `<div class="hp-choices">${def!.choices!.map((c) => choiceHtml(card, c)).join('')}</div>`}`;
  open(`<div class="hp-wrap"><div class="hp-card" role="dialog" aria-label="${esc(def?.title ?? '')}">${artHtml(card)}
    <div class="hp-main"><div class="hp-head"><h2>${esc(def?.title ?? '')}</h2><span>${jp(card.date)}${paid && !card.result ? `　部費 ${yen(s.funds)}` : ''}</span></div>${body}</div></div></div>`);
}

// ---------------------------------------------------------------------------
// 小さなできごとのまとめ
// ---------------------------------------------------------------------------
function showNews(list: readonly Card[]): void {
  if (list.length === 1) {
    const [card] = list;
    const def = HAPPENING_BY_ID.get(card.id);
    return open(`<div class="hp-wrap"><div class="hp-card small" role="dialog" aria-label="${esc(def?.title ?? '')}">${artHtml(card)}<div class="hp-main"><div class="hp-head"><h2>${esc(def?.title ?? '')}</h2><span>${jp(card.date)}</span></div>
      <div class="hp-text"><p>${rich(card.open)}</p><p>${rich(card.result?.text ?? '')}</p></div>${chipsHtml(card)}<div class="hp-foot"><button class="btn primary" data-act="hp-news">閉じる ▶</button></div></div></div></div>`);
  }
  open(`<div class="hp-wrap"><div class="hp-card list" role="dialog" aria-label="この間のできごと"><div class="hp-main"><div class="hp-head"><h2>📖 この間のできごと</h2><span>${list.length}件</span></div>
    <div class="hp-list">${list.map((c) => { const d = HAPPENING_BY_ID.get(c.id); return `<article><div class="hp-mini">${facesHtml(c)}</div><div><h3>${d?.icon ?? ''} ${esc(d?.title ?? '')} <small>${jp(c.date)}</small></h3><p>${rich(c.open)}${rich(c.result?.text ?? '')}</p>${chipsHtml(c)}</div></article>`; }).join('')}</div>
    <div class="hp-foot"><button class="btn primary" data-act="hp-news">閉じる ▶</button></div></div></div></div>`);
}

// ---------------------------------------------------------------------------
// 出すところ
// ---------------------------------------------------------------------------
const SCREENS: readonly ScreenId[] = ['main', 'players', 'training', 'order', 'facility', 'records', 'cup', 'bench'];

/** できごとを見せるときの音。特性のできごとの結果だけは、特性の音にする */
const isTrait = (c: Card): boolean => /^(TRAIT|DEED)_/.test(c.id) && !!c.result?.chips.some((x) => x.tone === 'up');
function soundOf(list: readonly Card[]): void {
  sfx.play(list.some(isTrait) ? 'trait_get' : 'event', { waitMs: 1000 });
  sfx.setLoop('cicada', list.some((c) => c.id === 'CAMP_SUMMER') ? 1 : 0);
}

/** 見せるものがあれば出して true */
export function showHappenings(): boolean {
  // 試合のあとの、ライバル監督との話が先
  if (showRivalAfter()) return true;
  const h = clubGame().happen;
  if (!h) return false;
  // 先に、止まる前に起きていた小さなできごとを見せる
  if (h.news.length) showNews(h.news);
  else if (h.waiting.length) showCard(h.waiting[0]);
  else return false;
  soundOf(h.news.length ? h.news : h.waiting.slice(0, 1));
  return true;
}

/** 画面を描いたあとに呼ぶ。ほかの話が終わっていれば出す（途中でアプリを終えたときも、ここから出る） */
export function happeningsOnScreen(scr: ScreenId): void {
  if (!SCREENS.includes(scr) || !hasGame()) return;
  setTimeout(() => {
    if (location.hash !== `#/${scr}` || document.querySelector('.ceremony') || modalHost().innerHTML.trim()) return;
    showHappenings();
  }, 0);
}
advanceHold.show = showHappenings;

const done = (): void => {
  sfx.setLoop('cicada', 0);
  modalHost().innerHTML = '';
  touch();
  requestRender();
};
registerActions({
  'hp-choose': (el) => {
    const { funds } = clubGame();
    const card = answer(clubGame(), el.dataset.key!, el.dataset.id!);
    sfx.play(clubGame().funds > funds ? 'money_in' : clubGame().funds < funds ? 'buy' : card && isTrait(card) ? 'trait_get' : 'ui_ok', { waitMs: 1000 });
    // 選んだ結果は、見せる前に保存する
    touch();
    if (card) showCard(card);
  },
  'hp-camp': (el) => {
    plan = { ...plan, [el.dataset.kind!]: el.dataset.v! };
    const card = clubGame().happen?.waiting[0];
    if (card) showCard(card);
  },
  'hp-close': (el) => {
    const h = clubGame().happen;
    if (h) h.waiting = h.waiting.filter((c) => c.key !== el.dataset.key);
    done();
  },
  'hp-news': () => {
    const h = clubGame().happen;
    if (h) h.news = [];
    done();
  },
});
