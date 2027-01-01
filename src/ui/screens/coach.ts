import '../coach.css';
import { COACH_KEYS, COACH_LABELS, COACH_OPTIONS, coachPartsFromSeed, pickCoachName, type CoachKey } from '../../core/coach';
import { Rng } from '../../core/rng';
import { COACH_NAME_MAX, ownCoach, type OwnCoach } from '../../game/coach';
import { clubGame, newWorldSeed, touch } from '../../game/state';
import { go, registerActions, requestRender, toast } from '../core';
import { coachImg } from '../faceImg';
import { esc } from '../format';

/**
 * 監督（自分）の名前と顔を決める画面。
 * 'coach' は、「はじめから」で高校を選ぶ前に出す。'profile' は、始めたあとに変える画面。今はゲームの中に入り口がなく、番地（#/profile）でだけ開く。
 */
type Page = 'NEW' | 'EDIT';

const anyone = (): OwnCoach => {
  const seed = newWorldSeed();
  const { family, given } = pickCoachName('', new Rng(`${seed}/name`));
  return { family, given, face: coachPartsFromSeed(seed) };
};

/** これから始めるゲームの監督。高校選びと行き来しても、始めるまで残る */
let fresh: OwnCoach | null = null;
/** 変えている途中の、今のゲームの監督 */
let edited: OwnCoach | null = null;
let page: Page = 'NEW';

const draft = (): OwnCoach => (page === 'NEW' ? (fresh ??= anyone()) : (edited ??= saved()));
const saved = (): OwnCoach => {
  const s = clubGame();
  return { family: s.coach?.family ?? '', given: s.coach?.given ?? '', face: { ...ownCoach(s).face } };
};
const cleaned = ({ family, given, face }: OwnCoach): OwnCoach => ({ family: family.trim(), given: given.trim(), face: { ...face } });
const named = (): boolean => !!draft().family.trim();

/** 「はじめから」で決めた監督。この画面を通っていなければ、おまかせの監督 */
export const newCoach = (): OwnCoach => {
  const c = cleaned((fresh ??= anyone()));
  return c.family ? c : { ...c, family: anyone().family };
};
/** ゲームを始めたら、次の「はじめから」のために忘れる */
export const forgetNewCoach = (): void => { fresh = null; };

/** 始めるまでの段階。監督就任の画面（setup.ts）と同じものを出す */
export const startSteps = (now: number): string =>
  `<span class="su-steps">${['監督', '高校', 'ユニフォーム'].map((l, i) => `<i class="${now === i ? 'on' : ''}">${'①②③'[i]} ${l}</i>`).join('<u>➜</u>')}</span>`;

const face = (): string => coachImg(draft().face, { size: 176, uniform: page === 'EDIT' ? clubGame().school.uniform : undefined });

function partRow(key: CoachKey): string {
  const label = COACH_LABELS[key];
  return `<div class="co-row"><span>${label}</span><button data-act="coach-part" data-k="${key}" data-v="-1" aria-label="前の${label}">◀</button><b id="co-${key}">${partText(key)}</b><button data-act="coach-part" data-k="${key}" data-v="1" aria-label="次の${label}">▶</button></div>`;
}
const partText = (key: CoachKey): string => `${esc(COACH_OPTIONS[key][draft().face[key]])}<small>${draft().face[key] + 1}/${COACH_OPTIONS[key].length}</small>`;

export function renderCoach(to: Page): string {
  page = to;
  const d = draft();
  const field = (id: 'family' | 'given', label: string) => `<label>${label}<input id="co-${id}" type="text" maxlength="${COACH_NAME_MAX}" autocomplete="off" value="${esc(d[id])}"></label>`;
  return `<header class="cer-head su-head"><b>🧢 監督の名前と顔</b>${to === 'NEW' ? startSteps(0) : ''}</header>
  <div class="cer-body su-body"><div class="board co-board">
    <div class="bd-panel"><div class="co-me"><div class="co-face" id="co-face">${face()}</div>
      <div class="co-name">${field('family', '名字')}${field('given', '名前')}<button class="btn" data-act="coach-name">🎲 名前をおまかせ</button></div></div></div>
    <div class="bd-panel"><button class="btn co-any" data-act="coach-face">🎲 顔をおまかせ</button><div class="co-parts pane-scroll">${COACH_KEYS.map(partRow).join('')}</div></div>
  </div></div>
  <footer class="cer-foot">${to === 'NEW'
    ? '<button class="btn" data-act="go" data-to="title">◀ タイトルに戻る</button><span></span><button class="btn su-go" data-act="coach-next">次へ：高校を選ぶ ▶</button>'
    : '<button class="btn" data-act="coach-cancel">変えずに戻る</button><span></span><button class="btn su-go" data-act="coach-save">この名前と顔にする</button>'}</footer>`;
}

export function bindCoach(root: HTMLElement): void {
  const next = root.querySelector<HTMLButtonElement>('.su-go')!;
  next.disabled = !named();
  for (const id of ['family', 'given'] as const) {
    const box = root.querySelector<HTMLInputElement>(`#co-${id}`)!;
    box.addEventListener('input', () => {
      draft()[id] = box.value;
      next.disabled = !named();
    });
  }
}

/** 顔だけを入れ替える。描き終えるまでは、前の顔を出しておく */
function showFace(): void {
  const box = document.getElementById('co-face');
  if (!box) return;
  const before = box.querySelector('img')?.src;
  box.innerHTML = face();
  const img = box.querySelector('img')!;
  if (before && img.src.startsWith('data:image/gif')) img.src = before;
  for (const key of COACH_KEYS) document.getElementById(`co-${key}`)!.innerHTML = partText(key);
}

registerActions({
  'coach-part': (el) => {
    const key = el.dataset.k as CoachKey;
    const n = COACH_OPTIONS[key].length;
    const f = draft().face;
    f[key] = (f[key] + Number(el.dataset.v) + n) % n;
    showFace();
  },
  'coach-face': () => {
    draft().face = anyone().face;
    showFace();
  },
  'coach-name': () => {
    const { family, given } = anyone();
    Object.assign(draft(), { family, given });
    requestRender();
  },
  'coach-next': () => go('setup'),
  'coach-edit': () => {
    edited = null;
    document.getElementById('modal-host')!.innerHTML = '';
    go('profile');
  },
  'coach-cancel': () => {
    edited = null;
    go('main');
  },
  'coach-save': () => {
    clubGame().coach = cleaned(draft());
    edited = null;
    touch();
    go('main');
    toast('監督の名前と顔を決めました');
  },
});
