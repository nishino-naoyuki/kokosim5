import '../training.css';
import { fatigueZone } from '../../core/fatigue';
import { abilityRank } from '../../core/abilities';
import { ABILITY_KEYS, ABILITY_LABELS, type AbilityKey, type Player } from '../../core/types';
import { AUTO_IDS, type AutoId, type MenuId } from '../../core/drills';
import { BREAKING_PITCHES, LEARN_GOAL, learningPitch, PITCH_NOTES, pitchSkill, pitchTypesOf, polishTarget, type BreakingPitch } from '../../core/pitchTypes';
import { AUTO_REST_AT, autoWeek, WEEKDAYS, WEEK_PRESETS, PITCHER_PRESETS, forecastWeek, plannedWeek, spreadTeamDays, teamWeek, weekdayOf, type TeamTheme } from '../../core/weekPlan';
import { copyTeamWeek, ensureTraining, game, setAutoRest, setPlanMode, setPitcherDay, setPitcherWeek, setPlayerDays, setTeamDay, setTeamWeek, setLearning, setPolish, touch } from '../../game/state';
import { registerActions, requestRender, shell, toast } from '../core';
import { CAMP_COURSES, CAMP_HARD, campOn } from '../../game/camp';
import { POS_JA, esc, growthLabel, posGroup, rank } from '../format';
import { ALL_GROUPS, AUTO_NAMES, FIELDER_GROUPS, GROUP_LABELS, MENU_LOOK, menusIn, menuTone, PITCHER_GROUPS, pitcherMenusIn, THEME_LOOK, themesIn, themeTone, type MenuGroup } from '../practiceMenu';
import { VERDICTS } from '../../core/growthCurve';
import { judgeNow } from '../growthChart';
import { fullName } from '../lineupBoard';

type View = 'PLAN' | 'PITCH' | 'GROWTH';
let view: View = 'PLAN';
/** かんたん：練習を決める曜日（月曜が0）。null は今日の曜日 */
let pickedDay: number | null = null;
/** かんたん：決めるのは、野手か投手か */
let pickedWho: 'F' | 'P' = 'F';
/** 細かく：マスに入れる練習 */
let brush: MenuId = 'BATTING';
/** 出している練習の分類 */
let kind: MenuGroup = 'WIDE';
type Group = 'ALL' | 'P' | 'IF' | 'OF';
let group: Group = 'ALL';

/** 見こみの棒グラフ。1行に、近い能力をまとめる */
const FORECAST: { label: string; keys: AbilityKey[]; who: 'P' | 'F' | 'C' | 'ALL' }[] = [
  { label: '打撃', keys: ['contact', 'power', 'eye'], who: 'F' },
  { label: 'バント', keys: ['bunt'], who: 'ALL' },
  { label: '守備', keys: ['fielding', 'reaction', 'judgment'], who: 'F' },
  { label: 'リード', keys: ['lead'], who: 'C' },
  { label: '走力・肩', keys: ['speed', 'arm'], who: 'F' },
  { label: '投球', keys: ['control', 'form', 'breaking'], who: 'P' },
  { label: 'スタミナ', keys: ['stamina'], who: 'P' },
  { label: '度胸', keys: ['guts'], who: 'ALL' },
];
const average = (v: number[]): number => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);

function fatigueColor(f: number): string {
  const z = fatigueZone(f);
  return z === 'SAFE' ? '#16a34a' : z === 'CAUTION' ? '#d97706' : '#dc2626';
}

/** この先7日間の、伸びと疲れの見こみ */
function forecastHtml(): string {
  const s = game();
  const f = forecastWeek(s.roster, ensureTraining(s), s.assignments, s.date, s.facilities);
  const of = (who: 'P' | 'F' | 'C' | 'ALL') => s.roster.filter((p) => who === 'ALL' || (who === 'C' ? p.position === 'C' : (p.position === 'P') === (who === 'P')));
  const rows = FORECAST.map((r) => {
    const v = average(of(r.who).flatMap((p) => r.keys.map((k) => f.gains.get(p.id)?.[k] ?? 0)));
    return `<div><span>${r.label}</span><i><i style="width:${Math.min(100, (v / 0.45) * 100)}%"></i></i><b>+${v.toFixed(2)}</b></div>`;
  }).join('');
  const tired = (['F', 'P'] as const).map((w) => {
    const [now, then] = [average(of(w).map((p) => p.fatigue)), average(of(w).map((p) => f.fatigue.get(p.id)!))].map(Math.round);
    return `<span>${w === 'F' ? '野手' : '投手'} ${now}% → <b style="color:${fatigueColor(then)}">${then}%</b></span>`;
  }).join('');
  return `<div class="tw-fore pane-scroll"><div class="tw-bars">${rows}</div>
    <p>疲労の平均　${tired}</p>
    ${f.risky.size ? `<p class="dg">⚠ ${f.risky.size}人の疲労が80%をこえ、けがの心配があります。</p>` : f.autoRests ? `<p>疲れた部員は、のべ${f.autoRests}回 自動で休みます。</p>` : '<p class="ok">この予定なら、無理なく続けられます。</p>'}</div>`;
}

function simpleHtml(): string {
  const plan = ensureTraining(game());
  const today = weekdayOf(game().date);
  const day = pickedDay ?? today;
  const own = pickedWho === 'P';
  const look = own ? MENU_LOOK[plan.pitchers[day]] : THEME_LOOK[plan.week[day]];
  const groups = own ? PITCHER_GROUPS : FIELDER_GROUPS;
  const at = groups.includes(kind) ? kind : 'WIDE';
  const now: readonly string[] = own ? plan.pitchers : plan.week;
  // おまかせを開いているときは、1週間まるごとのおまかせを選べる
  const presets: readonly { id: string; label: string; week: readonly string[] }[] = at === 'AUTO'
    ? AUTO_IDS.map((id) => ({ id, label: AUTO_NAMES[id], week: autoWeek(id) }))
    : own ? PITCHER_PRESETS : WEEK_PRESETS;
  const preset = presets.find((p) => p.week.every((t, i) => t === now[i]))?.id;
  const cell = (who: 'F' | 'P', i: number, cls: string, { icon, title }: { icon: string; title: string }) => {
    const on = i === day && who === pickedWho;
    return `<button class="tw-day ${cls} ${on ? 'on' : ''}" data-act="tw-day" data-who="${who}" data-day="${i}" aria-pressed="${on}" aria-label="${who === 'P' ? '投手' : '野手'} ${WEEKDAYS[i]}曜 ${title}"><i>${icon}</i><b>${title}</b></button>`;
  };
  const choices = own
    ? pitcherMenusIn(at).map((m) => ({ v: m as string, cls: menuTone(m), ...MENU_LOOK[m] }))
    : themesIn(at).map((t) => ({ v: t as string, cls: themeTone(t), ...THEME_LOOK[t] }));
  return `<div class="board tw-simple">
    <div class="bd-panel"><div class="bd-head">チームの1週間（マスを選んで、練習を押す）</div>
      <div class="tw-days"><span></span>${WEEKDAYS.map((w, i) => `<span class="${i === today ? 'today' : ''}">${w}</span>`).join('')}
        <b class="${own ? '' : 'on'}">野手</b>${plan.week.map((t, i) => cell('F', i, themeTone(t), THEME_LOOK[t])).join('')}
        <b class="${own ? 'on' : ''}">投手</b>${plan.pitchers.map((m, i) => cell('P', i, menuTone(m), MENU_LOOK[m])).join('')}</div>
      <div class="tw-kinds">${groups.map((g) => `<button class="${g === at ? 'on' : ''}" aria-pressed="${g === at}" data-act="tw-kind" data-v="${g}">${GROUP_LABELS[g]}</button>`).join('')}</div>
      <div class="tw-themes">${choices.map((c) => `<button class="${c.cls} ${c.v === now[day] ? 'on' : ''}" data-act="tw-theme" data-theme="${c.v}" title="${c.sub}"><i>${c.icon}</i>${c.title}</button>`).join('')}</div>
      <p class="tw-say"><b>${own ? '投手' : '野手'}の${WEEKDAYS[day]}曜 ${look.title}</b>　${look.sub}</p>
      <div class="tw-presets"><span>${own ? '投手' : '野手'}を<br>まとめて</span>${presets.map((p) => `<button class="${p.id === preset ? 'on' : ''}" data-act="tw-preset" data-id="${p.id}">${p.label}</button>`).join('')}</div>
    </div>
    <div class="bd-panel"><div class="bd-head">1週間の伸びの見こみ（平均）</div>${forecastHtml()}</div>
  </div>`;
}

/** 投手ごとの持ち球と、次に覚える球種 */
function pitchHtml(): string {
  const s = game();
  const plan = ensureTraining(s);
  const men = s.roster.filter((p) => p.position === 'P').sort((a, b) => b.grade - a.grade);
  return `<div class="board tw-growth"><div class="bd-panel"><div class="bd-head">みがく球種と、次に覚える球種（押して選びます）</div>
    <div class="tw-men pane-scroll">${men.map((p) => {
    const known = pitchTypesOf(p);
    const aim = learningPitch(p);
    const week = plannedWeek(plan, p, s.assignments[p.id] ?? 'REST');
    const [days, polishDays] = [week.filter((m) => m === 'NEWPITCH').length, week.filter((m) => m === 'POLISH').length];
    const best = polishTarget(p);
    const done = Math.floor(((p.learning?.progress ?? 0) / LEARN_GOAL) * 100);
    return `<div class="tw-pitcher"><button class="tw-who" data-act="pl-detail" data-tab="pitch" data-id="${p.id}"><b>${fullName(p)}</b><span>${p.grade}年・変化球 ${rank(p.abilities.breaking)}</span></button>
      <div class="tw-pitches">${BREAKING_PITCHES.map((t) => known.includes(t)
    ? `<button class="have ${t === best ? 'polish' : ''}" aria-pressed="${t === best}" data-act="tw-polish" data-id="${p.id}" data-v="${t}" title="${PITCH_NOTES[t]}"><b>${t}</b><small>制${Math.round(pitchSkill(p, t).control)} キレ${Math.round(pitchSkill(p, t).sharp)}</small></button>`
    : `<button class="${t === aim ? 'on' : ''}" aria-pressed="${t === aim}" data-act="tw-learn" data-id="${p.id}" data-v="${t}" title="${PITCH_NOTES[t]}">${t}</button>`).join('')}</div>
      <div class="tw-learn"><span>💎 ${polishDays ? `週${polishDays}日` : '練習なし'}</span>${aim ? `<i><i style="width:${done}%"></i></i><span>✨ ${done}%・${days ? `週${days}日` : '練習なし'}</span>` : '<span>全部覚えました</span>'}</div></div>`;
  }).join('') || '<p>投手がいません。</p>'}</div>
    <p class="tw-say">緑は投げられる球（💎をみがく）、白はまだの球（黄をいま練習）。途中で変えると、覚える進み具合は半分です。</p></div></div>`;
}

/** 「細かく」の表に出す部員 */
function listed(): Player[] {
  const order = ['P', 'C', 'IF', 'OF'];
  return game().roster
    .filter((p) => {
      const g = posGroup(p.position);
      return group === 'ALL' || (group === 'IF' ? g === 'IF' || g === 'C' : g === group);
    })
    .sort((a, b) => order.indexOf(posGroup(a.position)) - order.indexOf(posGroup(b.position)) || b.grade - a.grade);
}

function detailHtml(): string {
  const s = game();
  const plan = ensureTraining(s);
  const today = weekdayOf(s.date);
  const groups: [Group, string][] = [['ALL', '全員'], ['P', '投手'], ['IF', '捕・内野'], ['OF', '外野']];
  return `<div class="board tw-detail">
    <div class="bd-panel"><select class="tw-kindsel" aria-label="練習の分類">${ALL_GROUPS.map((g) => `<option value="${g}" ${g === kind ? 'selected' : ''}>${GROUP_LABELS[g]}</option>`).join('')}</select>
      <div class="tw-brushes">${menusIn(kind).map((m) => `<button class="${menuTone(m)} ${m === brush ? 'on' : ''}" data-act="tw-brush" data-menu="${m}" title="${MENU_LOOK[m].sub}"><i>${MENU_LOOK[m].icon}</i>${MENU_LOOK[m].title}</button>`).join('')}</div>
      <button class="tw-copy" data-act="tw-copy">かんたんに<br>合わせる</button>
    </div>
    <div class="bd-panel"><div class="bd-head">「${MENU_LOOK[brush].title}」を入れる：マスで1日、名前で1週間、曜日で全員<span class="tw-mark">かんたんと違う日</span></div>
      <div class="tw-grid pane-scroll"><div class="tw-row tw-top"><select aria-label="出す部員" class="tw-group">${groups.map(([k, l]) => `<option value="${k}" ${k === group ? 'selected' : ''}>${l}</option>`).join('')}</select>${WEEKDAYS.map((w, i) => `<button class="${i === today ? 'today' : ''}" data-act="tw-paint" data-day="${i}" aria-label="${w}曜を全員">${w}</button>`).join('')}</div>
        ${listed().map((p) => {
    const f = Math.round(p.fatigue);
    const usual = s.assignments[p.id] ?? 'REST';
    const team = teamWeek(plan, p, usual);
    return `<div class="tw-row"><button class="tw-name" data-act="tw-paint" data-id="${p.id}"><b>${esc(p.name.family)}</b><span>${POS_JA[p.position]}${p.grade}年 ${p.injury ? `<em class="dg">${p.injury.kind === 'COLD' ? '🤧' : p.injury.kind === 'STUDY' ? '📝' : '🚑'}${p.injury.daysRemaining}日</em>` : `<em style="color:${fatigueColor(f)}">${f}%</em>`}</span></button>
          ${plannedWeek(plan, p, usual).map((m, i) => `<button class="${menuTone(m)} ${m === team[i] ? '' : 'own'}" data-act="tw-paint" data-id="${p.id}" data-day="${i}" aria-label="${esc(p.name.family)} ${WEEKDAYS[i]}曜 ${MENU_LOOK[m].title}">${MENU_LOOK[m].title}</button>`).join('')}</div>`;
  }).join('')}</div>
    </div>
  </div>`;
}

/** 今年度に伸びた能力。大きく伸びた部員から並べる */
function growthHtml(): string {
  const s = game();
  const base = s.growthBase ?? {};
  const men = s.roster.map((p) => {
    const ups = ABILITY_KEYS.map((k, i) => ({ k, from: base[p.id]?.[i] ?? p.abilities[k], to: p.abilities[k] })).filter((u) => u.k !== 'accel' && (u.k !== 'lead' || p.position === 'C') && u.to - u.from >= 0.1).sort((a, b) => b.to - b.from - (a.to - a.from));
    return { p, ups, verdict: VERDICTS[judgeNow(p).verdict], total: ups.reduce((n, u) => n + u.to - u.from, 0) };
  }).sort((a, b) => b.total - a.total);
  return `<div class="board tw-growth"><div class="bd-panel"><div class="bd-head">今年度の伸び（よく伸びた順。押すと成長曲線）</div>
    <div class="tw-men pane-scroll">${men.map(({ p, ups, verdict }) => `<button data-act="pl-detail" data-tab="growth" data-id="${p.id}"><span class="tw-who"><b>${fullName(p)}</b><span>${POS_JA[p.position]}・${p.grade}年・${growthLabel(p)}</span></span><span class="badge ${verdict.cls}">${verdict.label}</span>
      ${ups.slice(0, 3).map((u) => {
    const up = abilityRank(u.from) !== abilityRank(u.to);
    return `<span class="tw-up ${up ? 'rankup' : ''}"><span>${ABILITY_LABELS[u.k]}</span><span>${up ? `<span class="rk rk-${abilityRank(u.from)}">${abilityRank(u.from)}</span>▸` : ''}${rank(u.to)}</span><b>+${(u.to - u.from).toFixed(1)}</b></span>`;
  }).join('') || '<span class="tw-none">練習すると、ここに伸びが出ます</span>'}</button>`).join('')}</div></div></div>`;
}

export function renderTraining(): string {
  const plan = ensureTraining(game());
  const camp = campOn(game(), game().date);
  const tabs: [string, string, boolean][] = [['SIMPLE', 'かんたん', view === 'PLAN' && plan.mode === 'SIMPLE'], ['DETAIL', '細かく', view === 'PLAN' && plan.mode === 'DETAIL'], ['PITCH', '⚾ 球種', view === 'PITCH'], ['GROWTH', '📈 伸び', view === 'GROWTH']];
  const body = `<div class="fit tw">
    <div class="tw-bar"><div class="tabset">${tabs.map(([k, l, on]) => `<button class="${on ? 'on' : ''}" aria-pressed="${on}" data-act="tw-tab" data-v="${k}">${l}</button>`).join('')}</div>
      <button class="tw-auto ${plan.autoRest ? 'on' : ''}" role="switch" aria-checked="${plan.autoRest}" data-act="tw-auto"><i></i>疲労${AUTO_REST_AT}%で自動の休み</button></div>
    ${camp ? `<p class="tw-camp">🏕️ 合宿中は、特別メニュー（${CAMP_COURSES[camp.course].label}・${CAMP_HARD[camp.load].label}）で練習します。ここで決めた予定は、合宿が終わってから使います。</p>` : ''}
    ${view === 'GROWTH' ? growthHtml() : view === 'PITCH' ? pitchHtml() : plan.mode === 'DETAIL' ? detailHtml() : simpleHtml()}
  </div>`;
  return shell('training', null, body);
}

export function bindTraining(root: HTMLElement): void {
  root.querySelector<HTMLSelectElement>('.tw-group')?.addEventListener('change', (ev) => {
    group = (ev.target as HTMLSelectElement).value as Group;
    requestRender();
  });
  root.querySelector<HTMLSelectElement>('.tw-kindsel')?.addEventListener('change', (ev) => {
    kind = (ev.target as HTMLSelectElement).value as MenuGroup;
    brush = menusIn(kind)[0];
    requestRender();
  });
}

const act = (fn: (el: HTMLElement) => void) => (el: HTMLElement) => {
  fn(el);
  requestRender();
};

/** 「かんたん」で決めた曜日を、「細かく」の予定にも入れて保存する */
function spread(days: readonly number[]): void {
  const s = game();
  spreadTeamDays(ensureTraining(s), s.roster, s.assignments, pickedWho, days);
  touch();
}

registerActions({
  'tw-tab': act((el) => {
    const v = el.dataset.v!;
    view = v === 'GROWTH' || v === 'PITCH' ? v : 'PLAN';
    if (v === 'SIMPLE' || v === 'DETAIL') setPlanMode(v);
  }),
  'tw-auto': act(() => setAutoRest(!ensureTraining(game()).autoRest)),
  'tw-day': act((el) => {
    pickedDay = Number(el.dataset.day);
    pickedWho = el.dataset.who === 'P' ? 'P' : 'F';
  }),
  'tw-theme': act((el) => {
    const day = pickedDay ?? weekdayOf(game().date);
    if (pickedWho === 'P') setPitcherDay(day, el.dataset.theme as MenuId);
    else setTeamDay(day, el.dataset.theme as TeamTheme, 'F');
    spread([day]);
  }),
  'tw-kind': act((el) => {
    kind = el.dataset.v as MenuGroup;
  }),
  'tw-polish': act((el) => setPolish(el.dataset.id!, el.dataset.v as BreakingPitch)),
  'tw-learn': act((el) => setLearning(el.dataset.id!, el.dataset.v as BreakingPitch)),
  'tw-preset': act((el) => {
    const auto = AUTO_IDS.find((id) => id === el.dataset.id) as AutoId | undefined;
    if (auto) {
      if (pickedWho === 'P') setPitcherWeek(autoWeek(auto));
      else setTeamWeek(autoWeek(auto), 'F');
    } else if (pickedWho === 'P') setPitcherWeek(PITCHER_PRESETS.find((p) => p.id === el.dataset.id)!.week);
    else setTeamWeek(WEEK_PRESETS.find((p) => p.id === el.dataset.id)!.week, 'F');
    spread([0, 1, 2, 3, 4, 5, 6]);
  }),
  'tw-brush': act((el) => {
    brush = el.dataset.menu as MenuId;
  }),
  'tw-copy': act(() => {
    copyTeamWeek();
    toast('全員の予定を、かんたんの予定に戻しました');
  }),
  'tw-paint': act((el) => {
    const { id, day } = el.dataset;
    setPlayerDays(id ? [id] : listed().map((p) => p.id), day ? [Number(day)] : [0, 1, 2, 3, 4, 5, 6], brush);
  }),
});
