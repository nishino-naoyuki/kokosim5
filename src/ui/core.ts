import { GRAPHICS, GRAPHICS_LEVELS, graphicsLevel, setGraphicsLevel, type GraphicsLevel } from '../render/graphicsQuality';
import { sfx } from '../audio/sfx';
import { gameName, isNameFlipped, realName } from '../core/schoolNames';
import { masterNames, onSchoolEdit } from '../core/schoolEdits';
import { dateKey, type GameDate } from '../core/calendar';
import { ABILITY_LABELS, reputationRank } from '../core/types';
import { QUOTA_MAX_DAYS, msUntilNextDay, rechargeQuota } from '../core/quota';
import { advanceGame, clubGame, game, applyTicket, isNationalView, monsterNews, setNationalView, type AdvanceReport } from '../game/state';
import { isNationName } from '../core/nationTeam';
import { awaitsNational, leadsNational, nationalHold, nationalToday } from '../game/national';
import { coachChangeLines, inviteLines, recruitLines } from './coachLines';
import { fameWaits, waitFame } from './fameKeeper';
import { nationalAdvanceLines, NATIONAL_EVENT_TEXT } from './nationalLines';
import { suspendedInfo } from '../game/suspend';
import { awaitsChampion } from '../game/history';
import { awaitsField } from '../game/koshien';
import { benchDue } from '../game/bench';
import { BENCH_SIZE } from '../core/bench';
import { isGrandStage } from '../game/ceremony';
import { currentCup, drawWaits, matchToday } from '../game/qualifier';
import { seasonHeavy } from '../game/season';
import { draftOf, roundText } from '../game/proDraft';
import { PRO_CLUBS } from '../data/proClubs';
import { esc, rankLabel, repLabel, yen } from './format';
import { shade } from './uniformSvg';
import type { ManagerMood, ManagerOutfit } from '../render/managerPortrait';
import { currentManager, formerManager, managerImg, managerTitle, uniformOf } from './managerImg';

export type ScreenId = 'title' | 'coach' | 'profile' | 'setup' | 'entrance' | 'graduation' | 'main' | 'players' | 'training' | 'order' | 'facility' | 'records' | 'match' | 'cup' | 'bench' | 'schools' | 'stadiums' | 'national' | 'anthem';

export type ActionFn = (el: HTMLElement, ev: Event) => void;
export const actions: Record<string, ActionFn> = {};
export function registerActions(a: Record<string, ActionFn>): void {
  Object.assign(actions, a);
}

let renderHook: () => void = () => undefined;
export function setRenderHook(fn: () => void): void {
  renderHook = fn;
}
export function requestRender(): void {
  renderHook();
}

/** オーダー画面と試合前の画面で、本体から開く別画面（守備位置・作戦など）を出しているか */
let subScreen = false;
export const isSubScreen = (): boolean => subScreen;
export function setSubScreen(open: boolean): void {
  subScreen = open;
}

export function go(to: ScreenId): void {
  subScreen = false;
  // 日本代表として戦っている間の「大会」は、代表の画面
  const id = to === 'cup' && isNationalView() ? 'national' : to;
  if (location.hash === `#/${id}`) requestRender();
  else location.hash = `#/${id}`;
}

let flippable: Set<string> | null = null;
onSchoolEdit(() => { flippable = null; });
/** 画面に出す校名。「反転」中は、全国の学校の1文字目と2文字目を入れ替え、付けた「田」を消して出す（自分で付けた校名はそのまま） */
export function schoolName(name: string): string {
  if (!isNameFlipped()) return name;
  flippable ??= masterNames();
  return flippable.has(name) ? realName(name) : name;
}
/** 2列に並べる学校の一覧の校名。長い名前は、切れないように字を小さくする */
export const rowName = (raw: string): string => {
  const name = schoolName(raw);
  return `<b class="${name.length >= 9 ? 'nm-s' : name.length >= 7 ? 'nm-m' : ''}">${esc(name)}</b>`;
};
export const schoolFull = (raw: string): string => {
  const name = schoolName(raw);
  return isNationName(raw) || /高校$|高等学校$/.test(name) ? name : `${name}高校`;
};

const SAMPLE_REAL = /九州国際大付|九国大付|西日本短大付|西短大付|福岡大大濠|福大大濠|大阪桐蔭|仙台育英|智弁和歌山|健大高崎|京都国際|報徳学園|慶應義塾|関東一|福岡第一|筑陽学園|自由ケ丘|真颯館|東福岡|修猷館|祐誠|飯塚(?!球場|市)|小倉(?!球場|北|南)|広陵|星稜|横浜(?!スタジアム|市)/g;
/** 見本として入れてある記録の文章に出てくる実在の校名を、ゲームの校名に置きかえる */
export const sampleText = (html: string): string => html.replace(SAMPLE_REAL, (m) => (isNameFlipped() ? m : gameName(m)));

const NAV: { id: ScreenId; label: string; icon: string; note: string }[] = [
  { id: 'main', label: '🏟️ メイン', icon: '🏟️', note: 'グラウンドを見る' },
  { id: 'players', label: '選手一覧', icon: '👕', note: '能力・成績' },
  { id: 'training', label: '練習指示', icon: '🏋️', note: '1週間の練習' },
  { id: 'order', label: 'オーダー', icon: '📋', note: '打順・守備' },
  { id: 'facility', label: '部費・設備', icon: '🧰', note: '練習の道具' },
  { id: 'records', label: '記録室', icon: '🏆', note: '大会・全国の高校・録画' },
];
const navName = (n: (typeof NAV)[number]): string => n.label.replace(`${n.icon} `, '');

/** 画質を選ぶボタン。☰ のメニューと、試合の「システム」で使う */
export const graphicsPickHtml = (): string =>
  `<div class="gq-pick">${GRAPHICS_LEVELS.map((l) => `<button class="${l === graphicsLevel() ? 'on' : ''}" data-act="graphics-pick" data-v="${l}" aria-pressed="${l === graphicsLevel()}"><b>${GRAPHICS[l].label}</b><small>${GRAPHICS[l].note}</small></button>`).join('')}</div>`;

/** 縦の短い画面（横持ちのスマホ）で、右端の ☰ から開く画面の一覧 */
export function navMenuHtml(active: string): string {
  // 「日本代表」は、自分が代表の監督の間だけ。依頼への返事と試合の日は、メインのボタンと「進める」から開く
  const japan = leadsNational(clubGame());
  return `<div class="modal-back nav-back" data-act="close-modal-bg"><nav class="nav-menu" aria-label="画面の一覧">
    <div class="nav-top"><b>メニュー</b><button class="nav-x" data-act="close-modal">✕ 閉じる</button></div>
    <div class="nav-grid">${NAV.map((n) => `<button class="${n.id === active ? 'active' : ''}" data-act="nav-go" data-to="${n.id}" ${n.id === active ? 'aria-current="page"' : ''}><i>${n.icon}</i><span><b>${navName(n)}</b><small>${n.note}</small></span></button>`).join('')}
      ${japan ? `<button data-act="nav-go" data-to="national" class="${active === 'national' ? 'active' : ''}"><i>🌏</i><span><b>日本代表</b><small>U-18の国際大会</small></span></button>` : ''}
      <button data-act="tut-list"><span><b>遊び方</b><small>マネージャーの説明</small></span></button>
      <button data-act="open-anthem"><span><b>校歌</b><small>校歌を作る・聴く</small></span></button>
      <button data-act="graphics-open"><i>🖥️</i><span><b>画質</b><small>カクつくときに下げる</small></span></button></div>
  </nav></div>`;
}

/** マネジメント画面の共通フレーム（ヘッダー＋フッターナビ）。title を null にすると、上の帯を出さずに本体を広げる */
export function shell(active: ScreenId, title: string | null, body: string): string {
  const s = game();
  const cap = s.school.uniform.capColor;
  const rep = Math.round(s.school.reputation);
  const members = s.roster.length;
  // 試合の日は、終えるまで次の日へ進めない。押せると紛らわしいので、試合へは「公式戦へ」などのボタンだけから行く
  const due = !!matchToday(s) || !!nationalToday(s) || !!suspendedInfo(s);
  const head = title === null ? '' : `
  <header class="m-head">
    <div class="crest clickable" data-act="go" data-to="main" style="cursor:pointer;background:${cap};color:#fff;border-color:${shade('#f5b73c', 0)}" title="トップ画面（グラウンド）へ戻る">${esc(s.school.name[0])}</div>
    <div class="names"><div class="sn clickable" data-act="go" data-to="main" style="cursor:pointer" title="トップ画面（グラウンド）へ戻る">[${esc(schoolFull(s.school.name))} (${esc(s.school.prefecture)})]</div>
    ${title ? `<div class="ttl">${esc(title)} <span style="opacity:.8">/ 部員${members}名</span></div>` : ''}</div>
    <div class="right">
      <div class="rank-bar"><span>チームランク</span> <span class="rk-now">${reputationRank(rep)}</span>
        <span style="opacity:.85">${esc(repLabel(rep))} ${rep}/100</span>
        <span class="meter"><i style="width:${rep}%"></i></span></div>
      <div class="funds">部費 ${yen(s.funds)}</div>
    </div>
  </header>`;
  return `${head}
  <main class="m-body">${body}</main>
  <footer class="m-foot">
    <button class="railbtn" data-act="nav-open" data-v="${active}" aria-haspopup="true"><i>☰</i>メニュー</button>
    <button class="railbtn rail-home" data-act="go" data-to="main"><i>🏟️</i>メイン</button>
    ${NAV.map((n) => `<button class="navbtn ${n.id === active ? 'active' : ''}" data-act="go" data-to="${n.id}">${n.label}</button>`).join('')}
    <button class="advbtn" data-act="advance" ${due ? 'disabled title="試合を終えると、次の日へ進めます"' : ''}><span class="adv-wide">${due ? '⚾ 今日は試合' : '日程を進める ▶'}</span><span class="adv-rail"><i>${due ? '⚾' : '▶'}</i>${due ? '試合日' : '進める'}</span></button>
  </footer>`;
}

// ---------------------------------------------------------------------------
// タブ（全部の中身を描いておき、見せる1枚だけを切り替える）
// ---------------------------------------------------------------------------
export interface TabPane {
  key: string;
  label: string;
  html: string;
}
const tabState: Record<string, string> = {};
export function setTab(id: string, key: string): void {
  tabState[id] = key;
}
/** id ごとに開いているタブを覚えるので、描き直しても同じタブが開く。extra はタブの右に置くボタン */
export function tabbed(id: string, panes: TabPane[], extra = ''): string {
  const cur = panes.some((p) => p.key === tabState[id]) ? tabState[id] : panes[0].key;
  return `<div class="tabbed" data-tabs="${id}">
    <div class="tabbar"><div class="tabset" role="tablist">${panes
      .map((p) => `<button role="tab" class="${p.key === cur ? 'on' : ''}" aria-selected="${p.key === cur}" data-act="ui-tab" data-v="${p.key}">${p.label}</button>`)
      .join('')}</div>${extra}</div>
    ${panes.map((p) => `<div class="tabpane" role="tabpanel" data-pane="${p.key}" ${p.key === cur ? '' : 'hidden'}>${p.html}</div>`).join('')}
  </div>`;
}

// ---------------------------------------------------------------------------
// モーダル
// ---------------------------------------------------------------------------
export function modalHost(): HTMLElement {
  return document.getElementById('modal-host')!;
}
export function openModal(html: string): void {
  modalHost().innerHTML = html;
}
export function closeModal(): void {
  modalHost().innerHTML = '';
}

// ---------------------------------------------------------------------------
// 進行可能日数とチケット
// ---------------------------------------------------------------------------
function fmtMs(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}分${String(s % 60).padStart(2, '0')}秒`;
}

export function openAdvancePanel(message?: string): void {
  const s = clubGame();
  rechargeQuota(s.quota, Date.now());
  const q = s.quota;
  const next = msUntilNextDay(q, Date.now());
  const over = q.days > QUOTA_MAX_DAYS;
  openModal(`
  <div class="modal-back" data-act="close-modal-bg">
    <div class="adv-panel">
      <div class="modal-head"><h2>⏳ 進行可能日数 — ${dateKey(s.date)}</h2><button class="x" data-act="close-modal">✕</button></div>
      <div class="adv-body">
        <div class="quota-line">
          <span>⏳ 進行可能日数: <span style="color:${over ? '#b45309' : '#166534'}">${q.days}日</span> / 自然回復上限 ${QUOTA_MAX_DAYS}日 ${over ? '<span class="badge gold">上限突破中</span>' : ''}</span>
          <span style="font-size:16px;color:#64748b">${q.days >= QUOTA_MAX_DAYS ? '満タン' : `次の1日回復まで ${fmtMs(next)}`}</span>
        </div>
        <button class="btn primary" data-act="cal-open">📅 日付を選んで進める <small>「日程を進める」は1日ずつ</small></button>
        <div class="ticket-row">
          <button class="btn" data-act="ticket" data-kind="FREE" ${s.tickets.free <= 0 ? 'disabled' : ''} title="無料チケットは上限90日までしか溜まりません">🎫 無料チケット (${s.tickets.free}枚)<br><small>+90日・上限90まで</small></button>
          <button class="btn gold" data-act="ticket" data-kind="PAID" ${s.tickets.paid <= 0 ? 'disabled' : ''} title="課金チケットのみ上限90日を突破できます">💎 青雲チケット (${s.tickets.paid}枚)<br><small>+90日・上限突破OK</small></button>
        </div>
        ${message ? `<div class="note-box">${message}</div>` : ''}
        <div class="log-box">${s.log.slice(0, 8).map((l) => esc(l)).join('<br>') || '—'}</div>
        <div style="font-size:16px;color:#64748b">※ 決済連携（青雲チケット購入）はフェーズ4で実装します。現在はテスト用にチケットを付与できます。</div>
        <button class="btn" data-act="grant-test-ticket">🧪 テスト用：青雲チケットを1枚付与</button>
      </div>
    </div>
  </div>`);
}

// ---------------------------------------------------------------------------
// イベント（マネージャー大写し＋ADVメッセージ）
// ---------------------------------------------------------------------------
let eventStep: (() => boolean) | null = null;

/** 話が終わったあとの映像など。next で、続きの話や画面へ進む（ceremonyFlow.ts が中身を入れる） */
export const afterEvent: Record<string, (next: () => void) => void> = {};
/** 映像のあとに話すことと、行き先 */
let later: { lines: EventLine[]; to: string; drawn?: boolean } | null = null;

/** マネージャーの話。表情を付けない行は、ふだんの顔 */
export type EventLine = string | readonly [text: string, mood: ManagerMood];

export function showEvent(lines: readonly EventLine[], afterKey?: string, outfit: ManagerOutfit = uniformOf(game().date.month)): void {
  let i = 0;
  const who = managerTitle();
  const draw = () => {
    const line = lines[i];
    const [text, mood] = typeof line === 'string' ? [line, 'NORMAL' as const] : line;
    openModal(`<div class="ev-wrap" data-act="event-next" data-after="${afterKey ?? ''}">
      <div class="ev-chara">${managerImg(outfit, mood)}</div>
      <div class="ev-msg"><span class="who">${esc(who)}</span><p>${text}</p><div class="go">${i < lines.length - 1 ? '▽' : afterKey === 'draw' ? '▶ 抽選会に参加する' : afterEvent[afterKey ?? ''] ? '▶ 映像を見る' : '▶ 閉じる'}</div></div>
    </div>`);
  };
  eventStep = () => {
    i++;
    if (i >= lines.length) return false;
    draw();
    return true;
  };
  draw();
}

export function stepEvent(): boolean {
  return eventStep ? eventStep() : false;
}

/** 抽選で決まった、自校の初戦 */
function firstMatchText(): string {
  const cup = currentCup(game());
  const m = cup?.next;
  if (!cup || !m) return cup?.stageId ? (cup.news ? esc(cup.news) : cup.status === 'OUT' ? '残念ながら、うちは次の段階に進めませんでした。' : 'うちは、次の段階から登場します。') : 'どんな山に入るか、ドキドキしますね！';
  const from = m.round && !cup.sim.bracket.league ? `${m.round}回戦までは不戦勝で、` : '';
  return `${esc(cup.title)}の組み合わせが決まりました！ うちは${from}${m.date.month}月${m.date.day}日の<b>${m.name}</b>からです。${m.opponent ? `相手は<b>${esc(schoolFull(m.opponent.name))}</b>ですよ。` : '相手は、前の回の勝者です。'}`;
}

/** ゲームの始まりと、前のマネージャーが引退した次の日に、新しいマネージャーがあいさつする */
export function managerGreeting(): EventLine[] {
  const m = currentManager();
  const old = formerManager();
  if (old) return [
    [`監督、はじめまして！ ${esc(old.name.family)}先輩からマネージャーを引き継ぎました、${m.grade}年生の${esc(m.name.family)}${esc(m.name.given)}です。`, 'SMILE'],
    [`先輩が残してくれたノート、ぜんぶ読んできました。まだまだ見習いですが、みなさんを精いっぱい支えます。`, 'CALM'],
    ['今日から、よろしくお願いします！', 'JOY'],
  ];
  return [
    [`監督、はじめまして！ 1年生の${esc(m.name.family)}${esc(m.name.given)}です。今日からマネージャーを務めます。`, 'SMILE'],
    ['卒業までの3年間、みなさんを精いっぱい支えます。よろしくお願いします！', 'JOY'],
  ];
}

/** 3年生のマネージャーが、引退する日に話すこと */
const managerFarewell = (): EventLine[] => (currentManager().grade !== 3 ? [] : [
  ['監督…。わたしも3年生なので、マネージャーは今日で引退です。スコアブックをつける毎日が、本当に幸せでした。', 'TEARS'],
  ['明日からは、新しいマネージャーが来ます。引き継ぎのノートは、ちゃんと渡してありますよ。みんなのこと、これからもよろしくお願いします！', 'GLAD'],
]);

const hasSeniors = (): boolean => game().roster.some((p) => p.grade === 3);

const EVENT_TEXT: Record<string, (d: GameDate) => EventLine[]> = {
  ...NATIONAL_EVENT_TEXT,
  ENTRANCE: () => [['監督、入学式が終わりました！新入部員のみなさんが集まっています。', 'SMILE'], ['今年も10名の新しい仲間が加わりますよ。さっそくご挨拶に行きましょう！', 'GLAD']],
  MIDTERM_TEST: () => [['監督、中間テストの時期です。赤点を取ると練習に出られなくなってしまいます…。', 'WORRY'], '部員たちには勉強もがんばるよう伝えておきますね。'],
  DRAW_CEREMONY: () => [['監督、地方大会の組み合わせ抽選会の日です。', 'SERIOUS'], firstMatchText()],
  KOSHIEN_DRAW: () => [['監督、いよいよ夏の甲陽園の組み合わせ抽選会です！ 全国の代表校が、大ホールに集まりました。', 'JOY'], ...(drawWaits(game()) ? [] : [firstMatchText()])],
  KOSHIEN_OPENING: () => [[`監督、今日は${currentCup(game())?.kind === 'SENBATSU' ? '春のセンバツ' : '夏の甲陽園'}の開会式です！ みんなの行進、しっかり見届けましょう。`, 'JOY'], ['みんな、堂々とした行進でしたね。…泣いてませんよ、汗です！', 'TEARS']],
  BENCH_SELECTION: () => [[`監督、ベンチ入りメンバーを決めてください。${game().roster.length > BENCH_SIZE ? `公式戦に出られるのは<b>${BENCH_SIZE}人</b>だけです。` : `部員は${game().roster.length}人なので、全員がベンチに入れます。`}`, 'SERIOUS'],
    benchDue(game())?.kind === 'SUMMER' && hasSeniors() ? ['夏の背番号は、3年生にとって最後の背番号です。決まったら、監督の手から一人ずつ渡してあげてください。', 'CALM'] : '背番号も、いっしょに決めましょう。'],
  CUP_DRAW: () => [['監督、大会の組み合わせが決まる日です。', 'SERIOUS'], [firstMatchText(), currentCup(game())?.status === 'OUT' ? 'SAD' : 'NORMAL']],
  FINAL_TEST: () => [['監督、期末テストの時期です。学業と野球の両立、応援しています！', 'SMILE']],
  FAREWELL: () => [['監督、今日は3年生の引退式です。後輩たちも、みんなグラウンドに集まっています。', 'CALM'], [`いい式でしたね…。${game().date.month === 8 && game().date.day > 28 ? '' : '3年生は、8月の終わりまで練習に残って、後輩を手伝ってくれるそうです。'}`, 'TEARS'], ['新チームになるのは、9月1日です。それまで、教わることがたくさんありますね。', 'SMILE'], ...managerFarewell()],
  // あいさつは、行事の話より先に入れる（reportAdvance）
  NEW_MANAGER: () => [],
  // 替わった監督の話は、reportAdvance で入れる
  COACH_CHANGE: () => [],
  RETIREMENT: () => [...(!game().lastGraduates.length ? [['監督、9月になりました。ほかの高校では3年生が引退して、新チームになります。', 'NORMAL'], ['うちは3年生がいないので、同じメンバーで秋に向かいます。経験の差を見せましょう！', 'SMILE']] : [['監督、3年生が引退して、今日から新チームです。部員は1・2年生だけになりました。', 'SAD'], ['オーダーと練習メニューを見直しましょう。新しいチームでも、みんなで甲陽園を目指しましょう！', 'SMILE']]) as EventLine[], ...managerFarewell()],
  SUMMER_CAMP: () => [['監督、夏季強化合宿が始まります！体力づくりの大チャンスですね。', 'SMILE']],
  SPORTS_FESTIVAL: () => [['監督、体育祭の日です！部活対抗リレーでは野球部も出場しますよ。', 'WINK']],
  // 1行目は会議の映像の前、そのあとは映像のあとに話す
  DRAFT: () => {
    const s = game();
    const r = draftOf(s);
    const men = s.lastGraduates.filter((p) => r?.entered.includes(p.id)).map((p) => `<b>${esc(p.name.family)}</b>くん`);
    const own = r?.own ?? [];
    return [
      [`監督、今日はプロ野球ドラフト会議の日です。${men.length ? `うちからは、${men.slice(0, 4).join('、')}${men.length > 4 ? `たち${men.length}人` : ''}がプロ志望届を出しています。…ドキドキしますね。` : '全国から、どんな選手が選ばれるんでしょう。'}`, 'SERIOUS'],
      ...(own.length ? own.map((p): EventLine => [`${esc(p.who.name.family)}くん、<b>${PRO_CLUBS[p.club].name}</b>から<b>${roundText(p)}</b>指名です！！ 本当におめでとうございます！`, 'TEARS'])
        : men.length ? [['今年は、名前を呼ばれませんでした…。でも、野球はこれからも続きます。みんなで、次の進路を応援しましょう。', 'SAD'] as EventLine]
          : [['いつか、うちの選手の名前が呼ばれる日が来るといいですね。その日まで、しっかり育てていきましょう！', 'SMILE'] as EventLine]),
    ];
  },
  WINTER_BAN_START: () => ['監督、今日から対外試合禁止期間に入ります。じっくり基礎を固めましょう。'],
  WINTER_CAMP: () => [['監督、冬季強化合宿が始まります！筋力と守備の基礎を鍛えましょう。', 'SMILE']],
  SENBATSU_SELECTION: () => {
    const picked = game().season?.senbatsu;
    return [['監督、センバツ選考委員会の日です。吉報を待ちましょう…！', 'CALM'],
      ...(!picked ? [] : picked.own ? [['監督！！ 選ばれました！ <b>春のセンバツ出場決定です！！</b>', 'TEARS'], ['組み合わせの抽選は3月12日、開幕は3月19日です。', 'JOY']] as const
        : [['出場する32校が発表されました。うちの名前は、残念ながらありませんでした。出場校は、記録室のトーナメントで見られます。', 'SAD']] as const)];
  },
  GRADUATION: () => [...(game().lastGraduates.length ? [['監督、卒業式の日です。3年生たち、3年間本当にお疲れさまでした。', 'TEARS'], ['卒業生はこれから「名誉OB」として、グラウンドを訪ねてくれますよ。', 'GLAD']] as const
    : [['監督、学校の卒業式の日です。野球部には3年生がいないので、今年は見送る側ですね。', 'CALM']] as const),
    // 去年の夏に引退したマネージャー
    ...(formerManager() && currentManager().grade === 1 ? [[`マネージャーの${esc(formerManager()!.name.family)}先輩も、今日で卒業です。「新しいチームのこと、よろしくね」って、言ってもらいました。`, 'TEARS']] as const : [])],
};

/** 進行結果をプレイヤーに知らせる（行事ならマネージャー会話、それ以外はトースト） */
export function reportAdvance(rep: AdvanceReport): void {
  const s = game();
  const r = rep.result;
  const lines: EventLine[] = [];
  if (rep.newManager) lines.push(...managerGreeting());
  if (rep.event) lines.push(...(EVENT_TEXT[rep.event.kind]?.(s.date) ?? [esc(rep.event.label)]));
  if (rep.coachChanges) lines.push(...coachChangeLines(s, rep.coachChanges));
  if (rep.event?.kind === 'ENTRANCE') lines.push(...recruitLines(s));
  const news = rep.event?.kind === 'ENTRANCE' ? monsterNews(s, s.date.year, schoolFull) : null;
  if (news) lines.push([`📰 <b>高校野球 特報</b>　${esc(news)}`, 'SURPRISE']);
  // 途中で大会が始まっていたら、練習試合の話はしない
  if (rep.invited && !currentCup(s)?.next) lines.push(...inviteLines(rep.invited));
  // 日本代表の試合の日と前の日は、学校の大会ではなく代表の話をする
  const abroad = nationalAdvanceLines(s, r.stopReason === 'OFFICIAL_MATCH', rep.event?.kind);
  if (abroad) {
    lines.push(...abroad, ...rep.notices.map((n) => [esc(n), 'SAD'] as const));
    if (rep.event?.kind === 'FAREWELL' || rep.event?.kind === 'KOSHIEN_OPENING') {
      later = { lines: lines.slice(1), to: 'national' };
      return showEvent(lines.slice(0, 1), rep.event.kind === 'FAREWELL' ? 'farewell' : 'opening');
    }
    sfx.play('event', { delaySec: 0.25 });
    return showEvent(lines, 'national');
  }
  const next = r.stopReason === 'OFFICIAL_MATCH' ? currentCup(s)?.next : null;
  if (next) {
    const foe = next.opponent ? `相手は<b>${esc(schoolFull(next.opponent.name))}</b>です。` : '';
    lines.push([matchToday(s) ? `監督、今日は<b>${next.name}</b>の日です！ ${foe}` : `監督、明日はいよいよ<b>${next.name}</b>です。${foe}オーダーを確かめておきましょう。`, 'SERIOUS']);
  }
  // 式の映像を先に見せ、決まった相手などは、そのあとで話す
  const cup = currentCup(s);
  const film = rep.event?.kind === 'KOSHIEN_OPENING' ? 'opening' : rep.event?.kind === 'FAREWELL' || rep.event?.kind === 'DRAFT' ? 'farewell' : (rep.event?.kind === 'KOSHIEN_DRAW' && drawWaits(s)) || (rep.event?.kind === 'CUP_DRAW' && cup?.next && isGrandStage(cup)) ? 'draw' : '';
  const ask = !!benchDue(s) && (!!next || rep.event?.kind === 'BENCH_SELECTION');
  if (ask && rep.event?.kind !== 'BENCH_SELECTION') lines.push(['監督、<b>ベンチ入りメンバーがまだ決まっていません</b>。試合の前に決めましょう。', 'WORRY']);
  if (r.stopReason === 'MAJOR_INJURY') {
    for (const inj of rep.injuries.filter((i) => i.label !== '軽傷')) lines.push([`監督、${esc(inj.name)}くんが${esc(inj.label)}です…全治${inj.days}日とのことです。`, 'WORRY']);
  }
  if (r.stopReason === 'QUOTA_EMPTY') lines.push('監督、進行可能日数がなくなりました。しばらく待つか、チケットを使えば再開できます。');
  lines.push(...rep.notices.map((n) => [esc(n), 'SAD'] as const), ...rep.learned.map((n) => [`監督！ ${esc(n)}`, 'JOY'] as const));
  const ups = rep.rankUps.slice(0, 3).map((u) => `${esc(u.name)}くんの${ABILITY_LABELS[u.ability]}が<b>${u.rank}</b>`);
  const upText = ups.length ? `${ups.join('、')}に上がりました！${rep.rankUps.length > 3 ? `（ほか${rep.rankUps.length - 3}件）` : ''}` : '';
  if (lines.length) {
    sfx.play(rep.learned.length ? 'trait_get' : 'event', { delaySec: 0.25, waitMs: 1000 });
    if (upText) lines.push([`練習の成果です。${upText}`, 'JOY']);
    // 合宿は、動きやすいジャージで
    const camp = rep.event?.kind === 'SUMMER_CAMP' || rep.event?.kind === 'WINTER_CAMP';
    const to = ask ? 'bench' : next || (film && film !== 'farewell') ? 'cup' : '';
    if (film) {
      // 夏の甲子園の相手は、抽選会に参加してから決まる。話すのも、そのあと
      later = { lines: lines.slice(1), to, drawn: rep.event?.kind === 'KOSHIEN_DRAW' };
      return showEvent(lines.slice(0, 1), film);
    }
    showEvent(lines, to === 'bench' ? to : rep.event?.kind === 'ENTRANCE' && !s.entranceShown ? 'entrance' : rep.event?.kind === 'GRADUATION' && s.lastGraduates.length ? 'graduation' : next || rep.event?.kind === 'DRAW_CEREMONY' || rep.event?.kind === 'KOSHIEN_DRAW' || rep.event?.kind === 'CUP_DRAW' ? 'cup' : '', camp ? 'JERSEY' : undefined);
  } else {
    if (upText) growthCard(upText);
    toast(`${r.daysAdvanced}日進めました（${dateKey(s.date)}）${rep.injuries.length ? ` ／ ケガ人${rep.injuries.length}名` : ''}`);
  }
}

/** 能力のランクが上がった知らせ。押さなくても消える */
function growthCard(html: string): void {
  sfx.play('level_up', { delaySec: 0.25 });
  const stage = document.getElementById('viewport-stage') ?? document.body;
  stage.querySelectorAll('.growth-card').forEach((e) => e.remove());
  const el = document.createElement('div');
  el.className = 'growth-card';
  el.innerHTML = `<b>📈 成長</b><span>${html}</span>`;
  stage.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

/** 日程を進める前に見せるもの。あれば出して true（ui/happeningFlow.ts が入れる） */
export const advanceHold: { show: () => boolean } = { show: () => false };

/** 中断中の試合があれば、その案内の画面へ移って true。日程や別の試合へは、再開するか、やめるかを決めてから進む */
export function heldByMatch(): boolean {
  if (!suspendedInfo(game())) return false;
  closeModal();
  go('match');
  return true;
}

/** 日程を進めて、結果を知らせる。試合・行事・大きなけががあれば、そこで止まる */
export function advanceBy(days: number): void {
  setNationalView(false);
  const s = game();
  // 監督の返事を待っているできごとは、先に見せる
  if (advanceHold.show()) return;
  // 抽選会に参加する前にゲームを閉じていたら、もう一度誘う
  if (drawWaits(s)) {
    later = { lines: [], to: 'cup', drawn: true };
    return showEvent(EVENT_TEXT.KOSHIEN_DRAW(s.date), 'draw');
  }
  if (nationalHold(s) || nationalToday(s)) return go('national');
  if (matchToday(s)) return go('cup');
  if (heldByMatch()) return;
  rechargeQuota(s.quota, Date.now());
  if (!s.quota.unlimited && s.quota.days <= 0) return openAdvancePanel('進行可能日数がなくなりました。少し待つか、チケットを使うと進められます。');
  const run = () => {
    const { funds } = clubGame();
    sfx.play('day_next');
    const rep = advanceGame(days, true);
    closeModal();
    requestRender();
    reportAdvance(rep);
    if (clubGame().funds > funds) sfx.play('money_in', { delaySec: 0.9, waitMs: 1000 });
  };
  if (!awaitsNational(s, days) && !awaitsChampion(s, days) && !awaitsField(s, days) && !seasonHeavy(s, days) && !fameWaits(days)) return run();
  // 名声度のための大会の計算が間に合っていないときと、秋の地区大会の抽選・選抜の選考・優勝校の決定では、全国の大会をまとめて計算するので数秒かかる。
  // 先に知らせを出し、その間は画面を押せないようにする（夏の甲子園の抽選は、抽選会のロード画面の間に計算する）
  openModal('<div class="modal-back"><div class="adv-wait" role="status">日程を進めています…<b></b></div></div>');
  setTimeout(() => waitFame(days, (done) => {
    const note = document.querySelector('.adv-wait b');
    if (note) note.textContent = `全国の大会を計算しています ${Math.floor(done * 100)}%`;
  }, () => setTimeout(run, 60)), 60);
}

export function toast(msg: string): void {
  const el = document.createElement('div');
  el.textContent = msg;
  el.style.cssText = 'position:absolute;left:50%;bottom:64px;transform:translateX(-50%);background:#0f172aee;color:#fff;padding:9px 18px;border-radius:999px;font-size:16px;font-weight:700;z-index:9999;box-shadow:0 6px 20px rgba(0,0,0,.35);pointer-events:none;max-width:92%';
  (document.getElementById('viewport-stage') ?? document.body).appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

registerActions({
  'ui-tab': (el) => {
    const box = el.closest<HTMLElement>('.tabbed');
    if (!box) return;
    const key = el.dataset.v!;
    setTab(box.dataset.tabs!, key);
    box.querySelectorAll<HTMLElement>(':scope > .tabbar [role=tab]').forEach((b) => {
      b.classList.toggle('on', b === el);
      b.setAttribute('aria-selected', String(b === el));
    });
    box.querySelectorAll<HTMLElement>(':scope > .tabpane').forEach((p) => {
      p.hidden = p.dataset.pane !== key;
    });
  },
  'sub-screen': (el) => {
    setSubScreen(el.dataset.open === '1');
    requestRender();
  },
  go: (el) => go(el.dataset.to as ScreenId),
  'graphics-open': () => openModal(`<div class="modal-back" data-act="close-modal-bg"><div class="modal gq-modal"><div class="modal-head"><h2>🖥️ 画質</h2><button class="x" data-act="close-modal">✕</button></div>
    <div class="gq-body">${graphicsPickHtml()}<p>試合や練習の3Dがカクつくときは、下げてください。すぐに変わり、この端末に残ります。</p></div></div></div>`),
  'graphics-pick': (el) => {
    setGraphicsLevel(el.dataset.v as GraphicsLevel);
    el.closest('.gq-pick')!.outerHTML = graphicsPickHtml();
  },
  'nav-open': (el) => openModal(navMenuHtml(el.dataset.v ?? '')),
  'nav-go': (el) => {
    closeModal();
    go(el.dataset.to as ScreenId);
  },
  'open-advance': () => openAdvancePanel(),
  'go-cup': () => {
    closeModal();
    go(nationalToday(clubGame()) ? 'national' : 'cup');
  },
  'close-modal': () => closeModal(),
  'close-modal-bg': (el, ev) => {
    if (ev.target === el) closeModal();
  },
  advance: () => advanceBy(1),
  ticket: (el) => {
    try {
      applyTicket(el.dataset.kind as 'FREE' | 'PAID');
    } catch (e) {
      toast((e as Error).message);
    }
    openAdvancePanel(el.dataset.kind === 'PAID' ? '💎 青雲チケットを使用しました（上限90日を突破してチャージ）' : '🎫 無料チケットを使用しました（上限90日まで）');
    requestRender();
  },
  'grant-test-ticket': () => {
    game().tickets.paid += 1;
    openAdvancePanel('🧪 テスト用に青雲チケットを1枚付与しました');
    requestRender();
  },
  'event-next': (el) => {
    if (stepEvent()) return;
    const after = el.dataset.after;
    closeModal();
    if (after && afterEvent[after]) {
      const rest = later;
      later = null;
      return afterEvent[after](() => {
        const lines = [...(rest?.drawn ? [firstMatchText()] : []), ...(rest?.lines ?? [])];
        if (lines.length) showEvent(lines, rest!.to);
        else go('cup');
      });
    }
    if (after === 'bench') return actions['bench-open']?.(el, new Event('open'));
    if (after === 'national') go('national');
    else if (after === 'entrance') go('entrance');
    else if (after === 'graduation') go('graduation');
    else if (after === 'tutorial') actions['tut-ask']?.(el, new Event('open'));
    else if (after === 'cup' && currentCup(game())) go('cup');
    else requestRender();
  },
});

export { rankLabel };

