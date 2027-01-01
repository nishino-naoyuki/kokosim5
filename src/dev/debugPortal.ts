/** デバッグ用ポータル（/debug.html）。左の一覧で選んだ確認ページを、右に開く。#の後ろに選んだ番地が入る。球場の選択は、この端末に残す */
import { stadiumName } from '../render/stadiumName';
import { getAllStadiumCatalog } from '../render/stadium';
import { findStadiums, tourPrefecture } from '../render/stadiumTour';
import { DEBUG_GROUPS } from './debugPages';
import { takesStadium, withStadium } from './debugStadium';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const pages = DEBUG_GROUPS.flatMap((g) => g.pages);
const list = $('list');
const view = $<HTMLIFrameElement>('view');

list.innerHTML = DEBUG_GROUPS.map((g, i) => `<details ${i === 0 ? 'open' : ''}><summary>${g.title}${g.note ? `<small>${g.note}</small>` : ''}</summary>${g.pages
  .map((p) => `<a href="#${encodeURIComponent(p.url)}" data-url="${p.url.replace(/&/g, '&amp;')}">${p.name}${p.note ? `<small>${p.note}</small>` : ''}</a>`).join('')}</details>`).join('');

const STADIUM_KEY = 'kokosim5.debug.stadium';
const stadium = $<HTMLSelectElement>('stadium');
// 同じ球場が2つの役で並んでいることがあるので、名前で1つにする
const stadiums = [...new Map(getAllStadiumCatalog().map((e) => [e.spec.name, e])).values()];
/** 言葉（球場名か都道府県）で絞って並べる。選んでいる球場は、絞っても残す */
function listStadiums(word: string, picked: string): void {
  const hit = new Set(findStadiums(stadiums, '', word));
  const shown = stadiums.filter((e, i) => hit.has(i) || (word !== '' && tourPrefecture(e).includes(word)) || e.spec.name === picked);
  stadium.innerHTML = '<option value="">ページごとの球場（ふつうは由子園）</option>' + [...new Set(shown.map((e) => e.category))]
    .map((c) => `<optgroup label="${c}">${shown.filter((e) => e.category === c).map((e) => `<option value="${e.spec.name}">${e.prefecture}：${stadiumName(e.spec)}</option>`).join('')}</optgroup>`).join('');
  stadium.value = picked;
  // 残してあった球場が、もう一覧にないとき
  if (stadium.selectedIndex < 0) stadium.value = '';
}
listStadiums('', localStorage.getItem(STADIUM_KEY) ?? '');
$<HTMLInputElement>('stadium-find').oninput = (ev) => listStadiums((ev.target as HTMLInputElement).value.trim(), stadium.value);

/** いま選んでいるページ。一覧にない番地は開かない */
const chosen = () => pages.find((p) => p.url === decodeURIComponent(location.hash.slice(1))) ?? pages[0];

/** 選んだ球場を入れた、実際に開く番地 */
const address = () => withStadium(chosen().url, stadium.value);

function show(): void {
  const page = chosen();
  const url = address();
  $('stadium-note').hidden = !stadium.value || takesStadium(page.url);
  $('name').textContent = page.name;
  $('url').textContent = decodeURIComponent(url);
  $<HTMLAnchorElement>('open').href = url;
  for (const a of list.querySelectorAll('a')) {
    const on = a.dataset.url === page.url;
    a.classList.toggle('on', on);
    if (on) a.closest('details')!.open = true;
  }
  // #だけが違うページへ移っても読み直すよう、枠を作り直して開く
  view.src = 'about:blank';
  setTimeout(() => { view.src = url; }, 30);
}

$('again').onclick = show;
stadium.onchange = () => {
  localStorage.setItem(STADIUM_KEY, stadium.value);
  if (takesStadium(chosen().url)) show();
  else $('stadium-note').hidden = !stadium.value;
};
$('copy').onclick = async () => {
  await navigator.clipboard.writeText(new URL(address(), location.href).href);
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
