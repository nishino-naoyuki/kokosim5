/** デバッグ用ポータル（/debug.html）。左の一覧で選んだ確認ページを、右に開く。#の後ろに選んだ番地が入る */
import { DEBUG_GROUPS } from './debugPages';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const pages = DEBUG_GROUPS.flatMap((g) => g.pages);
const list = $('list');
const view = $<HTMLIFrameElement>('view');

list.innerHTML = DEBUG_GROUPS.map((g, i) => `<details ${i === 0 ? 'open' : ''}><summary>${g.title}${g.note ? `<small>${g.note}</small>` : ''}</summary>${g.pages
  .map((p) => `<a href="#${encodeURIComponent(p.url)}" data-url="${p.url.replace(/&/g, '&amp;')}">${p.name}${p.note ? `<small>${p.note}</small>` : ''}</a>`).join('')}</details>`).join('');

/** いま選んでいるページ。一覧にない番地は開かない */
const chosen = () => pages.find((p) => p.url === decodeURIComponent(location.hash.slice(1))) ?? pages[0];

function show(): void {
  const page = chosen();
  $('name').textContent = page.name;
  $('url').textContent = page.url;
  $<HTMLAnchorElement>('open').href = page.url;
  for (const a of list.querySelectorAll('a')) {
    const on = a.dataset.url === page.url;
    a.classList.toggle('on', on);
    if (on) a.closest('details')!.open = true;
  }
  // #だけが違うページへ移っても読み直すよう、枠を作り直して開く
  view.src = 'about:blank';
  setTimeout(() => { view.src = page.url; }, 30);
}

$('again').onclick = show;
$('copy').onclick = async () => {
  await navigator.clipboard.writeText(new URL(chosen().url, location.href).href);
  $('copy').textContent = 'コピーしました';
  setTimeout(() => { $('copy').textContent = 'URLをコピー'; }, 1500);
};
list.addEventListener('click', (ev) => {
  if ((ev.target as HTMLElement).closest('a.on')) show();
});
$<HTMLInputElement>('find').oninput = (ev) => {
  const word = (ev.target as HTMLInputElement).value.trim();
  for (const box of list.querySelectorAll('details')) {
    const whole = box.querySelector('summary')!.textContent!.includes(word);
    let hit = 0;
    for (const a of box.querySelectorAll('a')) {
      a.hidden = word !== '' && !whole && !a.textContent!.includes(word);
      a.style.display = a.hidden ? 'none' : '';
      if (!a.hidden) hit++;
    }
    box.style.display = hit ? '' : 'none';
    if (word) box.open = true;
  }
};
window.addEventListener('hashchange', show);
show();
