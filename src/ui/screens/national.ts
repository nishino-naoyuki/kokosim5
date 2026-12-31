import '../national.css';
import { toUtc, type GameDate } from '../../core/calendar';
import { overall } from '../../core/lineup';
import { mercyText } from '../../core/matchRules';
import { MIN_PITCHERS, PICK_GROUPS, pickProblem, type Candidate } from '../../core/nationPick';
import { codeOf, JAPAN_ID, NATION_SQUAD } from '../../core/nationTeam';
import { matchKey, tournamentRecords } from '../../core/tournamentSim';
import type { BracketMatch } from '../../core/tournament';
import type { Player } from '../../core/types';
import { REST_STEPS, u18RulesOf } from '../../core/u18Rules';
import { roundNameOf, squadLevel, stageOfMatch, U18_FORMAT, u18Dates, u18KindOf, type Standing, type U18Run } from '../../core/u18Cup';
import { NATION } from '../../data/nations';
import { nationUniform, type WearSide } from '../../data/nationKits';
import {
  answerOffer, candidatesOf, candidatesReady, decidePick, dressedFoe, japanAllowed, nationalCup, nationalHold, nationalRun, nationalToday, nationalVenue, suggestPick, u18Number, u18Title, wearOf,
} from '../../game/national';
import { clubGame, setNationalView, touch } from '../../game/state';
import { suspendedInfo, suspendedNational } from '../../game/suspend';
import { closeModal, go, openModal, registerActions, requestRender, schoolFull, shell, showEvent, toast, type EventLine } from '../core';
import { esc, POS_JA, rankOverall } from '../format';
import { fullName, tone } from '../lineupBoard';
import { playerPanel } from '../playerPanel';
import { recordText } from '../statTable';
import { uniformMini } from '../uniformSvg';

// 日本代表の画面。監督の依頼への返事、20人の選考、アジア大会・世界大会の日程と順位

const day = (d: GameDate): string => `${d.month}/${d.day}(${'日月火水木金土'[new Date(toUtc(d)).getUTCDay()]})`;
const nation = (id: string): string => NATION.get(codeOf(id))!.name;
const rank = (p: Player): string => `<span class="nt-rank">${rankOverall(overall(p))}</span>`;
/** 国の力。戦力（各20点満点）は上限に並ぶので、選手の総合の平均で比べる */
const levelText = (men: readonly Player[]): string => squadLevel(men).toFixed(1);
const headOf = (year: number): string => `第${u18Number(year)}回 ${u18Title(year)}`;

type Tab = 'GAMES' | 'TABLE' | 'TEAM' | 'RULES' | 'PAST';
const TABS: readonly (readonly [Tab, string])[] = [['GAMES', '日程・結果'], ['TABLE', '順位表'], ['TEAM', '日本代表'], ['RULES', '大会の決まり'], ['PAST', '歴代の成績']];
let tab: Tab = 'GAMES';

// ---------------------------------------------------------------------------
// 1. 監督の依頼
// ---------------------------------------------------------------------------
function offerHtml(year: number): string {
  const kind = u18KindOf(year);
  const [first, last] = [u18Dates(kind, year)[0], u18Dates(kind, year).at(-1)!];
  const spring = clubGame().national!.by === 'SENBATSU';
  return `<div class="nt-offer"><small>${spring ? '春の選抜' : '夏の甲子園'} 優勝監督のあなたへ</small><h2>U-18日本代表の監督をお願いします</h2>
    <p>${headOf(year)}（${day(first)}〜${day(last)}）で、日本代表の指揮をとってください。引き受けると、${spring ? '夏の甲子園のあと（8月23日）に、' : 'このあとすぐに、'}全国の候補から${NATION_SQUAD}人を選びます。<br>断っても、チームへの影響はありません。日本代表は別の監督で戦います。</p>
    <div><button class="btn" data-act="nt-decline">今回は断る</button><button class="btn gold" data-act="nt-accept">引き受ける ▶</button></div></div>`;
}

// ---------------------------------------------------------------------------
// 2. 20人の選考
// ---------------------------------------------------------------------------
type PosFilter = 'ALL' | 'P' | 'C' | 'IF' | 'OF' | 'OWN';
const FILTERS: readonly (readonly [PosFilter, string])[] = [['ALL', '全員'], ['P', '投'], ['C', '捕'], ['IF', '内'], ['OF', '外'], ['OWN', '自校']];
let filter: PosFilter = 'ALL';
let chosen: Set<string> | null = null;
let seen = '';
const fitsFilter = (c: Candidate): boolean => {
  const i = (['P', 'C', 'IF', 'OF'] as PosFilter[]).indexOf(filter);
  return i >= 0 ? PICK_GROUPS[i][2](c.player) : filter !== 'OWN' || c.schoolId === clubGame().school.id;
};

function pickHtml(year: number): string {
  const s = clubGame();
  const { list, records } = candidatesOf(s);
  chosen ??= new Set();
  const mine = chosen;
  const men = list.filter((c) => mine.has(c.player.id));
  const at = list.find((c) => c.player.id === seen);
  const own = (c: Candidate) => (c.schoolId === s.school.id ? '<i class="nt-own">自校</i> ' : '');
  const why = pickProblem(men.map((c) => c.player));
  return `<div class="nt"><div class="board nt-pick">
    <div class="bd-panel"><div class="bd-head">${headOf(year)} 代表候補 ${list.length}人</div>
      <div class="tabset nt-filter">${FILTERS.map(([v, l]) => `<button class="${v === filter ? 'on' : ''}" data-act="nt-filter" data-v="${v}">${l}</button>`).join('')}</div>
      <div class="nt-list pane-scroll" id="nt-list">${list.filter(fitsFilter).map((c) => {
    const p = c.player;
    const inside = mine.has(p.id);
    return `<div class="nt-man ${tone(p)} ${inside ? 'in' : ''} ${p.id === seen ? 'on' : ''}"><span class="pos">${POS_JA[p.position]}</span>
        <button class="who" data-act="nt-see" data-id="${p.id}"><b>${fullName(p)}</b><small>${own(c)}${esc(schoolFull(c.school))} ${p.grade}年</small></button>${rank(p)}
        <button class="chk" data-act="nt-toggle" data-id="${p.id}" aria-pressed="${inside}" aria-label="${esc(p.name.family)}を${inside ? '外す' : '選ぶ'}">${inside ? '✓' : '＋'}</button></div>`;
  }).join('') || '<p class="nt-help">この守備位置の候補はいません。</p>'}</div></div>
    <div class="bd-panel"><div class="bd-head">選んだ選手 ${men.length}/${NATION_SQUAD}人</div>
      <div class="nt-count">${PICK_GROUPS.map(([label, , fits], i) => {
    const n = men.filter((c) => fits(c.player)).length;
    return `<span class="${!i && n < MIN_PITCHERS ? 'ng' : ''}">${label}<b>${n}</b>${i ? '自由' : `${MIN_PITCHERS}人〜`}</span>`;
  }).join('')}</div>
      <div class="nt-chosen pane-scroll">${PICK_GROUPS.flatMap(([, , fits]) => men.filter((c) => fits(c.player))).map((c) => `<button class="${tone(c.player)} ${c.player.id === seen ? 'on' : ''}" data-act="nt-see" data-id="${c.player.id}"><span>${POS_JA[c.player.position]}</span><b>${fullName(c.player)}</b>${rank(c.player)}</button>`).join('') || '<p class="nt-help">＋を押すと、ここに入ります。</p>'}</div></div>
    <div class="bd-panel"><div class="bd-head">${at ? `${esc(schoolFull(at.school))}（${esc(at.prefecture)}）` : '選手の能力'}</div>
      <div class="bd-info pane-scroll">${at
    ? playerPanel({ player: at.player, tag: POS_JA[at.player.position], pos: at.player.position, uniform: nationUniform('JPN'), stats: [], statNote: recordText(records.get(at.player.id), at.player.position === 'P') ? `夏の甲子園：${recordText(records.get(at.player.id), at.player.position === 'P')}` : '夏の甲子園の成績はありません' })
    : '<p class="nt-help">選手の名前を押すと、能力と夏の甲子園の成績が出ます。<br>＋で代表に選び、✓で外します。<br>投手は${MIN_PITCHERS}人以上。ほかの人数は自由です。</p>'}</div>
      <div class="bn-foot"><button class="btn" data-act="nt-auto">おまかせ</button><button class="btn gold" data-act="nt-ask" ${why ? `title="${esc(why)}"` : ''}>決定 ▶</button></div></div>
  </div></div>`;
}

// ---------------------------------------------------------------------------
// 3. 大会
// ---------------------------------------------------------------------------
function gameRow(run: U18Run, year: number, m: BracketMatch): string {
  const g = run.results.get(matchKey(m));
  const side = (t: BracketMatch['a'], win: boolean) => `<span class="${win ? 'w' : ''}">${t ? nation(t.id) : '未定'}</span>`;
  const jp = m.a?.id === JAPAN_ID || m.b?.id === JAPAN_ID;
  const stage = stageOfMatch(run.kind, m);
  const note = stage === 'GROUP' ? `${m.index < U18_FORMAT[run.kind].size / 2 ? 'A' : 'B'}組`   : stage === 'SUPER' && run.kind === 'ASIA' ? '' : stage === 'SUPER' ? 'スーパーラウンド' : stage === 'LOWER' ? '順位決定' : roundNameOf(run.kind, m);
  return `<div class="nt-game ${jp ? 'jp' : ''}">${side(m.a, !!g && g.scoreA > g.scoreB)}<em>${g ? `${g.scoreA} - ${g.scoreB}` : '対'}</em>${side(m.b, !!g && g.scoreB > g.scoreA)}<small>${note && `${note}・`}${esc(nationalVenue(clubGame().worldSeed, year, m).name)}</small></div>`;
}
const gamesHtml = (run: U18Run, year: number): string => u18Dates(run.kind, year).map((d, r) =>
  `<div class="nt-day" ${r === Math.min(run.played, run.bracket.rounds - 1) ? 'id="nt-now"' : ''}>${day(d)}　${roundNameOf(run.kind, run.bracket.matches[r][0]).replace(/^決勝$/, '決勝・3位決定戦')}</div>${run.bracket.matches[r].map((m) => gameRow(run, year, m)).join('')}`).join('');

const table = (title: string, rows: readonly Standing[], through = 0, from = 1): string => `<div><h4>${title}</h4><table class="tbl lg-table"><thead><tr><th>順</th><th>国</th><th>勝</th><th>敗</th><th>得</th><th>失</th></tr></thead><tbody>${rows.map((r, i) =>
  `<tr class="${r.id === JAPAN_ID ? 'sel' : ''}"><td><b>${i + from}</b></td><td class="nm"><b>${nation(r.id)}</b>${i < through ? ' ◯' : ''}</td><td>${r.w}</td><td>${r.l}</td><td>${r.rf}</td><td>${r.ra}</td></tr>`).join('')}</tbody></table></div>`;
function tablesHtml(run: U18Run): string {
  const { through } = U18_FORMAT[run.kind];
  const order = run.order.length ? `<div><h4>最終順位</h4><table class="tbl lg-table"><tbody>${run.order.map((id, i) => `<tr class="${id === JAPAN_ID ? 'sel' : ''}"><td><b>${i + 1}位</b></td><td class="nm"><b>${nation(id)}</b></td></tr>`).join('')}</tbody></table></div>` : '';
  return `<div class="nt-tables">${order}${run.super.length ? table('スーパーラウンド（同じ組の対戦を含む）', run.super, 2) : ''}${run.lower.length ? table('順位決定ラウンド', run.lower, 0, 7) : ''}
    ${run.groups.map((g, i) => table(`${'AB'[i]}組（上位${through}か国がスーパーラウンドへ）`, g, through)).join('')}</div>`;
}

export function rulesHtml(year: number): string {
  const kind = u18KindOf(year);
  const f = U18_FORMAT[kind];
  const rules = u18RulesOf(kind);
  const dates = u18Dates(kind, year);
  const rest = [...REST_STEPS].reverse().map(([over, n], i, all) => `${over + 1}〜${all[i + 1]?.[0] ?? rules.pitchMax}球で${n}日`).join('、');
  return `<dl class="nt-rules"><dt>期間</dt><dd>${day(dates[0])}〜${day(dates.at(-1)!)}。偶数の年はアジア大会、奇数の年は世界大会</dd>
    <dt>出場国</dt><dd>${f.size * 2}か国。${f.size}か国ずつ2組に分かれる${kind === 'WORLD' ? '。アジア4、アメリカ大陸4、ヨーロッパ2、オセアニア1、アフリカ1で、アメリカ大陸とヨーロッパは予選を勝ち抜いた国が出る' : ''}</dd>
    <dt>進み方</dt><dd>①組の中で総当たり（${f.size - 1}試合） ②各組の上位${f.through}か国がスーパーラウンドへ。別の組の${f.through}か国と対戦し、同じ組どうしの成績は持ちこす${kind === 'WORLD' ? '。下位の国は同じ形で7〜12位を決める' : ''} ③1位と2位が決勝、3位と4位が3位決定戦</dd>
    <dt>球場</dt><dd>${kind === 'ASIA' ? '日本の組は東京ドーム、もう1つの組とスーパーラウンドから先はみずほPayPayドーム福岡' : 'オープニングラウンドは東京ドーム、スーパーラウンドから先はMLBの球場（試合ごとに変わる）'}</dd>
    <dt>試合</dt><dd>${rules.innings}回制。同点なら${rules.tiebreak}回から無死一・二塁のタイブレーク。指名打者を使える</dd>
    <dt>コールド</dt><dd>${mercyText(rules)}（決勝を除く）</dd>
    <dt>球数制限</dt><dd>1人1日${rules.pitchMax}球まで。${rest}休む。2日続けて投げて合計41球以上なら、次の日は休む。4日続けては投げられない</dd>
    <dt>順位</dt><dd>勝ち数。並んだら、並んだ国どうしの勝敗、1回あたりの得点と失点の差、自責点での差、打率の順に比べる</dd></dl>`;
}

function pastHtml(): string {
  const past = [...(clubGame().nationalPast ?? [])].reverse();
  if (!past.length) return '<p class="nt-help">まだ大会は行われていません。夏の甲子園が終わったあとに、毎年行われます。</p>';
  return `<table class="tbl lg-table"><thead><tr><th>年</th><th>大会</th><th>優勝</th><th>決勝</th><th>2位</th><th>3位</th><th>日本</th></tr></thead><tbody>${past.map((r) => {
    const name = (i: number) => NATION.get(r.order[i])!.name;
    return `<tr><td>${r.year}</td><td>${headOf(r.year)}</td><td><b>${name(0)}</b></td><td>${r.score}</td><td>${name(1)}</td><td>${name(2)}</td><td><b>${r.order.indexOf('JPN') + 1}位</b>${r.mine ? ' <i class="nt-own">監督</i>' : ''}</td></tr>`;
  }).join('')}</tbody></table>`;
}

function teamHtml(): string {
  const s = clubGame();
  const n = s.national!;
  const run = nationalRun(s)!;
  const records = tournamentRecords(run);
  const allowed = japanAllowed(s);
  const men = [...n.team!.roster].sort((a, b) => n.team!.jersey[a.id] - n.team!.jersey[b.id]);
  const at = men.find((p) => p.id === seen);
  const from = (p: Player) => n.team!.from[p.id];
  return `<div class="board nt-two"><div class="bd-panel"><div class="bd-head">日本代表の${men.length}人${n.status === 'PICKED' ? '' : '（別の監督が選んだ代表）'}</div><div class="nt-team pane-scroll">${men.map((p) => `<div class="nt-man ${tone(p)} ${p.id === seen ? 'on' : ''}" style="grid-template-columns:34px minmax(0,1fr) auto;padding-right:6px"><span class="pos">${POS_JA[p.position]}</span>
      <button class="who" data-act="nt-see" data-id="${p.id}"><b>${n.team!.jersey[p.id]}　${fullName(p)}</b><small>${from(p).schoolId === s.school.id ? '<i class="nt-own">自校</i> ' : ''}${esc(schoolFull(from(p).school))}</small></button>${p.position === 'P' && n.status === 'PICKED' && !run.order.length ? `<small>${allowed[p.id] ? `残${allowed[p.id]}球` : '休み'}</small>` : rank(p)}</div>`).join('')}</div></div>
    <div class="bd-panel"><div class="bd-head">選手の能力</div><div class="bd-info pane-scroll">${at ? playerPanel({ player: at, tag: `#${n.team!.jersey[at.id]}`, pos: at.position, uniform: nationUniform('JPN', wearOf(s)), stats: [], statNote: recordText(records.get(at.id), at.position === 'P') ? `この大会：${recordText(records.get(at.id), at.position === 'P')}` : 'この大会の成績は、まだありません' }) : '<p class="nt-help">選手を押すと、能力とこの大会の成績が出ます。<br>「残○球」は、今日投げられる球数です。</p>'}</div></div></div>`;
}

/** 日本が着るユニフォームを選ぶ。相手は、もう一方を着る */
const wearHtml = (now: WearSide): string => `<div class="nt-wear"><span>日本の<br>ユニフォーム</span>${([['HOME', 'ホーム'], ['AWAY', 'ビジター']] as const).map(([k, label]) => `<button class="${k === now ? 'on' : ''}" aria-pressed="${k === now}" data-act="nt-wear" data-v="${k}">${uniformMini(nationUniform('JPN', k), 26)}${label}</button>`).join('')}</div>`;

function sideHtml(year: number): string {
  const s = clubGame();
  const run = nationalRun(s)!;
  const cup = nationalCup(s)!;
  const due = nationalToday(s);
  const { next } = cup;
  const forward = `<button class="btn-playball" data-act="advance">日程を進める ▶</button>`;
  if (next) {
    const foe = next.opponent;
    const m = foe && run.bracket.matches[next.round].find((x) => x.a?.id === JAPAN_ID || x.b?.id === JAPAN_ID)!;
    const held = suspendedInfo(s) && suspendedNational(s);
    return `<div class="bd-panel"><div class="bd-head">${next.name} ${day(next.date)}${due ? '・本日' : ''}</div>
      <div class="cup-side pane-scroll">${foe ? `<div class="cup-foe">${uniformMini(dressedFoe(s, foe).uniform, 52)}<b>${esc(foe.name)}</b><span>総合の平均 ${levelText(run.squads.get(foe.id)!.roster)}（日本 ${levelText(s.national!.team!.roster)}）</span></div>${held ? '' : wearHtml(wearOf(s))}<p class="rec-say">${esc(NATION.get(codeOf(foe.id))!.note)}</p><p class="rec-say">球場：${esc(nationalVenue(s.worldSeed, year, m!).name)}</p>` : '<p class="rec-say">相手は、前の試合が終わると決まります。</p>'}</div>
      <div class="bd-btns">${due ? `<button class="btn" data-act="nt-order">オーダー</button><button class="btn-playball" data-act="${held ? 'resume-match' : 'nt-play'}">⚾ ${held ? '試合の続きから' : '試合へ'} ▶</button>` : `<button class="btn" data-act="nt-order">オーダー</button>${forward}`}</div></div>`;
  }
  const place = run.order.indexOf(JAPAN_ID) + 1;
  return `<div class="bd-panel"><div class="bd-head">${run.order.length ? '大会終了' : '開催中'}</div><div class="cup-side pane-scroll">
      <div class="cup-count">${place === 1 ? '🏆 日本が優勝！' : place ? `日本は${place}位` : run.played ? '大会が行われています' : '開幕を待っています'}</div>
      <p class="rec-say">${run.order.length ? `優勝は、${nation(run.order[0])}でした。` : cup.status === 'OUT' ? '日本の試合は、すべて終わりました。' : ''}${s.national!.status === 'PICKED' ? '' : '今年の日本代表は、別の監督が率いています。甲子園で優勝すると、監督の依頼が来ます。'}</p></div>
    <div class="bd-btns"><button class="btn-playball" data-act="go" data-to="main">グラウンドへ ▶</button></div></div>`;
}

export function renderNational(): string {
  const s = clubGame();
  const { year } = s.date;
  const hold = nationalHold(s);
  if (hold === 'OFFER') return shell('national', null, `<div class="fit">${offerHtml(year)}</div>`);
  if (hold === 'PICK' && !candidatesReady(s)) {
    // 知らせを先に描いてから計算する
    setTimeout(() => {
      candidatesOf(s);
      if (location.hash === '#/national') requestRender();
    }, 60);
    return shell('national', null, '<div class="fit"><div class="adv-wait">全国の候補を集めています…</div></div>');
  }
  if (hold === 'PICK') return shell('national', null, `<div class="fit">${pickHtml(year)}</div>`);
  const run = s.national?.year === year ? nationalRun(s) : null;
  const wait = s.national?.year === year && s.national.status === 'ACCEPTED' ? '監督を引き受けました。8月23日に、代表の20人を選びます。' : '夏か春の甲子園で優勝すると、日本代表の監督の依頼が来ます。';
  const single = (title: string, html: string) => `<div class="board nt-one"><div class="bd-panel"><div class="bd-head">${title}</div><div class="pane-scroll">${html}</div></div></div>`;
  const none = (what: string) => single(headOf(year), `<p class="nt-help">${what}は、大会が近づくと出ます（代表が決まるのは8月23日）。<br>${wait}</p>`);
  const body = tab === 'RULES' ? single(`${headOf(year)}の決まり`, rulesHtml(year))
    : tab === 'PAST' ? single('歴代の成績', pastHtml())
      : !run ? none(TABS.find(([k]) => k === tab)![1])
        : tab === 'TEAM' ? teamHtml()
          : `<div class="board nt-two"><div class="bd-panel"><div class="bd-head">${headOf(year)}</div><div class="pane-scroll">${tab === 'GAMES' ? gamesHtml(run, year) : tablesHtml(run)}</div></div>${sideHtml(year)}</div>`;
  return shell('national', null, `<div class="fit"><div class="nt"><div class="tabset">${TABS.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-act="nt-tab" data-v="${k}">${l}</button>`).join('')}</div>${body}</div></div>`);
}
/** 日程の一覧を、今の節まで送る */
export const bindNational = (): void => {
  const now = document.getElementById('nt-now');
  const box = now?.closest<HTMLElement>('.pane-scroll');
  if (now && box) box.scrollTop = now.offsetTop - box.offsetTop - 4;
};
/** 確認用：開くページを決める */
export const showNationalTab = (v: string): void => { if (TABS.some(([k]) => k === v)) tab = v as Tab; };

/** 代表の試合を終えて戻ったときの、マネージャーのひとこと */
export function announceNational(): void {
  const s = clubGame();
  const cup = nationalCup(s);
  const last = cup?.path.filter((m) => m.score).at(-1);
  if (!cup || !last) return;
  const { mine, theirs, won } = last.score!;
  const lines: EventLine[] = [[`${last.name}、${esc(last.opponent!.name)}に${mine}対${theirs}で${won ? '勝ちました！' : '敗れました…。'}`, won ? 'JOY' : 'SAD']];
  const place = nationalRun(s)!.order.indexOf(JAPAN_ID) + 1;
  if (place === 1) lines.push([`監督、${esc(cup.title)}で<b>優勝</b>です！！ ${cup.kind === 'WORLD' ? '世界一' : 'アジアの頂点'}です！！`, 'TEARS']);
  else if (place) lines.push([`日本は${place}位でした。監督、日本代表の指揮、おつかれさまでした。学校のみんなも待っていますよ。`, 'SMILE']);
  else if (cup.next) lines.push(`次は${day(cup.next.date)}の${cup.next.name}です。${cup.next.opponent ? `相手は${esc(cup.next.opponent.name)}に決まりました。` : ''}`);
  else lines.push(['日本の試合は、これで終わりました。監督、おつかれさまでした。', 'CALM']);
  showEvent(lines);
}

/** 内訳は自由だが、試合で困りそうなときは、決める前に知らせる */
function thin(men: readonly Player[]): string {
  const [, catchers, inner, outer] = PICK_GROUPS.map(([, , fits]) => men.filter(fits).length);
  const notes = [
    !catchers ? '捕手がいません。' : '', inner < 4 ? `内野手が${inner}人です。` : '', outer < 3 ? `外野手が${outer}人です。` : '',
  ].filter(Boolean);
  return notes.length ? `<p class="warn">${notes.join('')}足りない位置は、ほかの選手が守ります。</p>` : '';
}
const keepScroll = (id: string, act: () => void): void => {
  const at = document.getElementById(id)?.scrollTop ?? 0;
  act();
  const box = document.getElementById(id);
  if (box) box.scrollTop = at;
};

registerActions({
  'nt-tab': (el) => {
    tab = el.dataset.v as Tab;
    requestRender();
  },
  'nt-accept': () => {
    if (!answerOffer(clubGame(), true)) return;
    chosen = null;
    touch();
    requestRender();
    if (!nationalHold(clubGame())) toast('引き受けました。代表の選考は、夏の甲子園のあとです');
  },
  'nt-decline': () => openModal(`<div class="modal-back" data-act="close-modal-bg"><div class="bn-ask"><h2>監督の依頼を断りますか？</h2><p>今年の日本代表は、別の監督が率います。あとから引き受けることはできません。</p>
    <div><button class="btn" data-act="close-modal">戻る</button><button class="btn gold" data-act="nt-decline-go">断る</button></div></div></div>`),
  'nt-decline-go': () => {
    closeModal();
    if (answerOffer(clubGame(), false)) touch();
    go('main');
    toast('監督の依頼を断りました');
  },
  'nt-filter': (el) => {
    filter = el.dataset.v as PosFilter;
    requestRender();
  },
  'nt-see': (el) => {
    seen = el.dataset.id!;
    keepScroll('nt-list', requestRender);
  },
  'nt-toggle': (el) => {
    const id = el.dataset.id!;
    seen = id;
    if (!chosen!.delete(id)) {
      if (chosen!.size >= NATION_SQUAD) return toast(`${NATION_SQUAD}人選んでいます。だれかを外してから選んでください`);
      chosen!.add(id);
    }
    keepScroll('nt-list', requestRender);
  },
  'nt-auto': () => {
    chosen = new Set(suggestPick(clubGame()));
    requestRender();
    toast(`おすすめの${NATION_SQUAD}人にしました`);
  },
  'nt-ask': () => {
    const men = candidatesOf(clubGame()).list.filter((c) => chosen!.has(c.player.id));
    const why = pickProblem(men.map((c) => c.player));
    if (why) return toast(why);
    const own = men.filter((c) => c.schoolId === clubGame().school.id);
    openModal(`<div class="modal-back" data-act="close-modal-bg"><div class="bn-ask"><h2>この${NATION_SQUAD}人で決めますか？</h2>
      <p>${own.length ? `自校からは <b>${own.map((c) => fullName(c.player)).join('、')}</b> が選ばれます。大会が終わるまで、学校の練習は休みになります。` : '自校の選手は、入っていません。'}</p>${thin(men.map((c) => c.player))}<p>決めたあとは、入れ替えられません。</p>
      <div><button class="btn" data-act="close-modal">選び直す</button><button class="btn gold" data-act="nt-decide">決定 ▶</button></div></div></div>`);
  },
  'nt-decide': () => {
    const why = decidePick(clubGame(), [...chosen!]);
    closeModal();
    if (why) return toast(why);
    chosen = null;
    seen = '';
    tab = 'TEAM';
    touch();
    requestRender();
    toast('日本代表が決まりました');
  },
  'nt-wear': (el) => {
    clubGame().national!.wear = el.dataset.v as WearSide;
    touch();
    requestRender();
  },
  'nt-order': () => {
    if (setNationalView(true)) go('order');
  },
  'nt-play': () => {
    if (setNationalView(true)) go('match');
  },
});
