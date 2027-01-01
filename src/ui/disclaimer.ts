/** ゲームを開いたときに、題字の前に出す断り書き */
const TEXT = ['このゲームはフィクションです', '実在する団体・企業・球場・人物とは関係ありません。', 'ご了承ください'];

/** 画面を押すと消える。確認用のページ（/?debug=…）では出さない */
export function showDisclaimer(stage: HTMLElement): void {
  if (new URLSearchParams(location.search).has('debug')) return;
  const el = document.createElement('div');
  el.className = 'disclaimer';
  el.setAttribute('role', 'button');
  el.tabIndex = 0;
  el.innerHTML = `<p>${TEXT.map((t) => `<span>${t}</span>`).join('')}</p><small>画面を押すと進みます</small>`;
  const close = () => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 450);
  };
  el.addEventListener('click', close, { once: true });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') close(); });
  stage.append(el);
  el.focus();
}
