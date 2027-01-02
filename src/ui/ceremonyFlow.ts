import { numberShowOf, drawShowOf, isGrandStage, openingShowOf } from '../game/ceremony';
import { addSaid } from '../game/films';
import { pressShowOf } from '../game/filmShows';
import { currentCup, drawWaits, prepareKoshien } from '../game/qualifier';
import { clubGame, game, joinKoshienDraw, touch } from '../game/state';
import type { CeremonyWorld } from '../render/ceremony/stage';
import { afterEvent, requestRender, schoolName } from './core';
import { playCeremony } from './ceremony';
import { releaseMain } from './screens/main';

// 日程の行事から、抽選会・開会式・背番号渡しの映像へつなぐ

/** 3Dの場面を2つ同時に持たないよう、練習風景を片づけてから流す。終わったら画面を描き直す */
function play(name: string, build: () => Promise<CeremonyWorld>, done: () => void, mustBuild = false): void {
  releaseMain();
  playCeremony(name, build, () => {
    requestRender();
    done();
  }, undefined, mustBuild);
}

export const hasDrawShow = (): boolean => isGrandStage(currentCup(game()));

/**
 * 抽選会。夏の甲子園は、ロード画面を出してから、全国49の地方大会を計算して組み合わせを決める。
 * 1つの大会ごとに画面へ番を返すので、計算の間もロード画面が止まらない。
 * 計算の途中で飛ばすと残りを一度に計算して固まるので、組み合わせが決まるまで、飛ばすボタンは出さない
 */
afterEvent.draw = (next) => {
  if (!drawWaits(clubGame()) && !drawShowOf(game(), schoolName)) return next();
  play('抽選会', async () => {
    if (drawWaits(clubGame())) {
      for (const _ of prepareKoshien(clubGame())) await new Promise((r) => setTimeout(r, 0));
      joinKoshienDraw();
    }
    const show = drawShowOf(game(), schoolName)!;
    return (await import('../render/ceremony/drawWorld')).buildDrawWorld(show);
  }, () => {
    // 映像を出せなかったときも、組み合わせは必ず決める
    joinKoshienDraw();
    next();
  }, drawWaits(clubGame()));
};
afterEvent.opening = (next) => {
  const show = openingShowOf(game(), schoolName);
  if (!show) return next();
  play('開会式', async () => (await import('../render/ceremony/openingWorld')).buildOpeningWorld(show), next);
};

/** 夏の大会の背番号を渡す場面 */
export function playNumbers(done: () => void): void {
  const show = numberShowOf(game(), schoolName);
  if (!show) return done();
  addSaid(game(), show.said);
  touch();
  play('背番号の発表', async () => (await import('../render/ceremony/numberWorld')).buildNumberWorld(show), done);
}

/** 日本代表の20人を決めた直後の記者会見 */
export function playPress(done: () => void): void {
  const s = clubGame();
  const show = pressShowOf(s, schoolName);
  if (!show) return done();
  // 途中で閉じても、次の会見で同じ言葉を使わない
  addSaid(s, show.said);
  touch();
  play('日本代表の記者会見', async () => (await import('../render/ceremony/pressWorld')).buildPressWorld(show), done);
}
