import { managerOf, managerPartsFromSeed } from '../core/manager';
import { Rng } from '../core/rng';
import type { SchoolEntry } from '../core/schools';
import type { Player } from '../core/types';
import type { DrawShow, DrawTeam } from '../render/ceremony/drawWorld';
import type { NumberShow } from '../render/ceremony/numberWorld';
import type { OpeningShow } from '../render/ceremony/openingWorld';
import { benchOf, squadFor } from './bench';
import { NUMBER_LEFT, NUMBER_OPEN, NUMBER_PROMISE } from './teamWords';
import { createVoice } from './wordPool';
import { ownCoach, ownCoachTitle } from './coach';
import { cupNumber, currentCup, type Qualifier } from './qualifier';
import { seasonNumber } from './season';
import type { GameState } from './state';

/** 式の先頭に立つ主将。プレイヤーが決める役ではなく、最上級生のうち、キャプテン肌で度胸のある部員が務める */
export function leaderOf(squad: readonly Player[]): Player {
  const top = Math.max(...squad.map((p) => p.grade));
  const worth = (p: Player) => (p.personality === 'LEADER' ? 40 : 0) + p.abilities.guts;
  return squad.filter((p) => p.grade === top).reduce((a, b) => (worth(b) > worth(a) ? b : a));
}

/** 甲子園で行う大会（夏の選手権・春の選抜）か */
export const isGrandStage = (cup: Pick<Qualifier, 'kind'> | null | undefined): boolean => cup?.kind === 'KOSHIEN' || cup?.kind === 'SENBATSU';

export const cupTitleOf = (cup: Qualifier): string =>
  cup.kind === 'SENBATSU' ? `第${seasonNumber('SENBATSU', cup.year)}回 選抜高校野球大会` : `第${cupNumber(cup.year)}回 全国高校野球選手権大会`;

/** その学校の主将。相手校は、大会で戦う名簿から選ぶ */
const leaderAt = (s: GameState, cup: Qualifier, school: SchoolEntry): Player =>
  leaderOf(school.id === s.school.id ? squadFor(s) : cup.sim.squads.get(school.id)!.roster);

export function drawShowOf(s: GameState, nameOf: (name: string) => string): DrawShow | null {
  const cup = currentCup(s);
  if (!cup || !isGrandStage(cup)) return null;
  let number = 0;
  const { bracket } = cup.sim;
  const slots = bracket.slots.map((t, slot): DrawTeam | null => {
    if (!t) return null;
    const school = cup.school(t.id)!;
    return { slot, number: ++number, name: nameOf(school.name), prefecture: school.prefecture };
  });
  const at = bracket.slots.findIndex((t) => t?.id === s.school.id);
  const own = slots[at];
  if (!own) return null;
  const foe = slots[at ^ 1];
  const seed = `${s.worldSeed}/${cup.year}/${cup.kind}`;
  const rng = new Rng(`${seed}/ceremony`);
  const rest = slots.flatMap((t) => (t && t !== own && t !== foe ? [t] : []));
  const others = Array.from({ length: Math.min(2, rest.length) }, () => rest.splice(Math.floor(rng.next() * rest.length), 1)[0]);
  const schoolAt = (t: DrawTeam) => cup.school(bracket.slots[t.slot]!.id)!;
  const first = cup.path.find((m) => !m.bye) ?? cup.next!;
  const date = `${first.date.month}月${first.date.day}日`;
  return {
    title: cupTitleOf(cup), slots, own, leader: leaderAt(s, cup, s.school), foe, foeLeader: foe && leaderAt(s, cup, schoolAt(foe)),
    others: others.map((team) => ({ team, leader: leaderAt(s, cup, schoolAt(team)) })),
    when: foe ? `${date}の<b>${first.name}</b>で、初戦を迎えます。` : `1回戦は不戦勝。${date}の<b>${first.name}</b>からの登場です。`,
    seed,
  };
}

export function openingShowOf(s: GameState, nameOf: (name: string) => string): OpeningShow | null {
  const cup = currentCup(s);
  if (!cup || !isGrandStage(cup)) return null;
  const schools = cup.sim.bracket.slots.flatMap((t) => (t ? [cup.school(t.id)!] : []));
  // 北の県から順に入場する
  const north = ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県', '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県', '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県', '三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県', '鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'];
  schools.sort((a, b) => north.indexOf(a.prefecture) - north.indexOf(b.prefecture));
  const team = (x: SchoolEntry) => ({ name: nameOf(x.name), prefecture: x.prefecture, uniform: x.id === s.school.id ? s.school.uniform : x.uniform });
  const ownIndex = schools.findIndex((x) => x.id === s.school.id);
  if (ownIndex < 0) return null;
  const seed = `${s.worldSeed}/${cup.year}/${cup.kind}/opening`;
  // 宣誓の主将は、出場校のくじ引きで決まる
  const chosen = schools[Math.floor(new Rng(seed).next() * schools.length)];
  const leader = leaderAt(s, cup, chosen);
  const squad = squadFor(s);
  const mine = leaderOf(squad);
  const members = [mine, ...squad.filter((p) => p !== mine).sort((a, b) => (s.jersey[a.id] ?? 99) - (s.jersey[b.id] ?? 99))].slice(0, 20);
  const own = chosen.id === s.school.id;
  return {
    title: cupTitleOf(cup), teams: schools.map(team), ownIndex, members, jersey: s.jersey,
    oath: { team: team(chosen), leader, number: own ? s.jersey[leader.id] ?? 1 : { P: 1, C: 2, '1B': 3, '2B': 4, '3B': 5, SS: 6, LF: 7, CF: 8, RF: 9, DH: 10 }[leader.position], own },
    seed,
  };
}

const ROLES = ['投手', '捕手', '一塁手', '二塁手', '三塁手', '遊撃手', '左翼手', '中堅手', '右翼手'];

/** 背番号を渡す場面。20人が決まっていなければ null */
export function numberShowOf(s: GameState, nameOf: (name: string) => string): NumberShow | null {
  const ids = benchOf(s);
  if (!ids?.length) return null;
  const men = s.roster.filter((p) => ids.includes(p.id)).sort((a, b) => s.jersey[a.id] - s.jersey[b.id]);
  const left = s.roster.filter((p) => p.grade === 3 && !ids.includes(p.id));
  const voice = createVoice(s.films?.said, s.worldSeed);
  const main: Record<string, string> = { P: '投手', C: '捕手', '1B': '内野手', '2B': '内野手', '3B': '内野手', SS: '内野手', LF: '外野手', CF: '外野手', RF: '外野手' };
  return {
    manager: managerPartsFromSeed(managerOf(s).faceSeed),
    school: nameOf(s.school.name), uniform: s.school.uniform,
    members: men.map((player) => ({ player, number: s.jersey[player.id], role: s.jersey[player.id] <= 9 ? ROLES[s.jersey[player.id] - 1] : main[player.position] })),
    left,
    coach: ownCoachTitle(s), coachFace: ownCoach(s).face, seed: `${s.worldSeed}/${s.date.year}`,
    words: {
      open: voice.say('NUMBER/OPEN', NUMBER_OPEN).replace(/%n/g, `${men.length}`),
      ...(left.length ? { left: voice.say('NUMBER/LEFT', NUMBER_LEFT), promise: voice.say('NUMBER/PROMISE', NUMBER_PROMISE) } : {}),
    },
    said: voice.used,
  };
}
