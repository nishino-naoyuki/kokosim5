/** 開発用：画面を順に押して、文字や押す所の大きさを測る。保存は止めておく */
import { audit } from './sizeAudit';
export async function start(): Promise<void> {
  Storage.prototype.setItem = () => {};
  const w = window as unknown as Record<string, unknown>;
  const wait = (t: number) => new Promise((r) => setTimeout(r, t));
  w.A = audit;
  w.G = async (h: string, t = 700) => { if (h) location.hash = h; await wait(t); return JSON.stringify(audit()); };
  w.C = async (sel: string, i = 0, t = 500) => {
    const el = [...document.querySelectorAll<HTMLElement>(sel)].at(i);
    if (!el) return `なし ${sel}`;
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await wait(t);
    return JSON.stringify(audit());
  };
  /** 相手を選び、オーダー・確認を経て試合開始の場面へ */
  w.toOpening = async () => {
    const press = w.C as (sel: string, i?: number, t?: number) => Promise<string>;
    location.hash = '#/match';
    await wait(900);
    if (document.querySelector('[data-act=opp-pick]')) { await press('[data-act=opp-pick]', 2); await press('.bd-btns .btn-playball', -1, 1000); }
    await press('[data-act=prematch-confirm]', 0, 600);
    // じゃんけん。あいこなら続け、勝てば後攻を選ぶ
    for (let i = 0; i < 20 && document.querySelector('[data-act=toss-hand]'); i++) await press('[data-act=toss-hand]', i % 3, 200);
    if (document.querySelector('[data-act=toss-turn]')) await press('[data-act=toss-turn]', 1, 200);
    await press('[data-act=toss-done]', 0, 600);
    return press('[data-act=start-playball]', 0, 4000);
  };
  /** 整列を飛ばして、1球目の前まで */
  w.toMatch = async () => { await (w.toOpening as () => Promise<string>)(); await (w.C as (s: string, i: number, t: number) => Promise<string>)('.opening-screen', 0, 1000); for (let i = 0; i < 3 && document.querySelector('.opening-screen'); i++) await (w.C as (s: string, i: number, t: number) => Promise<string>)('.opening-screen', 0, 1500); await wait(4500); return JSON.stringify(audit()); };
  /** 試合以外の全画面・全タブをまとめて測る。問題があったところだけを返す */
  w.sweep = async () => {
    const out: Record<string, unknown> = {};
    const note = (k: string) => { const r = audit(); if (Object.keys(r).length) out[k] = r; };
    for (const id of ['title', 'main', 'players', 'training', 'order', 'facility', 'records', 'setup', 'entrance', 'graduation']) {
      location.hash = `#/${id}`;
      await wait(id === 'records' ? 900 : 350);
      note(id);
      const n = document.querySelectorAll('.tabset button').length;
      for (let i = 0; i < n && n < 40; i++) {
        const b = document.querySelectorAll<HTMLElement>('.tabset button')[i];
        if (!b || b.classList.contains('on')) continue;
        const label = b.textContent?.trim();
        b.click();
        await wait(180);
        note(`${id}/${label}`);
      }
    }
    return JSON.stringify(out);
  };
  await wait(700);
}
