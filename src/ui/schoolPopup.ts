/** 高校の詳細。資料室の一覧・ランキング・甲子園の出場校で、校名を押すと出る */
import { dateKey } from '../core/calendar';
import { buildLineup } from '../core/lineup';
import { createOpponentRoster, seasonOf } from '../core/opponents';
import { POWER_LABELS } from '../core/schoolPower';
import { allSchools, findSchool, type SchoolEntry } from '../core/schools';
import { yearsOf } from '../game/koshien';
import { currentLineup } from '../game/lineup';
import { coachAt } from '../game/coach';
import { fameRanking } from '../game/fame';
import { fameLabel } from '../game/famePower';
import { assignJerseys, clubGame, game } from '../game/state';
import { coachImg } from './faceImg';
import './coach.css';
import { ownStatNote, ownStatRows, rivalStats } from '../game/playerStats';
import { strengthOf } from '../game/strength';
import { openModal, registerActions, schoolFull, schoolName } from './core';
import { esc } from './format';
import { autoNumberColor } from './uniformEditor';
import { uniformFigureSvg } from './uniformSvg';
import { afterCounting, openTeamPopup } from './teamPopup';

export const schoolById = (id: string): SchoolEntry | undefined => (id === game().school.id ? game().school : findSchool(id));
/** 「福岡県・北部・公立」。地区の分からない学校は、地区を出さない */
export const placeText = (s: SchoolEntry): string => [s.prefecture, s.area, s.isPublic ? '公立' : '私立'].filter(Boolean).join('・');

/** 全国での順位（総合の高い順） */
function nationalRank(s: SchoolEntry): number {
  const w = game();
  const total = strengthOf(w, s).total;
  return 1 + allSchools().filter((x) => x.id !== s.id && strengthOf(w, x).total > total).length;
}

export function openSchoolPopup(id: string): void {
  const s = schoolById(id);
  if (!s) return;
  const w = game();
  const now = strengthOf(w, s);
  const fields = w.koshienFields ?? [];
  const times = (cup: 'SUMMER' | 'SPRING') => {
    const years = yearsOf(fields, cup, s.id);
    return years.length ? `<b>${years.length}</b>回（最近は${years.at(-1)}年）` : 'まだありません';
  };
  const wins = (w.champions ?? []).filter((c) => c.cup !== 'JINGU' && c.winner === s.name && c.winnerFrom === s.prefecture).length;
  openModal(`<div class="modal-back" data-act="close-modal-bg"><div class="modal school-pop">
    <div class="tp-head"><b>${esc(schoolFull(s.name))}</b><span>${s.id === w.school.id ? '★自校・' : ''}${esc(placeText(s))}</span><button data-act="close-modal" aria-label="閉じる">✕ 閉じる</button></div>
    <div class="sp-body su-prev"><div class="su-bust">${uniformFigureSvg({ ...s.uniform, numberColor: s.uniform.numberColor ?? autoNumberColor(s.uniform) }, { mark: schoolName(s.name).slice(0, 4), headwear: 'CAP', face: { faceSeed: 'uniform-model-7', personality: 'MOODMAKER' }, crop: 'BUST', stage: false })}</div>
      <div class="su-info pane-scroll">
        <div class="su-rank"><b class="su-crest rk-${now.rank}">${now.rank}</b><span>総合 <b>${now.total}</b>/80<br>全国 <b>${nationalRank(s)}</b>位</span></div>
        ${coachHtml(s)}
        ${POWER_LABELS.map(([k, l]) => `<div class="pw"><span>${l}</span><i>${Array.from({ length: 20 }, (_, i) => `<u class="${i < now.powers[k] ? 'on' : ''}"></u>`).join('')}</i><b>${now.powers[k]}</b></div>`).join('')}
        <dl class="su-dl"><dt>安定度</dt><dd class="st5">${'★'.repeat(s.steadiness)}<i>${'★'.repeat(5 - s.steadiness)}</i></dd>
          <dt>夏</dt><dd>${times('SUMMER')}</dd><dt>春</dt><dd>${times('SPRING')}</dd>${wins ? `<dt>優勝</dt><dd>甲陽園 <b>${wins}</b>回</dd>` : ''}</dl>
        <p class="su-src">甲陽園の出場回数は、このゲームを始めてからの分です。</p></div></div>
    <div class="sp-foot"><button class="btn primary" data-act="school-men" data-id="${esc(s.id)}">📋 部員を見る</button><button class="btn" data-act="open-schools" data-id="${esc(s.id)}">✏️ 校名・ユニフォームを変える</button>${s.id === w.school.id ? `<button class="btn" data-act="open-anthem" data-id="${esc(s.id)}">🎵 校歌作成</button>` : ''}</div>
  </div></div>`);
}

/** 監督の顔と名前。名声度は、今日までの試合の分 */
function coachHtml(s: SchoolEntry): string {
  const w = clubGame();
  const c = coachAt(w, s.id, w.date);
  if (!c) return '';
  const ranking = fameRanking(w);
  const place = ranking?.rows.find((r) => r.id === s.id)?.place;
  return `<div class="sp-coach">${coachImg(c.face, { size: 48, uniform: s.uniform })}<span>監督　${esc(c.name)}<small>${ranking ? `名声度 ${fameLabel(ranking.table.points[s.id] ?? 0)}${place ? `・全国${place}位` : ''}` : ''}</small></span></div>`;
}

/** 部員の一覧。相手校は、その学校と対戦するときと同じ名簿。playerId を渡すと、その部員を選んで開く */
export function openMen(id: string, playerId?: string): void {
  const s = schoolById(id);
  if (!s) return;
  const w = game();
  const mine = id === w.school.id;
  if (mine) showMen(s, playerId);
  else afterCounting(`${w.worldSeed}/${id}/${dateKey(w.date)}`, () => showMen(s, playerId));
}

function showMen(s: SchoolEntry, playerId?: string): void {
  const w = game();
  const { id } = s;
  const mine = id === w.school.id;
  const { schoolYear, term, months } = seasonOf(w.date);
  const roster = mine ? w.roster : createOpponentRoster(w.worldSeed, s, schoolYear, term, undefined, months);
  const slots = mine ? currentLineup() : buildLineup(roster);
  const jersey = mine ? w.jersey : assignJerseys(roster);
  const rival = mine ? null : rivalStats(w, s);
  openTeamPopup({
    name: s.name, prefecture: s.prefecture, uniform: s.uniform, jersey: (x) => jersey[x], back: id,
    stats: (p) => rival?.rows(p.id) ?? ownStatRows(w, p.id), statNote: (p) => rival?.note(p) ?? ownStatNote(w, p.id),
    lineup: slots.map((l) => ({ player: roster.find((p) => p.id === l.playerId)!, pos: l.pos })),
    bench: roster.filter((p) => !slots.some((l) => l.playerId === p.id)),
  }, playerId);
}

registerActions({
  'open-school': (el) => openSchoolPopup(el.dataset.id!),
  'school-men': (el) => openMen(el.dataset.id!),
});
