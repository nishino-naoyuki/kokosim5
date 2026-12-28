import { numberShowOf, drawShowOf, isGrandStage, openingShowOf } from '../game/ceremony';
import { currentCup } from '../game/qualifier';
import { game } from '../game/state';
import type { CeremonyWorld } from '../render/ceremony/stage';
import { afterEvent, requestRender, schoolName } from './core';
import { playCeremony } from './ceremony';
import { releaseMain } from './screens/main';

// 日程の行事から、抽選会・開会式・背番号渡しの映像へつなぐ

/** 3Dの場面を2つ同時に持たないよう、練習風景を片づけてから流す。終わったら画面を描き直す */
function play(name: string, build: () => Promise<CeremonyWorld>, done: () => void): void {
  releaseMain();
  playCeremony(name, build, () => {
    requestRender();
    done();
  });
}

export const hasDrawShow = (): boolean => isGrandStage(currentCup(game()));

afterEvent.draw = (next) => {
  const show = drawShowOf(game(), schoolName);
  if (!show) return next();
  play('抽選会', async () => (await import('../render/ceremony/drawWorld')).buildDrawWorld(show), next);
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
  play('背番号の発表', async () => (await import('../render/ceremony/numberWorld')).buildNumberWorld(show), done);
}
