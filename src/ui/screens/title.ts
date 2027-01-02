import { hasGame } from '../../game/state';
import { actions, registerActions } from '../core';

/** 版（vite.config.ts が android/app/build.gradle から読む） */
declare const __APP_VERSION__: string;

/** 起動したときに出す全画面のタイトル。題字は画像の中にある */
export function renderTitle(): string {
  return `<main class="title-screen">
    <img data-act="title-knock" src="/title/title.webp" alt="高校野球シミュレーション モバイル" />
    <div class="title-menu">
      ${hasGame() ? '<button class="title-btn main" data-act="title-continue">つづきから</button>' : ''}
      <button class="title-btn ${hasGame() ? '' : 'main'}" data-act="go" data-to="coach">はじめから</button>
      <button class="title-btn" data-act="open-schools">学校の編集</button>
    </div>
    <p class="title-version">v${__APP_VERSION__}</p>
  </main>`;
}

/** 裏技：タイトルの絵を続けて7回押すと、球場の編集が開く。間が1秒あくと、数え直し */
const KNOCKS = 7;
let knocks = 0;
let knockedAt = 0;
registerActions({
  'title-knock': (el, ev) => {
    const now = Date.now();
    knocks = now - knockedAt < 1000 ? knocks + 1 : 1;
    knockedAt = now;
    if (knocks < KNOCKS) return;
    knocks = 0;
    actions['open-stadiums'](el, ev);
  },
});
