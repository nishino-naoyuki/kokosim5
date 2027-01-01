import { abilityRank } from '../../core/abilities';
import { addDays, dateKey, toUtc, type GameDate } from '../../core/calendar';
import { schoolYearOf } from '../../core/opponents';
import { limitMultiplier } from '../../core/potential';
import { clamp, Rng } from '../../core/rng';
import { traitDef, traitsOf } from '../../core/traits';
import { ABILITY_KEYS, ABILITY_LABELS, type AbilityKey, type Player } from '../../core/types';
import { keepAlumni, pickAlumnus, type Alumnus } from '../alumni';
import { campOn } from '../camp';
import { planGifts } from '../donation';
import { awayWithNational, nationalBusy } from '../national';
import { newYearRival, rivalFace, temperOf } from '../rivals';
import { RIVAL_NEW_YEAR, sayer } from '../rivalWords';
import { currentCup, nextOfficial } from '../qualifier';
import type { GameState } from '../state';
import { HAPPENING_BY_ID, HAPPENINGS } from './list';
import type { Card, Chip, Choice, Ctx, Fx, Happening, HappenState } from './types';
import { linesOf, named } from './words';

/**
 * できごとの進め方。
 * いつ起きるかは、ゲームの種と年度だけで決まる（yearPlan）。何が起きて、どうなるかも、予定ごとの種で決めて、すぐに保存する。
 * だから、読み直しても、進め方を変えても、引き直しにはならない。
 * 試合の結果には触らない。能力・調子・疲労・けが・部費を通してだけ影響する
 */
export { HAPPENING_BY_ID };

// ---------------------------------------------------------------------------
// 予定
// ---------------------------------------------------------------------------
export interface Slot { key: string; date: string; group: string }
/**
 * 決まった時期のできごと。[名前, 月, 初めの日, 終わりの日, 選ばれやすさ]
 * ふだんのできごとは月に1つ。その月の候補（ここと、毎月の枠 R）から1つだけ選ぶ。
 * 7・8月は大会と合宿があるので、ふだんのできごとは入れない
 */
const SEASONAL: readonly (readonly [string, number, number, number, number])[] = [
  ['TEST', 12, 2, 4, 0.45], ['XMAS', 12, 23, 24, 0.8], ['YEAR_END', 12, 18, 22, 0.7],
  ['NEW_YEAR', 1, 1, 4, 0.9], ['SENBATSU', 1, 20, 23, 0.6], ['SETSUBUN', 2, 3, 3, 0.45], ['TEST', 2, 9, 12, 0.3], ['VALENTINE', 2, 14, 14, 0.45], ['GUN', 2, 21, 26, 0.5],
  ['FESTIVAL', 11, 2, 5, 0.65], ['OB_P', 11, 20, 30, 0.3], ['OB_P', 1, 10, 18, 0.6], ['OB_B', 12, 6, 16, 0.3], ['OB_B', 2, 5, 25, 0.6], ['OB_P', 6, 3, 14, 0.25], ['OB_B', 5, 20, 30, 0.25],
  ['OB_GIFT', 11, 8, 18, 0.25], ['OB_GIFT', 3, 10, 25, 0.35],
  ['COLD', 12, 6, 23, 0.25], ['COLD', 1, 8, 31, 0.3], ['COLD', 2, 1, 26, 0.25], ['COLD', 11, 10, 28, 0.2], ['COLD', 5, 8, 31, 0.15], ['COLD', 6, 1, 12, 0.15],
  ['FALL', 4, 14, 24, 0.2], ['FALL', 11, 5, 28, 0.2], ['FALL', 1, 8, 31, 0.2], ['FALL', 2, 1, 26, 0.2], ['FALL', 10, 26, 31, 0.15],
  ['HELP', 4, 12, 30, 0.4], ['HELP', 9, 8, 28, 0.4], ['HELP', 11, 3, 28, 0.3], ['HELP', 2, 1, 26, 0.25], ['HELP', 6, 3, 20, 0.3],
  // 特性（traitNews.ts）は、めったに起きない（合わせて3年に1度ほど）
  ['TRAIT_WORK', 5, 8, 28, 0.22], ['TRAIT_WORK', 11, 12, 28, 0.2], ['TRAIT_KNACK', 9, 5, 28, 0.15], ['TRAIT_KNACK', 2, 5, 25, 0.2],
  // 金持ちのお父さんは、部員がいる年だけ来る。いなければ、毎月の枠になる
  ['RICH', 6, 5, 18, 7], ['RICH', 10, 10, 24, 7], ['RICH', 3, 12, 28, 7],
];
/** 毎月の枠の、選ばれやすさ */
const PLAIN_WEIGHT = 1.3;
/** ふだんのできごとが入る月と、その月に起きる割合 */
const MONTHS: readonly (readonly [number, number])[] = [[4, 1], [5, 1], [6, 1], [9, 1], [10, 1], [11, 1], [12, 0.6], [1, 1], [2, 1], [3, 1]];
/** 月に1つのほかに、毎年あるもの（年の瀬の宝くじと、その抽選） */
const YEARLY: readonly (readonly [string, number, number, number])[] = [['LOTTERY', 12, 8, 14], ['DRAW', 12, 31, 31]];

const plans = new Map<string, Slot[]>();
/** 1年度分の予定（日付順） */
export function yearPlan(worldSeed: string, year: number): readonly Slot[] {
  const id = `${worldSeed}/${year}`;
  let out = plans.get(id);
  if (out) return out;
  const rng = new Rng(`${worldSeed}/happen/plan/${year}`);
  const slots: Slot[] = [];
  const put = (month: number, day: number, group: string, n: number) =>
    slots.push({ key: `${year}/${group}/${month}/${n}`, date: dateKey({ year: month < 4 ? year + 1 : year, month, day }), group });
  YEARLY.forEach(([group, month, from, to], i) => put(month, rng.fork(`y${i}`).int(from, to), group, i));
  for (const [month, rate] of MONTHS) {
    const r = rng.fork(`m${month}`);
    if (!r.chance(rate)) continue;
    const list = [['R', month, 2, 26, PLAIN_WEIGHT] as const, ...SEASONAL.filter((x) => x[1] === month)];
    const [group, , from, to] = r.weighted(list.map((x) => [x, x[4]] as const));
    put(month, r.int(from, to), group, 0);
  }
  out = slots.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (plans.size > 20) plans.clear();
  plans.set(id, out);
  return out;
}

// ---------------------------------------------------------------------------
// 状態
// ---------------------------------------------------------------------------
/** 無ければ作る。前からのセーブは、今日から先のできごとだけが起きる */
export function ensureHappen(s: GameState): HappenState {
  if (!s.happen) {
    s.happen = { upto: dateKey(s.date), waiting: [], news: [], late: [], last: {}, said: {}, boosts: [], gifts: [], given: [] };
    planGifts(s, true);
  }
  return s.happen;
}

const note = (s: GameState, msg: string): void => {
  s.log.unshift(msg);
  if (s.log.length > 60) s.log.length = 60;
};


/** 引退した3年生は出さない。けが人と、日本代表に行っている部員も出さない */
function menAt(s: GameState, d: GameDate): Player[] {
  const gone = (d.month === 7 || d.month === 8) && !currentCup(s)?.next;
  return s.roster.filter((p) => !p.injury && !(gone && p.grade === 3) && !awayWithNational(s, p.id, d));
}

function ctxOf(s: GameState, date: GameDate, rng: Rng): Ctx {
  const men = menAt(s, date);
  let left: number | undefined;
  return {
    s, date, year: schoolYearOf(date), rng, men,
    toMatch: () => (left ??= currentCup(s)?.next ? 0 : nextOfficial({ ...s, date }).daysLeft),
    some: (n, ok = () => true) => {
      const list = rng.shuffle(men.filter(ok));
      return list.length >= n ? list.slice(0, n) : null;
    },
  };
}

/** どのできごとの前に置いても、つじつまの合う前置き */
const LEADS = [
  '[部の日誌に書くこと|{num}日ぶりの話題|今日いちばんの話]が、1つ増えました。',
  '監督が[お茶を飲んで|日誌を開いて|くつのひもを結んで|{food}の話をして|{sweet}を食べて|予定表をながめて]いた日のことです。',
  '[のちのちまで|しばらくの間|卒業するまで]、[部員たちの語りぐさ|部の話題|みんなの思い出]になった話です。',
] as const;
const say = (s: GameState, key: string, lines: readonly string[], who: readonly Player[], ob?: Alumnus): string => {
  const { said } = s.happen!;
  const pool = linesOf(lines, s.worldSeed);
  const at = said[key] ?? 0;
  said[key] = at + 1;
  const round = Math.floor(at / pool.length);
  // 同じ文を使い切ったら、2周目からは前置きを付けて、まったく同じ文にしない
  const leads = linesOf(LEADS, s.worldSeed);
  return named((round ? leads[(at * 7 + round) % leads.length] : '') + pool[at % pool.length], who, ob);
};

// ---------------------------------------------------------------------------
// 結果
// ---------------------------------------------------------------------------
const signed = (v: number): string => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}`;
/** 能力を動かす。上がるときは、限界に近いほど上がりにくく、限界は超えない。動いた量を返す */
export function shift(p: Player, key: AbilityKey, amount: number): number {
  const before = p.abilities[key];
  const limit = p.potential?.[key] ?? 100;
  p.abilities[key] = amount >= 0
    ? Math.max(before, Math.min(limit, before + amount * (p.potential ? limitMultiplier(before, limit) : 1)))
    : Math.max(Math.min(before, 1), before + amount);
  return p.abilities[key] - before;
}

function resolve(s: GameState, card: Card, def: Happening, choice?: Choice): void {
  const h = s.happen!;
  const [year, month, day] = card.date.split('-').map(Number);
  const date = { year, month, day };
  const who = card.who.flatMap((id) => s.roster.find((p) => p.id === id) ?? []);
  const texts: string[] = [];
  const chips: Chip[] = [];
  const result: NonNullable<Card['result']> = { text: '', chips };
  const add = (text: string, tone: Chip['tone']) => chips.push({ text, tone });
  const each = (p: Player | Player[], n: number, label: string | undefined, what: 'condition' | 'fatigue') => {
    const list = Array.isArray(p) ? p : [p];
    for (const x of list) x[what] = what === 'condition' ? clamp(x.condition + n, -5, 5) : clamp(x.fatigue + n, 0, 100);
    const name = label ?? (list.length === 1 ? list[0].name.family : 'みんな');
    if (n) add(`${name} ${what === 'condition' ? `調子${n > 0 ? '↑' : '↓'}` : `疲労${n > 0 ? '+' : '−'}${Math.abs(n)}`}`, (what === 'condition') === n > 0 ? 'up' : 'down');
  };
  const fx: Fx = {
    s, date, who, men: menAt(s, date), rng: new Rng(`${s.worldSeed}/happen/${card.key}/${choice?.id ?? 'run'}`), ob: card.ob, gift: card.gift, rival: card.rival,
    // 言いかえのない1文（卒業生の紹介など）は、使った数を数えない
    say: (lines) => { texts.push(lines.length === 1 && !/[[{]/.test(lines[0]) ? named(lines[0], who, card.ob) : say(s, `${card.id}/${choice?.id ?? ''}/${lines[0].slice(0, 12)}`, lines, who, card.ob)); },
    up: (p, key, amount) => {
      const rank = abilityRank(p.abilities[key]);
      const got = shift(p, key, amount);
      const now = abilityRank(p.abilities[key]);
      if (Math.abs(got) < 0.05) return add(`${p.name.family} ${ABILITY_LABELS[key]}はもう限界に近い`, 'info');
      add(`${p.name.family} ${ABILITY_LABELS[key]} ${signed(got)}${now !== rank ? `（${rank}→${now}）` : ''}`, got > 0 ? 'up' : 'down');
    },
    team: (keys, amount, list, label = list ? '参加した部員' : 'みんな') => {
      const men = list ?? fx.men;
      const ks = Array.isArray(keys) ? keys : [keys];
      const got = men.reduce((n, p) => n + ks.reduce((m, k) => m + shift(p, k, amount), 0), 0) / Math.max(1, men.length * ks.length);
      add(`${label} ${ks.map((k) => ABILITY_LABELS[k]).join('・')} ${signed(got)}`, amount >= 0 ? 'up' : 'down');
    },
    cond: (p, n, label) => each(p, n, label, 'condition'),
    tired: (p, n, label) => each(p, n, label, 'fatigue'),
    money: (n) => {
      const paid = Math.max(-s.funds, Math.round(n));
      s.funds += paid;
      if (paid) add(`部費 ${paid > 0 ? '+' : '−'}¥${Math.abs(paid).toLocaleString('ja-JP')}`, 'money');
    },
    out: (p, days, kind) => {
      p.injury = { severity: 'MINOR', daysRemaining: days, totalDays: days, ...(kind ? { kind } : {}) };
      add(`${p.name.family} ${kind === 'COLD' ? '風邪で' : kind === 'STUDY' ? '補習で' : '軽いけがで'}${days}日休み`, 'down');
      return true;
    },
    boost: (days, rate, label, keys) => {
      h.boosts.push({ from: card.date, until: dateKey(addDays(date, days)), rate, label, ...(keys ? { keys } : {}) });
      add(`${days}日間 練習の効果 ×${rate}`, 'up');
    },
    pitch: (p, type) => {
      p.learned = [...(p.learned ?? []), type];
      if (p.learning?.type === type) delete p.learning;
      add(`${p.name.family} 新球種「${type}」を習得`, 'up');
    },
    trait: (p, id, on) => {
      p.traits = on ? [...traitsOf(p), id] : traitsOf(p).filter((t) => t !== id);
      add(`${p.name.family} 特性「${traitDef(id).name}」${on ? 'が付いた' : 'が消えた'}`, 'up');
    },
    awake: (p, keys, amount) => {
      add(`${p.name.family}が覚醒！`, 'up');
      for (const k of keys) {
        const before = p.abilities[k];
        if (p.potential) p.potential[k] = Math.min(99, p.potential[k] + amount);
        p.abilities[k] = Math.max(before, Math.min(p.potential?.[k] ?? 99, before + amount));
        add(`${p.name.family} ${ABILITY_LABELS[k]} ${signed(p.abilities[k] - before)}`, 'up');
      }
    },
    note: (text) => add(text, 'info'),
    art: (name) => { result.art = name; },
  };
  if (choice?.cost) fx.money(-choice.cost);
  (choice?.run ?? def.run)?.(fx);
  result.text = texts.join('');
  if (choice) card.choice = choice.id;
  card.result = result;
  const sum = chips.map((c) => c.text).join('、');
  note(s, `${def.icon} ${card.date} ${def.title}${sum ? `：${sum}` : ''}`);
}

/** 監督の返事。もう決まっていれば何もしない */
export function answer(s: GameState, key: string, choiceId: string): Card | null {
  const card = s.happen?.waiting.find((c) => c.key === key);
  const def = card && HAPPENING_BY_ID.get(card.id);
  const choice = def?.choices?.find((c) => c.id === choiceId);
  if (!card || card.result || !choice || !canChoose(s, card, choice)) return null;
  resolve(s, card, def!, choice);
  return card;
}
export const canChoose = (s: GameState, card: Card, c: Choice): boolean => s.funds >= (c.cost ?? 0) && (c.ok?.(s, card) ?? true);

/** 返事をしないまま進んだとき。ふだんの選び方で決めて、読み終えたことにする */
export function settleAll(s: GameState): void {
  const h = s.happen;
  if (!h) return;
  for (const card of h.waiting) {
    const def = HAPPENING_BY_ID.get(card.id);
    if (card.result || !def?.choices) continue;
    const usual = def.choices.find((c) => c.id === def.usual && canChoose(s, card, c)) ?? def.choices.at(-1)!;
    resolve(s, card, def, usual);
  }
  h.waiting = [];
}

// ---------------------------------------------------------------------------
// 毎日の処理
// ---------------------------------------------------------------------------
const AGO = [0, 0.2, 0.55, 0.85] as const;
function pickOne(s: GameState, group: string, c: Ctx): { def: Happening; who: Player[] } | null {
  const h = s.happen!;
  const weight = (d: Happening): number => {
    const ago = h.last[d.id] === undefined ? 9 : c.year - h.last[d.id];
    return (d.w ?? 1) * (d.again ? 1 : AGO[ago] ?? 1);
  };
  const list = HAPPENINGS.filter((d) => (group === 'R' ? !d.group && d.m?.includes(c.date.month) : d.group === group && (!d.m || d.m.includes(c.date.month))) && weight(d) > 0 && (d.when?.(c) ?? true));
  while (list.length) {
    const def = c.rng.weighted(list.map((d) => [d, weight(d)] as const));
    const who = typeof def.cast === 'number' ? c.some(def.cast) : def.cast ? def.cast(c) : [];
    if (who) return { def, who };
    list.splice(list.indexOf(def), 1);
  }
  return null;
}

/** できごとを1つ起こす。止めて知らせるものなら true */
function fire(s: GameState, key: string, date: GameDate, def: Happening, who: Player[], rng: Rng, more: Partial<Card> = {}): boolean {
  const h = s.happen!;
  const ob = def.ob ? pickAlumnus(s, rng.fork('ob'), def.ob, h.lastOb) : undefined;
  if (ob) h.lastOb = ob.id;
  const card: Card = { key, id: def.id, date: dateKey(date), who: who.map((p) => p.id), ...(ob ? { ob } : {}), ...more, open: '' };
  card.open = more.open ? named(more.open, who, ob) : say(s, `${def.id}/open`, def.open, who, ob);
  h.last[def.id] = schoolYearOf(date);
  const stop = !!def.choices || !!def.stop;
  if (!def.choices) resolve(s, card, def);
  (stop ? h.waiting : h.news).push(card);
  return stop;
}

/** 名前を決めて、その場で起こす（学校行事の日・合宿・確認用の画面） */
export function fireById(s: GameState, id: string, date: GameDate, key = `${dateKey(date)}/${id}`, more: Partial<Card> = {}): boolean {
  const def = HAPPENING_BY_ID.get(id);
  const h = ensureHappen(s);
  if (!def || h.off || h.waiting.some((c) => c.key === key)) return false;
  const c = ctxOf(s, date, new Rng(`${s.worldSeed}/happen/${key}`));
  const who = more.who ? s.roster.filter((p) => more.who!.includes(p.id)) : typeof def.cast === 'number' ? c.some(def.cast) : def.cast ? def.cast(c) : [];
  if (!who) return false;
  fire(s, key, date, def, who, c.rng, more);
  return true;
}

/** 自校が大会を戦っている間か。初戦の前の日から、負けるか終わるまで */
function inCup(s: GameState, date: GameDate): boolean {
  const cup = currentCup(s);
  const first = cup?.next && (cup.path.find((m) => !m.bye)?.date ?? cup.next.date);
  return !!first && toUtc(date) >= toUtc(addDays(first, -1));
}

const LATE_MAX = 8;
/** 合宿の3日目の夜に起きる、小さなできごと */
const CAMP_NIGHT = 3;

/**
 * その日のできごとを起こす。busy は、公式戦（前の日も）や学校行事のある日。自校が大会を戦っている間も、起こさずに先送りする。
 * 1日に起きるのは1つまで。止めて知らせるものがあれば true
 */
export function happenOn(s: GameState, date: GameDate, busy: boolean): boolean {
  const h = ensureHappen(s);
  const today = dateKey(date);
  if (h.off || today <= h.upto) return false;
  h.upto = today;
  h.boosts = h.boosts.filter((b) => b.until >= today);
  const year = schoolYearOf(date);
  for (const slot of yearPlan(s.worldSeed, year)) if (slot.date === today && !(slot.group === 'NEW_YEAR' && h.last.RIVAL_NEW_YEAR === year)) h.late.push({ key: slot.key, group: slot.group, tries: 0 });

  const camp = campOn(s, date);
  if (camp && toUtc(date) === toUtc(addDays(parseDate(camp.from), CAMP_NIGHT - 1))) h.late.unshift({ key: `${camp.key}/night`, group: camp.kind === 'SUMMER' ? 'CAMP_SUMMER' : 'CAMP_WINTER', tries: 0 });
  if (s.camp && today > s.camp.to && !h.late.some((x) => x.group === 'CAMP_END')) h.late.unshift({ key: `${s.camp.key}/end`, group: 'CAMP_END', tries: 0 });

  if (busy || nationalBusy(s) || inCup(s, date)) return wait(h, () => true);
  const gift = h.gifts.find((g) => g.date <= today);
  if (gift) {
    h.gifts = h.gifts.filter((g) => g !== gift);
    wait(h, () => true);
    return fire(s, `gift/${gift.key}`, date, HAPPENING_BY_ID.get(`GIFT_${gift.kind}`)!, [], new Rng(`${s.worldSeed}/happen/${gift.key}`), { gift });
  }
  // 正月の2日に、ライバル監督があいさつに来る。来た年は、ほかの正月のできごとは起きない
  if (date.month === 1 && date.day === 2 && visitNewYear(s, date)) return true;
  let pause = false;
  let done = false;
  wait(h, (item) => {
    const own = item.group.startsWith('CAMP');
    if (done || (camp && !own)) return true;
    const c = ctxOf(s, date, new Rng(`${s.worldSeed}/happen/${item.key}`));
    // 出てくる人がいないときは、毎月のできごとにする
    const got = pickOne(s, item.group, c) ?? (own || item.group === 'R' ? null : pickOne(s, 'R', c));
    if (got) {
      pause = fire(s, item.key, date, got.def, got.who, c.rng);
      done = true;
    }
    return false;
  });
  return pause;
}
/** ライバル監督の、正月のあいさつ。来る人がいなければ false */
export function visitNewYear(s: GameState, date: GameDate): boolean {
  const r = newYearRival(s);
  const rival = r && rivalFace(s, r.id);
  if (!r || !rival) return false;
  const open = sayer(s.rivals!.said, s.worldSeed)('new-year', RIVAL_NEW_YEAR[temperOf(s, r)]).replace(/<ライバル>/g, `«${rival.name}»`);
  s.happen!.late = s.happen!.late.filter((x) => x.group !== 'NEW_YEAR');
  return fireById(s, 'RIVAL_NEW_YEAR', date, undefined, { rival, open });
}
export const parseDate = (key: string): GameDate => { const [year, month, day] = key.split('-').map(Number); return { year, month, day }; };

/** 先送りの列を調べる。keep が true の予定は次の日に回し、何日も回した予定は取りやめる */
function wait(h: HappenState, keep: (item: HappenState['late'][number]) => boolean): false {
  h.late = h.late.filter((item) => keep(item) && ++item.tries <= (item.group.startsWith('CAMP') ? 60 : LATE_MAX));
  return false;
}

/** 進める前に1度だけ行うこと（卒業生の控えと、寄付の予定） */
export function beforeAdvance(s: GameState): void {
  const h = ensureHappen(s);
  settleAll(s);
  h.news = [];
  keepAlumni(s);
  if (!h.off) planGifts(s);
}

/** その日の練習の効き目。能力ごとの倍率 */
export function boostOn(s: Pick<GameState, 'happen'>, d: GameDate): Partial<Record<AbilityKey, number>> {
  const key = dateKey(d);
  const out: Partial<Record<AbilityKey, number>> = {};
  for (const b of s.happen?.boosts ?? []) if (b.from <= key && key <= b.until) for (const k of b.keys ?? ABILITY_KEYS) out[k] = (out[k] ?? 1) * b.rate;
  return out;
}
