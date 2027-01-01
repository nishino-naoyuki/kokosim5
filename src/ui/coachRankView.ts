/** 記録室のランキングの「監督」。日程を進めるたびに作った今日までの点（game/fame.ts の refreshFame）を並べるだけで、大会は計算しない */
import './coach.css';
import { coachAt } from '../game/coach';
import { FAME_RANKED, FAME_TOP, fameRanking, type FamePlace } from '../game/fame';
import { clubGame } from '../game/state';
import { schoolName } from './core';
import { coachImg } from './faceImg';
import { esc } from './format';
import { schoolById } from './schoolPopup';

const dayOf = ({ month, day }: { month: number; day: number }): string => `${month}月${day}日`;

export function coachRankHtml(pref: string | null): { own: string; body: string } {
  const s = clubGame();
  const ranking = fameRanking(s, pref);
  const home = !pref || pref === s.school.prefecture;
  const points = ranking?.table.points[s.school.id] ?? 0;
  const unranked = home ? `自分 <b>${points}pt</b>` : '';
  if (!ranking?.rows.length) return { own: unranked, body: `<p class="rec-say">名声度が${FAME_RANKED}pt以上の監督が、まだいません。公式戦に勝つたびに点が入り、${FAME_RANKED}ptになるとここに載ります。</p>` };
  const { table, rows } = ranking;
  const mine = rows.find((r) => r.id === s.school.id);
  // 同じ点の監督が多いと100位が何十人にもなるので、順位ではなく人数で区切る
  const top = rows.slice(0, FAME_TOP);
  const tied = rows.slice(FAME_TOP).filter((r) => r.points === top.at(-1)!.points).length;
  const row = (r: FamePlace) => {
    const school = schoolById(r.id)!;
    const coach = coachAt(s, r.id, table.date)!;
    return `<tr class="${coach.mine ? 'sel' : ''}"><td><b>${r.place}</b></td><td class="nm"><div class="co-who">${coachImg(coach.face, { size: 44, uniform: school.uniform })}<div><b>${coach.mine ? '★' : ''}${esc(coach.name)}</b><button data-act="open-school" data-id="${esc(r.id)}">${esc(schoolName(school.name))}</button><span>${esc(school.prefecture.replace(/[都府県]$/, ''))}</span></div></div></td><td class="pt"><b>${r.points}</b>pt</td></tr>`;
  };
  return {
    own: home && mine ? `自分 <b>${mine.place}位</b>` : unranked,
    body: `<div class="pane-scroll rec-ranklist co-list"><table class="tbl"><thead><tr><th>順位</th><th>監督</th><th>名声度</th></tr></thead>
      <tbody>${top.map(row).join('')}${mine && !top.includes(mine) ? row(mine) : ''}</tbody></table>
      <p class="pr-foot">${table.date.year}年${dayOf(table.date)}までの試合の点で、${FAME_RANKED}pt以上の監督が載ります。${tied ? `${top.at(-1)!.points}ptの監督は、ほかに${tied}人います。` : ''}相手校の監督は、4月1日に交代することがあり、新しい監督は0ptから始まります。</p></div>`,
  };
}
