import '../cup.css';
import { pitchVelocity } from '../../core/abilities';
import { toUtc, type GameDate } from '../../core/calendar';
import { battingAverage, type PlayerRecord } from '../../core/tournamentSim';
import { seasonNumber, isSeasonKind } from '../../game/season';
import { cupNumber, currentCup, koshienDrawDate, matchToday, type OwnMatch, type Qualifier } from '../../game/qualifier';
import type { GuideKind } from '../../game/guide';
import { game } from '../../game/state';
import { suspendedInfo } from '../../game/suspend';
import { rivalPlan } from '../../game/cupMatch';
import { strengthOf } from '../../game/strength';
import { go, registerActions, schoolFull, schoolName, shell, showEvent, type EventLine } from '../core';
import { esc } from '../format';
import { fullName } from '../lineupBoard';
import { recordText } from '../statTable';
import { cupRecords } from '../../game/schoolCups';
import { uniformMini } from '../uniformSvg';
import { guideButton } from '../tournamentGuide';
import { showHomeCup } from './records';

// 自校が出ている大会の画面。自校の歩みと、次の相手を見せる

const day = (d: GameDate): string => `${d.month}/${d.day}`;
const weekday = (d: GameDate): string => '日月火水木金土'[new Date(toUtc(d)).getUTCDay()];

/** 「第1回 夏の福岡大会」。県や地区の大会には回数を付けない */
function cupHead(cup: Qualifier): string {
  const no = isSeasonKind(cup.kind) ? seasonNumber(cup.kind, cup.year) : cupNumber(cup.year);
  return `${no ? `第${no}回 ` : ''}${esc(cup.title)}`;
}

function roadRow(m: OwnMatch, isNext: boolean, league = false): string {
  const who = m.bye ? (league ? '試合なし' : '不戦勝（シード・抽選）') : m.opponent ? `対 ${esc(schoolName(m.opponent.name))}` : '相手は未定';
  const mark = m.score ? `${m.score.won ? '○' : '●'} ${m.score.mine}-${m.score.theirs}` : isNext ? '次の試合' : '';
  return `<div class="${m.score ? (m.score.won ? 'win' : 'lose') : isNext ? 'now' : ''}"><b>${m.name.replace(/^シード決定戦 (\d)/, 'シード$1').replace(/^.* (ブロック決勝)$/, '$1').replace('地区 ', ' ')}</b><span>${day(m.date)}</span><span>${who}</span><em>${mark}</em></div>`;
}

/** 次の相手の、先発投手と、今大会でいちばん打っている打者 */
function scouting(cup: Qualifier, m: OwnMatch): string {
  const foe = m.opponent;
  if (!foe) return '<p class="rec-say">前の回の試合が終わると、相手が決まります。</p>';
  const { roster } = cup.sim.squads.get(foe.id)!;
  const { starters } = rivalPlan(game(), cup, { ...m, opponent: foe });
  const power = strengthOf(game(), foe);
  const records = cupRecords(game(), cup.kind, [foe]);
  const man = (id: string) => roster.find((p) => p.id === id)!;
  const ace = man(starters.find((l) => l.pos === 'P')!.playerId);
  const average = (r: PlayerRecord | undefined) => (r && battingAverage(r.bat)) ?? -1;
  const best = starters.filter((l) => l.pos !== 'P').map((l) => man(l.playerId))
    .sort((a, b) => average(records.get(b.id)) - average(records.get(a.id)) || b.abilities.power + b.abilities.contact - a.abilities.power - a.abilities.contact)[0];
  const line = (id: string, asPitcher: boolean) => recordText(records.get(id), asPitcher) || (cup.stageId === 'MAIN' && cup.earlier?.length ? `${cup.stage}では初登場` : cup.stageId && cup.stageId !== 'MAIN' && cup.stageId !== 'PRE' ? '' : '今大会は初登場');
  return `<div class="cup-foe">${uniformMini(foe.uniform, 52)}<b>${esc(schoolFull(foe.name))}${foe.prefecture !== game().school.prefecture ? `<small>（${esc(foe.prefecture)}）</small>` : ''}</b><span>${power.rank}ランク・総合${power.total}（自校${strengthOf(game(), game().school).total}）</span></div>
    <dl class="cup-men">
      <dt>先発予想</dt><dd>${fullName(ace)}（${ace.grade}年）最速${Math.round(pitchVelocity(ace.abilities.arm, ace.abilities.form, ace.traits))}km/h${[line(ace.id, true)].filter(Boolean).map((t) => `・${t}`).join('')}</dd>
      <dt>注目</dt><dd>${fullName(best)}（${best.grade}年）${line(best.id, false)}</dd></dl>`;
}

function sidePanel(cup: Qualifier): string {
  const { next } = cup;
  const due = !!matchToday(game());
  const bracket = `<button class="btn" data-act="cup-bracket">${cup.sim.bracket.league ? '順位表' : 'トーナメント表'}</button>${guideButton(cup.kind as GuideKind, undefined, '📖 ガイド')}`;
  if (next) {
    return `<div class="bd-panel"><div class="bd-head">${next.name} ${day(next.date)}（${weekday(next.date)}）${due ? '・本日' : ''}</div>
      <div class="cup-side pane-scroll"><div class="cup-count">${esc(cup.count ?? `${cup.goal}まで あと${cup.dates.length - next.round}勝`)}</div>${scouting(cup, next)}</div>
      <div class="bd-btns">${bracket}${due ? `<button class="btn-playball" data-act="${suspendedInfo(game()) ? 'resume-match' : 'cup-play'}">⚾ ${suspendedInfo(game()) ? '試合の続きから' : '試合へ'} ▶</button>` : '<button class="btn-playball" data-act="advance">日程を進める ▶</button>'}</div></div>`;
  }
  if (isSeasonKind(cup.kind)) return seasonPanel(cup, bracket);
  const champ = cup.status === 'CHAMPION';
  const lost = cup.path.at(-1)!;
  const national = cup.kind === 'KOSHIEN';
  const winner = cup.sim.bracket.matches.at(-1)![0].winner;
  return `<div class="bd-panel"><div class="bd-head">${champ ? '優勝' : '大会終了'}</div>
    <div class="cup-side pane-scroll"><div class="cup-count">${champ ? (national ? '🏆 全国制覇！' : '🏆 甲子園出場決定！') : `${lost.name}で敗れました`}</div>
      <p class="rec-say">${champ
        ? national
          ? `第${cupNumber(cup.year)}回 全国高校野球選手権大会で優勝し、全国の頂点に立ちました。`
          : `第${cupNumber(cup.year)}回 全国高校野球選手権大会への出場を決めました。組み合わせの抽選は、${day(koshienDrawDate(cup.year))}です。`
        : winner ? `優勝は、${esc(schoolFull(winner.name))}でした。` : '大会は、このあとも日程どおりに続きます。結果はトーナメント表で見られます。'}</p></div>
    <div class="bd-btns">${bracket}<button class="btn-playball" data-act="go" data-to="main">グラウンドへ ▶</button></div></div>`;
}

/** 春季・秋季・神宮・選抜で、次の試合がないとき（次の段階を待つ間と、大会を終えたあと） */
function seasonPanel(cup: Qualifier, bracket: string): string {
  const head = { ALIVE: '', WAIT: '次の組み合わせ待ち', THROUGH: '上の大会へ', CHAMPION: '優勝', OUT: '大会終了' }[cup.status];
  const last = [...(cup.earlier ?? []), ...cup.path].filter((m) => m.score).at(-1);
  const winner = cup.stageId === 'MAIN' ? cup.sim.bracket.matches.at(-1)![0].winner : null;
  const big = cup.status === 'CHAMPION' ? (cup.kind === 'SENBATSU' ? '🏆 全国制覇！' : `🏆 ${esc(cup.title)} 優勝！`)
    : cup.status === 'THROUGH' ? '🎉 出場決定！' : cup.status === 'WAIT' ? `${esc(cup.upcoming!.label)}へ` : last?.score?.won ? '大会を終えました' : `${last?.name ?? ''}で敗れました`;
  const say = [cup.news, cup.status === 'OUT' && winner ? `優勝は、${esc(schoolFull(winner.name))}でした。` : '', cup.status === 'OUT' && !winner ? '大会は、このあとも日程どおりに続きます。結果はトーナメント表で見られます。' : ''].filter(Boolean);
  return `<div class="bd-panel"><div class="bd-head">${head}</div>
    <div class="cup-side pane-scroll"><div class="cup-count">${big}</div>${say.map((t) => `<p class="rec-say">${t}</p>`).join('')}</div>
    <div class="bd-btns">${bracket}${cup.status === 'WAIT' ? '<button class="btn-playball" data-act="advance">日程を進める ▶</button>' : '<button class="btn-playball" data-act="go" data-to="main">グラウンドへ ▶</button>'}</div></div>`;
}

export function renderCup(): string {
  const cup = currentCup(game());
  if (!cup) return shell('main', null, '<div class="fit"><p class="rec-say">いま行われている大会はありません。</p></div>');
  const { path, next } = cup;
  return shell('main', null, `<div class="fit"><div class="board cup-board">
    <div class="bd-panel"><div class="bd-head">${cupHead(cup)}${cup.stage && cup.stage !== '本戦' && cup.stage !== '本大会' ? `　${esc(cup.stage)}` : ''}（${cup.sim.bracket.slots.filter(Boolean).length}校）</div>
      <div class="cup-road pane-scroll${cup.stageId || cup.sim.bracket.zoned ? ' staged' : ''}">${(cup.earlier ?? []).filter((m) => m.score).map((m) => roadRow(m, false)).join('')}${path.map((m) => roadRow(m, m.round === next?.round, cup.sim.bracket.league)).join('')}${cup.stageId && !path.length ? '<p class="rec-say">うちは予選を免除されています。次の段階から登場します。</p>' : ''}</div></div>
    ${sidePanel(cup)}
  </div></div>`);
}

/** 公式戦を終えて大会の画面に戻ったときの、マネージャーのひとこと */
export function announceCupResult(): void {
  const cup = currentCup(game());
  const last = cup && [...(cup.earlier ?? []), ...cup.path].filter((m) => m.score).sort((a, b) => toUtc(a.date) - toUtc(b.date)).at(-1);
  if (!cup || !last) return;
  const { mine, theirs, won } = last.score!;
  const lines: EventLine[] = [[`${last.name}、${esc(schoolFull(last.opponent!.name))}に${mine}対${theirs}で${won ? '勝ちました！' : '敗れました…。'}`, won ? 'JOY' : 'SAD']];
  if (isSeasonKind(cup.kind)) lines.push(...seasonLines(cup, won));
  else if (cup.status === 'CHAMPION') lines.push([cup.kind === 'KOSHIEN' ? '監督、優勝です！！ 全国制覇です！！ みんな、本当によくやりました…！' : `監督、${esc(cup.title)}優勝です！ 夏の甲子園への出場が決まりました！！`, 'TEARS']);
  else if (cup.next) lines.push(`次は${day(cup.next.date)}の${cup.next.name}です。${cup.next.opponent ? `相手は${esc(schoolFull(cup.next.opponent.name))}に決まりました。` : ''}`);
  else lines.push(['今年の夏は終わりましたが、みんな最後まであきらめませんでした。この悔しさを、次につなげましょう。', 'TEARS']);
  showEvent(lines);
}

function seasonLines(cup: Qualifier, won: boolean): EventLine[] {
  const news = cup.news ? esc(cup.news) : '';
  if (cup.status === 'CHAMPION') return [[cup.kind === 'SENBATSU' ? '監督、優勝です！！ 春の全国制覇です！！ みんな、本当によくやりました…！' : `監督、${esc(cup.title)}で優勝です！！`, 'TEARS'], ...(news ? [[news, 'JOY'] as const] : [])];
  if (cup.status === 'THROUGH') return [[news, 'JOY']];
  if (cup.status === 'WAIT') return [[news, won ? 'SMILE' : 'WORRY']];
  if (cup.next) return [`次は${day(cup.next.date)}の${cup.next.name}です。${cup.next.opponent ? `相手は${esc(schoolFull(cup.next.opponent.name))}に決まりました。` : ''}`];
  return [[cup.kind === 'SENBATSU' ? '春の甲子園は終わりました。次は夏です。もう一度、あの舞台に戻りましょう。' : cup.kind.startsWith('SPRING') ? '春の大会は終わりました。ここで見つけた課題を、夏までに直していきましょう。' : news || '秋の大会は終わりました。長い冬に力をつけて、春に見返しましょう。', 'CALM']];
}

registerActions({
  'cup-play': () => go('match'),
  'cup-bracket': () => {
    showHomeCup();
    go('records');
  },
});
