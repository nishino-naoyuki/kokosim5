/**
 * 監督の顔を並べて見る（デバッグ用）。開発サーバーの /coach-view.html で開く。
 * #list=hair などで、その部品の全種類。#seed=番号 で、もとになる顔を決める。
 */
import { COACH_KEYS, COACH_LABELS, COACH_OPTIONS, coachPartsFromSeed, type CoachKey, type CoachParts } from '../core/coach';
import { composeCoach } from '../render/coachPortrait';
import { loadFaceSheets } from '../render/facePortrait';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const query = new URLSearchParams(location.hash.slice(1));
let seed = query.get('seed') ?? 'coach';
const list = $<HTMLSelectElement>('list');
list.append(new Option('いろいろな監督', ''), ...COACH_KEYS.map((k) => new Option(COACH_LABELS[k], k)));
list.value = query.get('list') ?? '';

async function draw(): Promise<void> {
  const sheets = await loadFaceSheets();
  const key = list.value as CoachKey | '';
  const faces: [string, CoachParts][] = key
    ? COACH_OPTIONS[key].map((label, i) => [`${i + 1} ${label}`, { ...coachPartsFromSeed(seed), [key]: i }])
    : Array.from({ length: 40 }, (_, i) => [`${i + 1}`, coachPartsFromSeed(`${seed}/${i}`)]);
  $('grid').replaceChildren(...faces.map(([label, parts]) => {
    const box = document.createElement('figure');
    const text = document.createElement('figcaption');
    text.textContent = label;
    box.append(composeCoach(sheets, parts, { headwear: $<HTMLInputElement>('cap').checked ? 'CAP' : 'NONE', insignia: '青' }), text);
    return box;
  }));
  history.replaceState(null, '', `#${new URLSearchParams({ seed, ...(key ? { list: key } : {}) })}`);
}
list.onchange = $('cap').onchange = () => void draw();
$('again').onclick = () => {
  seed = Math.random().toString(36).slice(2, 10);
  void draw();
};
void draw();
