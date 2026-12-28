/**
 * 今の画面の、文字・押す所・画像の実寸（px）を測る（開発用）。
 * 開発サーバーで `(await import('/src/dev/sizeAudit.ts')).audit()` として使う。
 */
export interface AuditOptions { text?: number; tap?: number; image?: number }

export function audit({ text = 12, tap = 44, image = 40 }: AuditOptions = {}): Record<string, string[]> {
  const root = document.getElementById('viewport-stage')!;
  const k = root.getBoundingClientRect().height / root.offsetHeight;
  const vw = innerWidth;
  const vh = innerHeight;
  const name = (el: Element) => `${el.tagName.toLowerCase()}${el.getAttribute('class') ? `.${el.getAttribute('class')!.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`;
  const hidden = (el: Element) => {
    for (let e: Element | null = el; e && e !== root; e = e.parentElement) {
      const c = getComputedStyle(e);
      if (c.visibility === 'hidden' || c.display === 'none' || Number(c.opacity) < 0.05) return true;
    }
    return false;
  };
  const found: Record<string, Map<string, string>> = { 小さい文字: new Map(), 押す所が小さい: new Map(), 画像が小さい: new Map(), 切れている: new Map(), 画面の外: new Map() };
  const add = (kind: string, key: string, v: string) => { if (!found[kind].has(key)) found[kind].set(key, v); };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const s = walker.currentNode.textContent!.trim();
    const el = walker.currentNode.parentElement!;
    if (!s || el.tagName === 'OPTION' || el.tagName === 'STYLE' || el.tagName === 'SCRIPT') continue;
    const range = document.createRange();
    range.selectNodeContents(walker.currentNode);
    const r = range.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw || hidden(el)) continue;
    const svg = el instanceof SVGElement ? el.closest('svg') ?? null : null;
    const zoom = svg ? svg.getScreenCTM()?.a ?? k : k;
    const px = parseFloat(getComputedStyle(el).fontSize) * (svg ? (el as unknown as SVGGraphicsElement).getScreenCTM?.()?.a ?? zoom : k);
    if (px < text - 0.1) add('小さい文字', name(el), `${name(el)} ${px.toFixed(1)}px「${s.slice(0, 16)}」`);
    // 親の枠で切られていないか（縦に送る入れ物の中は、横だけを見る）
    for (let e: Element | null = el; e && e !== root; e = e.parentElement) {
      const c = getComputedStyle(e);
      const b = e.getBoundingClientRect();
      const cutX = c.overflowX !== 'visible' && (r.right > b.right + 1.5 || r.left < b.left - 1.5);
      const cutY = c.overflowY === 'hidden' && (r.bottom > b.bottom + 3 * k || r.top < b.top - 3 * k);
      if (cutX || cutY) { add('切れている', name(el), `${name(el)} in ${name(e)}「${s.slice(0, 16)}」`); break; }
      if (/auto|scroll/.test(c.overflowY + c.overflowX)) break;
    }
    if (r.right > vw + 1 || r.left < -1) add('画面の外', name(el), `${name(el)}「${s.slice(0, 16)}」`);
  }
  for (const el of root.querySelectorAll('button, select, input, a[href], [data-act]')) {
    const r = el.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > vh || hidden(el) || (el as HTMLInputElement).type === 'hidden') continue;
    if (Math.min(r.width, r.height) < tap - 0.5) add('押す所が小さい', name(el), `${name(el)} ${r.width.toFixed(0)}×${r.height.toFixed(0)}「${(el.textContent ?? '').trim().slice(0, 12)}」`);
  }
  for (const el of root.querySelectorAll('img, svg')) {
    if (el.parentElement?.closest('svg')) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > vh || hidden(el)) continue;
    if (Math.max(r.width, r.height) < image - 0.5) add('画像が小さい', name(el) + name(el.parentElement!), `${name(el)} in ${name(el.parentElement!)} ${r.width.toFixed(0)}×${r.height.toFixed(0)}`);
  }
  return Object.fromEntries(Object.entries(found).filter(([, m]) => m.size).map(([key, m]) => [key, [...m.values()]]));
}
