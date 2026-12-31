/**
 * 特性・球種・リードのテスト（開発用、/trait-lab.html）。選んだ特性と能力で、試合のエンジンの打席をくり返し、何もないときと並べて見る。
 * アドレスで初めの値を決められる：bat・pit・cat=特性の記号、lead・sharp・control・contact・power=数、scene=場面、n=打席の数
 */
import { TRAIT_IDS, traitDef, type TraitId, type TraitRole } from '../core/traits';
import { LAB_ROWS, LAB_SCENES, labCount, labGame, type LabCount, type LabScene, type LabSetup } from './traitLabLogic';

const query = new URLSearchParams(location.search);
const panel = document.getElementById('panel')!;
const out = document.getElementById('out')!;
const traitSelect = (key: string, label: string, roles: readonly TraitRole[]): string => `<label class="wide">${label}<select data-k="${key}"><option value="">なし</option>${TRAIT_IDS
  .filter((id) => traitDef(id).roles.some((r) => roles.includes(r))).map((id) => `<option value="${id}" ${query.get(key) === id ? 'selected' : ''}>${traitDef(id).name}（${traitDef(id).tone === 'PLUS' ? '＋' : '−'}）</option>`).join('')}</select></label>`;
const slider = (key: string, label: string): string => `<label>${label}<input type="range" min="5" max="99" value="${query.get(key) ?? 55}" data-k="${key}"><output>${query.get(key) ?? 55}</output></label>`;
panel.innerHTML = `<h1>特性・球種・リードのテスト</h1>
  <h2>特性</h2>${traitSelect('bat', '打者', ['BAT'])}${traitSelect('pit', '投手', ['PIT'])}${traitSelect('cat', '捕手', ['CAT'])}
  <h2>能力</h2>${slider('lead', '捕手のリード')}${slider('sharp', '投手の変化球')}${slider('control', '投手の制球')}${slider('contact', '打者のミート')}${slider('power', '打者の長打力')}
  <h2>場面</h2><label class="wide">場面<select data-k="scene">${Object.entries(LAB_SCENES).map(([k, v]) => `<option value="${k}" ${query.get('scene') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
  <label class="wide">投手の利き腕<select data-k="arm"><option value="R">右</option><option value="L" ${query.get('arm') === 'L' ? 'selected' : ''}>左</option></select></label>
  <label class="wide">打席の数<select data-k="n">${[1000, 3000, 6000].map((n) => `<option ${query.get('n') === String(n) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  <button id="go">打席をくり返す</button>`;
panel.addEventListener('input', (ev) => {
  const el = ev.target as HTMLInputElement;
  if (el.type === 'range') el.nextElementSibling!.textContent = el.value;
});

const value = (k: string): string => panel.querySelector<HTMLInputElement>(`[data-k="${k}"]`)!.value;
const one = (k: string): TraitId[] => (value(k) ? [value(k) as TraitId] : []);

function draw(now: LabCount, base: LabCount, done: number): void {
  const types = [...new Set([...Object.keys(base.types), ...Object.keys(now.types)])];
  const share = (c: LabCount, t: string) => ((c.types[t] ?? 0) / Object.values(c.types).reduce((a, b) => a + b, 0)) * 100;
  const row = (label: string, a: number, b: number, text: (v: number) => string) =>
    `<tr><th>${label}</th><td>${text(b)}</td><td>${text(a)}</td><td class="${a > b ? 'up' : a < b ? 'down' : ''}">${a > b ? '▲' : a < b ? '▼' : ''} ${text(Math.abs(a - b))}</td></tr>`;
  out.innerHTML = `<table><thead><tr><th>${now.pa.toLocaleString()}打席${done < 1 ? `（${Math.round(done * 100)}%）` : ''}</th><th>もとの値</th><th>選んだ設定</th><th>差</th></tr></thead>
    <tbody>${LAB_ROWS.map((r) => row(r.label, r.of(now), r.of(base), r.text)).join('')}${types.map((t) => row(`${t}の割合`, share(now, t), share(base, t), (v) => `${v.toFixed(1)}%`)).join('')}</tbody></table>
    <p>「もとの値」は、同じ場面・同じ利き腕で、特性がなく、能力がすべて55の選手どうし。打率は、3,000打席で上下に約.015、6,000打席で約.011ずれるので、小さな差は打席を増やして見てください。</p>`;
}

async function run(): Promise<void> {
  const go = document.getElementById('go') as HTMLButtonElement;
  go.disabled = true;
  const same = { scene: value('scene') as LabScene, leftArm: value('arm') === 'L' };
  const setup: LabSetup = {
    ...same, bat: one('bat'), pit: one('pit'), cat: one('cat'), lead: Number(value('lead')),
    pitcher: { breaking: Number(value('sharp')), control: Number(value('control')) }, batter: { contact: Number(value('contact')), power: Number(value('power')) },
  };
  const [now, base] = [labCount(), labCount()];
  const games = Number(value('n')) / 20;
  for (let g = 0; g < games; g++) {
    labGame(setup, g, now);
    labGame(same, g, base);
    if (g % 5 === 4 || g === games - 1) {
      draw(now, base, (g + 1) / games);
      await new Promise((done) => setTimeout(done));
    }
  }
  go.disabled = false;
}
document.getElementById('go')!.addEventListener('click', () => void run());
void run();
