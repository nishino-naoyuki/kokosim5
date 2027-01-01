/**
 * スマホでの全画面表示。
 * ブラウザの決まりで、開いただけでは全画面にできないので、最初に画面を押したときに切り替える。
 * 画面の右上のボタンで、やめる・戻すを選べる。ボタンでやめたら、またボタンを押すまで自動では戻さない。
 * 指で操作する端末で、ブラウザが全画面に対応しているときだけ働く（iPhone の Safari は対応していない）。
 * ボタンは、画面を描き直しても消えないように、#app の外に置く。
 * Android のアプリ版は、初めから全画面で開くので、ボタンも自動の切り替えも出さない。
 */
import { Capacitor } from '@capacitor/core';

const ICON = {
  enter: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  exit: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
};

export function mountFullscreenButton(stage: HTMLElement): void {
  if (Capacitor.isNativePlatform()) return;
  if (!document.fullscreenEnabled || !matchMedia('(pointer: coarse)').matches) return;
  const btn = document.createElement('button');
  btn.id = 'fullscreen-btn';
  btn.type = 'button';
  let auto = true;
  const sync = (): void => {
    const on = Boolean(document.fullscreenElement);
    const label = on ? '全画面をやめる' : '全画面にする';
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${on ? ICON.exit : ICON.enter}"/></svg>`;
  };
  btn.addEventListener('click', () => {
    auto = !document.fullscreenElement;
    // 断られたときは、今の表示のまま続ける
    (auto ? document.documentElement.requestFullscreen() : document.exitFullscreen()).catch(() => undefined);
  });
  document.addEventListener('click', (ev) => {
    if (!auto || document.fullscreenElement) return;
    // 入力欄や選択欄は、開いた一覧やキーボードが閉じてしまうので、次に押すのを待つ
    if ((ev.target as Element).closest('#fullscreen-btn, input, select, textarea')) return;
    document.documentElement.requestFullscreen().catch(() => undefined);
  }, true);
  // 「戻る」の操作などで全画面が終わったときも、絵を合わせる
  document.addEventListener('fullscreenchange', sync);
  sync();
  stage.append(btn);
  document.documentElement.classList.add('can-fs');
}
