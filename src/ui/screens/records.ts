import { stadiumName } from '../../render/stadiumName';
import { gameName, isNameFlipped, realName, toggleNameFlip } from '../../core/schoolNames';
import { allSchools, areasOf, findSchool, isUnlisted, PREFECTURES, REGION_BLOCKS, schoolsOf, type SchoolEntry } from '../../core/schools';
import { POWER_LABELS, powerRank } from '../../core/schoolPower';
import { activeMonsters, schoolYearOf, seasonOf, type Term } from '../../core/opponents';
import { leagueTable } from '../../core/cupDraw';
import { autumnDates, autumnRegion, CUP_FORMATS, hostOf, jinguDates, REGION_NAMES, REGIONS, springRegion, type Region } from '../../data/cupFormats';
import { PREFECTURE_STADIUMS } from '../../render/stadium';
import { drawDay, drawSummer, isCentury, isNational, isSeasonKind, ownSeasonCup, runCup, seasonNumber, seasonTitle, springHeld, type CupRun, type SeasonKind } from '../../game/season';
import { cupPlainThrows } from '../../game/cupMonths';
import { cupNumber, currentCup, currentQualifier, homeArea, isDrawn, nationalKoshien, otherQualifier, summerAreas, summerZone } from '../../game/qualifier';
import { champion, type TournamentTeam } from '../../core/tournament';
import { playBracket, simulateTournament, tournamentRecords, type SimTournament } from '../../core/tournamentSim';
import { individualRecords, teamRecords, type PlayedMatch, type RecordEntry } from '../../game/history';
import { awaitsField, entryText, keepKoshienFields, lostSummer, type KoshienCup } from '../../game/koshien';
import { rankWins, type WinKey } from '../../game/koshienWins';
import { currentLineup } from '../../game/lineup';
import { game } from '../../game/state';
import type { RankRole } from '../../game/playerRanking';
import { seasonStrength, strengthOf, type Strength } from '../../game/strength';
import { drawNote } from '../cupFormatText';
import { bracketPageSvg, bracketPages, bracketTabs, pageOfTeam, roundName } from '../bracketView';
import { calledText, type GameResult } from '../../core/matchSim';
import { closeModal, go, modalHost, openModal, tabbed, registerActions, requestRender, schoolName, shell } from '../core';
import { playerRankHtml, rankWaitHtml } from '../playerRankView';
import { placeText, schoolById } from '../schoolPopup';
import { coachRankHtml } from '../coachRankView';
import { bindNationalRecords, nationalRecordsHtml, showFame } from '../nationalRecords';
import { esc } from '../format';
import { playedBox, simBoxRows } from '../simBox';
import { BOX_LEGEND, boxBatting, boxPitching, unpackBat, unpackPit } from '../boxScore';
import { avgText, batTable, eraText, inningsText, pitTable, type BoxPos } from '../statTable';
import { uniformMini } from '../uniformSvg';
import { videoRoomHtml } from '../videoRoom';
import { guideButton } from '../tournamentGuide';

type RecTab = 'TOURNAMENT' | 'HISTORY' | 'INDIVIDUAL' | 'TEAM' | 'CHAMPIONS' | 'KOSHIEN' | 'NATIONAL' | 'RANKING' | 'SCHOOLS' | 'VIDEO';
let tab: RecTab = 'TOURNAMENT';
/** 戦績で選んでいる試合（古い順の番号）。-1 なら最新 */
let selectedMatchNo = -1;
/** 戦力ランキングの範囲。'NATIONAL' か都道府県名 */
let rankScope = 'NATIONAL';

// 過去大会トーナメント用状態
/** 'SUMMER' = 夏の県大会、'KOSHIEN' = 夏の甲子園（どちらも全校の計算）。ほかは春季・秋季・神宮・選抜 */
let selectedTourId: TourId = 'SUMMER';
/** 自校の新しい大会が始まったら、記録室はその大会から開く */
let openedCup = '';
type TourId = 'SUMMER' | 'KOSHIEN' | SeasonKind;
const TOURS: readonly (readonly [TourId, string])[] = [
  ['SPRING', '5月 春季県大会'], ['SPRING_AREA', '5月 春季地区大会'], ['SUMMER', '7月 夏の地方大会'], ['KOSHIEN', '8月 夏の甲陽園'],
  ['AUTUMN', '9月 秋季県大会'], ['AUTUMN_AREA', '10月 秋季地区大会'], ['JINGU', '11月 明治神宮大会'], ['SENBATSU', '3月 春のセンバツ'],
];
/** 春季と秋季で見ている県と地区。'' なら自校のいる所 */
let tourPref = '';
let tourRegion = '';
/** 段階と組（`段階の番号-組の番号`）。'' なら、いちばん新しい段階の、自校のいる組 */
let tourGroup = '';
let tourArea = '';
let bkPage = 'ALL';
let bkMatch: string | null = null;

/** 回ごとの得点。us は自校の行（太字にする） */
function lineScore(rows: { name: string; line: (number | string)[]; r: number; h: number; e: number; us?: boolean }[]): string {
  return `<table class="rec-line"><thead><tr><th></th>${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => `<th>${i}</th>`).join('')}<th>計</th><th>安</th><th>失</th></tr></thead>
    <tbody>${rows.map((t) => `<tr class="${t.us ? 'us' : ''}"><th>${esc(t.name)}</th>${[...Array(9).keys()].map((i) => `<td>${t.line[i] ?? '-'}</td>`).join('')}<td class="r">${t.r}</td><td>${t.h}</td><td>${t.e}</td></tr>`).join('')}</tbody></table>`;
}

/** その大会のときの強さ（総合）。自校だけは今の部員で数える */
function cupTotal(x: SchoolEntry, term: Term, months?: number): number {
  const s = game();
  return (x.id === s.school.id ? strengthOf(s, x) : seasonStrength(s.worldSeed, x, { schoolYear: schoolYearOf(s.date), term, months })).total;
}
const summerTotal = (x: SchoolEntry): number => cupTotal(x, 'SUMMER');

const simCache = new Map<string, SimTournament>();
function simOf(areaId: string, schools: () => SchoolEntry[]): SimTournament {
  const s = game();
  const key = `${s.worldSeed}/${schoolYearOf(s.date)}/${areaId}`;
  let sim = simCache.get(key);
  if (!sim) {
    const world = {
      worldSeed: s.worldSeed,
      schoolYear: schoolYearOf(s.date),
      plainThrows: cupPlainThrows(s, { year: schoolYearOf(s.date), month: 7, day: 1 }),
      mine: { schoolId: s.school.id, roster: s.roster, starters: currentLineup() },
    };
    const list = schools();
    const seed = `summer/${key}`;
    // 地方大会は、本番と同じ方式で組み合わせを作る
    sim = areaId === 'KOSHIEN' ? simulateTournament(list, seed, world, undefined, summerTotal, false, true)
      : playBracket(drawSummer(s, areaId.split('/')[0], list, world.schoolYear, seed), list, seed, world, { mercy: true });
    simCache.set(key, sim);
  }
  return sim;
}

/** 全国の学校データに自分の高校を混ぜる。自分で作った高校も、地元の大会に出る */
function withMine(list: SchoolEntry[], areaId: string): SchoolEntry[] {
  const mine = game().school;
  if (!isUnlisted(mine.id)) return list;
  return homeArea(mine).id === areaId ? [...list, mine] : list;
}

/**
 * 地方大会。抽選会のあとは、実際の組み合わせと、今日までに終わった試合だけを見せる（real）。
 * 抽選会の前や、自校が出そびれた年の地元の大会は、全試合を計算した予想を見せる。
 */
function summerSim(areaId: string): { sim: SimTournament; real: boolean } {
  const s = game();
  const area = summerAreas(areaId.split('/')[0]).find((a) => a.id === areaId)!;
  const isHome = homeArea(s.school).id === areaId;
  const cup = isHome ? currentQualifier(s) : null;
  if (cup) return { sim: cup.sim, real: true };
  if (!isHome && isDrawn(s, area)) return { sim: otherQualifier(s, area), real: true };
  return { sim: simOf(areaId, () => withMine(area.schools, areaId)), real: false };
}

/** 自校の出ている大会（地方大会か甲子園）の、自校のいるブロックを開いておく */
export function showHomeCup(): void {
  tab = 'TOURNAMENT';
  const cup = currentCup(game());
  selectedTourId = (cup?.kind ?? 'SUMMER') as TourId;
  tourArea = homeArea(game().school).id;
  tourPref = tourRegion = tourGroup = '';
  selectTeam(game().school.id);
}

/** 大会と、その県か地区を選んで開く（確認用のページから） */
export function pickTour(id: string, area: string): void {
  if (!TOURS.some(([k]) => k === id)) return;
  tab = 'TOURNAMENT';
  selectedTourId = id as TourId;
  tourRegion = tourPref = area;
  tourGroup = '';
}

/** 夏の甲子園：49の地方大会で勝った学校どうしで戦う。抽選の日からは実際の結果、それまでは予想 */
function koshien(): { sim: SimTournament; real: boolean } {
  const real = nationalKoshien(game());
  if (real) return { sim: real, real: true };
  const sim = simOf('KOSHIEN', () => PREFECTURES.flatMap((p) => summerAreas(p.name)).map((a) => {
    const c = champion(summerSim(a.id).sim.bracket) ?? champion(simOf(a.id, () => withMine(a.schools, a.id)).bracket)!;
    return schoolOf(c);
  }));
  return { sim, real: false };
}

const schoolOf = (t: TournamentTeam): SchoolEntry => (t.id === 'custom' ? game().school : findSchool(t.id)!);

let bkSide: 'a' | 'b' = 'a';
/** GAME=この試合の成績、BEFORE=この試合を迎えるまでの大会成績 */
let bkStat: 'GAME' | 'BEFORE' = 'GAME';

/** 選んだ試合の、選手ごとの成績 */
function matchStats(sim: SimTournament, key: string, a: TournamentTeam, b: TournamentTeam): string {
  const g = sim.results.get(key)!;
  const round = Number(key.split('-')[0]);
  const [team, box] = bkSide === 'a' ? [a, g.boxA] : [b, g.boxB];
  const { roster, starters } = sim.squads.get(team.id)!;
  const man = (id: string) => roster.find((p) => p.id === id)!;
  const records = tournamentRecords(sim, bkStat === 'GAME' ? round + 1 : round);
  const tab = (on: boolean, act: string, v: string, label: string) => `<button class="${on ? 'on' : ''}" data-act="${act}" data-v="${v}">${label}</button>`;
  const tabs = `<div class="tabset bk-stat">${tab(bkSide === 'a', 'bk-side', 'a', esc(schoolName(a.name)))}${tab(bkSide === 'b', 'bk-side', 'b', esc(schoolName(b.name)))}</div>
    <div class="tabset bk-stat">${tab(bkStat === 'GAME', 'bk-stat', 'GAME', 'この試合')}${tab(bkStat === 'BEFORE', 'bk-stat', 'BEFORE', 'ここまでの大会成績')}</div>`;
  if (bkStat === 'GAME') {
    // 試合直後と同じ、回ごとの打撃成績。自校が戦った試合は戦績に残した記録、ほかは計算した試合の記録から出す
    const mine = game().school.id;
    const kept = a.id === mine || b.id === mine ? playedBox(game().history ?? [], g, a.id === mine) : null;
    const rows = kept?.map((x) => ({ bat: unpackBat(x.bat), pit: unpackPit(x.pit) }))
      ?? simBoxRows(g, [sim.squads.get(a.id)!, sim.squads.get(b.id)!], records, `${a.id}/${b.id}/${key}/${g.scoreA}-${g.scoreB}`);
    const shown = rows?.[bkSide === 'a' ? 0 : 1];
    if (shown) return `${tabs}<div class="bk-box">${boxBatting(shown.bat, Math.max(9, g.innings))}<div class="bx-gap"></div>${boxPitching(shown.pit)}</div>${BOX_LEGEND}`;
  }
  const played = box.bat.some(([id]) => records.has(id));
  const lines = new Map(box.bat);
  const pitchers = bkStat === 'GAME'
    ? box.pit.map(([id, line]) => ({ player: man(id), line }))
    : roster.flatMap((player) => (records.get(player.id)?.pit ? [{ player, line: records.get(player.id)!.pit! }] : []));
  // 実際に戦った試合は、その日のスタメンと、途中から出た選手を出す
  const fielders = bkStat === 'GAME' && box.pos
    ? box.bat.map(([id], i) => ({ player: man(id), pos: box.pos![i] as BoxPos, sub: i >= 9 }))
    : starters.map((l) => ({ player: man(l.playerId), pos: l.pos }));
  const rows = fielders.map((f) => ({ ...f, line: bkStat === 'GAME' ? lines.get(f.player.id) : records.get(f.player.id)?.bat }));
  return `${tabs}
    ${bkStat === 'BEFORE' && !played
      ? '<p class="rec-say">この大会の初戦なので、まだ成績はありません。</p>'
      : `${batTable(rows, (id) => avgText(records.get(id)?.bat))}
    ${pitTable(pitchers, (id) => eraText(records.get(id)?.pit))}${bkStat === 'GAME' ? '<p class="st-note">打率と防御率は、この試合までの大会通算です。この試合は、打席ごとの記録を残す前に行われたため、合計だけを出しています。</p>' : ''}`}`;
}

/** 春季・秋季・神宮・選抜の、いま選んでいる大会。組み合わせがまだなら run は null */
function seasonCup(kind: SeasonKind) {
  const s = game();
  const home = s.school.prefecture;
  const byRegion = kind.endsWith('AREA');
  const spring = kind.startsWith('SPRING');
  const homeRegion = spring ? springRegion(home) : autumnRegion(home);
  const regions = REGION_NAMES.filter((r) => !spring || REGIONS[r].spring);
  if (!regions.some((r) => r === tourRegion)) tourRegion = homeRegion;
  tourPref ||= home;
  const area = isNational(kind) ? '' : byRegion ? tourRegion : tourPref;
  // 自校の出ている大会は、今の部員の名簿に差しかえておく
  ownSeasonCup(s, kind);
  const run = runCup(s, kind, area);
  const groups = run?.stages.flatMap((st, i) => st.groups.map((g, k) => ({ key: `${i}-${k}`, stage: st, g }))) ?? [];
  let pick = groups.find((x) => x.key === tourGroup);
  if (!pick && groups.length) {
    const mine = groups.filter((x) => x.g.sim.bracket.slots.some((t) => t?.id === s.school.id)).at(-1);
    const main = groups.filter((x) => x.stage.id === 'MAIN');
    pick = mine ?? main[0] ?? groups[0];
  }
  tourGroup = pick?.key ?? '';
  return { run, regions, groups, pick, area, byRegion };
}

/** その大会が、まだ始まっていないときの案内 */
function notYet(kind: SeasonKind, area: string): string {
  const s = game();
  const year = schoolYearOf(s.date);
  if (kind.startsWith('SPRING') && !springHeld(s, year)) return '春季大会は、次の年度の5月から行われます。';
  const d = drawDay(kind, year, area);
  const host = kind.endsWith('AREA') ? hostOf(area as Region, year, kind.startsWith('SPRING')) : '';
  return `${host && host !== area && !host.startsWith(area) ? `今年の開催県は${host}です。` : ''}${TOURS.find(([k]) => k === kind)![1].replace(/^\d+月 /, '')}の組み合わせは、${d.month}月${d.day}日に決まります。`;
}

/** 地区大会と神宮大会の、開催県・会場・日程・出場枠・その先の大会 */
function areaFacts(kind: SeasonKind, area: string, run: CupRun | null): string {
  if (kind !== 'AUTUMN_AREA' && kind !== 'JINGU') return '';
  const year = run?.year ?? schoolYearOf(game().date);
  const md = (d: { month: number; day: number }) => `${d.month}/${d.day}`;
  const days = run?.plan.find((p) => p.id === 'MAIN')?.dates ?? (kind === 'JINGU' ? jinguDates(year) : autumnDates(area as Region, year)).days;
  const row = (k: string, v: string) => `<span><b>${k}</b>${v}</span>`;
  const when = row('日程', `${md(days[0])}〜${md(days.at(-1)!)}`);
  if (kind === 'JINGU') return `<p class="bk-facts">${row('会場', esc(stadiumName('明治神宮野球場')))}${when}${row('出場', '10地区の優勝校')}${row('センバツ', '優勝した地区の出場枠が1つ増える')}</p>`;
  const region = area as Region;
  const host = run?.host ?? hostOf(region, year);
  const { prefs, senbatsu, autumn: [each, more] } = REGIONS[region];
  const venue = PREFECTURE_STADIUMS[host];
  const entry = region === '北海道' ? '支部予選を勝った20校' : region === '東京' ? '一次予選を勝った64校'
    : region === '近畿' ? '大阪・兵庫は3校、ほかは2校と、3位どうしの決定戦の勝者2校'
    : `各県${each}校${more > each ? `、開催県の${host.replace(/[都府県]$/, '')}は${more}校` : ''}`;
  return `<p class="bk-facts">${prefs.length > 1 ? row('開催', host) : ''}${venue ? row('会場', esc([...new Set([venue.main, venue.sub].map(stadiumName))].join('・'))) : ''}${when}${row('出場', entry)}${row('センバツ', region === '東京' || region === '関東' ? `${senbatsu}校（関東と東京を比べて、もう1校）` : `上位${senbatsu}校が目安`)}</p>`;
}

/** 春季・秋季・神宮・選抜の表 */
function tabSeasonCup(kind: SeasonKind): string {
  const mine = game().school;
  const { run, regions, groups, pick, area, byRegion } = seasonCup(kind);
  const where = isNational(kind) ? '' : byRegion
    ? `<select aria-label="地区" data-rec="region">${regions.map((r) => `<option value="${r}" ${r === area ? 'selected' : ''}>${r}</option>`).join('')}</select>`
    : `<select aria-label="都道府県" data-rec="pref">${REGION_BLOCKS.map((bl) => `<optgroup label="${bl}">${PREFECTURES.filter((p) => p.block === bl).map((p) => `<option value="${p.name}" ${p.name === area ? 'selected' : ''}>${p.name}</option>`).join('')}</optgroup>`).join('')}</select>`;
  if (!run || !pick) return `<div class="bd-panel rec-big"><div class="bk-bar">${tourSelect()}${where}${guideButton(kind, area, '📖 ガイド')}</div><p class="rec-say">${notYet(kind, area)}</p>${areaFacts(kind, area, null)}</div>`;
  const { sim } = pick.g;
  const b = sim.bracket;
  const teams = b.slots.filter((t): t is TournamentTeam => !!t);
  const hasMine = teams.some((t) => t.id === mine.id);
  const pages = bracketPages(b);
  if (!pages.some((p) => p.key === bkPage)) bkPage = 'ALL';
  const stages = run.stages.map((st) => `<optgroup label="${st.label}">${groups.filter((x) => x.stage === st).map((x) => `<option value="${x.key}" ${x === pick ? 'selected' : ''}>${st.label}${x.g.label ? ` ${x.g.label}` : ''}${x.g.sim.bracket.slots.some((t) => t?.id === mine.id) ? '（自校）' : ''}</option>`).join('')}</optgroup>`).join('');
  const width = Math.min(1180, window.innerWidth - (pages.length > 1 ? 112 : 56));
  const pref = (t: TournamentTeam) => schoolOf(t).prefecture.replace(/[都府県]$/, '');
  const century = kind === 'SENBATSU' ? game().season?.senbatsu?.ids ?? [] : [];
  const no = seasonNumber(kind, run.year);
  return `<div class="bd-panel rec-big">
    <div class="bk-bar">${tourSelect()}${where}
      ${groups.length > 1 ? `<select aria-label="段階と組" data-rec="group">${stages}</select>` : ''}
      <select aria-label="学校を探す" data-rec="team"><option value="">🔍 学校を探す</option>${findable(run).map(({ t, n }) => `<option value="${t.id}">${esc(n)}</option>`).join('')}</select>
      ${findable(run).some((x) => x.t.id === mine.id) ? '<button class="btn gold" data-act="bk-mine">自校の組へ</button>' : ''}${guideButton(kind, area, '📖 ガイド')}</div>
    ${areaFacts(kind, area, run)}<div class="bk-main">${b.league ? '' : bracketTabs(b, bkPage, hasMine ? mine.id : null)}
      <div class="rec-scroll">${b.league ? leagueHtml(sim, CUP_FORMATS[area]?.autumn.take) : bracketPageSvg({ bracket: b, results: sim.results, pageKey: bkPage, mineId: mine.id, activeKey: bkMatch, label: (t) => schoolName(t.name), sub: byRegion || isNational(kind) ? (t) => (isCentury(century, t.id) ? '21世紀枠' : `${kind === 'JINGU' ? autumnRegion(schoolOf(t).prefecture) : pref(t)}${run.places?.has(t.id) ? `${run.places.get(t.id)}位` : ''}`) : undefined, prize: prizeOf(kind, pick.stage.id), stage: stageName(pick.stage), width, height: window.innerHeight - 250 })}
        <p class="bk-note">${no ? `第${no}回 ` : ''}${esc(seasonTitle(kind, area))}${pick.stage.label && groups.length > 1 ? ` ${pick.stage.label}` : ''}（${sim.played ? (b.league ? `${sim.played}日目まで終了` : `${roundName(b, sim.played - 1, false, stageName(pick.stage))}まで終了`) : 'これから開幕'}）。スコアを押すと、その試合の詳しい結果が出ます。</p></div></div>
  </div>`;
}
/** 表で使う回の呼び名。県大会などの本戦では、ふつうの呼び名のまま */
const stageName = (s: { id: string; label: string }): string | undefined => (s.id === 'MAIN' ? undefined : s.id === 'PRE' ? 'PRE' : s.label);
const prizeOf = (kind: SeasonKind, stage: string): string => (stage === 'PRE' ? '予選突破' : stage === 'REV' ? '県大会へ' : stage === 'THIRD' ? '3位' : stage === 'DECIDER' ? '出場決定' : kind === 'AUTUMN_AREA' ? '神宮大会へ' : kind === 'SENBATSU' ? '全国制覇' : '優勝');

/** その大会に出ている学校すべて（名前の順） */
function findable(run: CupRun): { t: TournamentTeam; n: string }[] {
  const all = new Map(run.stages.flatMap((s) => s.groups.flatMap((g) => g.sim.bracket.slots.flatMap((t) => (t ? [[t.id, t] as const] : [])))));
  return [...all.values()].map((t) => ({ t, n: schoolName(t.name) })).sort((x, y) => x.n.localeCompare(y.n, 'ja'));
}

/** リーグ戦の順位表と、試合の一覧 */
function leagueHtml(sim: SimTournament, take = 2): string {
  const mine = game().school.id;
  const name = (t: TournamentTeam) => esc(schoolName(t.name));
  return `<table class="tbl lg-table"><thead><tr><th>順位</th><th>高校</th><th>勝</th><th>敗</th><th>得点</th><th>失点</th></tr></thead><tbody>${leagueTable(sim).map((r, i) => `<tr class="${r.team.id === mine ? 'sel' : ''}"><td><b>${i + 1}</b></td><td class="nm"><b>${name(r.team)}</b>${i < take && sim.results.size ? '<span class="lg-in">通過圏</span>' : ''}</td><td>${r.win}</td><td>${r.loss}</td><td>${r.scored}</td><td>${r.lost}</td></tr>`).join('')}</tbody></table>
    <div class="lg-games">${sim.bracket.matches.map((round, i) => `<b>第${i + 1}戦</b>${round.map((m) => {
      const key = `${m.round}-${m.index}`;
      const g = sim.results.get(key);
      return `<button class="btn" ${g ? `data-act="bk-match" data-key="${key}"` : 'disabled'}>${name(m.a!)} ${g ? `<i>${g.scoreA}-${g.scoreB}</i>` : '対'} ${name(m.b!)}</button>`;
    }).join('')}`).join('')}</div>`;
}

const tourSelect = (): string => `<select aria-label="大会" data-rec="tour" class="bk-tour">${TOURS.map(([k, l]) => `<option value="${k}" ${k === selectedTourId ? 'selected' : ''}>${l}</option>`).join('')}</select>`;

/** いま選んでいる大会 */
function pickedCup() {
  const mine = game().school;
  const national = selectedTourId === 'KOSHIEN';
  const areas = PREFECTURES.flatMap((p) => summerAreas(p.name).map((a) => ({ ...a, block: p.block })));
  if (!areas.some((a) => a.id === tourArea)) tourArea = (areas.find((a) => a.id === mine.prefecture || a.id === `${mine.prefecture}/${mine.district}`) ?? areas[0]).id;
  return { national, areas, ...(national ? koshien() : summerSim(tourArea)) };
}

const areaSelect = (areas: ReturnType<typeof pickedCup>['areas']): string => `<select aria-label="地方大会" data-rec="area">${REGION_BLOCKS.map((bl) => `<optgroup label="${bl}">${areas.filter((a) => a.block === bl).map((a) => `<option value="${a.id}" ${a.id === tourArea ? 'selected' : ''}>${esc(a.label)}（${withMine(a.schools, a.id).length}校）</option>`).join('')}</optgroup>`).join('')}</select>`;

/** 全校が出る大会。上の1段で大会や学校を選び、残りの画面いっぱいにトーナメント表を出す */
function tabBigTournament(): string {
  if (isSeasonKind(selectedTourId)) return tabSeasonCup(selectedTourId);
  const mine = game().school;
  const { national, areas, sim, real } = pickedCup();
  const b = sim.bracket;
  const year = schoolYearOf(game().date);
  const lost = national || !real ? null : lostSummer(game(), areas.find((a) => a.id === tourArea)!.schools, year, b);
  if (lost) {
    return `<div class="bd-panel rec-big"><div class="bk-bar">${tourSelect()}${areaSelect(areas)}</div>
      <div class="rec-scroll"><p class="bk-note">第${cupNumber(year)}回大会の優勝は、<b>${esc(schoolName(findSchool(lost)!.name))}</b>です。<br>試合の計算のしかたが今と違う、前の版で行った大会なので、トーナメント表と試合の記録は残っていません。</p></div></div>`;
  }
  const teams = b.slots.filter((t): t is TournamentTeam => !!t);
  const hasMine = teams.some((t) => t.id === mine.id);
  const pages = bracketPages(b);
  if (!pages.some((p) => p.key === bkPage)) bkPage = 'ALL';
  // 左右の余白と、ブロックのボタンの分を除いた幅
  const width = Math.min(1180, window.innerWidth - (pages.length > 1 ? 112 : 56));
  return `<div class="bd-panel rec-big">
    <div class="bk-bar">${tourSelect()}
      ${national ? '' : areaSelect(areas)}
      <select aria-label="学校を探す" data-rec="team"><option value="">🔍 学校を探す（${teams.length}校）</option>${teams.map((t) => ({ t, n: schoolName(t.name) })).sort((x, y) => x.n.localeCompare(y.n, 'ja')).map(({ t, n }) => `<option value="${t.id}">${esc(n)}</option>`).join('')}</select>
      ${hasMine ? '<button class="btn gold" data-act="bk-mine">自校の山へ</button>' : ''}${guideButton(selectedTourId, national ? '' : tourArea, '📖 ガイド')}</div>
    <div class="bk-main">${bracketTabs(b, bkPage, hasMine ? mine.id : null)}
      <div class="rec-scroll">${bracketPageSvg({ bracket: b, results: sim.results, pageKey: bkPage, mineId: mine.id, activeKey: bkMatch, label: (t) => schoolName(t.name), sub: national ? (t) => schoolOf(t).prefecture.replace(/[都府県]$/, '') : b.zoned ? (t) => summerZone(schoolOf(t)) : undefined, prize: national ? '全国制覇' : '甲陽園出場', width, height: window.innerHeight - 250 })}
        <p class="bk-note">${real
          ? `第${cupNumber(schoolYearOf(game().date))}回大会の結果です（${sim.played ? `${roundName(b, sim.played - 1)}まで終了` : 'これから開幕'}）。`
          : '今の各校の選手で、全試合を1打席ずつ行った予想です。'}${drawNote(b, sim.played)}スコアを押すと、その試合の詳しい結果が出ます。</p></div></div>
  </div>`;
}

/** スコアを押したときに出す、その試合の詳しい結果 */
function openMatchModal(): void {
  const season = isSeasonKind(selectedTourId) ? seasonCup(selectedTourId).pick : null;
  const { national, sim } = season ? { national: isNational(selectedTourId) || selectedTourId.endsWith('AREA'), sim: season.g.sim } : pickedCup();
  const term = isSeasonKind(selectedTourId) && !selectedTourId.startsWith('SPRING') ? 'AUTUMN' : 'SUMMER';
  const g = bkMatch ? sim.results.get(bkMatch) : undefined;
  if (!bkMatch || !g) return;
  const [r, i] = bkMatch.split('-').map(Number);
  const m = sim.bracket.matches[r][i];
  if (!m.a || !m.b) return;
  const mineId = game().school.id;
  const side = (t: TournamentTeam) => {
    const s = schoolOf(t);
    return `<div class="bk-side ${m.winner?.id === t.id ? 'win' : ''}">${uniformMini(s.uniform, 46)}<b>${esc(schoolName(s.name))}</b><span>${national ? `${esc(s.prefecture)}<br>` : ''}${powerRank(cupTotal(s, term, sim.months))}ランク・総合${cupTotal(s, term, sim.months)}</span></div>`;
  };
  const cell = (v: number) => (v < 0 ? 'X' : v);
  const called = calledText(g.innings);
  const scroll = modalHost().querySelector('.bk-modal')?.scrollTop ?? 0;
  openModal(`<div class="modal-back" data-act="close-modal-bg"><div class="modal bk-modal">
    <div class="modal-head"><h2>${sim.bracket.league ? `第${r + 1}戦` : roundName(sim.bracket, r, false, season ? stageName(season.stage) : undefined)}${called ? `（${called}）` : ''}</h2><button class="x" data-act="close-modal">✕ 閉じる</button></div>
    <div class="modal-pane rec-detail">
      <div class="bk-vs">${side(m.a)}<strong>${g.scoreA} - ${g.scoreB}</strong>${side(m.b)}</div>
      ${bigLine(battingOrder(g, [schoolName(m.a.name), g.lineScoreA.map(cell), g.scoreA, g.hitsA, g.errorsA, m.a.id === mineId], [schoolName(m.b.name), g.lineScoreB.map(cell), g.scoreB, g.hitsB, g.errorsB, m.b.id === mineId]))}
      ${matchStats(sim, bkMatch, m.a, m.b)}
    </div></div></div>`);
  modalHost().querySelector('.bk-modal')!.scrollTop = scroll;
}

type LineRow = [string, (number | string)[], number, number, number, boolean];
/** 先攻を上にする */
const battingOrder = (g: GameResult, a: LineRow, b: LineRow): LineRow[] => (g.aBatsLast ? [b, a] : [a, b]);

/** 延長まで入る得点表 */
function bigLine(rows: LineRow[]): string {
  const n = Math.max(9, rows[0][1].length);
  const from = n > 10 ? n - 9 : 0; // 長い延長は、終わりの回を出す
  const cols = Array.from({ length: Math.min(n, 10) }, (_, i) => i + from);
  return `<table class="rec-line"><thead><tr><th></th>${cols.map((i) => `<th>${i + 1}</th>`).join('')}<th>計</th><th>安</th><th>失</th></tr></thead><tbody>${rows
    .map(([name, line, run, h, e, us]) => `<tr class="${us ? 'us' : ''}"><th>${esc(name)}</th>${cols.map((i) => `<td>${line[i] ?? ''}</td>`).join('')}<td class="r">${run}</td><td>${h}</td><td>${e}</td></tr>`).join('')}</tbody></table>`;
}

type HistoryScope = 'ALL' | 'OFFICIAL' | 'PRACTICE';
let historyScope: HistoryScope = 'ALL';

function tabHistory(): string {
  const all = game().history ?? [];
  const list = all.map((m, no) => ({ m, no })).filter(({ m }) => historyScope === 'ALL' || (m.level === 'PRACTICE') === (historyScope === 'PRACTICE')).reverse();
  const won = (m: PlayedMatch) => m.me.runs > m.foe.runs;
  const picked = list.find((x) => x.no === selectedMatchNo) ?? list[0];
  const scopes: [HistoryScope, string][] = [['ALL', 'すべて'], ['OFFICIAL', '公式戦'], ['PRACTICE', '練習試合']];
  const wins = list.filter(({ m }) => won(m)).length;
  return `<div class="board rec-hist">
    <div class="bd-panel"><div class="tabset">${scopes.map(([k, l]) => `<button class="${historyScope === k ? 'on' : ''}" data-act="rec-hist-scope" data-v="${k}">${l}</button>`).join('')}</div>
      <div class="bd-head">${list.length}試合 ${wins}勝${list.length - wins}敗</div>
      <div class="rec-games pane-scroll">${list.map((x) => `
      <button class="rec-game ${won(x.m) ? 'win' : 'lose'} ${x === picked ? 'on' : ''}" data-act="rec-pick-match" data-no="${x.no}">
        <span class="rg-res">${won(x.m) ? '○' : '●'}</span><span class="rg-mid"><b>${x.m.me.runs}-${x.m.foe.runs}　${esc(x.m.foe.name)}</b><span>${esc(x.m.title)}</span></span><span class="rg-date">${x.m.date.slice(5).replace('-', '/')}</span>
      </button>`).join('') || '<p class="rec-say">まだ試合をしていません。試合が終わると、ここに残ります。</p>'}</div></div>
    ${picked ? playedDetail(picked.m, won(picked.m)) : ''}
  </div>`;
}

/** 試合直後の成績表と同じ、打席ごとの記録 */
function openPlayedBox(m: PlayedMatch): void {
  if (!m.box) return;
  const { me, foe } = m.box;
  const innings = Math.max(9, m.me.line.length, m.foe.line.length);
  const pane = (label: string, side: typeof me, key: string) => ({ key, label, html: `<div class="pane-scroll">${boxBatting(unpackBat(side.bat), innings)}<div class="bx-gap"></div>${boxPitching(unpackPit(side.pit))}${BOX_LEGEND}</div>` });
  openModal(`<div class="modal-back" data-act="close-modal-bg"><div class="modal pb-modal">
    <div class="modal-head"><h2>${esc(m.title)}　${esc(m.me.name)} ${m.me.runs} - ${m.foe.runs} ${esc(m.foe.name)}</h2><button class="x" data-act="close-modal">✕</button></div>
    ${tabbed('played-box', [pane(esc(m.me.name), me, 'me'), pane(esc(m.foe.name), foe, 'foe')])}</div></div>`);
}

function playedDetail(m: PlayedMatch, won: boolean): string {
  const rows = [{ ...m.me, us: true }, { ...m.foe, us: false }].map((t) => ({ name: t.name, line: t.line.map((r) => (r < 0 ? 'X' : r)), r: t.runs, h: t.hits, e: t.errors, us: t.us }));
  const called = calledText(m.foe.line.length > m.me.line.length ? m.foe.line.length : m.me.line.length);
  const bat = m.bat.filter((b) => b[4] || b[7]).sort((a, b) => b[7] - a[7] || b[4] - a[4]).slice(0, 5);
  return `<div class="bd-panel"><div class="bd-head">${esc(m.title)}${called ? `　${called}` : ''}</div><div class="rec-detail pane-scroll">
      <div class="rec-card ${won ? 'win' : 'lose'}"><span>${m.date.replaceAll('-', '/')}・${esc(stadiumName(m.stadium))}</span><b>${esc(m.me.name)} <i>${m.me.runs}</i> - <i>${m.foe.runs}</i> ${esc(m.foe.name)}　${won ? '勝ち' : '負け'}</b></div>
      ${lineScore(m.first ? rows : rows.reverse())}
      ${m.box ? '<button class="btn primary pb-open" data-act="rec-open-box">📋 打席ごとの記録を見る（両校）</button>' : ''}
      <dl class="rec-dl">${m.pit.map((p) => `<dt>${p[8] ? '勝ち' : p[9] ? '負け' : '投手'}</dt><dd><b>${esc(p[1])}</b> ${inningsText(p[2])}回 安打${p[3]} 三振${p[5]} 失点${p[6]}${p[10] ? ` 最速${p[10]}km/h` : ''}</dd>`).join('')}
        ${bat.map((b) => `<dt>打者</dt><dd><b>${esc(b[1])}</b> ${b[3]}打数${b[4]}安打${b[6] ? ` 本塁打${b[6]}` : ''}${b[7] ? ` 打点${b[7]}` : ''}</dd>`).join('')}
        ${m.best.map((t) => `<dt>場面</dt><dd>${esc(t)}</dd>`).join('')}</dl>
    </div></div>`;
}

const trophyCards = (cards: RecordEntry[], mark: string): string => `<div class="rec-cards">${cards
  .map((c) => `<div class="rec-tro"><span class="rt-t">${mark} ${c.title}</span><span class="rt-v">${c.value === null ? '<b>—</b>' : `<b>${c.value}</b>${c.unit}`}</span><span class="rt-w">${esc(c.by)}</span></div>`)
  .join('')}</div>`;

const tabIndividual = (): string => trophyCards(individualRecords(game().history ?? []), '🏅');
const tabTeam = (): string => trophyCards(teamRecords(game().history ?? []), '🏆');

function tabChampions(): string {
  const list = [...(game().champions ?? [])].reverse();
  if (!list.length) return '<p class="rec-say">夏の甲陽園・明治神宮大会・春のセンバツが終わると、優勝校がここに残ります。</p>';
  const from = (name: string, pref: string) => `${esc(schoolName(name))}（${esc(pref)}）`;
  return `<div class="rec-champs pane-scroll">${list.map((c) => `<div class="rec-ch ${c.cup === 'SENBATSU' ? 'spring' : 'summer'}"><span class="rc-t">${c.cup === 'JINGU' ? `第${seasonNumber('JINGU', c.year)}回 明治神宮大会` : c.cup === 'SENBATSU' ? `第${seasonNumber('SENBATSU', c.year - 1)}回 春のセンバツ` : `第${cupNumber(c.year)}回 夏の選手権`}</span><span class="rc-w">${c.mine ? '👑' : '🏆'} <b>${from(c.winner, c.winnerFrom)}</b></span><span class="rc-s">${c.score}</span><span class="rc-r">${c.year}年　準優勝 ${from(c.runnerUp, c.runnerUpFrom)}</span></div>`).join('')}</div>`;
}

type Row = SchoolEntry & { now: Strength };
let rankKey: 'total' | keyof SchoolEntry['powers'] = 'total';

/** ランキングで見ているもの。高校・投手・打者・甲子園の勝利数 */
let rankOf: 'SCHOOL' | 'WINS' | 'COACH' | RankRole = 'SCHOOL';
/** 確認用のページから、監督のランキングを開く */
export function showCoachRanking(): void { rankOf = 'COACH'; }
let winKey: WinKey = 'total';
/** 勝利数を、学校ごとではなく都道府県ごとに見ているか */
let winByPref = false;
function tabRanking(): string {
  const byPref = rankOf === 'WINS' && winByPref;
  const national = !byPref && rankScope === 'NATIONAL';
  const home = game().school.prefecture;
  const button = (act: string, on: boolean, v: string, label: string) => `<button class="${on ? 'on' : ''}" aria-pressed="${on}" data-act="${act}" data-v="${v}">${label}</button>`;
  const { own, body } = rankOf === 'SCHOOL' ? schoolRanking() : rankOf === 'WINS' ? winRanking() : rankOf === 'COACH' ? coachRankHtml(national ? null : rankScope) : playerRankHtml(rankOf, national ? null : rankScope);
  const prefs = `<select aria-label="都道府県のランキング" data-rec="rank" class="${national || byPref ? '' : 'on'}"><option value="NATIONAL" ${national || byPref ? 'selected' : ''}>都道府県を選ぶ</option>${REGION_BLOCKS.map((bl) => `<optgroup label="${bl}">${PREFECTURES.filter((p) => p.block === bl)
    .map((p) => `<option value="${p.name}" ${!byPref && p.name === rankScope ? 'selected' : ''}>${p.name}（${schoolsOf(p.name).length}校）</option>`).join('')}</optgroup>`).join('')}</select>`;
  return `<div class="rec-rank pr">
    <div class="rec-rankbar"><div class="tabset pr-of">${([['SCHOOL', '高校'], ['P', '投手'], ['F', '打者'], ['WINS', '勝利数'], ['COACH', '監督']] as const).map(([k, l]) => button('rec-rank-of', rankOf === k, k, l)).join('')}</div>
      <div class="tabset pr-scope ${rankOf === 'WINS' ? 'three' : ''}">${button('rec-rank-scope', national, 'NATIONAL', '全国')}${button('rec-rank-scope', !byPref && rankScope === home, home, '自県')}${rankOf === 'WINS' ? button('rec-rank-scope', byPref, 'BY_PREF', '県別') : ''}</div>${prefs}${own ? `<span class="pr-own">${own}</span>` : ''}<button class="btn flip ${isNameFlipped() ? 'on' : ''}" data-act="name-flip" title="校名を反転" aria-label="校名を反転">⇄ 校名</button></div>
    ${body}
  </div>`;
}

/** 甲子園の勝利数。このゲームを始めてからの大会だけを数える */
function winRanking(): { own: string; body: string } {
  const s = game();
  const cups = s.koshienWins ?? [];
  const count = (cup: KoshienCup) => cups.filter((c) => c.cup === cup).length;
  if (!cups.length) return { own: '', body: `<p class="rec-say">まだ終わった大会がありません。夏の甲陽園と春のセンバツが終わるたびに、勝利数がここに増えます。${s.startYear}年の夏が第1回大会です。</p>` };
  const rows = winByPref
    ? rankWins(cups, winKey, (id) => schoolById(id)?.prefecture, PREFECTURES.map((p) => p.name))
    : rankWins(cups, winKey, (id) => {
      const x = schoolById(id);
      return x && (rankScope === 'NATIONAL' || x.prefecture === rankScope) ? id : undefined;
    });
  const mineId = winByPref ? s.school.prefecture : s.school.id;
  const mine = rows.find((r) => r.id === mineId);
  const nameCell = (id: string) => {
    if (winByPref) return `<b>${esc(id)}</b>`;
    const x = schoolById(id)!;
    return `${uniformMini(x.uniform, 40)}<button data-act="open-school" data-id="${esc(id)}">${esc(schoolName(x.name))}</button><span>${esc(x.prefecture.replace(/[都府県]$/, ''))}</span>`;
  };
  const cell = (n: number, key: WinKey) => `<td class="wn ${winKey === key ? 'key' : ''}">${n}</td>`;
  const head = (k: WinKey, label: string) => `<th><button class="${winKey === k ? 'on' : ''}" data-act="rec-win-key" data-v="${k}">${label}${winKey === k ? '▼' : ''}</button></th>`;
  const row = (r: (typeof rows)[number]) => `<tr class="${r.id === mineId ? 'sel' : ''}"><td><b>${r.rank}</b></td><td class="nm">${nameCell(r.id)}</td>${cell(r.summer, 'summer')}${cell(r.spring, 'spring')}${cell(r.total, 'total')}</tr>`;
  const shown = rows.slice(0, 100);
  return {
    own: winByPref ? (mine ? `自県 <b>${mine.rank}位</b>` : '') : mine ? `自校 <b>${mine.rank}位</b>` : '自校 0勝',
    body: `<div class="pane-scroll rec-ranklist rec-wins"><table class="tbl"><thead><tr><th>順位</th><th>${winByPref ? '都道府県' : '高校'}</th>${head('summer', '夏の勝利')}${head('spring', '春の勝利')}${head('total', '合計勝利')}</tr></thead>
      <tbody>${shown.map(row).join('')}${mine && !shown.includes(mine) ? row(mine) : ''}</tbody></table>${rows.length ? '' : '<p class="rec-say">この都道府県の高校は、まだ甲陽園で勝っていません。</p>'}<p class="pr-foot">甲陽園での勝利数です。このゲームを始めてからの大会（夏${count('SUMMER')}回・春${count('SPRING')}回）を数えています。</p></div>`,
  };
}

function schoolRanking(): { own: string; body: string } {
  // 県の順位にも全国の順位を添えるので、いつも全国を計算する
  const wait = rankWaitHtml(null);
  if (wait) return { own: '', body: wait };
  const s = game();
  const national = rankScope === 'NATIONAL';
  // 今いる部員の平均で比べる。部員は毎年入れかわるので、順位も変わる
  const v = ({ now }: Row) => (rankKey === 'total' ? now.total : now.powers[rankKey]);
  const everyone = (isUnlisted(s.school.id) ? [...allSchools(), s.school] : allSchools())
    .map((x): Row => ({ ...x, now: strengthOf(s, x) }))
    .sort((a, b) => v(b) - v(a) || b.now.total - a.now.total || b.steadiness - a.steadiness);
  const season = seasonOf(s.date);
  const monsters = activeMonsters(s.worldSeed, season);
  const remark = (x: Row) => {
    const m = monsters.get(x.id);
    return m ? `<b class="rk-monster">🔥怪物${m.kind === 'PITCHER' ? '投手' : '打者'}（${m.grade}年）</b>` : '';
  };
  const natlRank = new Map(everyone.map((x, i) => [x.id, i + 1]));
  const ranked = national ? everyone : everyone.filter((x) => x.prefecture === rankScope);
  const mine = ranked.findIndex((x) => x.id === s.school.id);
  const val = (n: number, key: string) => `<td class="${n >= 17 ? 'hi' : ''} ${rankKey === key ? 'key' : ''}">${n}</td>`;
  const row = (x: Row, i: number) => `<tr class="${i === mine ? 'sel' : ''}"><td><b>${i + 1}</b></td><td class="nm">${uniformMini(x.uniform, 40)}<button data-act="open-school" data-id="${esc(x.id)}">${esc(schoolName(x.name))}</button><span>${national ? esc(x.prefecture.replace(/[都府県]$/, '')) : `全国${natlRank.get(x.id)}位`}</span>${remark(x)}</td><td class="${rankKey === 'total' ? 'key' : ''}"><b class="rk rk-${x.now.rank}">${x.now.rank}</b>${x.now.total}</td>${POWER_LABELS.map(([k]) => val(x.now.powers[k], k)).join('')}</tr>`;
  const head = (k: typeof rankKey, label: string) => `<th><button class="${rankKey === k ? 'on' : ''}" data-act="rec-rank-key" data-v="${k}">${label}${rankKey === k ? '▼' : ''}</button></th>`;
  return {
    own: mine >= 0 ? `自校 <b>${mine + 1}位</b>` : '',
    body: `<div class="pane-scroll rec-ranklist"><table class="tbl"><thead><tr><th>順位</th><th>高校</th>${head('total', '総合')}${POWER_LABELS.map(([k, l]) => head(k, l)).join('')}</tr></thead>
      <tbody>${(national ? ranked.slice(0, 100) : ranked).map(row).join('')}${national && mine >= 100 ? row(ranked[mine], mine) : ''}</tbody></table></div>`,
  };
}

/** 甲子園の出場校で見ている大会（「SUMMER/2026」）。'' なら、いちばん新しい大会 */
let fieldKey = '';
function tabKoshien(): string {
  const s = game();
  // 前のバージョンのセーブを開いたすぐあとは、今年の分がまだ残っていない
  if (awaitsField(s)) {
    // 全国の地方大会を計算するので、数秒かかる。先に知らせを出す
    setTimeout(() => {
      if (awaitsField(s)) keepKoshienFields(s);
      requestRender();
    }, 60);
    return '<p class="rec-say">全国の出場校を集計しています…</p>';
  }
  const fields = [...(s.koshienFields ?? [])].sort((a, b) => b.year - a.year || (a.cup === 'SUMMER' ? -1 : 1));
  if (!fields.length) return '<p class="rec-say">夏の甲陽園の出場校は8月の抽選会、春のセンバツの出場校は1月の選考委員会のあとに、ここに出ます。出場回数は、このゲームを始めてから数えます。</p>';
  const now = fields.find((f) => `${f.cup}/${f.year}` === fieldKey) ?? fields[0];
  const label = (cup: KoshienCup, year: number) => (cup === 'SUMMER' ? `${year}年 夏（第${cupNumber(year)}回）` : `${year}年 春（第${seasonNumber('SENBATSU', year - 1)}回）`);
  const cup = s.champions?.find((c) => c.year === now.year && (now.cup === 'SUMMER' ? !c.cup : c.cup === 'SENBATSU'));
  const order = new Map(PREFECTURES.map((p, i) => [p.name, i]));
  // 北海道と東京は、夏は2校出るので、北海道・北北海道のように分ける
  const from = (x: SchoolEntry) => (now.cup === 'SUMMER' && ['北海道', '東京都'].includes(x.prefecture) ? x.district : x.prefecture.replace(/[都府県]$/, ''));
  const cells = now.ids.flatMap((id) => schoolById(id) ?? []).sort((a, b) => order.get(a.prefecture)! - order.get(b.prefecture)! || a.district.localeCompare(b.district, 'ja')).map((x) => {
    const mark = cup && cup.winner === x.name && cup.winnerFrom === x.prefecture ? '🏆' : cup && cup.runnerUp === x.name && cup.runnerUpFrom === x.prefecture ? '🥈' : '';
    return `<button class="kf-row ${x.id === s.school.id ? 'mine' : ''}" data-act="open-school" data-id="${esc(x.id)}"><i>${esc(from(x))}</i>${uniformMini(x.uniform, 34)}<span><b>${mark}${esc(schoolName(x.name))}</b><small>${entryText(fields, now.cup, now.year, x.id)}${now.cup === 'SPRING' && isCentury(now.ids, x.id) ? '・21世紀枠' : ''}</small></span></button>`;
  });
  return `<div class="rec-rank"><div class="rec-rankbar"><select aria-label="大会" data-rec="field" class="on">${fields.map((f) => `<option value="${f.cup}/${f.year}" ${f === now ? 'selected' : ''}>${label(f.cup, f.year)}</option>`).join('')}</select><span>出場 <b>${cells.length}</b>校　回数は、このゲームを始めてからの分</span></div>
    <div class="kf-grid pane-scroll">${cells.join('')}</div></div>`;
}

/** 全国の高校で見ている範囲 */
const find = { pref: '', area: '', kind: 'ALL' as 'ALL' | 'PUBLIC' | 'PRIVATE', query: '' };
const FIND_MAX = 150;
function schoolCells(): string {
  const s = game();
  const q = find.query.trim();
  const pool = find.pref === 'NATIONAL' ? allSchools() : schoolsOf(find.pref);
  const own = isUnlisted(s.school.id) && (find.pref === 'NATIONAL' || find.pref === s.school.prefecture) ? [s.school] : [];
  const hit = [...own, ...pool].filter((x) => (!find.area || x.area === find.area) && (find.kind === 'ALL' || x.isPublic === (find.kind === 'PUBLIC'))
    && (!q || x.name.includes(q) || realName(x.name).includes(q) || x.name === gameName(q)));
  const list = hit.map((x) => ({ x, now: strengthOf(s, x) })).sort((a, b) => b.now.total - a.now.total || a.x.name.localeCompare(b.x.name, 'ja'));
  if (!list.length) return '<div class="bd-none">当てはまる学校がありません</div>';
  return list.slice(0, FIND_MAX).map(({ x, now }) => `<button class="kf-row ${x.id === s.school.id ? 'mine' : ''}" data-act="open-school" data-id="${esc(x.id)}"><span class="rk rk-${now.rank}">${now.rank}</span>${uniformMini(x.uniform, 34)}<span><b>${esc(schoolName(x.name))}</b><small>${esc(find.pref === 'NATIONAL' ? placeText(x) : [x.area, x.isPublic ? '公立' : '私立'].filter(Boolean).join('・'))}・総合${now.total}</small></span></button>`).join('')
    + (list.length > FIND_MAX ? `<p class="rec-say">強い順に${FIND_MAX}校を出しています（全部で${list.length}校）。県や校名でしぼれます。</p>` : '');
}
function tabSchools(): string {
  find.pref ||= game().school.prefecture;
  const areas = find.pref === 'NATIONAL' ? [] : areasOf(find.pref);
  return `<div class="rec-rank"><div class="kf-bar"><select aria-label="都道府県" data-find="pref"><option value="NATIONAL" ${find.pref === 'NATIONAL' ? 'selected' : ''}>全国</option>${REGION_BLOCKS.map((bl) => `<optgroup label="${bl}">${PREFECTURES.filter((p) => p.block === bl).map((p) => `<option value="${p.name}" ${p.name === find.pref ? 'selected' : ''}>${p.name}</option>`).join('')}</optgroup>`).join('')}</select>
      <select aria-label="地区" data-find="area" ${areas.length ? '' : 'disabled'}><option value="">すべての地区</option>${areas.map((a) => `<option value="${a}" ${a === find.area ? 'selected' : ''}>${a}</option>`).join('')}</select>
      <select aria-label="公立と私立" data-find="kind">${([['ALL', '公立・私立'], ['PUBLIC', '公立'], ['PRIVATE', '私立']] as const).map(([k, l]) => `<option value="${k}" ${k === find.kind ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <input type="search" data-find="query" aria-label="校名で探す" placeholder="🔍 校名" value="${esc(find.query)}"></div>
    <div class="kf-grid pane-scroll" id="find-list">${schoolCells()}</div></div>`;
}

/** 左で分類を選び、右にその中の画面が並ぶ。画面を増やすときは、どれかの分類に入れる */
type RecGroup = 'CUP' | 'OWN' | 'JAPAN' | 'VIDEO';
const REC_GROUPS: [RecGroup, string, [RecTab, string, () => string][]][] = [
  ['CUP', '大会', [['TOURNAMENT', 'トーナメント', tabBigTournament], ['CHAMPIONS', '歴代優勝校', tabChampions], ['KOSHIEN', '甲陽園出場校', tabKoshien]]],
  ['OWN', '自校', [['HISTORY', '戦績', tabHistory], ['INDIVIDUAL', '個人記録', tabIndividual], ['TEAM', 'チーム記録', tabTeam]]],
  ['JAPAN', '全国', [['RANKING', 'ランキング', tabRanking], ['SCHOOLS', '全国の高校', tabSchools], ['NATIONAL', '日本代表', nationalRecordsHtml]]],
  ['VIDEO', '🎥 録画', [['VIDEO', '残した試合', () => videoRoomHtml(bigLine)]]],
];
const REC_TABS = REC_GROUPS.flatMap(([, , tabs]) => tabs);
const groupOf = (t: RecTab): RecGroup => REC_GROUPS.find(([, , tabs]) => tabs.some(([k]) => k === t))![0];
/** 分類ごとの、最後に見た画面 */
const lastTab: Partial<Record<RecGroup, RecTab>> = {};

/** 確認用：開くタブを決める */
export const showRecordTab = (v: string): void => { if (REC_TABS.some(([k]) => k === v)) tab = v as RecTab; };

export function renderRecords(): string {
  const cup = currentCup(game());
  const key = cup ? `${game().school.id}/${cup.kind}/${cup.year}` : '';
  if (key && key !== openedCup) {
    openedCup = key;
    selectedTourId = cup!.kind as TourId;
    tourPref = tourRegion = tourGroup = '';
  }
  const group = groupOf(tab);
  lastTab[group] = tab;
  const tabs = REC_GROUPS.find(([g]) => g === group)![2];
  const body = `<div class="fit"><div class="rec">
    <div class="rec-menu"><div class="tabset rec-groups" role="group" aria-label="記録の分類">${REC_GROUPS.map(([g, l]) => `<button class="${group === g ? 'on' : ''}" aria-pressed="${group === g}" data-act="rec-group" data-v="${g}">${l}</button>`).join('')}</div>
      ${tabs.length > 1 ? `<div class="tabset rec-tabs">${tabs.map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" aria-pressed="${tab === k}" data-act="rec-tab" data-v="${k}">${l}</button>`).join('')}</div>` : ''}</div>
    <div class="rec-body">${REC_TABS.find(([k]) => k === tab)![2]()}</div>
  </div></div>`;
  return shell('records', null, body);
}

export function bindRecords(root: HTMLElement): void {
  // 縦に並ぶブロックのボタンと、選んでいる試合は、見える所まで送っておく
  const tabs = root.querySelector<HTMLElement>('.bk-tabs');
  const on = tabs?.querySelector<HTMLElement>('.on');
  if (tabs && on) tabs.scrollTop = on.offsetTop - tabs.offsetTop - (tabs.clientHeight - on.offsetHeight) / 2;
  bindNationalRecords(root);
  root.querySelector('.rb-node.on')?.scrollIntoView({ block: 'nearest' });
  const choose = (name: string, set: (v: string) => void) => root.querySelector<HTMLSelectElement>(`[data-rec=${name}]`)?.addEventListener('change', (ev) => {
    set((ev.target as HTMLSelectElement).value);
    bkPage = 'ALL';
    bkMatch = null;
    requestRender();
  });
  choose('area', (v) => { tourArea = v; });
  choose('tour', (v) => { selectedTourId = v as TourId; tourGroup = ''; });
  choose('pref', (v) => { tourPref = v; tourGroup = ''; });
  choose('region', (v) => { tourRegion = v; tourGroup = ''; });
  choose('group', (v) => { tourGroup = v; });
  root.querySelector<HTMLSelectElement>('[data-rec=team]')?.addEventListener('change', (ev) => showTeam((ev.target as HTMLSelectElement).value));
  root.querySelector<HTMLSelectElement>('[data-rec=rank]')?.addEventListener('change', (ev) => {
    rankScope = (ev.target as HTMLSelectElement).value;
    winByPref = false;
    requestRender();
  });
  root.querySelector<HTMLSelectElement>('[data-rec=field]')?.addEventListener('change', (ev) => {
    fieldKey = (ev.target as HTMLSelectElement).value;
    requestRender();
  });
  for (const el of root.querySelectorAll<HTMLSelectElement | HTMLInputElement>('[data-find]')) {
    // 校名は、打つたびに一覧だけを書き換える（入力が切れないように）
    const typing = el.dataset.find === 'query';
    el.addEventListener(typing ? 'input' : 'change', () => {
      Object.assign(find, { [el.dataset.find!]: el.value }, el.dataset.find === 'pref' ? { area: '' } : {});
      if (typing) root.querySelector('#find-list')!.innerHTML = schoolCells();
      else requestRender();
    });
  }
}

/** その学校のいるブロックを開き、最後に戦った試合を選ぶ */
function showTeam(id: string): void {
  if (!id) return;
  selectTeam(id);
  requestRender();
}

function selectTeam(id: string): void {
  let sim: SimTournament;
  if (isSeasonKind(selectedTourId)) {
    // その学校がいちばん新しく出ている組を開く
    const { groups } = seasonCup(selectedTourId);
    const last = groups.filter((x) => x.g.sim.bracket.slots.some((t) => t?.id === id)).at(-1);
    if (!last) return;
    tourGroup = last.key;
    sim = last.g.sim;
  } else sim = selectedTourId === 'KOSHIEN' ? koshien().sim : summerSim(tourArea).sim;
  bkPage = pageOfTeam(sim.bracket, id);
  const played = sim.bracket.matches.flat().filter((m) => sim.results.has(`${m.round}-${m.index}`) && (m.a?.id === id || m.b?.id === id));
  const page = bracketPages(sim.bracket).find((p) => p.key === bkPage)!;
  const inPage = played.filter((m) => m.round < page.baseRound + Math.log2(page.count));
  const m = (inPage.length ? inPage : played).at(-1);
  bkMatch = m ? `${m.round}-${m.index}` : null;
}

registerActions({
  'bk-page': (el) => {
    bkPage = el.dataset.page!;
    bkMatch = null;
    requestRender();
  },
  'bk-match': (el) => {
    bkMatch = el.dataset.key!;
    bkSide = 'a';
    bkStat = 'GAME';
    closeModal();
    openMatchModal();
    requestRender();
  },
  'bk-side': (el) => {
    bkSide = el.dataset.v as typeof bkSide;
    openMatchModal();
  },
  'bk-stat': (el) => {
    bkStat = el.dataset.v as typeof bkStat;
    openMatchModal();
  },
  'bk-mine': () => showTeam(game().school.id),
  'name-flip': () => {
    toggleNameFlip();
    requestRender();
  },
  'open-fame': () => {
    tab = 'NATIONAL';
    showFame();
    go('records');
  },
  'rec-group': (el) => {
    const g = el.dataset.v as RecGroup;
    tab = lastTab[g] ?? REC_GROUPS.find(([k]) => k === g)![2][0][0];
    requestRender();
  },
  'rec-tab': (el) => {
    tab = el.dataset.v as RecTab;
    requestRender();
  },
  'rec-pick-match': (el) => {
    selectedMatchNo = Number(el.dataset.no);
    requestRender();
  },
  'rec-open-box': () => {
    // 選んでいない・絞り込みで消えたときは、一覧の先頭と同じ試合
    const all = game().history ?? [];
    const shown = all.map((m, no) => ({ m, no })).filter(({ m }) => historyScope === 'ALL' || (m.level === 'PRACTICE') === (historyScope === 'PRACTICE'));
    const picked = shown.find((x) => x.no === selectedMatchNo) ?? shown.at(-1);
    if (picked) openPlayedBox(picked.m);
  },
  'rec-rank-key': (el) => {
    rankKey = el.dataset.v as typeof rankKey;
    requestRender();
  },
  'rec-win-key': (el) => {
    winKey = el.dataset.v as WinKey;
    requestRender();
  },
  'rec-rank-of': (el) => {
    rankOf = el.dataset.v as typeof rankOf;
    requestRender();
  },
  'rec-rank-scope': (el) => {
    winByPref = el.dataset.v === 'BY_PREF';
    if (!winByPref) rankScope = el.dataset.v!;
    requestRender();
  },
  'rec-hist-scope': (el) => {
    historyScope = el.dataset.v as HistoryScope;
    selectedMatchNo = -1;
    requestRender();
  },
});
