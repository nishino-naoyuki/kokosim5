import { hasGame } from '../../game/state';

/** 起動したときに出す全画面のタイトル。題字は画像の中にある */
export function renderTitle(): string {
  return `<main class="title-screen">
    <img src="/title/title.webp" alt="高校野球シミュレーション モバイル" />
    <div class="title-menu">
      ${hasGame() ? '<button class="title-btn main" data-act="title-continue">つづきから</button>' : ''}
      <button class="title-btn ${hasGame() ? '' : 'main'}" data-act="go" data-to="coach">はじめから</button>
      <button class="title-btn" data-act="open-schools">学校の編集</button>
      <button class="title-btn" data-act="open-stadiums">球場の編集</button>
    </div>
  </main>`;
}
