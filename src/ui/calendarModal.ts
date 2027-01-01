import { summerCampEvent } from '../game/camp';
import { addDays, dateKey, fixedEventOn, milestonesFor, toUtc, type GameDate } from '../core/calendar';
import { rechargeQuota } from '../core/quota';
import { WEEKDAYS, weekdayOf } from '../core/weekPlan';
import { farewellEvent, newManagerEvent } from '../game/farewell';
import { homeDays, matchToday, officialMatchDates, ownCups, schoolEvents } from '../game/qualifier';
import { nationalCup, nationalEvents, nationalToday } from '../game/national';
import { clubGame as game } from '../game/state';
import { suspendedInfo } from '../game/suspend';
import { advanceBy, closeModal, go, openModal, registerActions } from './core';
import { esc } from './format';

/** 日付を押すと「この日まで進めますか？」と聞くカレンダー */
let shift = 0;
let target: string | null = null;
const MAX_SHIFT = 11;

const daysTo = (d: GameDate): number => Math.round((toUtc(d) - toUtc(game().date)) / 86_400_000);
const jp = (d: GameDate): string => `${d.month}月${d.day}日（${WEEKDAYS[weekdayOf(d)]}）`;
const parse = (key: string): GameDate => {
  const [year, month, day] = key.split('-').map(Number);
  return { year, month, day };
};

/** その日の前に止まる、最初の用事（わかっている試合と行事） */
function firstStop(until: number): string | null {
  const s = game();
  const japan = s.national?.status === 'PICKED' ? nationalCup(s)?.next : null;
  const matches = new Set([...officialMatchDates(s), ...(japan ? [dateKey(japan.date)] : [])]);
  const events = [...schoolEvents(s), ...summerCampEvent(s), ...farewellEvent(s), ...nationalEvents(s), ...newManagerEvent(s)];
  for (let i = 1; i < until; i++) {
    const d = addDays(s.date, i);
    const ev = fixedEventOn(d, events);
    if (matches.has(dateKey(d)) || matches.has(dateKey(addDays(d, 1)))) return `${d.month}月${d.day}日（公式戦${matches.has(dateKey(d)) ? '' : 'の前日'}）`;
    if (ev) return `${d.month}月${d.day}日（${ev.label}）`;
  }
  return null;
}

function draw(): void {
  const s = game();
  const first = new Date(Date.UTC(s.date.year, s.date.month - 1 + shift, 1));
  const [year, month] = [first.getUTCFullYear(), first.getUTCMonth() + 1];
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const matches = new Map([...ownCups(s), ...(s.national?.status === 'PICKED' && nationalCup(s) ? [nationalCup(s)!] : [])].flatMap((c) => [...(c.earlier ?? []), ...c.path].filter((m) => !m.bye).map((m) => [dateKey(m.date), `${c.title} ${m.name}`] as const)));
  const openings = milestonesFor(homeDays(s), year);
  const events = [...schoolEvents(s), ...summerCampEvent(s), ...farewellEvent(s), ...nationalEvents(s), ...newManagerEvent(s)];
  const goal = target ? daysTo(parse(target)) : 0;
  const cells = Array.from({ length: (first.getUTCDay()) }, () => '<span></span>');
  for (let day = 1; day <= count; day++) {
    const d = { year, month, day };
    const n = daysTo(d);
    const match = matches.get(dateKey(d)) ?? openings.find((m) => m.month === month && m.day === day)?.label;
    const ev = fixedEventOn(d, events);
    const label = [match, ev?.label].filter(Boolean).join('・');
    cells.push(`<button class="${n === 0 ? 'today' : ''} ${n > 0 && n <= goal ? 'in' : ''} ${n === goal && goal ? 'goal' : ''}" ${n > 0 ? '' : 'disabled'} data-act="cal-pick" data-date="${dateKey(d)}" title="${esc(label)}" aria-label="${jp(d)}${label ? ` ${esc(label)}` : ''}">${day}${match ? '<em>⚾</em>' : ev ? `<em>${ev.kind.includes('TEST') ? '📝' : '📌'}</em>` : ''}</button>`);
  }
  let foot = '<p>進めたい日を押してください。</p>';
  const held = suspendedInfo(s);
  // 中断中の試合があっても、日程は見られる。進めるのは、試合を続けるか、やめるかを決めてから
  if (held) foot = `<p><b>${esc(held.opponent)}</b>との試合が、${held.inning}回${held.isBottom ? '裏' : '表'}で止まっています。<br>日程を進めるには、試合を続けるか、やめるかを先に決めてください。</p><button class="btn gold" data-act="go-held">⚾ 試合の画面へ ▶</button>`;
  else if (matchToday(s) || nationalToday(s)) foot = '<p>今日は公式戦の日です。試合を終えると、日程を進められます。</p><button class="btn gold" data-act="go-cup">⚾ 試合へ ▶</button>';
  else if (target) {
    const d = parse(target);
    const label = [matches.get(target) ?? milestonesFor(homeDays(s), d.year).find((m) => m.month === d.month && m.day === d.day)?.label, fixedEventOn(d, events)?.label].filter(Boolean).join('・');
    const stop = firstStop(goal);
    const short = !s.quota.unlimited && goal > s.quota.days;
    foot = `<p><b>${jp(d)}</b>（${goal}日）<br>この日まで進めますか？${label ? `<br>${esc(label)}` : ''}${short ? `<br><span class="dg">進行可能日数は、残り${s.quota.days}日です。</span>` : stop ? `<br>${esc(stop)}で、いったん止まります。` : ''}</p>
      <button class="btn" data-act="cal-cancel">やめる</button><button class="btn primary" data-act="cal-go">進める ▶</button>`;
  }
  openModal(`<div class="modal-back" data-act="close-modal-bg"><div class="modal cal-modal">
    <div class="modal-head"><button class="x" data-act="cal-month" data-v="-1" ${shift ? '' : 'disabled'} aria-label="前の月">◀</button><h2>${year}年 ${month}月</h2><button class="x" data-act="cal-month" data-v="1" ${shift < MAX_SHIFT ? '' : 'disabled'} aria-label="次の月">▶</button><button class="x" data-act="close-modal">✕</button></div>
    <div class="cal-cols"><div class="cal-days">${['日', '月', '火', '水', '木', '金', '土'].map((w, i) => `<span class="dow ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</span>`).join('')}${cells.join('')}</div>
    <div class="cal-foot">${foot}</div></div></div></div>`);
}

registerActions({
  'cal-open': () => {
    shift = 0;
    target = null;
    rechargeQuota(game().quota, Date.now());
    draw();
  },
  'go-held': () => {
    closeModal();
    go('match');
  },
  'cal-month': (el) => {
    shift = Math.max(0, Math.min(MAX_SHIFT, shift + Number(el.dataset.v)));
    draw();
  },
  'cal-pick': (el) => {
    target = el.dataset.date!;
    draw();
  },
  'cal-cancel': () => {
    target = null;
    draw();
  },
  'cal-go': () => {
    const n = target ? daysTo(parse(target)) : 0;
    closeModal();
    if (n > 0) advanceBy(n);
  },
});
