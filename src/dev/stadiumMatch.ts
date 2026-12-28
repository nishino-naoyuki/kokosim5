import { findByRealName, type SchoolEntry } from '../core/schools';
import { createFixture, type Fixture } from '../game/fixture';
import { createNewGame, type GameState } from '../game/state';
import type { StadiumCatalogEntry, StadiumSpec } from '../render/stadium';
import { findStadiums } from '../render/stadiumTour';

/** 球場ビューの「試合をする」で戦う2校 [自校（後攻）, 相手（先攻）]。実在の校名と都道府県 */
const TEAMS = [['大阪桐蔭', '大阪府'], ['横浜', '神奈川県']] as const;

function schoolOf([name, prefecture]: readonly [string, string]): SchoolEntry {
  const found = findByRealName(name, prefecture) ?? findByRealName(name);
  if (!found) throw new Error(`「${name}」が学校の一覧にありません`);
  return found;
}

/** 名前が同じ球場。なければ、名前の一部が合う最初の球場 */
export function stadiumByName(list: readonly StadiumCatalogEntry[], name: string): StadiumSpec {
  return (list.find((e) => e.spec.name === name) ?? list[findStadiums(list, '', name)[0] ?? 0]).spec;
}

/**
 * 球場ビューで見ている球場での練習試合。選手は種（seed）から作り、省くと毎回ちがう顔ぶれになる。
 * crowd は客の入り（0〜1）で、省くと球場ビューと同じ、その球場のふだんの入り。
 */
export function createStadiumMatch(stadium: StadiumSpec, crowd?: number, seed?: string): { game: GameState; fixture: Fixture } {
  const [own, foe] = TEAMS.map(schoolOf);
  const game = createNewGame(own, '監督', seed);
  return { game, fixture: { ...createFixture(game, foe, stadium), crowd } };
}

/** 球場ビューのアドレス。crowd を省くと、ふだんの入り */
const viewQuery = (name: string, view: string, crowd?: number): URLSearchParams =>
  new URLSearchParams({ name, view, ...(crowd === undefined ? {} : { crowd: String(Number(crowd.toFixed(4))) }) });
export const stadiumViewUrl = (name: string, view: string, crowd?: number): string => `/stadium-view.html?${viewQuery(name, view, crowd)}`;
/** 「試合をする」で開くアドレス。試合が終わると、同じ球場・同じ場所の球場ビューへ戻る */
export const stadiumMatchUrl = (name: string, view: string, crowd?: number): string => `/?debug=friendly&${viewQuery(name, view, crowd)}#/match`;
