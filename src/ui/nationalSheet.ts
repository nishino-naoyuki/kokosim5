import { stadiumLabel } from '../core/stadiumNames';
import './national.css';
import { toUtc, type GameDate } from '../core/calendar';
import { mercyText } from '../core/matchRules';
import { roundNameOf, stageOfMatch, U18_FORMAT, u18Dates, u18KindOf } from '../core/u18Cup';
import { REST_STEPS, u18RulesOf } from '../core/u18Rules';
import { NATION } from '../data/nations';
import { FUKUOKA_DOME, nationalVenue, TOKYO_DOME, u18Number, u18Title } from '../game/national';
import { keptTables, roundsDone, type KeptCup, type KeptGame, type KeptStanding } from '../game/nationalKept';
import { esc } from './format';

// U-18の国際大会の、日程・順位表・決まり。代表の画面（screens/national.ts）と、記録室（nationalRecords.ts）で同じものを出す

export const dayText = (d: GameDate): string => `${d.month}/${d.day}(${'日月火水木金土'[new Date(toUtc(d)).getUTCDay()]})`;
export const headOf = (year: number): string => `第${u18Number(year)}回 ${u18Title(year)}`;
export const nationName = (code: string): string => NATION.get(code)?.name ?? '未定';

function gameRow(seed: string, year: number, round: number, index: number, [a, b, sa, sb]: KeptGame): string {
  const kind = u18KindOf(year);
  const at = { round, index };
  const over = sa !== undefined && sb !== undefined;
  const side = (code: string, win: boolean) => `<span class="${win ? 'w' : ''} ${nationName(code).length > 9 ? 'long' : ''}">${nationName(code)}</span>`;
  const stage = stageOfMatch(kind, at);
  const note = stage === 'GROUP' ? `${index < U18_FORMAT[kind].size / 2 ? 'A' : 'B'}組` : stage === 'SUPER' && kind === 'ASIA' ? '' : stage === 'SUPER' ? 'スーパーラウンド' : stage === 'LOWER' ? '順位決定' : roundNameOf(kind, at);
  return `<div class="nt-game ${a === 'JPN' || b === 'JPN' ? 'jp' : ''}">${side(a, over && sa > sb)}<em>${over ? `${sa} - ${sb}` : '対'}</em>${side(b, over && sb > sa)}<small>${note && `<i class="${stage === 'SUPER' ? 'same' : ''}">${note}・</i>`}${esc(nationalVenue(seed, year, at).name)}</small></div>`;
}
/** 節の見出し。決勝の日は、3位決定戦もある */
export const roundHead = (year: number, round: number): string =>
  `${dayText(u18Dates(u18KindOf(year), year)[round])}　${roundNameOf(u18KindOf(year), { round, index: 0 }).replace(/^決勝$/, '決勝・3位決定戦')}`;
export function gamesHtml(seed: string, year: number, cup: KeptCup): string {
  const now = Math.min(roundsDone(cup), cup.games.length - 1);
  return cup.games.map((games, r) => `<div class="nt-day" ${r === now ? 'id="nt-now"' : ''}>${roundHead(year, r)}</div>${games.map((g, i) => gameRow(seed, year, r, i, g)).join('')}`).join('');
}

const table = (title: string, rows: readonly KeptStanding[], through = 0, from = 1): string => `<div><h4>${title}</h4><table class="tbl lg-table"><thead><tr><th>順</th><th>国</th><th>勝</th><th>敗</th><th>得</th><th>失</th></tr></thead><tbody>${rows.map((r, i) =>
  `<tr class="${r.code === 'JPN' ? 'sel' : ''}"><td><b>${i + from}</b></td><td class="nm"><b>${nationName(r.code)}</b>${i < through ? ' ◯' : ''}</td><td>${r.w}</td><td>${r.l}</td><td>${r.rf}</td><td>${r.ra}</td></tr>`).join('')}</tbody></table></div>`;
export const orderHtml = (order: readonly string[]): string => (order.length ? `<div><h4>最終順位</h4><table class="tbl lg-table"><tbody>${order.map((code, i) => `<tr class="${code === 'JPN' ? 'sel' : ''}"><td><b>${i + 1}位</b></td><td class="nm"><b>${nationName(code)}</b></td></tr>`).join('')}</tbody></table></div>` : '');
/** order は、終わっていれば優勝から順の国の記号 */
export function tablesHtml(year: number, cup: KeptCup, order: readonly string[]): string {
  const kind = u18KindOf(year);
  const { through } = U18_FORMAT[kind];
  const t = keptTables(kind, cup);
  return `<div class="nt-tables">${orderHtml(order)}${t.super.length ? table('スーパーラウンド（同じ組の対戦を含む）', t.super, 2) : ''}${t.lower.length ? table('順位決定ラウンド', t.lower, 0, 7) : ''}
    ${t.groups.map((g, i) => table(`${'AB'[i]}組（上位${through}か国がスーパーラウンドへ）`, g, through)).join('')}</div>`;
}

export function rulesHtml(year: number): string {
  const kind = u18KindOf(year);
  const f = U18_FORMAT[kind];
  const rules = u18RulesOf(kind);
  const dates = u18Dates(kind, year);
  const rest = [...REST_STEPS].reverse().map(([over, n], i, all) => `${over + 1}〜${all[i + 1]?.[0] ?? rules.pitchMax}球で${n}日`).join('、');
  return `<dl class="nt-rules"><dt>期間</dt><dd>${dayText(dates[0])}〜${dayText(dates.at(-1)!)}。偶数の年はアジア大会、奇数の年は世界大会</dd>
    <dt>出場国</dt><dd>${f.size * 2}か国。${f.size}か国ずつ2組に分かれる${kind === 'WORLD' ? '。アジア4、アメリカ大陸4、ヨーロッパ2、オセアニア1、アフリカ1で、アメリカ大陸とヨーロッパは予選を勝ち抜いた国が出る' : ''}</dd>
    <dt>進み方</dt><dd>①組の中で総当たり（${f.size - 1}試合） ②各組の上位${f.through}か国がスーパーラウンドへ。別の組の${f.through}か国と対戦し、同じ組どうしの成績は持ちこす${kind === 'WORLD' ? '。下位の国は同じ形で7〜12位を決める' : ''} ③1位と2位が決勝、3位と4位が3位決定戦</dd>
    <dt>球場</dt><dd>${kind === 'ASIA' ? `日本の組は${esc(stadiumLabel(TOKYO_DOME))}、もう1つの組とスーパーラウンドから先は${esc(stadiumLabel(FUKUOKA_DOME))}` : `オープニングラウンドは${esc(stadiumLabel(TOKYO_DOME))}、スーパーラウンドから先は北米の各地の球場（試合ごとに変わる）`}</dd>
    <dt>試合</dt><dd>${rules.innings}回制。同点なら${rules.tiebreak}回から無死一・二塁のタイブレーク。指名打者を使える</dd>
    <dt>コールド</dt><dd>${mercyText(rules)}（決勝を除く）</dd>
    <dt>球数制限</dt><dd>1人1日${rules.pitchMax}球まで。${rest}休む。2日続けて投げて合計41球以上なら、次の日は休む。4日続けては投げられない</dd>
    <dt>順位</dt><dd>勝ち数。並んだら、並んだ国どうしの勝敗、1回あたりの得点と失点の差、自責点での差、打率の順に比べる</dd></dl>`;
}
