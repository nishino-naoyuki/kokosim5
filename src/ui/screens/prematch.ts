import { stadiumName } from '../../render/stadiumName';
import { pitchVelocity } from '../../core/abilities';
import { isNationId } from '../../core/nationTeam';
import { squadLevel } from '../../core/u18Cup';
import { mercyText, rulesOf } from '../../core/matchRules';
import { POWER_LABELS } from '../../core/schoolPower';
import { type SchoolEntry } from '../../core/schools';
import type { Player, Position, UniformDesign } from '../../core/types';
import {
  billingLabel, filterOpponents, inGroup, practiceOpponents, type Fixture, type OpponentGroup, type OpponentSort,
} from '../../game/fixture';
import { currentLineup } from '../../game/lineup';
import { leaderOf } from '../../game/ceremony';
import type { Qualifier } from '../../game/qualifier';
import { tossResult, type Hand, type Toss } from '../../game/toss';
import { invitesOn } from '../../game/famePower';
import { clubGame, game } from '../../game/state';
import { strengthOf, type Strength } from '../../game/strength';
import { registerActions, requestRender, schoolFull, rowName, schoolName, shell } from '../core';
import { condIcon } from '../condIcon';
import { faceImg } from '../faceImg';
import { esc, HAND, jerseyTag, POS_JA } from '../format';
import { fullName, tone } from '../lineupBoard';
import { recordText } from '../statTable';
import { uniformMini } from '../uniformSvg';

// 試合の画面（match.ts）が、この順に見せる：相手選び → オーダー → じゃんけん → 両校のオーダー → 開始の場面

// ---------------------------------------------------------------------------
// 1. 練習試合の相手選び
// ---------------------------------------------------------------------------
const pick: { group: OpponentGroup; sort: OpponentSort; query: string; id: string | null } = { group: 'ALL', sort: 'STRONG', query: '', id: null };

const GROUPS: [OpponentGroup, string][] = [['ALL', 'すべて'], ['PRIVATE', '私立'], ['PUBLIC', '公立'], ['ELITE', '強豪']];
const SORTS: [OpponentSort, string][] = [['STRONG', '強い順'], ['NEAR', '力の近い順'], ['WEAK', '弱い順'], ['NAME', '名前順']];

/** 今いる部員から求めた、今日の強さ */
const now = (s: SchoolEntry): Strength => strengthOf(game(), s);
/** 県外から、練習試合を申し込んできた学校。一覧のいちばん上に出す */
const invited = (): SchoolEntry[] => invitesOn(clubGame());
const rivals = (): SchoolEntry[] => [...invited(), ...practiceOpponents(game().school)];
const shown = (): SchoolEntry[] => {
  const list = filterOpponents(rivals(), now(game().school).total, pick, (s) => now(s).total);
  const first = new Set(invited().map((s) => s.id));
  return [...list.filter((s) => first.has(s.id)), ...list.filter((s) => !first.has(s.id))];
};
/** 選んでいる相手。別のゲームを始めたあとなど、もう選べない学校なら null */
export const pickedOpponent = (): SchoolEntry | null => rivals().find((s) => s.id === pick.id) ?? null;

const kind = (s: SchoolEntry): string => (s.isPublic ? '公立' : '私立');

/** 自校との総合力の差を、言葉で示す */
function gapText(total: number, mine: number): string {
  const gap = total - mine;
  if (Math.abs(gap) <= 3) return '自校と互角';
  return gap > 0 ? `自校より${gap}上` : `自校より${-gap}下`;
}

/** 一覧に添える、自校との差（せまいので数字だけ） */
const gapSign = (total: number, mine: number): string => (total === mine ? '±0' : total > mine ? `+${total - mine}` : `−${mine - total}`);

function opponentRows(): string {
  const list = shown();
  if (!list.length) return '<div class="bd-none">当てはまる学校がありません</div>';
  const mine = now(game().school).total;
  const from = new Set(invited().map((s) => s.id));
  return list
    .map((s) => ({ s, p: now(s) }))
    .map(({ s, p }) => `<button class="bd-row su-row ${s.isPublic ? 'pub' : ''} ${s.id === pick.id ? 'sel-a' : ''}" data-act="opp-pick" data-id="${s.id}">
      <span class="su-rk rk-${p.rank}">${p.rank}</span>${uniformMini(s.uniform, 28)}<span class="tr-who">${rowName(s.name)}<span>${from.has(s.id) ? `<em class="opp-inv">依頼</em>${esc(s.prefecture.replace(/(?<!北海)[都府県]$/, ''))} ${p.total}` : `総合${p.total} (${gapSign(p.total, mine)})`}</span></span></button>`)
    .join('');
}

/** 1〜20の戦力を20個の目盛りで見せ、右に自校の値を添える */
const powerRow = (label: string, v: number, mine: number): string =>
  `<div class="pw"><span>${label}</span><i>${Array.from({ length: 20 }, (_, i) => `<u class="${i < v ? 'on' : ''}"></u>`).join('')}</i><b>${v}</b><small>自校${mine}</small></div>`;

function opponentDetail(sel: SchoolEntry | null): string {
  const me = game().school;
  if (!sel) {
    return `<div class="su-empty"><i>⚾</i><b>左の一覧から、相手の高校を選んでください</b><span>${esc(me.prefecture)}の${rivals().length}校と練習試合ができます。</span></div>`;
  }
  const [p, mine] = [now(sel), now(me)];
  return `<div class="su-school"><span class="su-crest rk-${p.rank}">${p.rank}</span><div><b>${esc(schoolFull(sel.name))}</b>
      <span>${esc(sel.prefecture)}・${esc(sel.district)}・${kind(sel)}</span></div>${uniformMini(sel.uniform, 56)}</div>
    ${POWER_LABELS.map(([k, l]) => powerRow(l, p.powers[k], mine.powers[k])).join('')}
    <div class="su-facts"><span>総合 <b>${p.total}</b>/80</span><span>${gapText(p.total, mine.total)}</span></div>`;
}

/** 大会の期間中は練習試合を組めないので、次の公式戦だけを知らせる */
export function renderCupWaitScreen(cup: Qualifier, to: 'cup' | 'national' = 'cup'): string {
  const next = cup.next!;
  const foe = next.opponent;
  return shell('match', null, `<div class="fit"><div class="su-empty cup-wait"><i>🏆</i><b>${esc(cup.title)}の期間中です</b>
    <span>大会の間は、練習試合を組めません。${to === 'cup' ? '自校' : '日本'}の最後の試合が終わると、また組めるようになります。</span>
    <div class="cup-next"><small>次の試合</small><b>${next.date.month}月${next.date.day}日　${esc(next.name)}</b><span>${foe ? `相手：${esc(schoolFull(foe.name))}（${esc(foe.prefecture)}）` : next.bye ? '不戦勝で、次の回へ進みます' : '相手は、まだ決まっていません'}</span></div>
    <button class="btn primary" data-act="go" data-to="${to}">${to === 'cup' ? '🏆 大会' : '🌏 日本代表'}の画面へ</button></div></div>`);
}

export function renderOpponentScreen(): string {
  const all = rivals();
  const sel = pickedOpponent();
  return shell('match', null, `<div class="fit"><div class="board su-board opp-board">
    <div class="bd-panel"><div class="bd-bench pane-scroll su-scroll" id="opp-scroll">
      <div class="su-tools"><input id="opp-q" type="search" placeholder="🔍 校名で探す" aria-label="校名で探す" value="${esc(pick.query)}">
        <select id="opp-sort" aria-label="並べ替え">${SORTS.map(([k, l]) => `<option value="${k}" ${pick.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="tabset su-filter opp-group">${GROUPS.map(([k, l]) => `<button class="${pick.group === k ? 'on' : ''}" data-act="opp-group" data-v="${k}">${l} ${all.filter((s) => inGroup(s, k, (x) => now(x).total)).length}</button>`).join('')}</div>
      <div class="su-rows" id="opp-list">${opponentRows()}</div>
    </div></div>
    <div class="bd-panel"><div class="bd-head">練習試合の相手（${esc(game().school.prefecture)}）</div>
      <div class="su-info pane-scroll">${opponentDetail(sel)}</div>
      <div class="bd-btns"><button class="btn" data-act="opp-random">🎲 おまかせ</button>
        <button class="btn-playball" data-act="opp-decide" ${sel ? '' : 'disabled'}>この学校と試合 ▶</button></div></div>
  </div></div>`);
}

/** 選んでいる学校が見える所まで、一覧を動かす */
export const showPicked = (): void => document.querySelector('#opp-list .sel-a')?.scrollIntoView({ block: 'center' });

/** 文字を打つたびに全体を描き直すと入力が切れるので、一覧だけを書き換える */
export function bindOpponentScreen(): void {
  const list = document.getElementById('opp-list');
  const q = document.getElementById('opp-q') as HTMLInputElement | null;
  const refresh = () => {
    if (list) list.innerHTML = opponentRows();
    document.getElementById('opp-scroll')!.scrollTop = 0;
  };
  q?.addEventListener('input', () => {
    pick.query = q.value;
    refresh();
  });
  document.getElementById('opp-sort')?.addEventListener('change', (e) => {
    pick.sort = (e.target as HTMLSelectElement).value as OpponentSort;
    refresh();
  });
}

registerActions({
  'opp-pick': (el) => {
    pick.id = el.dataset.id!;
    requestRender();
  },
  'opp-group': (el) => {
    pick.group = el.dataset.v as OpponentGroup;
    requestRender();
    document.getElementById('opp-scroll')!.scrollTop = 0;
  },
  // いま一覧に出ている中から選ぶ
  'opp-random': () => {
    const list = shown().filter((s) => s.id !== pick.id);
    if (!list.length) return;
    pick.id = list[Math.floor(Math.random() * list.length)].id;
    requestRender();
    showPicked();
  },
});

// ---------------------------------------------------------------------------
// 2. オーダー画面の「相手・試合」
// ---------------------------------------------------------------------------
/** first は、自校が先攻か。まだ決まっていなければ undefined */
export function fixtureInfoHtml(f: Fixture, first?: boolean): string {
  const { opponent: o } = f;
  const power = now(o);
  const foe = `${esc(schoolFull(o.name))}（${esc(o.prefecture)}）`;
  const mine = `${esc(schoolFull(game().school.name))}（自校）`;
  const ace = f.roster.find((p) => p.id === f.starters.find((s) => s.pos === 'P')?.playerId);
  return `<div class="pane-scroll"><div class="po-info-grid">
      <div class="card">
        <h3>⚔️ この試合</h3>
        <div class="po-match-badge">${esc(billingLabel(f.billing))}</div>
        <p>${first === undefined ? `${mine} 対 ${foe}<br>先攻・後攻: このあとのじゃんけんで決めます` : `先攻: ${first ? mine : foe} / 後攻: ${first ? foe : mine}`}</p>
        <p>球場: ${esc(stadiumName(f.stadium))}</p>
        <p>コールドゲーム: ${f.mercyRule ? mercyText(rulesOf(f)) : `なし（${rulesOf(f).innings}回まで）`}</p>${f.rules ? `
        <p>${f.rules.innings}回制・${f.rules.tiebreak}回からタイブレーク${f.rules.pitchMax ? `・投手は1日${f.rules.pitchMax}球まで` : ''}</p>` : ''}
      </div>
      <div class="card">
        <h3>相手の力${isNationId(o.id) ? '' : `（ランク${power.rank}・総合${power.total}）`}</h3>
        <p>${isNationId(o.id) ? `選手の総合の平均 <b>${squadLevel(f.roster).toFixed(1)}</b>（自分のチーム <b>${squadLevel(game().roster).toFixed(1)}</b>）` : `${POWER_LABELS.map(([k, l]) => `${l} <b>${power.powers[k]}</b>`).join(' / ')}（部員の平均・各20点満点）`}</p>
        <button class="btn primary" data-act="team-foe">👥 相手の選手の能力と成績を見る</button>
        ${ace ? `<h3>相手の先発投手</h3>
        <p class="pi-ace">${faceImg(ace, { size: 60, uniform: o.uniform })}<span><b>${fullName(ace)}（${ace.grade}年 / ${HAND(ace)}）</b><br>最速${Math.round(pitchVelocity(ace.abilities.arm, ace.abilities.form, ace.traits))}km/h</span></p>` : ''}
      </div>
    </div></div>`;
}

// ---------------------------------------------------------------------------
// 3. じゃんけん（先攻・後攻を決める）
// ---------------------------------------------------------------------------
const HAND_FACE: Record<Hand, [icon: string, name: string, file: string]> = { ROCK: ['✊', 'グー', 'rock'], SCISSORS: ['✌️', 'チョキ', 'scissors'], PAPER: ['🖐️', 'パー', 'paper'] };
/** 手の絵（public/toss/）。手首が左、指先が右の1枚を、相手の側では左右を返して使う。絵が無い間は絵文字を出す */
const handImg = (h: Hand): string => `<span class="toss-hand"><img src="${import.meta.env?.BASE_URL ?? '/'}toss/${HAND_FACE[h][2]}.webp" alt="${HAND_FACE[h][1]}" onerror="this.replaceWith('${HAND_FACE[h][0]}')"></span>`;

/** squad は、自校がこの試合に出せる部員 */
export function renderTossScreen(f: Fixture, t: Toss | undefined, squad: readonly Player[]): string {
  const s = game();
  const result = tossResult(t);
  const last = t?.hands.at(-1);
  const first = t?.first;
  const side = (school: Pick<SchoolEntry, 'name'>, uniform: UniformDesign, roster: readonly Player[], isFirst?: boolean) => {
    const p = leaderOf(roster);
    return `<div class="toss-side"><b>${esc(schoolName(school.name))}</b>${faceImg(p, { size: 96, uniform })}<span>主将　${fullName(p)}（${p.grade}年）</span>${isFirst === undefined ? '' : `<i>${isFirst ? '先攻' : '後攻'}</i>`}</div>`;
  };
  const [head, note] = result === null ? ['最初はグー、じゃんけん……', '勝ったほうが、先攻か後攻を選びます']
    : result === 0 ? ['あいこ！', 'もう一度、手を選んでください']
    : result === 1 ? ['勝ち！', first === undefined ? '先攻か後攻を選んでください' : `${first ? '先攻' : '後攻'}を選びました`]
    : ['負け……', `相手は${first ? '後攻' : '先攻'}を選びました`];
  const hands = (Object.keys(HAND_FACE) as Hand[]).map((h) => `<button class="btn" data-act="toss-hand" data-hand="${h}">${handImg(h)}${HAND_FACE[h][1]}</button>`).join('');
  const foot = first !== undefined ? '<button class="btn-playball" data-act="toss-done">両校のオーダーへ ▶</button>'
    : result === 1 ? '<button class="btn primary" data-act="toss-turn" data-first="1">先攻（先に攻める）</button><button class="btn primary" data-act="toss-turn" data-first="">後攻（先に守る）</button>'
    : hands;
  return shell('match', null, `<div class="fit"><div class="toss">
    <div class="toss-ring">${side(s.school, s.school.uniform, squad, first)}
      <div class="toss-mid"><div class="toss-hands">${handImg(last?.[0] ?? 'ROCK')}<em>対</em>${handImg(last?.[1] ?? 'ROCK')}</div>
        <b class="${result === 1 ? 'win' : ''}">${head}</b><span>${note}</span></div>
      ${side(f.opponent, f.opponent.uniform, f.roster, first === undefined ? undefined : !first)}</div>
    <div class="toss-foot">${t ? '' : '<button class="btn" data-act="prematch-order">◀ オーダー</button>'}${foot}</div>
  </div></div>`);
}

// ---------------------------------------------------------------------------
// 4. 両校のオーダー
// ---------------------------------------------------------------------------
interface Side {
  turn: '先攻' | '後攻';
  school: Pick<SchoolEntry, 'name' | 'prefecture'>;
  uniform: UniformDesign;
  men: { player: Player; pos: Position }[];
  /** 背番号。公式戦だけ */
  jersey?: Record<string, number>;
}

function orderPanel({ turn, school, uniform, men, jersey }: Side, records: Fixture['records'], act: string): string {
  return `<div class="bd-panel"><button class="bd-head vs-head" data-act="${act}" title="選手の能力と成績を見る"><i>${turn}</i>${uniformMini(uniform, 26)}<b>${esc(schoolName(school.name))}</b><span>（${esc(school.prefecture)}）</span><u>選手を見る</u></button>
    <div class="bd-starters ${men.length > 9 ? 'ten' : ''}">${men.map(({ player: p, pos }, i) => `<div class="bd-row ${tone(p)}"><span class="bd-no">${i > 8 ? '－' : i + 1}</span><span class="bd-pos">${POS_JA[pos]}</span>${jerseyTag(jersey?.[p.id])}<span class="bd-name">${fullName(p)}</span>${condIcon(p.condition)}<span class="vs-sub">${p.grade}年</span><span class="vs-sub">${(records && recordText(records.get(p.id), pos === 'P')) || HAND(p)}</span></div>`).join('')}</div></div>`;
}

/** first＝自校が先攻か */
export function renderConfirmScreen(f: Fixture, first: boolean, speedHtml: string): string {
  const s = game();
  const official = f.billing.kind === 'TOURNAMENT';
  const men = (roster: Player[], slots: { playerId: string; pos: Position }[]) => slots.map((l) => ({ player: roster.find((p) => p.id === l.playerId)!, pos: l.pos }));
  const foe = orderPanel({ turn: first ? '後攻' : '先攻', school: f.opponent, uniform: f.opponent.uniform, men: men(f.roster, f.starters), jersey: official ? f.jersey : undefined }, f.records, 'team-foe');
  const mine = orderPanel({ turn: first ? '先攻' : '後攻', school: s.school, uniform: s.school.uniform, men: men(s.roster, currentLineup()), jersey: official ? s.jersey : undefined }, f.records, 'team-mine');
  return shell('match', null, `<div class="fit vs-screen">
    <div class="vs-where"><b>${esc(billingLabel(f.billing))}</b><span>🏟️ ${esc(stadiumName(f.stadium))}</span></div>
    <div class="board vs-board">
      ${first ? mine + foe : foe + mine}
    </div>
    <div class="bd-btns vs-foot"><button class="btn" data-act="prematch-order">◀ オーダー</button>
      ${speedHtml}
      <button class="btn-playball" data-act="start-playball">⚾ 試合開始 ▶</button></div>
  </div>`);
}

// ---------------------------------------------------------------------------
// 5. 試合開始の場面（3D画面の上に重ねる文字と操作）
// ---------------------------------------------------------------------------
export interface OpeningCard {
  /** 「練習試合」「○○大会 1回戦」 */
  title: string;
  stadium: string;
  /** 先攻・後攻 */
  teams: [OpeningTeam, OpeningTeam];
}
interface OpeningTeam {
  name: string;
  prefecture: string;
  uniform: UniformDesign;
}

/** 整列のときに下へ出す、校名の帯。上の細い帯に大会名、両端に県名。
 * 本塁を正面から写すと一塁側（後攻）が左に見えるので、左に後攻を置く */
export function versusTelop({ title, teams: [b, a] }: OpeningCard, id = 'op-versus'): string {
  const long = Math.max(...[a, b].map((t) => [...schoolName(t.name)].length));
  return `<div class="tv-versus" id="${id}" style="--n:${Math.max(5, long)}"><p>${esc(title)}</p>
    <div><i>${esc(a.prefecture)}</i><b>${esc(schoolName(a.name))}</b><em>対</em><b>${esc(schoolName(b.name))}</b><i>${esc(b.prefecture)}</i></div></div>`;
}

/** 試合終了の整列で下へ出す、結果の帯。並びは校名の帯と同じで、左に後攻 */
export function resultTelop(o: { title: string; note: string; teams: { name: string; score: number }[] }): string {
  const long = Math.max(5, ...o.teams.map((t) => [...schoolName(t.name)].length));
  const top = Math.max(...o.teams.map((t) => t.score));
  const [a, b] = o.teams;
  const num = (t: { score: number }) => `<strong class="${t.score === top ? 'win' : ''}">${t.score}</strong>`;
  return `<div class="tv-result" id="tv-result" style="--n:${long}" role="status"><p>${esc(o.title)}</p>
    <div><b>${esc(schoolName(b.name))}</b>${num(b)}<em>${o.note ? `<small>${esc(o.note)}</small>` : ''}試合終了</em>${num(a)}<b>${esc(schoolName(a.name))}</b></div></div>`;
}

/** greeting＝このあとに、両校の整列と挨拶があるか（高速と練習試合にはない） */
export function renderOpeningScreen(card: OpeningCard, scene: 'SPLASH' | 'CEREMONY', greeting: boolean, exit = ''): string {
  const team = (t: OpeningTeam, turn: string) =>
    `<div class="op-team" style="--cap:${t.uniform.capColor}">${uniformMini(t.uniform, 58)}<div><i>${turn}</i><b>${esc(schoolFull(t.name))}</b><span>（${esc(t.prefecture)}）</span></div></div>`;
  const [a, b] = card.teams;
  return `<div class="koshien-match-screen opening-screen" data-act="opening-next">
    <div id="match-canvas-host" class="match-canvas-host"></div>
    ${exit}
    ${scene === 'SPLASH'
      ? `<div class="op-title">${esc(card.title)}</div>
      <div class="op-card"><div class="op-teams">${team(a, '先攻')}<em>対</em>${team(b, '後攻')}</div><div class="op-stadium">🏟️ ${esc(card.stadium)}</div></div>`
      : `<div class="op-greet" id="op-greet">お願いします！</div>${versusTelop(card)}`}
    <div class="op-skip"><span>タップで${scene === 'SPLASH' && greeting ? '次へ' : '試合へ'}</span>${scene === 'SPLASH' && greeting ? '<button data-act="opening-skip">試合開始まで飛ばす ▶▶</button>' : ''}</div>
  </div>`;
}
