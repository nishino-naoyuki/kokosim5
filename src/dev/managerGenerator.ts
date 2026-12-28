/**
 * マネージャーの顔ジェネレータ（デバッグ用）。開発サーバーの /manager-generator.html で開く。ゲームの画面からは開けない。
 * 部品を選んだ結果はアドレスに残るので、そのアドレスを開けば同じ人になる。
 */
import { MANAGER_KEYS, MANAGER_OPTIONS, managerHairClash, managerPartsFromSeed, type ManagerKey, type ManagerParts } from '../core/manager';
import {
  composeManager, loadManagerSheets, MANAGER_FIT, MANAGER_MOODS, type ManagerFit, type ManagerMood, type ManagerOutfit,
} from '../render/managerPortrait';

const LABELS: Record<ManagerKey, string> = {
  outline: '輪郭', eye: '目', brow: '眉', nose: '鼻', mouth: '口', hairFront: '前髪', hairBack: '後ろ髪', glasses: '眼鏡', accessory: '髪飾り',
  skin: '肌の色', hairColor: '髪の色', iris: '瞳の色', mark: 'ほくろ',
};
const OUTFITS: [ManagerOutfit, string][] = [['SUMMER', '夏の制服'], ['WINTER', '冬の制服'], ['JERSEY', 'ジャージ']];
const MOODS = Object.entries(MANAGER_MOODS).map(([key, m]) => [key as ManagerMood, m.label] as const);
const FIT_RANGE: Record<keyof ManagerFit, [string, number, number, number]> = {
  headScale: ['頭の大きさ', 1.2, 2, 0.01], chinY: ['あご先の高さ', 150, 240, 1], eyeLevel: ['目の高さ', 0.35, 0.55, 0.005],
  noseLevel: ['鼻の高さ', 0.3, 0.6, 0.005], mouthLevel: ['口の高さ', 0.5, 0.8, 0.005], eyeScale: ['目の大きさ', 0.45, 0.9, 0.01],
  eyeGap: ['目の間', 75, 115, 1], browScale: ['眉の大きさ', 0.4, 0.8, 0.01], browLift: ['眉の高さ', 20, 50, 1],
  noseScale: ['鼻の大きさ', 0.2, 0.6, 0.01], mouthScale: ['口の大きさ', 0.2, 0.5, 0.01], hairWidth: ['前髪の幅', 1, 1.3, 0.01],
  hairHeight: ['前髪の長さ', 0.8, 1.15, 0.01], hairLift: ['髪の高さ', 0, 30, 1], backScale: ['後ろ髪の大きさ', 0.8, 1.2, 0.01],
};
/** 一覧に出す、頭のまわり [左, 上, 一辺] */
const HEAD = [68, 20, 530] as const;
const FACE = [103, 58, 460] as const;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]) => {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
};
const message = (text: string) => { $('message').textContent = text; };
const newSeed = () => Math.random().toString(36).slice(2, 12);

const start = new URLSearchParams(location.hash.slice(1));
let seed = start.get('seed') || newSeed();
let outfit = OUTFITS.find(([k]) => k === start.get('outfit'))?.[0] ?? 'SUMMER';
let mood = MOODS.find(([k]) => k === start.get('mood'))?.[0] ?? 'NORMAL';
let parts = managerPartsFromSeed(seed);
for (const key of MANAGER_KEYS) {
  const n = Number(start.get(key) ?? NaN);
  if (Number.isInteger(n) && n >= 0 && n < MANAGER_OPTIONS[key].length) parts[key] = n;
}
const locked = new Set<ManagerKey>();
const fit: ManagerFit = { ...MANAGER_FIT };
/** 右側に並べるもの */
let listing: ManagerKey | 'CROWD' | 'MOODS' = 'CROWD';
let crowd: string[] = [];

const person = async (p: ManagerParts, m = mood) => composeManager(await loadManagerSheets(p, outfit), p, { outfit, mood: m, fit });

function copyTo(canvas: HTMLCanvasElement, source: HTMLCanvasElement, [x, y, side]: readonly [number, number, number]): HTMLCanvasElement {
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, x, y, side, side, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const selects = {} as Record<ManagerKey, HTMLSelectElement>;
/** 描いている間に次の操作があれば、古いほうをやめる */
let turn = 0;

async function drawPerson(now: number): Promise<void> {
  const image = await person(parts);
  if (now !== turn) return;
  const big = $<HTMLCanvasElement>('big');
  [big.width, big.height] = [image.width, image.height];
  big.getContext('2d')!.drawImage(image, 0, 0);
  for (const c of $('small').querySelectorAll('canvas')) copyTo(c, image, FACE);
  for (const key of MANAGER_KEYS) selects[key].value = String(parts[key]);
  $<HTMLInputElement>('seed').value = seed;
  for (const [id, value] of [['outfit', outfit], ['mood', mood]]) for (const b of $(id).querySelectorAll('button')) {
    b.classList.toggle('on', b.value === value);
    b.setAttribute('aria-pressed', String(b.value === value));
  }
  message(managerHairClash(parts) ? 'この前髪・後ろ髪・髪飾りの組み合わせは、ゲームでは出ません。' : '');
  const q = new URLSearchParams({ seed, outfit, mood });
  const own = managerPartsFromSeed(seed);
  for (const key of MANAGER_KEYS) if (own[key] !== parts[key]) q.set(key, String(parts[key]));
  history.replaceState(null, '', `#${q}`);
}

async function drawGrid(now: number): Promise<void> {
  type Cell = { p: ManagerParts; label: string; on: boolean; choose: () => void; mood?: ManagerMood };
  const key = listing;
  const cells: Cell[] = key === 'CROWD'
    ? crowd.map((s, i) => ({ p: managerPartsFromSeed(s), label: String(i + 1), on: s === seed, choose: () => { seed = s; parts = managerPartsFromSeed(s); draw(); } }))
    : key === 'MOODS'
      ? MOODS.map(([m, label]) => ({ p: parts, label, mood: m, on: m === mood, choose: () => { mood = m; draw(); } }))
      : MANAGER_OPTIONS[key].map((name, i) => ({ p: { ...parts, [key]: i }, label: `${i + 1} ${name}`, on: parts[key] === i, choose: () => { parts[key] = i; draw(); } }));
  $('many-title').textContent = key === 'CROWD' ? 'ランダムな24人' : key === 'MOODS' ? 'この人の全表情' : `${LABELS[key]}（${MANAGER_OPTIONS[key].length}種類）`;
  const buttons: HTMLButtonElement[] = [];
  for (const c of cells) {
    const image = await person(c.p, c.mood);
    if (now !== turn) return;
    buttons.push(el('button', { onclick: c.choose, className: c.on ? 'now' : '' }, copyTo(el('canvas', { width: 224, height: 224 }), image, HEAD), el('span', {}, c.label)));
  }
  $('grid').replaceChildren(...buttons);
}

let queued = 0;
/** 続けて操作しても、描き直しは1回にまとめる */
function draw(): void {
  cancelAnimationFrame(queued);
  queued = requestAnimationFrame(() => {
    const now = ++turn;
    drawPerson(now).then(() => drawGrid(now)).catch((e: Error) => message(e.message));
  });
}

function reroll(): void {
  const next = managerPartsFromSeed(seed);
  for (const key of MANAGER_KEYS) if (!locked.has(key)) parts[key] = next[key];
  draw();
}

for (const size of [132, 66]) $('small').append(el('canvas', { width: size, height: size }));
for (const [value, label] of OUTFITS) $('outfit').append(el('button', { value, onclick: () => { outfit = value; draw(); } }, label));
for (const [value, label] of MOODS) $('mood').append(el('button', { value, onclick: () => { mood = value; draw(); } }, label));

for (const key of MANAGER_KEYS) {
  const n = MANAGER_OPTIONS[key].length;
  const step = (d: number) => () => { parts[key] = (parts[key] + d + n) % n; draw(); };
  selects[key] = el('select', { ariaLabel: LABELS[key], onchange: () => { parts[key] = Number(selects[key].value); draw(); } },
    ...MANAGER_OPTIONS[key].map((name, i) => el('option', { value: String(i) }, `${i + 1} ${name}`)));
  const lock = el('input', { type: 'checkbox', title: 'ランダムでも変えない', ariaLabel: `${LABELS[key]}を変えない` });
  lock.onchange = () => { if (lock.checked) locked.add(key); else locked.delete(key); };
  $('parts').append(el('div', { className: 'row' },
    el('button', { className: 'name', title: '全種類を並べる', onclick: () => { listing = key; draw(); } }, LABELS[key]),
    el('button', { onclick: step(-1), ariaLabel: `前の${LABELS[key]}` }, '◀'),
    selects[key],
    el('button', { onclick: step(1), ariaLabel: `次の${LABELS[key]}` }, '▶'),
    lock));
}

function drawFit(): void {
  $('fit').replaceChildren(...(Object.keys(FIT_RANGE) as (keyof ManagerFit)[]).map((key) => {
    const [label, min, max, by] = FIT_RANGE[key];
    const value = el('output', {}, String(fit[key]));
    const input = el('input', { type: 'range', min: String(min), max: String(max), step: String(by) });
    input.value = String(fit[key]);
    input.oninput = () => { fit[key] = Number(input.value); value.textContent = input.value; draw(); };
    return el('label', { className: 'fit' }, label, input, value);
  }));
}

const meet = () => { crowd = Array.from({ length: 24 }, newSeed); };
$<HTMLInputElement>('seed').onchange = (e) => { seed = (e.target as HTMLInputElement).value.trim() || newSeed(); reroll(); };
$('random').onclick = () => { seed = newSeed(); reroll(); };
$('reset').onclick = () => { parts = managerPartsFromSeed(seed); draw(); };
$('show-many').onclick = () => { listing = 'CROWD'; meet(); draw(); };
$('show-moods').onclick = () => { listing = 'MOODS'; draw(); };
$('fit-reset').onclick = () => { Object.assign(fit, MANAGER_FIT); drawFit(); draw(); };
$('copy').onclick = async () => {
  const lines = MANAGER_KEYS.map((key) => `${LABELS[key]}: ${parts[key] + 1} ${MANAGER_OPTIONS[key][parts[key]]}`);
  const moved = (Object.keys(FIT_RANGE) as (keyof ManagerFit)[]).filter((key) => fit[key] !== MANAGER_FIT[key]).map((key) => `調整 ${FIT_RANGE[key][0]}（${key}）: ${fit[key]}`);
  const text = [`顔の番号: ${seed}`, ...lines, ...moved, location.href].join('\n');
  try {
    await navigator.clipboard.writeText(text);
    message('設定をコピーしました');
  } catch {
    message(`コピーできなかったので、ここに表示します\n${text}`);
  }
};
$('save').onclick = async () => {
  el('a', { href: (await person(parts)).toDataURL('image/png'), download: `manager_${seed}.png` }).click();
  message('画像を保存しました');
};

drawFit();
meet();
draw();
