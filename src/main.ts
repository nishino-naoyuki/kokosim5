import { sfx } from './audio/sfx';
import { uiSoundOf } from './audio/soundRules';
import './ui/app.css';
import './ui/match-info.css';
import './ui/toss.css';
import './ui/matchTelop.css';
import { hasGame, setNationalView } from './game/state';
import { preloadFaces } from './ui/faceImg';
import { readyLoading } from './ui/loading';
import { actions, setRenderHook, setSubScreen, type ScreenId } from './ui/core';
import { renderBench } from './ui/screens/bench';
import { bindCoach, renderCoach } from './ui/screens/coach';
import { renderCup } from './ui/screens/cup';
import { bindNational, renderNational } from './ui/screens/national';
import { renderEntrance } from './ui/screens/entrance';
import { bindFacility, renderFacility } from './ui/screens/facility';
import { renderGraduation } from './ui/screens/graduation';
import { mountMain, releaseMain, renderMain } from './ui/screens/main';
import { leaveVideo, mountMatch3D, renderMatchScreen } from './ui/screens/match';
import { bindOrder, renderOrder } from './ui/screens/order';
import { bindPlayers, renderPlayers } from './ui/screens/players';
import { bindRecords, renderRecords } from './ui/screens/records';
import { bindSetup, renderSetup } from './ui/screens/setup';
import { bindSchools, renderSchools } from './ui/screens/schools';
import { bindStadiums, renderStadiums } from './ui/screens/stadiums';
import { mountUniformStage } from './ui/uniformEditor';
import { keepFameReady } from './ui/fameKeeper';
import { keepRanking } from './ui/rankKeeper';
import { loadSchoolEdits } from './core/schoolEdits';
import { loadStadiumNames } from './render/stadiumName';
import { bindAnthem, leaveAnthem, renderAnthem } from './ui/screens/anthem';
import { renderTitle } from './ui/screens/title';
import './ui/calendarModal';
import { filmsOnScreen } from './ui/filmFlow';
import { happeningsOnScreen } from './ui/happeningFlow';
import { showDisclaimer } from './ui/disclaimer';
import { mountFullscreenButton } from './ui/fullscreen';
import { bindTraining, renderTraining } from './ui/screens/training';

const stageEl = document.getElementById('viewport-stage') as HTMLElement | null;
const app = document.getElementById('app') as HTMLElement;

/** 画面の基準（横・縦）。横持ちのスマホで、1pxが実寸の1〜1.1pxになる大きさ */
const STAGE_MIN_W = 720;
const STAGE_MIN_H = 360;
/** PCなど大きな画面で拡大する上限。これより広い分は、表示できる範囲を広げるのに使う */
const STAGE_MAX_SCALE = 1.25;

/**
 * 画面の大きさに合わせて、ステージ全体を拡大・縮小する。
 * どの機種でも横720×縦360以上の広さを確保し、文字が読める大きさを保つ
 */
function syncViewportStage(): void {
  if (!stageEl) return;
  const vw = window.visualViewport?.width ?? window.innerWidth;
  const vh = window.visualViewport?.height ?? window.innerHeight;
  const scale = Math.min(vw / STAGE_MIN_W, vh / STAGE_MIN_H, STAGE_MAX_SCALE);
  stageEl.style.width = `${Math.ceil(vw / scale)}px`;
  stageEl.style.height = `${Math.ceil(vh / scale)}px`;
  stageEl.style.transform = `scale(${scale})`;
}

preloadFaces();
void readyLoading();
syncViewportStage();
if (stageEl) {
  mountFullscreenButton(stageEl);
  showDisclaimer(stageEl);
}
window.addEventListener('resize', syncViewportStage);
window.addEventListener('orientationchange', () => setTimeout(syncViewportStage, 60));
window.visualViewport?.addEventListener('resize', syncViewportStage);

function currentScreen(): ScreenId {
  const raw = location.hash.replace(/^#\/?/, '') as ScreenId;
  const valid: ScreenId[] = ['title', 'coach', 'profile', 'setup', 'entrance', 'graduation', 'main', 'players', 'training', 'order', 'facility', 'records', 'match', 'cup', 'bench', 'schools', 'stadiums', 'national', 'anthem'];
  if (!valid.includes(raw)) return 'title';
  if (!['title', 'coach', 'setup', 'schools', 'stadiums'].includes(raw) && !hasGame()) return 'coach';
  return raw;
}

/** 選択などで描き直しても、同じ画面なら見ていた位置を保つ */
const SCROLLERS = '.m-body, .light-body, .drawer-body, .pane-scroll, .rec-scroll, .ord-field-side, .an-scroll';
let shownScreen: ScreenId | null = null;

function render(): void {
  const scr = currentScreen();
  const kept = scr === shownScreen
    ? [...app.querySelectorAll<HTMLElement>(SCROLLERS)].map((el, i) => [i, el.className, el.scrollTop] as const)
    : [];
  if (scr !== shownScreen) setSubScreen(false);
  // 試合の画面を離れたら、サイレンや歓声を消していく
  if (shownScreen === 'match' && scr !== 'match') {
    sfx.leaveScene();
    leaveVideo();
  }
  if (shownScreen === 'anthem' && scr !== 'anthem') leaveAnthem();
  shownScreen = scr;
  draw(scr);
  keepRanking(scr);
  keepFameReady(scr);
  filmsOnScreen(scr);
  happeningsOnScreen(scr);
  mountUniformStage();
  const now = kept.length ? [...app.querySelectorAll<HTMLElement>(SCROLLERS)] : [];
  for (const [i, cls, top] of kept) {
    if (top <= 0) continue;
    const el = now[i]?.className === cls ? now[i] : now.find((x) => x.className === cls);
    if (el) el.scrollTop = top;
  }
}

function draw(scr: ScreenId): void {
  // 日本代表の見え方は、オーダーと試合の画面だけ。ほかの画面は、いつも学校のもの
  if (scr !== 'match' && scr !== 'order') setNationalView(false);
  switch (scr) {
    case 'title':
      app.innerHTML = renderTitle();
      break;
    case 'coach':
    case 'profile':
      app.innerHTML = renderCoach(scr === 'coach' ? 'NEW' : 'EDIT');
      bindCoach(app);
      break;
    case 'setup':
      app.innerHTML = renderSetup();
      bindSetup(app);
      break;
    case 'entrance':
      app.innerHTML = renderEntrance();
      break;
    case 'graduation':
      app.innerHTML = renderGraduation();
      break;
    case 'main':
      app.innerHTML = renderMain();
      mountMain();
      break;
    case 'players':
      app.innerHTML = renderPlayers();
      bindPlayers(app);
      break;
    case 'training':
      app.innerHTML = renderTraining();
      bindTraining(app);
      break;
    case 'order':
      app.innerHTML = renderOrder();
      bindOrder(app);
      break;
    case 'facility':
      app.innerHTML = renderFacility();
      bindFacility(app);
      break;
    case 'records':
      app.innerHTML = renderRecords();
      bindRecords(app);
      break;
    case 'bench':
      app.innerHTML = renderBench();
      break;
    case 'schools':
      app.innerHTML = renderSchools();
      bindSchools(app);
      break;
    case 'stadiums':
      app.innerHTML = renderStadiums();
      bindStadiums(app);
      break;
    case 'national':
      app.innerHTML = renderNational();
      bindNational();
      break;
    case 'anthem':
      app.innerHTML = renderAnthem();
      bindAnthem(app);
      break;
    case 'cup':
      app.innerHTML = renderCup();
      break;
    case 'match':
      releaseMain();
      app.innerHTML = renderMatchScreen();
      mountMatch3D();
      break;
  }
}

// ボタンを押した音。画面が入れ替わる前に鳴らすので、先に受け取る
document.addEventListener('click', (ev) => {
  const el = (ev.target as HTMLElement | null)?.closest<HTMLElement>('button, [data-act]');
  const key = el && uiSoundOf(el.dataset.act);
  if (key) sfx.play(key, { channel: 'UI' });
}, true);
// 使えないボタンは click が届かないので、指を離したときに鳴らす
document.addEventListener('pointerup', (ev) => {
  if ((ev.target as HTMLElement | null)?.closest('button:disabled')) sfx.play(uiSoundOf(undefined, true)!, { channel: 'UI' });
}, true);

// 画面全体のクリックイベント委譲
document.addEventListener('click', (ev) => {
  const target = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-act]');
  if (!target) return;
  if ((target as HTMLButtonElement).disabled) return;
  const act = target.dataset.act!;
  const fn = actions[act];
  if (fn) fn(target, ev);
});

// スペースキーで1球進める ／ Escキーでポップアップを閉じる
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    if (document.querySelector('.modal-back')) {
      actions['close-modal']?.(document.body, ev);
      return;
    }
    if (document.querySelector('.tactics-modal-overlay')) {
      actions['toggle-tactics-drawer']?.(document.body, ev);
      return;
    }
    if (document.querySelector('.time-screen')) {
      actions['time-back']?.(document.body, ev);
      return;
    }
  }
  if ((ev.code === 'Space' || ev.key === 'Enter') && location.hash === '#/match') {
    if (document.querySelector('.inning-board-overlay')) {
      ev.preventDefault();
      actions['close-inning-board']?.(document.body, ev);
      return;
    }
  }
  // 試合前の画面では、文字の入力やボタンのふつうの操作をじゃましない
  if (ev.code === 'Space' && location.hash === '#/match' && document.querySelector('.koshien-match-screen')) {
    if (document.querySelector('.tactics-modal-overlay, .modal-back')) return;
    const act = actions['step-pitch'];
    if (act) {
      ev.preventDefault();
      act(document.body, ev);
    }
  }
});

setRenderHook(render);
window.addEventListener('hashchange', render);
// 確認用の入口（開発サーバーだけ）。セーブデータに触らない、その場かぎりのゲームで画面や場面を開く
if (import.meta.env.DEV && new URLSearchParams(location.search).has('debug')) {
  void import('./dev/debugGame').then(({ startDebug }) => startDebug(render));
} else {
  loadSchoolEdits();
  loadStadiumNames();
  render();
}
