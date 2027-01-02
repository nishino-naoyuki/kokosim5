/** 記録室のランキングの「投手」「打者」。能力の見出しを押すと、その能力の順位になる */
import './player-rank.css';
import { overallRank } from '../core/abilities';
import { playerRanking, prepareRanking, RANK_KEYS, TOP_KEPT, type RankedMan, type RankRole } from '../game/playerRanking';
import { game } from '../game/state';
import { registerActions, requestRender, schoolName } from './core';
import { esc, POS_JA, rank, wide3 } from './format';
import { fullName } from './lineupBoard';
import { openMen } from './schoolPopup';

const SHOWN = TOP_KEPT;
/** 1回に計算する時間（ミリ秒）。画面が止まって見えない長さで区切る */
const SLICE = 30;
const key: Record<RankRole, string> = { P: 'total', F: 'total' };
let timer = 0;

/** 計算が終わっていなければ、進み具合を出して計算を始める。終わっていれば null */
export function rankWaitHtml(pref: string | null): string | null {
  const done = prepareRanking(game(), pref, 0);
  if (done >= 1) return null;
  keepCounting(pref);
  return `<div class="pr-wait" data-pref="${esc(pref ?? '')}" role="status"><span>${esc(pref ?? '全国')}の選手の、今月の能力を調べています… <b>${Math.floor(done * 100)}%</b></span><div><i style="width:${done * 100}%"></i></div></div>`;
}

/** 画面が出ている間だけ、残りの学校を少しずつ計算し、終わったら順位を出す */
function keepCounting(pref: string | null): void {
  clearTimeout(timer);
  const step = () => {
    const bar = document.querySelector<HTMLElement>('.pr-wait');
    if (!bar || bar.dataset.pref !== (pref ?? '')) return;
    const done = prepareRanking(game(), pref, SLICE);
    if (done >= 1) return requestRender();
    bar.querySelector('i')!.style.width = `${done * 100}%`;
    bar.querySelector('b')!.textContent = `${Math.floor(done * 100)}%`;
    timer = window.setTimeout(step);
  };
  timer = window.setTimeout(step, 30);
}

export function playerRankHtml(role: RankRole, pref: string | null): { own: string; body: string } {
  const s = game();
  const who = role === 'P' ? '投手' : '打者';
  const wait = rankWaitHtml(pref);
  if (wait) return { own: '', body: wait };
  const keys = RANK_KEYS[role];
  const now = keys.find((k) => k.id === key[role])!;
  const { count, top, best } = playerRanking(s, role, now.id, pref, SHOWN);
  const cell = (m: RankedMan, n: number) => {
    const k = keys[n];
    const v = m.values[n];
    const html = n === 0 ? `<b class="rk rk-${overallRank(v)}">${overallRank(v)}</b><b>${Math.round(v)}</b>` : k.id === 'velocity' ? `<b>${Math.round(v)}</b>` : rank(v);
    return `<td class="${k === now ? 'key' : ''}">${html}</td>`;
  };
  const row = (m: RankedMan) => {
    const p = m.player;
    const from = `${schoolName(m.school.name)}${pref ? '' : `（${m.school.prefecture.replace(/[都府県]$/, '')}）`}`;
    return `<tr class="${m.mine ? 'sel' : ''}" data-act="rank-man" data-id="${esc(m.school.id)}" data-man="${esc(p.id)}"><td><b>${m.place}</b></td>
      <td class="pr-who"><button><b>${m.mine ? '★' : ''}${esc(fullName(p))}${p.monster ? ' 🔥' : ''}</b><span>${esc(from)} ${p.grade}年${role === 'F' ? `・${POS_JA[p.position]}` : ''}</span></button></td>${keys.map((_, n) => cell(m, n)).join('')}</tr>`;
  };
  const head = keys.map((k) => `<th class="${k === now ? 'key' : ''}" title="${k.note}"><button class="${k === now ? 'on' : ''}" data-act="rank-man-key" data-role="${role}" data-v="${k.id}">${wide3(k.label)}${k === now ? '▼' : ''}</button></th>`).join('');
  return {
    own: best ? `自校 <b>${best.place}位</b>` : '',
    body: `<div class="pane-scroll rec-ranklist pr-list"><table class="tbl pr-${role}"><thead><tr><th>順位</th><th class="pr-what"><b>${who}の「${now.label}」順</b><span>${now.note}</span></th>${head}</tr></thead>
      <tbody>${top.map(row).join('')}${best && !top.some((m) => m.player === best.player) ? row(best) : ''}</tbody></table>
      <p class="pr-foot">${esc(pref ?? '全国')}の${who}${count.toLocaleString('ja-JP')}人のうち、上から${Math.min(SHOWN, count)}人${best && best.place > SHOWN ? 'と、自校でいちばん上の選手' : ''}です。相手校の選手は、毎月1日に伸びます。能力の見出しを押すと、その能力の順位になります。</p></div>`,
  };
}

registerActions({
  'rank-man-key': (el) => {
    key[el.dataset.role as RankRole] = el.dataset.v!;
    requestRender();
  },
  'rank-man': (el) => openMen(el.dataset.id!, el.dataset.man),
});
