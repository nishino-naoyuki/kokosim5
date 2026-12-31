/**
 * 投球・打撃・走塁のフォームを、1つのページで見比べる確認画面（開発用、/form-check.html）。
 * ここでは何も保存しない。直して基準に登録するときは、見ている形の編集画面へ移る。
 */
import * as THREE from 'three';
import { create3DBatterRig, type AnimatedBatter3D } from '../render/batterRig';
import { calcHumanRunCadenceRadPerSec } from '../render/fielderRig';
import { BASE_POINTS } from '../render/playDirector';
import { RUNNER_FORM_NAMES, runnerFormOf } from '../render/runnerFormEdit';
import { battingFormSpec } from './battingFormEditor';
import { createFormStage, type FormEditorSpec, type Hands, type StageSpec } from './formEditor';
import { pitchFormSpec } from './pitchFormEditor';
import { POSTURE_NAMES, postureChanges, RUN_CLIP_NAMES, runClip, type RunClip, type RunClipId } from './runClips';

type Kind = 'pitching' | 'batting' | 'running';
const KINDS: [Kind, string][] = [['pitching', '投球'], ['batting', '打撃'], ['running', '走塁']];
const FRAME_SEC = 1 / 60;
/** 走塁のコマの数 */
const RUN_FRAMES = 16;

/** 画面に出す動き1つ分。時刻はすべて、動きの始まりからのミリ秒 */
interface Clip {
  stage: StageSpec;
  handsLabel: [string, string, string] | null;
  items: [string, string][];
  pick: (id: string, hands: Hands, ability: number) => void;
  totalMs: () => number;
  frames: () => [number, string][];
  seek: (ms: number) => void;
  info: (ms: number) => string;
  /** 形を直す画面。今見ている形から始める */
  editor: () => { url: string; name: string };
}

function posedClip<F extends string, J extends string>(a: FormEditorSpec<F, J>, editor: string): Clip {
  return {
    stage: a, handsLabel: a.handsLabel, items: a.forms, editor: () => ({ url: `${editor}#${item}`, name: a.forms.find(([f]) => f === item)?.[1] ?? '' }),
    pick: (id, hands) => { a.setForm(id as F); a.setHands(hands); },
    totalMs: () => a.totalMs,
    frames: () => a.frames.map(([t, name]) => [a.toMs(t), name]),
    seek: (ms) => a.setPhase(a.fromMs(ms)),
    info: (ms) => {
      const now = [...a.frames].reverse().find(([t]) => a.toMs(t) <= ms + 0.5) ?? a.frames[0];
      return now[1];
    },
  };
}

function runningClip(): Clip {
  /** 走者と塁。走者がいつも画面の中央に来るように、地面ごと動かす */
  const world = new THREE.Group();
  const grid = new THREE.GridHelper(160, 160, 0x4f7a45, 0x6f9c62);
  grid.position.set(0, 0, -20);
  world.add(grid);
  const white = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  for (const b of BASE_POINTS.slice(0, 4)) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.05, 0.38), white);
    base.position.set(b.x, 0.02, b.z);
    base.rotation.y = Math.PI / 4;
    world.add(base);
  }
  let rig: AnimatedBatter3D | null = null;
  let clip: RunClip = runClip('STEAL', 60, 'R');
  let hands: Hands = 'R';
  let sec = 0;
  let cycle = 0;

  function restart(): void {
    if (rig) {
      world.remove(rig.group);
      rig.dispose();
    }
    // 足の運びの始まりは毎回ちがうので、ここでは固定して、同じ時刻なら同じ形になるようにする
    const random = Math.random;
    Math.random = () => 0;
    try {
      rig = create3DBatterRig({ capColor: 0x1e3a8a, shirtColor: 0xf8fafc, pantsColor: 0xf8fafc, undershirtColor: 0x1e3a8a, accentColor: 0x1e3a8a, jerseyNumber: 8 });
    } finally {
      Math.random = random;
    }
    rig.setHandedness(hands);
    if (!clip.fromBox) rig.setBatVisible(false);
    world.add(rig.group);
    sec = clip.startSec;
    cycle = 0;
    step(0);
  }

  /** 試合の再生（match3d の updateRunnersAt）と同じ手順で、1コマ進める */
  function step(dt: number, skipBody = false): void {
    const r = rig!;
    const g = r.group;
    world.position.set(0, 0, 0);
    world.rotation.set(0, 0, 0);
    const s = clip.timeline.sample(sec);
    if (s.posture === 'BATTING') {
      g.position.set(s.x, 0.02, s.z);
      g.rotation.y = 0;
      r.setPhase(0.8368 + (1 - (1 - Math.min(1, sec / 0.38)) ** 2) * (1 - 0.8368));
      return;
    }
    g.position.set(s.x, 0.02, s.z);
    const want = s.posture === 'SHUFFLE' ? Math.atan2(-s.x, -s.z) : Math.atan2(s.dirX, s.dirZ);
    const turn = (to: number, from: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
    g.rotation.y = dt <= 0 ? want : g.rotation.y + turn(want, g.rotation.y) * (1 - Math.exp(-dt * (s.posture === 'RUN' ? 14 : 9)));
    cycle += s.posture === 'RUN' ? calcHumanRunCadenceRadPerSec(s.speedMps) * dt : s.posture === 'SHUFFLE' ? s.speedMps * 3.2 * dt : 2 * dt;
    r.setRunnerMotion({
      posture: s.posture, cycleRad: cycle, speedMps: s.speedMps, slideP: s.slideP || (s.posture === 'SLIDE' || s.posture === 'HEAD_SLIDE' ? 1 : 0),
      headYaw: turn(Math.atan2(clip.watch.x - s.x, clip.watch.z - s.z), g.rotation.y), dtSec: dt, skipBody,
    });
  }

  function follow(): void {
    const g = rig!.group;
    const yaw = clip.heading ?? g.rotation.y;
    const [c, s] = [Math.cos(-yaw), Math.sin(-yaw)];
    world.rotation.y = -yaw;
    world.position.set(-(g.position.x * c + g.position.z * s), 0, -(-g.position.x * s + g.position.z * c));
  }

  const totalMs = () => (clip.endSec - clip.startSec) * 1000;
  return {
    stage: {
      group: world, scenery: [], center: new THREE.Vector3(0, 0.9, 0), distance: () => 5.6, dispose: () => rig?.dispose(),
      views: [
        ['右から', () => [-1, 0.06, 0]], ['左から', () => [1, 0.06, 0]], ['正面', () => [0, 0.06, 1]], ['後ろ', () => [0, 0.12, -1]],
        ['ななめ前', () => [0.7, 0.25, 0.8]], ['真上', () => [0.0001, 1, -0.02]],
      ],
    },
    handsLabel: ['打席', '右打ち', '左打ち'],
    editor: () => {
      const form = runnerFormOf(clip.timeline.sample(sec).posture);
      return form ? { url: `/runner-form-editor.html#${form}`, name: RUNNER_FORM_NAMES[form] } : { url: '/batting-form-editor.html', name: '振り抜き' };
    },
    items: Object.entries(RUN_CLIP_NAMES),
    pick: (id, h, ability) => {
      hands = h;
      clip = runClip(id as RunClipId, ability, h);
      restart();
      follow();
    },
    totalMs,
    frames: () => {
      const changes = postureChanges(clip).map((c) => (c.sec - clip.startSec) * 1000);
      const even = Array.from({ length: RUN_FRAMES }, (_, i) => (totalMs() * i) / (RUN_FRAMES - 1));
      // 姿勢が変わる所は必ず入れ、近すぎるコマは省く
      const all = [...changes, ...even.filter((ms) => changes.every((c) => Math.abs(c - ms) > 60))].sort((a, b) => a - b);
      return all.map((ms) => [ms, `${(ms / 1000).toFixed(2)}秒 ${POSTURE_NAMES[clip.timeline.sample(clip.startSec + ms / 1000).posture]}`]);
    },
    seek: (ms) => {
      const goal = clip.startSec + Math.min(ms, totalMs()) / 1000;
      if (goal < sec - 1e-6) restart();
      while (sec < goal - 1e-6) {
        const dt = Math.min(FRAME_SEC, goal - sec);
        sec += dt;
        // 姿勢が変わる直前の形は、次の姿勢へのつなぎに使うので飛ばさない
        const posture = (at: number) => clip.timeline.sample(at).posture;
        step(dt, sec < goal - 1e-6 && posture(sec) === posture(sec + FRAME_SEC) && posture(sec) === posture(Math.min(goal, sec + FRAME_SEC)));
      }
      follow();
    },
    info: () => {
      const s = clip.timeline.sample(sec);
      return `${POSTURE_NAMES[s.posture]}　${s.speedMps.toFixed(1)} m/s`;
    },
  };
}

document.body.innerHTML = `
  <header>
    <h1>フォームの確認</h1>
    <div class="tabs" id="kinds">${KINDS.map(([k, l]) => `<button data-kind="${k}">${l}</button>`).join('')}</div>
    <label id="hands-label"><span></span> <select id="hands"><option value="R"></option><option value="L"></option></select></label>
    <label id="ability-label">走力 <select id="ability"><option value="25">おそい</option><option value="60" selected>ふつう</option><option value="95">はやい</option></select></label>
    <a id="edit" class="edit-link" href="#"></a>
  </header>
  <main>
    <section>
      <div class="bar" id="views"></div>
      <div id="view"><div id="info"></div></div>
      <div class="bar">
        <button id="play" class="main"></button>
        <button id="prev">◀ 1コマ</button><button id="next">1コマ ▶</button>
        <select id="speed" aria-label="再生の速さ"><option value="1">実際の速さ</option><option value="0.5" selected>2分の1</option><option value="0.25">4分の1</option><option value="0.1">10分の1</option></select>
        <input id="scrub" type="range" min="0" step="1" aria-label="再生位置" />
        <span id="time"></span>
      </div>
      <p class="note">画面をなぞると回り、ホイールで大きさが変わります。スペースで再生・停止、← → で1コマずつ動きます。</p>
    </section>
    <section><h2 id="list-name"></h2><div id="list"></div></section>
    <section class="film"><h2>コマの一覧</h2><div id="strip"></div></section>
  </main>`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const view = $('view');
const handsBox = $<HTMLSelectElement>('hands');
const scrub = $<HTMLInputElement>('scrub');

let kind: Kind = 'pitching';
let clip: Clip;
let stage: ReturnType<typeof createFormStage> | null = null;
let item = '';
let viewNo = 0;
let ms = 0;
let playing = true;
let needStrip = false;
const hands = () => handsBox.value as Hands;

function mark(parent: string, on: (b: HTMLButtonElement) => boolean): void {
  $(parent).querySelectorAll('button').forEach((b) => {
    b.classList.toggle('on', on(b));
    b.setAttribute('aria-pressed', String(on(b)));
  });
}
function setPlaying(on: boolean): void {
  playing = on;
  $('play').textContent = on ? '■ 停止' : '▶ 再生';
}
function seek(to: number): void {
  ms = Math.max(0, Math.min(clip.totalMs(), to));
  setPlaying(false);
}

function open(next: Kind): void {
  stage?.dispose();
  ready = false;
  kind = next;
  history.replaceState(null, '', `#${kind}`);
  clip = kind === 'pitching' ? posedClip(pitchFormSpec(), '/pitch-form-editor.html') : kind === 'batting' ? posedClip(battingFormSpec(), '/batting-form-editor.html') : runningClip();
  item = clip.items[0][0];
  stage = createFormStage(clip.stage, view);
  viewNo = 0;
  mark('kinds', (b) => b.dataset.kind === kind);
  const [label, r, l] = clip.handsLabel!;
  $('hands-label').querySelector('span')!.textContent = label;
  handsBox.options[0].textContent = r;
  handsBox.options[1].textContent = l;
  $('ability-label').hidden = kind !== 'running';
  $('list-name').textContent = kind === 'running' ? '動き' : 'フォーム';
  $('views').replaceChildren(...clip.stage.views.map(([name], i) => button(name, () => { viewNo = i; look(); needStrip = true; })));
  $('list').replaceChildren(...clip.items.map(([id, name]) => button(name, () => { item = id; choose(); })));
  choose();
}
function button(text: string, fn: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = text;
  b.onclick = fn;
  return b;
}
function look(): void {
  stage!.setView(viewNo, hands());
  mark('views', (b) => b === $('views').children[viewNo]);
}
function choose(): void {
  clip.pick(item, hands(), Number($<HTMLSelectElement>('ability').value));
  const at = clip.items.findIndex(([id]) => id === item);
  mark('list', (b) => b === $('list').children[at]);
  $('hands-label').hidden = kind === 'running' && !['FIRST', 'HEAD', 'SINGLE', 'DOUBLE', 'HR'].includes(item);
  scrub.max = String(Math.round(clip.totalMs()));
  ms = 0;
  look();
  setPlaying(true);
  needStrip = true;
}

/** コマの絵を、今の見る向きでとり直す */
function drawStrip(): void {
  needStrip = false;
  const source = view.querySelector('canvas')!;
  const now = ms;
  $('strip').replaceChildren(...clip.frames().map(([at, name]) => {
    clip.seek(at);
    stage!.placeCamera();
    stage!.render();
    const c = document.createElement('canvas');
    [c.width, c.height] = [208, 220];
    const h = source.height;
    const w = Math.min(source.width, h * (c.width / c.height));
    c.getContext('2d')!.drawImage(source, (source.width - w) / 2, 0, w, h, 0, 0, c.width, c.height);
    const b = button('', () => seek(at));
    const text = document.createElement('span');
    text.textContent = name;
    b.append(c, text);
    b.dataset.ms = String(at);
    return b;
  }));
  ms = now;
}

document.querySelectorAll<HTMLButtonElement>('[data-kind]').forEach((b) => { b.onclick = () => open(b.dataset.kind as Kind); });
handsBox.onchange = choose;
$('ability').onchange = choose;
window.addEventListener('hashchange', () => {
  const next = location.hash.slice(1) as Kind;
  if (next !== kind && KINDS.some(([k]) => k === next)) open(next);
});
// 編集画面から戻ったときと、別の画面で保存したときに、直しを映す
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
window.addEventListener('storage', () => { needStrip = true; });
$('play').onclick = () => setPlaying(!playing);
$('prev').onclick = () => seek(ms - FRAME_SEC * 1000);
$('next').onclick = () => seek(ms + FRAME_SEC * 1000);
scrub.oninput = () => seek(Number(scrub.value));
window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).closest('select, input')) return;
  if (e.key === 'ArrowLeft') $('prev').click();
  else if (e.key === 'ArrowRight') $('next').click();
  else if (e.key === ' ' && !(e.target as HTMLElement).closest('button')) $('play').click();
  else return;
  e.preventDefault();
});

let last = performance.now();
let ready = false;
function loop(now: number): void {
  requestAnimationFrame(loop);
  const dt = Math.min(100, now - last);
  last = now;
  // 開いた直後は画面の大きさが決まっていないので、1回描いてからコマをとる
  if (needStrip && ready) drawStrip();
  ready = true;
  if (playing) {
    ms += dt * Number($<HTMLSelectElement>('speed').value);
    if (ms > clip.totalMs()) ms = 0;
  }
  clip.seek(ms);
  stage!.placeCamera();
  stage!.render();
  scrub.value = String(Math.round(ms));
  $('time').textContent = `${(ms / 1000).toFixed(2)} / ${(clip.totalMs() / 1000).toFixed(2)}秒`;
  $('info').textContent = clip.info(ms);
  const { url, name } = clip.editor();
  const edit = $<HTMLAnchorElement>('edit');
  if (edit.getAttribute('href') !== url) {
    edit.href = url;
    edit.textContent = `✎「${name}」を編集`;
  }
  const frames = [...$('strip').children] as HTMLElement[];
  const on = frames.filter((f) => Number(f.dataset.ms) <= ms + 0.5).at(-1);
  frames.forEach((f) => f.classList.toggle('on', f === on));
}

const wanted = location.hash.slice(1) as Kind;
open(KINDS.some(([k]) => k === wanted) ? wanted : 'pitching');
requestAnimationFrame(loop);
