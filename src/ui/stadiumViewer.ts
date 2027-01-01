import { stadiumName } from '../render/stadiumName';
import * as THREE from 'three';
import type { Match3DScene } from '../render/match3d';
import { getAllStadiumCatalog, type StadiumCatalogEntry } from '../render/stadium';
import { dragTour, findStadiums, panTour, startTour, tourPlacement, tourPrefecture, tourViewsOf, zoomTour, type TourState, type TourView } from '../render/stadiumTour';
import type { CameraPlacement } from '../render/cameraViews';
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

/** 専用ページ（/stadium-view.html）で開くときの指定。戻る試合がないので、閉じるボタンは出さない */
interface StandaloneOptions {
  view: TourView;
  /** 客の入り（0〜1）。省くと、球場のふだんの入り */
  crowd?: number;
  onChange: (stadium: string, view: TourView, crowd: number | undefined) => void;
  /** 「試合をする」を押したとき。見ている球場・場所・客の入りを渡す */
  onPlay: (stadium: string, view: TourView, crowd: number | undefined) => void;
  /** 写真と見比べるときの、数字で決めた視点。null なら、ふつうの見回し */
  eye?: () => CameraPlacement | null;
}

export function openStadiumViewer(match3d: Match3DScene, onClose: () => void, page?: StandaloneOptions): void {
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
  const prefectures = [...new Set(list.map(tourPrefecture))];
  const optionsOf = (shown: number[]) => [...new Set(shown.map((i) => list[i].category))]
    .map((c) => `<optgroup label="${esc(c)}">${shown
      .filter((i) => list[i].category === c)
      .map((i) => `<option value="${i}">${esc(list[i].prefecture)}：${esc(stadiumName(list[i].spec))}</option>`)
      .join('')}</optgroup>`).join('');
  let shown = list.map((_, i) => i);
  root.innerHTML = `
    <div class="sv-canvas"></div>
    <div class="sv-top">
      <select class="sv-pref" aria-label="都道府県で絞る">
        <option value="">すべての都道府県</option>
        ${prefectures.map((p) => `<option>${esc(p)}</option>`).join('')}
      </select>
      <input class="sv-search" type="search" placeholder="球場名で探す" aria-label="球場名で探す" autocomplete="off">
      <span class="sv-count" role="status"></span>
      <div class="sv-pick">
        <button type="button" data-sv="prev" title="前の球場（←）">◀</button>
        <select class="sv-list" aria-label="球場を選ぶ">${optionsOf(shown)}</select>
        <button type="button" data-sv="next" title="次の球場（→）">▶</button>
      </div>
      <div class="sv-crowd">
        <span>観客</span>
        <input type="range" min="0" max="100" step="1" aria-label="観客の入り（%）">
        <b></b>
        <input type="number" min="0" step="100" inputmode="numeric" aria-label="観客の数（人）"><span>人</span>
        <button type="button" data-sv="usual" title="この球場のふだんの入りに戻す">ふだん</button>
      </div>
      <span class="sv-info"></span>
      ${page ? '<button type="button" class="sv-play" data-sv="play" title="この球場で練習試合をする">⚾ 試合をする</button>' : '<button type="button" class="sv-close" data-sv="close">✕ 試合に戻る</button>'}
    </div>
    <div class="sv-bottom">
      <div class="sv-text"><span class="sv-note"></span><span class="sv-hint">左ドラッグで見回す・右ドラッグで視点を動かす（2本指でも可）・Ctrl＋右ドラッグの上下で前後に動く・－＋で大きさ・見る場所を押し直すと元の視点</span></div>
      <div class="sv-views"></div>
      <button type="button" data-sv="turn">自動で回る</button>
      <button type="button" data-sv="out" title="縮小">－</button>
      <button type="button" data-sv="in" title="拡大">＋</button>
    </div>`;
  (document.getElementById('viewport-stage') ?? document.body).append(root);
  const host = root.querySelector<HTMLElement>('.sv-canvas')!;
  const select = root.querySelector<HTMLSelectElement>('.sv-list')!;
  const prefSelect = root.querySelector<HTMLSelectElement>('.sv-pref')!;
  const search = root.querySelector<HTMLInputElement>('.sv-search')!;
  host.append(match3d.renderer.domElement);
  match3d.resize();
  match3d.setFreeCamera(camera);

  const aspect = () => (host.clientWidth || 16) / (host.clientHeight || 9);
  const spec = () => list[index].spec;
  let state: TourState = startTour(spec(), page?.view ?? 'AIR', aspect());

  // 観客の数。割合で覚えるので、球場を替えても同じ入りで見られる。crowd が undefined なら、決めていない（ふだんの入り）
  let crowd = page?.crowd;
  const crowdRange = root.querySelector<HTMLInputElement>('.sv-crowd [type=range]')!;
  const crowdCount = root.querySelector<HTMLInputElement>('.sv-crowd [type=number]')!;
  let seats = 0;
  const showCrowd = () => {
    const now = match3d.setAttendance(crowd ?? match3d.getAttendance(), false);
    seats = now.seats;
    const percent = seats ? Math.round((now.shown / seats) * 100) : 0;
    crowdRange.value = String(percent);
    root.querySelector('.sv-crowd b')!.textContent = percent === 100 ? '満員' : `${percent}%`;
    crowdCount.max = String(seats);
    if (document.activeElement !== crowdCount) crowdCount.value = String(now.shown);
    root.querySelector('[data-sv=usual]')!.classList.toggle('on', crowd === undefined);
  };
  const setCrowd = (level: number | undefined) => {
    crowd = level;
    showCrowd();
    page?.onChange(spec().name, state.view, crowd);
  };
  crowdRange.addEventListener('input', () => setCrowd(Number(crowdRange.value) / 100));
  crowdRange.addEventListener('change', () => crowdRange.blur());
  crowdCount.addEventListener('input', () => {
    if (crowdCount.value !== '' && seats) setCrowd(Math.max(0, Math.min(1, Number(crowdCount.value) / seats)));
  });
  // 打ち終わったら、席の数に収めた人数に直す
  crowdCount.addEventListener('blur', () => showCrowd());

  let shownViews = '';
  const refresh = () => {
    const s = spec();
    select.value = String(index);
    root.querySelector('.sv-info')!.textContent =
      `左翼 ${s.leftFoulLine ?? s.foulLine}m ／ 中堅 ${s.center}m ／ 右翼 ${s.rightFoulLine ?? s.foulLine}m ／ フェンス ${s.fenceHeight}m`
      + (s.capacity ? ` ／ 収容 ${s.capacity.toLocaleString()}人` : '');
    const note = root.querySelector<HTMLElement>('.sv-note')!;
    // 説明文には本当の球場名が入っているので、開発中だけ出す
    note.textContent = import.meta.env.DEV ? s.note ?? '' : '';
    note.hidden = !note.textContent;
    const views = tourViewsOf(s).map((v) => `<button type="button" data-view="${v.id}">${esc(v.label)}</button>`).join('');
    if (views !== shownViews) root.querySelector('.sv-views')!.innerHTML = shownViews = views;
    root.querySelectorAll<HTMLElement>('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === state.view));
    const turn = root.querySelector<HTMLButtonElement>('[data-sv=turn]')!;
    turn.classList.toggle('on', turning && state.view === 'AIR');
    page?.onChange(s.name, state.view, crowd);
  };
  const setView = (view: TourView) => {
    state = startTour(spec(), view, aspect());
    turning = state.view === 'AIR';
    refresh();
  };
  const setIndex = (i: number) => {
    index = (i + list.length) % list.length;
    match3d.setStadium(spec());
    showCrowd();
    // 見ている場所は保ったまま、新しい球場の寸法に合わせ直す
    const keepTurning = turning;
    setView(state.view);
    turning = keepTurning;
    refresh();
  };

  const step = (d: number) => {
    if (!shown.length) return;
    const at = shown.indexOf(index);
    setIndex(shown[at < 0 ? 0 : (at + d + shown.length) % shown.length]);
  };

  // 絞り込み。いまの球場が外れたら、打ち終わりを待って先頭の球場へ移る
  let jumpTimer = 0;
  const jump = () => {
    window.clearTimeout(jumpTimer);
    if (shown.length && !shown.includes(index)) setIndex(shown[0]);
  };
  const applyFilter = (wait: number) => {
    window.clearTimeout(jumpTimer);
    shown = findStadiums(list, prefSelect.value, search.value);
    select.innerHTML = optionsOf(shown) || '<option>見つかりません</option>';
    select.disabled = !shown.length;
    if (shown.includes(index)) select.value = String(index);
    root.querySelector('.sv-count')!.textContent = shown.length ? `${shown.length}球場` : '見つかりません';
    if (wait) jumpTimer = window.setTimeout(jump, wait);
    else jump();
  };

  const close = () => {
    if (!closeCurrent || page) return;
    closeCurrent = null;
    window.clearTimeout(jumpTimer);
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('hashchange', close);
    match3d.setFreeCamera(null);
    if (match3d.getStadium() !== original) match3d.setStadium(original);
    else match3d.setAttendance(match3d.getAttendance());
    root.remove();
    onClose();
  };
  closeCurrent = close;

  const commands: Record<string, () => void> = {
    prev: () => step(-1),
    next: () => step(1),
    close,
    in: () => { state = zoomTour(state, 0.8); },
    out: () => { state = zoomTour(state, 1.25); },
    usual: () => setCrowd(undefined),
    play: () => page?.onPlay(spec().name, state.view, crowd),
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

  prefSelect.addEventListener('change', () => {
    applyFilter(0);
    prefSelect.blur();
  });
  // 日本語の変換中は、確定してから探す
  search.addEventListener('input', (ev) => { if (!(ev as InputEvent).isComposing) applyFilter(500); });
  search.addEventListener('compositionend', () => applyFilter(500));

  // 試合側のキー操作（スペースで投球など）を止め、この画面のキーだけを受ける
  const onKey = (ev: KeyboardEvent) => {
    ev.stopImmediatePropagation();
    if (ev.target === search) {
      if (ev.isComposing || (ev.key !== 'Enter' && ev.key !== 'Escape')) return;
      ev.preventDefault();
      if (ev.key === 'Enter') jump();
      search.blur();
      return;
    }
    if (ev.target === crowdCount && ev.key !== 'Escape') {
      if (ev.key === 'Enter') crowdCount.blur();
      return;
    }
    if ((ev.target === select || ev.target === prefSelect) && ev.key !== 'Escape') return;
    const cmd = { Escape: 'close', ArrowLeft: 'prev', ArrowRight: 'next', ArrowUp: 'in', ArrowDown: 'out' }[ev.key];
    if (cmd || ev.code === 'Space') ev.preventDefault();
    if (cmd) commands[cmd]();
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('hashchange', close);

  // つかんだ場所の座標。金網などの透けるものは通り抜け、空なら適当な奥行きにする
  const ray = new THREE.Raycaster();
  ray.far = 400;
  const grabAt = (x: number, y: number): THREE.Vector3 => {
    const r = host.getBoundingClientRect();
    camera.updateMatrixWorld();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), camera);
    const solid: THREE.Object3D[] = [];
    match3d.scene.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && ![m.material].flat().some((v) => v.transparent)) solid.push(m);
    });
    return ray.intersectObjects(solid, false)[0]?.point ?? ray.ray.at(state.dist || 60, new THREE.Vector3());
  };

  /** 押している指やマウス。2本指は、右ドラッグと拡大を兼ねる */
  const held = new Map<number, { x: number; y: number }>();
  let grab: THREE.Vector3 | null = null;
  const middle = () => {
    const [a, b = a] = [...held.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  host.addEventListener('pointerdown', (ev) => {
    if (held.size >= 2) return;
    held.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const m = middle();
    grab = held.size === 2 || ev.button === 2 ? grabAt(m.x, m.y) : null;
    host.setPointerCapture(ev.pointerId);
    turning = false;
    refresh();
  });
  host.addEventListener('pointermove', (ev) => {
    if (!held.has(ev.pointerId)) return;
    const h = host.getBoundingClientRect().height || 1;
    const from = middle();
    held.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const to = middle();
    const [dx, dy] = [(to.x - from.x) / h, (to.y - from.y) / h];
    state = grab ? panTour(spec(), state, dx, dy, aspect(), grab, ev.ctrlKey) : dragTour(state, dx, dy);
    if (from.span > 20 && to.span > 20) state = zoomTour(state, from.span / to.span);
  });
  for (const type of ['pointerup', 'pointercancel'] as const) {
    host.addEventListener(type, (ev) => {
      // 2本指から1本になったら、残りの指は見回しに戻る
      if (held.delete(ev.pointerId)) grab = null;
    });
  }
  host.addEventListener('contextmenu', (ev) => ev.preventDefault());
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
    const p = page?.eye?.() ?? tourPlacement(spec(), state, aspect());
    camera.aspect = aspect();
    camera.fov = p.fov;
    camera.updateProjectionMatrix();
    camera.position.set(p.pos.x, p.pos.y, p.pos.z);
    camera.lookAt(p.lookAt.x, p.lookAt.y, p.lookAt.z);
  };
  frame(prevMs);
  applyFilter(0);
  showCrowd();
  refresh();
}
