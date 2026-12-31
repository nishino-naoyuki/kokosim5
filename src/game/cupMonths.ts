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
