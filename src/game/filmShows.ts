import type { Player } from '../core/types';
import { managerOf, managerPartsFromSeed } from '../core/manager';
import { Rng } from '../core/rng';
import type { FreshmenShow } from '../render/ceremony/freshmenWorld';
import type { HuddleShow } from '../render/ceremony/huddleWorld';
import type { InterviewShow, Speaker } from '../render/ceremony/interviewWorld';
import type { RetireShow } from '../render/ceremony/retireWorld';
import type { PressShow } from '../render/ceremony/pressWorld';
import type { SandShow } from '../render/ceremony/sandWorld';
import type { AnthemShow } from '../render/ceremony/anthemWorld';
import { getAllStadiumCatalog, STADIUMS, type StadiumSpec } from '../render/stadium';
import { voiceOf, weepers, type AnthemNote } from './anthem';
import { squadFor } from './bench';
import { dateKey } from '../core/calendar';
import { leaderOf } from './ceremony';
import { ownCoach, ownCoachTitle } from './coach';
import { huddleKey, huddlePattern, huddleReason, type SandNote } from './films';
import { freshmanWords, groupOf, huddleWords, toneOf, type HuddlePattern, type HuddleReason } from './filmWords';
import { pressTalk } from './pressWords';
import { nationUniform } from '../data/nationKits';
import { u18Title } from './national';
import { RETIRE_COACH, RETIRE_JUNIOR, RETIRE_LAST, RETIRE_MANAGER, SAND_LAST, SAND_NEXT } from './teamWords';
import { createVoice } from './wordPool';
import { heroTalk, telopLabel, inningsOf, type HeroLine, type HeroNote } from './hero';
import { officialOf, totalsOf } from './history';
import { currentKoshien, currentQualifier, matchToday } from './qualifier';
import type { GameState } from './state';

// 保存してある記録から、映像に出す人・言葉・数字をそろえる

type NameOf = (name: string) => string;
const full = (p: Player): string => `${p.name.family} ${p.name.given}`;

/** 背番号の順のベンチ入り。主将が先頭 */
export function benchLine(s: GameState): { members: Player[]; leader: Player } {
  const squad = squadFor(s);
  const leader = leaderOf(squad);
  const members = [leader, ...squad.filter((p) => p !== leader).sort((a, b) => (s.jersey[a.id] ?? 99) - (s.jersey[b.id] ?? 99))].slice(0, 20);
  return { members, leader };
}

// ---------------------------------------------------------------------------
// 円陣
// ---------------------------------------------------------------------------
const HUDDLE_SUB: Record<HuddleReason, string> = { KOSHIEN: '勝てば、甲陽園', SENBATSU: '勝てば、春の甲陽園が見える', FIRST: '甲陽園、初戦', FINAL: '日本一をかけて' };

/** 今日の試合の前に組む円陣。組まない試合なら null */
export function huddleShowOf(s: GameState, nameOf: NameOf, at: { stadium: StadiumSpec; crowd?: number }): HuddleShow | null {
  const due = matchToday(s);
  const reason = due && huddleReason(s.school.prefecture, due.cup, due.match);
  return due && reason ? huddleOf(s, nameOf, { stadium: at.stadium, crowd: at.crowd, reason, title: `${due.cup.title} ${due.match.name}`, foe: due.match.opponent.name, pattern: huddlePattern(s) }) : null;
}
/** 場面の中身を決めて作る（確認用のページからも使う） */
export function huddleOf(s: GameState, nameOf: NameOf, o: { reason: HuddleReason; title: string; foe: string; pattern: HuddlePattern; stadium: StadiumSpec; crowd?: number }): HuddleShow {
  const seed = `${s.worldSeed}/${huddleKey(s.date)}`;
  const voice = createVoice(s.films?.said, s.worldSeed);
  return {
    title: o.title, sub: HUDDLE_SUB[o.reason], foe: nameOf(o.foe), school: nameOf(s.school.name), uniform: s.school.uniform, ...benchLine(s), jersey: s.jersey,
    pattern: o.pattern, words: huddleWords(o.reason, o.pattern, voice, seed), stadium: o.stadium, crowd: o.crowd, seed, said: voice.used,
  };
}

// ---------------------------------------------------------------------------
// 校歌
// ---------------------------------------------------------------------------
/** 勝った試合のあとの校歌。校歌を作っていなければ null */
export function anthemShowOf(s: GameState, note: AnthemNote, nameOf: NameOf): AnthemShow | null {
  if (!s.anthem) return null;
  const { members, leader } = benchLine(s);
  const seed = `${s.worldSeed}/${dateKey(s.date)}/anthem`;
  const school = nameOf(s.school.name);
  return {
    school: /高校$|高等学校$/.test(school) ? school : `${school}高校`, song: s.anthem.title,
    lines: s.anthem.lines, voice: voiceOf(s.anthem), sec: s.anthem.sec, uniform: s.school.uniform, members, leader, jersey: s.jersey,
    weep: weepers(members, note.final, seed), final: note.final,
    stadium: getAllStadiumCatalog().find((e) => e.spec.name === note.stadium)?.spec ?? STADIUMS.koshien, crowd: note.crowd, seed, ...(note.alps ? { alps: note.alps } : {}),
  };
}

// ---------------------------------------------------------------------------
// ヒーローインタビュー
// ---------------------------------------------------------------------------
export function interviewShowOf(s: GameState, note: HeroNote, nameOf: NameOf): InterviewShow | null {
  const { members, leader } = benchLine(s);
  const captain = leaderOf(s.roster);
  const seed = `${s.worldSeed}/${s.date.year}/${note.cup}/${note.round}`;
  const voice = createVoice(s.films?.said, s.worldSeed);
  const speaker = (line: HeroLine, role: 'HERO' | 'CAPTAIN', about = note): Speaker | null => {
    const player = s.roster.find((p) => p.id === line.id);
    if (!player) return null;
    const { bat, pit } = line;
    return {
      player, jersey: s.jersey[player.id] ?? 0, talk: heroTalk(about, line, player, seed, role, voice),
      telop: {
        school: nameOf(s.school.name), grade: player.grade, family: player.name.family, given: player.name.given, kana: player.name.kana ?? '', captain: player === captain,
        ...(pit ? { pit: [['回', inningsOf(pit.outs)], ['打者', `${pit.faced}`], ['球数', `${pit.pitches}`], ['被安打', `${pit.h}`], ['三振', `${pit.k}`], ['四球', `${pit.bb}`], ['失点', `${pit.r}`]] as [string, string][] }
          : { bat: (bat?.turns ?? []).slice(-7).map((t, i) => ({ no: Math.max(0, bat!.turns.length - 7) + i + 1, label: telopLabel(t), hit: t.hit, rbi: t.rbi })) }),
      },
    };
  };
  const hero = speaker(note.hero, 'HERO');
  if (!hero) return null;
  const second = note.second && (note.second.id === captain.id ? speaker(note.second, 'CAPTAIN') : speaker(note.second, 'HERO', { ...note, feat: undefined }));
  // もう1人のヒーローには、優勝の気持ちだけを聞く
  if (second && note.second!.id !== captain.id) second.talk = second.talk.slice(2, 4);
  return { title: note.title, round: note.round, final: note.final, foe: note.foe, score: note.score, ...(note.feat ? { feat: note.feat } : {}), uniform: s.school.uniform, hero, ...(second ? { second } : {}), members, leader, jersey: s.jersey, seed, said: voice.used };
}

// ---------------------------------------------------------------------------
// 甲子園の土
// ---------------------------------------------------------------------------
export function sandShowOf(s: GameState, note: SandNote, nameOf: NameOf): SandShow | null {
  const { members, leader } = benchLine(s);
  if (!members.length) return null;
  const rng = new Rng(`${s.worldSeed}/${s.date.year}/${note.cup}/sand`);
  const voice = createVoice(s.films?.said, s.worldSeed);
  // 夏の大会の3年生だけが、ここで終わる。春の選抜は、全員に夏がある
  const over = (p: Player) => note.cup === 'KOSHIEN' && p.grade === 3;
  const line = (p: Player) => ({ player: p, text: `「${voice.say(`SAND/${over(p) ? 'LAST' : 'NEXT'}/${toneOf(p.personality)}`, (over(p) ? SAND_LAST : SAND_NEXT)[toneOf(p.personality)])}」`, last: over(p) });
  const others = rng.shuffle(members.filter((p) => p !== leader));
  const young = others.find((p) => !over(p));
  const old = others.find((p) => over(p) && p !== young) ?? others.find((p) => p !== young);
  return {
    manager: managerPartsFromSeed(managerOf(s).faceSeed),
    title: note.final ? '準優勝' : '甲陽園の土', sub: `${note.title} ${note.round}　${nameOf(s.school.name)} ${note.score[0]} - ${note.score[1]} ${nameOf(note.foe)}`, uniform: s.school.uniform, members, jersey: s.jersey,
    speakers: [leader, old, young].flatMap((p) => (p ? [line(p)] : [])), farewell: note.cup === 'KOSHIEN' && members.some((p) => p.grade === 3),
    crowd: note.final ? 1 : undefined, seed: `${s.worldSeed}/${s.date.year}/sand`, said: voice.used,
  };
}

// ---------------------------------------------------------------------------
// 引退式
// ---------------------------------------------------------------------------
/** 3年間の公式戦の記録。このゲームで戦った試合だけを数える */
function careerText(s: GameState, p: Player): string {
  const t = totalsOf(officialOf(s.history ?? []), p.id);
  if (!t.games) return '仲間を支え続けた3年間';
  if (p.position === 'P' && t.pitched) return `公式戦 ${t.pitched}試合　${inningsOf(t.outs)}回 ${t.pk}奪三振${t.win ? ` ${t.win}勝` : ''}`;
  return `公式戦 ${t.games}試合　${t.ab ? `打率${(t.h / t.ab).toFixed(3).replace(/^0/, '')}` : ''} ${t.h}安打${t.hr ? ` ${t.hr}本塁打` : ''}${t.rbi ? ` ${t.rbi}打点` : ''}`;
}

/** 最後の夏の結果。「夏の福岡大会 準決勝」 */
function lastSummer(s: GameState): string {
  const cup = currentKoshien(s) ?? currentQualifier(s);
  const m = cup?.path.filter((x) => x.score).at(-1);
  if (!cup || !m) return '';
  return cup.status === 'CHAMPION' ? (cup.kind === 'KOSHIEN' ? '夏の甲陽園 優勝' : `${cup.title} 優勝`) : `${cup.title} ${m.name === '決勝' ? '準優勝' : m.name}`;
}

/** 3年生がいなければ null。9月に入って引退したあとに見るときは、引退した3年生で作る */
export function retireShowOf(s: GameState, nameOf: NameOf): RetireShow | null {
  const now = s.roster.filter((p) => p.grade === 3);
  const seniors = now.length ? now : s.lastGraduates;
  const juniors = s.roster.filter((p) => p.grade < 3);
  if (!seniors.length) return null;
  const leader = leaderOf(seniors);
  const rng = new Rng(`${s.worldSeed}/${s.date.year}/retire`);
  const voice = createVoice(s.films?.said, s.worldSeed);
  const rest = seniors.filter((p) => p !== leader).sort((a, b) => (s.jersey[a.id] ?? 99) - (s.jersey[b.id] ?? 99) || a.id.localeCompare(b.id));
  const junior = juniors.length ? rng.pick(juniors) : null;
  const summer = lastSummer(s);
  const m = managerOf(s);
  const look = managerPartsFromSeed(m.faceSeed);
  return {
    school: nameOf(s.school.name), year: s.date.year, summer, uniform: s.school.uniform, coach: ownCoachTitle(s), coachFace: ownCoach(s).face,
    seniors: [...rest, leader].map((player) => ({ player, name: full(player), record: careerText(s, player), leader: player === leader })),
    manager: {
      name: `${m.name.family} ${m.name.given}`, family: m.name.family, look,
      leaving: m.grade === 3 ? `「${voice.say('RETIRE/MANAGER', RETIRE_MANAGER)}」` : null,
    },
    juniors, junior: junior && { player: junior, text: `「${voice.say(`RETIRE/JUNIOR/${toneOf(junior.personality)}`, RETIRE_JUNIOR[toneOf(junior.personality)])}」` },
    coachWords: voice.say('RETIRE/COACH', RETIRE_COACH),
    speech: `「${voice.say(`RETIRE/LAST/${toneOf(leader.personality)}`, RETIRE_LAST[toneOf(leader.personality)])}」`, stay: now.length > 0, seed: `${s.worldSeed}/${s.date.year}`, said: voice.used,
  };
}

// ---------------------------------------------------------------------------
// 入学式
// ---------------------------------------------------------------------------
const ROLE_NAME = { P: 'ピッチャー', C: 'キャッチャー', '1B': 'ファースト', '2B': 'セカンド', '3B': 'サード', SS: 'ショート', LF: 'レフト', CF: 'センター', RF: 'ライト', DH: '指名打者' };

/** about は、名札に添える文（投打と、中学のチーム） */
export function freshmenShowOf(s: GameState, nameOf: NameOf, about: (p: Player) => string): FreshmenShow | null {
  const fresh = s.roster.filter((p) => p.grade === 1);
  if (!fresh.length) return null;
  const order = { P: 0, C: 1, IF: 2, OF: 3 };
  const men = fresh.slice().sort((a, b) => order[groupOf(a.position)] - order[groupOf(b.position)] || a.id.localeCompare(b.id));
  const voice = createVoice(s.films?.said, s.worldSeed);
  const words = freshmanWords(men, voice, `${s.worldSeed}/${s.date.year}`);
  return {
    manager: managerPartsFromSeed(managerOf(s).faceSeed),
    school: nameOf(s.school.name), year: s.date.year, uniform: s.school.uniform,
    men: men.map((player, i) => ({ player, name: full(player), role: ROLE_NAME[player.position], word: words[i], about: about(player) })),
    elders: s.roster.filter((p) => p.grade > 1).slice(0, 12), seed: `${s.worldSeed}/${s.date.year}`, said: voice.used,
  };
}

// ---------------------------------------------------------------------------
// 日本代表の監督の記者会見
// ---------------------------------------------------------------------------
const GRADES = ['', '1年', '2年', '3年'];
/** 代表の20人を決めた直後の会見。決めていなければ null */
export function pressShowOf(s: GameState, nameOf: NameOf): PressShow | null {
  const team = s.national?.status === 'PICKED' ? s.national.team : undefined;
  if (!team) return null;
  const me = ownCoach(s);
  const name = s.coach ? me.name : '';
  const voice = createVoice(s.films?.said, s.worldSeed);
  const title = u18Title(s.national!.year);
  const school = nameOf(s.school.name).replace(/高校$/, '');
  return {
    title, year: s.national!.year, coach: s.coach ? `${name} 監督` : '監督', face: me.face, uniform: nationUniform('JPN'),
    talk: pressTalk(voice, { name, school, cup: title }),
    members: [...team.roster].sort((a, b) => team.jersey[a.id] - team.jersey[b.id]).map((player) => {
      const from = team.from[player.id];
      const at = nameOf(from.school);
      return { player, number: team.jersey[player.id], name: full(player), role: ROLE_NAME[player.position], school: /高校$|高等学校$/.test(at) ? at : `${at}高校`, prefecture: from.prefecture, grade: GRADES[player.grade] ?? '', own: from.schoolId === s.school.id };
    }),
    seed: `${s.worldSeed}/${s.national!.year}/press`, said: voice.used,
  };
}
