import { dateKey, type GameDate } from '../core/calendar';
import { monthsOf } from '../core/opponents';
import type { GameState } from './state';

/**
 * 大会に出る相手校の部員が、今年度に伸びた回数。開幕の日で決め、大会が次の月に続いても変えない。
 * 終わった試合をあとから計算し直しても、必ず同じ結果になるようにするため。
 * 毎月の成長ができる前のセーブで、もう開幕していた大会は undefined（そのころの数え方のまま続ける）
 */
export const cupMonths = (w: Pick<GameState, 'growthSince'>, open: GameDate): number | undefined =>
  w.growthSince && dateKey(open) <= w.growthSince ? undefined : monthsOf(open);

/**
 * 投球フォームの型ごとの補正（core/pitchingForm.ts）を入れる前の計算で行う大会か。補正ができる前のセーブで、もう開幕していた大会は、
 * 終わった試合の結果が変わらないよう、補正なしのまま最後まで計算する
 */
export const cupPlainThrows = (w: Partial<Pick<GameState, 'formsSince'>>, open: GameDate): boolean => Boolean(w.formsSince) && dateKey(open) <= w.formsSince!;

/**
 * 1.3 までの版で行った、春と夏の地方大会か。1.4 で相手校の選手の特性が増えたので、そのころの大会は、そのころの特性で作り直す。
 * 続きの甲子園からは、もう新しい特性で戦っているので、変えない（1.3 で代表が決まり、1.5 で甲子園を戦ったセーブがあった。2027-01-02）
 */
export const cupTraits = (w: Pick<GameState, 'oldTraitsUntil'>, kind: string, year: number): boolean =>
  year <= (w.oldTraitsUntil ?? 0) && (kind === 'SUMMER' || kind.startsWith('SPRING'));
