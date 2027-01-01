import './tutorial.css';
import { homeDays } from '../game/qualifier';
import { clubGame, game } from '../game/state';
import type { ManagerMood } from '../render/managerPortrait';
import { closeModal, modalHost, registerActions, requestRender } from './core';
import { esc } from './format';
import { tutorialChapters, type TutorialChapter } from './tutorialText';
import { managerImg, managerTitle, uniformOf } from './managerImg';

/** 遊び方の説明を出す画面。言葉は tutorialText.ts */
const chapters = (): TutorialChapter[] => tutorialChapters(homeDays(clubGame()));
let now: { list: TutorialChapter[]; c: number; p: number } | null = null;

const face = (mood: ManagerMood = 'NORMAL'): string => `<div class="ev-chara">${managerImg(uniformOf(game().date.month), mood)}</div>`;
function draw(): void {
  if (!now) return;
  const ch = now.list[now.c];
  const page = ch.pages[now.p];
  const last = now.c === now.list.length - 1 && now.p === ch.pages.length - 1;
  modalHost().innerHTML = `<div class="ev-wrap tut" data-act="tut-next" role="dialog" aria-label="遊び方">
    ${face(page.mood)}
    <div class="tut-top"><span>${now.list.length > 1 ? `${now.c + 1}/${now.list.length}　` : ''}${ch.title}</span>${now.list.length > 1 && !last ? '<button data-act="tut-chapter">次の話へ ▶</button>' : ''}<button data-act="tut-skip">説明を終わる ✕</button></div>
    ${page.board ? `<div class="tut-board"><b>${page.board.title}</b><dl>${page.board.rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></div>` : ''}
    <div class="ev-msg"><span class="who">${esc(managerTitle())}</span><p>${page.text}</p><div class="go">${last ? '▶ 閉じる' : '▽'}</div></div>
  </div>`;
}
function end(): void {
  now = null;
  closeModal();
  requestRender();
}

/** 始めてすぐの、マネージャーからの問いかけ。断っても、あとで見られる */
export function askTutorial(): void {
  modalHost().innerHTML = `<div class="ev-wrap tut" role="dialog" aria-label="遊び方">${face('SMILE')}
    <div class="ev-msg"><span class="who">${esc(managerTitle())}</span><p>監督、ゲームの進め方をご説明しましょうか？ 3分ほどで終わります。あとから、☰メニューの<b>「遊び方」</b>でも見られます。</p>
      <div class="tut-ask"><button class="btn" data-act="tut-skip">今はいい</button><button class="btn primary" data-act="tut-start">教えてもらう ▶</button></div></div></div>`;
}
/** 確認用：章とページを決めて開く */
export function openTutorial(key?: string, page = 0): void {
  const list = chapters();
  const one = list.filter((x) => x.key === key);
  now = { list: one.length ? one : list, c: 0, p: page };
  draw();
}
function openList(): void {
  modalHost().innerHTML = `<div class="modal-back nav-back" data-act="close-modal-bg"><nav class="nav-menu" aria-label="遊び方">
    <div class="nav-top"><b>遊び方</b><button class="nav-x" data-act="close-modal">✕ 閉じる</button></div>
    <div class="nav-grid">${chapters().map((x) => `<button data-act="tut-open" data-v="${x.key}"><span><b>${x.title}</b><small>${x.note}</small></span></button>`).join('')}</div></nav></div>`;
}

registerActions({
  'tut-ask': () => askTutorial(),
  'tut-start': () => openTutorial(),
  'tut-open': (el) => openTutorial(el.dataset.v),
  'tut-list': () => openList(),
  'tut-skip': () => end(),
  'tut-next': () => {
    if (!now) return;
    if (now.p < now.list[now.c].pages.length - 1) now.p++;
    else if (now.c < now.list.length - 1) { now.c++; now.p = 0; } else return end();
    draw();
  },
  'tut-chapter': () => {
    if (!now || now.c >= now.list.length - 1) return;
    now.c++;
    now.p = 0;
    draw();
  },
});
