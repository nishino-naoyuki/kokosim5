/**
 * 監督の顔を並べて見る（デバッグ用）。開発サーバーの /coach-view.html で開く。
 * #solid=1 で3Dと並べる。far=1 で胸まで、side=1 で後ろの代わりに真横。
 * #list=hair などで、その部品の全種類。#seed=番号 で、もとになる顔を決める。
 * #solid=1 で、絵・3Dの正面・斜め・後ろを並べる。#cap=1 で帽子、#far=1 で胸まで。#from=&n= で、何番目から何人か。
 */
import { COACH_KEYS, COACH_LABELS, COACH_OPTIONS, coachPartsFromSeed, type CoachKey, type CoachParts } from '../core/coach';
import { composeCoach } from '../render/coachPortrait';
import { loadFaceSheets } from '../render/facePortrait';
import { coachShots } from './coachSolid';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const query = new URLSearchParams(location.hash.slice(1));
let seed = query.get('seed') ?? 'coach';
const list = $<HTMLSelectElement>('list');
list.append(new Option('いろいろな監督', ''), ...COACH_KEYS.map((k) => new Option(COACH_LABELS[k], k)));
list.value = query.get('list') ?? '';

$<HTMLInputElement>('cap').checked = query.has('cap');
$<HTMLInputElement>('solid').checked = query.has('solid');
const [from, count] = [Number(query.get('from') ?? 0), Number(query.get('n') ?? 40)];

async function draw(): Promise<void> {
  const sheets = await loadFaceSheets();
  const key = list.value as CoachKey | '';
  const faces: [string, CoachParts][] = key
    ? COACH_OPTIONS[key].map((label, i) => [`${i + 1} ${label}`, { ...coachPartsFromSeed(seed), [key]: i }])
    : Array.from({ length: 40 }, (_, i) => [`${i + 1}`, coachPartsFromSeed(`${seed}/${i}`)]);
  const [cap, solid] = [$<HTMLInputElement>('cap').checked, $<HTMLInputElement>('solid').checked];
  const shown = faces.slice(from, from + count);
  const shots = solid ? await coachShots(shown.map(([, parts]) => parts), cap, query.has('far'), query.has('side')) : [];
  $('grid').replaceChildren(...shown.map(([label, parts], i) => {
    const box = document.createElement('figure');
    const text = document.createElement('figcaption');
    text.textContent = label;
    const flat = composeCoach(sheets, parts, { headwear: cap ? 'CAP' : 'NONE', insignia: '青' });
    if (solid) {
      const row = document.createElement('div');
      row.append(flat, ...shots[i]);
      box.className = 'pair';
      box.append(row, text);
    } else box.append(flat, text);
    return box;
  }));
  history.replaceState(null, '', `#${new URLSearchParams({ seed, ...(key ? { list: key } : {}), ...(cap ? { cap: '1' } : {}), ...(solid ? { solid: '1' } : {}) })}`);
  document.body.dataset.ready = '1';
}
list.onchange = $('cap').onchange = $('solid').onchange = () => void draw();
$('again').onclick = () => {
  seed = Math.random().toString(36).slice(2, 10);
  void draw();
};
void draw();
