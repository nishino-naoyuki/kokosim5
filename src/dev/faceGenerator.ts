/**
 * 顔ジェネレータ（デバッグ用）。開発サーバーの /face-generator.html で開く。ゲームの画面からは開けない。
 * 部品を選んだ結果はアドレスに残るので、そのアドレスを開けば同じ顔になる。
 */
import { PERSONALITY_TABLE } from '../core/constants';
import { generateFaceSeed } from '../core/face';
import { FACE_KEYS, FACE_OPTIONS, facePartsFromSeed, type FaceKey, type FaceParts, type FaceTraits } from '../core/faceParts';
import { Rng } from '../core/rng';
import type { Personality, Position } from '../core/types';
import { composeFace, FACE_FIT, loadFaceSheets, type FaceFit, type Headwear } from '../render/facePortrait';

const LABELS: Record<FaceKey, string> = {
  outline: '輪郭', eye: '目', eyeSize: '目の大きさ', eyeGap: '目の間', eyeHeight: '目の高さ', brow: '眉', browAngle: '眉の傾き',
  nose: '鼻', mouth: '口', hair: '髪型', skin: '肌の色', hairColor: '髪の色', iris: '瞳の色', mark: 'ほくろ・傷',
};
const POSITIONS: [Position, string][] = [
  ['P', '投手'], ['C', '捕手'], ['1B', '一塁手'], ['2B', '二塁手'], ['3B', '三塁手'], ['SS', '遊撃手'], ['LF', '左翼手'], ['CF', '中堅手'], ['RF', '右翼手'],
];
const HEADWEAR: [Headwear, string][] = [['NONE', 'なし'], ['CAP', '帽子'], ['HELMET', 'ヘルメット']];
const FIT_RANGE: Record<keyof FaceFit, [string, number, number, number]> = {
  scale: ['全体の大きさ', 0.7, 1.2, 0.01], chinY: ['あご先の高さ', 340, 470, 1], eyeLevel: ['目の高さ', 0.35, 0.6, 0.005],
  noseLevel: ['鼻の高さ', 0.3, 0.7, 0.005], mouthLevel: ['口の高さ', 0.45, 0.9, 0.005], eyeScale: ['目の大きさ', 0.4, 0.9, 0.01],
  eyeGap: ['目の間', 90, 160, 1], browScale: ['眉の大きさ', 0.35, 0.9, 0.01], browLift: ['眉の高さ', 15, 60, 1],
  noseScale: ['鼻の大きさ', 0.15, 0.45, 0.01], mouthScale: ['口の大きさ', 0.2, 0.55, 0.01], hairScale: ['髪の幅', 0.9, 1.2, 0.01],
  capLift: ['帽子の高さ', 0, 80, 1], brimLift: ['つばの高さ', 10, 80, 1],
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]) => {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
};
const message = (text: string) => { $('message').textContent = text; };

const newSeed = () => generateFaceSeed(new Rng(`${Date.now()}/${Math.random()}`));
const start = new URLSearchParams(location.hash.slice(1));

let seed = start.get('seed') || newSeed();
const traits: FaceTraits = {
  position: POSITIONS.find(([k]) => k === start.get('position'))?.[0],
  personality: start.get('personality') as string in PERSONALITY_TABLE ? (start.get('personality') as Personality) : undefined,
};
let headwear: Headwear = HEADWEAR.find(([k]) => k === start.get('headwear'))?.[0] ?? 'NONE';
let parts = facePartsFromSeed(seed, traits);
for (const key of FACE_KEYS) {
  const n = Number(start.get(key) ?? NaN);
  if (Number.isInteger(n) && n >= 0 && n < FACE_OPTIONS[key].length) parts[key] = n;
}
const locked = new Set<FaceKey>();
const fit: FaceFit = { ...FACE_FIT };
/** 右側に並べるもの。null ならランダムな人たち */
let listing: FaceKey | null = null;
let crowd: string[] = [];

const sheets = await loadFaceSheets().catch((e: Error) => {
  message(e.message);
  throw e;
});

const face = (p: FaceParts) =>
  composeFace(sheets, p, { headwear, capColor: $<HTMLInputElement>('cap').value, insignia: $<HTMLInputElement>('insignia').value, fit });

function copyTo(canvas: HTMLCanvasElement, source: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const selects = {} as Record<FaceKey, HTMLSelectElement>;

function drawFace(): void {
  const image = face(parts);
  copyTo($<HTMLCanvasElement>('big'), image);
  for (const c of $('small').querySelectorAll('canvas')) copyTo(c, image);
  for (const key of FACE_KEYS) selects[key].value = String(parts[key]);
  $<HTMLInputElement>('seed').value = seed;
  for (const b of $('headwear').querySelectorAll('button')) {
    b.classList.toggle('on', b.value === headwear);
    b.setAttribute('aria-pressed', String(b.value === headwear));
  }
  const q = new URLSearchParams({ seed, headwear });
  if (traits.position) q.set('position', traits.position);
  if (traits.personality) q.set('personality', traits.personality);
  const own = facePartsFromSeed(seed, traits);
  for (const key of FACE_KEYS) if (own[key] !== parts[key]) q.set(key, String(parts[key]));
  history.replaceState(null, '', `#${q}`);
}

function drawGrid(): void {
  const cell = (p: FaceParts, label: string, now: boolean, choose: () => void) => {
    const button = el('button', { onclick: choose, className: now ? 'now' : '' }, copyTo(el('canvas', { width: 224, height: 224 }), face(p)), el('span', {}, label));
    return button;
  };
  const key = listing;
  $('many-title').textContent = key ? `${LABELS[key]}（${FACE_OPTIONS[key].length}種類）` : 'ランダムな40人';
  $('grid').replaceChildren(
    ...(key
      ? FACE_OPTIONS[key].map((name, i) => cell({ ...parts, [key]: i }, `${i + 1} ${name}`, parts[key] === i, () => { parts[key] = i; draw(); }))
      : crowd.map((s, i) => cell(facePartsFromSeed(s, traits), String(i + 1), s === seed, () => { seed = s; parts = facePartsFromSeed(s, traits); draw(); }))),
  );
}

let queued = 0;
/** 続けて操作しても、描き直しは1回にまとめる */
function draw(): void {
  cancelAnimationFrame(queued);
  queued = requestAnimationFrame(() => { drawFace(); drawGrid(); });
}

function reroll(): void {
  const next = facePartsFromSeed(seed, traits);
  for (const key of FACE_KEYS) if (!locked.has(key)) parts[key] = next[key];
  draw();
}

for (const size of [96, 56, 36]) $('small').append(el('canvas', { width: size, height: size }));
for (const [value, label] of HEADWEAR) $('headwear').append(el('button', { value, onclick: () => { headwear = value; draw(); } }, label));

for (const key of FACE_KEYS) {
  const n = FACE_OPTIONS[key].length;
  const step = (d: number) => () => { parts[key] = (parts[key] + d + n) % n; draw(); };
  selects[key] = el('select', { ariaLabel: LABELS[key], onchange: () => { parts[key] = Number(selects[key].value); draw(); } },
    ...FACE_OPTIONS[key].map((name, i) => el('option', { value: String(i) }, `${i + 1} ${name}`)));
  const lock = el('input', { type: 'checkbox', title: 'ランダムでも変えない', ariaLabel: `${LABELS[key]}を変えない` });
  lock.onchange = () => { if (lock.checked) locked.add(key); else locked.delete(key); };
  $('parts').append(el('div', { className: 'row' },
    el('button', { className: 'name', title: '全種類を並べる', onclick: () => { listing = key; draw(); } }, LABELS[key]),
    el('button', { onclick: step(-1), ariaLabel: `前の${LABELS[key]}` }, '◀'),
    selects[key],
    el('button', { onclick: step(1), ariaLabel: `次の${LABELS[key]}` }, '▶'),
    lock));
}

const position = $<HTMLSelectElement>('position');
position.append(el('option', { value: '' }, '指定なし'), ...POSITIONS.map(([value, name]) => el('option', { value }, name)));
position.value = traits.position ?? '';
position.onchange = () => { traits.position = (position.value || undefined) as Position | undefined; reroll(); };
const personality = $<HTMLSelectElement>('personality');
personality.append(el('option', { value: '' }, '指定なし'), ...Object.entries(PERSONALITY_TABLE).map(([value, p]) => el('option', { value }, p.label)));
personality.value = traits.personality ?? '';
personality.onchange = () => { traits.personality = (personality.value || undefined) as Personality | undefined; reroll(); };

function drawFit(): void {
  $('fit').replaceChildren(...(Object.keys(FIT_RANGE) as (keyof FaceFit)[]).map((key) => {
    const [label, min, max, by] = FIT_RANGE[key];
    const value = el('output', {}, String(fit[key]));
    const input = el('input', { type: 'range', min: String(min), max: String(max), step: String(by) });
    input.value = String(fit[key]);
    input.oninput = () => { fit[key] = Number(input.value); value.textContent = input.value; draw(); };
    return el('label', { className: 'fit' }, label, input, value);
  }));
}

$<HTMLInputElement>('seed').onchange = (e) => { seed = (e.target as HTMLInputElement).value.trim() || newSeed(); reroll(); };
$('random').onclick = () => { seed = newSeed(); reroll(); };
$('reset').onclick = () => { parts = facePartsFromSeed(seed, traits); draw(); };
$('cap').oninput = $('insignia').oninput = draw;
$('show-many').onclick = () => { listing = null; crowd = Array.from({ length: 40 }, newSeed); draw(); };
$('fit-reset').onclick = () => { Object.assign(fit, FACE_FIT); drawFit(); draw(); };
$('copy').onclick = async () => {
  const lines = FACE_KEYS.map((key) => `${LABELS[key]}: ${parts[key] + 1} ${FACE_OPTIONS[key][parts[key]]}`);
  const moved = (Object.keys(FIT_RANGE) as (keyof FaceFit)[]).filter((key) => fit[key] !== FACE_FIT[key]).map((key) => `調整 ${FIT_RANGE[key][0]}（${key}）: ${fit[key]}`);
  const text = [`顔の番号: ${seed}`, ...lines, ...moved, location.href].join('\n');
  try {
    await navigator.clipboard.writeText(text);
    message('設定をコピーしました');
  } catch {
    message(`コピーできなかったので、ここに表示します\n${text}`);
  }
};
$('save').onclick = () => {
  el('a', { href: face(parts).toDataURL('image/png'), download: `face_${seed}.png` }).click();
  message('画像を保存しました');
};

drawFit();
crowd = Array.from({ length: 40 }, newSeed);
draw();
