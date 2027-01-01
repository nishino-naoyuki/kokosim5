/** 各校の監督。相手校は core/coach.ts で決まり、自校（ゲームをしている人）は、初めに決めた名前と顔を保存する */
import { coachPartsFromSeed, validCoachParts, coachYearOf, cpuCoach, type CoachParts } from '../core/coach';
import type { GameDate } from '../core/calendar';
import { findSchool } from '../core/schools';
import { fullName } from '../core/names';
import type { GameState } from './state';

/** 自分の名前と顔 */
export interface OwnCoach {
  family: string;
  given: string;
  face: CoachParts;
}
/** 名前に使える文字数（名字・名前のそれぞれ） */
export const COACH_NAME_MAX = 6;

export interface Coach {
  /** 名字と名前をつなげたもの */
  name: string;
  face: CoachParts;
  /** 自分か */
  mine: boolean;
}

type World = Pick<GameState, 'worldSeed' | 'school' | 'coach' | 'coachSince'>;

/** その日の、その学校の監督。学校が見つからなければ null */
export function coachAt(s: World, schoolId: string, date: GameDate): Coach | null {
  if (schoolId === s.school.id) return ownCoach(s);
  const school = findSchool(schoolId);
  if (!school) return null;
  const { name, faceSeed } = cpuCoach(s, school, coachYearOf(date));
  return { name: fullName(name), face: coachPartsFromSeed(faceSeed), mine: false };
}
/** 名前を決める前のセーブでは「あなた」と出し、顔はゲームの種から決めておく */
export const ownCoach = (s: World): Coach => ({
  name: s.coach ? `${s.coach.family}${s.coach.given}` : 'あなた',
  face: s.coach?.face ?? coachPartsFromSeed(`${s.worldSeed}/own`),
  mine: true,
});
/** 式典などで、自分を呼ぶ言葉。「山田監督」。名前を決める前のセーブでは「監督」 */
export const ownCoachTitle = (s: Pick<GameState, 'coach'>): string => (s.coach ? `${s.coach.family || s.coach.given}監督` : '監督');

/** これから最初に来る4月1日の年。ここから、相手校の監督が交代する */
export const firstChangeYear = (d: GameDate): number => coachYearOf(d) + 1;

/** 監督が交代する前の版のセーブを、今の形に読み替える。過ぎた4月1日には、さかのぼって交代させない */
export function upgradeCoaches(s: GameState): void {
  // 顔の部品が増えたり減ったりしても、選べる番号にそろえる
  if (s.coach) s.coach.face = validCoachParts(s.coach.face, `${s.worldSeed}/own`);
  if (s.coachSince !== undefined) return;
  s.coachSince = firstChangeYear(s.date);
  // 次の4月1日より前に数えた点は、交代した監督には残らない
  for (const [year, book] of Object.entries(s.season?.fame?.years ?? {})) {
    if (book.fall || Number(year) < s.coachSince) continue;
    book.fall = book.points;
    book.points = {};
  }
}
