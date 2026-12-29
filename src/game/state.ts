import { Rng } from '../core/rng';
import { FACILITY_ITEMS } from '../core/facilities';
import { addDays, advanceCalendar, ADVANCE_DAYS, dateKey, isSunday, toUtc, type AdvanceResult, type AdvanceUnit, type FixedEvent, type GameDate } from '../core/calendar';
import { ABILITY_KEYS, type AbilityKey, type Grade, type Player, type TrainingMenu } from '../core/types';
import { abilityRank } from '../core/abilities';
import type { MenuId, Practice } from '../core/drills';
import { learnablePitches, type BreakingPitch } from '../core/pitchTypes';
import { recordGrowth } from './growth';
import { defaultPlan, menuOn, pitcherWeekOf, plannedWeek, type PlanMode, type TeamTheme, type TrainingPlan } from '../core/weekPlan';
import { givePotential } from '../core/potential';
import { buntTalent, generateFreshmen, type ScoutTier } from '../core/newcomers';
import { createOpponentRoster, monsterAt, monsterOf, powersOfRoster, seasonOf } from '../core/opponents';
import { powerTotal } from '../core/schoolPower';
import { readingOf } from '../core/names';
import { createCustomSchool, DIFFICULTIES, findByRealName, findSchool, originalOf, schoolsOf, type SchoolEntry } from '../core/schools';
import { createQuota, rechargeQuota, useTicket, type TicketBalance, type TicketKind } from '../core/quota';
import type { QuotaState } from '../core/calendar';
import { processTrainingDay } from '../core/training';
import { buildLineup, overall, POS_ALL, type LineupSlot } from '../core/lineup';
import { startOf } from './strength';
import type { GameResult } from '../core/matchSim';
import { keepChampion, keepSeasonChampions, type PlayedMatch, type SummerChampion } from './history';
import { keepKoshienFields, type KoshienField } from './koshien';
import { nextCondition } from '../core/condition';
import { benchDue, benchEvent, cupKey, type BenchState } from './bench';
import { ensureSeason, pruneSeason, selectSenbatsu, startSeason, type SeasonState } from './season';
import { awaitsKoshien, currentCup, drawKoshien, drawQualifier, ensureQualifier, koshienDrawDate, matchToday, officialMatchDates, recordOfficialMatch, schoolEvents, type QualifierState } from './qualifier';

export { overall, type LineupSlot };

/**
 * ゲーム全体の保存状態（JSONシリアライズ可能）。
 * Phase 4 で Firestore へ同期する際もこの形をそのまま保存する。
 */
export interface GameState {
  version: 1;
  worldSeed: string;
  school: SchoolEntry;
  managerName: string;
  date: GameDate;
  funds: number;
  quota: QuotaState;
  tickets: TicketBalance;
  roster: Player[];
  jersey: Record<string, number>;
  /** 「ポジション別」の日に行う練習 */
  assignments: Record<string, TrainingMenu>;
  /** 1週間の練習メニュー */
  training?: TrainingPlan;
  /** 今年度の初め（入部した部員は入部の日）の能力。伸びを見せるのに使う。ABILITY_KEYS の順 */
  growthBase?: Record<string, number[]>;
  /** 部員ごとの成長の記録（game/growth.ts）。[入学からの月数, 能力] を、入部の日と毎月1日に残す */
  growthLog?: Record<string, [number, number[]][]>;
  facilities: string[];
  scout: ScoutTier;
  /** 今年度の入部式を表示済みか */
  entranceShown: boolean;
  /** 9月に引退した3年生（3月の卒業式の画面と、夏の大会の記録で使う） */
  lastGraduates: Player[];
  /** 日程ログ（新しいものが先頭、最大60件） */
  log: string[];
  /** 指名打者を使うか。省かれていれば、まだ決めていない（次にオーダーを使うとき、使うことにする） */
  dh?: boolean;
  /** スタメン9人（指名打者を使うときは、投手を入れて10人）。無いときは自動で組む（game/lineup.ts） */
  lineup?: LineupSlot[];
  /** 今年（次の抽選会までは去年）の夏の地方大会 */
  qualifier?: QualifierState;
  /** 出場した夏の甲子園。県予選を勝ち抜いた年だけある */
  koshien?: QualifierState;
  /** 春季・秋季・明治神宮・春の選抜の大会（game/season.ts） */
  season?: SeasonState;
  /** 自校が戦った試合（古い順）。戦績・選手の成績・記録は、すべてここから数える */
  history?: PlayedMatch[];
  /** 夏の甲子園・明治神宮大会・春の選抜の優勝校（古い順） */
  champions?: SummerChampion[];
  /** 夏の甲子園と春の選抜の出場校（game/koshien.ts）。出場回数は、ここから数える */
  koshienFields?: KoshienField[];
  /** ゲーム開始年（年度計算用） */
  startYear: number;
  /** 公式戦のベンチ入り20人（game/bench.ts） */
  bench?: BenchState;
  /** この日より後に開幕する大会から、投手の疲れを数える。初めから数えているゲームには付かない */
  /** ベンチ入りを決めるよう知らせた大会 */
  benchAsked?: string;
  moundSince?: string;
  /** 投手の疲れを数える版で始めた（読み込んだ）しるし */
  pitchCount?: boolean;
}

const SAVE_KEY = 'kokosim5.save.v1';

export const FRESHMEN_YEAR_START = 2026;

export function autoMenu(p: Player, index: number): TrainingMenu {
  switch (p.position) {
    case 'P': return 'PITCHING';
    case 'C': return index % 2 === 0 ? 'INFIELD' : 'BATTING';
    case '1B': case '2B': case '3B': case 'SS': return index % 2 === 0 ? 'INFIELD' : 'BATTING';
    default: return index % 2 === 0 ? 'OUTFIELD' : 'BATTING';
  }
}

/** 背番号。レギュラーは守備位置の番号（投手1・捕手2…右翼手9）、控えは学年と力の順に10番から */
export function assignJerseys(roster: Player[]): Record<string, number> {
  const jersey: Record<string, number> = {};
  for (const l of buildLineup(roster)) jersey[l.playerId] = POS_ALL.indexOf(l.pos) + 1;
  let n = 10;
  for (const p of roster.slice().sort((a, b) => b.grade - a.grade || overall(b) - overall(a))) jersey[p.id] ??= n++;
  return jersey;
}

/** 伸びを比べるための、今の能力の控え */
const snapshot = (roster: readonly Player[]): Record<string, number[]> =>
  Object.fromEntries(roster.map((p) => [p.id, ABILITY_KEYS.map((k) => Math.round(p.abilities[k] * 10) / 10)]));

/** 週間メニューができる前のセーブには、標準の予定と、今の能力の控えを足す */
export function ensureTraining(s: GameState): TrainingPlan {
  if (!s.training) {
    s.training = defaultPlan();
    s.roster.forEach((p, i) => (s.assignments[p.id] = autoMenu(p, i)));
  }
  // 野手と投手を分けて決められるようになる前のセーブ
  s.training.pitchers ??= pitcherWeekOf(s.training.week);
  s.growthBase ??= snapshot(s.roster);
  if (!s.growthLog) recordGrowth(s);
  return s.training;
}

/** その部員が、その日（省くと今日）に行う練習 */
export const menuFor = (s: GameState, p: Player, d: GameDate = s.date): Practice => menuOn(ensureTraining(s), p, s.assignments[p.id] ?? 'REST', d);

/** 3年生が引退して、新チームになる。引退した3年生は、卒業式まで名前だけ残す */
function retireSeniors(s: GameState): Player[] {
  const seniors = s.roster.filter((p) => p.grade === 3);
  if (!seniors.length) return seniors;
  s.lastGraduates = seniors;
  s.roster = s.roster.filter((p) => p.grade !== 3);
  for (const p of seniors) {
    delete s.assignments[p.id];
    delete s.training?.each[p.id];
    delete s.growthBase?.[p.id];
    delete s.growthLog?.[p.id];
  }
  s.jersey = assignJerseys(s.roster);
  return seniors;
}

/** その年度に入った怪物の知らせ。いなければ null。nameOf は校名の見せ方 */
export function monsterNews(s: Pick<GameState, 'worldSeed' | 'school' | 'roster'>, entryYear: number, nameOf = (name: string) => `${name}高校`): string | null {
  const m = monsterOf(s.worldSeed, entryYear);
  if (!m) return null;
  const mine = m.schoolId === s.school.id;
  const at = mine ? s.school : findSchool(m.schoolId);
  const p = at && (mine ? s.roster : createOpponentRoster(s.worldSeed, at, entryYear)).find((x) => x.grade === 1 && x.monster);
  if (!p) return null;
  const who = mine ? 'なんと、うちの高校' : `${at.prefecture}の${nameOf(at.name)}`;
  return `10年に1人の怪物${m.kind === 'PITCHER' ? '投手' : '打者'}「${p.name.family}${p.name.given}」が、${who}に入学しました！`;
}

/** 新しいゲームの種。これで、全国の選手と毎年の新入生が決まる */
export const newWorldSeed = (): string => `w${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

export function startingFunds(school: SchoolEntry): number {
  if (school.id === 'custom') return DIFFICULTIES[school.difficulty ?? 'NORMAL'].funds;
  return 1_500_000 + Math.round(school.reputation * 40_000 / 10_000) * 10_000;
}

export function createNewGame(picked: SchoolEntry, managerName: string, worldSeed = newWorldSeed()): GameState {
  // 監督就任の画面で見せた戦力と同じになるように、最初の部員も相手校と同じ名簿から始める
  const { school, roster } = startOf(worldSeed, picked, FRESHMEN_YEAR_START);
  for (const p of roster) givePotential(p, worldSeed);
  const assignments: Record<string, TrainingMenu> = {};
  roster.forEach((p, i) => (assignments[p.id] = autoMenu(p, i)));
  const news = monsterNews({ worldSeed, school, roster }, FRESHMEN_YEAR_START);

  const s: GameState = {
    version: 1,
    worldSeed,
    school,
    managerName,
    date: { year: FRESHMEN_YEAR_START, month: 4, day: 8 },
    funds: startingFunds(school),
    quota: createQuota(Date.now()),
    tickets: { paid: 0, free: 3 },
    roster,
    jersey: assignJerseys(roster),
    assignments,
    training: defaultPlan(),
    growthBase: snapshot(roster),
    facilities: [],
    scout: 'NONE',
    entranceShown: false,
    lastGraduates: [],
    log: [...(news ? [`📰 ${FRESHMEN_YEAR_START}年4月8日 ${news}`] : []), `${FRESHMEN_YEAR_START}年4月8日 ${school.name}高校の監督に就任しました。`],
    startYear: FRESHMEN_YEAR_START,
    pitchCount: true,
    season: startSeason({ year: FRESHMEN_YEAR_START, month: 4, day: 8 }),
  };
  recordGrowth(s);
  return s;
}

// ---------------------------------------------------------------------------
// 保存・読み込み
// ---------------------------------------------------------------------------
let current: GameState | null = null;
const listeners = new Set<() => void>();

/** 全国の学校データを作り直す前のセーブの学校を、今の形に読み替える。ユニフォームは選んだものを残す */
export function upgradeSchool(old: SchoolEntry): SchoolEntry {
  const uniform = { ...old.uniform };
  const found = old.id === 'custom' ? undefined : findByRealName(old.name, old.prefecture);
  if (found) return { ...found, uniform };
  const each = Math.max(1, Math.min(20, Math.round(old.baseRating / 4.8)));
  const powers = { batting: each, defense: each, pitching: each, running: each };
  return { ...createCustomSchool(old.name, old.prefecture, old.isPublic, uniform, old.note), ...old, id: 'custom', powers, total: each * 4, uniform };
}

export function loadSave(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as GameState;
    if (s.version !== 1) return null;
    if (!s.school.powers) s.school = upgradeSchool(s.school);
    else {
      // 学校データの戦力を見直したら、続きのゲームにも新しい値を使う（ユニフォームは自分で決めたもの）
      const now = s.school.id === 'custom' ? undefined : findSchool(s.school.id) ?? schoolsOf(s.school.prefecture).find((x) => originalOf(x).name === s.school.name);
      if (now) s.school = { ...now, uniform: s.school.uniform };
    }
    // 読みがなを付ける前のセーブに、読みを足す
    for (const p of [...s.roster, ...(s.lastGraduates ?? [])]) p.name.kana ??= readingOf(p.name, s.school.prefecture);
    // バントの能力ができる前のセーブに、ミートと足から決めた値を足す
    for (const p of [...s.roster, ...(s.lastGraduates ?? [])]) p.abilities.bunt ??= buntTalent(p.abilities, new Rng(`${s.worldSeed}/bunt/${p.id}`));
    // 能力の限界と成長の速さができる前のセーブ
    for (const p of s.roster) givePotential(p, s.worldSeed);
    // 3年生が3月まで残っていたころのセーブは、9月を過ぎていれば引退させる
    if (seasonOf(s.date).term === 'AUTUMN') retireSeniors(s);
    // 疲れを数える前の版で進めた大会は、その計算のまま終わらせる
    if (!s.pitchCount) {
      s.moundSince = dateKey(s.date);
      s.pitchCount = true;
    }
    return s;
  } catch {
    return null;
  }
}

export function hasSave(): boolean {
  return loadSave() !== null;
}

/** 確認用のゲーム（?debug=）で動かしている間は true。本当のセーブには書かない */
let trial = false;

/** 確認用に、その場かぎりのゲームを始める。セーブデータは読まず、書きも消しもしない */
export function startTrialGame(s: GameState): void {
  trial = true;
  current = s;
}

export function setGame(s: GameState | null): void {
  current = s;
  if (s) persist();
  else if (!trial) localStorage.removeItem(SAVE_KEY);
  emit();
}

export function game(): GameState {
  if (!current) {
    current = loadSave();
    if (!current) throw new Error('ゲームが開始されていません');
    ensureTraining(current);
    ensureQualifier(current);
    ensureSeason(current);
  }
  return current;
}

export function hasGame(): boolean {
  return current !== null || hasSave();
}

export function persist(): void {
  if (!current || trial) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(current));
  } catch {
    /* 容量超過などは無視（Phase4でFirestoreへ） */
  }
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(): void {
  listeners.forEach((fn) => fn());
}

export function touch(): void {
  persist();
  emit();
}

function pushLog(s: GameState, msg: string): void {
  s.log.unshift(msg);
  if (s.log.length > 60) s.log.length = 60;
}

// ---------------------------------------------------------------------------
// 日程進行
// ---------------------------------------------------------------------------
export interface AdvanceReport {
  result: AdvanceResult;
  lines: string[];
  event?: FixedEvent;
  /** ケガ人（ログ用） */
  injuries: { name: string; label: string; days: number }[];
  /** ランクが上がった能力 */
  rankUps: RankUp[];
  /** 監督に必ず知らせること（部費不足による解約など） */
  notices: string[];
  /** 新しい球種を覚えた知らせ */
  learned: string[];
}

export interface RankUp { name: string; ability: AbilityKey; rank: string }

const INJURY_LABEL = { MINOR: '軽傷', MODERATE: '中等度のケガ', SEVERE: '重傷' } as const;

/** 毎月1日の支払い。部費が足りなければ解約になる。 */
export function payMonthly(s: GameState, notices: string[]): void {
  for (const it of FACILITY_ITEMS) {
    if (!it.monthly || !s.facilities.includes(it.id)) continue;
    if (s.funds >= it.price) {
      s.funds -= it.price;
      pushLog(s, `📦 「${it.name}」の今月分を支払いました（-¥${it.price.toLocaleString('ja-JP')}）`);
    } else {
      s.facilities = s.facilities.filter((id) => id !== it.id);
      notices.push(`監督、部費が足りず「${it.name}」は解約になりました。`);
      pushLog(s, `📦 部費不足のため「${it.name}」を解約しました`);
    }
  }
}

/** 練習メニューを使って日程を進める。単位か日数で指定する。固定イベント到達時はロールオーバー処理も行う。 */
export function advanceGame(unit: AdvanceUnit | number): AdvanceReport {
  const s = game();
  ensureQualifier(s);
  ensureSeason(s);
  // 甲子園の抽選を行わない版で8月2日を過ぎたセーブも、開幕に間に合えば出場する
  if (awaitsKoshien(s) && toUtc(s.date) >= toUtc(koshienDrawDate(s.date.year))) {
    s.koshien = drawKoshien(s);
    persist();
  }
  // 公式戦の当日は、戦い終えるまで進めない
  if (matchToday(s)) {
    return { result: { date: s.date, daysAdvanced: 0, stopReason: 'OFFICIAL_MATCH' }, lines: [], injuries: [], rankUps: [], notices: [], learned: [] };
  }
  rechargeQuota(s.quota, Date.now());
  const ranksBefore = new Map(s.roster.map((p) => [p.id, ABILITY_KEYS.map((k) => abilityRank(p.abilities[k]))]));
  const lines: string[] = [];
  const injuries: AdvanceReport['injuries'] = [];
  const notices: string[] = [];
  const learned: string[] = [];
  const rng = new Rng(`${s.worldSeed}/train/${dateKey(s.date)}/${unit}/${s.log.length}`);

  const result = advanceCalendar(s.date, typeof unit === 'number' ? unit : ADVANCE_DAYS[unit], s.quota, {
    officialMatchDates: officialMatchDates(s),
    practiceMatchDates: new Set(),
    events: [...schoolEvents(s), ...benchEvent(s)],
    onDay: (d) => {
      const menus = new Map(s.roster.map((p) => [p.id, menuFor(s, p, d)]));
      const rep = processTrainingDay(s.roster, menus, { isSunday: isSunday(d), facilities: s.facilities, month: d.month }, rng.fork(dateKey(d)));
      for (const inj of rep.injuries) {
        const p = s.roster.find((x) => x.id === inj.playerId);
        if (!p) continue;
        injuries.push({ name: `${p.name.family}${p.name.given}`, label: INJURY_LABEL[inj.injury.severity], days: inj.injury.totalDays });
        lines.push(`🚑 ${dateKey(d)} ${p.name.family}${p.name.given}（${p.grade}年）が${INJURY_LABEL[inj.injury.severity]}（全治${inj.injury.totalDays}日）`);
      }
      for (const { playerId, pitch } of rep.learned) {
        const p = s.roster.find((x) => x.id === playerId)!;
        const text = `${p.name.family}${p.name.given}（${p.grade}年）が、新しい球種「${pitch}」を覚えました！`;
        learned.push(text);
        pushLog(s, `⚾ ${dateKey(d)} ${text}`);
      }
      const next = addDays(d, 1);
      const cheer = s.roster.filter((p) => p.personality === 'MOODMAKER' && !p.injury);
      for (const p of s.roster) p.condition = nextCondition(p, { rest: menus.get(p.id) === 'REST', cheer: cheer.length - Number(cheer.includes(p)) }, new Rng(`${s.worldSeed}/cond/${p.id}/${dateKey(next)}`));
      if (next.day === 1) {
        payMonthly(s, notices);
        recordGrowth(s, next);
      }
      return { majorInjury: rep.safetyStop };
    },
  });

  // 加速は隠しの能力なので知らせない
  const rankUps = s.roster.flatMap((p) => ABILITY_KEYS.flatMap((ability, i): RankUp[] => {
    const rank = abilityRank(p.abilities[ability]);
    return ability === 'accel' || rank === ranksBefore.get(p.id)![i] ? [] : [{ name: p.name.family, ability, rank }];
  }));

  s.date = result.date;
  const event = result.stopEvent;
  if (event) applyEventRollover(s, event, lines);
  ensureSeason(s);
  keepKoshienFields(s);
  const summer = keepChampion(s);
  if (summer) pushLog(s, `🏆 ${summer.year}年 夏の甲子園は、${summer.winner}（${summer.winnerFrom}）が優勝しました`);

  for (const c of keepSeasonChampions(s)) pushLog(s, `🏆 ${c.cup === 'JINGU' ? `${c.year}年 明治神宮大会` : `${c.year}年 春のセンバツ`}は、${c.winner}（${c.winnerFrom}）が優勝しました`);

  const stopText: Record<string, string> = {
    OFFICIAL_MATCH: '⚾ 公式戦のため停止',
    PRACTICE_MATCH: '⚾ 練習試合のため停止',
    SCHOOL_EVENT: `🏫 学校行事「${event?.label ?? ''}」のため停止`,
    QUOTA_EMPTY: '⏳ 進行可能日数が尽きたため停止（チケットで回復できます）',
    MAJOR_INJURY: '🚑 重大なケガ人が出たため停止',
  };
  if (result.stopReason) lines.push(`🛑 ${stopText[result.stopReason]}`);
  pushLog(s, `${dateKey(s.date)} ${result.daysAdvanced}日進行${result.stopReason ? '（' + stopText[result.stopReason] + '）' : ''}`);
  touch();
  return { result, lines, event, injuries, rankUps, notices, learned };
}

/** 終わった公式戦の結果を大会につけて、保存する。result は相手が先攻、自校が後攻 */
export function finishOfficialMatch(result: GameResult): boolean {
  const s = game();
  const due = matchToday(s);
  if (!due || !recordOfficialMatch(s, result)) return false;
  const { kind, title, status, news } = currentCup(s)!;
  const score = `${result.scoreB}-${result.scoreA}`;
  pushLog(s, `⚾ ${dateKey(s.date)} ${title} ${due.match.name} ${result.scoreB > result.scoreA ? '○' : '●'} ${score} ${due.match.opponent.name}`);
  if (status === 'CHAMPION') pushLog(s, kind === 'KOSHIEN' || kind === 'SENBATSU' ? `🏆 ${title}で優勝し、全国制覇を果たしました！！` : kind === 'SUMMER' ? `🏆 ${title}で優勝し、夏の甲子園への出場を決めました！` : `🏆 ${title}で優勝しました！${news ?? ''}`);
  else if (status === 'THROUGH' && news) pushLog(s, `🎉 ${title}を終えました。${news}`);
  touch();
  return true;
}

/** 抽選会（6/25、代表になれば8/2も）・卒業式（3/1）・入学式（4/8）で行うこと */
function applyEventRollover(s: GameState, ev: FixedEvent, lines: string[]): void {
  if (ev.kind === 'BENCH_SELECTION') {
    const cup = benchDue(s);
    if (cup) s.benchAsked = cupKey(cup);
  } else if (ev.kind === 'DRAW_CEREMONY') {
    s.qualifier = drawQualifier(s);
  } else if (ev.kind === 'KOSHIEN_DRAW') {
    s.koshien = drawKoshien(s);
  } else if (ev.kind === 'SENBATSU_SELECTION') {
    if (selectSenbatsu(s)) pushLog(s, '🌸 春のセンバツの出場校に選ばれました！！');
  } else if (ev.kind === 'RETIREMENT') {
    const seniors = retireSeniors(s);
    if (seniors.length) lines.push(`🌻 3年生${seniors.length}名が引退しました。新チームは${s.roster.length}名です。`);
  } else if (ev.kind === 'GRADUATION') {
    retireSeniors(s);
    if (s.lastGraduates.length) lines.push(`🌸 3年生${s.lastGraduates.length}名が卒業しました。`);
  } else if (ev.kind === 'ENTRANCE' && s.date.year > s.startYear) {
    for (const p of s.roster) p.grade = Math.min(3, p.grade + 1) as Grade;
    // 育てた分だけ、次の1年生も良くなる。入部の前（新3年生と新2年生）の総合を、1人ずつ割り振る
    const teamTotal = powerTotal(powersOfRoster(s.roster, 'AUTUMN'));
    const taken = new Set(s.roster.map((p) => `${p.name.family}${p.name.given}`));
    const list = generateFreshmen(s.school, s.date.year, s.worldSeed, {
      scout: s.scout,
      teamTotal,
      existingNames: taken,
      monster: monsterAt(s.worldSeed, s.school.id, s.date.year),
    });
    list.forEach((p, i) => {
      p.grade = 1;
      givePotential(p, s.worldSeed);
      s.assignments[p.id] = autoMenu(p, i);
    });
    s.roster.push(...list);
    s.jersey = assignJerseys(s.roster);
    s.growthBase = snapshot(s.roster);
    recordGrowth(s);
    const news = monsterNews(s, s.date.year);
    if (news) pushLog(s, `📰 ${s.date.year}年4月8日 ${news}`);
    pruneSeason(s);
    s.entranceShown = false;
    lines.push(`🌸 新入部員${list.length}名が入部しました（全部員${s.roster.length}名）。`);
  }
}

// ---------------------------------------------------------------------------
// チケット・練習設定
// ---------------------------------------------------------------------------
export function applyTicket(kind: TicketKind): void {
  const s = game();
  rechargeQuota(s.quota, Date.now());
  const out = useTicket(s.quota, s.tickets, kind);
  s.quota = out.quota;
  s.tickets = out.tickets;
  touch();
}

/** その曜日（月曜が0）の、チームの練習を決める。who が 'F' なら野手だけを変える */
export function setTeamDay(day: number, theme: TeamTheme, who: 'ALL' | 'F' = 'ALL'): void {
  const plan = ensureTraining(game());
  plan.week[day] = theme;
  if (who === 'ALL') plan.pitchers[day] = pitcherWeekOf([theme])[0];
  touch();
}

export function setTeamWeek(week: readonly TeamTheme[], who: 'ALL' | 'F' = 'ALL'): void {
  const plan = ensureTraining(game());
  plan.week = [...week];
  if (who === 'ALL') plan.pitchers = pitcherWeekOf(week);
  touch();
}

/** その曜日の、投手の練習を決める */
export function setPitcherDay(day: number, menu: MenuId): void {
  ensureTraining(game()).pitchers[day] = menu;
  touch();
}

export function setPitcherWeek(week: readonly MenuId[]): void {
  ensureTraining(game()).pitchers = [...week];
  touch();
}

export function setAutoRest(on: boolean): void {
  ensureTraining(game()).autoRest = on;
  touch();
}

/** 部員ごとの予定に、今のチームの予定を写す */
export function copyTeamWeek(): void {
  const s = game();
  const plan = ensureTraining(s);
  plan.each = Object.fromEntries(s.roster.map((p) => [p.id, plannedWeek({ ...plan, mode: 'SIMPLE' }, p, s.assignments[p.id] ?? 'REST')]));
  touch();
}

/** 決め方を切り替える。初めて「細かく」にしたときは、チームの予定から始める */
export function setPlanMode(mode: PlanMode): void {
  const plan = ensureTraining(game());
  plan.mode = mode;
  if (mode === 'DETAIL' && !Object.keys(plan.each).length) copyTeamWeek();
  touch();
}

/** 選んだ部員の、選んだ曜日の練習を決める（「細かく」） */
export function setPlayerDays(ids: readonly string[], days: readonly number[], menu: MenuId): void {
  const s = game();
  const plan = ensureTraining(s);
  for (const id of ids) {
    const p = s.roster.find((x) => x.id === id);
    if (!p) continue;
    const row = (plan.each[id] = [...plannedWeek(plan, p, s.assignments[id] ?? 'REST')]);
    for (const d of days) row[d] = menu;
  }
  touch();
}

/** 投手が次に覚える球種を選ぶ。途中で変えると、進み具合は半分になる */
export function setLearning(id: string, type: BreakingPitch): void {
  const p = game().roster.find((x) => x.id === id);
  if (!p || !learnablePitches(p).includes(type) || p.learning?.type === type) return;
  p.learning = { type, progress: (p.learning?.progress ?? 0) / 2 };
  touch();
}

export function gradeName(g: number): string {
  return `${g}年`;
}
