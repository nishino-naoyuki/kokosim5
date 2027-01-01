/** 記録室のランキングの「監督」。いちばん新しい集計（game/fame.ts の tallyFame）を並べるだけで、大会は計算しない */
import './coach.css';
import { coachAt } from '../game/coach';
import { FAME_TOP, fameRanking, nextTally, ownFame, type FamePlace } from '../game/fame';
import { clubGame } from '../game/state';
import { schoolName } from './core';
import { coachImg } from './faceImg';
import { esc } from './format';
import { schoolById } from './schoolPopup';

const dayOf = ({ month, day }: { month: number; day: number }): string => `${month}月${day}日`;

export function coachRankHtml(pref: string | null): { own: string; body: string } {
  const s = clubGame();
  const next = dayOf(nextTally(s.date));
  const ranking = fameRanking(s, pref);
  if (!ranking) return { own: '', body: `<p class="rec-say">監督の名声度のランキングは、大会がひと区切りつくたびに集計します。最初の集計は${next}です。</p>` };
  const { table, rows } = ranking;
  const home = !pref || pref === s.school.prefecture;
  const mine = rows.find((r) => r.id === s.school.id);
  const top = rows.filter((r) => r.place <= FAME_TOP);
  const row = (r: FamePlace) => {
    const school = schoolById(r.id)!;
    const coach = coachAt(s, r.id, table.date)!;
    return `<tr class="${coach.mine ? 'sel' : ''}"><td><b>${r.place}</b></td><td class="nm"><div class="co-who">${coachImg(coach.face, { size: 44, uniform: school.uniform })}<div><b>${coach.mine ? '★' : ''}${esc(coach.name)}</b><button data-act="open-school" data-id="${esc(r.id)}">${esc(schoolName(school.name))}</button><span>${esc(school.prefecture.replace(/[都府県]$/, ''))}</span></div></div></td><td class="pt"><b>${r.points}</b>pt</td></tr>`;
  };
  const now = ownFame(s).total;
  return {
    own: !home ? '' : mine ? `自分 <b>${mine.place}位</b>` : '自分 <b>0pt</b>',
    body: `<div class="pane-scroll rec-ranklist co-list"><table class="tbl"><thead><tr><th>順位</th><th>監督</th><th>名声度</th></tr></thead>
      <tbody>${top.map(row).join('')}${mine && mine.place > FAME_TOP ? row(mine) : ''}</tbody></table>
      <p class="pr-foot">${table.date.year}年${dayOf(table.date)}の集計です。次は${next}に集計します。${home && now !== (mine?.points ?? 0) ? `あなたの今の名声度は<b>${now}pt</b>です。` : ''}相手校の監督は、4月1日に交代することがあり、新しい監督は0ptから始まります。</p></div>`,
  };
}
