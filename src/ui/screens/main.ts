import { FACILITY_ITEMS, effectText } from '../../core/facilities';
import { WEEKDAYS, weekdayOf } from '../../core/weekPlan';
import { pitchVelocity } from '../../core/abilities';
import { QUOTA_MAX_DAYS, rechargeQuota } from '../../core/quota';
import { baseMenu } from '../../core/drills';
import { reputationRank, type Player, type TrainingMenu } from '../../core/types';
import { benchDue, cupKey } from '../../game/bench';
import { currentLineup } from '../../game/lineup';
import { ownFame } from '../../game/fame';
import { nationalBusy, nationalHold, nationalToday } from '../../game/national';
import { currentCup, matchToday, nextOfficial } from '../../game/qualifier';
import { ensureTraining, game, menuFor, overall } from '../../game/state';
import { CAMP_VIEWS, PracticeScene, type PracticeFocus, type Season } from '../../render/practiceScene';
import { CAMP_COURSES, CAMP_HARD, campDay, campOn } from '../../game/camp';
import { suspendedInfo } from '../../game/suspend';
import { registerActions, shell, schoolFull, schoolName } from '../core';
import { heldText } from '../heldMatch';
import { posGroup, MENU_ICON, MENU_META, MENU_ORDER, POS_LONG, esc, facilityImg, repLabel, yen } from '../format';
import { posFit } from '../lineupBoard';
import type { ManagerMood } from '../../render/managerPortrait';
import { managerImg, managerTitle } from '../managerImg';

const seasonOf = (m: number): Season => (m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter');

/** 今日の日付と次の大会。押すと、日付を選んで進めるカレンダーが開く */
function calendarHtml(): string {
  const s = game();
  const { month, day } = s.date;
  const nm = nextOfficial(s);
  return `<button class="cal" data-act="cal-open" aria-label="カレンダーを開く"><span>📅 <small>日付を選んで進む</small></span><span class="d">${month}月${day}日 (${WEEKDAYS[weekdayOf(s.date)]})</span><span class="c">${nm.daysLeft ? `${esc(nm.short)}まで <b>${nm.daysLeft}</b>日` : `<b>本日 ${esc(nm.short)}</b>`}</span></button>`;
}

/** 今日の練習メニューごとの部員（ケガ人と、疲れて休む部員は休養に入る） */
function practiceGroups(): Map<TrainingMenu, Player[]> {
  const s = game();
  const groups = new Map<TrainingMenu, Player[]>(MENU_ORDER.map((m) => [m, []]));
  for (const p of s.roster) {
    const menu = baseMenu(menuFor(s, p));
    // 外野手の守備の練習は、外野で行う
    groups.get(menu === 'INFIELD' && posGroup(p.position) === 'OF' ? 'OUTFIELD' : menu)!.push(p);
  }
  return groups;
}

// ---------------------------------------------------------------------------
// マネージャーのひとこと（今の部の状態から作る）
// ---------------------------------------------------------------------------
interface Tip { text: string; mood?: ManagerMood; label?: string; act?: string; data?: string }

function managerTips(): Tip[] {
  const s = game();
  const full = (p: Player) => `<b>${esc(p.name.family)}</b>くん`;
  const tips: Tip[] = [];
  const goTo = (to: string) => ({ act: 'go', data: `data-to="${to}"` });
  const detail = (p: Player) => ({ act: 'pl-detail', data: `data-id="${p.id}"` });

  const held = suspendedInfo(s);
  if (held) tips.push({ text: `<b>${esc(schoolFull(held.opponent))}</b>との試合が、途中で止まっています。みんな、待っていますよ！`, mood: 'SERIOUS', label: '続きから', act: 'resume-match' });
  const nm = nextOfficial(s);
  const cup = currentCup(s);
  const [hold, japan] = [nationalHold(s), nationalBusy(s)];
  if (hold) tips.push({ text: hold === 'OFFER' ? '<b>日本代表の監督</b>の依頼が届いています。お返事を待っているそうです！' : '<b>日本代表の20人</b>を、まだ選んでいません。', mood: 'JOY', label: '見る', ...goTo('national') });
  else if (japan?.next) tips.push({ text: `<b>${esc(japan.title)}</b>の${japan.next.name}は、${japan.next.date.month}月${japan.next.date.day}日です。${japan.next.opponent ? `相手は<b>${esc(schoolFull(japan.next.opponent.name))}</b>です。` : ''}`, mood: 'SERIOUS', label: '代表', ...goTo('national') });
  if (benchDue(s) && (s.benchAsked === cupKey(benchDue(s)!) || (nm.daysLeft ?? 99) <= 7)) tips.push({ text: '<b>ベンチ入りの選手</b>と背番号が、まだ決まっていません。', mood: 'WORRY', label: '決める', act: 'bench-open' });
  if (cup?.next) tips.push({
    text: nm.daysLeft === 0
      ? `今日は<b>${esc(nm.label)}</b>の日です！${cup.next.opponent ? `相手は<b>${esc(schoolFull(cup.next.opponent.name))}</b>です。` : ''}`
      : `<b>${esc(nm.label)}</b>まで、あと<b>${nm.daysLeft}日</b>です。${cup.count ? esc(cup.count) : `${cup.goal}まで、あと${cup.dates.length - cup.next.round}勝！`}`,
    mood: 'SERIOUS',
    label: '大会', ...goTo('cup'),
  });
  else tips.push(nm.daysLeft === 0
    ? { text: `今日は<b>${esc(nm.label)}</b>の開幕日です！` }
    : { text: `<b>${esc(nm.label)}</b>まで、あと<b>${nm.daysLeft}日</b>です。${nm.daysLeft <= 14 ? 'いよいよですね！' : '今のうちに力をつけましょう。'}`, label: 'オーダー', ...goTo('order') });

  const hurt = s.roster.filter((p) => p.injury);
  if (hurt.length) tips.push({ text: `${full(hurt[0])}${hurt.length > 1 ? `たち${hurt.length}人` : ''}が${hurt[0].injury!.kind === 'COLD' ? '風邪' : hurt[0].injury!.kind === 'STUDY' ? '補習' : 'ケガ'}で休んでいます。${full(hurt[0])}は、あと${hurt[0].injury!.daysRemaining}日で${hurt[0].injury!.kind === 'STUDY' ? '終わる' : '治る'}そうです。`, mood: 'WORRY', label: '様子を見る', ...detail(hurt[0]) });
  const tired = s.roster.filter((p) => !p.injury && p.fatigue >= 60).sort((a, b) => b.fatigue - a.fatigue);
  if (tired.length && !ensureTraining(s).autoRest) tips.push({ text: `${full(tired[0])}${tired.length > 1 ? `など${tired.length}人` : ''}に疲れがたまっています。休ませてあげませんか？`, mood: 'WORRY', label: '練習指示', ...goTo('training') });
  const hot = s.roster.filter((p) => !p.injury && p.condition >= 3).sort((a, b) => b.condition - a.condition)[0];
  if (hot) tips.push({ text: `${full(hot)}、絶好調です！ 試合で使ってみたいですね。`, mood: 'JOY', label: '能力を見る', ...detail(hot) });

  const wrong = currentLineup().map((l) => ({ l, p: s.roster.find((x) => x.id === l.playerId) })).filter((x) => x.p && ['△', '×'].includes(posFit(x.p, x.l.pos).sym))[0];
  if (wrong) tips.push({ text: `スタメンの${full(wrong.p!)}、<b>${POS_LONG[wrong.l.pos]}</b>はあまり得意じゃないみたいです。`, label: 'オーダー', ...goTo('order') });

  const ace = s.roster.filter((p) => p.position === 'P').sort((a, b) => overall(b) - overall(a))[0];
  const bat = s.roster.filter((p) => p.position !== 'P').sort((a, b) => overall(b) - overall(a))[0];
  if (ace) tips.push({ text: `エースは${full(ace)}。最速<b>${Math.round(pitchVelocity(ace.abilities.arm, ace.abilities.form, ace.traits))}km/h</b>です！`, mood: 'SMILE', label: '能力を見る', ...detail(ace) });
  if (bat) tips.push({ text: `野手でいちばん頼りになるのは、${bat.grade}年の${full(bat)}です。`, label: '能力を見る', ...detail(bat) });
  if (!s.facilities.length) tips.push({ text: `部費が<b>${yen(s.funds)}</b>あります。練習の道具をそろえませんか？`, mood: 'WINK', label: '部費・設備', ...goTo('facility') });
  if (s.quota.days <= 0) tips.unshift({ text: '進行可能日数がなくなりました。少し待つか、チケットを使いましょう。', mood: 'CALM', label: '日程を見る', act: 'open-advance' });
  return tips;
}

let tips: Tip[] = [];
let tipAt = 0;
const tipHtml = (): string => {
  const t = tips[tipAt % tips.length];
  return `<span class="mg-text">${t.text}</span>${t.act ? `<button class="mg-go" data-act="${t.act}" ${t.data ?? ''}>${t.label} ▶</button>` : ''}`;
};
const tipFace = (): string => managerImg('JERSEY', tips[tipAt % tips.length]?.mood, 'FACE');
function nextTip(): void {
  const el = document.getElementById('mg-tip');
  if (!el || !tips.length) return;
  tipAt++;
  el.innerHTML = tipHtml();
  document.querySelector('.mg-face')!.innerHTML = tipFace();
  el.classList.remove('pop');
  void el.offsetWidth;
  el.classList.add('pop');
}

// ---------------------------------------------------------------------------
// 画面
// ---------------------------------------------------------------------------
const MENU_SHORT: Record<TrainingMenu, string> = { BATTING: '打撃', BUNT: 'バント', INFIELD: '内野', OUTFIELD: '外野', PITCHING: '投手', PHYSICAL: '体力', REST: '休養' };

export function renderMain(): string {
  const s = game();
  const held = suspendedInfo(s);
  rechargeQuota(s.quota, Date.now());
  const q = s.quota;
  const rep = Math.round(s.school.reputation);
  const groups = practiceGroups();
  tips = managerTips();
  const face = tipFace();
  const camp = campOn(s, s.date);
  const body = `<div class="scene ${seasonOf(s.date.month)}">
    <div id="practice-host" class="practice-host"></div>
    <button class="hud-school" data-act="open-schools" title="校名とユニフォームを変える">
      <div class="crest" style="background:${s.school.uniform.capColor}">${esc(schoolName(s.school.name)[0])}</div>
      <div class="hs-main">
        <div class="hs-name">${esc(schoolFull(s.school.name))} <small>${esc(s.school.prefecture)}・部員${s.roster.length}名</small></div>
        <div class="hs-sub"><span class="hs-rank">${reputationRank(rep)}</span>${esc(repLabel(rep))}<span class="meter"><i style="width:${rep}%"></i></span><b class="hs-funds">${yen(s.funds)}</b></div>
      </div>
    </button>
    <div class="hud-line"><button class="hud-quota" data-act="open-advance">⏳ 進行可能 <b>${q.days}日</b>${q.days > QUOTA_MAX_DAYS ? ' <span class="badge gold">上限突破</span>' : ''} <small>🎫${s.tickets.free} 💎${s.tickets.paid}</small></button></div>
    ${calendarHtml()}
    ${camp ? `<div class="hud-camp">${camp.kind === 'SUMMER' ? '🏕️ 夏' : '🏔️ 冬'}の合宿 <b>${campDay(camp, s.date)}日目</b><small>${CAMP_COURSES[camp.course].label}・${CAMP_HARD[camp.load].label}</small></div>` : ''}
    <div class="hud-now" id="practice-now"></div>
    <div class="hud-manager">
      <button class="mg-face" data-act="mg-next" title="${esc(managerTitle())}" aria-label="次のひとこと">${face}</button>
      <div class="mg-bubble pop" id="mg-tip">${tipHtml()}</div>
    </div>
    <div class="hud-bar">
      <div class="hud-groups">
        <button data-act="practice-focus" data-v=""><span class="ic">🏫 </span>全体</button>
        ${MENU_ORDER.filter((m) => groups.get(m)!.length).map((m) => `<button data-act="practice-focus" data-v="${m}"><span class="ic">${MENU_ICON[m]} </span>${MENU_SHORT[m]}<b>${groups.get(m)!.length}</b></button>`).join('')}
        ${camp ? Object.entries(CAMP_VIEWS).map(([id, v]) => `<button data-act="practice-focus" data-v="item:${id}"><span class="ic">${v.icon} </span>${v.label}</button>`).join('') : s.facilities.length ? `<button data-act="practice-item" data-v="item"><span class="ic">🧰 </span>道具<b>${s.facilities.length}</b></button>` : ''}
      </div>
      <div class="hud-more"><button class="hud-anthem" data-act="open-anthem" title="校歌を作る">校歌</button><button class="hud-anthem" data-act="open-fame" title="監督の名声度">名声度 <b>${ownFame(s).total}</b></button></div>
      ${held
        ? `<button class="btn-playball held" data-act="resume-match"><small>中断中　${heldText(held)}</small>⚾ 試合の続きから ▶</button>`
        : nationalHold(s) || nationalToday(s)
        ? `<button class="btn-playball" data-act="go" data-to="national">🌏 ${nationalToday(s) ? '日本代表の試合へ' : '日本代表の依頼'} ▶</button>`
        : nationalBusy(s)
        ? '<button class="btn gold cup-link" data-act="go" data-to="national">🌏 日本代表</button>'
        : matchToday(s)
        ? '<button class="btn-playball" data-act="go" data-to="cup">⚾ 公式戦へ ▶</button>'
        : `${currentCup(s)?.next || currentCup(s)?.upcoming ? '<button class="btn gold cup-link" data-act="go" data-to="cup">🏆 大会</button>' : ''}<button class="btn-playball" data-act="start-demo-match">⚾ 練習試合を行う</button>`}
    </div>
  </div>`;
  return shell('main', null, body);
}

let practice: PracticeScene | null = null;
/** 部費・設備の画面から「グラウンドで見る」で来たときの、見せる道具 */
let wanted: string | null = null;
export const showItemOnGround = (id: string): void => { wanted = id; };
let tipTimer = 0;

/** 前に見た校庭の小さな絵。試合の間に3Dを片づけても、戻ったときにすぐ見せられる */
let still: { school: string; img: HTMLCanvasElement } | null = null;
function keepStill(): void {
  const img = practice?.still();
  if (img) still = { school: shownSchool, img };
}
/** 映す場所。合宿の間は、校庭の絵を出さない */
const placeKey = (): string => `${game().school.name}/${campOn(game(), game().date)?.key ?? ''}`;
/** 練習風景に映している場所 */
let shownSchool = '';

function showFocus(f: PracticeFocus, first: boolean): void {
  const campView = f?.startsWith('item:camp_') ? CAMP_VIEWS[f.slice(5) as keyof typeof CAMP_VIEWS] : undefined;
  document.querySelectorAll<HTMLElement>('.hud-groups button').forEach((b) => b.classList.toggle('on', b.dataset.v === (campView ? f : f?.startsWith('item:') ? 'item' : f ?? '')));
  const now = document.getElementById('practice-now');
  if (!now) return;
  const item = f?.startsWith('item:') ? FACILITY_ITEMS.find((x) => x.id === f.slice(5)) : undefined;
  // 道具の説明は、マネージャーのひとことの場所に出す（3Dの道具に重ならないように）
  now.classList.toggle('item', !!item);
  now.closest('.scene')?.classList.toggle('show-item', !!item);
  now.innerHTML = item ? `${facilityImg(item.id)}<div><b>${esc(item.name)}</b><em>${esc(effectText(item))}</em></div>`
    : campView ? `<b>${campView.icon} ${campView.label}</b> ${campView.note}`
    : f ? `<b>${MENU_META[f as TrainingMenu].title}</b> ${MENU_META[f as TrainingMenu].sub}` : '';
  now.classList.remove('pop');
  void now.offsetWidth;
  now.classList.add('pop');
  if (!first) document.getElementById('practice-host')?.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
}

/** 描いた後に、3Dの練習風景を背景へ取り付ける */
export function mountMain(): void {
  clearInterval(tipTimer);
  tipTimer = window.setInterval(() => {
    if (!document.getElementById('mg-tip')) clearInterval(tipTimer);
    else if (!document.querySelector('.modal-back, .ev-wrap')) nextTip();
  }, 7000);
  const host = document.getElementById('practice-host');
  if (!host) return;
  const s = game();
  const input = { groups: practiceGroups(), jersey: s.jersey, uniform: s.school.uniform, season: seasonOf(s.date.month), owned: campOn(s, s.date) ? [] : s.facilities, camp: !!campOn(s, s.date) };
  try {
    practice ??= new PracticeScene();
    // すぐに映せないときは、前に見た絵を出しておき、裏で3Dを作って入れ替える。絵がないのは、ゲームを開いて最初の1回だけ
    let cover: HTMLElement | null = null;
    if (!practice.fits(input)) {
      keepStill();
      if (still?.school === placeKey()) {
        cover = still.img;
        cover.className = 'practice-still';
      } else {
        cover = document.createElement('div');
        cover.className = 'practice-wait';
        cover.textContent = 'グラウンドを準備しています…';
      }
      host.append(cover);
    }
    shownSchool = placeKey();
    practice.onFocus = showFocus;
    practice.mount(host, input, () => {
      if (!cover) return;
      const old = cover;
      old.classList.add('done');
      setTimeout(() => { if (old.classList.contains('done')) old.remove(); }, 400);
    });
    if (wanted) practice.select(`item:${wanted}`);
    wanted = null;
  } catch (e) {
    console.error(e);
    host.innerHTML = '';
  }
}

/** 試合の3Dと同時に持たないよう、試合へ移るときに片づける */
export function releaseMain(): void {
  keepStill();
  practice?.dispose();
  practice = null;
}

registerActions({
  'mg-next': () => nextTip(),
  'practice-item': () => practice?.nextItem(),
  'practice-focus': (el) => practice?.select((el.dataset.v || null) as PracticeFocus),
});
