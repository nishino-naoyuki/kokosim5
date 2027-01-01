import { findSchool } from '../core/schools';
import { U18_FORMAT, u18Dates, u18KindOf } from '../core/u18Cup';
import { coachAt } from '../game/coach';
import { fameRanking, ownFame } from '../game/fame';
import { FAME_STAGES, fameStageAt } from '../game/famePower';
import { coachOf, nationalYears, PICK_DAY, u18Title, type NationalYear } from '../game/national';
import { japanScore, roundsDone, type KeptCup, type KeptMan } from '../game/nationalKept';
import { clubGame } from '../game/state';
import { registerActions, requestRender, schoolName } from './core';
import { esc, POS_JA, rankOverall } from './format';
import { dayText, gamesHtml, headOf, nationName, orderHtml, roundHead, rulesHtml, tablesHtml } from './nationalSheet';
import { avgText, eraText, inningsText } from './statTable';

// 記録室の「日本代表」。左で年を選び、右でその大会を見る。見るだけで、監督の操作はない

type Pane = 'GAMES' | 'TABLE' | 'MEN' | 'FAME' | 'RULES';
const PANES: readonly (readonly [Pane, string])[] = [['GAMES', '日程・結果'], ['TABLE', '順位表'], ['MEN', '代表選手'], ['FAME', '名声度'], ['RULES', '決まり']];
let pane: Pane = 'GAMES';
/** 選んでいる年。0 なら、始まっている大会のうち、いちばん新しいもの */
let picked = 0;

const NO_RECORD = '<p class="rec-say">記録なし。この大会のころは、細かい成績を残していませんでした。</p>';

function yearRow(y: NationalYear, on: boolean): string {
  const place = y.order.indexOf('JPN') + 1;
  const score = y.cup && roundsDone(y.cup) ? japanScore(y.cup) : null;
  const first = u18Dates(u18KindOf(y.year), y.year)[0];
  const state = y.state === 'SOON' ? `${first.month}/${first.day}開幕` : y.state === 'LIVE' ? (y.cup && roundsDone(y.cup) ? '開催中' : '開幕前') : y.state === 'NONE' ? '記録なし' : '';
  return `<button class="nr-row ${on ? 'on' : ''}" aria-pressed="${on}" data-act="rec-nt-year" data-v="${y.year}"><b>${y.year}</b><span>${u18Title(y.year).replace('U-18', '')}</span>${state
    ? `<em>${state}</em><span>${score ? `${score.w}勝${score.l}敗` : ''}</span>`
    : `<b class="${place === 1 ? 'top' : ''}">${place}位</b><span>${score ? `${score.w}勝${score.l}敗` : '—'}</span><span class="win">${nationName(y.order[0])}</span>`}${y.mine ? '<i class="nt-own">監督</i>' : '<i></i>'}</button>`;
}

function manRow([no, pos, family, given, grade, school, own, level, bat, pit]: KeptMan): string {
  const b = bat ? { ab: bat[1], h: bat[2] } : undefined;
  const line = [
    pit ? `防${eraText({ er: pit[2], outs: pit[0] })} ${inningsText(pit[0])}回 ${pit[1]}振${pit[3] ? ` ${pit[3]}勝` : ''}${pit[4] ? ` ${pit[4]}敗` : ''}` : '',
    bat ? `${avgText(b)}（${bat[1]}-${bat[2]}）${bat[3] ? ` ${bat[3]}本` : ''}${bat[4] ? ` ${bat[4]}点` : ''}` : '',
  ].filter(Boolean).join('　');
  return `<tr class="${own ? 'sel' : ''}"><td>${no}</td><td>${POS_JA[pos]}</td><td class="nm"><b>${esc(family)} ${esc(given)}</b></td><td class="sc">${own ? '<i class="nt-own">自校</i> ' : ''}${esc(schoolName(school))} ${grade}年</td><td>${rankOverall(level)}</td><td class="st">${line || '出場なし'}</td></tr>`;
}
const menHtml = (cup: KeptCup): string => `<table class="tbl nr-men"><thead><tr><th>番</th><th>位</th><th>選手</th><th>高校</th><th>総合</th><th>大会の成績</th></tr></thead><tbody>${cup.men.map(manRow).join('')}</tbody></table>`;

/** 代表が決まる前。日程だけが分かっている */
const planHtml = (year: number): string => `<p class="rec-say">代表が決まる8月23日に、組み合わせが出ます。</p>${Array.from({ length: U18_FORMAT[u18KindOf(year)].days.length }, (_, r) => `<div class="nt-day">${roundHead(year, r)}</div>`).join('')}`;

// --- 監督の名声度 ---
// 点と、日本代表の監督の選ばれ方は、画面に出さない（2027-01-01、ユーザーの指定。決まりは doc/national_team_specification.md の1.2）
function chosenHtml({ year, fame, mine }: NationalYear): string {
  const own = clubGame().school;
  const coach = coachOf({ fame }, mine, own.id);
  if (!coach) return '';
  const [id] = coach;
  return `<h4>${year}年の日本代表の監督</h4><p class="rec-say">🌏 <b>${esc(coachAt(clubGame(), id, { year, ...PICK_DAY })?.name ?? '')}</b>（${esc(schoolName((id === own.id ? own : findSchool(id))?.name ?? ''))}）</p>`;
}
function fameHtml(y: NationalYear): string {
  const s = clubGame();
  if (y.year !== s.date.year) return chosenHtml(y) || '<p class="rec-say">記録なし。</p>';
  const { total, cups } = ownFame(s);
  const at = fameStageAt(total);
  const place = fameRanking(s)?.rows.find((r) => r.id === s.school.id)?.place;
  return `${chosenHtml(y)}<h4>あなたの名声度${place ? `　<b class="nr-total">全国${place}位</b>` : ''}</h4>
    <ol class="fm-steps">${FAME_STAGES.map((x, i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}">${x.label.replace(/^(まだ|駆け|地元で|県の|全国区|日本の|伝説の)/, '$1<wbr>')}</li>`).join('')}</ol>
    <p class="rec-say">公式戦に勝つと上がります。大きな大会で勝ち進むほど、大きく上がります。9月になると、少し下がります。<br>有名になると、県外の強い学校から練習試合の依頼が来たり、全国からいい新入生が入ってきたりします。実績を残した有名な監督は、日本代表の監督になるそうです。</p>
    ${cups.length ? `<h4>今年、名声を上げた大会</h4><p class="rec-say">${cups.map((r) => r.label).join('、')}</p>` : ''}`;
}
/** メイン画面の「名声度」から開く */
export const showFame = (): void => {
  pane = 'FAME';
  picked = clubGame().date.year;
};

function paneHtml(y: NationalYear): string {
  if (pane === 'FAME') return fameHtml(y);
  if (pane === 'RULES') return rulesHtml(y.year);
  if (y.cup) return pane === 'GAMES' ? gamesHtml(clubGame().worldSeed, y.year, y.cup) : pane === 'TABLE' ? tablesHtml(y.year, y.cup, y.order) : menHtml(y.cup);
  if (y.state === 'SOON') return pane === 'GAMES' ? planHtml(y.year) : `<p class="rec-say">代表が決まる8月23日から、ここに出ます。開幕は${dayText(u18Dates(u18KindOf(y.year), y.year)[0])}です。</p>`;
  if (y.state === 'NONE') return NO_RECORD;
  // 最終順位と決勝の得点だけは、控えより前から残している
  if (pane === 'GAMES') return `<div class="nt-day">決勝</div><div class="nt-game ${y.order.slice(0, 2).includes('JPN') ? 'jp' : ''}"><span class="w">${nationName(y.order[0])}</span><em>${esc(y.score ?? '')}</em><span>${nationName(y.order[1])}</span></div><p class="rec-say">ほかの試合は、記録なし。</p>`;
  return pane === 'TABLE' ? `<div class="nt-tables">${orderHtml(y.order)}</div><p class="rec-say">組の順位表は、記録なし。</p>` : NO_RECORD;
}

export function nationalRecordsHtml(): string {
  const years = nationalYears(clubGame());
  const at = years.find((y) => y.year === picked) ?? years.find((y) => y.state === 'LIVE' || y.state === 'DONE') ?? years[0];
  return `<div class="board nr">
    <div class="bd-panel"><div class="bd-head">U-18 日本代表の成績</div><div class="nr-row nr-top"><span>年</span><span>大会</span><span>日本</span><span>勝敗</span><span>優勝</span></div><div class="nr-years pane-scroll">${years.map((y) => yearRow(y, y === at)).join('')}</div></div>
    <div class="bd-panel"><div class="bd-head">${headOf(at.year)}${at.mine ? '（監督をした大会）' : ''}</div>
      <div class="tabset">${PANES.map(([k, l]) => `<button class="${k === pane ? 'on' : ''}" data-act="rec-nt-pane" data-v="${k}">${l}</button>`).join('')}</div>
      <div class="pane-scroll nr-${at.year}-${pane}" id="nr-pane" data-key="${at.year}" data-live="${at.state === 'LIVE' ? '1' : ''}">${paneHtml(at)}</div></div>
  </div>`;
}

/** 開いたページの、見せ始める所（ページごとにクラス名を変え、main.ts が前のページの位置を引き継がないようにする）。大会の途中の日程は今の節から、ほかは上から。同じページの描き直しでは動かさない */
let shown = '';
export function bindNationalRecords(root: HTMLElement): void {
  const box = root.querySelector<HTMLElement>('#nr-pane');
  const key = box ? `${box.dataset.key}/${pane}` : '';
  if (box && key !== shown) {
    const now = root.querySelector<HTMLElement>('.nr #nt-now');
    box.scrollTop = now && box.dataset.live ? now.offsetTop - box.offsetTop - 4 : 0;
  }
  shown = key;
}

registerActions({
  'rec-nt-year': (el) => {
    picked = Number(el.dataset.v);
    requestRender();
  },
  'rec-nt-pane': (el) => {
    pane = el.dataset.v as Pane;
    requestRender();
  },
});
