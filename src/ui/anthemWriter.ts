/**
 * スマホで歌詞を書く画面。縦に持って、大きな字で書ける。
 * ゲームの画面（#viewport-stage）は横画面用で、キーボードが出ると全体が縮むので、その外に実寸で出す。
 * 向きを変えられる端末（Android）では自動で縦にする。アプリ版は、アプリの側（ScreenTurnPlugin.java）に頼んで変える。変えられない端末（iPhone）は、持ちかえれば縦で使える。
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { esc } from './format';
import './anthemWriter.css';

export type WriterField = 'text' | 'kana' | 'title';
export interface Writer {
  sheet: () => 'SING' | 'SHOW';
  setSheet: (v: 'SING' | 'SHOW') => void;
  get: (f: WriterField) => string;
  set: (f: WriterField, v: string) => void;
  /** 音数と行数 */
  count: () => string;
  tags: readonly string[];
  presets: readonly string[];
  usePreset: (i: number) => void;
  done: () => void;
}

/** 指で操作する端末か。PCでは、もとの欄にそのまま書く */
export const usesWriter = (): boolean =>
  matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && Math.min(innerWidth, innerHeight) < 600);

type Turn = 'portrait' | 'landscape';
const app = registerPlugin<{ turn: (o: { to: Turn }) => Promise<void> }>('ScreenTurn');
/** 画面の向きを変える。全画面のときだけ変えられる端末が多いので、全画面になるのを少し待つ。できなければ、そのまま */
async function turn(to: Turn, still: () => boolean): Promise<void> {
  // アプリの WebView は、下の lock を受け付けない。前のアプリに入っていなければ、そのまま
  if (Capacitor.isNativePlatform()) return app.turn({ to }).catch(() => undefined);
  const o = screen.orientation as (ScreenOrientation & { lock?: (t: Turn) => Promise<void> }) | undefined;
  if (!o?.lock) return;
  for (let i = 0; i < 6 && still(); i++) {
    try {
      await o.lock(to);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
}

let shut: (() => void) | null = null;
export const closeWriter = (): void => shut?.();

export function openWriter(w: Writer, field: WriterField): void {
  if (shut) return;
  const root = document.createElement('div');
  root.className = 'writer';
  root.dataset.at = field;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', '歌詞を書く');
  root.innerHTML = `<header><b>✏️ 歌詞を書く</b><button type="button" class="wr-done">✔ 書き終わる</button></header>
    <div class="wr-tabs"><button type="button" data-sheet="SING">歌う歌詞<small>ひらがな</small></button><button type="button" data-sheet="SHOW">画面の歌詞<small>漢字もOK</small></button></div>
    <textarea data-field="text" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea>
    <div class="wr-count"></div>
    <div class="wr-tags">${w.tags.map((t) => `<button type="button" data-tag="${t}">[${t}]</button>`).join('')}</div>
    <div class="wr-more"><label>校名の読み<input data-field="kana" type="text" maxlength="12" placeholder="例：あおば"></label><label>曲名<input data-field="title" type="text" maxlength="14" placeholder="例：栄光の丘"></label>
      <p>定番の歌詞<small>押すと、今の歌詞と入れかわります</small></p><div class="wr-presets">${w.presets.map((n, i) => `<button type="button" data-preset="${i}">${esc(n)}</button>`).join('')}</div></div>`;
  const box = root.querySelector('textarea')!;
  const boxes = [...root.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>('[data-field]')];
  const count = () => { root.querySelector('.wr-count')!.innerHTML = w.count(); };
  const fill = () => {
    const own = w.sheet() === 'SING';
    for (const b of boxes) b.value = w.get(b.dataset.field as WriterField);
    for (const b of root.querySelectorAll<HTMLElement>('[data-sheet]')) b.classList.toggle('on', b.dataset.sheet === w.sheet());
    box.placeholder = own ? 'ひらがなで入れてください' : '空にすると、ひらがなの歌詞を出します';
    box.setAttribute('aria-label', own ? '歌う歌詞' : '画面に出す歌詞');
    root.querySelector<HTMLElement>('.wr-tags')!.hidden = !own;
    count();
  };
  // キーボードに隠れない範囲に合わせる
  const view = window.visualViewport;
  const fit = () => {
    root.style.height = `${view?.height ?? innerHeight}px`;
    root.style.top = `${view?.offsetTop ?? 0}px`;
  };
  view?.addEventListener('resize', fit);
  view?.addEventListener('scroll', fit);
  window.addEventListener('resize', fit);
  shut = () => {
    shut = null;
    view?.removeEventListener('resize', fit);
    view?.removeEventListener('scroll', fit);
    window.removeEventListener('resize', fit);
    root.remove();
    void turn('landscape', () => shut === null);
    w.done();
  };
  const mine = shut;
  root.addEventListener('input', (e) => {
    const b = e.target as HTMLInputElement;
    w.set(b.dataset.field as WriterField, b.value);
    count();
  });
  root.addEventListener('focusin', (e) => {
    const at = (e.target as HTMLElement).dataset.field;
    if (at) root.dataset.at = at;
  });
  // タグを押しても、キーボードを閉じない
  root.addEventListener('pointerdown', (e) => { if ((e.target as Element).closest('[data-tag]')) e.preventDefault(); });
  root.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    if (b.classList.contains('wr-done')) return mine();
    if (b.dataset.sheet) w.setSheet(b.dataset.sheet as 'SING' | 'SHOW');
    else if (b.dataset.preset) w.usePreset(Number(b.dataset.preset));
    else if (b.dataset.tag) {
      box.setRangeText(`[${b.dataset.tag}]`, box.selectionStart, box.selectionEnd, 'end');
      w.set('text', box.value);
      box.focus();
      return count();
    }
    fill();
  });
  document.body.append(root);
  fill();
  fit();
  // キーボードは、押した流れの中で欄を選ばないと出ない端末がある
  const first = boxes.find((b) => b.dataset.field === field)!;
  first.focus({ preventScroll: true });
  first.setSelectionRange(first.value.length, first.value.length);
  void turn('portrait', () => shut === mine);
}
