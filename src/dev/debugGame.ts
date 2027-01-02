/**
 * ゲーム本体を、確認用に途中から開く（開発サーバーだけ、/?debug=…）。セーブデータは読み書きしない。
 *
 * debug=screen … #/main などの画面を、作りたてのチームで開く
 *   date=2026-11-20 … その日の大会が終わった所から開く。tour=AUTUMN_AREA などと area=九州 で、記録室の大会を選ぶ
 *   guide=SENBATSU などで、大会ガイドを開く。area=県や地区、stage=PRE・MAIN（秋の県大会）、page=BLOCK・BIG・MEN・SCHOOLS（開くページ。BIG は、特集のある年だけ）
 *   film=1 で、入学式の映像を流す（付けなければ流さない）。film=RETIRE・SAND・INTERVIEW で、控えてある映像をその画面で流す
 * debug=rival … ライバル監督。when=before・after・newyear、win=0 で負けた試合のあと
 * debug=happening … 日程の中で起きるできごと。id=LOTTERY など（コンマで並べると、小さなできごとのまとめ）、choice=選択肢の記号、seed=種
 *   camp=SUMMER・WINTER で、合宿の2日目のメイン画面。course=RUN・BAT・DEF・ALL、load=LIGHT・NORMAL・HARD
 * debug=match・opening … 練習試合を、投球画面・開始の場面から始める（自動で投げる）
 * debug=friendly … 球場ビューの「試合をする」。両校のオーダーから、試合を通しで行う（seed を省くと、選手は毎回ちがう）
 * debug=national … 日本代表の画面。year=2026（アジア大会）・2027（世界大会）、stage=OFFER（依頼）・PICK（20人の選考）・CUP（大会）、day=8-29 で大会の途中から、
 *   tab=GAMES・TABLE・TEAM・RULES・PAST。cpu=1 で、別の監督の年
 * debug=coach … 記録室の、監督の名声度のランキング。点は、戦力の順に付けた見本（大会は計算しない）。news=人数 で、4月1日の監督の交代のお知らせ
 * debug=nation … 外国の代表との練習試合。code=USA などの国の記号（data/nations.ts）、year で規則（アジア大会か世界大会）、name=球場名
 * debug=suspend … 試合を途中まで進めて中断した所から開く。読み込み直しても、その中断が残る（本当のセーブとは別の場所）
 *   official=1 で公式戦、pitches=球数、broken=1 で壊れたデータ、old=1 で前の版のデータ、reset=1 で中断を消して作り直す、title=1 でタイトルから
 * debug=panel&tab=… … 試合画面の「開発用」のパネルを開く
 * debug=操作の名前（test-callout など）と data-* の値 … その場面だけを再生する
 * anthem=1 … 自校の校歌を登録しておく。公式戦に勝つと流れる
 * traits=PULL,JAM_DOWN など … 自校の部員に、その特性を付ける（効く役の部員だけ）。traits=ALL で、全部の特性を1つずつ配る
 * lead=1〜99 … 自校の捕手のリード。sharp・control=1〜99 … 自校の投手の変化球とコントロール（球種ごとのキレと制球の土台）
 * first=1 … 自校を先攻にする（付けなければ後攻）
 * practice=1 … 試合の画面を、練習試合の見せ方にする（緊迫の寄り・試合後の場面・背番号なし）。付けなければ公式戦の見せ方
 * 共通: name=球場名（一部でもよい。一覧ページの「球場」で選ぶと入る）、crowd=客の入り（0〜1）、speed=1・2・4…（省くと1倍）、school=学校の番号
 */
import { startShots } from './shots';
import { noteAfter, talkBefore } from '../game/rivals';
import { answer, fireById, HAPPENING_BY_ID, visitNewYear } from '../game/happenings/engine';
import type { Gift } from '../game/happenings/types';
import { beginCamp, type CampCourse, type CampLoad } from '../game/camp';
import { allSchools } from '../core/schools';
import { addDays, dateKey } from '../core/calendar';
import { currentQualifier, drawDate, drawQualifier, homeArea, officialMatchDates, recordOfficialMatch } from '../game/qualifier';
import { simulateGame, type TeamProfile } from '../core/matchSim';
import { createOpponentRoster } from '../core/opponents';
import { buildLineup } from '../core/lineup';
import { Rng } from '../core/rng';
import type { Player } from '../core/types';
import { ensureBench } from '../game/bench';
import { addFilm, endFilm, entranceKey } from '../game/films';
import { sampleAnthem, sampleDraft, sampleHero } from './filmSamples';
import { startSeason } from '../game/season';
import { showFame } from '../ui/nationalRecords';
import { coachTurnsOver } from '../core/coach';
import { ensureNational, nationPractice, TOKYO_DOME, trialNational } from '../game/national';
import { createNewGame, game, setNationalView, startTrialGame, type GameState } from '../game/state';
import { NATION } from '../data/nations';
import { askTutorial, openTutorial } from '../ui/tutorial';
import { showNationalTab } from '../ui/screens/national';
import { showCoachRanking, showRecordTab } from '../ui/screens/records';
import type { MatchSpeed } from '../match/types';
import { getAllStadiumCatalog } from '../render/stadium';
import { actions, reportAdvance, schoolName } from '../ui/core';
import { keepWav } from '../koka/store';
import { pickTour } from '../ui/screens/records';
import { openGuide, type GuidePage } from '../ui/tournamentGuide';
import type { GuideKind, GuideStage } from '../game/guide';
import { isDebugReady, openDebugMatch, openFixture, filmWhole, suspendAfter } from '../ui/screens/match';
import { dropSuspended, setSuspendStore, suspendedInfo } from '../game/suspend';
import { TRAIT_IDS, traitDef, traitPool, type TraitId } from '../core/traits';
import { dropVideo, videoHeads } from '../game/videos';
import { videosChanged } from '../ui/videoRoom';
import { createStadiumMatch, stadiumByName, stadiumViewUrl } from './stadiumMatch';

const query = new URLSearchParams(location.search);

/** 画面のボタンを押したのと同じことを、ボタンなしで行う */
function press(act: string, data: Record<string, string> = {}): void {
  const btn = document.createElement('button');
  Object.assign(btn.dataset, data);
  actions[act]?.(btn, new Event('click'));
}

/** アドレスで選んだ特性と能力を、自校の部員につける */
function tuneRoster(s: GameState): void {
  const want = query.get('traits');
  if (want === 'ALL') {
    // 守備位置に合う部員へ、1人に3つまで
    for (const p of s.roster) p.traits = [];
    for (const id of TRAIT_IDS) {
      const fits = s.roster.filter((p) => p.traits.length < 3 && (id === 'MONSTER_P' ? p.position === 'P' : id === 'MONSTER_B' ? p.position !== 'P' : traitPool(p.position).some(([t]) => t === id)) && !p.traits.some((t) => traitDef(id).against === t));
      fits.sort((a, b) => a.traits.length - b.traits.length)[0]?.traits.push(id);
    }
  } else if (want) {
    const ids = want.split(',').filter((id): id is TraitId => (TRAIT_IDS as string[]).includes(id));
    for (const p of s.roster) p.traits = ids.filter((id) => id.startsWith('MONSTER') || traitPool(p.position).some(([t]) => t === id));
  }
  const num = (k: string) => (query.has(k) ? Math.max(1, Math.min(99, Number(query.get(k)) || 1)) : null);
  const [lead, sharp, control] = ['lead', 'sharp', 'control'].map(num);
  for (const p of s.roster) {
    if (lead !== null && p.position === 'C') p.abilities.lead = lead;
    if (sharp !== null && p.position === 'P') p.abilities.breaking = sharp;
    if (control !== null && p.position === 'P') p.abilities.control = control;
  }
}

/** 夏の地方大会を、決勝まで勝った所にする（確認用。本当の試合の結果は、ゲームの中で決まる） */
function winSummer(s: GameState): void {
  const back = s.date;
  const side = (id: string, roster: Player[]): TeamProfile => {
    const lineup = buildLineup(roster).map((l) => roster.find((p) => p.id === l.playerId)!);
    return { id, name: id, lineup, pitchers: [lineup[8], ...roster.filter((p) => p.position === 'P' && p !== lineup[8])] };
  };
  for (let m = currentQualifier(s)?.next; m?.opponent; m = currentQualifier(s)?.next) {
    s.date = m.date;
    const rival = side(m.opponent.id, createOpponentRoster(s.worldSeed, m.opponent, s.date.year));
    for (let i = 0; i < 500; i++) {
      const g = simulateGame(rival, side(s.school.id, s.roster), new Rng(`debug/${m.round}/${i}`));
      if (g.winnerId === s.school.id && recordOfficialMatch(s, g)) break;
    }
  }
  s.date = back;
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** 夏の地方大会の、自校の初戦の日にする */
function setCupDay(s: GameState): void {
  s.date = drawDate(s.date.year, homeArea(s.school).id);
  s.qualifier = drawQualifier(s);
  const [year, month, day] = [...officialMatchDates(s)][0].split('-').map(Number);
  s.date = { year, month, day };
}

const DEBUG_SUSPEND_KEY = 'kokosim5.suspend.debug';
/** 中断と再開の確認。中断データは、本当のセーブとは別の名前で置く */
function openSuspendDemo(s: GameState): void {
  if (query.has('official')) setCupDay(s);
  setSuspendStore(DEBUG_SUSPEND_KEY);
  const special = query.has('broken') || query.has('old');
  if (query.has('reset') || special) dropSuspended();
  if (!suspendedInfo(s)) suspendAfter(Number(query.get('pitches') ?? 60));
  if (special) {
    const raw = localStorage.getItem(DEBUG_SUSPEND_KEY)!;
    localStorage.setItem(DEBUG_SUSPEND_KEY, query.has('old') ? raw.replace('"v":1', '"v":0') : raw.slice(0, raw.length >> 1));
  }
  if (query.has('reset')) history.replaceState(null, '', `${location.pathname}?${[...query].filter(([k]) => k !== 'reset').map(([k, v]) => `${k}=${v}`).join('&')}`);
  location.hash = query.has('title') ? '#/title' : '#/main';
}

/** 日本代表の画面と、外国の代表との練習試合 */
function openNational(kind: string): void {
  const year = Number(query.get('year') ?? 2026);
  const schools = allSchools().slice().sort((a, b) => b.total - a.total);
  const s = createNewGame(schools[Number(query.get('school') ?? 20)] ?? schools[0], null, query.get('seed') ?? 'debug');
  const [month, day] = (query.get('day') ?? '8-23').split('-').map(Number);
  s.season = startSeason(s.date);
  s.date = { year, month, day };
  endFilm(s, entranceKey(s));
  startTrialGame(s);
  if (kind === 'nation') {
    trialNational(s);
    if (query.get('wear') === 'AWAY') s.national!.wear = 'AWAY';
    setNationalView(true);
    const code = query.get('code') ?? 'KOR';
    if (!NATION.has(code) || code === 'JPN') throw new Error(`「${code}」という国はありません`);
    const stadium = stadiumByName(getAllStadiumCatalog(), query.get('name') ?? TOKYO_DOME);
    openFixture(nationPractice(s, game(), code, stadium, query.has('crowd') ? Number(query.get('crowd')) : undefined), '/debug.html');
    location.hash = '#/match';
    return;
  }
  const stage = query.get('stage') ?? 'CUP';
  if (query.has('records')) {
    // 前の年までの大会を、1年ずつ終わりまで計算しておく。監督をした年と、しなかった年を交互にする
    for (let y = s.startYear; y < year; y++) {
      const over = { year: y, month: 9, day: 6 };
      s.date = y % 2 ? over : { year: y, month: 8, day: 23 };
      if (y % 2) trialNational(s);
      else ensureNational(s);
      s.date = over;
      ensureNational(s);
    }
    if (query.has('old')) delete s.nationalPast?.[0]?.kept;
    s.date = { year, month, day };
    showRecordTab('NATIONAL');
    if (query.has('fame')) showFame();
  }
  if (stage === 'CUP') {
    if (query.has('cpu')) ensureNational(s);
    else trialNational(s);
    ensureNational(s);
    if (query.get('wear') === 'AWAY') s.national!.wear = 'AWAY';
  } else s.national = { year, status: stage === 'PICK' ? 'ACCEPTED' : 'OFFERED', by: 'KOSHIEN', fame: [[s.school.id, 312, 4]], games: {}, history: [] };
  showNationalTab(query.get('tab') ?? 'GAMES');
  location.hash = query.has('records') ? '#/records' : '#/national';
}

/** 監督のランキングと、4月1日の交代のお知らせ。点は見本で、全国の大会は計算しない */
function openCoach(): void {
  const schools = allSchools().slice().sort((a, b) => b.total - a.total);
  const s = createNewGame(schools[Number(query.get('school') ?? 20)] ?? schools[0], null, query.get('seed') ?? 'debug');
  const date = { year: 2027, month: 4, day: 1 };
  s.season = startSeason(s.date);
  s.date = date;
  const points = Object.fromEntries(schools.slice(0, 600).map((x, i) => [x.id, Math.round(360 / (1 + i / 30))]));
  const changes = schools.slice(0, 100).filter((x) => x.id !== s.school.id && coachTurnsOver(s, x.id, date.year))
    .map((x) => ({ schoolId: x.id, place: schools.indexOf(x) + 1, points: points[x.id] })).slice(0, Number(query.get('news') ?? 0));
  for (const x of schools) if (x.id !== s.school.id && coachTurnsOver(s, x.id, date.year)) delete points[x.id];
  s.season.fame = { years: {}, table: { date, points } };
  endFilm(s, entranceKey(s));
  startTrialGame(s);
  showRecordTab('RANKING');
  showCoachRanking();
  location.hash = query.has('news') ? '#/main' : '#/records';
  if (query.has('news')) setTimeout(() => reportAdvance({ result: { date, daysAdvanced: 1, stopReason: 'FIXED_EVENT' } as never, lines: [], injuries: [], rankUps: [], notices: [], learned: [], coachChanges: changes }), 600);
}

/** 日程の中で起きるできごとと、合宿の風景 */
function openHappening(): void {
  const schools = allSchools().slice().sort((a, b) => b.total - a.total);
  const s = createNewGame(schools[Number(query.get('school') ?? 20)] ?? schools[0], null, query.get('seed') ?? 'debug');
  s.funds = 2_000_000;
  endFilm(s, entranceKey(s));
  const camp = query.get('camp');
  const ids = (query.get('id') ?? '').split(',').filter(Boolean);
  const def = HAPPENING_BY_ID.get(ids[0]);
  const month = camp ? (camp === 'SUMMER' ? 8 : 12) : MONTH_OF[def?.id ?? ''] ?? MONTH_OF[def?.group ?? ''] ?? def?.m?.[0] ?? 11;
  const day = camp ? (camp === 'SUMMER' ? 9 : 25) : def?.id === 'LOTTERY_DRAW' ? 31 : def?.id === 'CAMP_WINTER' ? 25 : 12;
  s.date = { year: month < 4 ? 2027 : 2026, month, day };
  if (month > 8 || month < 4) s.roster = s.roster.filter((p) => p.grade < 3);
  startTrialGame(s);
  if (def?.id === 'LOTTERY_DRAW') s.happen!.lotto = { year: s.date.year, n: 100 };
  if (camp || def?.id === 'CAMP_END') {
    const course = (query.get('course') ?? 'BAT') as CampCourse;
    beginCamp(s, camp === 'SUMMER' ? 'SUMMER' : 'WINTER', s.date, addDays(s.date, 4), course, (query.get('load') ?? 'NORMAL') as CampLoad);
    if (camp) s.date = addDays(s.date, 1);
    else for (const p of s.roster) p.abilities.contact += (p.name.given.length + p.grade) * 0.6;
  }
  if (def?.group === 'TRAIT_WORK' || def?.group === 'RICH') s.roster[0].traits = ['RICH', 'FRAIL', s.roster[0].position === 'P' ? 'JAM_DOWN' : 'WHIFF'];
  if (def?.id === 'BUG_INVITE') s.roster[0].traits = ['PRACTICE_BUG'];
  for (const id of ids) {
    const gift: Gift | undefined = id.startsWith('GIFT_') ? { key: id, date: '', kind: id.slice(5) as Gift['kind'], title: id === 'GIFT_PREF' ? '秋季県大会' : id === 'GIFT_KOSHIEN_ENTRY' ? '夏の甲陽園' : '春のセンバツ', place: id === 'GIFT_PREF' ? 4 : id === 'GIFT_NATIONAL' ? 2 : 0, amount: 300_000 } : undefined;
    if (!fireById(s, id, s.date, undefined, { gift })) throw new Error(`できごと「${id}」は、起こせませんでした`);
    const card = s.happen!.waiting.at(-1);
    if (card && query.has('choice')) answer(s, card.key, query.get('choice')!);
  }
  location.hash = '#/main';
}
/** ライバル監督。when=before（3度目の試合の前）・after（試合のあと）・newyear（正月のあいさつ）。win=0 で負けた試合、seed=種で監督の性格が変わる */
function openRival(): void {
  const schools = allSchools().slice().sort((a, b) => b.total - a.total);
  const s = createNewGame(schools[Number(query.get('school') ?? 20)], null, query.get('seed') ?? 'debug');
  endFilm(s, entranceKey(s));
  const foe = schools[Number(query.get('foe') ?? 3)];
  const when = query.get('when') ?? 'before';
  s.date = when === 'newyear' ? { year: 2027, month: 1, day: 2 } : { year: 2026, month: 6, day: 20 };
  const bat = s.roster.find((p) => p.position !== 'P')!;
  const played = (day: number, me: number, them: number) => ({
    date: `2026-05-${day}`, level: 'PRACTICE' as const, title: '練習試合', stadium: '', first: false, foeId: foe.id, best: [], pit: [],
    me: { name: s.school.name, line: [], runs: me, hits: 8, errors: 0 }, foe: { name: foe.name, line: [], runs: them, hits: 6, errors: 1 },
    bat: [[bat.id, bat.name.family, 4, 4, 3, 1, 1, 3, 0, 0] as [string, string, number, number, number, number, number, number, number, number]],
  });
  s.history = [played(10, 3, 5), played(17, 6, 4)];
  startTrialGame(s);
  const won = query.get('win') !== '0';
  const talk = talkBefore(s, foe.id, true)!;
  if (when !== 'before') s.history.push({ ...played(24, won ? 5 : 2, won ? 4 : 9), date: '2026-06-20' });
  if (when === 'after') noteAfter(s, foe.id, true);
  else if (when === 'newyear') visitNewYear(s, s.date);
  else s.rivals!.talk = talk;
  const card = s.happen?.waiting.at(-1);
  if (card && query.has('choice')) answer(s, card.key, query.get('choice')!);
  location.hash = '#/main';
}
/** できごとを試す月（決まった時期のもの） */
const MONTH_OF: Record<string, number> = {
  LOTTERY: 12, DRAW: 12, TEST: 12, XMAS: 12, YEAR_END: 12, NEW_YEAR: 1, SENBATSU: 1, SETSUBUN: 2, VALENTINE: 2, GUN: 2, FESTIVAL: 11, OB_P: 1, OB_B: 2, OB_GIFT: 11, COLD: 1, FALL: 11, HELP: 11,
  SPORTS_DAY: 10, CAMP_SUMMER: 8, CAMP_WINTER: 12, CAMP_END: 12, GIFT_KOSHIEN_ENTRY: 8, GIFT_SENBATSU_ENTRY: 1, RICH: 10, TRAIT_WORK: 1, TRAIT_KNACK: 9,
};

export async function startDebug(render: () => void): Promise<void> {
  const kind = query.get('debug')!;
  if (kind === 'friendly') {
    const stadium = stadiumByName(getAllStadiumCatalog(), query.get('name') ?? '阪神甲子園球場');
    const level = query.get('crowd') ? Number(query.get('crowd')) : NaN;
    const crowd = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : undefined;
    const { game: made, fixture } = createStadiumMatch(stadium, crowd, query.get('seed') ?? undefined);
    startTrialGame(made);
    openFixture(fixture, stadiumViewUrl(stadium.name, query.get('view') ?? 'AIR', crowd));
    render();
    return;
  }
  if (kind === 'happening') {
    openHappening();
    render();
    return;
  }
  if (kind === 'rival') {
    openRival();
    render();
    return;
  }
  if (kind === 'coach') {
    openCoach();
    render();
    return;
  }
  if (kind === 'national' || kind === 'nation') {
    openNational(kind);
    render();
    return;
  }
  // 連続写真にして確かめる（shots=枚数、from・to=秒）
  const shots = query.has('shots') ? startShots(query) : null;
  const schools = allSchools().slice().sort((a, b) => b.total - a.total);
  const start = createNewGame(schools[Number(query.get('school') ?? 20)] ?? schools[0], null, query.get('seed') ?? 'debug');
  if (query.has('date')) {
    const [year, month, day] = query.get('date')!.split('-').map(Number);
    start.season = startSeason(start.date);
    start.date = { year, month, day };
    // 夏の大会は、抽選の日に組み合わせを決めておく
    const drawn = drawDate(year, homeArea(start.school).id);
    if (month < 9 && dateKey(start.date) >= dateKey(drawn)) start.qualifier = drawQualifier({ ...start, date: drawn });
    // champ=1 … 夏の地方大会で優勝したところから（8月1日から進めると、甲子園の抽選会）
    if (query.has('champ')) winSummer(start);
  }
  tuneRoster(start);
  // 甲子園のガイドは、49の代表がそろってから出る。自校の試合を残したままにしない
  if (query.get('guide') === 'KOSHIEN') start.qualifier = undefined;
  // bench=1 … ベンチ入りの20人と背番号を決めたところから
  if (query.has('bench')) ensureBench(start);
  const film = query.get('film');
  if (film === 'RETIRE') addFilm(start, { kind: 'RETIRE', key: 'debug' });
  else if (film === 'SAND') addFilm(start, { kind: 'SAND', key: 'debug', note: { cup: 'KOSHIEN', title: '夏の甲陽園', round: '2回戦', final: false, foe: '青葉台', score: [3, 4] } });
  else if (film === 'INTERVIEW') addFilm(start, { kind: 'INTERVIEW', key: 'debug', note: sampleHero(start, false, false) });
  else if (film === 'CLOSING') addFilm(start, { kind: 'CLOSING', key: 'debug', note: { cup: 'KOSHIEN', year: start.date.year, foeId: allSchools().find((x) => x.id !== start.school.id)!.id, score: [5, 3] } });
  else if (film === 'DRAFT') {
    sampleDraft(start, query.get('pick') ?? 'LOT');
    addFilm(start, { kind: 'DRAFT', key: 'debug' });
    if (start.proDraft!.own.length) addFilm(start, { kind: 'DRAFT_PRESS', key: 'debug/PRESS' });
  } else if (!film) endFilm(start, entranceKey(start));
  // 始めた日の入部式は出ないので、見たいときだけ出す
  else start.entranceShown = false;
  if (query.has('anthem')) {
    const { anthem, wav } = await sampleAnthem(schoolName(start.school.name));
    start.anthem = anthem;
    await keepWav('trial', anthem, wav);
  }
  startTrialGame(start);
  if (query.has('tour')) pickTour(query.get('tour')!, query.get('area') ?? '');
  if (kind === 'suspend') {
    openSuspendDemo(start);
    render();
    return;
  }
  if (kind === 'video') {
    // 録画を count 本（既定2本）作って、記録室の「録画」を開く。録画は、本当のものとは別の場所
    const s = game();
    for (const h of await videoHeads()) await dropVideo(h.id);
    if (query.has('official')) setCupDay(s);
    for (let i = 0; i < Number(query.get('count') ?? 2); i++) await filmWhole();
    videosChanged();
    showRecordTab('VIDEO');
    location.hash = '#/records';
    render();
    return;
  }
  if (kind === 'screen') {
    render();
    // tut=ASK で始めの問いかけ、ALL で最初から、章の名前（YEAR など）でその章。page= でページ
    if (query.has('tut')) query.get('tut') === 'ASK' ? askTutorial() : openTutorial(query.get('tut')!, Number(query.get('page') ?? 0));
    if (query.has('guide')) {
      openGuide(query.get('guide') as GuideKind, query.get('area') ?? undefined, {
        stage: (query.get('stage') ?? undefined) as GuideStage | undefined, page: (query.get('page') ?? undefined) as GuidePage | undefined,
      });
    }
    return;
  }

  const real = kind === 'match' || kind === 'opening';
  openDebugMatch({
    stadium: stadiumByName(getAllStadiumCatalog(), query.get('name') ?? '阪神甲子園球場'),
    opening: kind === 'opening',
    hold: !real,
    crowd: query.has('crowd') ? Number(query.get('crowd')) : undefined,
    speed: (Number(query.get('speed')) || 1) as MatchSpeed,
    practice: query.has('practice'),
    first: query.has('first'),
  });
  render();
  if (real) return;

  await wait(700);
  if (kind === 'panel') {
    press('toggle-form-editor');
    press('set-dev-tab', { tab: query.get('tab') ?? 'PHYSICS_LAB' });
    return;
  }
  if (!(kind in actions)) throw new Error(`「${kind}」という場面はありません`);
  const data = Object.fromEntries([...query].filter(([k]) => !['debug', 'name', 'speed', 'crowd', 'practice', 'school', 'seed', 'shots', 'from', 'to', 'cols', 'traits', 'lead', 'sharp', 'control'].includes(k)));
  const again = document.createElement('button');
  again.textContent = '▶ もう一度';
  again.style.cssText = 'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:999;padding:8px 18px;border:1px solid #64748b;border-radius:6px;background:#0b1220e6;color:#fff;font:700 15px sans-serif;cursor:pointer';
  again.onclick = () => press(kind, data);
  document.body.append(again);
  setInterval(() => { again.style.visibility = isDebugReady() ? 'visible' : 'hidden'; }, 200);
  // 重いときは3D画面の準備が遅れる。間に合わないうちに押すと、場面が始まらない
  for (let i = 0; i < 100 && !isDebugReady(); i++) await wait(100);
  shots?.begin();
  press(kind, data);
}
