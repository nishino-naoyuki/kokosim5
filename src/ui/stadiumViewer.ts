import * as THREE from 'three';
import type { Match3DScene } from '../render/match3d';
import { getAllStadiumCatalog, type StadiumCatalogEntry } from '../render/stadium';
import { dragTour, startTour, TOUR_VIEWS, tourPlacement, zoomTour, type TourState, type TourView } from '../render/stadiumTour';
import { esc } from './format';

/**
 * 「球場を見る」モード（開発用画面から開く）。
 * 試合の3D画面を借りて表示だけを差し替え、閉じるときに元の球場へ戻す。試合の状況は変えない。
 */
let closeCurrent: (() => void) | null = null;

export const isStadiumViewerOpen = (): boolean => closeCurrent !== null;

/** 同じ球場が複数の県・区分に出てくるので、1つにまとめる */
function uniqueStadiums(): StadiumCatalogEntry[] {
  const seen = new Set<string>();
  return getAllStadiumCatalog().filter((e) => !seen.has(e.spec.name) && seen.add(e.spec.name));
}

export function openStadiumViewer(match3d: Match3DScene, onClose: () => void): void {
  if (closeCurrent) return;
  const list = uniqueStadiums();
  const original = match3d.getStadium();
  // 学校の球場は、試合では学校名入りの名前に変わっている
  let index = list.findIndex((e) => e.spec.name === original.name);
  if (index < 0) index = Math.max(0, list.findIndex((e) => Boolean(e.spec.isSchoolGround) === Boolean(original.isSchoolGround)));
  const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.3, 1000);
  let turning = true;

  const root = document.createElement('div');
  root.className = 'stadium-viewer';
  const categories = [...new Set(list.map((e) => e.category))];
  root.innerHTML = `
    <div class="sv-canvas"></div>
    <div class="sv-top">
      <button type="button" data-sv="prev" title="前の球場（←）">◀</button>
      <select aria-label="球場を選ぶ">
        ${categories.map((c) => `<optgroup label="${esc(c)}">${list
          .map((e, i) => (e.category === c ? `<option value="${i}">${esc(e.prefecture)}：${esc(e.spec.name)}</option>` : ''))
          .join('')}</optgroup>`).join('')}
      </select>
      <button type="button" data-sv="next" title="次の球場（→）">▶</button>
      <span class="sv-info"></span>
      <button type="button" class="sv-close" data-sv="close">✕ 試合に戻る</button>
    </div>
    <div class="sv-bottom">
      ${TOUR_VIEWS.map((v) => `<button type="button" data-view="${v.id}">${v.label}</button>`).join('')}
      <span class="sv-gap"></span>
      <button type="button" data-sv="turn">自動で回る</button>
      <button type="button" data-sv="out" title="縮小">－</button>
      <button type="button" data-sv="in" title="拡大">＋</button>
    </div>
    <div class="sv-note"></div>
    <div class="sv-hint">ドラッグで見回す・ホイールで拡大</div>`;
  (document.getElementById('viewport-stage') ?? document.body).append(root);
  const host = root.querySelector<HTMLElement>('.sv-canvas')!;
  const select = root.querySelector('select')!;
  host.append(match3d.renderer.domElement);
  match3d.resize();
  match3d.setFreeCamera(camera);

  const aspect = () => (host.clientWidth || 16) / (host.clientHeight || 9);
  const spec = () => list[index].spec;
  let state: TourState = startTour(spec(), 'AIR', aspect());

  const refresh = () => {
    const s = spec();
    select.value = String(index);
    root.querySelector('.sv-info')!.textContent =
      `左翼 ${s.leftFoulLine ?? s.foulLine}m ／ 中堅 ${s.center}m ／ 右翼 ${s.rightFoulLine ?? s.foulLine}m ／ フェンス ${s.fenceHeight}m`
      + (s.capacity ? ` ／ 収容 ${s.capacity.toLocaleString()}人` : '');
    const note = root.querySelector<HTMLElement>('.sv-note')!;
    note.textContent = s.note ?? '';
    note.hidden = !s.note;
    root.querySelectorAll<HTMLElement>('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === state.view));
    const turn = root.querySelector<HTMLButtonElement>('[data-sv=turn]')!;
    turn.classList.toggle('on', turning && state.view === 'AIR');
  };
  const setView = (view: TourView) => {
    state = startTour(spec(), view, aspect());
    turning = view === 'AIR';
    refresh();
  };
  const setIndex = (i: number) => {
    index = (i + list.length) % list.length;
    match3d.setStadium(spec());
    // 見ている場所は保ったまま、新しい球場の寸法に合わせ直す
    const keepTurning = turning;
    setView(state.view);
    turning = keepTurning;
    refresh();
  };

  const close = () => {
    if (!closeCurrent) return;
    closeCurrent = null;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('hashchange', close);
    match3d.setFreeCamera(null);
    if (match3d.getStadium() !== original) match3d.setStadium(original);
    root.remove();
    onClose();
  };
  closeCurrent = close;

  const commands: Record<string, () => void> = {
    prev: () => setIndex(index - 1),
    next: () => setIndex(index + 1),
    close,
    in: () => { state = zoomTour(state, 0.8); },
    out: () => { state = zoomTour(state, 1.25); },
    turn: () => {
      if (state.view !== 'AIR') setView('AIR');
      else turning = !turning;
      refresh();
    },
  };
  root.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    // 続けてキーを押しても、同じボタンが押されないようにする
    b.blur();
    if (b.dataset.view) setView(b.dataset.view as TourView);
    else commands[b.dataset.sv ?? '']?.();
  });
  select.addEventListener('change', () => {
    setIndex(Number(select.value));
    select.blur();
  });

  // 試合側のキー操作（スペースで投球など）を止め、この画面のキーだけを受ける
  const onKey = (ev: KeyboardEvent) => {
    ev.stopImmediatePropagation();
    if (ev.target === select && ev.key !== 'Escape') return;
    const cmd = { Escape: 'close', ArrowLeft: 'prev', ArrowRight: 'next', ArrowUp: 'in', ArrowDown: 'out' }[ev.key];
    if (cmd || ev.code === 'Space') ev.preventDefault();
    if (cmd) commands[cmd]();
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('hashchange', close);

  let last: { id: number; x: number; y: number } | null = null;
  host.addEventListener('pointerdown', (ev) => {
    if (last) return;
    last = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
    host.setPointerCapture(ev.pointerId);
    turning = false;
    refresh();
  });
  host.addEventListener('pointermove', (ev) => {
    if (last?.id !== ev.pointerId) return;
    const h = host.getBoundingClientRect().height || 1;
    state = dragTour(state, (ev.clientX - last.x) / h, (ev.clientY - last.y) / h);
    last = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
  });
  for (const type of ['pointerup', 'pointercancel'] as const) host.addEventListener(type, () => { last = null; });
  host.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    state = zoomTour(state, Math.exp(Math.max(-100, Math.min(100, ev.deltaY)) * 0.0015));
  }, { passive: false });

  let prevMs = performance.now();
  let raf = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0, (now - prevMs) / 1000));
    prevMs = now;
    if (turning && state.view === 'AIR') state = { ...state, yaw: state.yaw + dt * 0.14 };
    const p = tourPlacement(spec(), state, aspect());
    camera.aspect = aspect();
    camera.fov = p.fov;
    camera.updateProjectionMatrix();
    camera.position.set(p.pos.x, p.pos.y, p.pos.z);
    camera.lookAt(p.lookAt.x, p.lookAt.y, p.lookAt.z);
  };
  frame(prevMs);
  refresh();
}
