import { managerOf, managerPartsFromSeed } from '../core/manager';
import { Rng } from '../core/rng';
import type { Player } from '../core/types';
import type { DraftPressShow } from '../render/ceremony/draftPressWorld';
import type { DraftCard, DraftShow } from '../render/ceremony/draftWorld';
import { PRO_CLUBS } from '../data/proClubs';
import { ownCoach, ownCoachTitle } from './coach';
import { DRAFT_AIM, DRAFT_ASK, DRAFT_COACH, DRAFT_FEEL, DRAFT_MISSED, DRAFT_THANKS } from './draftWords';
import { toneOf } from './filmWords';
import { draftOf, roundText, type DraftPick, type Prospect } from './proDraft';
import type { GameState } from './state';
import { createVoice } from './wordPool';

// ドラフト会議の結果から、映像に出す人・言葉をそろえる

type NameOf = (name: string) => string;
const ROLE = { P: '投手', C: '捕手', '1B': '内野手', '2B': '内野手', '3B': '内野手', SS: '内野手', LF: '外野手', CF: '外野手', RF: '外野手', DH: '内野手' } as const;
const highName = (name: string): string => (/高校$|高等学校$/.test(name) ? name : `${name}高校`);

function cardOf(who: Prospect, club: number, head: string, nameOf: NameOf): DraftCard {
  return { head, club, name: `${who.name.family} ${who.name.given}`, kana: who.name.kana ?? '', role: ROLE[who.position], from: who.kind === 'HIGH' ? highName(nameOf(who.from)) : who.from, own: !!who.own };
}
const headOf = (p: DraftPick): string => (p.farm ? `育成第${p.round}巡選択希望選手` : `第${p.round}巡選択希望選手`);

/** 制服のネクタイの色。学校の色が白に近いときは、えんじにする */
function tieOf(s: Pick<GameState, 'school'>): string {
  const { capColor, underShirtColor } = s.school.uniform;
  const dark = (hex: string) => { const n = parseInt(hex.slice(1), 16); return 0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255) < 170; };
  return [capColor, underShirtColor].find((c) => c && dark(c)) ?? '#8c1d2b';
}

/** 志望届を出した3年生。指名された人を、早い順に先に並べる */
function entrantsOf(s: GameState): { player: Player; pick: DraftPick | null }[] {
  const r = draftOf(s);
  if (!r) return [];
  const list = r.entered.flatMap((id) => s.lastGraduates.find((p) => p.id === id) ?? []).map((player) => ({ player, pick: r.own.find((p) => p.who.own === player.id) ?? null }));
  const order = (p: DraftPick | null) => (p ? r.own.indexOf(p) : 99);
  return list.sort((a, b) => order(a.pick) - order(b.pick));
}

/** ドラフト会議の中継と控室。会議を行っていなければ null */
export function draftShowOf(s: GameState, nameOf: NameOf): DraftShow | null {
  const r = draftOf(s);
  if (!r) return null;
  const all = entrantsOf(s);
  const men = all.slice(0, 4);
  const seed = `${s.worldSeed}/${r.year}`;
  // くじは、自校の選手の競合を先に選ぶ。なければ、いちばん多くの球団が重なった選手
  const clash = r.bids.filter((b) => b.clubs.length > 1);
  const lot = clash.find((b) => b.who.own) ?? clash.sort((a, b) => b.clubs.length - a.clubs.length || a.turn - b.turn)[0];
  const voice = createVoice(s.films?.said, s.worldSeed);
  const lead = men[0];
  const missed = lead && !lead.pick ? voice.say(`DRAFT/MISSED/${toneOf(lead.player.personality)}`, DRAFT_MISSED[toneOf(lead.player.personality)]) : null;
  const ids = new Set(men.map((m) => m.player.id));
  const friends = new Rng(`${seed}/draft/mates`).shuffle(s.lastGraduates.filter((p) => !ids.has(p.id)));
  return {
    year: r.year, school: highName(nameOf(s.school.name)), tie: tieOf(s),
    first: PRO_CLUBS.map((_, club) => cardOf(r.bids.find((b) => b.turn === 1 && b.clubs.includes(club))!.who, club, '第1巡選択希望選手', nameOf)),
    lot: lot ? { card: cardOf(lot.who, lot.winner, '第1巡選択希望選手', nameOf), clubs: lot.clubs, winner: lot.winner, turn: lot.turn } : null,
    men: men.map(({ player, pick }) => ({ player, card: pick && cardOf(pick.who, pick.club, headOf(pick), nameOf), round: pick ? roundText(pick) : '' })),
    entered: all.length, mates: [...friends, ...s.roster].slice(0, 10),
    coach: ownCoachTitle(s), coachFace: ownCoach(s).face, manager: managerPartsFromSeed(managerOf(s).faceSeed),
    missed, main: r.main, farm: r.farm, high: r.high, seed, said: voice.used,
  };
}

/** 指名された3年生の記者会見。指名がなければ null */
export function draftPressShowOf(s: GameState, nameOf: NameOf): DraftPressShow | null {
  const r = draftOf(s);
  const picked = entrantsOf(s).filter((x) => x.pick).slice(0, 5);
  if (!r || !picked.length) return null;
  const voice = createVoice(s.films?.said, s.worldSeed);
  const talkers = picked.slice(0, 3);
  const one = (x: (typeof picked)[number], key: 'FEEL' | 'AIM' | 'THANKS', lines: typeof DRAFT_FEEL): { ask: string; answer: string } => {
    const tone = toneOf(x.player.personality);
    const put = (t: string) => t.replace(/%club%/g, PRO_CLUBS[x.pick!.club].name);
    return { ask: put(voice.say(`DRAFT/ASK/${key}`, DRAFT_ASK[key])), answer: put(voice.say(`DRAFT/${key}/${tone}`, lines[tone])) };
  };
  return {
    year: r.year, school: highName(nameOf(s.school.name)), prefecture: s.school.prefecture, tie: tieOf(s),
    men: picked.map((x, i) => ({
      player: x.player, club: PRO_CLUBS[x.pick!.club], round: roundText(x.pick!), role: ROLE[x.pick!.who.position],
      talk: i < talkers.length ? [one(x, 'FEEL', DRAFT_FEEL), one(x, 'AIM', DRAFT_AIM), ...(i === 0 ? [one(x, 'THANKS', DRAFT_THANKS)] : [])] : [],
    })),
    coach: ownCoachTitle(s), coachFace: ownCoach(s).face, coachWords: voice.say('DRAFT/COACH', DRAFT_COACH).replace(/%family%/g, picked[0].player.name.family),
    seed: `${s.worldSeed}/${r.year}/draftpress`, said: voice.used,
  };
}
