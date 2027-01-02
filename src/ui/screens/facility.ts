import { sfx } from '../../audio/sfx';
import { FACILITY_ITEMS, MAX_GROWTH_BONUS, ON_GROUND, effectRows, effectText, growthPreview, type FacilityCategory, type FacilityItem } from '../../core/facilities';
import { SCOUT_TABLE, type ScoutTier } from '../../core/newcomers';
import { game, type GameState, hireScout, nextEntrance, touch } from '../../game/state';
import { go, registerActions, requestRender, shell, toast } from '../core';
import { esc, facilityImg, yen } from '../format';
import { showItemOnGround } from './main';

const CAT_LABEL: Record<FacilityCategory, string> = {
  ALL: '全部',
  PHYSICAL: '体づくり',
  TECH: '技術',
  GROUND: 'グラウンド',
  CARE: '体調ケア',
  OTHER: 'その他',
};

/** 一覧の上のタブ。6つが1段に収まる長さにする */
const CAT_TAB: Record<FacilityCategory, string> = { ALL: '全部', PHYSICAL: '体力', TECH: '技術', GROUND: '整備', CARE: 'ケア', OTHER: 'その他' };

const CAT_BADGE: Record<Exclude<FacilityCategory, 'ALL'>, string> = {
  CARE: 'green',
  PHYSICAL: 'pink',
  GROUND: 'navy',
  TECH: 'red',
  OTHER: 'gold',
};

type SortBy = 'KANA' | 'PRICE_ASC' | 'PRICE_DESC' | 'CAT';
type FilterBy = 'ALL' | 'UNOWNED' | 'OWNED';
let page: 'ITEMS' | 'SCOUT' = 'ITEMS';
let cat: FacilityCategory = 'ALL';
let sortBy: SortBy = 'KANA';
let filterBy: FilterBy = 'ALL';
let selected: string | null = null;

const SORTS: [SortBy, string][] = [['KANA', 'あいうえお順'], ['PRICE_ASC', '安い順'], ['PRICE_DESC', '高い順'], ['CAT', 'ジャンル順']];
const FILTERS: [FilterBy, string][] = [['ALL', 'すべて'], ['UNOWNED', '未購入'], ['OWNED', '購入済み']];

function filteredItems(): FacilityItem[] {
  const owned = new Set(game().facilities);
  return FACILITY_ITEMS.filter((it) => (cat === 'ALL' ? true : it.category === cat))
    .filter((it) => (filterBy === 'UNOWNED' ? !owned.has(it.id) : filterBy === 'OWNED' ? owned.has(it.id) : true))
    .slice()
    .sort((a, b) => {
      if (sortBy === 'PRICE_ASC') return a.price - b.price;
      if (sortBy === 'PRICE_DESC') return b.price - a.price;
      if (sortBy === 'CAT') return a.category.localeCompare(b.category);
      return a.kana.localeCompare(b.kana, 'ja');
    });
}

const priceText = (it: FacilityItem): string => `${yen(it.price)}${it.monthly ? '/月' : ''}`;

function itemsPage(): string {
  const s = game();
  const items = filteredItems();
  const cur = items.find((x) => x.id === selected) ?? items[0];
  const has = (it: FacilityItem) => s.facilities.includes(it.id);
  const options = <T extends string>(all: [T, string][], now: T) => all.map(([k, l]) => `<option value="${k}" ${k === now ? 'selected' : ''}>${l}</option>`).join('');
  const rows = items.map((it) => `<button class="bd-row fc-row ${has(it) ? 'owned' : s.funds < it.price ? 'poor' : ''} ${it === cur ? 'sel-a' : ''}" data-act="fac-pick" data-id="${it.id}">
      ${facilityImg(it.id, 'fc-ic')}<span class="bd-name">${esc(it.name)}</span><span class="fc-pr">${has(it) ? (it.monthly ? '契約中' : '購入済み') : it.effect ? priceText(it) : '準備中'}</span></button>`).join('');
  let detail = '<div class="bd-none">当てはまる道具はありません</div>';
  let buy = '';
  if (cur) {
    const left = s.funds - cur.price;
    // ほかの道具と合わせて上限に届き、書いてある分だけ伸びない能力を知らせる
    const over = has(cur) ? [] : growthPreview(cur, s.facilities, s.date.month).filter((g) => g.after - g.before < cur.effect!.growth!.bonus - 1e-9);
    const p = (v: number) => `+${Math.round(v * 100)}%`;
    const capped = over.length ? `<div class="fc-cap">道具の効果は合計${p(MAX_GROWTH_BONUS)}までです。${over.slice(0, 3).map((g) => `${g.label} ${p(g.before)}→${p(g.after)}`).join('、')}${over.length > 3 ? ' など' : ''}</div>` : '';
    const rows = effectRows(cur);
    const owned = has(cur);
    const effect = rows.length
      ? rows.map((r) => `<div class="fc-eff"><div><small>${esc(r.when)}</small>${esc(r.what)}</div><b>${r.value}</b></div>`).join('')
      : `<div class="fc-eff soon">${esc(effectText(cur))}</div>`;
    detail = `<div class="fc-photo cat-${cur.category.toLowerCase()}"><span class="badge ${CAT_BADGE[cur.category]}">${CAT_LABEL[cur.category]}</span>${facilityImg(cur.id, '', cur.name)}${owned ? `<span class="fc-stamp">${cur.monthly ? '契約中' : '購入済み'}</span>` : ''}</div>
      <div class="fc-side"><div class="fc-info pane-scroll"><h3>${esc(cur.name)}</h3><div class="fc-lab">効果</div>${effect}${capped}<p>${esc(cur.detail)}</p></div>`;
    const price = `<div class="fc-price"><span>値段</span><b>${yen(cur.price)}</b>${cur.monthly ? '<small>毎月</small>' : ''}</div>`;
    buy = owned
      ? `${cur.monthly ? `${price}<button class="btn" data-act="fac-cancel" data-id="${cur.id}">解約する</button>` : ''}${ON_GROUND.has(cur.id) ? `<button class="btn primary" data-act="fac-see" data-id="${cur.id}">グラウンドで見る ▶</button>` : cur.monthly ? '' : '<div class="fc-own">部室に置いて、毎日使っています</div>'}`
      : !cur.effect ? `${price}<div class="fc-own soon">準備中</div>`
      : `<div>${price}<div class="fc-left ${left < 0 ? 'dg' : ''}">${left < 0 ? `あと${yen(-left)}足りません` : `購入後の部費 ${yen(left)}`}</div></div>
         <button class="btn gold" data-act="fac-buy" data-id="${cur.id}" ${left < 0 ? 'disabled' : ''}>${left < 0 ? '部費不足' : cur.monthly ? '契約する' : '購入する'}</button>`;
    detail += `<div class="fc-buy">${buy}</div></div>`;
  }
  return `<div class="board fc-board">
    <div class="bd-panel">
      <div class="fc-filter"><div class="tabset">${(Object.keys(CAT_LABEL) as FacilityCategory[]).map((c) => `<button class="${cat === c ? 'on' : ''}" data-act="fac-cat" data-v="${c}" title="${CAT_LABEL[c]}">${CAT_TAB[c]}</button>`).join('')}</div></div>
      <div class="bd-bench pane-scroll">${rows}</div>
      <div class="fc-sel"><select aria-label="絞り込み" data-fac="filter">${options(FILTERS, filterBy)}</select><select aria-label="並べ方" data-fac="sort">${options(SORTS, sortBy)}</select></div>
    </div>
    <div class="bd-panel fc-detail">${detail}</div>
  </div>`;
}

const SCOUT_TEXT: Record<ScoutTier, [string, string]> = {
  NONE: ['🏫', '追加費用なし。学校の名声に見合った新入生が入部します。'],
  REGIONAL: ['🚲', '県内のシニア・ボーイズを調べます。努力家が見つかりやすくなります。'],
  NATIONAL: ['🚄', '全国から有望な選手を探します。基準の戦力+10相当で入部します。'],
  ELITE: ['🌟', '天才肌、または特殊能力を持つ特級の新入生が、必ず1人入部します。'],
};

/** いつ、いくら払うか */
function scoutHint(s: GameState): string {
  const { annualCost } = SCOUT_TABLE[s.scout];
  if (!annualCost) return '契約した時と、翌年からの毎年4月8日に、1年分を払います';
  const next = nextEntrance(s);
  const pay = (s.scoutPaid ?? 0) >= next ? next + 1 : next;
  return `次の支払いは<b>${pay}年4月8日に${yen(annualCost)}</b>（足りなければ契約終了）`;
}

function scoutPage(): string {
  const s = game();
  return `<div class="fc-scouts">${(Object.keys(SCOUT_TEXT) as ScoutTier[]).map((tier) => {
    const info = SCOUT_TABLE[tier];
    const active = s.scout === tier;
    const poor = !active && info.annualCost > s.funds;
    return `<div class="fc-scout ${active ? 'on' : ''}"><span class="fc-big">${SCOUT_TEXT[tier][0]}</span><b>${esc(info.label)}</b><span class="fc-cost">${yen(info.annualCost)}<small> / 年</small></span><p>${SCOUT_TEXT[tier][1]}</p>
      <button class="btn ${active ? 'primary' : 'gold'}" data-act="fac-scout" data-tier="${tier}" ${active || poor ? 'disabled' : ''}>${active ? '✔ 契約中' : poor ? '部費不足' : tier === 'NONE' ? '契約をやめる' : '契約する'}</button></div>`;
  }).join('')}</div><div class="fc-hint">${scoutHint(s)}</div>`;
}

export function renderFacility(): string {
  const s = game();
  const tabBtn = (v: typeof page, label: string) => `<button class="${page === v ? 'on' : ''}" data-act="fac-page" data-v="${v}">${label}</button>`;
  const body = `<div class="fit"><div class="rec">
    <div class="fc-bar"><div class="tabset">${tabBtn('ITEMS', `🧰 道具・設備（${s.facilities.length}/${FACILITY_ITEMS.length}）`)}${tabBtn('SCOUT', '🕴️ スカウト')}</div><div class="fc-funds"><span>部費</span><b>${yen(s.funds)}</b></div></div>
    <div class="rec-body">${page === 'ITEMS' ? itemsPage() : scoutPage()}</div>
  </div></div>`;
  return shell('facility', null, body);
}

export function bindFacility(root: HTMLElement): void {
  root.querySelectorAll<HTMLSelectElement>('[data-fac]').forEach((sel) => sel.addEventListener('change', () => {
    if (sel.dataset.fac === 'sort') sortBy = sel.value as SortBy;
    else filterBy = sel.value as FilterBy;
    requestRender();
  }));
}

registerActions({
  'fac-page': (el) => {
    page = el.dataset.v as typeof page;
    requestRender();
  },
  'fac-cat': (el) => {
    cat = el.dataset.v as FacilityCategory;
    requestRender();
  },
  'fac-pick': (el) => {
    selected = el.dataset.id!;
    requestRender();
  },
  'fac-buy': (el) => {
    const s = game();
    const it = FACILITY_ITEMS.find((x) => x.id === el.dataset.id);
    if (!it?.effect) return;
    if (s.facilities.includes(it.id)) return;
    if (s.funds < it.price) {
      sfx.play('ui_error', { channel: 'UI' });
      return toast('部費が足りません');
    }
    sfx.play('buy', { waitMs: 1000 });
    s.funds -= it.price;
    s.facilities.push(it.id);
    s.log.unshift(`📦 設備「${it.name}」を導入しました（-${yen(it.price)}）`);
    touch();
    toast(`「${it.name}」を購入しました！`);
    requestRender();
  },
  'fac-see': (el) => {
    showItemOnGround(el.dataset.id!);
    go('main');
  },
  'fac-cancel': (el) => {
    const s = game();
    const it = FACILITY_ITEMS.find((x) => x.id === el.dataset.id && x.monthly);
    if (!it) return;
    s.facilities = s.facilities.filter((id) => id !== it.id);
    s.log.unshift(`📦 「${it.name}」を解約しました`);
    touch();
    toast(`「${it.name}」を解約しました`);
    requestRender();
  },
  'fac-scout': (el) => {
    const s = game();
    const tier = el.dataset.tier as ScoutTier;
    if (!hireScout(s, tier)) {
      sfx.play('ui_error', { channel: 'UI' });
      return toast('スカウト契約に必要な部費が足りません');
    }
    sfx.play(tier === 'NONE' ? 'ui_ok' : 'buy', { waitMs: 1000 });
    touch();
    toast(tier === 'NONE' ? 'スカウトとの契約をやめました（払った分は戻りません）' : `${SCOUT_TABLE[tier].label}と契約しました！来春4月8日の新入生に反映されます`);
    requestRender();
  },
});
