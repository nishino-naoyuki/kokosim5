import { Rng } from '../core/rng';
import { FACILITY_ITEMS } from '../core/facilities';
import { START_YEAR, addDays, advanceCalendar, ADVANCE_DAYS, dateKey, fixedEventOn, isSunday, type AdvanceResult, type AdvanceUnit, type FixedEvent, type GameDate } from '../core/calendar';
import { ABILITY_KEYS, type AbilityKey, type Grade, type Player, type TrainingMenu } from '../core/types';
import { abilityRank } from '../core/abilities';
import type { MenuId, Practice } from '../core/drills';
import { learnablePitches, pitchTypesOf, type BreakingPitch } from '../core/pitchTypes';
import { recordGrowth } from './growth';
import { defaultPlan, menuOn, pitcherWeekOf, plannedWeek, type PlanMode, type TeamTheme, type TrainingPlan } from '../core/weekPlan';
import { givePotential } from '../core/potential';
import { buntTalent, generateFreshmen, SCOUT_TABLE, useIntakeSince, type ScoutTier } from '../core/newcomers';
import { createOpponentRoster, monsterAt, monsterOf, powersOfRoster, seasonOf } from '../core/opponents';
import { powerTotal } from '../core/schoolPower';
import { readingOf } from '../core/names';
import { createCustomSchool, DIFFICULTIES, findByRealName, findSchool, originalOf, schoolsOf, type SchoolEntry } from '../core/schools';
import { createQuota, rechargeQuota, useTicket, type TicketBalance, type TicketKind } from '../core/quota';
import type { QuotaState } from '../core/calendar';
import { processTrainingDay } from '../core/training';
import { buildLineup, overall, POS_ALL, type LineupSlot } from '../core/lineup';
import { startOf } from './strength';
import { upgradePlayers } from './upgradePlayers';
import type { GameResult } from '../core/matchSim';
import type { Toss } from './toss';
import { keepChampion, keepSeasonChampions, type PlayedMatch, type SummerChampion } from './history';
import { keepKoshienFields, type KoshienField } from './koshien';
import { oldTraitsUntil } from './oldTraits';
import { keepKoshienWins, type CupWins } from './koshienWins';
import { nextCondition } from '../core/condition';
import { hasTrait } from '../core/traits';
import { benchDue, benchEvent, cupKey, type BenchState } from './bench';
import { managerOf, oldGeneration } from '../core/manager';
import { renameCups } from './cupNames';
import { farewellEvent, newManagerEvent } from './farewell';
import type { Alumnus } from './alumni';
import type { Anthem } from './anthem';
import { CAMP_HARD, campInjuries, campMenu, campOn, summerCampEvent, type CampState } from './camp';
import { beforeAdvance, boostOn, ensureHappen, fireById, happenOn } from './happenings/engine';
import type { HappenState } from './happenings/types';
import { awayWithNational, coachOf, ensureNational, nationalBusy, nationalCup, nationalEvents, nationalHold, nationalToday, nationalView, setNationalCondition, type NationalResult, type NationalState } from './national';
import { changeText, coachText, nationText } from './nationalText';
import { coachAt, firstChangeYear, upgradeCoaches, type OwnCoach } from './coach';
import { bringRecruits, rollInvites, type PracticeInvite } from './famePower';
import type { RivalState } from './rivals';
import { refreshFame, refreshFameSoon, turnFameDay, type CoachChange } from './fame';
import { addFilm, draftKey, filmSeen, retireKey, type FilmState } from './films';
import { roundText, runDraft, type DraftResult } from './proDraft';
import { PRO_CLUBS } from '../data/proClubs';
import { dropSuspended, setSuspendStore, suspendedInfo } from './suspend';
import { ensureSeason, pruneSeason, selectSenbatsu, startSeason, type SeasonState } from './season';
import { currentCup, drawKoshien, drawWaits, drawQualifier, ensureQualifier, matchToday, officialMatchDates, recordOfficialMatch, schoolEvents, type Qualifier, type QualifierState } from './qualifier';

export { overall, type LineupSlot };

/**
 * ゲーム全体の保存状態（JSONシリアライズ可能）。
 * Phase 4 で Firestore へ同期する際もこの形をそのまま保存する。
 */
export interface GameState {
  version: 1;
  worldSeed: string;
  school: SchoolEntry;
  /** 監督（自分）の名前と顔（game/coach.ts）。決める前の版のセーブには無い */
  coach?: OwnCoach;
  /** 相手校の監督が交代し始める年。この年の4月1日が最初（core/coach.ts） */
  coachSince?: number;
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
  /** スカウト代を払ってある、いちばん新しい入学式の年 */
  scoutPaid?: number;
  /** ライバル監督（game/rivals.ts） */
  rivals?: RivalState;
  /** 名声を聞いた学校からの、練習試合の依頼（game/famePower.ts） */
  invites?: PracticeInvite[];
  /** 今年度の入部式を表示済みか */
  entranceShown: boolean;
  /** 9月に引退した3年生（3月の卒業式の画面と、夏の大会の記録で使う） */
  lastGraduates: Player[];
  /** 最後に行った、プロ野球ドラフト会議（game/proDraft.ts）。3月の卒業式の進路まで使う */
  proDraft?: DraftResult;
  /** 最後に、3年生のマネージャーが引退した日 YYYY-MM-DD（core/manager.ts） */
  managerOut?: string;
  /** あいさつを済ませた、いちばん新しいマネージャーの代 */
  managerMet?: number;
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
  /** 夏の甲子園と春の選抜の、大会ごとの学校別の勝ち数（game/koshienWins.ts）。勝利数ランキングは、ここから数える */
  koshienWins?: CupWins[];
  /** 日本代表の監督の依頼と、今年のU-18の国際大会（game/national.ts） */
  national?: NationalState;
  /** アジア大会・世界大会の成績（古い順） */
  nationalPast?: NationalResult[];
  /** 代表の見え方のときだけある（保存しない）。いま戦っている大会と、元の学校のゲーム */
  cupOf?: () => Qualifier | null;
  club?: GameState;
  /** ゲーム開始年（年度計算用） */
  startYear: number;
  /** 今日の試合の、先攻・後攻を決めるじゃんけん（game/toss.ts）。試合の運の種ごと */
  toss?: Record<string, Toss>;
  /** 公式戦のベンチ入り20人（game/bench.ts） */
  bench?: BenchState;
  /** 行事と試合の前後の映像の、流す順番と、見終えたしるし（game/films.ts） */
  films?: FilmState;
  /** 日程の中で起きるできごと（game/happenings/） */
  happen?: HappenState;
  /** 行っている合宿（game/camp.ts） */
  camp?: CampState;
  /** 自校の校歌（game/anthem.ts）。作っていなければ無い。音声は koka/store.ts に置く */
  anthem?: Anthem;
  /** 卒業生の控え（game/alumni.ts） */
  alumni?: Alumnus[];
  /** この日より後に開幕する大会から、投手の疲れを数える。初めから数えているゲームには付かない */
  /** ベンチ入りを決めるよう知らせた大会 */
  benchAsked?: string;
  moundSince?: string;
  /** 投手の疲れを数える版で始めた（読み込んだ）しるし */
  pitchCount?: boolean;
  /** この日までに開幕した大会は、相手校の部員が毎月伸びる前の数え方のまま終わらせる。初めから伸びているゲームには付かない */
  growthSince?: string;
  /** 相手校の部員が毎月伸びる版で始めた（読み込んだ）しるし */
  monthlyGrowth?: boolean;
  /** この年度に入る選手から、今の作りかた（core/newcomers.ts の useIntakeSince）を使う。0 は、始めから今の作りかたのゲーム。無いのは、作りかたを変える前のセーブ */
  intakeSince?: number;
  /** この年度に入る選手から、今の当たり外れの幅（core/newcomers.ts の YEAR_LUCK）を使う。0 は、始めから今の幅のゲーム */
  luckSince?: number;
  /** この日までに開幕した大会は、投球フォームの型ごとの補正なしで計算する（game/cupMonths.ts の cupPlainThrows）。空は、始めから補正のあるゲーム。無いのは、補正ができる前のセーブ */
  formsSince?: string;
  /** この年度までの春と夏の地方大会は、1.3 までの版で行った（game/cupMonths.ts の cupTraits）。なければ、どの大会も今の特性で行っている */
  oldTraitsUntil?: number;
  /** 部員に、生まれつきの特性を付け終えたしるし（game/upgradePlayers.ts） */
  traitsGiven?: boolean;
}

const SAVE_KEY = 'kokosim5.save.v1';

export const FRESHMEN_YEAR_START = START_YEAR;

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
/** その日に行う練習。合宿の間は、合宿の特別メニューになる */
export function menuFor(s: GameState, p: Player, d: GameDate = s.date): Practice {
  const camp = campOn(s, d);
  return camp ? campMenu(camp, p, d) : menuOn(ensureTraining(s), p, s.assignments[p.id] ?? 'REST', d);
}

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
  return `5年に1人の怪物${m.kind === 'PITCHER' ? '投手' : '打者'}「${p.name.family}${p.name.given}」が、${who}に入学しました！`;
}

/** 新しいゲームの種。これで、全国の選手と毎年の新入生が決まる */
export const newWorldSeed = (): string => `w${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

/** 始めるときの部費。実在の高校はどこも50万円、自分で作った高校は難易度で決まる */
export const startingFunds = (school: SchoolEntry): number =>
  (school.id === 'custom' ? DIFFICULTIES[school.difficulty ?? 'NORMAL'].funds : 500_000);

export function createNewGame(picked: SchoolEntry, coach: OwnCoach | null, worldSeed = newWorldSeed()): GameState {
  useIntakeSince(worldSeed, 0);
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
    ...(coach ? { coach } : {}),
    coachSince: firstChangeYear({ year: FRESHMEN_YEAR_START, month: 4, day: 8 }),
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
    // 始めた日の入部式は出さない。新入生を迎えるのは、次の年の4月から
    entranceShown: true,
    lastGraduates: [],
    managerMet: 0,
    log: [...(news ? [`📰 ${FRESHMEN_YEAR_START}年4月8日 ${news}`] : []), `${FRESHMEN_YEAR_START}年4月8日 ${school.name}高校の監督に就任しました。`],
    startYear: FRESHMEN_YEAR_START,
    pitchCount: true,
    monthlyGrowth: true,
    intakeSince: 0,
    luckSince: 0,
    formsSince: '',
    traitsGiven: true,
    season: startSeason({ year: FRESHMEN_YEAR_START, month: 4, day: 8 }),
  };
  recordGrowth(s);
  ensureHappen(s);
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
  return { ...createCustomSchool(old.name, old.prefecture, old.isPublic, uniform, old.area ?? ''), ...old, id: 'custom', powers, total: each * 4, uniform };
}

/** 新しい作りかたで計算し直してしまった県大会の順位を捨てる（優勝校が、その年の甲子園に出ていないもの）。次に要るときに、元の結果で作り直す */
function dropWrongTops(s: GameState): void {
  const tops = s.season?.tops ?? {};
  for (const { cup, year, ids } of s.koshienFields ?? []) {
    if (cup !== 'SUMMER') continue;
    for (const key of Object.keys(tops)) if (key.startsWith(`SUMMER/${year}/`) && !ids.includes(tops[key].split(',')[0])) delete tops[key];
  }
}

export function loadSave(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(renameCups(raw)) as GameState;
    if (s.version !== 1) return null;
    // 選手の作りかたを変える前のセーブでは、もう在籍している相手校の選手を変えず、次の入学式から新しい作りかたにする。選手を作るより先に決める
    const fromOld = s.intakeSince === undefined;
    if (fromOld) {
      s.intakeSince = nextEntrance(s);
      dropWrongTops(s);
    }
    s.luckSince ??= nextEntrance(s);
    useIntakeSince(s.worldSeed, s.intakeSince, s.luckSince);
    if (!s.school.powers) s.school = upgradeSchool(s.school);
    else {
      // 学校データの戦力を見直したら、続きのゲームにも新しい値を使う（ユニフォームは自分で決めたもの）
      const now = s.school.id === 'custom' ? undefined : findSchool(s.school.id) ?? schoolsOf(s.school.prefecture).find((x) => originalOf(x).name === s.school.name);
      if (now) s.school = { ...now, uniform: s.school.uniform };
    }
    // 新規高校に「モットー」があったころのセーブから、その文を消す
    if (s.school.id === 'custom') s.school.note = '';
    // 読みがなを付ける前のセーブに、読みを足す
    for (const p of [...s.roster, ...(s.lastGraduates ?? [])]) p.name.kana ??= readingOf(p.name, s.school.prefecture);
    // バントの能力ができる前のセーブに、ミートと足から決めた値を足す
    for (const p of [...s.roster, ...(s.lastGraduates ?? [])]) p.abilities.bunt ??= buntTalent(p.abilities, new Rng(`${s.worldSeed}/bunt/${p.id}`));
    // 特性と捕手のリードができる前のセーブ。リードの限界を決める前に行う
    upgradePlayers(s);
    // 能力の限界と成長の速さができる前のセーブ
    for (const p of s.roster) givePotential(p, s.worldSeed);
    // 3年生が3月まで残っていたころのセーブは、9月を過ぎていれば引退させる
    if (seasonOf(s.date).term === 'AUTUMN') retireSeniors(s);
    // マネージャーが3年ごとの入学式で替わっていたころのセーブ。代が変わる人とは、次に日程を進めたときにあいさつする
    s.managerMet ??= oldGeneration(s);
    upgradeCoaches(s);
    // 疲れを数える前の版で進めた大会は、その計算のまま終わらせる
    if (!s.pitchCount) {
      s.moundSince = dateKey(s.date);
      s.pitchCount = true;
    }
    if (!s.monthlyGrowth) {
      s.growthSince = dateKey(s.date);
      s.monthlyGrowth = true;
    }
    // 投球フォームの補正ができる前に開幕した大会は、補正なしのまま終わらせる
    s.formsSince ??= dateKey(s.date);
    // スカウト代を契約した時にしか払わなかったころのセーブ。次の入学式の分は払ったものとして、その翌年から毎年払う
    if (s.scout !== 'NONE') s.scoutPaid ??= nextEntrance(s);
    if (fromOld) s.oldTraitsUntil = oldTraitsUntil(s);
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
export const isTrial = (): boolean => trial;

/** 確認用に、その場かぎりのゲームを始める。セーブデータは読まず、書きも消しもしない */
export function startTrialGame(s: GameState): void {
  trial = true;
  setSuspendStore(null);
  current = s;
}

export function setGame(s: GameState | null): void {
  current = s;
  if (s) useIntakeSince(s.worldSeed, s.intakeSince, s.luckSince);
  if (s) persist();
  else if (!trial) {
    localStorage.removeItem(SAVE_KEY);
    dropSuspended();
  }
  emit();
}

/** オーダーと試合の画面で、学校の代わりに日本代表を見せているか */
let asNational = false;
export const isNationalView = (): boolean => asNational;
/** 日本代表の見え方に切り替える（on を false にすると戻す）。代表の監督でなければ何もしない */
export function setNationalView(on: boolean): boolean {
  asNational = false;
  if (!on) return true;
  const s = game();
  if (!nationalView(s)) return false;
  setNationalCondition(s);
  return (asNational = true);
}

export function game(): GameState {
  return (asNational && current && nationalView(current)) || clubGame();
}

/** 学校のゲーム。日本代表の見え方のときも、元のゲームを返す */
export function clubGame(): GameState {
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
  /** 今日から、新しいマネージャーに替わった */
  newManager?: boolean;
  /** 4月1日に交代した、名声度TOP100の監督（順位の高い順） */
  coachChanges?: CoachChange[];
  /** 練習試合を申し込んできた学校 */
  invited?: SchoolEntry[];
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

/** 次に新入生が入る年。始めた年の入学式では、もう部員がそろっている */
export const nextEntrance = (s: Pick<GameState, 'date' | 'startYear'>): number =>
  Math.max(s.startYear + 1, s.date.month < 4 || (s.date.month === 4 && s.date.day < 8) ? s.date.year : s.date.year + 1);

/** スカウトと契約して、次の入学式の分を払う。部費が足りなければ何もせず false。'NONE' を選ぶと契約をやめる（払った分は戻らない） */
export function hireScout(s: GameState, tier: ScoutTier): boolean {
  const { label, annualCost } = SCOUT_TABLE[tier];
  if (s.scout === tier) return true;
  if (s.funds < annualCost) return false;
  s.funds -= annualCost;
  s.scout = tier;
  s.scoutPaid = tier === 'NONE' ? undefined : nextEntrance(s);
  pushLog(s, tier === 'NONE' ? '🕴️ スカウトとの契約をやめました' : `🕴️ 「${label}」と年間契約を締結しました（-¥${annualCost.toLocaleString('ja-JP')}）`);
  return true;
}

/** 入学式の日に、新入生が決まる前に払う、今年のスカウト代。契約した時に払ってあれば払わない。部費が足りなければ契約は終わり、今年の新入生にも効かない */
export function payScout(s: GameState, notices: string[]): void {
  const { label, annualCost } = SCOUT_TABLE[s.scout];
  if (s.scout === 'NONE' || (s.scoutPaid ?? 0) >= s.date.year) return;
  if (s.funds >= annualCost) {
    s.funds -= annualCost;
    s.scoutPaid = s.date.year;
    pushLog(s, `🕴️ 「${label}」の今年の契約金を支払いました（-¥${annualCost.toLocaleString('ja-JP')}）`);
  } else {
    s.scout = 'NONE';
    s.scoutPaid = undefined;
    notices.push(`監督、部費が足りず「${label}」との契約を更新できませんでした。`);
    pushLog(s, `🕴️ 部費不足のため「${label}」との契約が終わりました`);
  }
}

/** 代表の、次の試合の日 */
function nationalDates(s: GameState): string[] {
  const next = s.national?.status === 'PICKED' ? nationalCup(s)?.next : null;
  return next ? [dateKey(next.date)] : [];
}

/** 練習メニューを使って日程を進める。単位か日数で指定する。固定イベント到達時はロールオーバー処理も行う。 */
/** 夏の甲子園の抽選をする。もう済んでいれば、何もしない */
export function joinKoshienDraw(): void {
  const s = clubGame();
  if (!drawWaits(s)) return;
  s.koshien = drawKoshien(s);
  keepKoshienFields(s);
  touch();
}

/** holdDraw なら、夏の甲子園の抽選の日に止まるだけで、抽選はしない（抽選会に参加したときに joinKoshienDraw でする） */
export function advanceGame(unit: AdvanceUnit | number, holdDraw = false): AdvanceReport {
  const s = clubGame();
  ensureQualifier(s);
  ensureSeason(s);
  // 甲子園の抽選を行わない版で8月2日を過ぎたセーブも、開幕に間に合えば出場する
  if (drawWaits(s)) {
    s.koshien = drawKoshien(s);
    persist();
  }
  // 公式戦の当日は、戦い終えるまで進めない
  if (matchToday(s) || nationalToday(s) || nationalHold(s)) {
    return { result: { date: s.date, daysAdvanced: 0, stopReason: 'OFFICIAL_MATCH' }, lines: [], injuries: [], rankUps: [], notices: [], learned: [] };
  }
  // 練習試合を中断している間は、その日のまま止める
  if (suspendedInfo(s)) {
    return { result: { date: s.date, daysAdvanced: 0, stopReason: 'PRACTICE_MATCH' }, lines: [], injuries: [], rankUps: [], notices: [], learned: [] };
  }
  rechargeQuota(s.quota, Date.now());
  beforeAdvance(s);
  const ranksBefore = new Map(s.roster.map((p) => [p.id, ABILITY_KEYS.map((k) => abilityRank(p.abilities[k]))]));
  const lines: string[] = [];
  const injuries: AdvanceReport['injuries'] = [];
  const notices: string[] = [];
  const learned: string[] = [];
  const rng = new Rng(`${s.worldSeed}/train/${dateKey(s.date)}/${unit}/${s.log.length}`);

  const matchDays = new Set([...officialMatchDates(s), ...nationalDates(s)]);
  const events = [...schoolEvents(s), ...summerCampEvent(s), ...farewellEvent(s), ...nationalEvents(s), ...(nationalBusy(s) ? [] : benchEvent(s)), ...newManagerEvent(s)];
  let coachChanges: CoachChange[] = [];
  const invited: SchoolEntry[] = [];
  const result = advanceCalendar(s.date, typeof unit === 'number' ? unit : ADVANCE_DAYS[unit], s.quota, {
    officialMatchDates: matchDays,
    practiceMatchDates: new Set(),
    events,
    onDay: (d) => {
      const menus = new Map(s.roster.map((p): [string, Practice] => [p.id, awayWithNational(s, p.id, d) ? 'REST' : menuFor(s, p, d)]));
      const camp = campOn(s, d);
      const boost = boostOn(s, d);
      if (camp) for (const k of ABILITY_KEYS) boost[k] = (boost[k] ?? 1) * CAMP_HARD[camp.load].rate;
      const rep = processTrainingDay(s.roster, menus, { isSunday: isSunday(d) && !camp, facilities: s.facilities, month: d.month, boost, fatigueGain: camp ? CAMP_HARD[camp.load].tired : 1 }, rng.fork(dateKey(d)));
      if (camp) rep.injuries.push(...campInjuries(camp, s.roster, menus, new Rng(`${s.worldSeed}/camp/${dateKey(d)}`)));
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
      const cheer = s.roster.filter((p) => hasTrait(p, 'MOODMAKER') && !p.injury);
      for (const p of s.roster) p.condition = nextCondition(p, { rest: menus.get(p.id) === 'REST', cheer: cheer.length - Number(cheer.includes(p)) }, new Rng(`${s.worldSeed}/cond/${p.id}/${dateKey(next)}`));
      if (next.day === 1) {
        payMonthly(s, notices);
        recordGrowth(s, next);
        for (const x of rollInvites(s, next)) {
          invited.push(x);
          pushLog(s, `📨 ${dateKey(next)} ${x.name}高校（${x.prefecture}）から、練習試合の依頼が来ました`);
        }
      }
      // 監督の交代と、名声度の年度の変わり目。名のある監督が替わった日だけ、日程を止めて知らせる
      const changes = turnFameDay(s, next);
      if (changes.length) {
        coachChanges = changes;
        events.push({ month: next.month, day: next.day, kind: 'COACH_CHANGE', label: '監督の交代' });
        for (const c of changes) pushLog(s, changeText(c, coachAt(s, c.schoolId, d)!.name, coachAt(s, c.schoolId, next)!.name, next));
      }
      const key = dateKey(next);
      const busy = matchDays.has(key) || matchDays.has(dateKey(addDays(next, 1))) || !!fixedEventOn(next, events);
      return { majorInjury: rep.safetyStop, pause: happenOn(s, next, busy) };
    },
  });

  // 加速は隠しの能力なので知らせない
  const rankUps = s.roster.flatMap((p) => ABILITY_KEYS.flatMap((ability, i): RankUp[] => {
    const rank = abilityRank(p.abilities[ability]);
    return ability === 'accel' || rank === ranksBefore.get(p.id)![i] ? [] : [{ name: p.name.family, ability, rank }];
  }));

  s.date = result.date;
  const event = result.stopEvent;
  if (event && !(holdDraw && event.kind === 'KOSHIEN_DRAW')) applyEventRollover(s, event, lines, notices);
  const manager = managerOf(s);
  const newManager = manager.generation !== s.managerMet;
  if (newManager) {
    s.managerMet = manager.generation;
    pushLog(s, `🎀 ${dateKey(s.date)} ${manager.name.family}${manager.name.given}（${manager.grade}年）が、新しいマネージャーになりました`);
  }
  ensureSeason(s);
  keepKoshienFields(s);
  const summer = keepChampion(s);
  keepKoshienWins(s);
  if (summer) pushLog(s, `🏆 ${summer.year}年 夏の甲陽園は、${summer.winner}（${summer.winnerFrom}）が優勝しました`);

  const coached = s.national?.year === s.date.year && s.national.fame;
  const abroad = ensureNational(s);
  const coach = !coached && s.national?.year === s.date.year && coachOf(s.national, s.national.status === 'OFFERED', s.school.id);
  if (coach) pushLog(s, coachText(coach, s.school.id, coachAt(s, coach[0], s.date)?.name));
  if (abroad) pushLog(s, nationText(abroad));

  for (const c of keepSeasonChampions(s)) pushLog(s, `🏆 ${c.cup === 'JINGU' ? `${c.year}年 明治神宮大会` : `${c.year}年 春のセンバツ`}は、${c.winner}（${c.winnerFrom}）が優勝しました`);

  refreshFame(s);

  const stopText: Record<string, string> = {
    OFFICIAL_MATCH: '⚾ 公式戦のため停止',
    PRACTICE_MATCH: '⚾ 練習試合のため停止',
    SCHOOL_EVENT: `🏫 学校行事「${event?.label ?? ''}」のため停止`,
    QUOTA_EMPTY: '⏳ 進行可能日数が尽きたため停止（チケットで回復できます）',
    MAJOR_INJURY: '🚑 重大なケガ人が出たため停止',
    HAPPENING: '📖 できごとが起きたため停止',
  };
  if (result.stopReason) lines.push(`🛑 ${stopText[result.stopReason]}`);
  pushLog(s, `${dateKey(s.date)} ${result.daysAdvanced}日進行${result.stopReason ? '（' + stopText[result.stopReason] + '）' : ''}`);
  touch();
  return { result, lines, event, injuries, rankUps, notices, learned, ...(newManager ? { newManager } : {}), ...(coachChanges.length ? { coachChanges } : {}), ...(invited.length ? { invited } : {}) };
}

/** 終わった公式戦の結果を大会につけて、保存する。first は自校が先攻（result の A）か */
export function finishOfficialMatch(result: GameResult, first = false): boolean {
  const s = game();
  const due = matchToday(s);
  if (!due || !recordOfficialMatch(s, result, first)) return false;
  const { kind, title, status, news } = currentCup(s)!;
  const done = s.club && ensureNational(s.club);
  if (done) pushLog(s, nationText(done));
  const [mine, foe] = first ? [result.scoreA, result.scoreB] : [result.scoreB, result.scoreA];
  pushLog(s, `⚾ ${dateKey(s.date)} ${title} ${due.match.name} ${mine > foe ? '○' : '●'} ${mine}-${foe} ${due.match.opponent.name}`);
  if (status === 'CHAMPION' && !s.club) pushLog(s, kind === 'KOSHIEN' || kind === 'SENBATSU' ? `🏆 ${title}で優勝し、全国制覇を果たしました！！` : kind === 'SUMMER' ? `🏆 ${title}で優勝し、夏の甲陽園への出場を決めました！` : `🏆 ${title}で優勝しました！${news ?? ''}`);
  else if (status === 'THROUGH' && news) pushLog(s, `🎉 ${title}を終えました。${news}`);
  if (!s.club) refreshFameSoon(s);
  touch();
  return true;
}

/** 抽選会（6/25、代表になれば8/2も）・卒業式（3/1）・入学式（4/8）で行うこと */
function applyEventRollover(s: GameState, ev: FixedEvent, lines: string[], notices: string[]): void {
  if (ev.kind === 'BENCH_SELECTION') {
    const cup = benchDue(s);
    if (cup) s.benchAsked = cupKey(cup);
  } else if (ev.kind === 'SUMMER_CAMP' || ev.kind === 'WINTER_CAMP') {
    if (!nationalBusy(s)) fireById(s, ev.kind === 'SUMMER_CAMP' ? 'CAMP_SUMMER' : 'CAMP_WINTER', s.date);
  } else if (ev.kind === 'SPORTS_FESTIVAL') {
    fireById(s, 'SPORTS_DAY', s.date);
  } else if (ev.kind === 'DRAW_CEREMONY') {
    s.qualifier = drawQualifier(s);
  } else if (ev.kind === 'KOSHIEN_DRAW') {
    s.koshien = drawKoshien(s);
  } else if (ev.kind === 'SENBATSU_SELECTION') {
    if (selectSenbatsu(s)) pushLog(s, '🌸 春のセンバツの出場校に選ばれました！！');
  } else if (ev.kind === 'FAREWELL') {
    addFilm(s, { kind: 'RETIRE', key: retireKey(s.date.year) });
    // 3年生のマネージャーも、いっしょに引退する
    if (managerOf(s).grade === 3) s.managerOut = dateKey(s.date);
  } else if (ev.kind === 'RETIREMENT') {
    const seniors = retireSeniors(s);
    // 8月のうちに引退式をできなかったときは、ここで行う
    if (seniors.length && !filmSeen(s, retireKey(s.date.year))) addFilm(s, { kind: 'RETIRE', key: retireKey(s.date.year) });
    if (seniors.length) lines.push(`🌻 3年生${seniors.length}名が引退しました。新チームは${s.roster.length}名です。`);
  } else if (ev.kind === 'DRAFT') {
    s.proDraft = runDraft(s);
    addFilm(s, { kind: 'DRAFT', key: draftKey(s.date.year) });
    if (s.proDraft.own.length) addFilm(s, { kind: 'DRAFT_PRESS', key: `${draftKey(s.date.year)}/PRESS` });
    for (const p of s.proDraft.own) lines.push(`🎉 ${p.who.name.family}${p.who.name.given}が、プロ野球ドラフト会議で${PRO_CLUBS[p.club].name}から${roundText(p)}で指名されました！`);
  } else if (ev.kind === 'GRADUATION') {
    retireSeniors(s);
    if (s.lastGraduates.length) lines.push(`🌸 3年生${s.lastGraduates.length}名が卒業しました。`);
  } else if (ev.kind === 'ENTRANCE' && s.date.year > s.startYear) {
    for (const p of s.roster) p.grade = Math.min(3, p.grade + 1) as Grade;
    payScout(s, notices);
    // 育てた分だけ、次の1年生も良くなる。入部の前（新3年生と新2年生）の総合を、1人ずつ割り振る
    const teamTotal = powerTotal(powersOfRoster(s.roster, 'AUTUMN'));
    const taken = new Set(s.roster.map((p) => `${p.name.family}${p.name.given}`));
    const list = generateFreshmen(s.school, s.date.year, s.worldSeed, {
      scout: s.scout,
      teamTotal,
      existingNames: taken,
      monster: monsterAt(s.worldSeed, s.school.id, s.date.year),
    });
    const far = bringRecruits(s, list);
    if (far.length) pushLog(s, `🧳 監督の評判を聞いて、${far.map((p) => `${p.from}から${p.name.family}${p.name.given}`).join('、')}が入部しました`);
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

/** 「変化球練習」でみがく球種を選ぶ。今までに伸びた分は、球種ごとに残る */
export function setPolish(id: string, type: BreakingPitch): void {
  const p = game().roster.find((x) => x.id === id);
  if (!p || !pitchTypesOf(p).includes(type)) return;
  p.polishing = type;
  touch();
}

export function gradeName(g: number): string {
  return `${g}年`;
}
