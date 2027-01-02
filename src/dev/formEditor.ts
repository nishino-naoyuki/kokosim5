/**
 * フォームの編集画面の土台。投球と打撃で共通の操作（コマ送り・関節をつかむ・つまみ・元に戻す・保存）を受け持つ。
 * 何を直せるか、どう動くかは FormEditorSpec で渡す。
 * - 開発用のページ（/pitch-form-editor.html など）：型ごとの直し。全選手に効く
 * - ゲームの中（PlayerEditor を渡す。src/ui/formScreen.ts）：選手 1 人のフォーム
 */
import * as THREE from 'three';
import { addZoomButtons, attachPinch, createOrbit } from './formOrbit';

export type Hands = 'R' | 'L';
export type Values<J extends string> = Partial<Record<J, number[]>>;
export type AllValues<J extends string> = Record<J, number[]>;
export interface FormFrame<J extends string> { t: number; joints: Values<J> }
export type Edits<F extends string, J extends string> = Partial<Record<F, FormFrame<J>[]>>;
/** [名前, 値の番号, 向き, 幅, 単位]。向き -1 は、つまみを右へ動かすと値が減る */
export type Slider = [string, number, 1 | -1, number, string];

export interface FormEditorSpec<F extends string, J extends string> {
  title: string;
  fileName: string;
  /** 確認画面（/form-check.html）で開く種類 */
  checkKind: string;
  /** 先頭が空なら、左右の選択は出さない */
  handsLabel: [string, string, string];
  forms: [F, string][];
  /** [位置, 名前] */
  frames: [number, string][];
  start: { t: number; joint: J };
  toMs: (t: number) => number;
  fromMs: (ms: number) => number;
  totalMs: number;
  snap: (t: number) => number;
  /** その位置にコマを足せるか。無ければどこでも足せる */
  canAdd?: (t: number) => boolean;

  jointIds: J[];
  jointSize: Record<J, number>;
  joints: Record<J, { name: string; hint: string; sliders: Slider[] }>;
  sideName: (id: J, hands: Hands) => string;
  /** 右の欄の並び。先頭の組は横いっぱいに置く */
  pick: J[][];

  getEdits: () => Edits<F, J>;
  setEdits: (e: Edits<F, J>) => void;
  save: () => void;
  clean: (raw: unknown) => Edits<F, J>;
  sampleEdit: (form: F, t: number) => AllValues<J> | null;

  group: THREE.Object3D;
  scenery: THREE.Object3D[];
  center: THREE.Vector3;
  thumbCenter: (form: F, hands: Hands, t: number) => THREE.Vector3;
  views: [string, (hands: Hands) => [number, number, number]][];
  distance: (dir: THREE.Vector3) => number;
  setForm: (f: F) => void;
  setHands: (h: Hands) => void;
  setPhase: (t: number) => void;

  jointWorld: (form: F, hands: Hands, t: number, v: AllValues<J> | null, id: J) => THREE.Vector3;
  /** 関節をつかんだときに呼ぶ。返す関数は、動かした先（ワールド座標）から変わる値を求める */
  beginDrag: (form: F, hands: Hands, t: number, base: AllValues<J>, id: J, from: THREE.Vector3) => (to: THREE.Vector3) => Values<J>;
  /** ひじ・ひざの曲がり（度）。ほかの関節は undefined */
  bend: (form: F, t: number, v: AllValues<J> | null, id: J) => number | undefined;
  warnings: (form: F, hands: Hands, t: number, v: AllValues<J>) => { text: string; fix?: Values<J> }[];
  dispose: () => void;
}

/** 選手 1 人の編集として、ゲームの画面の中に開くときの設定 */
export interface PlayerEditor<F extends string, J extends string> {
  host: HTMLElement;
  /** 画面の上に出す選手の名前 */
  who: string;
  form: F;
  hands: Hands;
  /** 両打ちだけ、左右の打席を切り替えて見られる */
  bothHands: boolean;
  /** まだ保存しないとき（確認を出すときなど）は false を返す */
  onSave: (form: F, edits: Edits<F, J>) => boolean;
  onBack: () => void;
  notify: (text: string) => void;
}
export interface FormEditorHandle {
  isDirty: () => boolean;
  save: () => void;
  dispose: () => void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]) => {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
};
const near = (a: number, b: number) => Math.abs(a - b) < 5e-4;
const full = <F extends string, J extends string>(a: FormEditorSpec<F, J>, v: Values<J>): AllValues<J> =>
  Object.fromEntries(a.jointIds.map((id) => [id, [...(v[id] ?? new Array<number>(a.jointSize[id]).fill(0))]])) as AllValues<J>;

/** 3D の場面に要るもの */
export type StageSpec = Pick<FormEditorSpec<string, string>, 'group' | 'scenery' | 'center' | 'views' | 'distance' | 'dispose'>;

/** 選手を置いた 3D の場面と、まわりを回るカメラ。表示画面・編集画面・確認画面で共通 */
export function createFormStage(a: StageSpec, view: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  view.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fc58a');
  const ground = new THREE.Mesh(new THREE.CircleGeometry(2.7, 48), new THREE.MeshBasicMaterial({ color: '#c39a6b' }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.copy(a.center).setY(-0.004);
  scene.add(ground, ...a.scenery, a.group);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
  const orbit = createOrbit(camera, a.center);
  let onPinch: () => void = () => undefined;
  attachPinch(view, orbit, () => onPinch());
  // 指の動きは movementX に出ない機種があるので、前の位置との差で回す
  let last: { x: number; y: number } | null = null;
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    last = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!last || !canvas.hasPointerCapture(e.pointerId)) return;
    orbit.turn(e.clientX - last.x, e.clientY - last.y);
    last = { x: e.clientX, y: e.clientY };
  });
  view.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = view.getBoundingClientRect();
    orbit.zoomAt(Math.exp(e.deltaY * 0.001), ((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
  }, { passive: false });
  const resize = new ResizeObserver(() => {
    if (!view.clientWidth || !view.clientHeight) return;
    renderer.setSize(view.clientWidth, view.clientHeight, false);
    camera.aspect = view.clientWidth / view.clientHeight;
    // 縦長の画面でも、踏み出した全身が入るようにする
    camera.fov = camera.aspect < 1.1 ? 26 * (1.1 / camera.aspect) : 26;
    camera.updateProjectionMatrix();
  });
  resize.observe(view);
  return {
    scene, camera, orbit,
    /** 2本の指の操作が始まったときに呼ぶ */
    onPinch(fn: () => void): void { onPinch = fn; },
    setView(i: number, hands: Hands): void {
      const d = new THREE.Vector3(...a.views[i][1](hands)).normalize();
      orbit.look(Math.atan2(d.x, d.z), Math.min(1.55, Math.asin(d.y)), a.distance(d));
    },
    placeCamera: orbit.place,
    render: () => renderer.render(scene, camera),
    dispose(): void {
      resize.disconnect();
      a.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

const SPEEDS = '<option value="1">実際の速さ</option><option value="0.5">2分の1</option><option value="0.25" selected>4分の1</option><option value="0.1">10分の1</option>';

const devPage = <F extends string, J extends string>(a: FormEditorSpec<F, J>): string => `
  <header>
    <h1>${a.title}</h1>
    <label>フォーム <select id="form"></select></label>
    <label ${a.handsLabel[0] ? '' : 'hidden'}>${a.handsLabel[0]} <select id="hands"><option value="R">${a.handsLabel[1]}</option><option value="L">${a.handsLabel[2]}</option></select></label>
    <button id="undo" title="Ctrl+Z">元に戻す</button>
    <button id="redo" title="Ctrl+Y">やり直す</button>
    <span id="state" class="push"></span>
    <a href="/form-check.html#${a.checkKind}">確認画面へ</a>
    <button id="save" class="main">基準として保存</button>
  </header>
  <main>
    <section>
      <div class="bar" id="views"></div>
      <div id="view"><div id="tip"></div></div>
      <div class="bar">
        <button id="play" class="main">▶ 再生</button>
        <select id="speed" aria-label="再生の速さ">${SPEEDS}</select>
        <input id="scrub" type="range" min="0" max="${a.totalMs}" step="1" aria-label="再生位置" />
        <span id="time"></span>
        <button id="original">元の形を見る</button>
        <label class="dots"><input id="dots" type="checkbox" checked /> つまむ丸を表示</label>
      </div>
      <div id="warn" aria-live="polite"></div>
      <div id="message" aria-live="polite"></div>
    </section>
    <section>
      <h2 id="frame-name"></h2>
      <div class="pick" id="pick"></div>
      <div id="values" style="margin-top: 10px"></div>
    </section>
    <section class="film">
      <div class="bar">
        <h2 style="margin: 0">コマ</h2>
        <button id="copy">コマの直しをコピー</button>
        <button id="paste">貼り付け</button>
        <button id="reset-frame">このコマを元の形に</button>
        <button id="add">今の位置にコマを足す</button>
        <button id="remove">足したコマを消す</button>
        <span class="push"></span>
        <button id="reset-form">このフォームを全部元の形に</button>
        <button id="export">ファイルに書き出す</button>
        <button id="import">ファイルから読み込む</button>
        <input id="file" type="file" accept="application/json,.json" hidden />
      </div>
      <div id="strip"></div>
    </section>
  </main>`;

/** ゲームの中の編集画面。横 720×縦 360 に収める（見た目は src/ui/formScreen.css） */
const playerPage = <F extends string, J extends string>(a: FormEditorSpec<F, J>, both: boolean): string => `
  <header>
    <button id="back">◀ やめる</button>
    <h1></h1>
    <label>型 <select id="form"></select></label>
    <label ${both ? '' : 'hidden'}><select id="hands" aria-label="${a.handsLabel[0]}"><option value="R">${a.handsLabel[1]}</option><option value="L">${a.handsLabel[2]}</option></select></label>
    <button id="undo" aria-label="元に戻す" title="元に戻す">↶</button>
    <button id="redo" aria-label="やり直す" title="やり直す">↷</button>
    <button id="save" class="main">保存</button>
  </header>
  <main>
    <section class="fe-left">
      <div id="view">
        <div class="fe-tips"><div id="tip"></div><div id="warn" aria-live="polite"></div></div>
      </div>
      <div id="strip"></div>
    </section>
    <section class="fe-side">
      <div class="tabset" role="tablist"><button role="tab" data-pane="fix" class="on">直す</button><button role="tab" data-pane="look">見え方</button><button role="tab" data-pane="frame">コマ</button></div>
      <div class="fe-pane" data-pane="fix"><h2 id="frame-name"></h2><div id="pick"></div><div id="values"></div></div>
      <div class="fe-pane" data-pane="look" hidden>
        <div id="views"></div>
        <label>再生の速さ <select id="speed">${SPEEDS}</select></label>
        <button id="original">元の形を見る</button>
        <label class="dots"><input id="dots" type="checkbox" checked /> つまむ丸を表示</label>
      </div>
      <div class="fe-pane" data-pane="frame" hidden>
        <div class="bar"><button id="copy">このコマの直しをコピー</button><button id="paste">貼り付け</button></div>
        <div class="bar"><button id="add">今の位置にコマを足す</button><button id="remove">足したコマを消す</button></div>
        <div class="bar"><button id="reset-frame">このコマを元の形に</button><button id="reset-form">全部のコマを元の形に</button></div>
        <p class="note">コマを足すときは、再生バーを動かして、コマとコマの間で止めます。</p>
      </div>
      <div class="fe-play"><button id="play" class="main">▶ 再生</button><input id="scrub" type="range" min="0" max="${a.totalMs}" step="1" aria-label="再生位置" /><span id="time"></span></div>
    </section>
  </main>`;

export function startFormEditor<F extends string, J extends string>(a: FormEditorSpec<F, J>, player?: PlayerEditor<F, J>): FormEditorHandle {
  const root = player?.host ?? document.body;
  if (!player) document.title = `${a.title}（デバッグ用）`;
  root.innerHTML = player ? playerPage(a, player.bothHands) : devPage(a);
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const message = player?.notify ?? ((text: string) => { $('message').textContent = text; });
  /** 画面を閉じたら、window に付けた操作も外す */
  const life = new AbortController();
  const { signal } = life;

  // ---- 編集中の状態 ----
  // 確認画面から開いたときは、見ていた型（#型の名前）から始める
  let form = player?.form ?? a.forms.find(([f]) => f === location.hash.slice(1))?.[0] ?? a.forms[0][0];
  let hands: Hands = player?.hands ?? 'R';
  let joint = a.start.joint;
  let phase = a.start.t;
  let playing = false;
  let showOriginal = false;
  let showDots = true;
  let copied: Values<J> | null = null;
  let edits: Edits<F, J> = structuredClone(a.getEdits());
  let committed = JSON.stringify(edits);
  // 選手の編集では、型を選び直しただけでも変更になる
  const state = () => `${player ? form : ''}${JSON.stringify(edits)}`;
  let saved = state();
  const undoStack: string[] = [];
  const redoStack: string[] = [];

  const extraFrames = () => (edits[form] ?? []).map((f) => f.t).filter((t) => !a.frames.some(([p]) => near(p, t)));
  const frameTimes = () => [...a.frames.map(([t]) => t), ...extraFrames()].sort((a, b) => a - b);
  const frameAt = (t: number) => edits[form]?.find((f) => near(f.t, t));
  const onFrame = () => frameTimes().find((t) => near(t, phase));
  const valuesAt = (t: number): AllValues<J> => full(a, frameAt(t)?.joints ?? {});
  const frameName = (t: number) => a.frames.find(([p]) => near(p, t))?.[1] ?? '足したコマ';

  function setJoints(t: number, joints: Values<J>): void {
    const list: FormFrame<J>[] = (edits[form] ?? []).filter((f) => !near(f.t, t));
    const kept = Object.fromEntries(Object.entries(joints).filter(([, v]) => (v as number[]).some((n) => n !== 0))) as Values<J>;
    const isExtra = extraFrames().some((x) => near(x, t));
    if (isExtra || Object.keys(kept).length) list.push({ t, joints: kept });
    list.sort((a, b) => a.t - b.t);
    if (list.length) edits[form] = list;
    else delete edits[form];
  }

  /** 変更を 1 回分として記録する */
  function commit(): void {
    const now = JSON.stringify(edits);
    if (now !== committed) {
      undoStack.push(committed);
      redoStack.length = 0;
      committed = now;
    }
    refresh();
  }
  function step(from: string[], to: string[]): void {
    const s = from.pop();
    if (s === undefined) return;
    to.push(committed);
    committed = s;
    edits = JSON.parse(s) as Edits<F, J>;
    refresh();
  }

  // ---- 3D 表示 ----
  const view = $('view');
  const stage = createFormStage(a, view);
  const { scene, camera } = stage;

  const VIEWS = a.views;
  let viewIndex = 0;
  function setView(i: number): void {
    viewIndex = i;
    stage.setView(i, hands);
    thumbsDirty = true;
    [...$('views').children].forEach((b, k) => b.classList.toggle('on', k === i));
  }
  VIEWS.forEach(([name], i) => $('views').append(el('button', { textContent: name, onclick: () => setView(i) })));
  $('views').append(el('span', { className: 'note', textContent: player ? '選手のまわりをなぞると回せます。2本の指で、拡大と、見る所の移動ができます。' : '背景をドラッグで回転、ホイールで拡大' }));

  // コマの絵は、小さな別の画面に描いて写す
  const thumb = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  thumb.setSize(208, 220, false);
  const thumbCam = new THREE.PerspectiveCamera(26, 208 / 220, 0.1, 60);
  let thumbsDirty = true;
  let thumbTimer = 0;

  const handles = new Map<J, HTMLButtonElement>();
  for (const id of a.jointIds) {
    const b = el('button', { className: 'joint', type: 'button' });
    handles.set(id, b);
    view.append(b);
    b.addEventListener('pointerdown', (e) => startDrag(e, id, b));
    b.addEventListener('click', () => selectJoint(id));
  }

  // 指では小さな丸を狙いにくいので、触れた所にいちばん近い関節をつかむ
  if (player) {
    view.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('#warn, .fe-zoom')) return;
      let best: [J, HTMLButtonElement] | null = null;
      let near = 26;
      for (const [id, b] of handles) {
        if (b.hidden) continue;
        const r = b.getBoundingClientRect();
        const d = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
        if (d < near) [near, best] = [d, [id, b]];
      }
      if (!best) return;
      e.stopPropagation();
      startDrag(e, ...best);
    }, { capture: true });
  }

  /** つかんでいる関節を放す */
  let letGo: (() => void) | null = null;
  // 1本目の指が関節に触れていても、2本目が触れたら拡大の操作。つかんで動いた分は、なかったことにする
  stage.onPinch(() => {
    if (!letGo) return;
    letGo();
    edits = JSON.parse(committed) as Edits<F, J>;
    refresh(false);
  });

  const ray = new THREE.Raycaster();
  function startDrag(e: PointerEvent, id: J, b: HTMLButtonElement): void {
    const t = onFrame();
    if (t === undefined || playing || showOriginal) return;
    e.preventDefault();
    selectJoint(id);
    b.focus({ preventScroll: true });
    b.setPointerCapture(e.pointerId);
    const start = jointWorld(id);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), start);
    const hit = (ev: PointerEvent) => {
      const r = view.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2), camera);
      return ray.ray.intersectPlane(plane, new THREE.Vector3());
    };
    const grab = hit(e);
    if (!grab) return;
    // つかんだ時点の姿勢を元に解くので、行き来しても誤差がたまらない
    const base = valuesAt(t);
    const drag = a.beginDrag(form, hands, t, base, id, start.clone());
    const move = (ev: PointerEvent) => {
      const p = hit(ev);
      if (!p) return;
      const change = drag(p.sub(grab).add(start));
      setJoints(t, { ...base, ...change });
      show();
      drawValues();
    };
    const release = () => {
      b.removeEventListener('pointermove', move);
      b.removeEventListener('pointerup', end);
      b.removeEventListener('pointercancel', end);
      letGo = null;
    };
    const end = () => {
      release();
      commit();
    };
    letGo?.();
    letGo = release;
    b.addEventListener('pointermove', move);
    b.addEventListener('pointerup', end);
    b.addEventListener('pointercancel', end);
  }

  /** 補間した、今の位相の手直し */
  const valuesNow = (): AllValues<J> | null => (showOriginal ? null : a.sampleEdit(form, phase));
  const jointWorld = (id: J): THREE.Vector3 => a.jointWorld(form, hands, phase, valuesNow(), id);

  /** 今の位相の姿勢を画面へ */
  function show(): void {
    a.setEdits(showOriginal ? {} : edits);
    a.setPhase(phase);
    a.group.updateMatrixWorld(true);
    const t = onFrame();
    const editable = t !== undefined && !playing && !showOriginal;
    const joints: Values<J> = (t === undefined ? undefined : frameAt(t)?.joints) ?? {};
    for (const [id, b] of handles) {
      b.hidden = !editable || !showDots;
      b.classList.toggle('on', id === joint);
      b.classList.toggle('edited', Boolean(joints[id]));
      const label = `${a.joints[id].name}${a.sideName(id, hands) && ` ${a.sideName(id, hands)}`}`;
      b.title = label;
      b.setAttribute('aria-label', label);
    }
    const ms = a.toMs(phase);
    $<HTMLInputElement>('scrub').value = String(Math.round(ms));
    $('time').textContent = `${(ms / 1000).toFixed(2)}秒`;
    $('tip').textContent = showOriginal ? '元の形を表示中'
      : playing ? '再生中'
        : editable && !showDots ? `${a.joints[joint].name}：つまみで直せます。つかんで動かすには「つまむ丸を表示」を入れます。`
        : editable ? `${a.joints[joint].name}：${a.joints[joint].hint}` : 'コマとコマの間です。下のコマを選ぶか、「今の位置にコマを足す」で直せます。';
    showWarning(editable);
  }

  function showWarning(editable: boolean): void {
    const box = $('warn');
    box.replaceChildren();
    if (!editable) return;
    const now = valuesAt(phase);
    for (const w of a.warnings(form, hands, phase, now)) {
      box.append(`${w.text} `);
      const { fix } = w;
      if (fix) box.append(el('button', { textContent: '地面に合わせる', onclick: () => { setJoints(phase, { ...now, ...fix }); commit(); } }));
    }
  }

  const proj = new THREE.Vector3();
  function placeHandles(): void {
    const w = view.clientWidth;
    const h = view.clientHeight;
    for (const [id, b] of handles) {
      if (b.hidden) continue;
      proj.copy(jointWorld(id)).project(camera);
      b.style.transform = `translate(${((proj.x + 1) / 2) * w}px, ${((1 - proj.y) / 2) * h}px)`;
    }
  }

  function drawThumbs(): void {
    thumbsDirty = false;
    const d = new THREE.Vector3(...VIEWS[viewIndex][1](hands)).normalize();
    a.setEdits(edits);
    for (const b of $('strip').querySelectorAll('button')) {
      a.setPhase(Number(b.dataset.t));
      const mid = a.thumbCenter(form, hands, Number(b.dataset.t));
      thumbCam.position.copy(mid).addScaledVector(d, 5.2);
      thumbCam.lookAt(mid);
      thumb.render(scene, thumbCam);
      const c = b.querySelector('canvas')!;
      c.getContext('2d')!.drawImage(thumb.domElement, 0, 0, c.width, c.height);
    }
    show();
  }

  // ---- 右側のつまみ ----
  function selectJoint(id: J): void {
    if (joint === id) return;
    joint = id;
    drawPick();
    drawValues();
    show();
  }

  function drawPick(): void {
    const t = onFrame();
    const joints: Values<J> = (t === undefined ? undefined : frameAt(t)?.joints) ?? {};
    if (player) {
      // 縦が短いので、関節は 1 行の選択欄にまとめる
      const select = el('select', { onchange: () => selectJoint(select.value as J) });
      select.setAttribute('aria-label', '直す関節');
      for (const ids of a.pick) {
        const side = a.sideName(ids[0], hands);
        for (const id of ids) select.append(el('option', { value: id, textContent: `${side && `${side} `}${a.joints[id].name}${joints[id] ? ' ●' : ''}`, selected: id === joint }));
      }
      $('pick').replaceChildren(select);
      return;
    }
    const btn = (id: J) => el('button', {
      textContent: a.joints[id].name, className: `${id === joint ? 'on' : ''} ${joints[id] ? 'edited' : ''}`, onclick: () => selectJoint(id),
    });
    const col = (ids: J[]) => el('div', { className: 'col' }, el('b', { textContent: a.sideName(ids[0], hands) }), ...ids.map(btn));
    const [wide, ...cols] = a.pick;
    $('pick').replaceChildren(el('div', { className: 'wide' }, ...wide.map(btn)), ...cols.map(col));
  }

  let builtFor = '';
  function drawValues(): void {
    const t = onFrame();
    const box = $('values');
    $('frame-name').textContent = t === undefined ? 'コマとコマの間' : `${frameTimes().findIndex((x) => near(x, t)) + 1}コマ目　${frameName(t)}`;
    const { name, sliders } = a.joints[joint];
    const key = `${joint}/${hands}`;
    if (builtFor !== key) {
      builtFor = key;
      const rows = sliders.map(([label, index, sign, max, unit]) => {
        const range = el('input', { type: 'range', min: String(-max), max: String(max), step: '1' });
        const num = el('input', { type: 'number', min: String(-max), max: String(max), step: '1' });
        range.setAttribute('aria-label', label);
        num.setAttribute('aria-label', `${label}（${unit}）`);
        const set = (v: number) => {
          const at = onFrame();
          if (at === undefined || !Number.isFinite(v)) return;
          const all = valuesAt(at);
          all[joint][index] = Math.max(-max, Math.min(max, v)) * sign || 0;
          setJoints(at, all);
          show();
          drawValues();
        };
        for (const input of [range, num]) {
          input.addEventListener('input', () => { if (input.value !== '') set(Number(input.value)); });
          input.addEventListener('change', () => commit());
        }
        return el('div', { className: 'val' }, el('span', { textContent: label }), range, num, el('span', { textContent: unit }));
      });
      box.replaceChildren(
        ...(player ? [] : [el('h2', { textContent: `${a.sideName(joint, hands)} ${name}`.trim() })]),
        el('p', { className: 'note', id: 'bend' }), ...rows,
        el('div', { className: 'bar', style: 'margin-top: 10px' }),
      );
      box.lastElementChild!.append(
        el('button', { textContent: 'この関節を元の形に', onclick: () => editFrame((v) => { v[joint] = new Array<number>(a.jointSize[joint]).fill(0); }) }),
        el('button', {
          textContent: 'この直しを全部のコマへ',
          onclick: () => {
            const at = onFrame();
            if (at === undefined) return;
            const v = valuesAt(at)[joint];
            for (const x of frameTimes()) setJoints(x, { ...valuesAt(x), [joint]: [...v] });
            commit();
            message(`${name}の直しを、全部のコマへ入れました。`);
          },
        }),
      );
    }
    const values = t === undefined ? null : valuesAt(t)[joint];
    box.querySelectorAll<HTMLElement>('.val').forEach((row, i) => {
      const [, index, sign] = sliders[i];
      for (const input of row.querySelectorAll('input')) {
        input.disabled = !values || showOriginal;
        if (values && !(input === document.activeElement && input.type === 'number')) input.value = String(Math.round(values[index] * sign * 10) / 10);
      }
    });
    box.querySelectorAll('button').forEach((b) => { b.disabled = !values || showOriginal; });
    const bend = a.bend(form, phase, t === undefined ? null : valuesAt(t), joint);
    $('bend').textContent = bend === undefined ? '0 が元の形です。' : `0 が元の形です。今の曲がり ${Math.round(bend)}°`;
  }

  function editFrame(change: (v: AllValues<J>) => void): void {
    const t = onFrame();
    if (t === undefined) return;
    const v = valuesAt(t);
    change(v);
    setJoints(t, v);
    commit();
  }

  // ---- コマの並び ----
  function drawStrip(): void {
    const strip = $('strip');
    const times = frameTimes();
    const key = times.join();
    if (strip.dataset.key !== key) {
      strip.dataset.key = key;
      strip.replaceChildren(...times.map((t, i) => {
        const b = el('button', { onclick: () => goTo(t) }, el('canvas', { width: 208, height: 220 }), el('span', { textContent: `${i + 1} ${frameName(t)}` }));
        b.dataset.t = String(t);
        return b;
      }));
    }
    for (const b of strip.querySelectorAll('button')) {
      const t = Number(b.dataset.t);
      b.classList.toggle('on', near(t, phase));
      b.classList.toggle('edited', Object.keys(frameAt(t)?.joints ?? {}).length > 0);
    }
  }

  function goTo(t: number): void {
    playing = false;
    phase = t;
    refresh(false);
    const strip = $('strip');
    const b = strip.querySelector<HTMLElement>('button.on');
    if (b) strip.scrollTo({ left: b.offsetLeft - strip.offsetLeft - strip.clientWidth / 2 + b.offsetWidth / 2, behavior: 'smooth' });
  }

  function refresh(redrawThumbs = true): void {
    drawStrip();
    drawPick();
    show();
    drawValues();
    const t = onFrame();
    $('play').textContent = playing ? '■ 止める' : '▶ 再生';
    $('original').classList.toggle('on', showOriginal);
    $<HTMLButtonElement>('undo').disabled = !undoStack.length;
    $<HTMLButtonElement>('redo').disabled = !redoStack.length;
    $<HTMLButtonElement>('copy').disabled = t === undefined;
    $<HTMLButtonElement>('paste').disabled = t === undefined || !copied;
    $<HTMLButtonElement>('reset-frame').disabled = t === undefined || !Object.keys(frameAt(t)?.joints ?? {}).length;
    $<HTMLButtonElement>('add').disabled = t !== undefined || a.canAdd?.(phase) === false;
    $<HTMLButtonElement>('remove').disabled = t === undefined || !extraFrames().some((x) => near(x, t));
    $<HTMLButtonElement>('reset-form').disabled = !edits[form];
    if (player) $<HTMLButtonElement>('save').disabled = state() === saved;
    else $('state').textContent = state() === saved ? '' : '未保存の変更があります';
    if (redrawThumbs) {
      clearTimeout(thumbTimer);
      thumbTimer = window.setTimeout(() => { thumbsDirty = true; }, 120);
    }
  }

  // ---- 操作 ----
  a.forms.forEach(([value, textContent]) => $('form').append(el('option', { value, textContent })));
  $('form').onchange = () => {
    form = $<HTMLSelectElement>('form').value as F;
    a.setForm(form);
    $<HTMLInputElement>('scrub').max = String(a.totalMs);
    if (onFrame() === undefined) phase = 0;
    refresh();
  };
  $('hands').onchange = () => {
    hands = $<HTMLSelectElement>('hands').value as Hands;
    a.setHands(hands);
    setView(viewIndex);
    refresh();
  };
  $('undo').onclick = () => step(undoStack, redoStack);
  $('redo').onclick = () => step(redoStack, undoStack);
  /** src/data/ のファイルへ書き込む。試合は次に読み込んだときから、どのブラウザでもこの形になる */
  async function writeToGame(): Promise<boolean> {
    try {
      const res = await fetch(`/__save-form?file=${a.fileName}`, { method: 'POST', body: JSON.stringify(a.clean(edits)) });
      return res.status === 204;
    } catch {
      return false;
    }
  }
  const save = async () => {
    if (player) {
      if (player.onSave(form, edits)) saved = state();
      return;
    }
    a.setEdits(edits);
    try {
      a.save();
    } catch {
      message('保存できませんでした。「ファイルに書き出す」で残してください。');
      return;
    }
    saved = state();
    refresh(false);
    message('保存しています…');
    message(await writeToGame()
      ? `基準として保存しました。ゲーム本体のデータ（src/data/${a.fileName}）にも書き込みました。`
      : 'このブラウザには保存しましたが、ゲーム本体のデータには書き込めませんでした。開発サーバーが動いているか確かめて、もう一度保存してください。');
  };
  $('save').onclick = save;
  $('play').onclick = () => {
    playing = !playing;
    if (playing && a.toMs(phase) >= a.totalMs - 5) phase = 0;
    if (!playing) phase = frameTimes().reduce((a, b) => (Math.abs(b - phase) < Math.abs(a - phase) ? b : a));
    refresh(false);
  };
  $('scrub').oninput = () => {
    playing = false;
    const t = a.fromMs(Number($<HTMLInputElement>('scrub').value));
    // コマのすぐ近くでは、そのコマに合わせる
    phase = frameTimes().find((f) => Math.abs(a.toMs(f) - a.toMs(t)) < 8) ?? a.snap(t);
    refresh(false);
  };
  $<HTMLInputElement>('dots').onchange = () => { showDots = $<HTMLInputElement>('dots').checked; show(); };
  $('original').onclick = () => { showOriginal = !showOriginal; refresh(false); };
  $('copy').onclick = () => {
    copied = structuredClone(frameAt(phase)?.joints ?? {});
    refresh(false);
    message(`「${frameName(phase)}」の直しをコピーしました。`);
  };
  $('paste').onclick = () => {
    if (!copied) return;
    setJoints(phase, structuredClone(copied));
    commit();
  };
  $('reset-frame').onclick = () => { setJoints(phase, {}); commit(); };
  $('add').onclick = () => {
    const v = a.sampleEdit(form, phase);
    const joints = Object.fromEntries(a.jointIds.map((id) => [id, (v?.[id] ?? []).map((n) => Math.round(n * 100) / 100 || 0)])
      .filter(([, a]) => (a as number[]).some((n) => n !== 0))) as Values<J>;
    edits[form] = [...(edits[form] ?? []), { t: phase, joints }].sort((a, b) => a.t - b.t);
    commit();
  };
  $('remove').onclick = () => {
    edits[form] = (edits[form] ?? []).filter((f) => !near(f.t, phase));
    if (!edits[form]!.length) delete edits[form];
    phase = frameTimes().reduce((a, b) => (Math.abs(b - phase) < Math.abs(a - phase) ? b : a));
    commit();
  };
  $('reset-form').onclick = () => {
    delete edits[form];
    if (onFrame() === undefined) phase = 0;
    commit();
    message(`${a.forms.find(([f]) => f === form)![1]}を元の形にしました。「元に戻す」で取り消せます。`);
  };
  if (player) {
    $('back').onclick = player.onBack;
    root.querySelector('h1')!.textContent = player.who;
    // 直せるときは、選んでいる関節へ寄る
    addZoomButtons(view, stage.orbit, () => (onFrame() === undefined || playing || showOriginal ? null : jointWorld(joint)));
    const tabs = root.querySelectorAll<HTMLElement>('.fe-side [role=tab]');
    tabs.forEach((tab) => {
      tab.onclick = () => {
        tabs.forEach((x) => { x.classList.toggle('on', x === tab); x.setAttribute('aria-selected', String(x === tab)); });
        root.querySelectorAll<HTMLElement>('.fe-pane').forEach((p) => { p.hidden = p.dataset.pane !== tab.dataset.pane; });
      };
    });
  } else {
    $('export').onclick = () => {
      const url = URL.createObjectURL(new Blob([`${JSON.stringify(a.clean(edits), null, 1)}\n`], { type: 'application/json' }));
      el('a', { href: url, download: a.fileName }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      message(`${a.fileName} に書き出しました。`);
    };
    $('import').onclick = () => $('file').click();
    $('file').onchange = async () => {
      const input = $<HTMLInputElement>('file');
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      try {
        const next = a.clean(JSON.parse(await file.text()));
        if (!Object.keys(next).length) {
          message('このファイルには、フォームの直しが入っていません。');
          return;
        }
        edits = next;
        if (onFrame() === undefined) phase = 0;
        commit();
        message(`${file.name} を読み込みました。`);
      } catch {
        message(`このファイルは読み込めませんでした。書き出した ${a.fileName} を選んでください。`);
      }
    };
  }
  addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && ['z', 'y'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      $(e.key.toLowerCase() === 'y' || e.shiftKey ? 'redo' : 'undo').click();
      return;
    }
    if (target.closest('input, select')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const times = frameTimes();
      const next = e.key === 'ArrowRight' ? times.find((t) => t > phase + 5e-4) : times.filter((t) => t < phase - 5e-4).pop();
      if (next !== undefined) goTo(next);
    } else if (e.key === ' ' && !target.closest('button')) {
      e.preventDefault();
      $('play').click();
    }
  }, { signal });
  addEventListener('beforeunload', (e) => { if (state() !== saved) e.preventDefault(); }, { signal });

  let last = performance.now();
  let frameId = 0;
  function loop(now: number): void {
    const dt = Math.min(100, now - last);
    last = now;
    if (playing) {
      const ms = a.toMs(phase) + dt * Number($<HTMLSelectElement>('speed').value);
      phase = ms >= a.totalMs ? 0 : a.fromMs(ms);
      show();
    } else if (thumbsDirty) drawThumbs();
    stage.placeCamera();
    placeHandles();
    stage.render();
    frameId = requestAnimationFrame(loop);
  }
  $<HTMLSelectElement>('form').value = form;
  $<HTMLSelectElement>('hands').value = hands;
  a.setForm(form);
  $<HTMLInputElement>('scrub').max = String(a.totalMs);
  if (onFrame() === undefined) phase = 0;
  a.setHands(hands);
  setView(0);
  refresh();
  frameId = requestAnimationFrame(loop);
  return {
    isDirty: () => state() !== saved,
    save,
    dispose() {
      life.abort();
      cancelAnimationFrame(frameId);
      clearTimeout(thumbTimer);
      stage.dispose();
      thumb.dispose();
      thumb.forceContextLoss();
      root.replaceChildren();
    },
  };
}
