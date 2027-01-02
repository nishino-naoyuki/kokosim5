import { stadiumName } from '../../render/stadiumName';
import { featOf, featText, titleOf, titleText, withSeason } from '../../game/titleCount';
import { strikeoutScene, type BatterGrief, type PitcherJoy, type StrikeoutScene } from '../../match/strikeoutScene';
import { cheerLoopOf, standReactionOf, batQualityOf, catcherCaught, swingHeard } from '../../audio/soundRules';
import { tensionCuts, type TensionCut } from '../../match/tension';
import { CHEER_SCENES, makeCheerScene } from '../cheerScenes';
import type { ShowyStrike } from '../../render/matchPlayers';
import { BATTING_FORM_NAMES, BATTING_FORMS, isSpecialBattingForm, type BattingFormId } from '../../core/battingForm';
import { playerStyle } from '../../render/uniformStyle';
import type { ScoreboardData } from '../../render/stadiumParts';
import { sfx, type VolumeKind } from '../../audio/sfx';
import { CHEER_SONGS, pickSong, type SongChoice, type SongKey } from '../../audio/cheerSongs';
import { loadingHtml, startLoading } from '../loading';
import { abilityRank, calcFirstBaseArrivalSec, estimate50mTimeSec, pitchVelocity } from '../../core/abilities';
import { subPositions } from '../../core/aptitude';
import { calcFielderThrowMetrics, calcThrowScatterSigma } from '../../core/fieldingPhysics';
import { Rng } from '../../core/rng';
import type { Player, Position } from '../../core/types';
import { roundLabel } from '../../core/tournament';
import { manageCpuTeams, mergeMoves, type TeamMove } from '../../match/cpuManager';
import { sendCpuMessengers, type CpuMessenger } from '../../match/cpuMessenger';
import { cpuShiftOf, manageCpuTactics } from '../../match/cpuTactics';
import { dateKey } from '../../core/calendar';
import { billingLabel, billingTitles, createFixture, fixtureKey, practiceOpponents, type Fixture } from '../../game/fixture';
import { rulesOf } from '../../core/matchRules';
import { calledText } from '../../core/matchSim';
import { createCupFixture } from '../../game/cupMatch';
import { nationalBusy, fitStarter } from '../../game/national';
import { cupInProgress, currentCup, matchToday } from '../../game/qualifier';
import type { SchoolEntry } from '../../core/schools';
import { clubGame, finishOfficialMatch, game, setNationalView, touch } from '../../game/state';
import { canSuspend, dropSuspended, openSuspended, suspendedInfo, suspendedNational, takeLost, writeSuspended } from '../../game/suspend';
import { abandonHtml, continueHtml, renderHeldScreen } from '../heldMatch';
import { film, filmChampion, filmedCount, filmState, resumeFilming, saveFilmed, startFilming } from '../../game/filming';
import { TapePlayer, type Tape, type TapeFrame, type TapeOwner } from '../../game/tape';
import { videoFullHtml, videosChanged } from '../videoRoom';
import { VIDEO_MAX } from '../../game/videos';
import { strengthOf } from '../../game/strength';
import { faceImg, prepareFaces, type FaceLook } from '../faceImg';
import {
  initMatch3D,
  type CameraViewMode,
  type CustomBattedBallSummary,
  type InPlayCameraStyle,
  type LiveRunProgress,
  type Match3DScene,
  isRealisticPitchEasingActive,
  setRealisticPitchEasing,
  currentFirstPersonRole,
  currentInPlayCameraStyle,
  currentSpectatorSeat,
  setCameraSettings,
  type FirstPersonRole,
  type SpectatorSeat,
} from '../../render/match3d';
import { FIRST_PERSON_ROLES, SPECTATOR_SEATS } from '../../render/cameraViews';
import type { PitchingFormType } from '../../render/matchPlayers';
import {
  choosePracticeStadium,
  getAllStadiumCatalog,
  PRACTICE_STADIUMS,
  STADIUMS,
  type StadiumCatalogEntry,
  type StadiumSpec,
  computeStadiumBoundaryMetrics,
} from '../../render/stadium';
import { foulGroundOf } from '../../render/groundFoul';
import {
  changePitcher,
  createLiveMatch,
  issueIntentionalWalk,
  dhToField,
  MESSENGER_MAX,
  canPitcherBat,
  coverersOf,
  fielderToMound,
  isDhLocked,
  isTiebreak,
  mayPitch,
  overPitchLimit,
  messengerTarget,
  pinchHit,
  pinchRun,
  replaceFielder,
  sendBatterMessenger,
  sendMessenger,
  swapFielders,
  simulateNineInnings,
  simulateMultipleMatches,
  stepPitch,
  type SimResult,
  shiftNow,
} from '../../match/engine';
import { isHeld, PITCH_INTERVAL_CHOICES, PITCH_INTERVAL_MS, PitchClock, pitchIntervalOf, type PitchHolds } from '../../match/pitchClock';
import type { DefenseShift, LiveBases, LiveMatchState, LiveTeam, MatchSpeed, OffenseTactic, PitchOutcome, ThirdRunnerOrder } from '../../match/types';
import { buntSkill } from '../../match/batting';
import { APPEAL_TITLE, appealCallText, judgeCheckSwing } from '../../match/checkSwing';
import { changeCardHtml, messengerCardHtml } from '../changeCard';
import { actions, closeModal, go, graphicsPickHtml, isSubScreen, openModal, registerActions, schoolName, requestRender, setSubScreen, shell, toast, tabbed, heldByMatch } from '../core';
import { scoreMarks } from '../../core/schoolMark';
import { backNo, esc, HAND, jerseyTag, POS_JA, POS_LONG, rank } from '../format';
import { currentLineup } from '../../game/lineup';
import { squadFor } from '../../game/bench';
import { ownStatNote, ownStatRows, rivalStats } from '../../game/playerStats';
import { BOX_LEGEND, boxBatting, boxLine, boxPitching, boxPos, packBox, type BoxBatter, type BoxPitcher } from '../boxScore';
import { traitMarks } from '../traitPanel';
import { condIcon, stamBar } from '../condIcon';
import { afterCounting, openTeamPopup } from '../teamPopup';
import { ownTired, staminaLeft } from '../../game/mound';
import { fullName, kanaHtml, lineupBoard, LineupPick, posFit, tone } from '../lineupBoard';
import { lineupPick, lineupScreen } from './order';
import { avgText, battingText, battingWithToday, eraText, inningsText, recordText } from '../statTable';
import { plateColors } from '../teamColor';
import { uniformMini } from '../uniformSvg';
import { gameResultOf } from '../../match/book';
import { paNote } from '../../match/paNote';
import { pickHighlights, playText, swingText, whenText } from '../../match/highlights';
import { addPlayed, batRows, pitRows } from '../../game/history';
import { announceCupResult } from './cup';
import { announceNational } from './national';
import { noteAfter } from '../../game/rivals';
import { rivalBefore } from '../rivalTalk';
import { chooseTurn, throwHand, tossOf, type Hand } from '../../game/toss';
import { playHuddle, playWaiting } from '../filmFlow';
import { victorySvg } from '../brush';
import { closingFilm, filmAfterMatch } from '../../game/afterMatch';
import { GRAND_SHOWS, homeTagThrower, LOCAL_SHOW, messengerStyle, type MessengerStyle, showcaseCuts, showEventOf, type ShowCut, type ShowEvent } from '../../match/showcase';
import type { ShowcaseShow, ShowTeam } from '../../render/showcase/showcaseScene';
import { traitsAfterMatch } from '../../game/traitDeeds';
import { addFilm, nextFilm } from '../../game/films';
import { anthemFilm } from '../../game/anthem';
import { bindOpponentScreen, fixtureInfoHtml, pickedOpponent, renderConfirmScreen, resultTelop, renderOpeningScreen, renderOpponentScreen, renderCupWaitScreen, renderTossScreen, showPicked } from './prematch';
import { calloutOverlay, type CalloutKind } from '../CalloutOverlay';
import { homerunText, playCall } from '../playCallout';
import { PLACES, SIZES, SWITCHES, matchDisplay, setMatchDisplay, type DisplaySwitch, type MatchDisplay } from '../matchDisplay';
import type { PitchAnimationOptions } from '../../render/match3d';
import { isStadiumViewerOpen, openStadiumViewer } from '../stadiumViewer';

/** 相手選び → オーダー → 両校のオーダー → 球場を上空から → 両校の挨拶 → 試合 → 結果 */
export type MatchScreenState = 'OPPONENT' | 'PRE_ORDER' | 'TOSS' | 'CONFIRM' | 'SPLASH' | 'CEREMONY' | 'LIVE_3D' | 'RESULT';

let matchScreenState: MatchScreenState = 'OPPONENT';
/** これから行う（行っている）試合の相手・名簿・球場。確認画面と試合で同じものを使う */
let fixture: Fixture | null = null;
let activeMatch: LiveMatchState | null = null;
/** 開始の場面を、もう3D画面で始めたか */
let openingStarted = false;
let match3d: Match3DScene | null = null;
let isAnimating = false;
/** 見ている録画。見ている間は、試合を計算せず、残した結果をこの画面で見せる。ゲームの記録には何も書かない */
let video: { player: TapePlayer; own: TapeOwner; paused: boolean } | null = null;
let pendingCalloutPromise: Promise<void> | null = null;
let autoPlayTimer: number | null = null;
let isTacticsDrawerOpen = false;
/** タイム画面。MENU から、代打・代走・投手交代・守備交代・システムへ進む */
type TimeView = 'MENU' | 'HIT' | 'RUN' | 'PITCHER' | 'FIELD' | 'SYSTEM';
let timeView: TimeView | null = null;
/** プレー中にタイムを押した。この1球が終わったら開く */
let timeCalled = false;
/** 代走を出す塁 */
let runBase: keyof LiveBases = 'b1';
const fieldPick = new LineupPick();
const pitchClock = new PitchClock();
/** 高速モードで、次の1球へ進んでよくなる時刻（チェンジの間） */
let fastHoldUntil = 0;
/** 自動一時停止を出し終えた場面（同じ場面で何度も止めない） */
const announcedPauses = new Set<string>();
let pauseNote = '';

/** 決勝の回の呼び名（roundLabel と同じ） */
const FINAL_ROUND = roundLabel(1, 0);

const MATCH_SPEEDS: readonly MatchSpeed[] = [1, 2, 4, 8, 10, 'FAST'];
const speedLabel = (v: MatchSpeed): string => (v === 'FAST' ? '高速' : `${v}倍`);
/** 動きと演出に掛ける倍率。高速は、出ている1球を片付ける分だけに使う */
const speedRate = (v: MatchSpeed | undefined): number => (v === 'FAST' ? 10 : v ?? 1);

const START_SPEED_KEY = 'kokosim5.matchSpeed.v1';
/** 試合を始めるときの速さ。前の試合で使った速さから始める（試合中に変えた速さも覚える） */
let startSpeed: MatchSpeed = loadStartSpeed();

function loadStartSpeed(): MatchSpeed {
  try {
    const saved = localStorage.getItem(START_SPEED_KEY);
    return MATCH_SPEEDS.find((v) => String(v) === saved) ?? 2;
  } catch {
    return 2; // 読めない環境では、既定の2倍で始める
  }
}

function rememberSpeed(v: MatchSpeed): void {
  startSpeed = v;
  try {
    localStorage.setItem(START_SPEED_KEY, String(v));
  } catch {
    // 保存できない環境では、この場だけ使う
  }
}

/** 一時停止する場面。ピンチには、投手の疲れも入る */
type PauseKind = 'pinch' | 'chance';
const PAUSE_KINDS: readonly [PauseKind, string][] = [['pinch', 'ピンチで一時停止'], ['chance', 'チャンスで一時停止']];
const AUTO_PAUSE_KEY = 'kokosim5.autoPause.v1';
/** ピンチ・チャンスで一時停止するか。前の試合の設定から始める（はじめは両方とも止める） */
let autoPause: Readonly<Record<PauseKind, boolean>> = loadAutoPause();

function loadAutoPause(): Record<PauseKind, boolean> {
  const read = (key: string): string | null => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  // 1つにまとまっていたころの設定があれば、両方に引き継ぐ
  const before = read(AUTO_PAUSE_KEY);
  const on = (kind: PauseKind) => (read(`${AUTO_PAUSE_KEY}.${kind}`) ?? before) !== 'off';
  return { pinch: on('pinch'), chance: on('chance') };
}

/** 設定を変える。試合中なら、その試合にもすぐ使う */
function toggleAutoPause(kind: PauseKind): void {
  autoPause = { ...autoPause, [kind]: !autoPause[kind] };
  if (activeMatch) applyAutoPause(activeMatch);
  try {
    localStorage.setItem(`${AUTO_PAUSE_KEY}.${kind}`, autoPause[kind] ? 'on' : 'off');
  } catch {
    // 保存できない環境では、この場だけ使う
  }
}

function applyAutoPause(m: LiveMatchState): void {
  m.pauseOnPinch = autoPause.pinch;
  m.pauseOnChance = autoPause.chance;
}

const PITCH_INTERVAL_KEY = 'kokosim5.pitchInterval.v1';
/** 自動で投げる間隔（秒）。システムの「速さ」で選び、次の試合からも使う */
let pitchIntervalSec: number = loadPitchInterval();

function loadPitchInterval(): number {
  const standard = PITCH_INTERVAL_MS / 1000;
  try {
    const saved = Number(localStorage.getItem(PITCH_INTERVAL_KEY));
    return PITCH_INTERVAL_CHOICES.find((v) => v === saved) ?? standard;
  } catch {
    return standard;
  }
}

const STRIKE_ZONE_KEY = 'kokosim5.strikeZone.v1';
/** ストライクゾーンの枠を出すか。システムの「表示」で選び、次の試合からも使う（はじめは出す） */
let strikeZoneOn: boolean = loadStrikeZoneOn();

function loadStrikeZoneOn(): boolean {
  try {
    return localStorage.getItem(STRIKE_ZONE_KEY) !== 'off';
  } catch {
    return true;
  }
}

const PAUSE_NOTES: Record<string, string> = {
  CHANCE: 'チャンスです', PINCH: 'ピンチです', STAMINA: '投手が疲れています',
};
/** 高速モードの1球ごとの間隔と、チェンジ・試合終了で得点板を見せる時間 (ms) */
const FAST_PITCH_MS = 45;
/** 高速で、選手交代の札を1枚見せる長さ */
const FAST_CARD_MS = 1500;
const FAST_CHANGE_MS = 650;
const FAST_END_MS = 1800;
/** チェンジで得点板を見せる時間（等倍のとき）。クリックすれば、すぐ次へ進む */
const INNING_BOARD_MS = 10_000;
/** 自動投球の時計を見る間隔 (ms) */
const CLOCK_TICK_MS = 100;
/** 打者アップを出し終えた打席（同じ打席で繰り返さない） */
let introducedPlateAppearance = '';

const CAMERA_MODES: ReadonlyArray<{ id: InPlayCameraStyle; icon: string; label: string; note: string }> = [
  { id: 'TV_BROADCAST', icon: '📺', label: 'TV中継', note: '打者アップ → 投球 → 打球の順に、中継と同じ流れで見る。終盤の緊迫した場面では、顔の寄りも入る' },
  { id: 'DYNAMIC', icon: '🎬', label: 'ダイナミック', note: 'いろいろな角度とズームに切り替わる' },
  { id: 'FIRST_PERSON', icon: '👁️', label: '一人称', note: '選んだ人の目線で見る' },
  { id: 'SPECTATOR', icon: '🏟️', label: '観客席', note: '選んだ席に座り、首を振って打球を追う' },
];

const CAMERA_SETTINGS_KEY = 'kokosim5.camera.v1';

function saveCameraSettings(): void {
  try {
    localStorage.setItem(CAMERA_SETTINGS_KEY, JSON.stringify({
      style: currentInPlayCameraStyle, firstPersonRole: currentFirstPersonRole, spectatorSeat: currentSpectatorSeat,
    }));
  } catch {
    // 保存できない環境では、その場の設定だけ使う
  }
}

function loadCameraSettings(): void {
  try {
    const v = JSON.parse(localStorage.getItem(CAMERA_SETTINGS_KEY) ?? '{}') as Record<string, unknown>;
    setCameraSettings({
      style: CAMERA_MODES.find((x) => x.id === v.style)?.id,
      firstPersonRole: FIRST_PERSON_ROLES.find((x) => x.id === v.firstPersonRole)?.id,
      spectatorSeat: SPECTATOR_SEATS.find((x) => x.id === v.spectatorSeat)?.id,
    });
  } catch {
    // 読めない設定は無視して既定（TV中継）で始める
  }
}
loadCameraSettings();

/** ボタンに出す、今のカメラの名前 */
function cameraLabel(): string {
  const mode = CAMERA_MODES.find((x) => x.id === currentInPlayCameraStyle) ?? CAMERA_MODES[0];
  const detail =
    mode.id === 'FIRST_PERSON'
      ? `：${FIRST_PERSON_ROLES.find((x) => x.id === currentFirstPersonRole)?.label ?? ''}`
      : mode.id === 'SPECTATOR'
        ? `：${SPECTATOR_SEATS.find((x) => x.id === currentSpectatorSeat)?.label ?? ''}`
        : '';
  return `${mode.icon} ${mode.label}${detail}`;
}

function renderCameraSettingsHtml(): string {
  const cur = CAMERA_MODES.find((x) => x.id === currentInPlayCameraStyle) ?? CAMERA_MODES[0];
  const hasRunner = Boolean(activeMatch && (activeMatch.bases.b1 || activeMatch.bases.b2 || activeMatch.bases.b3));
  const chip = (act: string, val: string, label: string, on: boolean) =>
    `<button class="cam-chip ${on ? 'on' : ''}" data-act="${act}" data-val="${val}">${label}</button>`;
  const sub =
    cur.id === 'FIRST_PERSON'
      ? (['攻撃', '守備', '審判', 'ベンチ'] as const)
          .map((g) => `<div class="cam-group"><span>${g}</span><div>${FIRST_PERSON_ROLES.filter((r) => r.group === g)
            .map((r) => chip('set-first-person', r.id, r.label, r.id === currentFirstPersonRole)).join('')}</div></div>`)
          .join('') +
        (currentFirstPersonRole === 'RUNNER' && !hasRunner ? '<p class="cam-note">走者が出るまでは、打者の目線で見ます。</p>' : '')
      : cur.id === 'SPECTATOR'
        ? `<div class="cam-seats">${SPECTATOR_SEATS.map((x) => chip('set-spectator-seat', x.id, x.label, x.id === currentSpectatorSeat)).join('')}</div>`
        : '';
  return `
      <div class="cam-modes">${CAMERA_MODES.map((x) => chip('set-camera-style', x.id, `${x.icon} ${x.label}`, x.id === cur.id)).join('')}</div>
      <p class="cam-note">${cur.note}</p>
      ${sub}`;
}

function renderSpeedPillsHtml(current: MatchSpeed): string {
  return `<div class="tv-speed-pills" role="group" aria-label="試合の速さ">${MATCH_SPEEDS.filter((v) => !video || v !== 'FAST').map((v) =>
    `<button class="sp-btn ${current === v ? 'on' : ''}" data-act="set-speed" data-val="${v}" aria-pressed="${current === v}">${speedLabel(v)}</button>`).join('')}</div>`;
}

/** 試合前に、はじめの速さを1段ずつ変えるボタン */
function startSpeedHtml(): string {
  const i = MATCH_SPEEDS.indexOf(startSpeed);
  const step = (to: number, sign: string, label: string) =>
    `<button data-act="set-start-speed" data-val="${MATCH_SPEEDS[to] ?? ''}" aria-label="${label}" ${MATCH_SPEEDS[to] === undefined ? 'disabled' : ''}>${sign}</button>`;
  return `<div class="start-speed" role="group" aria-label="試合の速さ">${step(i - 1, '－', '遅くする')}<span>速さ<b>${speedLabel(startSpeed)}</b></span>${step(i + 1, '＋', '速くする')}</div>${autoPauseSwitchHtml()}`;
}

/** 「ピンチで一時停止」「チャンスで一時停止」のトグル。試合前と試合中で同じものを使う */
const autoPauseSwitchHtml = (): string =>
  `<div class="pause-switches">${PAUSE_KINDS.map(([kind, label]) => `<button class="pause-switch" role="switch" aria-checked="${autoPause[kind]}" data-act="toggle-auto-pause" data-kind="${kind}"><span>${label}</span><i></i></button>`).join('')}</div>`;

/** 試合の速さと自動一時停止。作戦画面とシステム画面の両方から使う */
const renderSpeedSettingsHtml = (m: LiveMatchState): string => `
      <div class="speed-row">${renderSpeedPillsHtml(m.speed)}${video ? '' : autoPauseSwitchHtml()}</div>
      <div class="speed-row"><b class="speed-label">投球の間隔</b><div class="tv-speed-pills" role="group" aria-label="投球の間隔">${PITCH_INTERVAL_CHOICES.map((v) =>
        `<button class="sp-btn ${pitchIntervalSec === v ? 'on' : ''}" data-act="set-pitch-interval" data-val="${v}" aria-pressed="${pitchIntervalSec === v}">${v}秒</button>`).join('')}</div></div>
      <p class="cam-note">投球は自動です。2倍までは${pitchIntervalSec}秒おき、4倍からは速さに合わせて短くなります。${video ? '' : '「高速」は、球場のスコアボードだけで試合を進めます。ここで選んだ設定は、次の試合でも使います。'}</p>`;

/** 試合終了のあと、結果の画面の前に出す文字。board なら球場の得点板に重ねる */
let gameSet: { champion: boolean; /** 「初優勝」「3年ぶり2回目」。出さない大会では空 */ count: string; /** 続けて優勝したときの「春夏連覇」など */ feat: string; main: string; sub: string; board: boolean; onEnd: () => void } | null = null;

/** 試合終了の整列で重ねる文字。いまの場面のもの */
let closing: { html: string; shown: Set<string> } | null = null;

const closingHtml = (c: { html: string; shown: Set<string> }): string =>
  `<div class="closing-scene ${[...c.shown].join(' ')}" id="closing-scene" data-act="skip-closing">${c.html}
    <div class="cl-word cl-call">ゲーム！</div><div class="cl-word cl-greet">ありがとうございました！</div><div class="op-skip"><span>タップで次へ</span></div></div>`;

/** 点が入ったあとなどの、短いカットの続きを見せている間か */
let showcasing = false;
/** いま映しているカット。スロー再生の間だけ「VTR」を出す */
let showCut = '';

/** 連覇の文字。「優勝！」のあと、金色の「春夏連覇」に替わり、後ろに光、周りに紙ふぶき。時刻は試合の速さに合わせる */
const featHtml = (feat: string): string => `<i class="feat-rays"></i><i class="feat-paper">${Array.from({ length: 34 }, (_, i) => `<i style="left:${(i * 37) % 100}%;--d:${((i * 13) % 20) / 10}s;--s:${2.4 + ((i * 7) % 12) / 10}s;--x:${((i * 29) % 90) - 45}px"></i>`).join('')}</i>
  <svg class="feat-defs" aria-hidden="true"><linearGradient id="feat-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffbe0"/><stop offset=".42" stop-color="#ffd83a"/><stop offset=".55" stop-color="#e89a12"/><stop offset="1" stop-color="#fff0a0"/></linearGradient></svg>
  <div class="feat-words"><b class="win">${victorySvg()}</b><b class="deed">${victorySvg(feat)}</b></div>`;

const gameSetHtml = (): string => (closing ? closingHtml(closing) : gameSet
  ? `<div class="game-set ${gameSet.champion ? 'champion' : ''} ${gameSet.feat ? 'feat' : ''} ${showcasing ? 'in-cuts' : ''}" style="--pace:${(1 / Math.min(3, speedRate(activeMatch?.speed))).toFixed(2)}" data-act="skip-game-set" role="status">${gameSet.feat ? featHtml(gameSet.feat) : `<b>${gameSet.champion ? victorySvg() : gameSet.main}</b>`}${gameSet.count ? `<em>${victorySvg(gameSet.count)}</em>` : ''}<span>${esc(gameSet.sub)}</span></div>`
  : showcasing ? `<div class="showcase-scene" data-act="skip-showcase" data-cut="${showCut}"><p class="vtr"><b>VTR</b><span>スロー再生</span></p></div>` : '');

/** スタンドの歓声（公式戦だけ）。big は大歓声（crowd.wav）。1つのプレーで1回だけ鳴らし、鳴っている間は小さい歓声も重ねない */
function cheerFor(m: LiveMatchState | null, level: number, big = level >= 2): void {
  if (isPractice() || sfx.isLongPlaying('crowd')) return;
  if (big && m?.speed !== 'FAST') sfx.playLong('crowd');
  else sfx.playCheer(level, speedRate(m?.speed));
}

/** スタンドや場面の音を出す試合か。練習試合と高速では出さない */
const isStaged = (m: LiveMatchState | null): boolean => !!m && !isPractice() && m.speed !== 'FAST';

/** 球場のざわめき・応援・セミの声を、いまの場面に合わせる。何度呼んでもよい */
function updateStand(): void {
  const m = activeMatch;
  const on = isStaged(m) && (matchScreenState === 'LIVE_3D' || isOpening()) && !isStadiumViewerOpen();
  // 客が少ないほど小さい。がらがらでも、少しは聞こえる
  const size = 0.35 + 0.65 * Math.sqrt(Math.max(0, Math.min(1, debugCrowd ?? fixture?.crowd ?? 0.5)));
  sfx.setLoop('crowd_ambient', on ? size : 0);
  sfx.setLoop('cicada', on && [7, 8].includes(video?.own.month ?? game().date.month) ? 1 : 0);
  // 応援は攻撃の間だけ。プレーの途中は投げる前の走者で決め、結果を先に知らせない
  const v = m && on && matchScreenState === 'LIVE_3D' && !inningChangeBoard && !gameSet && !closing && (!m.isGameOver || isAnimating) ? viewOf(m) : null;
  const key = v && cheerLoopOf(v.bases);
  const level = v ? size * (isMyAttack(v) ? 1 : 0.7) : 0;
  const song = m && matchScreenState === 'LIVE_3D' && !inningChangeBoard && !gameSet && !closing && !isStadiumViewerOpen() && m.speed !== 'FAST' && (!m.isGameOver || isAnimating) ? songOf(viewOf(m)) : null;
  for (const k of ['cheer_drum', 'cheer_chance'] as const) sfx.setLoop(k, k === key && !song ? level : 0);
  const at = song && viewOf(m!);
  // 得点圏に走者がいるときは、少し大きくする
  sfx.setSong(song, at ? size * (isMyAttack(at) || freePlay() ? 1 : 0.7) * (at.bases.b2 || at.bases.b3 ? 1.2 : 1) : 0);
}

/** 球場ビューの「試合をする」か。応援歌を自分で選べる */
const freePlay = (): boolean => viewerUrl !== null;
/** 球場ビューの試合で流す曲 */
let songChoice: SongChoice = 'RANDOM';
/** いまの打席と、その曲。打者が替わるまで変えない */
let songNow: { atBat: string; key: SongKey } | null = null;
/** いまの打席の応援歌。甲子園大会は打者ごとに選び、球場ビューの試合は選んだ曲。ほかの試合は無し（今までの太鼓） */
function songOf(m: LiveMatchState): SongKey | null {
  const pick = freePlay() ? songChoice : fixture?.koshien && !isPractice() ? 'RANDOM' : 'DRUM';
  if (pick === 'DRUM') return null;
  if (pick !== 'RANDOM') return pick;
  const t = m.isBottom ? m.teamB : m.teamA;
  const atBat = `${m.matchId}/${m.inning}/${m.isBottom}/${t.currentBatterIndex}`;
  if (songNow?.atBat !== atBat) songNow = { atBat, key: pickSong(atBat, songNow?.key) };
  return songNow.key;
}
const songHtml = (): string => `<div class="song-pick">${([['RANDOM', 'おまかせ', '打者ごとに替わる'], ['DRUM', '曲なし', ''], ...CHEER_SONGS.map((s, i) => [s.key, `${i + 1}. ${s.label}`, ''])] as const)
  .map(([v, label, note]) => `<button class="${v === songChoice ? 'on' : ''}" data-act="song-pick" data-val="${v}" aria-pressed="${v === songChoice}"><b>${label}</b>${note ? `<small>${note}</small>` : ''}</button>`).join('')}</div>`;

/** 判定のあとの、スタンドの拍手・ため息・どよめき（公式戦だけ） */
function standReacts(o: PitchOutcome): void {
  const m = demoScene ?? activeMatch;
  if (!m || !isStaged(m)) return;
  const v = heldView ? { ...m, ...heldView } : m;
  const r = standReactionOf(o, { mine: isMyAttack(v), chance: Boolean(v.bases.b2 || v.bases.b3) });
  if (r) sfx.play(r.key, { gain: r.gain, delaySec: 0.3 });
}

/** もう勝敗のジングルを鳴らした試合 */
let jingled: LiveMatchState | null = null;
/** 結果の画面が初めて見えたとき（式典が残っていれば、そのあと）に、1回だけ鳴らす */
function playResultJingle(): void {
  const m = activeMatch;
  if (!m?.isGameOver || jingled === m || matchScreenState !== 'RESULT') return;
  setTimeout(() => {
    if (activeMatch !== m || jingled === m || matchScreenState !== 'RESULT' || document.querySelector('.ceremony')) return;
    jingled = m;
    const mine = m.teamA.isPlayerTeam ? m.teamA : m.teamB;
    if (m.winnerTeamId) sfx.play(m.winnerTeamId === mine.id ? 'jingle_win' : 'jingle_lose', { waitMs: 2000 });
  }, 80);
}

/** 開発用：wins は同じ大会で前に優勝した年、other はもう一方の甲子園で優勝した年、cup=SENBATSU で春 */
function debugTitle(d: DOMStringMap): [count: string, feat: string] {
  const years = (t = '') => t.split(',').filter(Boolean).map(Number);
  const [own, other, year, spring] = [years(d.wins), years(d.other), Number(d.year ?? 2030), d.cup === 'SENBATSU'];
  const level = spring ? 'SENBATSU' : 'KOSHIEN';
  const feat = featText(level, year, { own, spring: spring ? own : other, summer: spring ? other : own });
  return [withSeason(titleText(own, year), feat, level), feat];
}

/** 自校が決勝に勝った試合の「初優勝」「3年ぶり2回目」。大会の試合でなければ空 */
function titleCount(m: LiveMatchState, of: typeof titleOf = titleOf): string {
  if (video) return video.player.tape.head[of === titleOf ? 'champion' : 'feat'] ?? '';
  if (!isOfficial(fixture) || m.roundName !== FINAL_ROUND || (m.teamA.isPlayerTeam ? m.teamA : m.teamB).id !== m.winnerTeamId) return '';
  const level = game().history?.at(-1)?.level;
  return level ? of(game(), level) : '';
}

/** 勝ったチームの喜びと「ゲームセット」を見せてから onEnd へ。walkOff は、直前にもう喜んでいる試合 */
function playGameSetScene(m: LiveMatchState, winner: LiveTeam, final: boolean, walkOff: boolean, onEnd: () => void, count = titleCount(m), feat = titleCount(m, featOf)): void {
  const called = calledText(m.lineScoreA.length, rulesOf(m).innings);
  const champion = final && winner.isPlayerTeam;
  const board = walkOff && !final;
  const finish = () => {
    if (!gameSet) return;
    gameSet = null;
    isAnimating = false;
    onEnd();
    requestRender();
  };
  gameSet = {
    champion, board, onEnd: finish, count: champion ? count : '', feat: champion ? feat : '',
    main: champion ? '優勝！' : 'ゲームセット',
    sub: `${called ? `${called}　` : ''}${winner.name} ${final && !champion ? 'の優勝' : 'の勝利'}　${m.scoreA} - ${m.scoreB}`,
  };
  isAnimating = true;
  heldView = null;
  closeTime();
  // サヨナラなら、得点したときにもう大歓声を鳴らしている
  cheerFor(m, final ? 3 : 2, final && !walkOff);
  if ((final || walkOff) && isStaged(m)) sfx.play('victory_shout', { delaySec: 0.4 });
  updateStand();
  requestRender();
  if (board || !match3d) {
    window.setTimeout(finish, 3200 / Math.min(3, speedRate(m.speed)));
    return;
  }
  // 攻めていたチームが勝ったときも、守りの服装で集まる
  match3d.setPitcherThrows(winner.pitcher.player.throws === 'L' ? 'L' : 'R');
  match3d.setPitcherUniform({ ...playerStyle(winner.uniform), jerseyNumber: jerseyOf(winner, winner.pitcher.player) ?? 1 });
  showDefenders(winner);
  const mates = [...new Set([...winner.bench, ...winner.bullpen, ...winner.retired])].map((p) => ({ face: p, jerseyNumber: jerseyOf(winner, p) }));
  match3d.playGameSet(final ? 'GATHER' : 'TOUCH', mates, winner === m.teamB, () => {
    if (!final || !match3d || !gameSet) finish();
    else playCuts(m, winner, showcaseCuts({ event: 'VICTORY', grand: isGrand(), seed: m.matchId, nth: nthOf(m, 'VICTORY'), onBase: false }), { base: 1 }, finish);
  });
}

const showTeamOf = (m: LiveMatchState, t: LiveTeam): ShowTeam => ({
  style: playerStyle(t.uniform), men: defenders(t), side: t === m.teamB ? 1 : -1, jersey: (p) => jerseyOf(t, p),
  bench: [...new Set([...t.bench, ...t.bullpen, ...t.lineup])].filter((p) => p.id !== t.pitcher.player.id),
});
/** いま攻めている側と守っている側 */
const showTeamsOf = (m: LiveMatchState): Pick<ShowcaseShow, 'attack' | 'defense' | 'seed'> => {
  const [attack, defense] = m.isBottom ? [m.teamB, m.teamA] : [m.teamA, m.teamB];
  return { attack: showTeamOf(m, attack), defense: showTeamOf(m, defense), seed: m.matchId };
};
/** この試合で、同じ出来事を何回見せたか */
let showCounts: { key: string; n: Partial<Record<ShowEvent | 'OFFENSE' | 'DEFENSE', number>> } = { key: '', n: {} };
function nthOf(m: LiveMatchState, event: ShowEvent | 'OFFENSE' | 'DEFENSE'): number {
  if (showCounts.key !== m.matchId) showCounts = { key: m.matchId, n: {} };
  const n = showCounts.n[event] ?? 0;
  showCounts.n[event] = n + 1;
  return n;
}
/** 全国大会か。見せ方の数が変わる */
const isGrand = (): boolean => !!fixture?.national || (debugMatch && !debugPractice);

function playCuts(m: LiveMatchState, attack: LiveTeam, cuts: ShowCut[], more: Pick<ShowcaseShow, 'base' | 'thrower' | 'out' | 'run'>, onEnd: () => void): void {
  const defense = attack === m.teamA ? m.teamB : m.teamA;
  showcasing = true;
  showCut = '';
  isAnimating = true;
  requestRender();
  const onCut = (cut: string) => {
    showCut = cut;
    const el = document.querySelector<HTMLElement>('.showcase-scene');
    if (el) el.dataset.cut = cut;
  };
  match3d!.playShowcase({ cuts, attack: showTeamOf(m, attack), defense: showTeamOf(m, defense), seed: m.matchId, onCut, ...more }, () => {
    showcasing = false;
    onEnd();
  });
}

/** 得点板で見せる、点が入る前とあと */
function boardRunOf(m: LiveMatchState, isBottom: boolean, inning: number, runs: number): ShowcaseShow['run'] {
  const after = stadiumScoreboardData(m);
  const [line, total, side] = isBottom ? (['lineB', 'totalB', 'B'] as const) : (['lineA', 'totalA', 'A'] as const);
  const now = Number(after[line][inning - 1]);
  if (!runs || !(now >= runs)) return undefined;
  return { side, inning, after, before: { ...after, [line]: after[line].map((v, i) => (i === inning - 1 ? String(now - runs) : v)), [total]: after[total] - runs } };
}

/** 得点・本塁打・本塁タッチアウトのあとに、喜ぶスタンドやベンチを見せてから onEnd へ。見せるのは、TV中継で2倍速までの公式戦だけ */
function playShowcaseAfter(m: LiveMatchState, o: PitchOutcome, at: { isBottom: boolean; inning: number; batterId: string; /** 投げる前の走者 */ bases: LiveBases; grand?: boolean; nth?: number }, onEnd: () => void): void {
  const { isBottom, inning, batterId, bases, grand = isGrand() } = at;
  const event = showEventOf(o, m.isGameOver);
  if (!event || !match3d || isPractice() || currentInPlayCameraStyle !== 'TV_BROADCAST' || speedRate(m.speed) > 2) {
    onEnd();
    return;
  }
  const base = ([1, 2, 3] as const).find((b) => m.bases[`b${b}`]?.id === batterId);
  const cuts = showcaseCuts({ event, grand, seed: m.matchId, nth: at.nth ?? nthOf(m, event), onBase: base !== undefined });
  if (!cuts.length) {
    onEnd();
    return;
  }
  const attack = isBottom ? m.teamB : m.teamA;
  const from = o.tracking.runnerMoves?.find((r) => r.out && r.to === 4)?.from;
  const runner = from ? bases[`b${from}`] : null;
  playCuts(m, attack, cuts, { base: base ?? 1, thrower: homeTagThrower(o) ?? undefined, run: boardRunOf(m, isBottom, inning, o.runsScored), out: runner ? { face: runner, jerseyNumber: jerseyOf(attack, runner) } : undefined }, onEnd);
}

/** 整列に出る9人。試合のあとに投手どうしが話す所へ、背番号1のエースを置く（途中で降りていても並ぶ。ほかの守備にいれば、投手と入れかえる） */
function withAce(t: LiveTeam): ReturnType<typeof defenders> {
  const men = { ...defenders(t) };
  const ace = [...Object.values(men), ...t.bench, ...t.bullpen, ...t.retired].find((p) => p && jerseyOf(t, p) === 1);
  if (!ace || ace.id === men.P?.id) return men;
  const role = (Object.keys(men) as (keyof typeof men)[]).find((r) => men[r]?.id === ace.id);
  if (role) men[role] = men.P;
  men.P = ace;
  return men;
}

/** 両校の整列・礼・握手と、大きな結果の帯。高速では省く */
function playClosingScene(m: LiveMatchState, winner: LiveTeam, final: boolean, walkOff: boolean, onEnd: () => void): void {
  if (!match3d || m.speed === 'FAST') {
    onEnd();
    return;
  }
  const shown = new Set<string>();
  const show = (key: string) => () => {
    shown.add(key);
    document.getElementById('closing-scene')?.classList.add(key);
  };
  closing = { shown, html: resultTelop({ title: m.tournamentTitle, note: calledText(m.lineScoreA.length, rulesOf(m).innings) || (m.lineScoreA.length > rulesOf(m).innings ? `延長${m.lineScoreA.length}回` : ''), teams: [{ name: m.teamA.name, score: m.scoreA }, { name: m.teamB.name, score: m.scoreB }] }) };
  isAnimating = true;
  heldView = null;
  requestRender();
  match3d.playClosing({
    teams: { A: playerStyle(m.teamA.uniform), B: playerStyle(m.teamB.uniform) },
    // サヨナラで負けた側は、マウンドにいた投手がうずくまる場面から続くので、替えない
    men: { A: walkOff && winner !== m.teamA ? defenders(m.teamA) : withAce(m.teamA), B: walkOff && winner !== m.teamB ? defenders(m.teamB) : withAce(m.teamB) },
    jersey: (team, p) => jerseyOf(team === 'A' ? m.teamA : m.teamB, p),
    winner: winner === m.teamA ? 'A' : 'B', walkOff, weepers: final || walkOff ? 5 : 2,
  }, {
    onLine: () => undefined,
    onCall: () => {
      show('call')();
      sfx.play('ump_game', { channel: 'CALL' });
    },
    onBow: () => {
      show('bow')();
      sfx.play('voice_thanks');
      // 甲子園大会では、終わりの挨拶に合わせてサイレンが鳴る
      if (hasSiren(m)) sfx.playLong('siren');
    },
    onEnd: () => {
      closing = null;
      isAnimating = false;
      onEnd();
      requestRender();
    },
  });
}

/** 球場の得点板だけを見せているか（チェンジの間と、高速モード） */
function isBoardOnly(): boolean {
  return Boolean(activeMatch && gameSet?.board) || Boolean(activeMatch && !isAnimating && (inningChangeBoard || activeMatch.speed === 'FAST'));
}

function stopAutoPlay(): void {
  if (autoPlayTimer === null) return;
  clearInterval(autoPlayTimer);
  autoPlayTimer = null;
}

/** 自校が攻撃中か */
const isMyAttack = (m: LiveMatchState): boolean => (m.isBottom ? m.teamB : m.teamA).isPlayerTeam;

/** 止めるべき場面なら、作戦の画面を開いて投球を待たせる（高速は止めるだけ）。同じ攻撃（投手の疲れは同じ投手）の間は、1度だけ */
function autoPauseIfNeeded(m: LiveMatchState): boolean {
  const why = m.autoPauseTrigger;
  if (!why || !(why === 'CHANCE' ? m.pauseOnChance : m.pauseOnPinch)) return false;
  // 投手を代えられるのは守りの間だけなので、疲れの知らせは守りになってから出す
  if (why === 'STAMINA' && isMyAttack(m)) return false;
  const mine = m.teamA.isPlayerTeam ? m.teamA : m.teamB;
  const scene = why === 'STAMINA' ? `${why}-${mine.pitcher.player.id}` : `${why}-${m.inning}-${m.isBottom}`;
  if (announcedPauses.has(scene)) return false;
  announcedPauses.add(scene);
  pauseNote = PAUSE_NOTES[why] ?? '勝負所です';
  if (m.speed === 'FAST') stopAutoPlay();
  else if (why === 'STAMINA') openTime('MENU');
  else isTacticsDrawerOpen = true;
  requestRender();
  toast(`🚨 ${pauseNote}。試合を一時停止しました`);
  return true;
}

/** 投手に代打を出したあとの守り。次の投手を監督（プレイヤー）が選ぶまで、投球を待つ */
function askPitcher(m: LiveMatchState): boolean {
  const mine = m.teamA.isPlayerTeam ? m.teamA : m.teamB;
  const over = overPitchLimit(m, mine);
  if (!(mine.needsPitcher || over) || m.isGameOver || isMyAttack(m)) return false;
  mine.needsPitcher = true;
  openTime('PITCHER');
  pauseNote = over ? `${mine.pitcher.player.name.family}が球数の上限に届いたので、次の投手を選んでください` : '投手に代打を出したので、次の投手を選んでください';
  requestRender();
  return true;
}

function pitchHolds(m: LiveMatchState): PitchHolds {
  return {
    playing: isAnimating,
    changing: inningChangeBoard !== null,
    gameOver: m.isGameOver,
    time: timeView !== null,
    tactics: isTacticsDrawerOpen,
    away: isFormEditorOpen || isStadiumViewerOpen() || location.hash !== '#/match' || document.querySelector('.modal-back') !== null,
  };
}

/** 自動投球の時計を動かし始める。高速だけは、一時停止で止まる */
function startAutoPlay(): void {
  stopAutoPlay();
  pauseNote = '';
  pitchClock.reset();
  autoPlayTimer = window.setInterval(autoPlayTick, activeMatch?.speed === 'FAST' ? FAST_PITCH_MS : CLOCK_TICK_MS);
}

function autoPlayTick(): void {
  const m = activeMatch;
  if (!m || matchScreenState !== 'LIVE_3D' || debugHold) return;
  updateStand();
  const holds = pitchHolds(m);
  if (timeCalled && !holds.playing && !holds.changing) {
    if (!m.isGameOver) openTime('MENU');
    requestRender();
    return;
  }
  const held = isHeld(holds);
  if (m.speed === 'FAST') {
    if (!held && !askPitcher(m)) playFastPitch(m);
    return;
  }
  if (video && (video.paused || held || showVideoScene())) {
    pitchClock.reset();
    return;
  }
  if (!held && !video && askPitcher(m)) return;
  if (!held && !video && (announceChanges(m) || showWaitingMessenger(m) || announceMessenger(m))) return;
  const ready = !held && !runBatterIntroIfNeeded() && !runTensionIfNeeded(activeMatch!);
  if (ready && !video && autoPauseIfNeeded(m)) return;
  const now = performance.now();
  const due = pitchClock.tick(now, ready, pitchIntervalOf(m.speed, pitchIntervalSec * 1000));
  const bar = document.getElementById('tv-pitch-clock');
  if (bar) bar.style.transform = `scaleX(${pitchClock.progress(now, pitchIntervalOf(m.speed, pitchIntervalSec * 1000))})`;
  if (due) actions['step-pitch'](document.body, new Event('click'));
}

function openTime(view: TimeView): void {
  timeCalled = false;
  isTacticsDrawerOpen = false;
  selectedSubCandidateId = null;
  selectedCoverId = null;
  fieldPick.clear();
  timeView = view;
}

/** 試合に戻る。投球の間隔は、戻った時から数え直す */
function closeTime(): void {
  timeView = null;
  timeCalled = false;
  isTacticsDrawerOpen = false;
  pauseNote = '';
}

/** まだ見せていない選手交代（自校は「タイム」で決めた分） */
let waitingMoves: { match: LiveMatchState; moves: TeamMove[] } | null = null;
/** 見せている選手交代 */
let changeScene: TeamMove | null = null;
/** 見せている、相手校の伝令 */
let messengerScene: CpuMessenger | null = null;
/** 両校の投手（代打を出されて回の変わり目に代わった投手も、画面で知らせるため） */
let pitchersSeen: { match: LiveMatchState; A: Player; B: Player } | null = null;

function movesOf(m: LiveMatchState): TeamMove[] {
  if (waitingMoves?.match !== m) waitingMoves = { match: m, moves: [] };
  return waitingMoves.moves;
}

/** 打席の始まる前に、相手校の監督の交代を決めて、見せる順に並べる。見せるものがあれば true */
function queueChanges(m: LiveMatchState): boolean {
  if (pitchersSeen?.match !== m) pitchersSeen = { match: m, A: m.teamA.pitcher.player, B: m.teamB.pitcher.player };
  const before = pitchersSeen;
  const moves = movesOf(m);
  moves.push(...manageCpuTeams(m));
  for (const [key, team] of [['A', m.teamA], ['B', m.teamB]] as const) {
    const now = team.pitcher.player;
    if (now.id !== before[key].id && !moves.some((v) => (v.kind === 'PITCHER' || v.pos === 'P') && v.team.id === team.id)) moves.unshift({ kind: 'PITCHER', team, out: before[key], in: now });
  }
  pitchersSeen = { match: m, A: m.teamA.pitcher.player, B: m.teamB.pitcher.player };
  return moves.length > 0;
}

const takeMoves = (m: LiveMatchState): TeamMove[] => mergeMoves(movesOf(m).splice(0));
const jerseyIn = (team: LiveTeam) => (p: Player) => jerseyOf(team, p);
const changeSceneHtml = (): string => (changeScene
  ? `<div class="change-scene" data-act="skip-change" role="status">${changeCardHtml(changeScene, jerseyIn(changeScene.team))}<small>クリックで次へ</small></div>`
  : messengerScene ? `<div class="change-scene" role="status">${messengerCardHtml(messengerScene)}</div>` : '');

/** プレーの途中やチェンジの間に出した、自校の伝令。その場面が終わってから見せる */
let waitingMessenger: { match: LiveMatchState; attacking: boolean } | null = null;

/** 待たせていた自校の伝令を見せる。見せたら true。もう効いていなければ（次の打者に替わったなど）見せない */
function showWaitingMessenger(m: LiveMatchState): boolean {
  const sent = waitingMessenger;
  waitingMessenger = null;
  const mine = m.teamA.isPlayerTeam ? m.teamA : m.teamB;
  if (sent?.match !== m || sent.attacking !== isMyAttack(m) || !messengerTarget(m, mine)) return false;
  syncMatch3DRunnerFromState();
  showMessenger(m, mine, sent.attacking);
  requestRender();
  return isAnimating;
}

/** 相手校の伝令を見せる。送っていれば true */
function announceMessenger(m: LiveMatchState): boolean {
  const [sent] = sendCpuMessengers(m);
  if (!sent) return false;
  if (m.speed === 'FAST') {
    film('MESSENGER', m, { messenger: { team: sent.team, attacking: sent.attacking, card: sent } });
    fastHoldUntil = performance.now() + FAST_CARD_MS;
    void calloutOverlay.showCard([messengerCardHtml(sent)], FAST_CARD_MS);
    return true;
  }
  syncMatch3DRunnerFromState();
  showMessenger(m, sent.team, sent.attacking, sent);
  requestRender();
  return true;
}

/** 選手交代を、1人ずつ専用の場面で見せる。見せるものがあれば true */
function announceChanges(m: LiveMatchState): boolean {
  if (!queueChanges(m)) return false;
  const moves = takeMoves(m);
  if (moves.length === 0) return false;
  film('CHANGE', m, { moves });
  showChanges(m, moves);
  return true;
}

/** 選手交代を、1人ずつ専用の場面で見せる */
function showChanges(m: LiveMatchState, moves: TeamMove[]): void {
  isAnimating = true;
  heldView = null;
  currentRadarPitch = moves.some((v) => v.kind === 'PITCHER') ? null : currentRadarPitch;
  syncMatch3DRunnerFromState();
  void (async () => {
    for (const [i, v] of moves.entries()) {
      if (activeMatch !== m || !match3d) break;
      changeScene = v;
      requestRender();
      if (i === 0 && isStaged(m)) sfx.play('applause', { gain: 0.7 });
      const card = document.querySelector('.chg-card')?.getBoundingClientRect();
      const screen = document.querySelector('.change-scene')?.getBoundingClientRect();
      const footer = card && screen?.height ? Math.min(0.5, (screen.bottom - card.top) / screen.height) : 0;
      const mate = (p: Player) => ({ face: p, jerseyNumber: jerseyOf(v.team, p) });
      await new Promise<void>((done) => match3d!.playSubstitution({
        kind: v.kind, in: mate(v.in), out: mate(v.out), base: v.base && (Number(v.base[1]) as 1 | 2 | 3), pos: v.pos, otherPos: v.otherPos, brief: i > 0 || Boolean(v.from), alone: v.toMound, footer,
      }, m.isBottom, done));
    }
    changeScene = null;
    if (activeMatch !== m) return;
    isAnimating = false;
    requestRender();
  })();
}

/** 高速モードの1球。ふだんと同じ試合計算を進め、球場の得点板だけを書き換える */
function playFastPitch(m: LiveMatchState): void {
  if (performance.now() < fastHoldUntil || autoPauseIfNeeded(m)) return;
  const [inning, isBottom] = [m.inning, m.isBottom];
  if (queueChanges(m)) {
    // 高速では、札だけを短く見せる
    const moves = takeMoves(m);
    if (moves.length > 0) {
      film('CHANGE', m, { moves });
      const ms = FAST_CARD_MS * moves.length;
      fastHoldUntil = performance.now() + ms;
      void calloutOverlay.showCard(moves.map((v) => changeCardHtml(v, jerseyIn(v.team))), FAST_CARD_MS);
      return;
    }
  }
  if (announceMessenger(m)) return;
  film('BEFORE', m);
  manageCpuTactics(m, matchRng);
  film('PITCH', m, { outcome: stepPitch(m, matchRng) });
  settleMatch(m);
  saveMatch();
  match3d?.setScoreboard(stadiumScoreboardData(m));
  if (m.isGameOver) {
    stopAutoPlay();
    requestRender();
    window.setTimeout(() => {
      if (activeMatch !== m || matchScreenState !== 'LIVE_3D') return;
      showResult(m);
    }, FAST_END_MS);
  } else if (m.inning !== inning || m.isBottom !== isBottom) {
    currentRadarPitch = null;
    fastHoldUntil = performance.now() + FAST_CHANGE_MS;
  }
}

/** 得点板だけの画面。3D画面は球場の得点板を大写しし、下の帯に案内と操作を置く */
function renderBoardScreenHtml(m: LiveMatchState): string {
  const half = (inning: number, bottom: boolean) => `${inning}回${bottom ? '裏' : '表'}`;
  let bar: string;
  if (inningChangeBoard) {
    const { endedInning, endedIsBottom, nextInning, nextIsBottom } = inningChangeBoard;
    const stat = (t: LiveMatchState['teamA'], hits: number, errors: number) =>
      `<span><b>${esc(t.name)}</b> 安打${hits} 失策${errors}</span>`;
    bar = `
      <b class="bb-title">${half(endedInning, endedIsBottom)} 終了</b>
      <div class="bb-stats">${stat(m.teamA, m.hitsA, m.errorsA)}${stat(m.teamB, m.hitsB, m.errorsB)}</div>
      <span class="bb-next">次は${half(nextInning, nextIsBottom)} ${esc((nextIsBottom ? m.teamB : m.teamA).name)}の攻撃${nextInning >= rulesOf(m).tiebreak ? '<b class="bb-tie">タイブレーク 無死一・二塁から</b>' : ''}</span>
      <button class="ib-continue-btn" data-act="close-inning-board">▶ 次の回へ（Space / クリック）</button>`;
  } else if (m.isGameOver) {
    const won = (m.teamA.isPlayerTeam ? m.teamA : m.teamB).id === m.winnerTeamId;
    bar = `<b class="bb-title">${m.roundName === FINAL_ROUND && won ? `🏆 ${victorySvg()}${titleCount(m, featOf) ? ` ${victorySvg(titleCount(m, featOf))}` : ''}${titleCount(m) ? ` ${victorySvg(titleCount(m))}` : ''}` : 'ゲームセット'}</b><span class="bb-next">${calledText(m.lineScoreA.length, rulesOf(m).innings)}</span>`;
  } else {
    const paused = autoPlayTimer === null;
    bar = `
      <b class="bb-title">${paused ? esc(pauseNote || '一時停止中') : '高速で進行中'}</b>
      ${renderSpeedPillsHtml(m.speed)}
      <button class="tv-action-pill ${paused ? '' : 'active'}" data-act="toggle-autoplay">${paused ? '▶ 再開' : '⏸️ 一時停止'}</button>
      ${autoPauseSwitchHtml()}
      ${paused && canSuspend() ? '<button class="tv-action-pill" data-act="suspend-match">💾 中断</button>' : ''}
      ${paused ? '<span class="bb-next">1〜10倍を選ぶと、この場面から試合を見られます</span>' : ''}`;
  }
  return `
  <div class="koshien-match-screen board-screen">
    <div id="match-canvas-host" class="match-canvas-host"></div>
    ${endMatchHtml()}
    ${inningChangeBoard ? '<div class="inning-board-overlay" data-act="close-inning-board"></div>' : ''}
    ${gameSetHtml()}
    ${gameSet ? '' : `<div class="board-bar">${bar}</div>`}
  </div>`;
}

function applyCameraSettings(next: Parameters<typeof setCameraSettings>[0]): void {
  setCameraSettings(next);
  saveCameraSettings();
  match3d?.refreshCameraView();
  // TV中継を選んだら、今の打者のアップから見せる
  if (next.style === 'TV_BROADCAST') introducedPlateAppearance = '';
  requestRender();
}

function setBatterCaptionVisible(on: boolean): void {
  document.getElementById('tv-batter-caption')?.classList.toggle('visible', on);
}

/** いまの打者。after=1 なら、その次の打者 */
const batterUp = (m: LiveMatchState, after = 0): Player => {
  const team = m.isBottom ? m.teamB : m.teamA;
  return team.lineup[(team.currentBatterIndex + after) % team.lineup.length];
};

/** TV中継のアップに備えて、打者の顔を先に描く。描けなくても、FACE_WAIT_MS で先へ進む */
async function prepareBatter(p: Player): Promise<void> {
  if (!match3d || currentInPlayCameraStyle !== 'TV_BROADCAST') return;
  await Promise.race([match3d.prepareBatterFace(p), new Promise((r) => setTimeout(r, FACE_WAIT_MS))]);
}

/** 打者の顔が描けるのを待ち始めた時刻と、その打席。画面が固まらないよう、長くても FACE_WAIT_MS で始める */
let faceWait = { key: '', since: 0 };
const FACE_WAIT_MS = 3000;

/** TV中継で打者が替わっていたら、打者アップを始める。上映中なら true */
function runBatterIntroIfNeeded(): boolean {
  if (!match3d || !activeMatch || matchScreenState !== 'LIVE_3D' || activeMatch.speed === 'FAST' || debugHold) return false;
  if (match3d.isBatterIntroActive()) {
    setBatterCaptionVisible(true);
    return true;
  }
  if (isAnimating || inningChangeBoard || activeMatch.isGameOver || timeView || isFormEditorOpen || isBatterDemoActive()) return false;
  const team = activeMatch.isBottom ? activeMatch.teamB : activeMatch.teamA;
  const batter = batterUp(activeMatch);
  const key = `${activeMatch.inning}-${activeMatch.isBottom}-${team.currentBatterIndex}-${batter.id}`;
  if (key === introducedPlateAppearance) return false;
  // 交代や伝令があるときは、その場面が先（打者はあとで映す）
  if (video ? video.paused || video.player.upcoming !== 'PITCH' : queueChanges(activeMatch) || waitingMessenger?.match === activeMatch) return false;
  if (currentInPlayCameraStyle === 'TV_BROADCAST') {
    // 顔は少し遅れて描かれる。描く前にアップにすると、前の打者の顔が映る
    if (faceWait.key !== key) {
      syncMatch3DRunnerFromState();
      faceWait = { key, since: performance.now() };
    }
    if (!match3d.isBatterFaceReady() && performance.now() - faceWait.since < FACE_WAIT_MS) return true;
  }
  introducedPlateAppearance = key;
  if (currentInPlayCameraStyle !== 'TV_BROADCAST') return false;
  match3d.playBatterIntro(() => {
    setBatterCaptionVisible(false);
    // アップのあと、投球を待つ間に、次の打者の顔を描いておく
    if (activeMatch && !activeMatch.isGameOver) void prepareBatter(batterUp(activeMatch, 1));
  });
  setBatterCaptionVisible(true);
  return true;
}
/** 緊迫の場面の寄りを、この打席でどこまで見せたか */
let tensionShown: { key: string; stages: Set<string>; nth: number } = { key: '', stages: new Set(), nth: 0 };

/** 試合が動きそうな場面では、投球の前に投手・打者・祈るスタンドの寄りをはさむ（TV中継）。上映中なら true */
function runTensionIfNeeded(m: LiveMatchState): boolean {
  if (!match3d) return false;
  if (match3d.isTensionActive()) return true;
  if (currentInPlayCameraStyle !== 'TV_BROADCAST' || isPractice()) return false;
  if (isAnimating || timeView || isFormEditorOpen || isBatterDemoActive()) return false;
  if (tensionShown.key !== introducedPlateAppearance) tensionShown = { key: introducedPlateAppearance, stages: new Set(), nth: tensionShown.nth + (tensionShown.stages.size ? 1 : 0) };
  const next = tensionCuts(m, tensionShown.stages, !!fixture?.national, tensionShown.nth);
  if (!next) return false;
  tensionShown.stages.add(next.stage);
  match3d.playTension(next.cuts, m.isBottom, showTeamsOf(m));
  return match3d.isTensionActive();
}
let selectedSubCandidateId: string | null = null;
/** 守備の野手を投げさせるとき、空いた守備に入れる選手 */
let selectedCoverId: string | null = null;
let inningChangeBoard: {
  endedInning: number;
  endedIsBottom: boolean;
  nextInning: number;
  nextIsBottom: boolean;
} | null = null;
let inningChangeAutoTimer: number | null = null;
/** 試合の乱数。中断した試合を再開するときは、続きから使う */
let matchRng = new Rng(`match-${Date.now()}`);
/** 確認用：次の1球だけ、結果のわかっている乱数を使う */
let riggedRng: Rng | null = null;

const OFFENSE_TACTIC_LABELS: Record<OffenseTactic, string> = {
  NORMAL: '通常（サインなし）',
  AGGRESSIVE: '⚡ 積極打法',
  OPPOSITE: '➡️ 逆方向意識',
  LOW_BALL: '⬇️ 低め見逃せ',
  HIGH_BALL: '⬆️ 高め見逃せ',
  POWER: '💥 強振',
  CONTACT: '🎯 ミート重視',
  PATIENCE: '✋ 待球（待て）',
  BUNT: '⚾ 送りバント',
  SAFETY_BUNT: '🏃 セーフティバント',
  HIT_AND_RUN: '🔥 ヒット＆ラン',
  SQUEEZE: '🚨 スクイズ',
  SAFETY_SQUEEZE: '🚨 セーフティスクイズ',
  STEAL: '⚡ 盗塁',
};

const DEFENSE_SHIFT_LABELS: Record<DefenseShift, string> = {
  HALFWAY: '中間守備',
  NORMAL: '通常シフト',
  FORWARD: '前進守備',
  DOUBLE_PLAY: '併殺シフト',
  DEEP_OUTFIELD: '長打警戒',
  SHALLOW_OUTFIELD: '外野前進',
  BUNT_DEFENSE: 'バント警戒',
};

// 案B：3D骨格ボーン連続フォーム ＆ フォームエディタ確認デモ用ステート
type DevModalTab = 'SIMULATION' | 'FORM_EDITOR' | 'BATTER_EDITOR' | 'PHYSICS_LAB' | 'EFFECTS_TEST';
let devModalActiveTab: DevModalTab = 'PHYSICS_LAB';
let batterDemoPhase = 0.0;
let batterDemoHandedness: 'R' | 'L' = 'R';
let batterDemoForm: BattingFormId = 'STANDARD';
// 打者デモパネルを閉じた後も、選んだ姿勢を残すためのフラグ（次の1球で解除）
let batterDemoPoseLocked = false;

function isBatterDemoActive(): boolean {
  return (isFormEditorOpen && devModalActiveTab === 'BATTER_EDITOR') || batterDemoPoseLocked;
}
let batterStageLabel = '① 構え (Stance: 投手凝視・静止)';

interface DevPhysicsTestState {
  stadiumKey: string;
  exitVelocityKmh: number;
  launchAngleDeg: number;
  sprayAngleDeg: number;
  runnerSpeed: number;
  runnerAccel: number;
  runnerReaction: number;
  bats: 'R' | 'L';
  applyRunnerToMatch: boolean;
  fielderReaction: number;
  fielderFielding: number;
  fielderArm: number;
  fielderControl: number;
  fielderGuts: number;
  applyDefenseToAllFielders: boolean;
  lastSummary: CustomBattedBallSummary | null;
}

const DEV_STADIUM_CHOICES: { key: string; shortLabel: string; spec: StadiumSpec }[] = [
  { key: 'practiceA', shortLabel: '練習A (90/120)', spec: PRACTICE_STADIUMS.practiceA },
  { key: 'practiceB', shortLabel: '練習B (85/118)', spec: PRACTICE_STADIUMS.practiceB },
  { key: 'schoolGround', shortLabel: '学校G (88/116)', spec: PRACTICE_STADIUMS.schoolGround },
  { key: 'koshien', shortLabel: '甲陽園 (95/118)', spec: STADIUMS.koshien },
  { key: 'jingu', shortLabel: '外苑の杜 (97.5/120)', spec: STADIUMS.jingu },
  { key: 'rareWeird', shortLabel: '変形 (L100/R70)', spec: PRACTICE_STADIUMS.rareWeird },
  { key: 'rarePrison', shortLabel: '狭高塀 (70/100)', spec: PRACTICE_STADIUMS.rarePrison },
  { key: 'rareDeep', shortLabel: '広大 (120/126)', spec: PRACTICE_STADIUMS.rareDeep },
];

const devPhysicsTest: DevPhysicsTestState = {
  stadiumKey: 'practiceA',
  exitVelocityKmh: 118,
  launchAngleDeg: -4,
  sprayAngleDeg: -19,
  runnerSpeed: 50,
  runnerAccel: 50,
  runnerReaction: 50,
  bats: 'R',
  applyRunnerToMatch: false,
  fielderReaction: 50,
  fielderFielding: 50,
  fielderArm: 50,
  fielderControl: 50,
  fielderGuts: 50,
  applyDefenseToAllFielders: false,
  lastSummary: null,
};

const ALL_STADIUM_CATALOG: StadiumCatalogEntry[] = getAllStadiumCatalog();

function resolveCurrentStadiumKey(spec: StadiumSpec | undefined): string {
  if (!spec) return '';
  if (spec.isSchoolGround) return 'schoolGround';
  const hitAll = ALL_STADIUM_CATALOG.find((c) => c.spec.name === spec.name);
  if (hitAll) return hitAll.key;
  const hitQuick = DEV_STADIUM_CHOICES.find((c) => c.spec.name === spec.name);
  return hitQuick ? hitQuick.key : '';
}

function applyLabStadiumByKey(key: string): void {
  const foundSpec =
    ALL_STADIUM_CATALOG.find((c) => c.key === key)?.spec ??
    DEV_STADIUM_CHOICES.find((c) => c.key === key)?.spec;
  if (!foundSpec) return;
  devPhysicsTest.stadiumKey = key;
  if (activeMatch) activeMatch.stadium = foundSpec;
  match3d?.setStadium(foundSpec);
  requestRender();
  toast(`🏟️ 球場を「${stadiumName(foundSpec)}」(${foundSpec.foulLine}/${foundSpec.center}m・塀${foundSpec.fenceHeight}m) に切替`);
}

interface PitcherDevParams {
  arm: number;
  form: number;
  control: number;
  breaking: number;
  stamina: number;
  guts: number;
  condition: number;
  throws: 'R' | 'L';
}

let devPitcherParams: PitcherDevParams = {
  arm: 50,
  form: 50,
  control: 50,
  breaking: 50,
  stamina: 50,
  guts: 50,
  condition: 0,
  throws: 'R',
};

let devSimResult: SimResult | null = null;

/** 開発チート機能：スライダーで設定した投手パラメータをマウンド上の登板中投手に即時同期 */
function syncDevPitcherToLiveMatch(): void {
  if (!activeMatch) return;
  const pitchingTeam = activeMatch.isBottom ? activeMatch.teamA : activeMatch.teamB;
  const pitcher = pitchingTeam.pitcher?.player;
  if (pitcher) {
    pitcher.abilities.arm = devPitcherParams.arm;
    pitcher.abilities.form = devPitcherParams.form;
    pitcher.abilities.control = devPitcherParams.control;
    pitcher.abilities.breaking = devPitcherParams.breaking;
    pitcher.abilities.stamina = devPitcherParams.stamina;
    pitcher.abilities.guts = devPitcherParams.guts;
    pitcher.condition = devPitcherParams.condition;
    pitcher.throws = devPitcherParams.throws;
  }
  demoThrows = devPitcherParams.throws;
  match3d?.setPitcherThrows(demoThrows);
}

let demoForm: PitchingFormType = 'OVERHAND_HIGH';
let demoThrows: 'R' | 'L' = 'R';
let demoCameraMode: CameraViewMode = 'PITCH_VIEW';
let demoPhase = 0.0;
let isFormEditorOpen = false;
let demoJerseyNumber = 1;
let demoUniformPattern: 'NORMAL' | 'PINSTRIPE' | 'ACCENT_LINE' = 'ACCENT_LINE';
let demoColorPreset = 'SEIUN';
let demoColorMaskMode = false;
let demoModifiers: {
  legLiftHeight: number;
  pelvisSinkDepth: number;
  armSlotOffsetDeg: number;
  torsoTiltOffsetDeg: number;
  strideLengthScale: number;
} = {
  legLiftHeight: 1.0,
  pelvisSinkDepth: 1.0,
  armSlotOffsetDeg: 0,
  torsoTiltOffsetDeg: 0,
  strideLengthScale: 1.0,
};

// 打ったときに左下へ出す、投球と打球のデータ
let isTrackingVisible = false;
let trackingData = { pitch: '', speed: '', exit: '', angle: '', far: '' };

/** ホームランのときの、左下の小さな表示か */
let isHomerunCard = false;

const trackingOf = (o: PitchOutcome): typeof trackingData => ({
  far: o.inPlayOutcome === 'HR' && o.tracking.hitDistanceMeters ? `${Math.round(o.tracking.hitDistanceMeters)} m` : '',
  pitch: PITCH_NAME_JA[o.pitchType] || o.pitchType,
  speed: `${Math.round(o.speedKmh)} km/h`,
  exit: o.tracking.exitVelocityKmh === undefined ? '—' : `${Math.round(o.tracking.exitVelocityKmh)} km/h`,
  angle: o.tracking.launchAngleDeg === undefined ? '—' : `${Math.round(o.tracking.launchAngleDeg)}°`,
});

const trackingRows = (d: typeof trackingData): string => `<div class="trk-title">打球データ</div>
  ${[...(isHomerunCard ? [] : [['球種', d.pitch], ['球速', d.speed]]), ['打球の速さ', d.exit], ['打球の角度', d.angle], ...(d.far ? [['飛距離', d.far]] : [])].map(([k, v]) => `<div class="trk-line"><span class="k">${k}</span><span class="v">${v}</span></div>`).join('')}${isHomerunCard ? '<div class="trk-skip">画面を押すと次へ</div>' : ''}`;

export function updateTrackingCardDOM(visible: boolean, data?: typeof trackingData): void {
  const card = document.querySelector('.trk-stats-card') as HTMLElement | null;
  if (!card) return;
  if (!visible) {
    card.classList.remove('visible');
    return;
  }
  if (data) {
    card.innerHTML = trackingRows(data);
    card.classList.toggle('hr', isHomerunCard);
  }
  card.classList.add('visible');
}

// ===========================================================================
// 右下ライブ走塁ダイアモンド（RUNNER / 走塁状況）リアルタイム更新エンジン
// ===========================================================================
interface BasePresence {
  b1: boolean;
  b2: boolean;
  b3: boolean;
}

let liveRunProgressState: LiveRunProgress | null = null;

function baseProgressToXY(p: number): { x: number; y: number } {
  const clamped = Math.max(0, Math.min(4, p));
  const home = { x: 90, y: 102 };
  const b1 = { x: 130, y: 62 };
  const b2 = { x: 90, y: 22 };
  const b3 = { x: 50, y: 62 };
  const pts = [home, b1, b2, b3, home];
  const seg = Math.min(3, Math.floor(clamped));
  const f = clamped - seg;
  return {
    x: pts[seg].x + (pts[seg + 1].x - pts[seg].x) * f,
    y: pts[seg].y + (pts[seg + 1].y - pts[seg].y) * f,
  };
}

/** 走者カードの縮尺（塁の対角の半分 19.4m が 40px） */
const DIAMOND_PX_PER_M = 40 / 19.4;
/** 走者カードの、走者の丸の半径 */
const RUNNER_DOT_R = 14;

function renderLiveRunnerDynamicLayer(staticBases: BasePresence): {
  svgDynamic: string;
  badgeText: string;
  badgeTone: 'idle' | 'run' | 'safe' | 'out' | 'foul';
} {
  const run = liveRunProgressState;
  const activeRun = Boolean(run && run.active);

  if (!activeRun || !run) {
    // 待機中・投球前：現在の出塁走者のみを表示
    const b1Col = staticBases.b1 ? '#f59e0b' : '#e2e8f0';
    const b2Col = staticBases.b2 ? '#f59e0b' : '#e2e8f0';
    const b3Col = staticBases.b3 ? '#f59e0b' : '#e2e8f0';
    const markers: string[] = [];
    if (staticBases.b1) markers.push(`<circle cx="130" cy="62" r="${RUNNER_DOT_R}" fill="#fbbf24" stroke="#0f172a" stroke-width="2"/>`);
    if (staticBases.b2) markers.push(`<circle cx="90" cy="22" r="${RUNNER_DOT_R}" fill="#fbbf24" stroke="#0f172a" stroke-width="2"/>`);
    if (staticBases.b3) markers.push(`<circle cx="50" cy="62" r="${RUNNER_DOT_R}" fill="#fbbf24" stroke="#0f172a" stroke-width="2"/>`);

    const count = (staticBases.b1 ? 1 : 0) + (staticBases.b2 ? 1 : 0) + (staticBases.b3 ? 1 : 0);
    const label =
      count === 3 ? '満塁' :
      count === 0 ? '走者なし' :
      [staticBases.b1 ? '一' : '', staticBases.b2 ? '二' : '', staticBases.b3 ? '三' : ''].filter(Boolean).join('・') + '塁';

    return {
      svgDynamic: `
        <rect x="125.5" y="57.5" width="9" height="9" fill="${b1Col}" stroke="#0f172a" stroke-width="1.2" transform="rotate(45 130 62)"/>
        <rect x="85.5" y="17.5" width="9" height="9" fill="${b2Col}" stroke="#0f172a" stroke-width="1.2" transform="rotate(45 90 22)"/>
        <rect x="45.5" y="57.5" width="9" height="9" fill="${b3Col}" stroke="#0f172a" stroke-width="1.2" transform="rotate(45 50 62)"/>
        ${markers.join('')}
      `,
      badgeText: label,
      badgeTone: 'idle',
    };
  }

  // インプレイ中：3D画面の走者が今いる所を、そのまま写す
  const t = run.playProgress;
  const out = run.inPlayOutcome;
  const isFoul = run.ballResult === 'FOUL';
  const onField = (run.runners ?? []).filter((r) => !r.gone).map((r) => ({ x: 90 + r.x * DIAMOND_PX_PER_M, y: 102 + r.z * DIAMOND_PX_PER_M }));
  const near = (x: number, y: number) => onField.some((r) => Math.hypot(r.x - x, r.y - y) < 4);

  // 打者走者軌跡ライン（Homeから現在位置までシアン発光パス）
  const bp = run.batterBaseProgress;
  const batterXY = baseProgressToXY(bp);
  const pathPts: { x: number; y: number }[] = [baseProgressToXY(0)];
  if (bp >= 1) pathPts.push(baseProgressToXY(1));
  if (bp >= 2) pathPts.push(baseProgressToXY(2));
  if (bp >= 3) pathPts.push(baseProgressToXY(3));
  pathPts.push(batterXY);
  const trailPointsAttr = pathPts.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');

  const isOutFinished = run.batterState === 'OUT';
  const showBatterPin = !isOutFinished || t < 0.96;

  // ベースの点灯状態
  const hitB1 = bp >= 0.95 || near(130, 62);
  const hitB2 = bp >= 1.95 || near(90, 22);
  const hitB3 = bp >= 2.95 || near(50, 62);

  const b1Col = bp >= 0.95 && !isOutFinished ? '#00f0ff' : hitB1 ? '#f59e0b' : '#e2e8f0';
  const b2Col = bp >= 1.95 && !isOutFinished ? '#00f0ff' : hitB2 ? '#f59e0b' : '#e2e8f0';
  const b3Col = bp >= 2.95 && !isOutFinished ? '#00f0ff' : hitB3 ? '#f59e0b' : '#e2e8f0';

  const existingHtml = onField
    .map((r) => `<circle cx="${r.x.toFixed(1)}" cy="${r.y.toFixed(1)}" r="${RUNNER_DOT_R}" fill="#fbbf24" stroke="#0f172a" stroke-width="2"/>`)
    .join('');

  const batterHtml = showBatterPin
    ? `
      <polyline points="${trailPointsAttr}" fill="none" stroke="rgba(0, 240, 255, 0.72)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${batterXY.x.toFixed(1)}" cy="${batterXY.y.toFixed(1)}" r="19" fill="rgba(0, 240, 255, 0.25)"/>
      <circle cx="${batterXY.x.toFixed(1)}" cy="${batterXY.y.toFixed(1)}" r="${RUNNER_DOT_R}" fill="#00f0ff" stroke="#ffffff" stroke-width="2"/>
    `
    : `
      <polyline points="${trailPointsAttr}" fill="none" stroke="rgba(239, 68, 68, 0.55)" stroke-width="2.4" stroke-dasharray="3 2"/>
      <text x="${batterXY.x.toFixed(1)}" y="${(batterXY.y + 3).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="900" fill="#ef4444">✕</text>
    `;

  let badgeText = '激走中!';
  let badgeTone: 'idle' | 'run' | 'safe' | 'out' | 'foul' = 'run';
  if (run.ballResult === 'INTENTIONAL_WALK' || run.ballResult === 'DEADBALL') {
    badgeText = run.ballResult === 'DEADBALL' ? '死球' : '四球';
  } else if (isFoul) {
    badgeText = 'ファウル';
    badgeTone = 'foul';
  } else if (run.batterState === 'OUT') {
    badgeText = out === 'DOUBLE_PLAY' ? '併殺' : 'アウト！';
    badgeTone = 'out';
  } else if (run.batterState === 'SAFE') {
    badgeText = out === 'HR' ? '本塁打！' : 'セーフ！';
    badgeTone = 'safe';
  }

  return {
    svgDynamic: `
      <rect x="125.5" y="57.5" width="9" height="9" fill="${b1Col}" stroke="#0f172a" stroke-width="1.2" transform="rotate(45 130 62)"/>
      <rect x="85.5" y="17.5" width="9" height="9" fill="${b2Col}" stroke="#0f172a" stroke-width="1.2" transform="rotate(45 90 22)"/>
      <rect x="45.5" y="57.5" width="9" height="9" fill="${b3Col}" stroke="#0f172a" stroke-width="1.2" transform="rotate(45 50 62)"/>
      ${existingHtml}
      ${batterHtml}
    `,
    badgeText,
    badgeTone,
  };
}

function renderLiveRunnerCardHtml(bases: LiveBases): string {
  const basePresence: BasePresence = {
    b1: Boolean(bases.b1),
    b2: Boolean(bases.b2),
    b3: Boolean(bases.b3),
  };
  const dyn = renderLiveRunnerDynamicLayer(basePresence);
  return `
    <div id="tv-live-runner-card" class="tv-live-runner-card ${liveRunProgressState?.active ? 'is-live' : ''}">
      <div class="lr-head">
        <span class="lr-title">走者</span>
        <span id="tv-live-runner-badge" class="lr-badge tone-${dyn.badgeTone}">${dyn.badgeText}</span>
      </div>
      <div class="lr-diamond-wrap">
        <svg viewBox="0 -16 180 144" width="100%" height="100%" style="display:block">
          <defs>
            <clipPath id="lr-field-clip">
              <path d="M 22,50 A 84,84 0 0,1 158,50 L 138,88 L 106,112 L 74,112 L 42,88 Z"/>
            </clipPath>
          </defs>
          <g clip-path="url(#lr-field-clip)">
            <rect x="0" y="0" width="180" height="118" fill="#1e4625"/>
            <path d="M 22,50 A 84,84 0 0,1 158,50" fill="none" stroke="#16351c" stroke-width="5"/>
          </g>
          <!-- 内野ダート -->
          <path d="M 90,102 L 44,56 A 48,48 0 0,1 136,56 Z" fill="#6b4423"/>
          <circle cx="90" cy="102" r="10" fill="#6b4423"/>
          <!-- 内野芝 -->
          <polygon points="90,94 122,62 90,30 58,62" fill="#2a6233"/>
          <!-- ベースライン -->
          <polyline points="90,102 130,62 90,22 50,62 90,102" fill="none" stroke="rgba(255,255,255,0.78)" stroke-width="1.4"/>
          <!-- マウンド -->
          <circle cx="90" cy="64" r="5" fill="#7c502d"/>
          <!-- ホームベース -->
          <polygon points="90,106.5 94,102.5 94,99.5 86,99.5 86,102.5" fill="#f8fafc" stroke="#0f172a" stroke-width="0.9"/>
          <text x="90" y="126" text-anchor="middle" font-size="25" font-weight="800" fill="#cbd5e1">本</text>
          <text x="148" y="71" text-anchor="start" font-size="25" font-weight="800" fill="#cbd5e1">1</text>
          <text x="90" y="5" text-anchor="middle" font-size="25" font-weight="800" fill="#cbd5e1">2</text>
          <text x="32" y="71" text-anchor="end" font-size="25" font-weight="800" fill="#cbd5e1">3</text>
          <!-- 動的レイヤー（ベース点灯＆走者ピン） -->
          <g id="tv-live-runner-dynamic">${dyn.svgDynamic}</g>
        </svg>
      </div>
    </div>`;
}

/** 打球の画を見せているか。選手の札は投球の画だけ、走者の図は打球の画だけに出す */
let inPlayView = false;
function setInPlayView(on: boolean): void {
  inPlayView = on;
  document.querySelector('.koshien-match-screen')?.classList.toggle('in-play', on);
}
function showRunProgress(state: LiveRunProgress): void {
  liveRunProgressState = state.active ? state : null;
  setInPlayView(state.wide === true);
  updateLiveRunnerDiamondDOM();
}

function updateLiveRunnerDiamondDOM(): void {
  const card = document.getElementById('tv-live-runner-card');
  const dynEl = document.getElementById('tv-live-runner-dynamic');
  const badgeEl = document.getElementById('tv-live-runner-badge');
  if (!card || !dynEl || !badgeEl) return;

  const fallback: BasePresence = activeMatch
    ? {
        b1: Boolean(viewOf(activeMatch).bases.b1),
        b2: Boolean(viewOf(activeMatch).bases.b2),
        b3: Boolean(viewOf(activeMatch).bases.b3),
      }
    : { b1: false, b2: false, b3: false };

  const dyn = renderLiveRunnerDynamicLayer(fallback);
  dynEl.innerHTML = dyn.svgDynamic;
  badgeEl.textContent = dyn.badgeText;
  badgeEl.className = `lr-badge tone-${dyn.badgeTone}`;
  card.classList.toggle('is-live', Boolean(liveRunProgressState?.active));
}

function syncDevDefenseOverrideToMatchPlayers(): void {
  if (!activeMatch) return;
  if (devPhysicsTest.applyDefenseToAllFielders) {
    activeMatch.devDefenseOverride = {
      reaction: devPhysicsTest.fielderReaction,
      fielding: devPhysicsTest.fielderFielding,
      arm: devPhysicsTest.fielderArm,
      control: devPhysicsTest.fielderControl,
      guts: devPhysicsTest.fielderGuts,
    };
  } else {
    activeMatch.devDefenseOverride = undefined;
  }
}

function buildUniformLabFielderMap(): Record<
  string,
  {
    speed: number;
    accel: number;
    reaction: number;
    judgment: number;
    fielding: number;
    arm: number;
    control: number;
    guts: number;
  }
> {
  const roles = ['P', 'C', '1B', '2B', 'SS', '3B', 'LF', 'CF', 'RF'];
  const map: Record<
    string,
    {
      speed: number;
      accel: number;
      reaction: number;
      judgment: number;
      fielding: number;
      arm: number;
      control: number;
      guts: number;
    }
  > = {};
  for (const r of roles) {
    map[r] = {
      speed: 50,
      accel: 50,
      reaction: devPhysicsTest.fielderReaction,
      judgment: devPhysicsTest.fielderFielding,
      fielding: devPhysicsTest.fielderFielding,
      arm: devPhysicsTest.fielderArm,
      control: devPhysicsTest.fielderControl,
      guts: devPhysicsTest.fielderGuts,
    };
  }
  return map;
}

/** 背番号。画面の札と3Dの背中で同じ番号を使う。練習試合では付けない（0） */
function jerseyOf(team: LiveTeam, p: Player): number | undefined {
  if (isPractice()) return 0;
  if (team.isPlayerTeam) return (video?.own.jersey ?? game().jersey)[p.id];
  return fixture?.jersey[p.id];
}

/** 塁に出ている走者の背番号 */
function runnerNumbers(m: LiveMatchState): Partial<Record<'b1' | 'b2' | 'b3', number>> {
  const team = m.isBottom ? m.teamB : m.teamA;
  return Object.fromEntries((['b1', 'b2', 'b3'] as const).flatMap((b) => (m.bases[b] ? [[b, jerseyOf(team, m.bases[b])]] : [])));
}

/** いま出ている選手。指名打者を使っている間は、打順に入らない投手を10人目に並べる */
const onField = (t: LiveTeam): { player: Player; pos: Position }[] => [
  ...t.lineup.map((player, i) => ({ player, pos: t.lineupPositions[i] as Position })),
  ...(t.lineupPositions.includes('DH') ? [{ player: t.pitcher.player, pos: 'P' as const }] : []),
];

/** 守備位置ごとの選手 */
function defenders(team: LiveTeam): Partial<Record<string, Player>> {
  const men: Partial<Record<string, Player>> = {};
  team.lineup.forEach((p, i) => { men[team.lineupPositions[i] || p.position] = p; });
  men.P = team.pitcher.player;
  return men;
}

/** 守る選手の顔と背番号を3D画面に出す */
function showDefenders(team: LiveTeam): void {
  const men = defenders(team);
  match3d?.setDefenseFaces(men, Object.fromEntries(Object.entries(men).map(([role, p]) => [role, p && jerseyOf(team, p)])));
}

function syncMatch3DRunnerFromState(overridePlayer?: Player): void {
  if (!match3d) return;

  syncDevDefenseOverrideToMatchPlayers();

  // 守備側チーム9ポジションそれぞれの実能力（走力・加速・反応・判断・捕球・肩力・制球・度胸）と守備シフトを3D野手物理へ同期
  if (activeMatch) {
    const defTeam = activeMatch.isBottom ? activeMatch.teamA : activeMatch.teamB;
    const batTeam = activeMatch.isBottom ? activeMatch.teamB : activeMatch.teamA;

    if (!(isFormEditorOpen && devModalActiveTab === 'FORM_EDITOR')) {
      const pThrows: 'R' | 'L' = defTeam.pitcher?.player?.throws === 'L' ? 'L' : 'R';
      demoThrows = pThrows;
      match3d.setPitcherThrows(pThrows);

      match3d.setPitcherUniform({
        ...playerStyle(defTeam.uniform),
        jerseyNumber: jerseyOf(defTeam, defTeam.pitcher.player) ?? 1,
      });
    }

    showDefenders(defTeam);

    if (!isBatterDemoActive()) {
      const batOrderIdx = batTeam.currentBatterIndex % Math.max(1, batTeam.lineup.length);
      match3d.setBatterUniform({
        ...playerStyle(batTeam.uniform),
        jerseyNumber: jerseyOf(batTeam, overridePlayer ?? batTeam.lineup[batOrderIdx]) ?? batOrderIdx + 2,
        face: overridePlayer ?? batTeam.lineup[batOrderIdx],
      });
    }

    const fielderMap: Partial<
      Record<
        string,
        {
          speed: number;
          accel: number;
          reaction: number;
          judgment: number;
          fielding: number;
          arm: number;
          control: number;
          guts: number;
        }
      >
    > = {};
    for (let i = 0; i < defTeam.lineup.length; i++) {
      const p = defTeam.lineup[i];
      const posRole = defTeam.lineupPositions[i] || p.position;
      if (p && posRole) {
        fielderMap[posRole] = {
          speed: p.abilities.speed,
          accel: p.abilities.accel,
          reaction: devPhysicsTest.applyDefenseToAllFielders ? devPhysicsTest.fielderReaction : p.abilities.reaction,
          judgment: p.abilities.judgment,
          fielding: devPhysicsTest.applyDefenseToAllFielders ? devPhysicsTest.fielderFielding : p.abilities.fielding,
          arm: devPhysicsTest.applyDefenseToAllFielders ? devPhysicsTest.fielderArm : p.abilities.arm,
          control: devPhysicsTest.applyDefenseToAllFielders ? devPhysicsTest.fielderControl : p.abilities.control,
          guts: devPhysicsTest.applyDefenseToAllFielders ? devPhysicsTest.fielderGuts : p.abilities.guts,
        };
      }
    }
    if (defTeam.pitcher?.player) {
      const pp = defTeam.pitcher.player;
      fielderMap['P'] = {
        speed: pp.abilities.speed,
        accel: pp.abilities.accel,
        reaction: devPhysicsTest.applyDefenseToAllFielders ? devPhysicsTest.fielderReaction : pp.abilities.reaction,
        judgment: pp.abilities.judgment,
        fielding: devPhysicsTest.applyDefenseToAllFielders ? devPhysicsTest.fielderFielding : pp.abilities.fielding,
        arm: devPhysicsTest.applyDefenseToAllFielders ? devPhysicsTest.fielderArm : pp.abilities.arm,
        control: devPhysicsTest.applyDefenseToAllFielders ? devPhysicsTest.fielderControl : pp.abilities.control,
        guts: devPhysicsTest.applyDefenseToAllFielders ? devPhysicsTest.fielderGuts : pp.abilities.guts,
      };
    }
    match3d.setBaseRunners(activeMatch.bases, runnerNumbers(activeMatch));
    match3d.setFielderRunParams(fielderMap);
    // 投げる前から、次の1球の隊形に立たせておく
    activeMatch.cpuShift = cpuShiftOf(activeMatch);
    match3d.setDefenseShift(shiftNow(activeMatch));
    match3d.setScoreboard(stadiumScoreboardData(activeMatch));
  } else if (devPhysicsTest.applyDefenseToAllFielders) {
    match3d.setFielderRunParams(buildUniformLabFielderMap());
  }

  if (devPhysicsTest.applyRunnerToMatch) {
    match3d.setBatterRunParams({
      speed: devPhysicsTest.runnerSpeed,
      accel: devPhysicsTest.runnerAccel,
      reaction: devPhysicsTest.runnerReaction,
      bats: devPhysicsTest.bats,
    });
    return;
  }
  const batter = overridePlayer ?? (activeMatch
    ? (activeMatch.isBottom ? activeMatch.teamB : activeMatch.teamA).lineup[
        (activeMatch.isBottom ? activeMatch.teamB : activeMatch.teamA).currentBatterIndex %
          (activeMatch.isBottom ? activeMatch.teamB : activeMatch.teamA).lineup.length
      ]
    : null);
  const pitcher = activeMatch
    ? (activeMatch.isBottom ? activeMatch.teamA : activeMatch.teamB).pitcher.player
    : null;
  if (batter) {
    const resolvedBats: 'R' | 'L' =
      batter.bats === 'S'
        ? (pitcher?.throws === 'L' ? 'R' : 'L')
        : batter.bats;
    match3d.setBatterRunParams({
      speed: batter.abilities.speed,
      accel: batter.abilities.accel,
      reaction: batter.abilities.reaction,
      bats: resolvedBats,
    });
  }
}

/** 球審の派手なストライクの確認用（試合では100球に1球ほど） */
const UMPIRE_SHOWS: [ShowyStrike | 'STRIKE', string][] = [['STRIKE', 'ふつう'], ['STRIKE_MANJI', '卍'], ['STRIKE_PUNCH', '正拳突き'], ['STRIKE_BOW', '弓引き']];
let demoScene: LiveMatchState | null = null;

/** 本当の試合には触らず、写しの上で欲しい結果が出るまで投げてから、その1球を再生する */
function playCheerScene(id: string, show: { grand?: boolean; nth?: number } = {}): void {
  const c = CHEER_SCENES[id];
  if (!c || !activeMatch || !match3d || isAnimating) return;
  const made = makeCheerScene(activeMatch, id, `${Math.random()}`);
  if (made) {
    const { base, m, outcome, batter } = made;
    playSyntheticDemoOutcome(outcome, undefined, () => {
      demoScene = m;
      match3d!.setBaseRunners(base.bases);
      setScoringPlay(m, outcome, c.diff, c.bottom, batter.id);
    }, (end) => playShowcaseAfter(m, outcome, { isBottom: c.bottom, inning: base.inning, batterId: batter.id, bases: base.bases, ...show }, end));
    return;
  }
  toast('その場面を作れませんでした。もう一度押してください');
}

function playSyntheticDemoOutcome(outcome: PitchOutcome, playOpts?: { isFinalOut?: boolean; strikeout?: StrikeoutScene }, setUp?: () => void, after: (end: () => void) => void = (end) => end()): void {
  if (isAnimating || !match3d) return;
  syncMatch3DRunnerFromState();
  isAnimating = true;
  heldView = null;
  scoringPlay = null;
  demoScene = null;
  setUp?.();
  if (outcome.tracking.defenseShift) match3d.setDefenseShift(outcome.tracking.defenseShift);
  const isHitOrFoul = outcome.ballResult === 'IN_PLAY' || outcome.ballResult === 'FOUL';
  if (isHitOrFoul) {
    trackingData = trackingOf(outcome);
  }

  startPitchSound();
  match3d.playPitchAnimation(
    outcome,
    async () => {
      liveRunProgressState = null;
      if (pendingCalloutPromise) {
        await pendingCalloutPromise;
        pendingCalloutPromise = null;
      }
      after(() => {
        isAnimating = false;
        isTrackingVisible = false;
        updateTrackingCardDOM(false);
        requestRender();
      });
    },
    (out) => {
      triggerContactFeedback(out);
    },
    (state) => {
      showRunProgress(state);
    },
    {
      ...playOpts,
      ...playCallbacks(),
    }
  );
}

// テレビ中継スピードガン演出用ステート
interface RadarPitchState {
  speed: number;
  pitchName: string;
}
let currentRadarPitch: RadarPitchState | null = null;
let speedGunTimer: number | null = null;

const PITCH_NAME_JA: Record<string, string> = {
  FOUR_SEAM: 'ストレート',
  STRAIGHT: 'ストレート',
  TWO_SEAM: 'ツーシーム',
  CUTTER: 'カットボール',
  SLIDER: 'スライダー',
  CURVE: 'カーブ',
  SLOW_CURVE: 'スローカーブ',
  FORK: 'フォーク',
  SPLIT: 'SFF (スプリット)',
  CHANGEUP: 'チェンジアップ',
  SINKER: 'シンカー',
  KNUCKLE: 'ナックル',
};

/**
 * 1球の計算は投げる前に終わっているので、プレーが画面で終わるまでは、投げる前の点・走者・アウトを出しておく。
 */
type HeldView = Pick<LiveMatchState,
  'scoreA' | 'scoreB' | 'bases' | 'outs' | 'balls' | 'strikes' | 'inning' | 'isBottom' | 'teamA' | 'teamB' | 'boxScoreA' | 'boxScoreB'>;
let heldView: HeldView | null = null;

function holdView(m: LiveMatchState): HeldView {
  const team = (t: LiveTeam): LiveTeam => ({
    ...t, lineup: [...t.lineup], pitcher: { ...t.pitcher },
    batterHistory: Object.fromEntries(Object.entries(t.batterHistory).map(([id, h]) => [id, [...h]])),
  });
  const box = (b: LiveMatchState['boxScoreA']): LiveMatchState['boxScoreA'] =>
    Object.fromEntries(Object.entries(b).map(([id, line]) => [id, { ...line }]));
  const { scoreA, scoreB, outs, balls, strikes, inning, isBottom } = m;
  return {
    scoreA, scoreB, outs, balls, strikes, inning, isBottom,
    bases: { ...m.bases }, teamA: team(m.teamA), teamB: team(m.teamB), boxScoreA: box(m.boxScoreA), boxScoreB: box(m.boxScoreB),
  };
}
const viewOf = (m: LiveMatchState): LiveMatchState => (heldView && isAnimating ? { ...m, ...heldView } : m);

/** 前の三振のしぐさ。続けて同じにしない */
let lastGrief: BatterGrief | null = null;
function griefOf(s: StrikeoutScene | null, isBottom: boolean): StrikeoutScene | null {
  if (!s) return null;
  lastGrief = s.batter;
  return { ...s, bench: isBottom ? 1 : -1 };
}

/** 今の1球で点が入るときの、喜び方と、打つ前の攻撃側の点差 */
let scoringPlay: { /** 練習試合の最後の1球では、出迎えもしないので undefined */ cheer: PitchAnimationOptions['cheer']; lead: number; walkOff: boolean } | null = null;

function setScoringPlay(m: LiveMatchState, o: PitchOutcome, lead: number, isBottom: boolean, batterId: string): void {
  scoringPlay = null;
  if (o.runsScored <= 0) return;
  const swing = swingText(lead, o.runsScored, m.scoreA + m.scoreB, m.isGameOver && isBottom);
  const isHR = o.inPlayOutcome === 'HR';
  const bat = isBottom ? m.teamB : m.teamA;
  const away = new Set([...(heldView ? Object.values(heldView.bases).map((p) => p?.id) : []), batterId]);
  // 出迎えるのは、塁に出ていない仲間
  const mates = [...bat.lineup, ...bat.bench].filter((p) => !away.has(p.id)).slice(0, 8).map((p) => ({ face: p, jerseyNumber: jerseyOf(bat, p) }));
  // 本塁で出迎えるのは次の打者（打席の途中で入った点なら、その次の打者）
  const up = bat.currentBatterIndex % bat.lineup.length;
  const greeter = bat.lineup[bat.lineup[up].id === batterId ? (up + 1) % bat.lineup.length : up];
  scoringPlay = { lead, walkOff: swing === 'サヨナラ', cheer: m.isGameOver && isPractice() ? undefined : {
    style: swing === 'サヨナラ' ? 'WALKOFF' : isHR ? 'HR' : swing === '先制' ? 'FIRST' : swing ? 'LEAD' : 'PLAIN',
    bench: isBottom ? 1 : -1,
    level: swing === 'サヨナラ' ? 3 : swing || isHR ? 2 : 1, mates, next: { face: greeter, jerseyNumber: jerseyOf(bat, greeter) },
  } };
}

/** 伝令がベンチから出て、戻るまで。その間は投げない */
function showMessenger(m: LiveMatchState, team: LiveTeam, attacking: boolean, card: CpuMessenger | null = null, style?: MessengerStyle): void {
  if (!match3d || isAnimating || m.speed === 'FAST') return;
  // 出るのは控えの選手。控えがいなければ、いま関わっていない選手
  const busy = new Set([...Object.values(m.bases).map((p) => p?.id), team.lineup[team.currentBatterIndex % team.lineup.length].id]);
  const who = team.bench.find((p) => !p.injury) ?? team.lineup.find((p) => attacking && !busy.has(p.id));
  if (!who) return;
  if (!style) film('MESSENGER', m, { messenger: { team, attacking, card } });
  closeTime();
  heldView = null;
  isAnimating = true;
  messengerScene = card;
  match3d.playMessenger(attacking ? 'OFFENSE' : 'DEFENSE', { face: who, jerseyNumber: jerseyOf(team, who) }, m.isBottom, () => {
    isAnimating = false;
    messengerScene = null;
    requestRender();
  }, style ?? messengerStyle(attacking ? 'OFFENSE' : 'DEFENSE', !!fixture?.national, m.matchId, nthOf(m, attacking ? 'OFFENSE' : 'DEFENSE')));
}

/** 今の1球の本塁打で、もう大歓声を鳴らしたか */
let homerunCheered = false;

/** 走者が還って点が入った瞬間：点の表示を書きかえ、得点を大きく出す */
async function showScoreCallout(): Promise<void> {
  const m = demoScene ?? activeMatch;
  if (m) {
    if (heldView) Object.assign(heldView, { scoreA: m.scoreA, scoreB: m.scoreB });
    const put = (side: string, v: number) => {
      const el = document.querySelector(`.tv-scoreboard .${side} .sb-score`);
      if (el) el.textContent = `${v}`;
    };
    put('visitor', m.scoreA);
    put('home', m.scoreB);
  }
  const level = scoringPlay?.cheer?.level ?? 1;
  if (!isHomerunCard) updateTrackingCardDOM(false); // 喜ぶ選手を隠さない
  if (!homerunCheered) cheerFor(m, level);
  if (!m) return;
  // 相手に点が入ったら、自校のスタンドからため息がもれる
  if (isStaged(m) && !isMyAttack(heldView ? { ...m, ...heldView } : m)) sfx.play('crowd_sigh', { gain: 0.8, delaySec: 0.5 });
  const { inning, isBottom } = heldView ?? m;
  await calloutOverlay.showScore({
    teamAName: m.teamA.name, teamBName: m.teamB.name, scoreA: m.scoreA, scoreB: m.scoreB, inning, isBottom, durationMs: level > 1 ? 3400 : 2400,
  });
}

/** 塁審の判定を球審が告げた瞬間：ボールとストライクのランプに、この1球の分を足す。三振・四球のあとの場面は、プレーが終わってから出す */
function showPitchCount(o: PitchOutcome): void {
  const now = heldView ?? activeMatch;
  if (!now) return;
  const count = { b: now.balls, s: now.strikes };
  if (o.tracking.checkSwing?.swung) count.s++;
  else count.b++;
  if (heldView) Object.assign(heldView, { balls: count.b, strikes: count.s });
  for (const k of ['b', 's'] as const) {
    document.querySelectorAll(`.tv-scoreboard .dot.${k}`).forEach((el, i) => el.classList.toggle('on', i < count[k]));
  }
}

/** 判定と得点の表示を、3D画面の動きに合わせて出す */
const playCallbacks = (): PitchAnimationOptions => ({
  onPlayResolved: (out) => { pendingCalloutPromise = triggerResolvedCallout(out); },
  onScored: () => { pendingCalloutPromise = showScoreCallout(); },
  onAppeal: (step, out) => {
    if (step === 'ASK') calloutOverlay.showAppeal(out.tracking.checkSwing!.base);
    else showPitchCount(out);
  },
  cheer: scoringPlay?.cheer,
});

/** もう打球の音を鳴らした1球。同じ打球の知らせが何度届いても、1回だけ鳴らす */
let soundedContact: PitchOutcome | null = null;
/** 投球のたびに、前の打球の音とどよめきを止める */
function startPitchSound(): void {
  soundedContact = null;
  sfx.stopJust();
}
/**
 * ホームプレート到達（インパクト／捕手捕球）瞬間の物理フィードバックのみ再生。
 * 判定コール音・結果テロップはプレー確定時（triggerResolvedCallout）まで一切出さない。
 */
function triggerContactFeedback(outcome: PitchOutcome): void {
  // 1. ホームプレート到達時の物理効果音（バット打球音3種 / 空振り風切り＋ミット捕球音 / キャッチャーミット音）
  homerunCheered = false;
  const contact = batQualityOf(outcome);
  if (contact) {
    if (outcome === soundedContact) return;
    soundedContact = outcome;
    // 会心の打球には、スタンドがどよめく（歓声と同じく、公式戦だけ。高速では鳴らさない）
    if (contact === 'JUST') sfx.playJustMeet(!isPractice() && (demoScene ?? activeMatch)?.speed !== 'FAST');
    else sfx.playBatHit(contact);

    // 打球のStatcastトラッキングカードもバットに当たったこの瞬間から表示（投球開始前のネタバレ防止）
    isHomerunCard = false;
    isTrackingVisible = matchDisplay().tracking;
    updateTrackingCardDOM(isTrackingVisible, trackingData);
  } else {
    if (swingHeard(outcome)) sfx.playSwingWhoosh();
    if (catcherCaught(outcome)) sfx.playMittCatch(outcome.speedKmh);
    if (outcome.ballResult === 'DEADBALL') {
      sfx.play('hit_by_pitch');
      if (isStaged(demoScene ?? activeMatch)) sfx.play('crowd_gasp', { delaySec: 0.15 });
    }
  }

  // 2. スピードガン（Radar Gun）表示 - ボールがホームに到達した瞬間に計測値を表示
  const pName = PITCH_NAME_JA[outcome.pitchType] || outcome.pitchType || 'ストレート';
  const speed = Math.round(outcome.speedKmh || 142);
  currentRadarPitch = { speed, pitchName: pName };
  const speedEl = document.getElementById('tv-speed-gun');
  if (speedEl) {
    speedEl.innerHTML = `
      <div class="sg-label">球速</div>
      <div class="sg-val">${speed}<span class="sg-unit">km/h</span></div>
      <div class="sg-type">${pName}</div>
    `;
    speedEl.classList.remove('hidden', 'fade-out', 'pulse-pop');
    void speedEl.offsetWidth; // リフローしてアニメーション再トリガー
    speedEl.classList.add('visible', 'pulse-pop');
    if (speedGunTimer !== null) {
      clearTimeout(speedGunTimer);
      speedGunTimer = null;
    }
  }
}

/**
 * プレーの物理的決着がついた瞬間（捕球・一塁送球到達・安打着地・柵越え・捕手フレーミング後）に
 * 判定コールアウトとコールチャイム（CalloutOverlay内で1回のみ再生）を表示する。
 */
async function triggerResolvedCallout(outcome: PitchOutcome): Promise<void> {
  // 点の入る安打やゴロは、走者が還った瞬間に得点を出す（showScoreCallout）
  const isWalk = outcome.ballResult === 'INTENTIONAL_WALK' || outcome.ballResult === 'DEADBALL';
  const isHR = outcome.ballResult === 'IN_PLAY' && outcome.inPlayOutcome === 'HR';
  if (outcome.runsScored > 0 && !isWalk && !isHR) return;

  // 画面インパクト演出（長打・ホームランの確定瞬間にフラッシュ＆微細シェイク）
  if (
    outcome.ballResult === 'IN_PLAY' &&
    (outcome.inPlayOutcome === 'HR' || outcome.inPlayOutcome === '2B' || outcome.inPlayOutcome === '3B')
  ) {
    const stage = document.getElementById('viewport-stage') || document.getElementById('app');
    if (stage) {
      stage.classList.remove('impact-shake');
      void stage.offsetWidth; // re-flow
      stage.classList.add('impact-shake');
      setTimeout(() => stage.classList.remove('impact-shake'), 400);
    }
  }

  const call = playCall(outcome, scoringPlay?.lead, scoringPlay?.walkOff);
  const half = outcome.tracking.checkSwing;
  if (isHR) {
    // 打球の速さと飛距離は、左下に小さく出す
    isHomerunCard = true;
    isTrackingVisible = true;
    updateTrackingCardDOM(true, trackingData);
    // 本塁打は、スタンドに入った瞬間に沸く。走者が還ったときには重ねない
    cheerFor(demoScene ?? activeMatch, 2);
    homerunCheered = true;
  }
  standReacts(outcome);
  if (call) await calloutOverlay.showCallout(call.kind, { quiet: outcome.description.includes('敬遠'), mainText: call.main, subText: half && (half.appeal ? appealCallText(half) : APPEAL_TITLE) });
  else {
    sfx.playCallChime('HIT');
    await calloutOverlay.pause(900);
  }
}

// スタメンオーダー編成用ステート

export function getActiveMatch(): LiveMatchState | null {
  return activeMatch;
}

export function setMatchScreenState(state: MatchScreenState): void {
  matchScreenState = state;
}

/** 日本式スコア記法（koshien_pitch_final.jpg の打席タイル完全再現） */
function toJapaneseScoreTile(outcome: string): { label: string; isRed: boolean } {
  switch (outcome) {
    case 'HR': return { label: '本塁打', isRed: true };
    case '3B': return { label: '三塁打', isRed: true };
    case '2B': return { label: '二塁打', isRed: true };
    case '1B':
    case 'HIT': return { label: '安打', isRed: true };
    case 'BB': return { label: '四球', isRed: false };
    case 'HBP': return { label: '死球', isRed: false };
    case 'K': return { label: '三振', isRed: false };
    case 'GROUNDOUT': return { label: 'ゴロ', isRed: false };
    case 'FLYOUT': return { label: '飛球', isRed: false };
    case 'LINEOUT': return { label: '直飛', isRed: false };
    case 'OUT': return { label: '凡退', isRed: false };
    case 'DOUBLE_PLAY': return { label: '併殺', isRed: false };
    case 'SAC_BUNT': return { label: '犠打', isRed: false };
    case 'SAC_FLY': return { label: '犠飛', isRed: false };
    case 'ERROR':
    case 'ERR': return { label: '失策', isRed: false };
    case 'FC': return { label: '野選', isRed: false };
    default: return { label: outcome, isRed: false };
  }
}

/** 球場のスコアボードに出す内容（まだ始まっていない攻撃は空欄） */
/** 守備番号と名字。打順の並び */
function stadiumLineup(t: LiveMatchState['teamA']): NonNullable<ScoreboardData['lineupA']> {
  const NUMBER: Record<string, string> = { P: '1', C: '2', '1B': '3', '2B': '4', '3B': '5', SS: '6', LF: '7', CF: '8', RF: '9' };
  return {
    batters: t.lineup.slice(0, 9).map((p, i) => ({ pos: NUMBER[t.lineupPositions[i]] ?? 'D', name: p.name.family })),
    current: t.currentBatterIndex % Math.max(1, t.lineup.length),
  };
}

function stadiumScoreboardData(m: LiveMatchState): ScoreboardData {
  const notStarted = !m.outs && !m.balls && !m.strikes && !m.bases.b1 && !m.bases.b2 && !m.bases.b3;
  const line = (runs: number[], bottom: boolean) =>
    runs.map((v, i) => {
      const batting = i + 1 === m.inning && bottom === m.isBottom;
      const upcoming = i + 1 > m.inning || (bottom && !m.isBottom && i + 1 === m.inning) || (batting && notStarted && v === 0);
      return v === -1 ? 'X' : upcoming ? null : String(v);
    });
  const sum = (runs: number[]) => runs.reduce((a, v) => a + Math.max(0, v), 0);
  return {
    nameA: m.teamA.name, nameB: m.teamB.name, lineA: line(m.lineScoreA, false), lineB: line(m.lineScoreB, true),
    lineupA: stadiumLineup(m.teamA), lineupB: stadiumLineup(m.teamB), batting: m.isBottom ? 'B' : 'A',
    totalA: sum(m.lineScoreA), totalB: sum(m.lineScoreB),
    hitsA: m.hitsA, hitsB: m.hitsB, errorsA: m.errorsA, errorsB: m.errorsB, balls: m.balls, strikes: m.strikes, outs: m.outs,
    title: m.tournamentTitle.replace(m.roundName, '').trim() || m.tournamentTitle, sub: m.tournamentTitle === m.roundName ? '' : m.roundName,
  };
}

/** 5段階調子アイコン（pre_match_order_screen.jpg 完全再現） */
/** 今のゲーム・今の日付のものなら、決めてある試合を返す */
function currentFixture(): Fixture | null {
  // 録画の試合は、もう終わった別の日の試合
  if (video) return null;
  return fixture && fixture.key === fixtureKey(game(), fixture.opponent.id) ? fixture : null;
}

const isOfficial = (f: Fixture | null): boolean => f?.billing.kind === 'TOURNAMENT';
/** いまの試合が練習試合か。緊迫の寄り・試合後の場面・背番号を省く。確認用の表示（?debug=）では、practice=1 のときだけ省く */
const isPractice = (): boolean => !isOfficial(fixture) && (!debugMatch || debugPractice);
/** 試合開始のサイレンを鳴らす試合か。甲子園大会だけ（確認用の表示では、甲子園球場の試合） */
const hasSiren = (m: LiveMatchState): boolean => fixture?.koshien === true || (debugMatch && !debugPractice && m.stadium.name === '阪神甲子園球場');

/** 公式戦の日は、試合の画面をその試合にする。途中だった練習試合は片付ける */
function takeOfficialMatch(): void {
  if (video || isOfficial(currentFixture())) return;
  const f = createCupFixture(game());
  if (!f) return;
  clearMatch();
  fixture = f;
  matchScreenState = 'PRE_ORDER';
}

/** 結果の画面へ。公式戦は、その前に校歌・インタビュー・土を集める場面を流す（結果は、映像の下に先に描いておく） */
function showResult(m: LiveMatchState): void {
  if (activeMatch !== m) return;
  if (video) return closeVideo();
  matchScreenState = 'RESULT';
  requestRender();
  if (!isOfficial(currentFixture()) || !nextFilm(game())) return;
  // 映像も3Dで描く。スマホで2つ分のメモリーを使わないよう、試合の3Dは先に片づける
  match3d?.dispose();
  match3d = null;
  playWaiting(requestRender);
}

/** 戦績に残した試合 */
let settled: LiveMatchState | null = null;
/** 試合が終わったら、その場で大会と戦績に結果をつけて保存する（結果の画面を閉じる前にアプリを終えても残る） */
function settleMatch(m: LiveMatchState): void {
  const f = currentFixture();
  if (!m.isGameOver || !f || settled === m) return;
  settled = m;
  const result = gameResultOf(m);
  const level = isOfficial(f) ? currentCup(game())!.kind : 'PRACTICE';
  // 大会の通算は、この試合を足す前の記録から出す
  const rows = boxRowsOf(m, result);
  const first = m.teamA.isPlayerTeam;
  if (isOfficial(f) && !finishOfficialMatch(result, first)) return;
  const mine = first ? m.teamA : m.teamB;
  const names = new Map([...game().roster, ...mine.lineup, ...mine.bench, ...mine.bullpen, mine.pitcher.player].map((p) => [p.id, p.name.family]));
  const nameOf = (id: string) => names.get(id) ?? '';
  const a = { name: m.teamA.name, line: result.lineScoreA, runs: m.scoreA, hits: m.hitsA, errors: m.errorsA };
  const b = { name: m.teamB.name, line: result.lineScoreB, runs: m.scoreB, hits: m.hitsB, errors: m.errorsB };
  const box = first ? result.boxA : result.boxB;
  addPlayed(game(), {
    level, first, title: billingLabel(f.billing), stadium: m.stadium.name,
    me: first ? a : b, foe: first ? b : a, foeId: f.opponent.id,
    bat: batRows(box, nameOf), pit: pitRows(box, nameOf, m.book.top),
    box: { me: packBox(rows[first ? 0 : 1].bat, rows[first ? 0 : 1].pit), foe: packBox(rows[first ? 1 : 0].bat, rows[first ? 1 : 0].pit) },
    best: pickHighlights(m.book.plays, 4).map((p) => `${whenText(p)}　${playText(p, tileLabel)}`),
  });
  noteAfter(game(), f.opponent.id, isOfficial(f));
  filmChampion(m, titleCount(m), titleCount(m, featOf));
  // 公式戦に勝てば、校歌を歌う
  const song = isOfficial(f) && anthemFilm(game(), game().date, {
    title: f.billing.kind === 'TOURNAMENT' ? f.billing.tournament : '', round: m.roundName, final: m.roundName === FINAL_ROUND, foe: f.opponent.name,
    score: first ? [m.scoreA, m.scoreB] : [m.scoreB, m.scoreA], stadium: m.stadium.name, ...(f.crowd === undefined ? {} : { crowd: f.crowd }),
    // 夏の甲子園と春の選抜で優勝したら、歌ったあとアルプスへ走る。先攻は三塁側
    ...(m.roundName === FINAL_ROUND && (level === 'KOSHIEN' || level === 'SENBATSU') ? { alps: first ? -1 : 1 } : {}),
  });
  if (song) addFilm(game(), song);
  // 甲子園の試合のあとは、インタビューか、土を集める場面を流す
  const film = isOfficial(f) && filmAfterMatch(game(), currentCup(game())!, { rows: rows[first ? 0 : 1], plays: m.book.plays, bottom: !first, tilesOf: (id) => mine.batterHistory[id] ?? [] });
  if (film) addFilm(game(), film);
  // 優勝したら、続けて閉会式
  const ending = isOfficial(f) && closingFilm(currentCup(game())!);
  if (ending) addFilm(game(), ending);
  // 活躍した部員に、特性が付くことや、弱点が消えることがある（日本代表の試合は除く）
  if (game() === clubGame()) traitsAfterMatch(game(), { key: `${dateKey(game().date)}/${game().history!.length}`, practice: !isOfficial(f), bat: rows[first ? 0 : 1].bat, pit: rows[first ? 0 : 1].pit, plays: m.book.plays, bottom: !first, tilesOf: (id) => mine.batterHistory[id] ?? [] });
  touch();
}

/** いま投げている投手は今の体力、ほかの投手は登板するときの体力（%） */
const liveStamina = (t: LiveTeam, p: Player): number => {
  const st = t.pitcher.player.id === p.id ? t.pitcher : t.mound[p.id];
  return st ? Math.round((st.stamina / st.maxStamina) * 100) : staminaLeft(t.tired, p);
};

/** 今日の打撃と投球。まだ出ていなければその旨を出す */
function todayHtml(m: LiveMatchState, t: LiveTeam, p: Player): string {
  const first = t === m.teamA;
  const b = (first ? m.boxScoreA : m.boxScoreB)[p.id];
  const tiles = turnsOf(m, t, p.id);
  const at = m.book.extra.turns[p.id] ?? [];
  const e = (first ? m.book.A : m.book.B).find((x) => x.id === p.id)?.line;
  const parts = [
    ...(e ? [`<div><i>今日の投球</i><b>${inningsText(e.outs)}回 ${e.pitches}球</b><span>被安打${e.h}・奪三振${e.k}・四球${e.bb}・失点${e.r}（自責${e.er}）</span></div>`] : []),
    ...(b ? [`<div><i>今日の打撃</i><b>${b.atBats}打数${b.hits}安打${b.rbi ? ` ${b.rbi}打点` : ''}</b><span>${tiles.map((x, i) => `<em class="${x.isRed ? 'red' : ''}">${at[i] ? `${at[i].inning}回 ` : ''}${x.label}</em>`).join('') || 'まだ打席がありません'}</span></div>`] : []),
  ];
  return `<div class="tp-today">${parts.join('') || '<div><i>今日</i><span>まだ試合に出ていません</span></div>'}</div>`;
}

/** 学校名を押したときの、選手の能力・成績のポップアップ。試合の前は決めたオーダー、試合中はいまの出場選手 */
function openTeam(mine: boolean): void {
  const s = game();
  const f = currentFixture() ?? fixture;
  if (!f) return;
  if (mine || video) showTeam(mine, f);
  else afterCounting(`${s.worldSeed}/${f.opponent.id}/${dateKey(s.date)}`, () => showTeam(false, f));
}

function showTeam(mine: boolean, f: Fixture): void {
  const s = game();
  const rival = mine || video ? null : rivalStats(s, f.opponent);
  // 録画では、いまの通算成績ではなく、その試合の成績だけを出す
  const stats = (p: Player) => (video ? [] : rival?.rows(p.id) ?? ownStatRows(s, p.id));
  const statNote = (p: Player) => (video ? '録画した試合の、この場面までの成績です。' : rival?.note(p) ?? ownStatNote(s, p.id));
  const jersey = (id: string) => (!isOfficial(f) ? undefined : mine ? (video?.own.jersey ?? s.jersey)[id] : f.jersey[id]);
  const school = mine ? video?.own.school ?? s.school : f.opponent;
  const base = { name: school.name, prefecture: school.prefecture, uniform: school.uniform, jersey, stats, statNote };
  const m = activeMatch;
  if (m) {
    const t = m.teamA.isPlayerTeam === mine ? m.teamA : m.teamB;
    const bench = [...new Map([...t.bullpen, ...t.bench].map((p) => [p.id, p])).values()];
    openTeamPopup({ ...base, lineup: onField(t), bench, left: t.retired, stamina: (p) => liveStamina(t, p), today: (p) => todayHtml(m, t, p) });
    return;
  }
  const roster = mine ? (isOfficial(f) ? squadFor(s) : s.roster) : f.roster;
  const slots = mine ? currentLineup() : f.starters;
  const tired = mine ? ownTired(s) : f.tired ?? {};
  openTeamPopup({
    ...base, stamina: (p) => staminaLeft(tired, p),
    lineup: slots.map((l) => ({ player: roster.find((p) => p.id === l.playerId)!, pos: l.pos })),
    bench: roster.filter((p) => !slots.some((l) => l.playerId === p.id)),
  });
}

registerActions({
  'team-foe': () => openTeam(false),
  'team-mine': () => openTeam(true),
  'team-a': () => openTeam(!!activeMatch?.teamA.isPlayerTeam),
  'team-b': () => openTeam(!!activeMatch?.teamB.isPlayerTeam),
});

/** 選手の打席の結果。守備位置と結果の2文字で書く */
const turnsOf = (m: LiveMatchState, t: LiveTeam, id: string): { label: string; isRed: boolean }[] =>
  (t.batterHistory[id] ?? []).map((tile, i) => ({ label: m.book.notes[id]?.[i] ?? paNote(tile), isRed: toJapaneseScoreTile(tile).isRed }));

const tileLabel = (tile: string): string => toJapaneseScoreTile(tile).label;

/** その投手の、大会のここまでの成績に今日の分を足したもの（練習試合では今日の分だけ） */
function pitchingWithToday(m: LiveMatchState, id: string): { er: number; outs: number } {
  const past = fixture?.records?.get(id)?.pit;
  const today = [...m.book.A, ...m.book.B].find((e) => e.id === id)?.line;
  return { er: (past?.er ?? 0) + (today?.er ?? 0), outs: (past?.outs ?? 0) + (today?.outs ?? 0) };
}

/**
 * 今の試合を、いつでも再開できるように書き残す。試合が終わっていれば消す。
 * 1球の計算は途中で止まらないので、どの時点で呼んでも、投球と投球の間の状態になる
 */
function saveMatch(): boolean {
  const m = activeMatch;
  const f = currentFixture();
  if (!m || !f || !canSuspend()) return false;
  if (m.isGameOver) {
    dropSuspended();
    return true;
  }
  return writeSuspended({
    match: m, fixture: f, rng: matchRng.save(), started: matchScreenState === 'LIVE_3D',
    moves: waitingMoves?.match === m ? waitingMoves.moves : [],
    seen: pitchersSeen?.match === m ? { A: pitchersSeen.A, B: pitchersSeen.B } : null,
    announced: [...announcedPauses], filmed: filmedCount(m),
  });
}

const LOST_TEXT = { BROKEN: '中断した試合のデータが壊れていたため、再開できませんでした', OLD: '中断した試合は、前の版のデータのため再開できませんでした' };
/** 使えない中断データを捨てたときは、そのことを知らせる */
export function tellLost(): void {
  const why = takeLost();
  if (why) setTimeout(() => toast(`${LOST_TEXT[why]}。ほかの記録は無事です`), 0);
}

/** 進行中の試合と3D画面を片付けて、相手選びに戻す */
function clearMatch(): void {
  video = null;
  viewerUrl = null;
  stopAutoPlay();
  if (inningChangeAutoTimer !== null) {
    clearTimeout(inningChangeAutoTimer);
    inningChangeAutoTimer = null;
  }
  inningChangeBoard = null;
  sfx.leaveScene();
  waitingMoves = null;
  waitingMessenger = null;
  messengerScene = null;
  changeScene = null;
  pitchersSeen = null;
  closeTime();
  match3d?.dispose();
  match3d = null;
  isAnimating = false;
  gameSet = null;
  activeMatch = null;
  fixture = null;
  matchScreenState = 'OPPONENT';
}

/** その試合の運の種。同じ日の同じ相手でも、試合を終えるたびに変わる */
const luckOf = (opponentId: string): string => `${fixtureKey(game(), opponentId)}/${game().history?.length ?? 0}`;

/** その試合の、先攻・後攻を決めるじゃんけん。まだなら undefined */
const currentToss = (f: Fixture) => tossOf({ toss: clubGame().toss, date: game().date }, luckOf(f.opponent.id));
/** 自校が先攻か。球場ビューから始めた試合など、じゃんけんをしない試合は後攻 */
const isFirst = (f: Fixture): boolean => !viewerUrl && currentToss(f)?.first === true;

/** 練習試合を組む。球場も運の種で決めるので、試合前に戻って組み直しても変わらない */
function practiceFixture(opponent: SchoolEntry): Fixture {
  const s = game();
  return createFixture(s, opponent, choosePracticeStadium(new Rng(`practice-venue/${luckOf(opponent.id)}`), schoolName(s.school.name)));
}

/**
 * 決めてある試合を始めて、開始の場面へ進む。まだ決めていなければ、県内の強いほうの学校から相手を選ぶ。
 * first は、確認用に自校を先攻・後攻に決めるとき。省くと、じゃんけんのとおり
 */
export function startExhibitionMatch(stadiumOverride?: StadiumSpec, first?: boolean): void {
  currentRadarPitch = null;
  const s = game();
  const playerSchool = s.school;

  let f = currentFixture();
  if (!f) {
    const total = (x: SchoolEntry) => strengthOf(s, x).total;
    const rivals = practiceOpponents(playerSchool).sort((a, b) => total(b) - total(a)).slice(0, 8);
    f = practiceFixture(rivals[Math.floor(Math.random() * rivals.length)]);
  }
  fixture = f;
  const { opponent } = f;
  // 日本代表では、球数制限で投げられない投手を先発にしたままなら、投げられる投手に代える
  const changed = s.club && f.allowed ? fitStarter(s.club, f.allowed) : null;
  if (changed) toast(`球数制限のため、先発を${changed}に代えました`);
  // 運は、試合ごとに決まっている。試合前に戻って同じように戦えば、同じ結果になる（やり直して運だけを引き直すことはできない）
  const luck = luckOf(opponent.id);
  matchRng = new Rng(`match/${luck}`);

  const foe = {
    id: opponent.id,
    name: schoolName(opponent.name),
    prefecture: opponent.prefecture,
    isPlayerTeam: false,
    roster: f.roster,
    starters: f.starters,
    tired: f.tired,
    restAhead: f.restAhead,
    allowed: f.allowed,
    uniform: opponent.uniform,
  };
  const mine = {
    id: playerSchool.id,
    name: schoolName(playerSchool.name),
    prefecture: playerSchool.prefecture,
    isPlayerTeam: true,
    roster: isOfficial(f) ? squadFor(s) : s.roster,
    starters: currentLineup(),
    tired: ownTired(s),
    allowed: f.allowed,
    uniform: playerSchool.uniform,
  };
  const [teamA, teamB] = first ?? isFirst(f) ? [mine, foe] : [foe, mine];
  activeMatch = createLiveMatch({
    matchId: `m-${luck}`,
    ...billingTitles(f.billing),
    mercyRule: f.mercyRule,
    rules: f.rules,
    stadium: stadiumOverride ?? f.stadium,
    teamA,
    teamB,
  });

  activeMatch.speed = startSpeed;
  applyAutoPause(activeMatch);
  readyMatchScreen(activeMatch);
  matchScreenState = 'SPLASH';
  startFilming(activeMatch, f);
  saveMatch();
  go('match');
}

/** 試合の画面の、前の試合の名残を消す */
function readyMatchScreen(m: LiveMatchState): void {
  lastGrief = null;
  stopAutoPlay();
  announcedPauses.clear();
  pauseNote = '';
  fastHoldUntil = 0;
  calloutOverlay.setSpeed(speedRate(m.speed));
  if (match3d) {
    match3d.dispose();
    match3d = null;
  }
  isAnimating = false;
  isTacticsDrawerOpen = false;
  closeTime();
  introducedPlateAppearance = '';
  inningChangeBoard = null;
  if (inningChangeAutoTimer !== null) {
    clearTimeout(inningChangeAutoTimer);
    inningChangeAutoTimer = null;
  }
  openingStarted = false;
}

/** 中断した試合を、続きから始める */
function resumeMatch(): void {
  // 日本代表の試合の続きなら、先に代表の見え方にする
  if (suspendedNational(game())) setNationalView(true);
  // 画面を離れただけで、試合が残っているとき
  if (activeMatch && currentFixture()) return go('match');
  const d = openSuspended(game());
  tellLost();
  if (!d) return go('match');
  clearMatch();
  fixture = d.fixture;
  activeMatch = d.match;
  applyAutoPause(d.match);
  matchRng = Rng.restore(d.rng);
  currentRadarPitch = null;
  heldView = null;
  readyMatchScreen(d.match);
  waitingMoves = { match: d.match, moves: d.moves };
  pitchersSeen = d.seen && { match: d.match, ...d.seen };
  for (const a of d.announced) announcedPauses.add(a);
  resumeFilming(d.match, d.fixture, d.filmed);
  matchScreenState = d.started ? 'LIVE_3D' : 'SPLASH';
  go('match');
  if (d.started) startAutoPlay();
}

// ---------------------------------------------------------------------------
// 録画を見る（game/tape.ts）
// ---------------------------------------------------------------------------
const ownSchool = (): SchoolEntry => video?.own.school ?? game().school;

/** この1球の、見た目だけのばらつきの種。試合のときと録画で同じになる */
function lookSeedOf(m: LiveMatchState): string {
  const at = (m.isBottom ? m.teamB : m.teamA).currentBatterIndex;
  return `${m.matchId}/${m.inning}/${m.isBottom}/${m.outs}/${m.balls}-${m.strikes}/${at}/${m.teamA.pitcher.pitches}-${m.teamB.pitcher.pitches}`;
}

/** 録画から読んだ所を、この画面の試合にする（中断をはさんだ録画では、続きから別のデータに替わる） */
function takeFrame(frame: TapeFrame): TapeFrame {
  if (activeMatch && frame.m !== activeMatch) frame.m.speed = activeMatch.speed;
  activeMatch = frame.m;
  fixture = frame.f;
  if (video) video.own = frame.own;
  return frame;
}

/** 録画の、次の1球までの出来事を見せる。見せているか、もう続きがなければ true */
function showVideoScene(): boolean {
  while (video) {
    const { player } = video;
    const kind = player.upcoming;
    if (kind === 'PITCH') return false;
    if (kind === null) {
      closeVideo();
      return true;
    }
    const { m, moves, messenger, note } = takeFrame(player.next());
    requestRender();
    if (kind === 'CHANGE' && moves) {
      showChanges(m, moves);
      return true;
    }
    if (kind === 'MESSENGER' && messenger) {
      syncMatch3DRunnerFromState();
      showMessenger(m, messenger.team, messenger.attacking, messenger.card);
      if (isAnimating) return true;
    }
    if (kind === 'NOTE' && note) toast(note);
  }
  return true;
}

/** 録画を、その出来事の所から見せる */
function seekVideo(to: number): void {
  if (!video) return;
  const { player } = video;
  // 何も動いていなければ、球場は作り直さずにそのまま使う
  const idle = match3d && !isAnimating && matchScreenState === 'LIVE_3D' && !match3d.isBatterIntroActive() && !match3d.isTensionActive() ? match3d : null;
  if (idle) match3d = null;
  const speed = activeMatch?.speed ?? (startSpeed === 'FAST' ? 1 : startSpeed);
  activeMatch = null;
  const { m } = takeFrame(player.seek(to));
  m.speed = speed;
  readyMatchScreen(m);
  changeScene = null;
  messengerScene = null;
  gameSet = null;
  closing = null;
  showcasing = false;
  currentRadarPitch = null;
  heldView = null;
  scoringPlay = null;
  isTrackingVisible = false;
  showCounts = { key: '', n: {} };
  tensionShown = { key: '', stages: new Set(), nth: 0 };
  songNow = null;
  setInPlayView(false);
  sfx.stopLong();
  matchScreenState = to <= 0 && player.tape.entries[0].kind === 'START' ? 'SPLASH' : 'LIVE_3D';
  if (idle) {
    match3d = idle;
    idle.settlePlay();
  }
  requestRender();
}

/** 残した録画を、この画面で見る。from は、見始める出来事の番号 */
export function playVideo(tape: Tape, from = 0): boolean {
  if (activeMatch && !video) {
    toast('戦っている試合があります。試合を終えるか中断してから、見てください');
    return false;
  }
  clearMatch();
  const player = new TapePlayer(tape);
  video = { player, own: { school: game().school, jersey: {}, month: 1 }, paused: false };
  try {
    seekVideo(from);
  } catch (e) {
    console.warn('録画を読めませんでした', e);
    clearMatch();
    return false;
  }
  go('match');
  return true;
}

/** 録画を見終える。画面を離れたときも呼ぶ */
export function leaveVideo(): void {
  if (video) clearMatch();
}
function closeVideo(): void {
  leaveVideo();
  go('records');
}

/** 右下の、録画の操作 */
function videoButtonsHtml(m: LiveMatchState): string {
  const btn = (act: string, label: string, text: string, more = '') => `<button class="vd-btn" data-act="${act}" aria-label="${label}" title="${label}" ${more}>${text}</button>`;
  return `<div class="vd-row" role="group" aria-label="録画の操作">${btn('video-close', '録画を閉じる', '✕')}${btn('video-half', '前の回へ', '⏮', 'data-step="-1"')}${video!.paused ? btn('video-pause', '再生', '▶', 'aria-pressed="true"') : btn('video-pause', '一時停止', '⏸')}${btn('video-half', '次の回へ', '⏭', 'data-step="1"')}${btn('video-speed', '速さを変える', speedLabel(m.speed))}${btn('time-view', 'カメラ・音量・表示の設定', '⚙️', 'data-view="SYSTEM"')}</div>`;
}

registerActions({
  'video-close': () => closeVideo(),
  // 動きは途中で止めず、いまの1球が終わった所で止まる
  'video-pause': () => {
    if (!video) return;
    video.paused = !video.paused;
    requestRender();
  },
  // 前の回へは、回の途中ならその回の頭へ戻る
  'video-half': (el) => {
    if (!video) return;
    const { halves } = video.player.tape.head;
    const now = halves.filter(([i]) => i <= video!.player.index).length - 1;
    const back = el.dataset.step === '-1';
    const to = back ? (video.player.index - (halves[now]?.[0] ?? 0) > 4 ? now : now - 1) : now + 1;
    if (to >= halves.length) return toast('この回が最後です');
    seekVideo(halves[Math.max(0, to)]?.[0] ?? 0);
  },
  'video-speed': (el) => {
    if (!activeMatch) return;
    const list: MatchSpeed[] = MATCH_SPEEDS.filter((v) => v !== 'FAST');
    el.dataset.val = String(list[(list.indexOf(activeMatch.speed) + 1) % list.length]);
    actions['set-speed'](el, new Event('click'));
  },
  // 終わった試合の録画を残す。いっぱいなら、どれと入れかえるかを選ぶ
  'video-save': async (el) => {
    (el as HTMLButtonElement).disabled = true;
    const done = await saveFilmed(tileLabel, el.dataset.instead);
    if (done === 'FULL') openModal(await videoFullHtml());
    else {
      closeModal();
      toast(done === 'OK' ? `🎥 録画を残しました。記録室の「録画」で見られます（${VIDEO_MAX}本まで）` : '端末の空きが足りないなどのため、録画を残せませんでした');
      videosChanged();
    }
    requestRender();
  },
});

/** 確認用：試合を最後まで進めて、その録画を残す */
export async function filmWhole(): Promise<void> {
  takeOfficialMatch();
  startExhibitionMatch();
  const m = activeMatch!;
  while (!m.isGameOver) {
    if (queueChanges(m)) film('CHANGE', m, { moves: takeMoves(m) });
    film('BEFORE', m);
    manageCpuTactics(m, matchRng);
    film('PITCH', m, { outcome: stepPitch(m, matchRng) });
  }
  // 保存を待つ間に、試合の画面を立ち上げない
  clearMatch();
  go('records');
  await saveFilmed(tileLabel);
}

/** 確認用：試合を始めて、n 球だけ進めたところで中断する */
export function suspendAfter(n: number): void {
  takeOfficialMatch();
  startExhibitionMatch();
  matchScreenState = 'LIVE_3D';
  for (let i = 0; i < n && !activeMatch!.isGameOver; i++) {
    film('BEFORE', activeMatch!);
    manageCpuTactics(activeMatch!, matchRng);
    film('PITCH', activeMatch!, { outcome: stepPitch(activeMatch!, matchRng) });
  }
  saveMatch();
  clearMatch();
}

/** 球場ビューから始めた試合の、戻り先のアドレス。ふつうの試合では null */
let viewerUrl: string | null = null;
const backToViewer = (): string => (viewerUrl ? '<button class="btn" data-act="back-to-viewer">◀ 球場</button>' : '');

/** 試合の途中でやめて球場ビューへ戻るボタン。球場ビューから始めた試合だけに出す */
const endMatchHtml = (): string => (video ? '<button class="btn end-match" data-act="video-close">✕ 録画を閉じる</button>' : viewerUrl ? '<button class="btn end-match" data-act="back-to-viewer">✕ この試合を終わる</button>' : '');

/** 決めてある試合を、両校のオーダーから始める。試合が終わると backTo へ移る */
export function openFixture(f: Fixture, backTo: string): void {
  clearMatch();
  fixture = f;
  viewerUrl = backTo;
  matchScreenState = 'CONFIRM';
}

/** 確認用の表示（?debug=）で、場面だけを見るために投球と打者の紹介を止めているか */
let debugHold = false;
/** 確認用の表示か。客の入りは crowd（0〜1）で決め、省くと球場のふだんの入り */
let debugMatch = false;
let debugPractice = false;
let debugCrowd: number | undefined;

/** 確認用：練習試合を始める。opening なら開始の場面から、そうでなければ投球画面から。hold なら自動で投げない */
export function openDebugMatch(o: { stadium?: StadiumSpec; opening: boolean; hold: boolean; speed: MatchSpeed; crowd?: number; practice?: boolean; /** 自校を先攻にする */ first?: boolean }): void {
  startExhibitionMatch(o.stadium, o.first);
  debugHold = o.hold;
  debugMatch = true;
  debugPractice = o.practice === true;
  debugCrowd = o.crowd;
  activeMatch!.speed = o.speed;
  calloutOverlay.setSpeed(speedRate(o.speed));
  if (!o.opening) matchScreenState = 'LIVE_3D';
}

/** 確認用：3D画面ができて、前の場面が終わっているか */
export const isDebugReady = (): boolean => match3d !== null && !isAnimating && !match3d.isTensionActive();

const isOpening = (): boolean => matchScreenState === 'SPLASH' || matchScreenState === 'CEREMONY';

/** 開始の場面を3D画面で始める。高速では、球場の紹介だけを短く見せて挨拶は省く。練習試合も挨拶を省く */
const hasGreeting = (m: LiveMatchState): boolean => m.speed !== 'FAST' && !isPractice();
function playOpeningScene(m: LiveMatchState): void {
  if (!match3d || openingStarted) return;
  openingStarted = true;
  const number = isPractice() ? { jerseyNumber: 0 } : {};
  match3d.playOpening({ A: { ...playerStyle(m.teamA.uniform), ...number }, B: { ...playerStyle(m.teamB.uniform), ...number } }, { A: defenders(m.teamA), B: defenders(m.teamB) }, { ceremony: hasGreeting(m), quick: m.speed === 'FAST' }, {
    onCeremony: () => {
      matchScreenState = 'CEREMONY';
      requestRender();
    },
    onLineUp: () => document.getElementById('op-versus')?.classList.add('show'),
    onBow: () => {
      document.getElementById('op-greet')?.classList.add('show');
      sfx.play('voice_onegai');
    },
    onEnd: () => {
      matchScreenState = 'LIVE_3D';
      requestRender();
      startAutoPlay();
      if (m.speed !== 'FAST') sfx.play('ump_play', { channel: 'CALL' });
      // プレイボールのサイレン。甲子園大会だけで、1試合に1回
      if (m.speed !== 'FAST' && hasSiren(m)) sfx.playLong('siren');
    },
  });
}

/**
 * 画面左下のミニ球場ダイヤモンドSVG（公認野球規則の寸法比率 ＆ 全6種の守備シフトに準拠）
 * - 本塁(105, 140), 1塁(132, 113), 2塁(105, 86), 3塁(78, 113), マウンド(105, 114.5)
 * - 内野ダート境界（グラスライン）: マウンド中心・半径42（2塁ベース後方 y=72.5 まで広がる実寸比率）
 */
/** 投手・打者の札に出す名前（枠の幅に入るよう、長い名前は少し詰める） */
const nameHtml = (p: Player): string => {
  const n = `${p.name.family} ${p.name.given}`;
  return `<span class="${n.length > 6 ? 'long' : ''}">${esc(n)}</span>`;
};

/** 画面に出す守備隊形。自校が守るときは自分の指示、相手が守るときは相手が敷いている隊形 */
const shownShift = (m: LiveMatchState): DefenseShift => cpuShiftOf(m) ?? m.defenseShift;

function renderMiniDiamondSvg(shift: DefenseShift, bases: LiveBases): string {
  // ① 定位置（通常シフト）: 内野4人は全員が2塁ベース〜1・3塁ベース後方の「土（ダート）エリア内」に配置
  // ※一塁走者がいる場合は牽制のため一塁手が一塁ベース付近に付く
  let pos1B = bases.b1 ? { x: 130, y: 111 } : { x: 132, y: 101 };
  let pos2B = { x: 120, y: 81 };
  let posSS = { x: 89, y: 79 };
  let pos3B = { x: 77, y: 102 };
  let posLF = { x: 58, y: 50 };
  let posCF = { x: 105, y: 33 };
  let posRF = { x: 152, y: 50 };

  if (shift === 'FORWARD') {
    // ② 前進守備（本塁生還阻止）: 内野4人がベースライン手前（芝生エッジ付近）へ前進、外野もやや浅め
    pos1B = { x: 123, y: 112 };
    pos2B = { x: 115, y: 93 };
    posSS = { x: 95, y: 93 };
    pos3B = { x: 87, y: 112 };
    posLF = { x: 62, y: 57 };
    posCF = { x: 105, y: 41 };
    posRF = { x: 148, y: 57 };
  } else if (shift === 'DOUBLE_PLAY') {
    // ③ 併殺シフト（ゲッツー態勢）: 二遊間が二塁ベース方向へ寄り一歩前へ、1Bはベース付き（走者一塁時）
    pos1B = bases.b1 ? { x: 130, y: 111 } : { x: 131, y: 102 };
    pos2B = { x: 114, y: 82 };
    posSS = { x: 96, y: 82 };
    pos3B = { x: 77, y: 103 };
  } else if (shift === 'DEEP_OUTFIELD') {
    // ④ 長打警戒（外野深め・ライン際警戒）: 外野3人がフェンス手前まで大きく後退、一・三塁手もライン際深め
    pos1B = bases.b1 ? { x: 130, y: 111 } : { x: 135, y: 99 };
    pos2B = { x: 121, y: 79 };
    posSS = { x: 89, y: 78 };
    pos3B = { x: 75, y: 99 };
    posLF = { x: 50, y: 39 };
    posCF = { x: 105, y: 21 };
    posRF = { x: 160, y: 39 };
  } else if (shift === 'SHALLOW_OUTFIELD') {
    // 外野前進（二塁走者の生還阻止）: 外野3人だけが浅く守る。内野は定位置のまま
    posLF = { x: 66, y: 62 };
    posCF = { x: 105, y: 48 };
    posRF = { x: 144, y: 62 };
  } else if (shift === 'BUNT_DEFENSE') {
    // ⑤ バント警戒（バント・スクイズ阻止）: 1B・3Bが内野芝生内側へ猛チャージ、2Bが一塁カバー、SSが二塁（二塁走者時は三塁）カバー
    pos1B = { x: 119, y: 121 };
    pos3B = { x: 91, y: 121 };
    pos2B = { x: 125, y: 98 };
    posSS = bases.b2 ? { x: 86, y: 99 } : { x: 103, y: 85 };
    posLF = { x: 62, y: 58 };
    posCF = { x: 105, y: 44 };
    posRF = { x: 148, y: 58 };
  }

  const b1Col = bases.b1 ? '#f59e0b' : '#ffffff';
  const b2Col = bases.b2 ? '#f59e0b' : '#ffffff';
  const b3Col = bases.b3 ? '#f59e0b' : '#ffffff';

  const renderFielderPin = (x: number, y: number) => `
    <g transform="translate(${x}, ${y}) scale(1.55)">
      <ellipse cx="0" cy="4.6" rx="3.8" ry="1.3" fill="rgba(0,0,0,0.42)"/>
      <path d="M -3.5,4.2 L -1.9,0 L 1.9,0 L 3.5,4.2 M -4,1.2 L 4,1.2" stroke="#0f172a" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M -3.5,4.2 L -1.9,0 L 1.9,0 L 3.5,4.2 M -4,1.2 L 4,1.2" stroke="#ffffff" stroke-width="1.35" stroke-linecap="round"/>
      <circle cx="0" cy="-2.3" r="2.3" fill="#fde68a" stroke="#0f172a" stroke-width="1.1"/>
      <path d="M -2.3,-2.5 A 2.3,2.3 0 0,1 2.3,-2.5 Z" fill="#1e293b"/>
    </g>
  `;

  return `
  <svg viewBox="0 0 210 154" width="100%" height="100%" style="display:block">
    <defs>
      <!-- 外野芝生の刈り込み縦ストライプ -->
      <pattern id="minimap-lawn-stripes" width="14" height="154" patternUnits="userSpaceOnUse">
        <rect x="0" y="0" width="7" height="154" fill="#2d6e32"/>
        <rect x="7" y="0" width="7" height="154" fill="#38823d"/>
      </pattern>
      <!-- 球場全体（フェア＋ファウルグラウンド）クリップパス -->
      <clipPath id="minimap-field-clip">
        <path d="M 21,56 A 100,100 0 0,1 189,56 L 164,112 L 124,148 L 86,148 L 46,112 Z"/>
      </clipPath>
    </defs>

    <!-- 1. 球場全体グラウンド（芝生＋外野ウォーニングトラック） -->
    <g clip-path="url(#minimap-field-clip)">
      <rect x="0" y="0" width="210" height="154" fill="url(#minimap-lawn-stripes)"/>
      <path d="M 19,56 A 102,102 0 0,1 191,56" fill="none" stroke="#6d4827" stroke-width="7"/>
      <path d="M 19,56 A 102,102 0 0,1 191,56" fill="none" stroke="#3f2712" stroke-width="1.4"/>
    </g>

    <!-- 2. 内野ダート（マウンド中心・半径42の実寸比率円弧：2塁ベースの奥までしっかり広がる土エリア） -->
    <path d="M 105,140 L 65.4,100.4 A 42,42 0 0,1 144.6,100.4 Z" fill="#7c502d" stroke="#5c381c" stroke-width="0.8"/>
    <!-- 本塁ダートサークル -->
    <circle cx="105" cy="140" r="8.5" fill="#7c502d"/>

    <!-- 3. 内野ダイヤモンド芝生（ベース間内側の芝） -->
    <polygon points="105,135 127.5,113 105,90.5 82.5,113" fill="#357d3b"/>

    <!-- 4. ピッチャーズマウンド（内野芝生の上に描画） -->
    <circle cx="105" cy="114.5" r="5.6" fill="#7c502d" stroke="#5c381c" stroke-width="0.6"/>
    <rect x="103" y="113.8" width="4" height="1.4" fill="#ffffff"/>

    <!-- 5. ファウルライン ＆ 内野ベースライン（白線） -->
    <line x1="105" y1="140" x2="23" y2="58" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round"/>
    <line x1="105" y1="140" x2="187" y2="58" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round"/>
    <polyline points="78,113 105,86 132,113" fill="none" stroke="rgba(255,255,255,0.85)" stroke-width="1"/>

    <!-- 6. コーチャーズボックス ＆ バッターボックス -->
    <path d="M 140,111 L 146,111 L 146,120 L 140,120" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="0.75"/>
    <path d="M 70,111 L 64,111 L 64,120 L 70,120" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="0.75"/>
    <rect x="99.5" y="137" width="3.2" height="5.8" fill="none" stroke="rgba(255,255,255,0.75)" stroke-width="0.6"/>
    <rect x="107.3" y="137" width="3.2" height="5.8" fill="none" stroke="rgba(255,255,255,0.75)" stroke-width="0.6"/>

    <!-- 7. 各ベース（1塁・2塁・3塁・本塁：走者出塁時はゴールド点灯） -->
    <rect x="129.6" y="110.6" width="4.8" height="4.8" fill="${b1Col}" stroke="#0f172a" stroke-width="0.5" transform="rotate(45 132 113)"/>
    <rect x="102.6" y="83.6" width="4.8" height="4.8" fill="${b2Col}" stroke="#0f172a" stroke-width="0.5" transform="rotate(45 105 86)"/>
    <rect x="75.6" y="110.6" width="4.8" height="4.8" fill="${b3Col}" stroke="#0f172a" stroke-width="0.5" transform="rotate(45 78 113)"/>
    <polygon points="105,142.2 107.3,139.9 107.3,137.8 102.7,137.8 102.7,139.9" fill="#ffffff"/>

    <!-- 8. 守備選手9名（P, C, 1B, 2B, 3B, SS, LF, CF, RF） -->
    ${renderFielderPin(105, 114)}
    ${renderFielderPin(105, 146)}
    ${renderFielderPin(pos1B.x, pos1B.y)}
    ${renderFielderPin(pos2B.x, pos2B.y)}
    ${renderFielderPin(pos3B.x, pos3B.y)}
    ${renderFielderPin(posSS.x, posSS.y)}
    ${renderFielderPin(posLF.x, posLF.y)}
    ${renderFielderPin(posCF.x, posCF.y)}
    ${renderFielderPin(posRF.x, posRF.y)}
  </svg>`;
}

// ---------------------------------------------------------------------------
// 1. 試合前オーダー作成画面 (pre_match_order_screen.jpg の完全再現)
// ---------------------------------------------------------------------------
function renderPreMatchOrderScreen(f: Fixture): string {
  const s = game();
  const roster = s.roster;
  const slots = currentLineup();
  const starters = slots.map((l) => roster.find((p) => p.id === l.playerId)!);
  const bench = (isOfficial(f) ? squadFor(s) : roster).filter((p) => !starters.includes(p));

  const face = (p: Player) => faceImg(p, { size: 44, uniform: s.school.uniform });
  const abs = (list: [string, number][]) => `<span class="nc-abs">${list.map(([k, v]) => `<span><i>${k}</i>${rank(v)}</span>`).join('')}</span>`;
  const topSpeed = (p: Player) => Math.round(pitchVelocity(p.abilities.arm, p.abilities.form, p.traits));

  const lineupCards = starters.map((p, idx) => {
    const { pos } = slots[idx];
    const a = p.abilities;
    const pitching = pos === 'P';
    const card = (info: string) => `<button class="nine-card" data-act="po-open-row" data-idx="${idx}">
      <span class="nc-face">${face(p)}<b>${idx > 8 ? '投' : idx + 1}</b></span>
      <span class="nc-main">
        <span class="nc-top"><span class="pos-badge ${pitching ? 'p' : 'f'}">${POS_JA[pos]}</span>${jerseyTag(isOfficial(f) ? s.jersey[p.id] : undefined)}
          <b class="nc-name">${esc(p.name.family)} ${esc(p.name.given)}</b>${condIcon(p.condition)}</span>
        ${info}
      </span>
    </button>`;
    return {
      ability: card(abs(pitching ? [['制', a.control], ['変', a.breaking], ['体', a.stamina], ['肩', a.arm]] : [['ミ', a.contact], ['長', a.power], ['走', a.speed], ['守', a.fielding]])),
      record: card(`<span class="nc-sub">${p.grade}年 ${HAND(p)}　大会 <b class="po-avg">${recordText(f.records?.get(p.id), pitching) || 'まだなし'}</b></span>
        <span class="nc-traits">${p.traits.length ? traitMarks(p) : pitching ? `最速${topSpeed(p)}km/h` : '特性なし'}</span>`),
    };
  });

  /** 控えの選手の、いちばん向いている使いどころ */
  const roleOf = (p: Player): string => {
    if (p.position === 'P') return '救援';
    if (p.position === 'C') return '控え捕手';
    const a = p.abilities;
    const uses: [string, number][] = [['代打向き', (a.contact + a.power) / 2], ['代走向き', a.speed], ['守備向き', a.fielding]];
    return uses.reduce((best, u) => (u[1] > best[1] ? u : best))[0];
  };
  const benchRowsHtml = bench.map((p) => {
    const a = p.abilities;
    return `<div class="po-bench-item">${face(p)}
      <span class="nc-main"><span class="nc-top">${jerseyTag(isOfficial(f) ? s.jersey[p.id] : undefined)}<b class="nc-name">${esc(p.name.family)} ${esc(p.name.given)}</b>${condIcon(p.condition)}<span class="po-b-role-badge">${roleOf(p)}</span></span>
        <span class="nc-sub">${POS_JA[p.position]}・${p.grade}年　守れる位置 ${subPositions(p)}</span>
        ${abs(p.position === 'P' ? [['制', a.control], ['変', a.breaking], ['体', a.stamina]] : [['ミ', a.contact], ['長', a.power], ['走', a.speed], ['守', a.fielding]])}</span>
    </div>`;
  }).join('');

  if (!isSubScreen()) {
    return shell('match', null, lineupScreen(`${isOfficial(f) ? '<button class="btn" data-act="go" data-to="cup">◀ 大会</button>' : backToViewer() || '<button class="btn" data-act="prematch-opponent">◀ 相手</button>'}
      <button class="btn" data-act="sub-screen" data-open="1">作戦・情報</button>
      <button class="btn-playball" data-act="prematch-confirm">決定 ▶</button>`,
      `<button class="foe-bar" data-act="team-foe"><i>対戦相手</i><b>${esc(schoolName(f.opponent.name))}</b><u>選手を見る ▶</u></button>`, !isOfficial(f)));
  }

  const mean = (of: (p: Player) => number, list = starters) => list.reduce((n, p) => n + of(p), 0) / list.length;
  const fielders = starters.filter((_, i) => slots[i].pos !== 'P');
  const ace = starters[slots.findIndex((l) => l.pos === 'P')];
  const relief = bench.filter((p) => p.position === 'P' && !p.injury);
  const planHtml = `<div class="pane-scroll po-plan">
      <div class="card"><h3>今のスタメンの力</h3>
        <div class="ord-rating"><span>打力</span><b>${rank(mean((p) => (p.abilities.contact + p.abilities.power) / 2, fielders))}</b>
          <span>走力</span><b>${rank(mean((p) => p.abilities.speed, fielders))}</b><span>守備力</span><b>${rank(mean((p) => p.abilities.fielding, fielders))}</b></div>
        <p>先発：<b>${esc(ace.name.family)} ${esc(ace.name.given)}</b>（最速${topSpeed(ace)}km/h）</p>
        <p>救援：${relief.map((p) => esc(p.name.family)).join('・') || 'なし'}</p></div>
      <div class="card"><h3>おまかせで組み直す</h3>
        <div class="po-auto">${([['BALANCE', 'バランス'], ['BATTING', '打力優先'], ['DEFENSE', '守備優先'], ['GRADE', '上級生優先']] as const)
          .map(([mode, label]) => `<button class="btn" data-act="ord-auto" data-mode="${mode}">${label}</button>`).join('')}</div></div>
    </div>`;

  const bodyHtml = `<div class="fit">${tabbed(
    'pre-order',
    [
      { key: 'ability', label: '能力', html: `<div class="nine ${starters.length > 9 ? 'ten' : ''}">${lineupCards.map((c) => c.ability).join('')}</div>` },
      { key: 'record', label: '成績・特徴', html: `<div class="nine ${starters.length > 9 ? 'ten' : ''}">${lineupCards.map((c) => c.record).join('')}</div>` },
      { key: 'bench', label: '控えの役割', html: `<div class="pane-scroll"><div class="po-bench-list">${benchRowsHtml}</div></div>` },
      { key: 'plan', label: '編成', html: planHtml },
      { key: 'info', label: '相手・試合', html: fixtureInfoHtml(f, viewerUrl ? false : currentToss(f)?.first) },
    ],
    '<button class="btn" data-act="sub-screen" data-open="0">← スタメンに戻る</button>',
  )}</div>`;

  return shell('match', null, bodyHtml);
}

function formatLabSummaryHtml(summary: CustomBattedBallSummary | null): string {
  if (!summary) {
    return `<div style="font-size:9.5px;color:#94a3b8">「▶ この条件で打球＆守備・走塁を再生」を押すと物理計算結果がここに表示されます</div>`;
  }
  const fenceBadge = summary.clearedFenceHR
    ? '<span style="color:#facc15;font-weight:900">🏆 スタンドイン / 本塁打!!</span>'
    : summary.hitFenceWall
      ? '<span style="color:#fb923c;font-weight:800">🧱 フェンス直撃跳ね返り</span>'
      : '<span style="color:#cbd5e1">グラウンド内バウンド</span>';
  const outcomeRow = summary.inPlayOutcome
    ? `<div style="margin-bottom:4px;padding:3px 6px;border-radius:4px;background:rgba(16,185,129,0.14);border:1px solid rgba(16,185,129,0.4);font-size:10px;color:#ecfdf5;font-weight:800">
        判定: <span style="color:#fde68a">${esc(summary.inPlayOutcome)}</span>${typeof summary.throwEndSec === 'number' ? ` ｜ 送球1B到達 <b style="color:#38bdf8">${summary.throwEndSec.toFixed(2)}s</b> vs 走者 <b style="color:#fbbf24">${summary.firstBaseArrivalSec.toFixed(2)}s</b>` : ''}
      </div>`
    : '';
  const scatterRow = summary.throwScatter
    ? `<div style="margin-bottom:4px;font-size:9.5px;color:${summary.throwScatter.isWildError ? '#fca5a5' : summary.throwScatter.isOneHop ? '#fde68a' : '#bae6fd'}">
        🎯 送球ズレ: 横 <b>${summary.throwScatter.sideM >= 0 ? '+' : ''}${summary.throwScatter.sideM.toFixed(2)}m</b> / 縦 <b>${summary.throwScatter.vertM >= 0 ? '+' : ''}${summary.throwScatter.vertM.toFixed(2)}m</b>
        ${summary.throwScatter.isWildError ? ' <b style="color:#f87171">💥悪送球後逸!</b>' : summary.throwScatter.isOneHop ? ' <b style="color:#fbbf24">⚡ワンバウンド送球</b>' : ''}
      </div>`
    : '';
  const relayRow = summary.outfieldRelay
    ? `<div style="margin-bottom:3px;font-size:9.5px;color:#a7f3d0">
        🔗 外野返球: ${summary.outfieldRelay.useRelay ? `<b>${esc(summary.primaryFielderRole || 'OF')} ➜ ${summary.outfieldRelay.relayRole}(中継リレー) ➜ 内野</b>` : `<b>${esc(summary.primaryFielderRole || 'OF')} ➜ 直接返球</b>`}
      </div>`
    : '';
  return `
    ${outcomeRow}
    ${relayRow}
    ${scatterRow}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 8px;font-size:10px;color:#e2e8f0">
      <div>飛距離(着弾): <b style="color:#38bdf8">${summary.carryDistanceM.toFixed(1)} m</b></div>
      <div>最終到達: <b style="color:#6ee7b7">${summary.finalDistanceM.toFixed(1)} m</b></div>
      <div>最高点/滞空: <b>${summary.apexHeightM.toFixed(1)}m / ${summary.hangTimeSec.toFixed(2)}s</b></div>
      <div>バウンド/1B到達: <b>${summary.bounces}回 / <span style="color:#fbbf24">${summary.firstBaseArrivalSec.toFixed(2)}s</span></b></div>
    </div>
    <div style="margin-top:3px;font-size:10px">${fenceBadge}</div>`;
}

function updateLabDefenseReadoutDOM(): void {
  const readoutEl = document.getElementById('lab-def-readout');
  const toggleBtn = document.getElementById('lab-def-override-btn');
  if (readoutEl) {
    const m = calcFielderThrowMetrics({
      reaction: devPhysicsTest.fielderReaction,
      fielding: devPhysicsTest.fielderFielding,
      arm: devPhysicsTest.fielderArm,
    });
    const sc = calcThrowScatterSigma({
      control: devPhysicsTest.fielderControl,
      guts: devPhysicsTest.fielderGuts,
      pressureLevel: 0.55,
    });
    readoutEl.innerHTML =
      `捕球→送球: <b style="color:#38bdf8">${m.transferSec.toFixed(2)}秒</b> ｜ 送球速: <b style="color:#fbbf24">${m.throwSpeedKmh.toFixed(0)}km/h</b> (ノーバン${m.maxNoBounceRangeM.toFixed(0)}m)<br/>` +
      `送球ブレ(1σ/27m): <b style="color:#f472b6">±${sc.sigmaMetersAt27m.toFixed(2)}m</b> (±${sc.effectiveSigmaDeg.toFixed(1)}°)`;
  }
  if (toggleBtn) {
    toggleBtn.textContent = `全員適用: ${devPhysicsTest.applyDefenseToAllFielders ? 'ON' : 'OFF'}`;
    toggleBtn.style.borderColor = devPhysicsTest.applyDefenseToAllFielders ? '#10b981' : '#475569';
    toggleBtn.style.background = devPhysicsTest.applyDefenseToAllFielders ? '#065f46' : '#0f172a';
    toggleBtn.style.color = devPhysicsTest.applyDefenseToAllFielders ? '#a7f3d0' : '#cbd5e1';
  }
}

function updateLabRunReadoutDOM(): void {
  const readoutEl = document.getElementById('lab-run-readout');
  if (!readoutEl) return;
  const { runnerSpeed, runnerAccel, runnerReaction } = devPhysicsTest;
  const t50 = estimate50mTimeSec(runnerSpeed, runnerAccel).toFixed(2);
  const t1R = calcFirstBaseArrivalSec(runnerSpeed, runnerAccel, runnerReaction, 'R').toFixed(2);
  const t1L = calcFirstBaseArrivalSec(runnerSpeed, runnerAccel, runnerReaction, 'L').toFixed(2);
  readoutEl.innerHTML = `50m換算: <b style="color:#38bdf8">${t50}秒</b> ｜ 1塁到達 右<b style="color:#fbbf24">${t1R}秒</b> / 左<b style="color:#6ee7b7">${t1L}秒</b>`;
}

function renderPhysicsLabPanel(activeStadium: StadiumSpec): string {
  const curKey = resolveCurrentStadiumKey(activeStadium);
  const t50 = estimate50mTimeSec(devPhysicsTest.runnerSpeed, devPhysicsTest.runnerAccel).toFixed(2);
  const t1R = calcFirstBaseArrivalSec(devPhysicsTest.runnerSpeed, devPhysicsTest.runnerAccel, devPhysicsTest.runnerReaction, 'R').toFixed(2);
  const t1L = calcFirstBaseArrivalSec(devPhysicsTest.runnerSpeed, devPhysicsTest.runnerAccel, devPhysicsTest.runnerReaction, 'L').toFixed(2);
  const defMetrics = calcFielderThrowMetrics({
    reaction: devPhysicsTest.fielderReaction,
    fielding: devPhysicsTest.fielderFielding,
    arm: devPhysicsTest.fielderArm,
  });
  const defScatter = calcThrowScatterSigma({
    control: devPhysicsTest.fielderControl,
    guts: devPhysicsTest.fielderGuts,
    pressureLevel: 0.55,
  });

  const lf = (activeStadium.leftFoulLine ?? activeStadium.foulLine).toFixed(1);
  const rf = (activeStadium.rightFoulLine ?? activeStadium.foulLine).toFixed(1);
  const ct = activeStadium.center.toFixed(1);
  const fh = activeStadium.fenceHeight.toFixed(1);
  const fenceHex = `#${(activeStadium.fenceColor ?? 0x166534).toString(16).padStart(6, '0')}`;
  const surfLabel =
    activeStadium.infieldSurfaceLabel ??
    (activeStadium.infieldSurface === 'ARTIFICIAL_TURF'
      ? '人工芝（緑）'
      : activeStadium.infieldSurface === 'NATURAL_GRASS'
        ? '天然芝（緑）'
        : '土（クレー）');
  const wall = computeStadiumBoundaryMetrics(activeStadium);
  const foulLabel = `約${Math.round(wall.foulWallOffset)}m`;
  const backstopLabel = `約${Math.round(wall.backstopRadius)}m`;
  const foulSource = wall.back ? { DRAWING: '平面図で実測', PHOTO: '航空写真で実測', OUTLINE: '輪郭から推定', ESTIMATE: '推定' }[foulGroundOf(activeStadium).source] : '設定値';

  const categories = Array.from(new Set(ALL_STADIUM_CATALOG.map((c) => c.category)));

  return `
    <div style="background:rgba(15,23,42,0.92);border:1.5px solid #10b981;border-radius:8px;padding:8px;display:flex;flex-direction:column;gap:7px">
      <!-- 1. リアル球場サイズ確認 & 全球場切替 -->
      <div style="background:rgba(30,41,59,0.75);border:1px solid #334155;border-radius:6px;padding:6px">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:10px;color:#a7f3d0;font-weight:800;gap:4px">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🏟️ 実寸球場: ${esc(stadiumName(activeStadium))}</span>
          <div style="display:flex;gap:3px;flex-shrink:0">
            <button data-act="lab-set-cam" data-mode="IN_PLAY_WIDE" style="padding:1px 5px;border-radius:4px;border:1px solid #38bdf8;background:#0c4a6e;color:#e0f2fe;font-size:8.5px;font-weight:700;cursor:pointer">全景確認</button>
            <button data-act="lab-set-cam" data-mode="PITCH_VIEW" style="padding:1px 5px;border-radius:4px;border:1px solid #64748b;background:#0f172a;color:#cbd5e1;font-size:8.5px;font-weight:700;cursor:pointer">投球視点</button>
          </div>
        </div>
        <div style="font-size:9px;color:#cbd5e1;margin:3px 0 4px 0;line-height:1.45">
          <div>左翼 <b>${lf}m</b> / 中堅 <b>${ct}m</b> / 右翼 <b>${rf}m</b> / 塀高 <b>${fh}m</b> <span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${fenceHex};border:1px solid #cbd5e1;vertical-align:middle"></span></div>
          <div style="color:#94a3b8">内野: <b style="color:#e2e8f0">${esc(surfLabel)}</b> ｜ ファウル: <b style="color:#e2e8f0">${foulLabel}</b> ｜ ネット: <b style="color:#e2e8f0">${backstopLabel}（${foulSource}）</b></div>
        </div>
        <div style="margin-bottom:4px">
          <select id="lab-stadium-select" style="width:100%;padding:4px 6px;border-radius:4px;border:1px solid #10b981;background:#0f172a;color:#f8fafc;font-size:10px;font-weight:700;cursor:pointer">
            ${categories.map((cat) => {
              const items = ALL_STADIUM_CATALOG.filter((e) => e.category === cat);
              return `<optgroup label="▼ ${esc(cat)} (${items.length})">${items.map((item) => {
                const l = (item.spec.leftFoulLine ?? item.spec.foulLine).toFixed(0);
                const c = item.spec.center.toFixed(0);
                const selected = item.key === curKey ? ' selected' : '';
                return `<option value="${esc(item.key)}"${selected}>[${esc(item.prefecture)}・${item.roleLabel}] ${esc(stadiumName(item.spec))} (${l}/${c}m・塀${item.spec.fenceHeight}m)</option>`;
              }).join('')}</optgroup>`;
            }).join('')}
          </select>
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:3px">
          ${DEV_STADIUM_CHOICES.map((c) => {
            const isAct = c.key === curKey;
            return `<button data-act="lab-set-stadium" data-key="${c.key}" style="padding:3px 2px;border-radius:4px;border:1px solid ${isAct ? '#10b981' : '#475569'};background:${isAct ? '#065f46' : '#0f172a'};color:${isAct ? '#fff' : '#cbd5e1'};cursor:pointer;font-size:8.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.shortLabel}</button>`;
          }).join('')}
        </div>
      </div>

      <!-- 2. 打球パラメータ（初速・仰角・方向） -->
      <div style="background:rgba(30,41,59,0.75);border:1px solid #334155;border-radius:6px;padding:6px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
          <span style="font-size:10px;font-weight:800;color:#bae6fd">💥 打球テスト指定 (空気抵抗・土/芝減衰)</span>
        </div>
        <div style="display:grid;grid-template-columns:1fr;gap:4px">
          <div style="display:grid;grid-template-columns:76px 1fr 48px;align-items:center;gap:6px;font-size:9.5px">
            <span style="color:#cbd5e1">打球初速</span>
            <input type="range" id="lab-exit-v" min="60" max="185" step="1" value="${devPhysicsTest.exitVelocityKmh}" style="width:100%;cursor:pointer" />
            <span id="lab-exit-v-val" style="color:#38bdf8;font-weight:800;text-align:right">${devPhysicsTest.exitVelocityKmh}km/h</span>
          </div>
          <div style="display:grid;grid-template-columns:76px 1fr 48px;align-items:center;gap:6px;font-size:9.5px">
            <span style="color:#cbd5e1">打球仰角</span>
            <input type="range" id="lab-launch-ang" min="-15" max="65" step="1" value="${devPhysicsTest.launchAngleDeg}" style="width:100%;cursor:pointer" />
            <span id="lab-launch-ang-val" style="color:#fbbf24;font-weight:800;text-align:right">${devPhysicsTest.launchAngleDeg}°</span>
          </div>
          <div style="display:grid;grid-template-columns:76px 1fr 48px;align-items:center;gap:6px;font-size:9.5px">
            <span style="color:#cbd5e1">方向(左/中/右)</span>
            <input type="range" id="lab-spray-ang" min="-45" max="45" step="1" value="${devPhysicsTest.sprayAngleDeg}" style="width:100%;cursor:pointer" />
            <span id="lab-spray-ang-val" style="color:#a7f3d0;font-weight:800;text-align:right">${devPhysicsTest.sprayAngleDeg > 0 ? '+' : ''}${devPhysicsTest.sprayAngleDeg}°</span>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:3px;margin-top:5px">
          <button data-act="lab-batted-preset" data-v="118" data-a="-4" data-s="-19" style="padding:3px 2px;border-radius:4px;border:1px solid #38bdf8;background:#0c4a6e;color:#e0f2fe;cursor:pointer;font-size:8.5px;font-weight:700">三遊間ゴロ</button>
          <button data-act="lab-batted-preset" data-v="152" data-a="8" data-s="4" style="padding:3px 2px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer;font-size:8.5px;font-weight:700">中前ヒット</button>
          <button data-act="lab-batted-preset" data-v="158" data-a="18" data-s="-13" style="padding:3px 2px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer;font-size:8.5px;font-weight:700">左中間二塁打</button>
          <button data-act="lab-batted-preset" data-v="166" data-a="28" data-s="-8" style="padding:3px 2px;border-radius:4px;border:1px solid #f59e0b;background:#451a03;color:#fde68a;cursor:pointer;font-size:8.5px;font-weight:700">本塁打軌道</button>
        </div>
      </div>

      <!-- 2.5. 野手全員の守備・送球能力パラメータ (反応速度・守備のうまさ・肩の強さ 一括適用) -->
      <div style="background:rgba(30,41,59,0.85);border:1.5px solid #38bdf8;border-radius:6px;padding:6px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
          <span style="font-size:10px;font-weight:800;color:#7dd3fc">🧤 野手全員の守備・送球能力 (全員一括)</span>
          <button id="lab-def-override-btn" data-act="lab-toggle-def-override" style="padding:2px 6px;border-radius:4px;border:1px solid ${devPhysicsTest.applyDefenseToAllFielders ? '#10b981' : '#475569'};background:${devPhysicsTest.applyDefenseToAllFielders ? '#065f46' : '#0f172a'};color:${devPhysicsTest.applyDefenseToAllFielders ? '#a7f3d0' : '#cbd5e1'};font-size:8.5px;font-weight:800;cursor:pointer">全員適用: ${devPhysicsTest.applyDefenseToAllFielders ? 'ON' : 'OFF'}</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr;gap:3px">
          <div style="display:grid;grid-template-columns:96px 1fr 34px;align-items:center;gap:6px;font-size:9.5px">
            <span style="color:#cbd5e1">反応速度 (reaction)</span>
            <input type="range" id="lab-def-reaction" min="0" max="100" step="1" value="${devPhysicsTest.fielderReaction}" style="width:100%;accent-color:#38bdf8;cursor:pointer" />
            <span id="lab-def-reaction-val" style="color:#38bdf8;font-weight:800;text-align:right">${devPhysicsTest.fielderReaction}</span>
          </div>
          <div style="display:grid;grid-template-columns:96px 1fr 34px;align-items:center;gap:6px;font-size:9.5px">
            <span style="color:#cbd5e1">守備のうまさ (捕球)</span>
            <input type="range" id="lab-def-fielding" min="0" max="100" step="1" value="${devPhysicsTest.fielderFielding}" style="width:100%;accent-color:#10b981;cursor:pointer" />
            <span id="lab-def-fielding-val" style="color:#6ee7b7;font-weight:800;text-align:right">${devPhysicsTest.fielderFielding}</span>
          </div>
          <div style="display:grid;grid-template-columns:96px 1fr 34px;align-items:center;gap:6px;font-size:9.5px">
            <span style="color:#cbd5e1">肩の強さ (送球速)</span>
            <input type="range" id="lab-def-arm" min="0" max="100" step="1" value="${devPhysicsTest.fielderArm}" style="width:100%;accent-color:#f59e0b;cursor:pointer" />
            <span id="lab-def-arm-val" style="color:#fbbf24;font-weight:800;text-align:right">${devPhysicsTest.fielderArm}</span>
          </div>
          <div style="display:grid;grid-template-columns:96px 1fr 34px;align-items:center;gap:6px;font-size:9.5px">
            <span style="color:#cbd5e1">コントロール (制球)</span>
            <input type="range" id="lab-def-control" min="0" max="100" step="1" value="${devPhysicsTest.fielderControl}" style="width:100%;accent-color:#ec4899;cursor:pointer" />
            <span id="lab-def-control-val" style="color:#f472b6;font-weight:800;text-align:right">${devPhysicsTest.fielderControl}</span>
          </div>
          <div style="display:grid;grid-template-columns:96px 1fr 34px;align-items:center;gap:6px;font-size:9.5px">
            <span style="color:#cbd5e1">冷静さ・度胸 (guts)</span>
            <input type="range" id="lab-def-guts" min="0" max="100" step="1" value="${devPhysicsTest.fielderGuts}" style="width:100%;accent-color:#a855f7;cursor:pointer" />
            <span id="lab-def-guts-val" style="color:#c084fc;font-weight:800;text-align:right">${devPhysicsTest.fielderGuts}</span>
          </div>
        </div>
        <div id="lab-def-readout" style="margin-top:4px;font-size:9.5px;color:#e2e8f0;background:rgba(15,23,42,0.85);padding:4px 6px;border-radius:4px;line-height:1.45">
          捕球→送球: <b style="color:#38bdf8">${defMetrics.transferSec.toFixed(2)}秒</b> ｜ 送球速: <b style="color:#fbbf24">${defMetrics.throwSpeedKmh.toFixed(0)}km/h</b> (ノーバン${defMetrics.maxNoBounceRangeM.toFixed(0)}m)<br/>
          送球ブレ(1σ/27m): <b style="color:#f472b6">±${defScatter.sigmaMetersAt27m.toFixed(2)}m</b> (±${defScatter.effectiveSigmaDeg.toFixed(1)}°)
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:3px;margin-top:4px;align-items:center">
          <button data-act="lab-def-preset" data-re="15" data-fd="15" data-ar="15" data-ct="15" data-gu="15" style="padding:2px 2px;border-radius:4px;border:1px solid #ef4444;background:#450a0a;color:#fecaca;font-size:8px;font-weight:700;cursor:pointer">拙守・弱肩(15)</button>
          <button data-act="lab-def-preset" data-re="60" data-fd="60" data-ar="80" data-ct="10" data-gu="10" style="padding:2px 2px;border-radius:4px;border:1px solid #f472b6;background:#500724;color:#fbcfe8;font-size:8px;font-weight:700;cursor:pointer">強肩・暴投(10)</button>
          <button data-act="lab-def-preset" data-re="50" data-fd="50" data-ar="50" data-ct="50" data-gu="50" style="padding:2px 2px;border-radius:4px;border:1px solid #38bdf8;background:#0369a1;color:#fff;font-size:8px;font-weight:800;cursor:pointer">高校平均(50)</button>
          <button data-act="lab-def-preset" data-re="90" data-fd="90" data-ar="90" data-ct="90" data-gu="90" style="padding:2px 2px;border-radius:4px;border:1px solid #10b981;background:#064e3b;color:#a7f3d0;font-size:8px;font-weight:700;cursor:pointer">名手・精密(90)</button>
        </div>
      </div>

      <!-- 3. 走塁パラメータ (All 50 = 高校/プロ平均 1B到達 ~4.36秒 / 左 ~4.14秒) -->
      <div style="background:rgba(30,41,59,0.75);border:1px solid #334155;border-radius:6px;padding:6px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
          <span style="font-size:10px;font-weight:800;color:#fde68a">🏃 走塁能力パラメータ (All 50 = 平均値)</span>
          <div style="display:flex;gap:3px">
            <button data-act="lab-set-bats" data-bats="R" style="padding:2px 6px;border-radius:4px;border:1px solid ${devPhysicsTest.bats === 'R' ? '#f59e0b' : '#475569'};background:${devPhysicsTest.bats === 'R' ? '#78350f' : '#0f172a'};color:#fff;font-size:9px;font-weight:800;cursor:pointer">右打</button>
            <button data-act="lab-set-bats" data-bats="L" style="padding:2px 6px;border-radius:4px;border:1px solid ${devPhysicsTest.bats === 'L' ? '#f59e0b' : '#475569'};background:${devPhysicsTest.bats === 'L' ? '#78350f' : '#0f172a'};color:#fff;font-size:9px;font-weight:800;cursor:pointer">左打</button>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr;gap:3px">
          <div style="display:grid;grid-template-columns:76px 1fr 34px;align-items:center;gap:6px;font-size:9.5px">
            <span style="color:#cbd5e1">走力 (speed)</span>
            <input type="range" id="lab-run-speed" min="20" max="99" step="1" value="${devPhysicsTest.runnerSpeed}" style="width:100%;cursor:pointer" />
            <span id="lab-run-speed-val" style="color:#fbbf24;font-weight:800;text-align:right">${devPhysicsTest.runnerSpeed}</span>
          </div>
          <div style="display:grid;grid-template-columns:76px 1fr 34px;align-items:center;gap:6px;font-size:9.5px">
            <span style="color:#cbd5e1">加速 (accel)</span>
            <input type="range" id="lab-run-accel" min="20" max="99" step="1" value="${devPhysicsTest.runnerAccel}" style="width:100%;cursor:pointer" />
            <span id="lab-run-accel-val" style="color:#fbbf24;font-weight:800;text-align:right">${devPhysicsTest.runnerAccel}</span>
          </div>
          <div style="display:grid;grid-template-columns:76px 1fr 34px;align-items:center;gap:6px;font-size:9.5px">
            <span style="color:#cbd5e1">反応 (reaction)</span>
            <input type="range" id="lab-run-reaction" min="20" max="99" step="1" value="${devPhysicsTest.runnerReaction}" style="width:100%;cursor:pointer" />
            <span id="lab-run-reaction-val" style="color:#fbbf24;font-weight:800;text-align:right">${devPhysicsTest.runnerReaction}</span>
          </div>
        </div>
        <div id="lab-run-readout" style="margin-top:4px;font-size:9.5px;color:#e2e8f0;background:rgba(15,23,42,0.8);padding:4px 6px;border-radius:4px">
          50m換算: <b style="color:#38bdf8">${t50}秒</b> ｜ 1塁到達 右<b style="color:#fbbf24">${t1R}秒</b> / 左<b style="color:#6ee7b7">${t1L}秒</b>
        </div>
        <div style="display:flex;gap:3px;margin-top:4px;align-items:center">
          <button data-act="lab-run-preset" data-sp="30" data-ac="30" data-re="30" style="padding:2px 6px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#94a3b8;font-size:8.5px;cursor:pointer">鈍足(30)</button>
          <button data-act="lab-run-preset" data-sp="50" data-ac="50" data-re="50" style="padding:2px 6px;border-radius:4px;border:1px solid #38bdf8;background:#0369a1;color:#fff;font-size:8.5px;font-weight:800;cursor:pointer">平均(50)</button>
          <button data-act="lab-run-preset" data-sp="85" data-ac="85" data-re="85" style="padding:2px 6px;border-radius:4px;border:1px solid #10b981;background:#064e3b;color:#a7f3d0;font-size:8.5px;cursor:pointer">俊足(85)</button>
          <button data-act="lab-toggle-override" style="margin-left:auto;padding:2px 6px;border-radius:4px;border:1px solid ${devPhysicsTest.applyRunnerToMatch ? '#f59e0b' : '#475569'};background:${devPhysicsTest.applyRunnerToMatch ? '#78350f' : '#0f172a'};color:${devPhysicsTest.applyRunnerToMatch ? '#fde68a' : '#cbd5e1'};font-size:8.5px;font-weight:700;cursor:pointer">実戦適用: ${devPhysicsTest.applyRunnerToMatch ? 'ON' : 'OFF'}</button>
        </div>
      </div>

      <!-- 4. 再生・フォームチェックアクション -->
      <div style="display:grid;grid-template-columns:1fr;gap:4px">
        <button data-act="lab-play-batted-ball" style="padding:7px;border-radius:6px;border:1px solid #38bdf8;background:linear-gradient(135deg,#0284c7,#0f766e);color:#fff;cursor:pointer;font-weight:900;font-size:11px">
          ▶ この条件で打球＆守備・走塁を再生
        </button>
        <div style="display:flex;gap:4px">
          <button data-act="lab-preview-run" data-angle="SIDE" style="flex:1;padding:5px;border-radius:5px;border:1px solid #8b5cf6;background:#4c1d95;color:#ede9fe;cursor:pointer;font-weight:800;font-size:9.5px">
            🏃 走塁フォーム側面確認
          </button>
          <button data-act="lab-preview-run" data-angle="FRONT_DIAG" style="flex:1;padding:5px;border-radius:5px;border:1px solid #64748b;background:#1e293b;color:#e2e8f0;cursor:pointer;font-weight:800;font-size:9.5px">
            🎥 走塁フォーム斜め前方
          </button>
        </div>
      </div>

      <!-- 5. 物理結果サマリー -->
      <div id="lab-summary-box" style="background:rgba(2,6,23,0.75);border:1px solid #334155;border-radius:6px;padding:6px 8px">
        ${formatLabSummaryHtml(devPhysicsTest.lastSummary)}
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// 2. 3D試合画面 (koshien_pitch_final.jpg + infield_ground_wide.jpg の完全再現)
// ---------------------------------------------------------------------------
export function renderMatchScreen(): string {
  takeOfficialMatch();
  if (!activeMatch) {
    const held = suspendedInfo(game());
    tellLost();
    if (held) return renderHeldScreen(held);
    const f = currentFixture();
    const japan = game().club ? null : nationalBusy(game());
    if (japan) return renderCupWaitScreen(japan, 'national');
    const cup = isOfficial(f) || game().club ? null : cupInProgress(game());
    if (cup) return renderCupWaitScreen(cup);
    if (!f || matchScreenState === 'OPPONENT') return renderOpponentScreen();
    if (matchScreenState === 'TOSS') return renderTossScreen(f, currentToss(f), isOfficial(f) ? squadFor(game()) : game().roster);
    return matchScreenState === 'CONFIRM' ? renderConfirmScreen(f, isFirst(f), startSpeedHtml()) : renderPreMatchOrderScreen(f);
  }

  if (matchScreenState === 'SPLASH' || matchScreenState === 'CEREMONY') {
    return renderOpeningScreen({
      title: activeMatch.tournamentTitle,
      stadium: stadiumName(activeMatch.stadium),
      teams: activeMatch.teamA.isPlayerTeam ? [ownSchool(), fixture!.opponent] : [fixture!.opponent, ownSchool()],
    }, matchScreenState, hasGreeting(activeMatch), endMatchHtml());
  }

  if (matchScreenState === 'RESULT') {
    return renderOfficialResultScreen();
  }

  // 作戦の指示は次の1球に効くので、今の本当の状況（live）で出す
  const live = activeMatch;
  if (timeView && !isAnimating) return renderTimeScreenHtml(live, timeView);
  if (isBoardOnly()) return renderBoardScreenHtml(live);
  const m = viewOf(live);
  const battingTeam = m.isBottom ? m.teamB : m.teamA;
  const pitchingTeam = m.isBottom ? m.teamA : m.teamB;

  const batter = battingTeam.lineup[battingTeam.currentBatterIndex % battingTeam.lineup.length];
  const pitcherState = pitchingTeam.pitcher;
  const pitcher = pitcherState.player;

  // 1. トップスコアボード（koshien_pitch_complete.jpg の完全比率再現）
  const kanjiA = m.teamA.name.slice(0, 1);
  const kanjiB = m.teamB.name.slice(0, 1);
  const [markA, markB] = scoreMarks(m.teamA.name, m.teamB.name);
  const [plateA, plateB] = plateColors(m.teamA, m.teamB);

  const bsoAndRunnersHtml = `
    <div class="sb-bso-wrap">
      <!-- 左列：BSOランプ -->
      <div class="bso-col">
        <div class="bso-item"><span class="k">B</span><i class="dot b ${m.balls >= 1 ? 'on' : ''}"></i><i class="dot b ${m.balls >= 2 ? 'on' : ''}"></i><i class="dot b ${m.balls >= 3 ? 'on' : ''}"></i></div>
        <div class="bso-item"><span class="k">S</span><i class="dot s ${m.strikes >= 1 ? 'on' : ''}"></i><i class="dot s ${m.strikes >= 2 ? 'on' : ''}"></i></div>
        <div class="bso-item"><span class="k">O</span><i class="dot o ${m.outs >= 1 ? 'on' : ''}"></i><i class="dot o ${m.outs >= 2 ? 'on' : ''}"></i></div>
      </div>
      <!-- 右列：立体金色走者ダイヤモンド -->
      <div class="sb-runners-col">
        <div class="score-runners-diamond">
          <div class="r-dot b2 ${m.bases.b2 ? 'on' : ''}"></div>
          <div class="r-dot b3 ${m.bases.b3 ? 'on' : ''}"></div>
          <div class="r-dot b1 ${m.bases.b1 ? 'on' : ''}"></div>
        </div>
      </div>
    </div>`;

  // 2. 左側：投手HUDカード（ERA, Pitches, STAMINAバー）
  const stamRatio = Math.max(0, Math.min(1, pitcherState.stamina / pitcherState.maxStamina));
  // 大会の試合では、ここまでの大会成績に今日の分を足した防御率を出す
  const eraFormatted = eraText(pitchingWithToday(m, pitcher.id));

  // 3. 右側：打者HUDカード（打率 AVG, 本塁打 HR, 実際の打席結果タイル）
  const batterBoxMap = m.isBottom ? m.boxScoreB : m.boxScoreA;
  const bBox = batterBoxMap[batter.id];
  const ab = bBox?.atBats ?? 0;
  const hitsToday = bBox?.hits ?? 0;
  // 大会の試合では、ここまでの大会成績に今日の分を足した数字を出す
  const batting = battingWithToday(fixture?.records?.get(batter.id)?.bat, bBox, battingTeam.batterHistory[batter.id]?.length ?? 0);
  const avgFormatted = avgText(batting);
  const hrFormatted = `${batting.hr}`;

  const history = turnsOf(m, battingTeam, batter.id);
  // 5打席目以降は直近4打席を表示し、未打席の枠は空欄（ダミーは入れない）
  const recentHistory = history.slice(-4);
  const tiles: { label: string; kind: 'red' | 'blue' | 'empty' }[] = recentHistory.map((t) => ({ label: t.label, kind: t.isRed ? 'red' : 'blue' }));
  while (tiles.length < 4) {
    tiles.push({ label: '—', kind: 'empty' });
  }

  const orderNo = (battingTeam.currentBatterIndex % battingTeam.lineup.length) + 1;
  const batterPos = (battingTeam.lineupPositions[orderNo - 1] || batter.position) as Player['position'];
  // 右のカードと同じ、今日の分を足した成績。練習試合には大会の成績がない
  const cupRecord = fixture?.records ? battingText(batting) : '';
  const batterCaptionHtml = `
    <div id="tv-batter-caption" class="tv-batter-caption">
      <div class="bc-main">
        <span class="bc-order">${orderNo}<small>番</small></span>
        <span class="bc-name">${esc(batter.name.family)} ${esc(batter.name.given)}</span>
        ${kanaHtml(batter)}
        <span class="bc-pos">${POS_LONG[batterPos] ?? batterPos}</span>
      </div>
      <div class="bc-sub">
        ${isPractice() ? '' : `<span>背番号${jerseyOf(battingTeam, batter) ?? '−'}</span>`}<span>${batter.grade}年</span><span>${HAND(batter)}</span>
        ${cupRecord ? `<span>大会 ${cupRecord}</span>` : ''}
        <span>${ab > 0 ? `今日 ${ab}打数${hitsToday}安打` : history.length > 0 ? '今日 0打数' : '第1打席'}</span>
        ${recentHistory.map((t) => `<i class="${t.isRed ? 'hit' : ''}">${t.label}</i>`).join('')}
      </div>
    </div>`;

  const tilesHtml = tiles
    .map((t) => `<div class="tv-pa-tile ${t.kind}">${t.label}</div>`)
    .join('');

  // 4. 左下：ミニ球場カード（守備シフト6種表示）
  const shiftText = DEFENSE_SHIFT_LABELS[shownShift(m)] || '通常シフト';
  // 5. 右下に出す、いま効いている指示
  const pills: [cls: string, text: string][] = [];
  if (timeCalled) pills.push(['auto', '⏱️ この球のあと、タイム']);
  for (const [team, effect] of [[battingTeam, '打力'], [pitchingTeam, '投球']] as const) {
    const now = messengerTarget(m, team);
    if (now) pills.push(['msg', `📣 伝令：${esc(now.name.family)}の${effect}アップ`]);
  }
  if (isMyAttack(live) && m.offenseTactic !== 'NORMAL') pills.push(['', `指示中: ${OFFENSE_TACTIC_LABELS[m.offenseTactic]}`]);
  if (isMyAttack(live) && m.bases.b3 && m.thirdRunner !== 'NORMAL') pills.push(['', `三塁走者: ${THIRD_ORDERS.find(([v]) => v === m.thirdRunner)![1]}`]);
  if (!isMyAttack(live) && m.defenseAlert) pills.push(['alert', '🚨 盗塁警戒中']);

  // 6. 打球データ
  const trackingOverlayHtml = `<div class="trk-stats-card ${isTrackingVisible ? 'visible' : ''} ${isHomerunCard ? 'hr' : ''}">${trackingRows(trackingData)}</div>`;

  return `
  <div class="koshien-match-screen ${inPlayView && isAnimating ? 'in-play' : ''}">
    <!-- 3D Stadium Canvas Host (画面クリックまたはSpaceで、間隔を待たずに投球) -->
    <div id="match-canvas-host" class="match-canvas-host" data-act="step-pitch"></div>
    ${changeSceneHtml()}

    <!-- 1. Top Scoreboard (koshien_pitch_complete.jpg の完全再現) -->
    <header class="tv-scoreboard">
      <div class="sb-inning">
        <span class="ord">${m.inning}回</span>
        <div class="sb-inning-divider"></div>
        <span class="lbl half-badge ${m.isBottom ? 'bottom' : 'top'}">${m.isBottom ? '▼ 裏' : '▲ 表'}</span>
      </div>

      <div class="sb-team visitor ${!m.isBottom ? 'attacking' : ''}">
        <div class="sb-kanji${markA.length > 2 ? ' long' : ''}" style="background:${plateA.bg};color:${plateA.ink}">${esc(markA)}</div>
        <div class="sb-score">${m.scoreA}</div>
      </div>

      <div class="sb-team home ${m.isBottom ? 'attacking' : ''}">
        <div class="sb-kanji${markB.length > 2 ? ' long' : ''}" style="background:${plateB.bg};color:${plateB.ink}">${esc(markB)}</div>
        <div class="sb-score">${m.scoreB}</div>
      </div>

      ${bsoAndRunnersHtml}
    </header>

    <!-- 2. Left Pitcher Card (ERA, Pitches, STAMINAバー) -->
    <aside class="tv-pitcher-card">
      <div class="tv-avatar-frame">${faceImg(pitcher, tvPitcherLook(pitchingTeam, m.isBottom ? kanjiA : kanjiB))}</div>
      <div class="tv-pitcher-stats"><span class="tv-tag">${isPractice() ? '' : `<b>#${jerseyOf(pitchingTeam, pitcher) ?? '−'}</b>`}投手</span><b class="tv-nm">${nameHtml(pitcher)}</b>
        <div class="row"><span class="k">防御率</span><b class="v">${eraFormatted}</b></div>
        <div class="row"><span class="k">球数</span><b class="v">${pitcherState.pitches}</b></div>
      </div>
      <div class="tv-stamina-container">
        <span class="stamina-lbl">体力</span>
        <div class="stamina-track">
          <div class="stamina-gradient-fill"></div>
          <div class="stamina-mask" style="width:${(1 - stamRatio) * 100}%"></div>
        </div>
      </div>
    </aside>

    <!-- 3. Bottom-Left Mini Field Diamond Card (守備シフト表示：上段1箇所のみ) -->
    <aside class="tv-field-card">
      <div class="tf-head">${shiftText}</div>
      <div class="tf-diamond-wrap">${renderMiniDiamondSvg(shownShift(m), m.bases)}</div>
    </aside>

    <!-- 4. Right Batter Card (AVG, HR, 4つの結果タイル) -->
    <aside class="tv-batter-card">
      <div class="tv-avatar-frame">${faceImg(batter, tvBatterLook(battingTeam, m.isBottom ? kanjiB : kanjiA))}</div>
      <div class="tv-batter-stats"><span class="tv-tag"><span class="ord">${orderNo}番</span>${isPractice() ? '' : `<b>#${jerseyOf(battingTeam, batter) ?? '−'}</b>`}${POS_JA[batterPos] ?? ''}</span><b class="tv-nm">${nameHtml(batter)}</b>
        <div class="row"><span class="k">打率</span><b class="v">${avgFormatted}</b></div>
        <div class="row"><span class="k">本塁打</span><b class="v">${hrFormatted}</b></div>
      </div>
      <div class="tv-pa-tiles-row">${tilesHtml}</div>
    </aside>

    ${batterCaptionHtml}

    <!-- 4.5. テレビ中継演出：コールアウトバナー ＆ スピードガンHUD -->
    <div id="tv-call-banner" class="tv-call-banner hidden"></div>
    ${gameSetHtml()}
    ${
      currentRadarPitch
        ? `<div id="tv-speed-gun" class="tv-speed-gun visible">
             <div class="sg-label">球速</div>
             <div class="sg-val">${currentRadarPitch.speed}<span class="sg-unit">km/h</span></div>
             <div class="sg-type">${currentRadarPitch.pitchName}</div>
           </div>`
        : `<div id="tv-speed-gun" class="tv-speed-gun hidden"></div>`
    }

    <!-- 5. 打球データ -->
    ${trackingOverlayHtml}

    <!-- 6. Bottom Right: ライブ走塁ダイアモンド + 次の投球までの時計 + [ ⭕ 作戦 ] & [ ⏱️ タイム ] -->
    <div class="tv-bottom-right-wrap">
      <div class="tv-sign-pills">${pills.map(([cls, text]) => `<div class="tv-active-sign-pill ${cls}">${text}</div>`).join('')}</div>
      ${renderLiveRunnerCardHtml(m.bases)}
      <div class="tv-pitch-clock" aria-hidden="true"><i id="tv-pitch-clock"></i></div>
      <div class="tv-actions-row">
        ${video ? videoButtonsHtml(live) : `${endMatchHtml()}
        <button class="tv-tactics-btn" data-act="toggle-tactics-drawer">
          <svg width="22" height="22" viewBox="0 0 24 24" style="flex-shrink:0">
            <circle cx="12" cy="12" r="10.5" fill="#1e293b" stroke="#64748b" stroke-width="1.2"/>
            <circle cx="12" cy="12" r="6.2" fill="none" stroke="#ef4444" stroke-width="2.2"/>
          </svg>
          <span class="btn-text">作戦</span>
        </button>
        <button class="tv-pitch-action-btn ${timeCalled ? 'called' : ''}" data-act="call-time" title="試合を止めて、選手交代やシステムの画面を開く">
          <span class="btn-icon">⏱️</span>
          <span class="btn-text">タイム</span>
        </button>`}
      </div>
    </div>

    <!-- 7. 開発用のパネル。ボタンは置かず、確認用のURL（/?debug=panel）だけから開く -->
    <div id="plan-b-form-panel" class="dev-modal-overlay" style="display:${isFormEditorOpen ? 'flex' : 'none'};">
      <div class="dev-modal-card">
        <div class="dev-modal-header">
          <b style="font-size:13px;display:flex;align-items:center;gap:6px">
            🛠️ 開発用コントロール ＆ バランス検証
          </b>
          <button class="dev-modal-close-btn" data-act="toggle-form-editor">✕ 閉じる</button>
        </div>

        <!-- タブ切り替えバー -->
        <div style="display:grid;grid-template-columns:1fr 1fr 0.95fr 1.05fr 0.85fr;gap:3px;background:rgba(30,41,59,0.8);padding:3px;border-radius:6px;border:1px solid #334155">
          <button data-act="set-dev-tab" data-tab="SIMULATION" style="padding:6px 2px;font-size:10px;font-weight:800;border-radius:4px;border:1px solid ${devModalActiveTab === 'SIMULATION' ? '#38bdf8' : 'transparent'};background:${devModalActiveTab === 'SIMULATION' ? '#0369a1' : 'transparent'};color:${devModalActiveTab === 'SIMULATION' ? '#fff' : '#94a3b8'};cursor:pointer">
            ⚾ 投手検証
          </button>
          <button data-act="set-dev-tab" data-tab="FORM_EDITOR" style="padding:6px 2px;font-size:10px;font-weight:800;border-radius:4px;border:1px solid ${devModalActiveTab === 'FORM_EDITOR' ? '#38bdf8' : 'transparent'};background:${devModalActiveTab === 'FORM_EDITOR' ? '#0369a1' : 'transparent'};color:${devModalActiveTab === 'FORM_EDITOR' ? '#fff' : '#94a3b8'};cursor:pointer">
            🕺 フォーム
          </button>
          <button data-act="set-dev-tab" data-tab="BATTER_EDITOR" style="padding:6px 2px;font-size:10px;font-weight:800;border-radius:4px;border:1px solid ${devModalActiveTab === 'BATTER_EDITOR' ? '#38bdf8' : 'transparent'};background:${devModalActiveTab === 'BATTER_EDITOR' ? '#0369a1' : 'transparent'};color:${devModalActiveTab === 'BATTER_EDITOR' ? '#fff' : '#94a3b8'};cursor:pointer">
            💥 打者デモ
          </button>
          <button data-act="set-dev-tab" data-tab="PHYSICS_LAB" style="padding:6px 2px;font-size:10px;font-weight:800;border-radius:4px;border:1px solid ${devModalActiveTab === 'PHYSICS_LAB' ? '#38bdf8' : 'transparent'};background:${devModalActiveTab === 'PHYSICS_LAB' ? '#0369a1' : 'transparent'};color:${devModalActiveTab === 'PHYSICS_LAB' ? '#fff' : '#94a3b8'};cursor:pointer">
            🧤 守備・打球
          </button>
          <button data-act="set-dev-tab" data-tab="EFFECTS_TEST" style="padding:6px 2px;font-size:10px;font-weight:800;border-radius:4px;border:1px solid ${devModalActiveTab === 'EFFECTS_TEST' ? '#38bdf8' : 'transparent'};background:${devModalActiveTab === 'EFFECTS_TEST' ? '#0369a1' : 'transparent'};color:${devModalActiveTab === 'EFFECTS_TEST' ? '#fff' : '#94a3b8'};cursor:pointer">
            ✨ 演出
          </button>
        </div>

        <button class="dev-stadium-viewer-btn" data-act="open-stadium-viewer">🏟️ 球場を見る（全球場を選んで見て回る）</button>

        <!-- 投球モーション緩急（生体力学リアル化）切替トグル（安全弁） -->
        <div style="background:${isRealisticPitchEasingActive ? 'rgba(16,185,129,0.12)' : 'rgba(148,163,184,0.12)'};border:1.5px solid ${isRealisticPitchEasingActive ? '#10b981' : '#64748b'};padding:6px 10px;border-radius:6px;display:flex;align-items:center;justify-content:space-between">
          <div style="display:flex;flex-direction:column">
            <span style="font-size:10.5px;font-weight:800;color:${isRealisticPitchEasingActive ? '#6ee7b7' : '#cbd5e1'}">
              🎬 投球緩急: ${isRealisticPitchEasingActive ? '生体力学リアル緩急 (タメ・加速)' : '従来の等速直線 (旧仕様)'}
            </span>
            <span style="font-size:8.5px;color:#94a3b8">
              ${isRealisticPitchEasingActive ? '足上げ静止タメ ➜ 重力加速 ➜ 腕のしなり ➜ 爆発的リリース急加速' : '滑らかな等速補間。NG時はいつでもこのボタンで復元できます'}
            </span>
          </div>
          <button data-act="toggle-pitch-easing" style="padding:4px 9px;border-radius:5px;font-size:10px;font-weight:800;border:1px solid ${isRealisticPitchEasingActive ? '#10b981' : '#94a3b8'};background:${isRealisticPitchEasingActive ? '#059669' : '#334155'};color:#fff;cursor:pointer;white-space:nowrap">
            ${isRealisticPitchEasingActive ? '✓ リアル有効中 (旧仕様に戻す)' : '🔄 旧仕様有効中 (リアルに切替)'}
          </button>
        </div>

        ${devModalActiveTab === 'SIMULATION' ? `
          <!-- チート機能インジケーター -->
          <div style="background:rgba(234,179,8,0.12);border:1px solid rgba(234,179,8,0.4);padding:4px 8px;border-radius:5px;font-size:9.5px;color:#fef08a;font-weight:700;display:flex;align-items:center;gap:4px">
            ⚡ 投球画面のマウンド登板中投手にも即時反映中（開発チート機能）
          </div>

          <!-- 1. 最高球速バッジ ＆ 相手打線情報 -->
          <div style="background:linear-gradient(135deg, #1e3a8a, #0f172a);border:1.5px solid #38bdf8;padding:8px 12px;border-radius:8px;display:flex;align-items:center;justify-content:space-between">
            <div>
              <div style="font-size:9.5px;color:#93c5fd;font-weight:700">最高球速 (肩の強さ × 投球フォーム)</div>
              <div style="font-size:22px;font-weight:900;color:#fef08a;line-height:1.2">
                ${Math.round(pitchVelocity(devPitcherParams.arm, devPitcherParams.form))} <span style="font-size:12px;color:#cbd5e1">km/h</span>
              </div>
            </div>
            <div style="text-align:right">
              <div style="font-size:9.5px;color:#94a3b8">対戦相手 (9イニング・27アウト)</div>
              <div style="font-size:12px;font-weight:800;color:#38bdf8">平均高校（ALL 50 / C相当）</div>
            </div>
          </div>

          <!-- 2. ワンクリック・プリセット -->
          <div>
            <div style="font-size:10px;color:#cbd5e1;font-weight:700;margin-bottom:3px">ワンクリック・プリセット:</div>
            <div style="display:grid;grid-template-columns:repeat(4, 1fr);gap:3px">
              <button data-act="apply-pitcher-preset" data-preset="BALANCED" style="padding:5px 2px;font-size:10px;font-weight:700;border-radius:4px;border:1px solid #475569;background:#1e293b;color:#e2e8f0;cursor:pointer">標準 (125k)</button>
              <button data-act="apply-pitcher-preset" data-preset="ACE" style="padding:5px 2px;font-size:10px;font-weight:700;border-radius:4px;border:1px solid #38bdf8;background:#0c4a6e;color:#7dd3fc;cursor:pointer">エース (150k)</button>
              <button data-act="apply-pitcher-preset" data-preset="WILD" style="padding:5px 2px;font-size:10px;font-weight:700;border-radius:4px;border:1px solid #ef4444;background:#450a0a;color:#fca5a5;cursor:pointer">豪腕 (160k/荒)</button>
              <button data-act="apply-pitcher-preset" data-preset="CRAFTY" style="padding:5px 2px;font-size:10px;font-weight:700;border-radius:4px;border:1px solid #10b981;background:#064e3b;color:#a7f3d0;cursor:pointer">技巧派 (119k/針)</button>
            </div>
          </div>

          <!-- 3. 能力スライダー群（0〜100、ランク表示） -->
          <div style="background:rgba(30,41,59,0.85);padding:6px 10px;border-radius:6px;border:1px solid #334155;display:flex;flex-direction:column;gap:3px">
            <div style="display:grid;grid-template-columns:110px 1fr 50px;align-items:center;gap:6px;font-size:10px">
              <span>肩の強さ (球速原資):</span>
              <input type="range" min="0" max="100" value="${devPitcherParams.arm}" data-act="pitcher-param-slider" data-param="arm" style="accent-color:#38bdf8;cursor:pointer" />
              <span style="text-align:right;font-weight:800;color:#fbbf24">${devPitcherParams.arm} (${abilityRank(devPitcherParams.arm)})</span>
            </div>
            <div style="display:grid;grid-template-columns:110px 1fr 50px;align-items:center;gap:6px;font-size:10px">
              <span>投球フォーム (力伝達):</span>
              <input type="range" min="0" max="100" value="${devPitcherParams.form}" data-act="pitcher-param-slider" data-param="form" style="accent-color:#38bdf8;cursor:pointer" />
              <span style="text-align:right;font-weight:800;color:#fbbf24">${devPitcherParams.form} (${abilityRank(devPitcherParams.form)})</span>
            </div>
            <div style="display:grid;grid-template-columns:110px 1fr 50px;align-items:center;gap:6px;font-size:10px">
              <span>コントロール (制球):</span>
              <input type="range" min="0" max="100" value="${devPitcherParams.control}" data-act="pitcher-param-slider" data-param="control" style="accent-color:#38bdf8;cursor:pointer" />
              <span style="text-align:right;font-weight:800;color:#fbbf24">${devPitcherParams.control} (${abilityRank(devPitcherParams.control)})</span>
            </div>
            <div style="display:grid;grid-template-columns:110px 1fr 50px;align-items:center;gap:6px;font-size:10px">
              <span>変化球キレ (空振率):</span>
              <input type="range" min="0" max="100" value="${devPitcherParams.breaking}" data-act="pitcher-param-slider" data-param="breaking" style="accent-color:#38bdf8;cursor:pointer" />
              <span style="text-align:right;font-weight:800;color:#fbbf24">${devPitcherParams.breaking} (${abilityRank(devPitcherParams.breaking)})</span>
            </div>
            <div style="display:grid;grid-template-columns:110px 1fr 50px;align-items:center;gap:6px;font-size:10px">
              <span>スタミナ (バテ耐性):</span>
              <input type="range" min="0" max="100" value="${devPitcherParams.stamina}" data-act="pitcher-param-slider" data-param="stamina" style="accent-color:#38bdf8;cursor:pointer" />
              <span style="text-align:right;font-weight:800;color:#fbbf24">${devPitcherParams.stamina} (${abilityRank(devPitcherParams.stamina)})</span>
            </div>
            <div style="display:grid;grid-template-columns:110px 1fr 50px;align-items:center;gap:6px;font-size:10px">
              <span>度胸 (ピンチ耐性):</span>
              <input type="range" min="0" max="100" value="${devPitcherParams.guts}" data-act="pitcher-param-slider" data-param="guts" style="accent-color:#38bdf8;cursor:pointer" />
              <span style="text-align:right;font-weight:800;color:#fbbf24">${devPitcherParams.guts} (${abilityRank(devPitcherParams.guts)})</span>
            </div>
            <div style="display:grid;grid-template-columns:110px 1fr 50px;align-items:center;gap:6px;font-size:10px">
              <span>調子 (-5〜+5):</span>
              <input type="range" min="-5" max="5" value="${devPitcherParams.condition}" data-act="pitcher-param-slider" data-param="condition" style="accent-color:#ec4899;cursor:pointer" />
              <span style="text-align:right;font-weight:800;color:${devPitcherParams.condition > 0 ? '#f43f5e' : devPitcherParams.condition < 0 ? '#38bdf8' : '#e2e8f0'}">
                ${devPitcherParams.condition > 0 ? `+${devPitcherParams.condition}` : devPitcherParams.condition}
              </span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:2px;font-size:10px">
              <span>利き腕:</span>
              <button data-act="toggle-dev-pitcher-throws" style="padding:2px 10px;border-radius:4px;border:1px solid #f59e0b;background:#78350f;color:#fde68a;font-weight:800;cursor:pointer">
                ${devPitcherParams.throws === 'R' ? '右投げ (R)' : '左投げ (L)'}
              </button>
            </div>
          </div>

          <!-- 4. シミュレーションボタン -->
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
            <button data-act="run-9inn-simulation" style="background:linear-gradient(135deg, #0284c7, #0369a1);border:1px solid #38bdf8;color:#fff;padding:8px 4px;border-radius:6px;font-weight:900;font-size:11.5px;cursor:pointer;box-shadow:0 2px 8px rgba(2,132,199,0.3)">
              ▶ 9回シミュレート (1試合)
            </button>
            <button data-act="run-10match-simulation" style="background:linear-gradient(135deg, #059669, #047857);border:1px solid #34d399;color:#fff;padding:8px 4px;border-radius:6px;font-weight:900;font-size:11.5px;cursor:pointer;box-shadow:0 2px 8px rgba(5,150,105,0.3)">
              🔁 10試合平均で検証 (9回)
            </button>
          </div>

          <!-- 5. シミュレーション結果カード -->
          ${devSimResult ? `
          <div style="background:rgba(15,23,42,0.95);border:1.5px solid #eab308;border-radius:8px;padding:8px 10px;box-shadow:0 0 16px rgba(234,179,8,0.25)">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #334155;padding-bottom:4px;margin-bottom:6px">
              <span style="font-weight:900;color:#fef08a;font-size:11.5px">
                📊 ${devSimResult.innings}回（${devSimResult.innings * 3}アウト）結果 [ ${devSimResult.matches === 1 ? '1試合' : `${devSimResult.matches}試合の平均`} ]
              </span>
              <span style="font-size:10.5px;color:#94a3b8">最高: ${devSimResult.maxSpeedKmh}km/h</span>
            </div>
            <!-- 上段：投球テンポ・制球率・被打率・失点 -->
            <div style="display:grid;grid-template-columns:repeat(4, 1fr);gap:4px;text-align:center;margin-bottom:4px">
              <div style="background:#1e293b;padding:4px 2px;border-radius:4px">
                <div style="font-size:8.5px;color:#94a3b8">総投球数</div>
                <div style="font-size:13px;font-weight:900;color:#f8fafc">${devSimResult.pitches} <span style="font-size:8.5px;color:#94a3b8">(${devSimResult.pitchesPerInning}/回)</span></div>
              </div>
              <div style="background:#1e293b;padding:4px 2px;border-radius:4px">
                <div style="font-size:8.5px;color:#94a3b8">ストライク率</div>
                <div style="font-size:13px;font-weight:900;color:#38bdf8">${devSimResult.strikeRate}%</div>
              </div>
              <div style="background:#1e293b;padding:4px 2px;border-radius:4px">
                <div style="font-size:8.5px;color:#94a3b8">被安打 (単/二/三/本)</div>
                <div style="font-size:12px;font-weight:900;color:#facc15">
                  ${devSimResult.hits}本 <span style="font-size:8.5px;color:#94a3b8">(${devSimResult.singles}/${devSimResult.doubles}/${devSimResult.triples}/${devSimResult.homeRuns})</span>
                </div>
              </div>
              <div style="background:#1e293b;padding:4px 2px;border-radius:4px">
                <div style="font-size:8.5px;color:#94a3b8">失点 (防御率)</div>
                <div style="font-size:13px;font-weight:900;color:#ef4444">${devSimResult.runs}点 <span style="font-size:8.5px;color:#fca5a5">(ERA ${devSimResult.era})</span></div>
              </div>
            </div>
            <!-- 下段：奪三振（K9）・与四球・与死球 -->
            <div style="display:grid;grid-template-columns:1.3fr 1fr 1fr;gap:4px;text-align:center">
              <div style="background:#0f3a2c;border:1px solid #059669;padding:5px 4px;border-radius:4px">
                <div style="font-size:9px;color:#6ee7b7;font-weight:700">奪三振 (K / 奪三振率)</div>
                <div style="font-size:14px;font-weight:900;color:#34d399">
                  ${devSimResult.strikeouts}個 <span style="font-size:10px;color:#a7f3d0">(K/9: ${devSimResult.k9})</span>
                </div>
              </div>
              <div style="background:#281b3d;border:1px solid #7c3aed;padding:5px 4px;border-radius:4px">
                <div style="font-size:9px;color:#c4b5fd;font-weight:700">与四球 (BB)</div>
                <div style="font-size:14px;font-weight:900;color:#c084fc">${devSimResult.walks}個</div>
              </div>
              <div style="background:#3b131e;border:1px solid #e11d48;padding:5px 4px;border-radius:4px">
                <div style="font-size:9px;color:#fda4af;font-weight:700">与死球 (HBP)</div>
                <div style="font-size:14px;font-weight:900;color:#fb7185">${devSimResult.deadBalls}個</div>
              </div>
            </div>
          </div>
          ` : `
          <div style="background:rgba(15,23,42,0.6);border:1px dashed #475569;border-radius:8px;padding:12px;text-align:center;color:#94a3b8;font-size:10.5px">
            💡 上のボタンを押すと、画面描画を省いて9回（27アウト）の投球を高速計算し、奪三振・四死球・被安打・失点等の結果を表示します。
          </div>
          `}
        ` : devModalActiveTab === 'FORM_EDITOR' ? `
          <!-- 【タブ2】投球フォームエディタ -->
          <!-- ① フォーム種別切替（実写連続写真4種＋高低2種完全準拠） -->
          <div>
            ${import.meta.env.DEV ? '<a href="/form-check.html#pitching" target="_blank" style="display:block;margin-bottom:6px;padding:12px;border-radius:6px;background:#38bdf8;color:#111827;font-size:14px;font-weight:700;text-align:center;text-decoration:none">投球・打撃・走塁の確認画面を開く</a>' : ''}
            ${import.meta.env.DEV ? '<a href="/pitch-form-editor.html" target="_blank" style="display:block;margin-bottom:6px;padding:12px;border-radius:6px;background:#f59e0b;color:#111827;font-size:14px;font-weight:700;text-align:center;text-decoration:none">コマごとに関節を直す画面を開く</a>' : ''}
            <div style="color:#cbd5e1;font-weight:700;margin-bottom:3px">① 投球フォーム切替 (連続写真トレース):</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:3px">
              <button class="pb-form-btn" data-act="pb-set-form" data-form="OVERHAND_HIGH" style="padding:4px 5px;border-radius:5px;border:1px solid ${demoForm === 'OVERHAND_HIGH' ? '#f59e0b' : '#475569'};background:${demoForm === 'OVERHAND_HIGH' ? '#1e40af' : '#1e293b'};color:#fff;cursor:pointer;font-size:10.5px;font-weight:700">オーバースロー(高・今井)</button>
              <button class="pb-form-btn" data-act="pb-set-form" data-form="OVERHAND_LOW" style="padding:4px 5px;border-radius:5px;border:1px solid ${demoForm === 'OVERHAND_LOW' ? '#f59e0b' : '#475569'};background:${demoForm === 'OVERHAND_LOW' ? '#1e40af' : '#1e293b'};color:#fff;cursor:pointer;font-size:10.5px;font-weight:700">オーバースロー(低・すり足)</button>
              <button class="pb-form-btn" data-act="pb-set-form" data-form="THREE_QUARTERS" style="padding:4px 5px;border-radius:5px;border:1px solid ${demoForm === 'THREE_QUARTERS' ? '#f59e0b' : '#475569'};background:${demoForm === 'THREE_QUARTERS' ? '#1e40af' : '#1e293b'};color:#fff;cursor:pointer;font-size:10.5px;font-weight:700">スリークォーター(大勢型)</button>
              <button class="pb-form-btn" data-act="pb-set-form" data-form="SIDEARM" style="padding:4px 5px;border-radius:5px;border:1px solid ${demoForm === 'SIDEARM' ? '#f59e0b' : '#475569'};background:${demoForm === 'SIDEARM' ? '#1e40af' : '#1e293b'};color:#fff;cursor:pointer;font-size:10.5px;font-weight:700">サイドスロー(高校#1型)</button>
              <button class="pb-form-btn" data-act="pb-set-form" data-form="SUBMARINE" style="grid-column:span 2;padding:4px 5px;border-radius:5px;border:1px solid ${demoForm === 'SUBMARINE' ? '#f59e0b' : '#475569'};background:${demoForm === 'SUBMARINE' ? '#1e40af' : '#1e293b'};color:#fff;cursor:pointer;font-size:10.5px;font-weight:700">アンダースロー (背面腕天突き➜超低空すくい投げ)</button>
            </div>
          </div>

          <!-- ② カメラ視点 ＆ 利き腕切替 -->
          <div style="display:flex;gap:4px;align-items:center;justify-content:space-between">
            <div style="display:flex;gap:3px;flex:1">
              <button class="pb-cam-btn" data-act="pb-set-cam" data-cam="PITCH_VIEW" style="flex:1;padding:4px 3px;border-radius:5px;border:1px solid ${demoCameraMode === 'PITCH_VIEW' ? '#38bdf8' : '#475569'};background:${demoCameraMode === 'PITCH_VIEW' ? '#0369a1' : '#1e293b'};color:#fff;cursor:pointer;font-size:10px;font-weight:700">📹 センター背面</button>
              <button class="pb-cam-btn" data-act="pb-set-cam" data-cam="SIDE_3B_VIEW" style="flex:1;padding:4px 3px;border-radius:5px;border:1px solid ${demoCameraMode === 'SIDE_3B_VIEW' ? '#38bdf8' : '#475569'};background:${demoCameraMode === 'SIDE_3B_VIEW' ? '#0369a1' : '#1e293b'};color:#fff;cursor:pointer;font-size:10px;font-weight:700">📐 三塁側(真横)</button>
              <button class="pb-cam-btn" data-act="pb-set-cam" data-cam="FRONT_SUB_VIEW" style="flex:1;padding:4px 3px;border-radius:5px;border:1px solid ${demoCameraMode === 'FRONT_SUB_VIEW' ? '#38bdf8' : '#475569'};background:${demoCameraMode === 'FRONT_SUB_VIEW' ? '#0369a1' : '#1e293b'};color:#fff;cursor:pointer;font-size:10px;font-weight:700">🎥 本塁斜め前</button>
            </div>
            <button id="pb-throws-btn" data-act="pb-toggle-throws" style="padding:4px 6px;border-radius:5px;border:1px solid #f59e0b;background:#78350f;color:#fde68a;cursor:pointer;font-size:10px;font-weight:800">${demoThrows === 'R' ? '右投 (右足軸)' : '左投 (左足軸)'}</button>
          </div>

          <!-- ③ 連続15コマ シークバー ＆ コマ送りボタン -->
          <div style="background:rgba(30,41,59,0.85);padding:5px 7px;border-radius:6px;border:1px solid #334155">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:2px">
              <span style="color:#93c5fd;font-weight:700">③ 連続フォーム確認 (0%〜100%):</span>
              <span id="pb-phase-label" style="color:#fbbf24;font-weight:800;font-size:10px">① セット構え (0%)</span>
            </div>
            <input id="pb-phase-slider" type="range" min="0" max="100" value="${Math.round(demoPhase * 100)}" style="width:100%;accent-color:#3b82f6;cursor:pointer" />
            <div style="display:grid;grid-template-columns:repeat(8,1fr);gap:2px;margin-top:3px">
              <button data-act="pb-step-phase" data-phase="0.00" style="padding:2.5px 1px;font-size:8.5px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">①構え</button>
              <button data-act="pb-step-phase" data-phase="0.08" style="padding:2.5px 1px;font-size:8.5px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">②重心</button>
              <button data-act="pb-step-phase" data-phase="0.16" style="padding:2.5px 1px;font-size:8.5px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">③足始</button>
              <button data-act="pb-step-phase" data-phase="0.24" style="padding:2.5px 1px;font-size:8.5px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">④足頂</button>
              <button data-act="pb-step-phase" data-phase="0.32" style="padding:2.5px 1px;font-size:8.5px;border-radius:4px;border:1px solid #38bdf8;background:#0c4a6e;color:#7dd3fc;cursor:pointer;font-weight:700" title="軸足プレート固定・ヒップファースト並進">⑤並初</button>
              <button data-act="pb-step-phase" data-phase="0.38" style="padding:2.5px 1px;font-size:8.5px;border-radius:4px;border:1px solid #38bdf8;background:#0c4a6e;color:#7dd3fc;cursor:pointer;font-weight:700" title="軸足プレート固定・並進沈み込み">⑥並沈</button>
              <button data-act="pb-step-phase" data-phase="0.45" style="padding:2.5px 1px;font-size:8.5px;border-radius:4px;border:1px solid #38bdf8;background:#0c4a6e;color:#7dd3fc;cursor:pointer;font-weight:700" title="軸足プレート固定・腕の割れ">⑦割れ</button>
              <button data-act="pb-step-phase" data-phase="0.52" style="padding:2.5px 1px;font-size:8.5px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">⑧着地</button>
            </div>
            <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px;margin-top:2.5px">
              <button data-act="pb-step-phase" data-phase="0.58" style="padding:2.5px 1px;font-size:8.5px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">⑨トップ</button>
              <button data-act="pb-step-phase" data-phase="0.63" style="padding:2.5px 1px;font-size:8.5px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">⑩外旋</button>
              <button data-act="pb-step-phase" data-phase="0.68" style="padding:2.5px 1px;font-size:8.5px;border-radius:4px;border:1px solid #f59e0b;background:#78350f;color:#fef08a;cursor:pointer;font-weight:800">⑪放球</button>
              <button data-act="pb-step-phase" data-phase="0.74" style="padding:2.5px 1px;font-size:8.5px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">⑫減速</button>
              <button data-act="pb-step-phase" data-phase="0.80" style="padding:2.5px 1px;font-size:8.5px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">⑬巻込</button>
              <button data-act="pb-step-phase" data-phase="0.88" style="padding:2.5px 1px;font-size:8.5px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">⑭フォロー</button>
              <button data-act="pb-step-phase" data-phase="1.00" style="padding:2.5px 1px;font-size:8.5px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">⑮守備</button>
            </div>
            <div style="display:flex;gap:4px;margin-top:4px">
              <button data-act="pb-play-motion" data-speed="0.35" style="flex:1;padding:4px 5px;border-radius:5px;border:1px solid #38bdf8;background:#0284c7;color:#fff;cursor:pointer;font-weight:800;font-size:10px">▶ スロー連続再生 (0.35x)</button>
              <button data-act="pb-play-motion" data-speed="1.0" style="flex:1;padding:4px 5px;border-radius:5px;border:1px solid #10b981;background:#059669;color:#fff;cursor:pointer;font-weight:800;font-size:10px">⚾ 通常投球再生 (1.0x)</button>
            </div>
          </div>

          <!-- ④ 3Dボーン フォームエディタ（フレーム別微調整スライダー） -->
          <div style="background:rgba(30,41,59,0.85);padding:5px 7px;border-radius:6px;border:1px solid #334155;display:flex;flex-direction:column;gap:3px">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span style="color:#a7f3d0;font-weight:700">④ 3Dボーン フォームエディタ (リアルタイム変形):</span>
              <button data-act="pb-reset-mods" style="padding:1px 6px;font-size:9.5px;border-radius:4px;border:1px solid #64748b;background:#334155;color:#f8fafc;cursor:pointer">リセット</button>
            </div>
            <div style="display:grid;grid-template-columns:104px 1fr 36px;align-items:center;gap:4px;font-size:10px">
              <span>足上げ高さ (②):</span>
              <input id="pb-mod-leg" type="range" min="20" max="150" value="${Math.round(demoModifiers.legLiftHeight * 100)}" style="accent-color:#10b981;cursor:pointer" />
              <span id="pb-mod-leg-val" style="text-align:right;color:#fbbf24">${Math.round(demoModifiers.legLiftHeight * 100)}%</span>
            </div>
            <div style="display:grid;grid-template-columns:104px 1fr 36px;align-items:center;gap:4px;font-size:10px">
              <span>軸足沈み込み (③):</span>
              <input id="pb-mod-sink" type="range" min="50" max="150" value="${Math.round(demoModifiers.pelvisSinkDepth * 100)}" style="accent-color:#10b981;cursor:pointer" />
              <span id="pb-mod-sink-val" style="text-align:right;color:#fbbf24">${Math.round(demoModifiers.pelvisSinkDepth * 100)}%</span>
            </div>
            <div style="display:grid;grid-template-columns:104px 1fr 36px;align-items:center;gap:4px;font-size:10px">
              <span>腕の角度補正 (⑧):</span>
              <input id="pb-mod-arm" type="range" min="-35" max="35" value="${Math.round(demoModifiers.armSlotOffsetDeg)}" style="accent-color:#10b981;cursor:pointer" />
              <span id="pb-mod-arm-val" style="text-align:right;color:#fbbf24">${demoModifiers.armSlotOffsetDeg >= 0 ? '+' : ''}${Math.round(demoModifiers.armSlotOffsetDeg)}°</span>
            </div>
            <div style="display:grid;grid-template-columns:104px 1fr 36px;align-items:center;gap:4px;font-size:10px">
              <span>体幹傾き補正:</span>
              <input id="pb-mod-tilt" type="range" min="-25" max="25" value="${Math.round(demoModifiers.torsoTiltOffsetDeg)}" style="accent-color:#10b981;cursor:pointer" />
              <span id="pb-mod-tilt-val" style="text-align:right;color:#fbbf24">${demoModifiers.torsoTiltOffsetDeg >= 0 ? '+' : ''}${Math.round(demoModifiers.torsoTiltOffsetDeg)}°</span>
            </div>
          </div>

          <!-- ⑤ ユニフォーム ＆ 背番号 リアルタイム反映テスト -->
          <div style="background:rgba(30,41,59,0.85);padding:5px 7px;border-radius:6px;border:1px solid #334155;display:flex;flex-direction:column;gap:4px">
            <div style="color:#f9a8d4;font-weight:700">⑤ ユニフォーム＆背番号 リアルタイム変更実証:</div>
            <div style="display:flex;gap:3px;align-items:center">
              <span style="font-size:10px;color:#cbd5e1;width:44px">背番号:</span>
              <button class="pb-num-btn" data-act="pb-set-jersey" data-num="1" style="flex:1;padding:2px 4px;border-radius:4px;border:1px solid ${demoJerseyNumber === 1 ? '#f59e0b' : '#475569'};background:${demoJerseyNumber === 1 ? '#1e40af' : '#0f172a'};color:#fff;cursor:pointer;font-size:10px;font-weight:800">#1</button>
              <button class="pb-num-btn" data-act="pb-set-jersey" data-num="10" style="flex:1;padding:2px 4px;border-radius:4px;border:1px solid ${demoJerseyNumber === 10 ? '#f59e0b' : '#475569'};background:${demoJerseyNumber === 10 ? '#1e40af' : '#0f172a'};color:#fff;cursor:pointer;font-size:10px;font-weight:800">#10</button>
              <button class="pb-num-btn" data-act="pb-set-jersey" data-num="11" style="flex:1;padding:2px 4px;border-radius:4px;border:1px solid ${demoJerseyNumber === 11 ? '#f59e0b' : '#475569'};background:${demoJerseyNumber === 11 ? '#1e40af' : '#0f172a'};color:#fff;cursor:pointer;font-size:10px;font-weight:800">#11</button>
              <button class="pb-num-btn" data-act="pb-set-jersey" data-num="18" style="flex:1;padding:2px 4px;border-radius:4px;border:1px solid ${demoJerseyNumber === 18 ? '#f59e0b' : '#475569'};background:${demoJerseyNumber === 18 ? '#1e40af' : '#0f172a'};color:#fff;cursor:pointer;font-size:10px;font-weight:800">#18</button>
            </div>
            <div style="display:flex;gap:3px;align-items:center">
              <span style="font-size:10px;color:#cbd5e1;width:44px">柄3種:</span>
              <button class="pb-pat-btn" data-act="pb-set-pattern" data-pat="NORMAL" style="flex:1;padding:2px 4px;border-radius:4px;border:1px solid ${demoUniformPattern === 'NORMAL' ? '#f59e0b' : '#475569'};background:${demoUniformPattern === 'NORMAL' ? '#1e40af' : '#0f172a'};color:#fff;cursor:pointer;font-size:10px">無地</button>
              <button class="pb-pat-btn" data-act="pb-set-pattern" data-pat="PINSTRIPE" style="flex:1;padding:2px 4px;border-radius:4px;border:1px solid ${demoUniformPattern === 'PINSTRIPE' ? '#f59e0b' : '#475569'};background:${demoUniformPattern === 'PINSTRIPE' ? '#1e40af' : '#0f172a'};color:#fff;cursor:pointer;font-size:10px">縦じま</button>
              <button class="pb-pat-btn" data-act="pb-set-pattern" data-pat="ACCENT_LINE" style="flex:1;padding:2px 4px;border-radius:4px;border:1px solid ${demoUniformPattern === 'ACCENT_LINE' ? '#f59e0b' : '#475569'};background:${demoUniformPattern === 'ACCENT_LINE' ? '#1e40af' : '#0f172a'};color:#fff;cursor:pointer;font-size:10px">中央ライン</button>
            </div>
            <div style="display:flex;gap:3px;align-items:center">
              <span style="font-size:10px;color:#cbd5e1;width:44px">配色:</span>
              <button class="pb-col-btn" data-act="pb-set-color" data-col="SEIUN" style="flex:1;padding:2px 3px;border-radius:4px;border:1px solid ${demoColorPreset === 'SEIUN' ? '#f59e0b' : '#475569'};background:#1e3a8a;color:#fff;cursor:pointer;font-size:9.5px">白×濃紺</button>
              <button class="pb-col-btn" data-act="pb-set-color" data-col="CRIMSON" style="flex:1;padding:2px 3px;border-radius:4px;border:1px solid ${demoColorPreset === 'CRIMSON' ? '#f59e0b' : '#475569'};background:#881337;color:#fff;cursor:pointer;font-size:9.5px">生成×臙脂</button>
              <button class="pb-col-btn" data-act="pb-set-color" data-col="SKY" style="flex:1;padding:2px 3px;border-radius:4px;border:1px solid ${demoColorPreset === 'SKY' ? '#f59e0b' : '#475569'};background:#0284c7;color:#fff;cursor:pointer;font-size:9.5px">水色×紺</button>
              <button class="pb-col-btn" data-act="pb-set-color" data-col="GOLD" style="flex:1;padding:2px 3px;border-radius:4px;border:1px solid ${demoColorPreset === 'GOLD' ? '#f59e0b' : '#475569'};background:#111827;color:#fde047;cursor:pointer;font-size:9.5px">白×黒金</button>
            </div>
            <button id="pb-mask-btn" data-act="pb-toggle-mask" style="margin-top:2px;padding:4px 6px;border-radius:5px;border:1px solid ${demoColorMaskMode ? '#ec4899' : '#64748b'};background:${demoColorMaskMode ? '#831843' : '#0f172a'};color:#fdf2f8;cursor:pointer;font-size:10px;font-weight:800">
              🎨 部位別カラーIDマスク表示: ${demoColorMaskMode ? 'ON' : 'OFF'}
            </button>
          </div>
        ` : devModalActiveTab === 'BATTER_EDITOR' ? `
          <!-- 【タブ：BATTER_EDITOR】打者スイングアニメーション＆フォーム検証デモ -->
          <div style="background:rgba(30,41,59,0.85);padding:8px 10px;border-radius:6px;border:1.5px solid #38bdf8;box-shadow:0 0 12px rgba(56,189,248,0.25)">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
              <span style="font-size:11px;font-weight:900;color:#38bdf8">💥 バッター スイングアニメーション検証デモ</span>
              <span style="font-size:9px;background:#0369a1;color:#fff;padding:1px 6px;border-radius:4px;font-weight:700">96-Frame Rig</span>
            </div>

            <!-- 1. 打者専用カメラアングル切り替え -->
            <div style="background:rgba(15,23,42,0.6);border:1px solid #334155;border-radius:6px;padding:6px 8px;margin-bottom:6px">
              <div style="font-size:9.5px;color:#cbd5e1;font-weight:700;margin-bottom:4px">🎥 カメラ視点:</div>
              <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px">
                <button data-act="bb-set-cam" data-cam="BATTER_FOCUS_VIEW" style="padding:4px 2px;font-size:9.5px;font-weight:800;border-radius:4px;border:1px solid #38bdf8;background:#0369a1;color:#fff;cursor:pointer" title="打者の表情・ヘルメット・前髪・バットを間近で観察">🔍 打者正面</button>
                <button data-act="bb-set-cam" data-cam="BATTER_SIDE_VIEW" style="padding:4px 2px;font-size:9.5px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#cbd5e1;cursor:pointer" title="バットのインサイドアウト軌道・インパクトを横から観察">📐 側面真横</button>
                <button data-act="bb-set-cam" data-cam="FRONT_SUB_VIEW" style="padding:4px 2px;font-size:9.5px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#cbd5e1;cursor:pointer" title="捕手・審判目線から観察">👀 捕手目線</button>
                <button data-act="bb-set-cam" data-cam="PITCH_VIEW" style="padding:4px 2px;font-size:9.5px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#cbd5e1;cursor:pointer" title="TV中継センター全体カメラ">🏟️ センター</button>
              </div>
            </div>

            <!-- 2. 左右打席切り替え -->
            <div style="display:flex;align-items:center;justify-content:space-between;background:rgba(15,23,42,0.6);border:1px solid #334155;border-radius:6px;padding:6px 8px;margin-bottom:6px">
              <span style="font-size:10px;font-weight:800;color:#cbd5e1">打席（利き腕）:</span>
              <div style="display:flex;gap:4px">
                <button data-act="bb-set-hands" data-hands="R" style="padding:3px 10px;font-size:10px;font-weight:800;border-radius:4px;border:1px solid ${batterDemoHandedness === 'R' ? '#f59e0b' : '#475569'};background:${batterDemoHandedness === 'R' ? '#78350f' : '#0f172a'};color:${batterDemoHandedness === 'R' ? '#fef08a' : '#cbd5e1'};cursor:pointer">
                  右打者 (RHB)
                </button>
                <button data-act="bb-set-hands" data-hands="L" style="padding:3px 10px;font-size:10px;font-weight:800;border-radius:4px;border:1px solid ${batterDemoHandedness === 'L' ? '#f59e0b' : '#475569'};background:${batterDemoHandedness === 'L' ? '#78350f' : '#0f172a'};color:${batterDemoHandedness === 'L' ? '#fef08a' : '#cbd5e1'};cursor:pointer">
                  左打者 (LHB)
                </button>
              </div>
            </div>

            <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:rgba(15,23,42,0.6);border:1px solid #334155;border-radius:6px;padding:6px 8px;margin-bottom:6px;font-size:12px;font-weight:800;color:#cbd5e1">フォーム
              <select id="bb-form-select" style="flex:1;padding:6px;font-size:14px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#fff">${BATTING_FORMS.map((f) => `<option value="${f}" ${f === batterDemoForm ? 'selected' : ''}>${isSpecialBattingForm(f) ? '特殊：' : ''}${BATTING_FORM_NAMES[f]}</option>`).join('')}</select>
            </label>
            ${import.meta.env.DEV ? '<a href="/form-check.html#batting" target="_blank" style="display:block;margin-bottom:6px;padding:12px;border-radius:6px;background:#38bdf8;color:#111827;font-size:14px;font-weight:700;text-align:center;text-decoration:none">投球・打撃・走塁の確認画面を開く</a>' : ''}
            ${import.meta.env.DEV ? '<a href="/batting-form-editor.html" target="_blank" style="display:block;margin-bottom:6px;padding:12px;border-radius:6px;background:#f59e0b;color:#111827;font-size:14px;font-weight:700;text-align:center;text-decoration:none">コマごとに関節を直す画面を開く</a>' : ''}

            <!-- 3. 打撃主要フェーズ（コマ送り・8ステップ） -->
            <div style="background:rgba(15,23,42,0.6);border:1px solid #334155;border-radius:6px;padding:6px 8px;margin-bottom:6px">
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">
                <span style="font-size:9.5px;color:#cbd5e1;font-weight:700">🎬 打撃主要フェーズ:</span>
                <span id="bb-phase-label" style="font-size:9.5px;font-weight:800;color:#38bdf8">${batterStageLabel}</span>
              </div>
              <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:3px;margin-bottom:3px">
                <button data-act="bb-step-phase" data-phase="0.00" style="padding:3px 1px;font-size:9px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">① 構え</button>
                <button data-act="bb-step-phase" data-phase="0.25" style="padding:3px 1px;font-size:9px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">② タメ</button>
                <button data-act="bb-step-phase" data-phase="0.43" style="padding:3px 1px;font-size:9px;border-radius:4px;border:1px solid #38bdf8;background:#0c4a6e;color:#7dd3fc;cursor:pointer;font-weight:800">③ トップ</button>
                <button data-act="bb-step-phase" data-phase="0.55" style="padding:3px 1px;font-size:9px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">④ 踏み込み</button>
              </div>
              <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:3px">
                <button data-act="bb-step-phase" data-phase="0.72" style="padding:3px 1px;font-size:9px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">⑤ 加速</button>
                <button data-act="bb-step-phase" data-phase="0.84" style="padding:3px 1px;font-size:9px;border-radius:4px;border:1px solid #f59e0b;background:#78350f;color:#fef08a;cursor:pointer;font-weight:800">⑥ インパクト</button>
                <button data-act="bb-step-phase" data-phase="0.91" style="padding:3px 1px;font-size:9px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">⑦ 振り抜き</button>
                <button data-act="bb-step-phase" data-phase="1.00" style="padding:3px 1px;font-size:9px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer">⑧ フィニッシュ</button>
              </div>
            </div>

            <!-- 4. スライダーで自由スクラブ再生 -->
            <div style="background:rgba(15,23,42,0.6);border:1px solid #334155;border-radius:6px;padding:6px 8px;margin-bottom:6px">
              <div style="display:flex;justify-content:space-between;align-items:center;font-size:9.5px;color:#cbd5e1;font-weight:700">
                <span>スイング進行度 (Scrub):</span>
                <span id="bb-slider-val" style="color:#38bdf8;font-weight:800">${(batterDemoPhase * 100).toFixed(0)}% (Frame ${(batterDemoPhase * 95).toFixed(0)})</span>
              </div>
              <input type="range" id="bb-scrub-slider" min="0" max="1" step="0.01" value="${batterDemoPhase}" style="width:100%;margin-top:4px;cursor:pointer" data-act="bb-scrub" />
            </div>

            <!-- 5. 連続アニメーション再生 -->
            <div style="display:flex;gap:4px">
              <button data-act="bb-play-motion" data-speed="0.35" style="flex:1;padding:5px;border-radius:5px;border:1px solid #38bdf8;background:#0284c7;color:#fff;cursor:pointer;font-weight:800;font-size:10.5px">
                ⏱️ スロースイング (0.35x)
              </button>
              <button data-act="bb-play-motion" data-speed="1.0" style="flex:1;padding:5px;border-radius:5px;border:1px solid #10b981;background:#059669;color:#fff;cursor:pointer;font-weight:800;font-size:10.5px">
                ⚡ 実戦フルスイング (1.0x)
              </button>
            </div>
          </div>
        ` : devModalActiveTab === 'PHYSICS_LAB' ? renderPhysicsLabPanel(match3d?.getStadium() ?? m.stadium) : `
          <!-- 【タブ3】演出テスト -->
          <div style="background:rgba(30,41,59,0.85);padding:8px 10px;border-radius:6px;border:1px solid #38bdf8">
            <div class="dev-section-title">🙅 球審の動き（押すとパネルを閉じて、1球投げます）:</div>
            <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;margin-top:5px">
              ${UMPIRE_SHOWS.map(([id, name]) => `<button class="dev-pitch-btn" data-act="trigger-demo" data-pitch="FOUR_SEAM" data-hit="false" data-umpire="${id}">${name}</button>`).join('')}
            </div>
          </div>
          <!-- コールアウト＆特大得点 演出テスト（ワンクリックプレビュー） -->
          <div style="background:rgba(30,41,59,0.85);padding:8px 10px;border-radius:6px;border:1px solid #eab308;box-shadow:0 0 12px rgba(234,179,8,0.25)">
            <div class="dev-section-title" style="color:#fef08a;font-weight:900">コールアウト＆特大得点 演出テスト (ワンクリック即時プレビュー):</div>
            <div class="dev-scene-grid" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;margin-top:5px">
              <button class="dev-pitch-btn" data-act="test-callout" data-kind="STRIKEOUT" style="border-color:#ef4444;background:#450a0a;color:#fecaca">三振</button>
              <button class="dev-pitch-btn" data-act="test-callout" data-kind="WALK" style="border-color:#38bdf8;background:#0c4a6e;color:#bae6fd">四球</button>
              <button class="dev-pitch-btn" data-act="test-callout" data-kind="DEADBALL" style="border-color:#f43f5e;background:#4c0519;color:#fecdd3">死球</button>
              <button class="dev-pitch-btn" data-act="test-callout" data-kind="STRIKE" style="border-color:#eab308;background:#422006;color:#fef08a">ストライク</button>
              <button class="dev-pitch-btn" data-act="test-callout" data-kind="BALL" style="border-color:#22c55e;background:#052e16;color:#bbf7d0">ボール</button>
              <button class="dev-pitch-btn" data-act="test-callout" data-kind="FOUL" style="border-color:#a855f7;background:#3b0764;color:#e9d5ff">ファウル</button>
              <button class="dev-pitch-btn" data-act="test-callout" data-kind="OUT" style="border-color:#ef4444;background:#450a0a;color:#fecaca">アウト</button>
              <button class="dev-pitch-btn" data-act="test-callout" data-kind="SAFE" style="border-color:#06b6d4;background:#164e63;color:#a5f3fc">セーフ</button>
              <button class="dev-pitch-btn" data-act="test-callout" data-kind="HOMERUN" style="border-color:#f59e0b;background:#78350f;color:#fde68a">本塁打</button>
              <button class="dev-pitch-btn" data-act="test-big-score" style="grid-column:span 2;border-color:#facc15;background:linear-gradient(135deg,#1e3a8a,#0f172a);color:#fef08a;font-weight:900;padding:6px">得点の帯</button>
              ${[['touch', '🧤 ゲームセット'], ['final', '🏆 優勝'], ['walkoff', '🧤 サヨナラの後']].map(([k, name]) => `<button class="dev-pitch-btn" data-act="test-game-set" data-kind="${k}">${name}</button>`).join('')}
              ${[['faces', '😤 緊迫（顔のアップ）'], ['pray', '🙏 緊迫（祈る生徒）']].map(([k, name]) => `<button class="dev-pitch-btn" data-act="test-tension" data-kind="${k}" style="grid-column:span 2">${name}</button>`).join('')}
              ${Object.entries(CHEER_SCENES).map(([id, c]) => `<button class="dev-pitch-btn" data-act="test-cheer" data-scene="${id}">🎉 ${c.name}</button>`).join('')}
            </div>
          </div>

          <!-- 球種・弾道テスト（物理投球/打撃） -->
          <div style="background:rgba(30,41,59,0.85);padding:8px 10px;border-radius:6px;border:1px solid #334155">
            <div class="dev-section-title">⚡ 球種・弾道テスト (物理投球/打撃):</div>
            <div class="dev-pitch-grid">
              <button class="dev-pitch-btn" data-act="trigger-demo" data-pitch="FOUR_SEAM" data-hit="false">⚾ 146k 直球</button>
              <button class="dev-pitch-btn" data-act="trigger-demo" data-pitch="SLIDER" data-hit="false">🌪️ 134k スライダ</button>
              <button class="dev-pitch-btn" data-act="trigger-demo" data-pitch="CURVE" data-hit="false">🌈 116k カーブ</button>
              <button class="dev-pitch-btn" data-act="trigger-demo" data-pitch="FORK" data-hit="false">⚡ 130k フォーク</button>
              <button class="dev-pitch-btn hit" data-act="trigger-demo" data-pitch="FOUR_SEAM" data-hit="true">🏏 打撃一閃 (単打)</button>
              <button class="dev-pitch-btn foul" style="border-color:#a855f7;background:#3b0764;color:#e9d5ff" data-act="trigger-demo-foul">⚡ 打撃 (ファール)</button>
              <button class="dev-pitch-btn foul" style="border-color:#c084fc;background:#4c1d95;color:#f3e8ff" data-act="trigger-demo-foul-back">🥅 後方ファール (網)</button>
              <button class="dev-pitch-btn" data-act="trigger-demo-check-swing" data-swung="0">✋ ハーフスイング (止めた)</button>
              <button class="dev-pitch-btn" data-act="trigger-demo-check-swing" data-swung="0" data-ask="1">✋ ハーフスイング (右・一塁塁審・振っていない)</button>
              <button class="dev-pitch-btn" data-act="trigger-demo-check-swing" data-swung="1" data-ask="1">✋ ハーフスイング (右・一塁塁審・振った)</button>
              <button class="dev-pitch-btn" data-act="trigger-demo-check-swing" data-swung="1" data-ask="1" data-side="L">✋ ハーフスイング (左・三塁塁審・振った)</button>
              <button class="dev-pitch-btn" data-act="trigger-demo-check-swing" data-swung="1" data-ask="1" data-out="1">✋ ハーフスイング (塁審・三振)</button>
              <button class="dev-pitch-btn groundout" style="border-color:#0ea5e9;background:#0c4a6e;color:#bae6fd" data-act="trigger-demo-groundout">🏃 ゴロ一塁送球</button>
              <button class="dev-pitch-btn double" style="border-color:#10b981;background:#064e3b;color:#a7f3d0" data-act="trigger-demo-double">💨 左中間二塁打 (SSカット)</button>
              <button class="dev-pitch-btn" style="border-color:#059669;background:#064e3b;color:#6ee7b7" data-act="trigger-demo-double-right">🚀 右中間二塁打 (2Bカット)</button>
              <button class="dev-pitch-btn" style="border-color:#f97316;background:#7c2d12;color:#ffedd5" data-act="trigger-demo-dp">💥 併殺打 (1Bカメラ)</button>
              <button class="dev-pitch-btn" style="border-color:#ef4444;background:#7f1d1d;color:#fee2e2" data-act="trigger-demo-final-out">🏁 最後のアウト (1Bカメラ)</button>
            </div>
          </div>

          <!-- 守備シフト6種 確認切替 -->
          <div style="background:rgba(30,41,59,0.85);padding:6px 8px;border-radius:6px;border:1px solid #334155">
            <div class="dev-section-title">🛡️ 守備シフト表示切替 (全6種テスト):</div>
            <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:3px;margin-top:4px">
              <button data-act="set-shift" data-val="NORMAL" style="padding:4px 2px;border-radius:4px;border:1px solid ${m.defenseShift === 'NORMAL' ? '#38bdf8' : '#475569'};background:${m.defenseShift === 'NORMAL' ? '#0369a1' : '#0f172a'};color:#fff;cursor:pointer;font-size:10px;font-weight:700">通常</button>
              <button data-act="set-shift" data-val="FORWARD" style="padding:4px 2px;border-radius:4px;border:1px solid ${m.defenseShift === 'FORWARD' ? '#38bdf8' : '#475569'};background:${m.defenseShift === 'FORWARD' ? '#0369a1' : '#0f172a'};color:#fff;cursor:pointer;font-size:10px;font-weight:700">前進守備</button>
              <button data-act="set-shift" data-val="DOUBLE_PLAY" style="padding:4px 2px;border-radius:4px;border:1px solid ${m.defenseShift === 'DOUBLE_PLAY' ? '#38bdf8' : '#475569'};background:${m.defenseShift === 'DOUBLE_PLAY' ? '#0369a1' : '#0f172a'};color:#fff;cursor:pointer;font-size:10px;font-weight:700">併殺</button>
              <button data-act="set-shift" data-val="DEEP_OUTFIELD" style="padding:4px 2px;border-radius:4px;border:1px solid ${m.defenseShift === 'DEEP_OUTFIELD' ? '#38bdf8' : '#475569'};background:${m.defenseShift === 'DEEP_OUTFIELD' ? '#0369a1' : '#0f172a'};color:#fff;cursor:pointer;font-size:10px;font-weight:700">長打警戒</button>
              <button data-act="set-shift" data-val="SHALLOW_OUTFIELD" style="padding:4px 2px;border-radius:4px;border:1px solid ${m.defenseShift === 'SHALLOW_OUTFIELD' ? '#38bdf8' : '#475569'};background:${m.defenseShift === 'SHALLOW_OUTFIELD' ? '#0369a1' : '#0f172a'};color:#fff;cursor:pointer;font-size:10px;font-weight:700">外野前進</button>
              <button data-act="set-shift" data-val="BUNT_DEFENSE" style="padding:4px 2px;border-radius:4px;border:1px solid ${m.defenseShift === 'BUNT_DEFENSE' ? '#38bdf8' : '#475569'};background:${m.defenseShift === 'BUNT_DEFENSE' ? '#0369a1' : '#0f172a'};color:#fff;cursor:pointer;font-size:10px;font-weight:700">バント警戒</button>
            </div>
          </div>
        `}
      </div>
    </div>
    </div>
  </div>

    ${renderTacticsDrawerHtml(live)}
  </div>`;
}

/** 伝令のボタン。受けた選手の、この1打席だけ効く */
function messengerButtonHtml(m: LiveMatchState, team: LiveTeam, left: number, effect: string): string {
  const now = messengerTarget(m, team);
  return `<button class="btn-tac msg ${now ? 'on' : ''}" data-act="send-msg" ${now || left <= 0 ? 'disabled' : ''}>📣 伝令（残${left}回）<small>${now ? `${esc(now.name.family)}に効果中` : left > 0 ? effect : `${MESSENGER_MAX}回使いました`}</small></button>`;
}

const THIRD_ORDERS: readonly [ThirdRunnerOrder, string, string][] = [
  ['NORMAL', '走者の判断', '打球を見て決める'],
  ['GAMBLE', 'ギャンブルスタート', '打つ瞬間に走る。ライナーだと戻れない'],
  ['GROUND_GO', 'ゴロゴー', 'ゴロなら必ず本塁へ'],
  ['CAREFUL', '慎重', '楽に還れるときだけ走る'],
];

/** バント・エンドラン・盗塁と、三塁走者への指示 */
function smallBallHtml(m: LiveMatchState, team: LiveTeam): string {
  const { b1, b2, b3 } = m.bases;
  const batter = team.lineup[team.currentBatterIndex % team.lineup.length];
  const skill = buntSkill(m, batter.abilities);
  const odds = `バント${abilityRank(skill)}・${skill >= 68 ? '決まりやすい' : skill >= 45 ? '五分より少し上' : '失敗が多い'}`;
  const early = m.outs < 2;
  const btn = (v: OffenseTactic, label: string, ok: boolean, note: string, why: string) =>
    `<button class="btn-tac ${m.offenseTactic === v ? 'on' : ''}" data-act="set-tactic" data-val="${v}" ${ok ? '' : 'disabled'}>${label}<small>${ok ? note : why}</small></button>`;
  return [
    btn('NORMAL', '⚾ 通常', true, 'サインを出さない', ''),
    btn('BUNT', '⚾ 送りバント', early && Boolean(b1 || b2), odds, early ? '一・二塁に走者なし' : '二死では不可'),
    btn('SAFETY_BUNT', '🏃 セーフティバント', true, '自分も生きる', ''),
    btn('SQUEEZE', '🚨 スクイズ', early && Boolean(b3), '投球と同時に走る。空振りはアウト', '無死・一死で走者三塁のとき'),
    btn('SAFETY_SQUEEZE', '🚨 セーフティスクイズ', early && Boolean(b3), '転がったのを見て走る', '無死・一死で走者三塁のとき'),
    btn('HIT_AND_RUN', '🔥 ヒットエンドラン', Boolean(b1 && !b2), '走者が走り、必ず打つ', '一塁だけに走者がいるとき'),
    btn('STEAL', '⚡ 盗塁', Boolean((b1 && !b2) || (b2 && !b3)), '単独スチール', '走れる走者なし'),
  ].join('\n') + `
              </div>
              <h4 class="t-head">三塁走者への指示${b3 && early ? '（この打席の間）' : '（無死・一死で走者三塁のとき）'}</h4>
              <div class="t-grid">
                ${THIRD_ORDERS.map(([v, label, note]) => `<button class="btn-tac ${m.thirdRunner === v ? 'on' : ''}" data-act="set-third" data-val="${v}" ${b3 && early ? '' : 'disabled'}>${label}<small>${note}</small></button>`).join('')}`;
}

/** 作戦の画面。投球画面とタイム画面の両方に重ねて出す */
function renderTacticsDrawerHtml(live: LiveMatchState): string {
  if (!isTacticsDrawerOpen) return '';
  const mine = live.teamA.isPlayerTeam ? live.teamA : live.teamB;
  const attacking = isMyAttack(live);
  const batting = live.isBottom ? live.teamB : live.teamA;
  const pitching = live.isBottom ? live.teamA : live.teamB;
  return `
    <div class="tactics-modal-overlay" data-act="close-tactics-bg">
      <div class="tactics-drawer-card">
        <div class="drawer-head">
          <h3>${attacking ? '⚔️ 攻撃の作戦' : '🛡️ 守備の作戦'}${pauseNote ? `<em>${esc(pauseNote)}</em>` : ''}</h3>
          <span class="drawer-msg">📣 ${isTiebreak(live) ? 'この回の伝令' : '伝令の残り'}　攻撃${mine.offenseMessagesLeft}回・守備${mine.messagesLeft}回</span>
          <button class="x" data-act="toggle-tactics-drawer">✕</button>
        </div>
        <div class="drawer-body">
          ${tabbed(attacking ? 'tactics-off' : 'tactics-def', [
            ...(attacking
              ? [
{ key: 'main', label: '🏏 打撃', html: `<h4 class="t-head">打撃アプローチ（現在: ${OFFENSE_TACTIC_LABELS[live.offenseTactic]}）</h4>
              <div class="t-grid">
                <button class="btn-tac ${live.offenseTactic === 'NORMAL' ? 'on' : ''}" data-act="set-tactic" data-val="NORMAL">⚾ 通常打撃<small>サインなし自由打撃</small></button>
                <button class="btn-tac ${live.offenseTactic === 'AGGRESSIVE' ? 'on' : ''}" data-act="set-tactic" data-val="AGGRESSIVE">⚡ 積極打法<small>初球強打</small></button>
                <button class="btn-tac ${live.offenseTactic === 'OPPOSITE' ? 'on' : ''}" data-act="set-tactic" data-val="OPPOSITE">➡️ 逆方向意識<small>流し打ち進塁打</small></button>
                <button class="btn-tac ${live.offenseTactic === 'LOW_BALL' ? 'on' : ''}" data-act="set-tactic" data-val="LOW_BALL">⬇️ 低め見逃せ<small>球数消費</small></button>
                <button class="btn-tac ${live.offenseTactic === 'POWER' ? 'on' : ''}" data-act="set-tactic" data-val="POWER">💥 強振<small>長打・本塁打狙い</small></button>
                <button class="btn-tac ${live.offenseTactic === 'CONTACT' ? 'on' : ''}" data-act="set-tactic" data-val="CONTACT">🎯 ミート重視<small>三振激減・単打狙い</small></button>
                <button class="btn-tac ${live.offenseTactic === 'PATIENCE' ? 'on' : ''}" data-act="set-tactic" data-val="PATIENCE">✋ 待球（待て）<small>見送り四球狙い</small></button>
                ${messengerButtonHtml(live, batting, batting.offenseMessagesLeft, '打者の打力アップ')}
              </div>` },
{ key: 'sub', label: '⚡ 小技・機動', html: `<h4 class="t-head">小技・機動・奇襲</h4>
              <div class="t-grid">
${smallBallHtml(live, batting)}
              </div>` },
]
              : [
{ key: 'main', label: '🛡️ 守備陣形', html: `<h4 class="t-head">守備陣形シフト（全6種）</h4>
              <div class="t-grid">
                <button class="btn-tac ${live.defenseShift === 'NORMAL' ? 'on' : ''}" data-act="set-shift" data-val="NORMAL">定位置<small>通常バランス</small></button>
                <button class="btn-tac ${live.defenseShift === 'FORWARD' ? 'on' : ''}" data-act="set-shift" data-val="FORWARD">前進守備<small>本塁生還阻止</small></button>
                <button class="btn-tac ${live.defenseShift === 'DOUBLE_PLAY' ? 'on' : ''}" data-act="set-shift" data-val="DOUBLE_PLAY">併殺シフト<small>二遊間ゲッツー</small></button>
                <button class="btn-tac ${live.defenseShift === 'DEEP_OUTFIELD' ? 'on' : ''}" data-act="set-shift" data-val="DEEP_OUTFIELD">長打警戒<small>外野深め後退</small></button>
                <button class="btn-tac ${live.defenseShift === 'SHALLOW_OUTFIELD' ? 'on' : ''}" data-act="set-shift" data-val="SHALLOW_OUTFIELD">外野前進<small>二塁走者の生還阻止</small></button>
                <button class="btn-tac ${live.defenseShift === 'BUNT_DEFENSE' ? 'on' : ''}" data-act="set-shift" data-val="BUNT_DEFENSE">バント警戒<small>一・三塁猛前進</small></button>
              </div>` },
{ key: 'sub', label: '⚾ バッテリー', html: `<h4 class="t-head">バッテリー戦術</h4>
              <div class="t-grid">
                <button class="btn-tac ${live.defenseAlert ? 'on alert' : ''}" data-act="toggle-caution">🚨 盗塁警戒<small>${live.defenseAlert ? '現在ON (クリック解除)' : '外す球と直球が増える'}</small></button>
                <button class="btn-tac" data-act="intentional-walk">✋ 申告敬遠<small>満塁策・勝負回避</small></button>
                ${messengerButtonHtml(live, pitching, pitching.messagesLeft, '投手の制球・変化球アップ')}
              </div>` },
]),
            { key: 'progress', label: '⏩ 進行設定', html: `<h4 class="t-head">試合の速さ</h4>${renderSpeedSettingsHtml(live)}` },
          ])}
          <div class="drawer-foot">
            ${timeView ? '' : '<button class="btn primary" data-act="call-time">⏱️ タイム（選手交代など）</button>'}
            <button class="btn" data-act="toggle-tactics-drawer">${timeView ? '◀ タイムに戻る' : '閉じる'}</button>
          </div>
        </div>
      </div>
    </div>`;
}


// ---------------------------------------------------------------------------
// 3. タイム画面（代打・代走・投手交代・守備交代・システム）
// ---------------------------------------------------------------------------
const BASE_JA: Record<keyof LiveBases, string> = { b1: '一塁', b2: '二塁', b3: '三塁' };
const TIME_TITLES: Record<TimeView, string> = {
  MENU: '⏱️ タイム', HIT: '⚔️ 代打', RUN: '🏃 代走', PITCHER: '⚾ 投手交代', FIELD: '🛡️ 守備交代', SYSTEM: '⚙️ システム',
};

function runnersText(b: LiveBases): string {
  if (b.b1 && b.b2 && b.b3) return '満塁';
  const on = [b.b1 && '一', b.b2 && '二', b.b3 && '三'].filter(Boolean).join('・');
  return on ? `${on}塁` : '走者なし';
}

function renderTimeScreenHtml(m: LiveMatchState, view: TimeView): string {
  const body = { MENU: timeMenuHtml, HIT: timeSubHtml, RUN: timeSubHtml, PITCHER: timeSubHtml, FIELD: timeFieldHtml, SYSTEM: timeSystemHtml }[view](m);
  return `
  <div class="time-screen">
    <div class="time-head">
      ${view === 'MENU' || video ? '' : '<button class="btn" data-act="time-back">◀ タイム</button>'}
      <b>${TIME_TITLES[view]}${pauseNote && (view === 'MENU' || view === 'PITCHER') ? `<em>${esc(pauseNote)}</em>` : ''}</b>
      <span>${m.inning}回${m.isBottom ? '裏' : '表'} ${m.outs}死 ${runnersText(m.bases)}<br><button class="tm-link" data-act="team-a">${esc(m.teamA.name)}</button> ${m.scoreA} - ${m.scoreB} <button class="tm-link" data-act="team-b">${esc(m.teamB.name)}</button></span>
      ${endMatchHtml()}
      <button class="btn gold" data-act="time-close">▶ ${video ? '録画' : '試合'}に戻る</button>
    </div>
    ${body}
    ${renderTacticsDrawerHtml(m)}
  </div>`;
}

function timeMenuHtml(m: LiveMatchState): string {
  const attacking = isMyAttack(m);
  const mine = m.teamA.isPlayerTeam ? m.teamA : m.teamB;
  const foe = mine === m.teamA ? m.teamB : m.teamA;
  const slot = mine.currentBatterIndex % mine.lineup.length;
  const foeSlot = foe.currentBatterIndex % foe.lineup.length;
  const onBase = [m.bases.b1, m.bases.b2, m.bases.b3].filter(Boolean).length;
  const stamina = (t: LiveTeam) => `${t.pitcher.pitches}球・体力${Math.round((t.pitcher.stamina / t.pitcher.maxStamina) * 100)}%`;
  const card = (view: TimeView, icon: string, label: string, note: string, off = false) =>
    `<button data-act="time-view" data-view="${view}" ${off ? 'disabled' : ''}><i>${icon}</i><b>${label}</b><small>${note}</small></button>`;
  const noBench = mine.bench.length === 0;
  const cards = [
    ...(attacking
      ? [
          card('HIT', '⚔️', '代打', noBench ? '控えの選手がいません' : `${slot + 1}番 ${esc(mine.lineup[slot].name.family)}の打席`, noBench),
          card('RUN', '🏃', '代走', noBench ? '控えの選手がいません' : onBase ? `走者 ${runnersText(m.bases)}` : '走者がいません', noBench || !onBase),
        ]
      : [
          card('PITCHER', '⚾', '投手交代', `${esc(mine.pitcher.player.name.family)}　${stamina(mine)}`),
          card('FIELD', '🛡️', '守備交代', '守備固め・守備位置の入れ替え'),
        ]),
    `<button data-act="toggle-tactics-drawer"><i>${attacking ? '📋' : '🧤'}</i><b>作戦</b><small>${attacking ? 'サイン' : '守備陣形・バッテリー'}・伝令</small></button>`,
    card('SYSTEM', '⚙️', 'システム', freePlay() ? '応援歌・音量・文字の表示・カメラ・速さ' : '音量・文字の表示・カメラ・画質・速さ'),
  ];
  const now = messengerTarget(m, mine);
  const info: [string, string][] = [
    ['打者', attacking ? `${slot + 1}番 ${fullName(mine.lineup[slot])}` : `${foeSlot + 1}番 ${fullName(foe.lineup[foeSlot])}`],
    ['投手', attacking ? `${fullName(foe.pitcher.player)}　${stamina(foe)}` : `${fullName(mine.pitcher.player)}　${stamina(mine)}`],
    ['いまの指示', attacking ? OFFENSE_TACTIC_LABELS[m.offenseTactic] : `${DEFENSE_SHIFT_LABELS[m.defenseShift]}${m.defenseAlert ? '・盗塁警戒' : ''}`],
    [isTiebreak(m) ? 'この回の伝令' : '伝令の残り', `攻撃 ${mine.offenseMessagesLeft}回・守備 ${mine.messagesLeft}回${now ? `（${esc(now.name.family)}に効果中）` : ''}`],
  ];
  return `
    <div class="time-menu">${cards.join('')}</div>
    <div class="foe-line"><button class="foe-bar" data-act="team-foe"><i>対戦相手</i><b>${esc(foe.name)}</b><u>能力・成績・今日の結果を見る ▶</u></button>
      ${canSuspend() ? '<button class="btn suspend-btn" data-act="suspend-match">💾 保存して中断</button>' : ''}</div>
    <div class="time-info">${info.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;
}

/** 代打・代走・投手交代：控えの一覧から選び、いまの選手と能力を見比べて代える */
/** 指名打者がからむ交代の断り書き。試合を決める前に、画面で知らせる */
function dhNote(m: LiveMatchState, mine: LiveTeam, sub: Player, cur: Player): string {
  const dh = mine.lineup[mine.lineupPositions.indexOf('DH')];
  if (!dh) return '';
  if (timeView === 'PITCHER') return sub.id === dh.id ? '指名打者が投げると、このあと指名打者は使えません' : dh.id === cur.id ? `${cur.name.family}は、指名打者で打席に残ります` : '';
  if (cur.id !== dh.id) return '';
  if (isDhLocked(m, mine)) return '指名打者は、相手の先発投手に1打席立つまで代えられません';
  return sub.id === mine.pitcher.player.id ? '投手が打席に立つと、このあと指名打者は使えません' : '代わった選手が、新しい指名打者になります';
}

/** 控えのほかに、いま出ていて代われる選手。投手の打順に出た代打と指名打者は投げられ、投手は指名打者の代わりに打てる */
function insiders(m: LiveMatchState, mine: LiveTeam, kind: 'HIT' | 'RUN' | 'PITCHER', slot: number): Player[] {
  const pos = mine.lineupPositions;
  const { player } = mine.pitcher;
  if (kind !== 'PITCHER') return pos[slot] === 'DH' && canPitcherBat(m, mine) ? [player] : [];
  const pitched = m.teamA === mine ? m.pitcherBoxA : m.pitcherBoxB;
  return mine.lineup.filter((p, i) => p.id !== player.id && !pitched[p.id] && (pos[i] === 'P' || (pos[i] === 'DH' && !isDhLocked(m, mine))));
}

/** 守備に就いている野手（投手と指名打者のほか）。マウンドに上げられる */
const inField = (t: LiveTeam): Player[] => t.lineup.filter((_, i) => t.lineupPositions[i] !== 'P' && t.lineupPositions[i] !== 'DH');
const fieldPosOf = (t: LiveTeam, p: Player): Position => t.lineupPositions[t.lineup.findIndex((x) => x.id === p.id)] as Position;

/** 空いた守備に入る選手の、いまの役 */
function coverRole(t: LiveTeam, p: Player): string {
  if (p.id === t.pitcher.player.id) return '今の投手';
  if (!t.lineup.some((x) => x.id === p.id)) return '控え';
  return t.lineupPositions.includes('DH') ? '指名打者' : '代打の選手';
}

/** 空いた守備に入れる選手。今の投手・指名打者（代打）のあとに、控えをその位置を守れる順に並べる */
function coversFor(m: LiveMatchState, mine: LiveTeam, pos: Position): Player[] {
  const covers = coverersOf(m, mine);
  const fit = (p: Player) => '◎○△×'.indexOf(posFit(p, pos).sym);
  const spare = covers.filter((p) => mine.bench.includes(p)).sort((a, b) => fit(a) - fit(b) || b.abilities.fielding - a.abilities.fielding);
  return [...covers.filter((p) => !mine.bench.includes(p)), ...spare];
}

/** 守備の野手を投げさせるときの、空いた守備に入る選手の一覧 */
function coverListHtml(mine: LiveTeam, covers: Player[], cover: Player, pos: Position): string {
  return `<div class="bd-bench pane-scroll">${covers.map((p) => {
    const f = posFit(p, pos);
    return `<button class="bd-row pl-row sub-row ${tone(p)} ${p === cover ? 'sel-b' : ''}" data-act="select-cover" data-id="${p.id}">${faceImg(p, { size: 44, uniform: mine })}${backNo(jerseyOf(mine, p))}
      <span class="tr-who"><b>${fullName(p)}</b><span>${coverRole(mine, p)}・${POS_LONG[pos]} ${f.sym}　捕${Math.round(p.abilities.fielding)}</span></span></button>`;
  }).join('')}</div>`;
}

function timeSubHtml(m: LiveMatchState): string {
  const kind = timeView as 'HIT' | 'RUN' | 'PITCHER';
  const mine = m.teamA.isPlayerTeam ? m.teamA : m.teamB;
  const r = Math.round;
  const slot = kind === 'RUN' ? mine.lineup.findIndex((p) => p.id === m.bases[runBase]?.id) : mine.currentBatterIndex % mine.lineup.length;
  const cur = kind === 'PITCHER' ? mine.pitcher.player : mine.lineup[slot];
  if (!cur) return '<div class="bd-none">走者がいません</div>';
  const pos = (kind === 'PITCHER' ? 'P' : mine.lineupPositions[slot]) as Position;

  // 代打は打力、代走は足の速い順に並べる
  const merit = (p: Player) => (kind === 'RUN' ? p.abilities.speed * 2 + p.abilities.accel : p.abilities.contact + p.abilities.power);
  const pool = kind === 'PITCHER'
    ? [...mine.bullpen, ...insiders(m, mine, kind, slot), ...mine.bench.filter((p) => !mine.bullpen.includes(p)), ...inField(mine)].filter((p) => mayPitch(mine, p))
    : [...mine.bench, ...insiders(m, mine, kind, slot)].sort((a, b) => merit(b) - merit(a));
  /** 投手交代の一覧の見出し。守備中の野手は、控えの野手のあとに並べる */
  const groupOf = (p: Player) => (inField(mine).includes(p) ? '守備中の野手' : mine.bench.includes(p) && !mine.bullpen.includes(p) ? '控えの野手' : '投手・打順にいる選手');
  const headOf = (p: Player, i: number) => (kind === 'PITCHER' && (i === 0 || groupOf(p) !== groupOf(pool[i - 1])) ? `<div class="sub-group">${groupOf(p)}</div>` : '');
  const sub = pool.find((p) => p.id === selectedSubCandidateId) ?? pool[0];
  if (!sub) return '<div class="bd-none">交代できる控え選手がいません</div>';

  const speedKmh = (p: Player) => r(pitchVelocity(p.abilities.arm, p.abilities.form, p.traits));
  const run50 = (p: Player) => estimate50mTimeSec(p.abilities.speed, p.abilities.accel).toFixed(2);
  const keyStats = (p: Player): string =>
    kind === 'HIT' ? `ミ${r(p.abilities.contact)} 長${r(p.abilities.power)} 走${r(p.abilities.speed)}`
      : kind === 'RUN' ? `走${r(p.abilities.speed)}　50m ${run50(p)}秒`
        : `球${speedKmh(p)}km 制${r(p.abilities.control)}`;
  const stamPct = r((mine.pitcher.stamina / mine.pitcher.maxStamina) * 100);
  type Row = [string, (p: Player) => string];
  const ab = (label: string, key: keyof Player['abilities']): Row => [label, (p) => rank(p.abilities[key])];
  const cond: Row = ['調子', (p) => condIcon(p.condition)];
  const fit: Row = ['この後の守備', (p) => { const f = posFit(p, pos); return `<b style="color:${f.color}">${POS_LONG[pos] ?? pos} ${f.sym}</b>`; }];
  const rows: Row[] =
    kind === 'HIT' ? [ab('ミート', 'contact'), ab('長打力', 'power'), ab('選球眼', 'eye'), ab('走力', 'speed'), ab('肩の強さ', 'arm'), ab('捕球力', 'fielding'), cond, fit]
      : kind === 'RUN' ? [['50m走', (p) => `${run50(p)}秒`], ab('走力', 'speed'), ab('加速', 'accel'), ab('判断力', 'judgment'), ab('ミート', 'contact'), ab('捕球力', 'fielding'), cond, fit]
        : [['残り体力', (p) => (p === cur ? stamBar(stamPct) : stamBar(liveStamina(mine, p)))], ['球数', (p) => `${p === cur ? mine.pitcher.pitches : mine.mound[p.id]?.pitches ?? 0}球`], ['球速', (p) => `${speedKmh(p)}km/h`], ab('制球', 'control'), ab('変化球', 'breaking'), ab('スタミナ', 'stamina'), cond];

  const label = { HIT: `今の${slot + 1}番`, RUN: `${BASE_JA[runBase]}走者`, PITCHER: mine.needsPitcher ? '退いた投手' : '今の投手' }[kind];
  // 守備の野手を投げさせるときは、空いた守備に入る選手も決める
  const fromField = kind === 'PITCHER' && inField(mine).includes(sub);
  const gap = fieldPosOf(mine, sub);
  const covers = fromField ? coversFor(m, mine, gap) : [];
  const cover = covers.find((p) => p.id === selectedCoverId) ?? covers[0];
  const dh = mine.lineup[mine.lineupPositions.indexOf('DH')];
  const note = !fromField ? dhNote(m, mine, sub, cur)
    : !cover ? '指名打者は、相手の先発投手に1打席立つまで代えられません'
      : `空いた${POS_LONG[gap]}に${coverRole(mine, cover)}の${esc(cover.name.family)}が入ります${dh ? `。指名打者はなくなります${cover !== dh ? `（${esc(dh.name.family)}は退きます）` : ''}` : ''}`;
  const locked = fromField ? !cover : kind !== 'PITCHER' && pos === 'DH' && isDhLocked(m, mine);
  const no = (p: Player) => backNo(jerseyOf(mine, p));
  const compare = `
          <div class="sub-vs">${[cur, sub].map((p, k) => `<div class="sub-who ${k ? 'new' : 'cur'}">${faceImg(p, { size: 44, uniform: mine })}${no(p)}<div><i>${k ? '入る選手' : label}</i><b>${esc(p.name.family)}</b></div></div>`).join('')}</div>
          <div class="bd-vs">${rows.map(([k, f]) => `<div>${f(cur)}</div><span>${k}</span><div>${f(sub)}</div>`).join('')}</div>`;
  const right = kind !== 'PITCHER' ? compare : tabbed('sub-right', [
    { key: 'vs', label: '⚔️ 見比べ', html: compare },
    ...(cover ? [{ key: 'cover', label: '🧤 空いた守備', html: coverListHtml(mine, covers, cover, gap) }] : []),
    { key: 'field', label: '🛡️ 陣形', html: `
          <div class="sub-diamond-card">
            <div class="sd-head">${DEFENSE_SHIFT_LABELS[shownShift(m)]} ／ ${m.outs}死 ${runnersText(m.bases)}</div>
            <div class="sd-graphic">${renderMiniDiamondSvg(shownShift(m), m.bases)}</div>
          </div>` },
  ]);
  const lost = kind !== 'RUN' && messengerTarget(m, mine) ? '<span class="sub-lost">📣 いまの伝令の効果は、交代すると消えます</span>' : '';
  return `
    <div class="sub-main-grid ${kind === 'RUN' ? 'run' : ''}">
      ${kind === 'RUN' ? `<div class="sub-left-list"><div class="bd-head">走者を選ぶ</div>${runnerDiamondHtml(m, mine)}</div>` : ''}
      <div class="sub-left-list">
        <div class="bd-head">${{ HIT: '代打の候補', RUN: '代走の候補', PITCHER: '登板する選手' }[kind]}</div>
        <div class="bd-bench pane-scroll">${pool.map((p, i) => `${headOf(p, i)}
          <button class="bd-row pl-row sub-row ${tone(p)} ${p === sub ? 'sel-b' : ''}" data-act="select-sub-candidate" data-id="${p.id}">${faceImg(p, { size: 44, uniform: mine })}${no(p)}
            <span class="tr-who"><b>${fullName(p)}</b><span>${kind === 'PITCHER' && inField(mine).includes(p) ? `守備中（${POS_JA[fieldPosOf(mine, p)]}）` : `${POS_JA[p.position]}・${p.grade}年`}　${keyStats(p)}</span></span></button>`).join('')}</div>
      </div>
      <div class="sub-right-pane">${right}</div>
    </div>
    <div class="sub-action-footer">${note ? `<span class="sub-lost">${note}</span>` : lost}
      <button class="btn gold big" data-act="apply-sub" data-id="${sub.id}" ${locked ? 'disabled' : ''}>${{ HIT: `代打 ${esc(sub.name.family)} を送る`, RUN: `${BASE_JA[runBase]}の代走に ${esc(sub.name.family)} を送る`, PITCHER: `投手を ${esc(sub.name.family)} に代える` }[kind]}</button>
      ${mine.needsPitcher && kind === 'PITCHER' ? '' : '<button class="btn" data-act="time-back">交代しない</button>'}
    </div>`;
}

/** ダイヤモンドの上に走者の名前を出す。押すと、代走を出す走者になる */
function runnerDiamondHtml(m: LiveMatchState, mine: LiveTeam): string {
  const tag = (b: keyof LiveBases) => {
    const p = m.bases[b];
    return p
      ? `<button class="rd-man ${b} ${b === runBase ? 'on' : ''}" data-act="run-base" data-base="${b}" aria-pressed="${b === runBase}"><b>${esc(p.name.family)}</b><small>走力${Math.round(p.abilities.speed)}</small></button>`
      : `<span class="rd-man ${b} none">${BASE_JA[b]}</span>`;
  };
  return `<div class="run-diamond">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M50 88 L88 50 L50 12 L12 50 Z" fill="#357d3b" stroke="#a9793f" stroke-width="9"/><path d="M50 88 L88 50 L50 12 L12 50 Z" fill="none" stroke="#fff" stroke-width="1.2"/></svg>
    ${tag('b2')}${tag('b3')}${tag('b1')}
    <span class="rd-man home">打者 ${esc(mine.lineup[mine.currentBatterIndex % mine.lineup.length].name.family)}</span>
  </div>`;
}

/** 守備交代：スタメン2人で守備位置の入れ替え、スタメンと控えで交代 */
function timeFieldHtml(m: LiveMatchState): string {
  const mine = m.teamA.isPlayerTeam ? m.teamA : m.teamB;
  return `<div class="time-field">${lineupBoard({
    id: 'time-field',
    starters: onField(mine),
    jersey: isPractice() ? undefined : (id) => (video?.own.jersey ?? game().jersey)[id],
    bench: mine.bench,
    pick: fieldPick,
    acts: { starter: 'field-starter', bench: 'field-bench', clear: 'field-clear' },
    swapButtons: '<button class="btn gold" data-act="field-swap">🔄 守備位置を入れ替える</button>',
    subAct: 'field-sub',
    footer: '<button class="btn" data-act="time-back">◀ タイム</button>',
    stamina: (p) => liveStamina(mine, p),
  })}</div>`;
}

/** システム：音量・カメラ・試合の速さ。右に、いまのカメラの映像を出す */
/** 判定の文字や打球データを、出すか・大きさ・場所 */
function displaySettingsHtml(): string {
  const d = matchDisplay();
  const pick = (label: string, key: 'size' | 'place', list: readonly (readonly [string, string])[]) =>
    `<div class="disp-pick"><b>${label}</b>${list.map(([v, name]) => `<button class="${d[key] === v ? 'on' : ''}" data-act="disp-pick" data-key="${key}" data-val="${v}" aria-pressed="${d[key] === v}">${name}</button>`).join('')}</div>`;
  const row = (attrs: string, on: boolean, label: string, note: string) => `<button ${attrs} aria-pressed="${on}"><b>${label}</b><small>${note}</small><i>${on ? '出す' : '出さない'}</i></button>`;
  return `<div class="disp-list">${row('data-act="toggle-strike-zone"', strikeZoneOn, 'ストライクゾーン', '枠と、球の通った所の印（黄はストライク、緑はボール）')}
    ${SWITCHES.map(([k, label, note]) => row(`data-act="disp-switch" data-key="${k}"`, d[k], label, note)).join('')}</div>
    ${pick('文字の大きさ', 'size', SIZES)}${pick('文字の場所', 'place', PLACES)}`;
}

const VOLUME_ROWS: readonly (readonly [VolumeKind, string, string])[] = [
  ['VOICE', '音声', '審判・選手の声'], ['EFFECT', '効果音', '打球・捕球・ボタン'], ['CHEER', '応援', '歓声・鳴り物・校歌'],
];

function timeSystemHtml(m: LiveMatchState): string {
  const muted = sfx.getMuted();
  return `<div class="time-system">
    ${tabbed('time-system', [
      ...(freePlay() ? [{ key: 'song', label: '応援歌', html: `<div class="pane-scroll">${songHtml()}<p>攻撃の間、ずっと流れます。大きさは「音量」の「応援」で変えられます。</p></div>` }] : []),
      { key: 'sound', label: '🔊 音量', html: `<div class="pane-scroll">
${VOLUME_ROWS.map(([kind, label, note]) => {
        const v = Math.round(sfx.getVolume(kind) * 100);
        return `<div class="vol-row"><label for="sound-${kind}"><b>${label}</b><small>${note}</small></label><input type="range" id="sound-${kind}" data-volume="${kind}" min="0" max="100" step="5" value="${v}"><output for="sound-${kind}">${v}</output><button class="btn" data-act="test-sound" data-kind="${kind}" aria-label="${label}をためしに鳴らす" ${muted ? 'disabled' : ''}>♪</button></div>`;
      }).join('')}
        <div class="speed-row"><button class="btn" data-act="toggle-sound" aria-pressed="${muted}">${muted ? '🔇 消音中（押すと音を出す）' : '🔊 消音にする'}</button></div></div>` },
      { key: 'display', label: '💬 表示', html: `<div class="pane-scroll">${displaySettingsHtml()}</div>` },
      { key: 'camera', label: '🎥 カメラ', html: `<div class="pane-scroll">${renderCameraSettingsHtml()}</div>` },
      { key: 'graphics', label: '🖥️ 画質', html: `<div class="pane-scroll">${graphicsPickHtml()}<p>カクつくときは、下げてください。</p></div>` },
      { key: 'speed', label: '⏩ 速さ', html: `<div class="pane-scroll">${renderSpeedSettingsHtml(m)}</div>` },
    ].map((p) => (freePlay() ? { ...p, label: p.label.replace(/^\S+ /, '') } : p)))}
    <div class="sys-view"><div class="bd-head">${cameraLabel()}</div><div><div id="match-canvas-host" class="match-canvas-host"></div></div></div>
  </div>`;
}

function bindVolumeSlider(): void {
  document.querySelectorAll<HTMLInputElement>('input[data-volume]').forEach((slider) => {
    const kind = slider.dataset.volume as VolumeKind;
    slider.addEventListener('input', () => {
      sfx.setVolume(kind, Number(slider.value) / 100);
      (slider.nextElementSibling as HTMLOutputElement).value = slider.value;
    });
    // 離したら、今の音量で鳴らして確かめる
    slider.addEventListener('change', () => sfx.playSample(kind));
  });
}

// ---------------------------------------------------------------------------
// 4. 試合結果の画面
// ---------------------------------------------------------------------------
type BoxBatterOf = BoxBatter & { player: Player };
type BoxPitcherOf = BoxPitcher & { player: Player };
/** 両校の成績表の行（先攻、後攻の順） */
function boxRowsOf(m: LiveMatchState, result: ReturnType<typeof gameResultOf>): { bat: BoxBatterOf[]; pit: BoxPitcherOf[] }[] {
  const men = new Map([m.teamA, m.teamB].flatMap((t) => [...t.lineup, ...t.bench, ...t.bullpen, t.pitcher.player]).concat(game().roster, fixture?.roster ?? []).map((p) => [p.id, p]));
  const teams = [
    { t: m.teamA, box: result.boxA, scores: m.boxScoreA, pit: m.pitcherBoxA },
    { t: m.teamB, box: result.boxB, scores: m.boxScoreB, pit: m.pitcherBoxB },
  ];
  type Side = (typeof teams)[number];
  const past = (id: string) => fixture?.records?.get(id);
  const { extra } = m.book;
  const batting = (x: Side): BoxBatterOf[] =>
    x.box.bat.flatMap(([id, line], i): (BoxBatterOf & { order: number })[] => {
      const player = men.get(id);
      if (!player) return [];
      const entered = x.box.pos?.[i] ?? player.position;
      const slot = x.t.lineup.findIndex((p) => p.id === id);
      const tiles = x.t.batterHistory[id] ?? [];
      const old = past(id)?.bat;
      return [{
        order: x.scores[id].orderNumber, player, line, sub: i >= 9, pos: boxPos(entered, slot < 0 ? undefined : x.t.lineupPositions[slot], i >= 9),
        total: { h: line.h + (old?.h ?? 0), ab: line.ab + (old?.ab ?? 0) },
        runs: extra.runs[id] ?? 0, hbp: x.scores[id].hitByPitch ?? 0, sac: tiles.filter((t) => t === 'SAC_BUNT' || t === 'SAC_FLY').length,
        steals: extra.steals[id] ?? 0, errors: extra.errors[id] ?? 0,
        turns: turnsOf(m, x.t, id).map((t, k) => ({ inning: extra.turns[id]?.[k]?.inning ?? 0, rbi: extra.turns[id]?.[k]?.rbi ?? 0, label: t.label, hit: t.isRed })),
      }];
    }).sort((a, b) => a.order - b.order);
  const pitching = (x: Side): BoxPitcherOf[] => x.box.pit.flatMap(([id, line]): BoxPitcherOf[] => {
    const player = men.get(id);
    const old = past(id)?.pit;
    return player ? [{ player, line, faced: extra.faced[id] ?? 0, hbp: x.pit[id]?.hitByPitch ?? 0, total: { er: line.er + (old?.er ?? 0), outs: line.outs + (old?.outs ?? 0) } }] : [];
  });
  return teams.map((x) => ({ bat: batting(x), pit: pitching(x) }));
}

/** 試合が終わった後の公式記録。どの数字も、いま戦った試合の記録から出す */
export function renderOfficialResultScreen(): string {
  if (!activeMatch) return renderOpponentScreen();
  const m = activeMatch;
  const men = new Map([m.teamA, m.teamB].flatMap((t) => [...t.lineup, ...t.bench, ...t.bullpen, t.pitcher.player]).concat(game().roster, fixture?.roster ?? []).map((p) => [p.id, p]));
  const result = gameResultOf(m);
  const innings = Math.max(rulesOf(m).innings, m.lineScoreA.length, m.lineScoreB.length);
  const called = calledText(result.innings, rulesOf(m).innings);
  const teams = [
    { t: m.teamA, box: result.boxA, scores: m.boxScoreA, pit: m.pitcherBoxA, line: m.lineScoreA, r: m.scoreA, h: m.hitsA, e: m.errorsA },
    { t: m.teamB, box: result.boxB, scores: m.boxScoreB, pit: m.pitcherBoxB, line: m.lineScoreB, r: m.scoreB, h: m.hitsB, e: m.errorsB },
  ];
  type Side = (typeof teams)[number];
  const mine = m.teamB.isPlayerTeam ? teams[1] : teams[0];
  const rows = boxRowsOf(m, result);
  const batting = (x: Side): string => boxBatting(rows[teams.indexOf(x)].bat, innings);
  const pitching = (x: Side): string => boxPitching(rows[teams.indexOf(x)].pit);
  const bar = (x: Side) => `<h3 class="bx-team" style="--cap:${x.t.uniform.capColor}">${uniformMini(x === mine ? game().school.uniform : fixture!.opponent.uniform, 24)}<b>${esc(x.t.name)}</b><strong>${x.r}</strong></h3>`;

  // 勝ち・負け・本塁打の投手と打者
  const credit = (key: 'win' | 'loss', label: string) => teams.flatMap((x) => x.box.pit.filter(([, l]) => l[key]).map(([id]) => `<span><i>${label}</i>${esc(men.get(id)?.name.family ?? '')}（${esc(x.t.name)}）</span>`)).join('');
  const homers = teams.flatMap((x) => x.box.bat.filter(([, l]) => l.hr).map(([id, l]) => `${esc(men.get(id)?.name.family ?? '')}${l.hr > 1 ? `${l.hr}本` : ''}（${esc(x.t.name)}）`)).join('、');
  const won = m.winnerTeamId === mine.t.id;

  return `<main class="m-body"><div class="fit result-screen">
    ${tabbed('result', [
      { key: 'score', label: 'スコア', html: `<div class="pane-scroll">
        <div class="res-top"><span>${esc(m.tournamentTitle)}・${esc(stadiumName(m.stadium))}${called ? `・${called}` : ''}</span>
          <div><b class="${m.teamA === mine.t ? 'us' : ''}">${esc(m.teamA.name)}</b><strong>${m.scoreA} - ${m.scoreB}</strong><b class="${m.teamB === mine.t ? 'us' : ''}">${esc(m.teamB.name)}</b></div>
          <em class="${won ? 'win' : ''}">${won ? '勝利' : '敗戦'}</em></div>
        ${boxLine(teams.map((x) => ({ name: x.t.name, cap: x.t.uniform.capColor, line: x.line, r: x.r, h: x.h, e: x.e, won: m.winnerTeamId === x.t.id })), innings)}
        <div class="res-credit">${credit('win', '勝')}${credit('loss', '負')}${homers ? `<span><i>本塁打</i>${homers}</span>` : ''}</div>
        <div class="bx-pits">${teams.map((x) => `<div>${bar(x)}${pitching(x)}</div>`).join('')}</div></div>` },
      ...teams.map((x) => ({ key: x === mine ? 'mine' : 'other', label: `${x === mine ? '自校' : '相手'}の打撃`, html: `<div class="pane-scroll">${bar(x)}${batting(x)}${BOX_LEGEND}</div>` })),
      { key: 'all', label: '全部見る', html: `<div class="pane-scroll">${teams.map((x) => `${bar(x)}${batting(x)}`).join('')}${teams.map((x) => `${bar(x)}${pitching(x)}`).join('')}${BOX_LEGEND}</div>` },
    ])}
    <div class="bd-btns"><button class="btn" data-act="open-highlights">🎬 ハイライト</button>${filmState() === 'NONE' ? '' : filmState() === 'SAVED' ? '<button class="btn" disabled>🎥 録画を残しました</button>' : '<button class="btn" data-act="video-save">🎥 録画を残す</button>'}
      <button class="btn-playball" data-act="finish-match">⚾ ${isOfficial(fixture) ? '大会の画面へ' : viewerUrl ? '球場ビューへ戻る' : 'メイン画面へ戻る'} ▶</button></div>
  </div></main>`;
}

// ---------------------------------------------------------------------------
// 6. ハイライト（この試合の名場面）
// ---------------------------------------------------------------------------
function openHighlightsModal(): void {
  if (!activeMatch) return;
  const m = activeMatch;
  const scenes = pickHighlights(m.book.plays);
  openModal(`
  <div class="modal-back">
    <div class="highlights-screen-card">
      <div class="hl-head"><div class="hl-title">この試合の名場面</div><button class="hl-back-btn" data-act="close-modal">← 結果に戻る</button></div>
      <div class="hl-plays pane-scroll">${scenes.map((p) => {
        const batting = p.bottom ? m.teamB : m.teamA;
        const scorer = p.runs ? batting : p.bottom ? m.teamA : m.teamB;
        return `<div class="hl-play ${scorer.isPlayerTeam ? 'us' : ''}"><span class="hp-when">${whenText(p)}</span><b>${esc(playText(p, tileLabel))}</b>
          <span class="hp-score">${esc(m.teamA.name)} <i>${p.scoreA} - ${p.scoreB}</i> ${esc(m.teamB.name)}</span></div>`;
      }).join('')}</div>
    </div>
  </div>`);
}

function formatStageLabel(p: number): string {
  const pct = Math.round(p * 100);
  if (p < 0.04) return `① セット構え (${pct}%)`;
  if (p < 0.12) return `② 始動・重心移動 (${pct}%)`;
  if (p < 0.20) return `③ 足上げ始動 (${pct}%)`;
  if (p < 0.28) return `④ 足上げ頂点 (${pct}%)`;
  if (p < 0.35) return `⑤ 並進初動 (${pct}%)`;
  if (p < 0.41) return `⑥ 沈み込み並進 (${pct}%)`;
  if (p < 0.48) return `⑦ 腕の割れ (${pct}%)`;
  if (p < 0.55) return `⑧ 踏み出し着地 (${pct}%)`;
  if (p < 0.60) return `⑨ パワーL字トップ (${pct}%)`;
  if (p < 0.65) return `⑩ 最大外旋 MER (${pct}%)`;
  if (p < 0.71) return `⑪ まさに放球 (${pct}%)`;
  if (p < 0.77) return `⑫ 減速・回内 (${pct}%)`;
  if (p < 0.84) return `⑬ 腕の巻き込み (${pct}%)`;
  if (p < 0.94) return `⑭ 蹴り上げフォロー (${pct}%)`;
  return `⑮ 守備復帰 (${pct}%)`;
}

function formatBatterStageLabel(p: number): string {
  const pct = Math.round(p * 100);
  if (p <= 0.12) return `① 構え (Stance: ${pct}%)`;
  if (p <= 0.35) return `② タメ・前足上げ (Load: ${pct}%)`;
  if (p <= 0.48) return `③ トップ形成 (Top: ${pct}%)`;
  if (p <= 0.62) return `④ 踏み込み・割れ (Stride: ${pct}%)`;
  if (p <= 0.78) return `⑤ スイング加速 (Swing: ${pct}%)`;
  if (p <= 0.86) return `⑥ インパクト一閃！ (Impact: ${pct}%)`;
  if (p <= 0.94) return `⑦ 振り抜き・伸展 (Follow: ${pct}%)`;
  return `⑧ フィニッシュ (Finish: ${pct}%)`;
}

function applyDemoUniformPreset() {
  if (!match3d) return;
  const presets: Record<string, { cap: number; shirt: number; pants: number; under: number; accent: number }> = {
    SEIUN: { cap: 0x1e3a8a, shirt: 0xf8fafc, pants: 0xf8fafc, under: 0x1e3a8a, accent: 0x1e3a8a },
    CRIMSON: { cap: 0x881337, shirt: 0xfefce8, pants: 0xfefce8, under: 0x881337, accent: 0x881337 },
    SKY: { cap: 0x0c4a6e, shirt: 0xe0f2fe, pants: 0xf8fafc, under: 0x0c4a6e, accent: 0x0369a1 },
    GOLD: { cap: 0x111827, shirt: 0xffffff, pants: 0xffffff, under: 0x111827, accent: 0xb45309 },
  };
  const p = presets[demoColorPreset] || presets.SEIUN;
  match3d.setPitcherUniform({
    capColor: p.cap,
    shirtColor: p.shirt,
    pantsColor: p.pants,
    undershirtColor: p.under,
    accentColor: p.accent,
    jerseyNumber: demoJerseyNumber,
    uniformPattern: demoUniformPattern,
  });
}

/** 試合中のカードに出す顔の描き方（投手と打者） */
const tvPitcherLook = (t: LiveMatchState['teamA'], insignia: string): FaceLook => ({ size: 84, uniform: t, insignia });
const tvBatterLook = (t: LiveMatchState['teamA'], insignia: string): FaceLook => ({ size: 84, uniform: { ...t, helmetColor: t.uniform.helmetColor }, headwear: 'HELMET', insignia });

/** 3D画面を作るのを待っている試合。作る間は画面が動かないので、先に読み込み画面を出す */
let loadingMatch: LiveMatchState | null = null;

function showMatchLoading(container: HTMLElement): HTMLElement {
  const el = document.createElement('div');
  el.className = 'match-loading';
  el.innerHTML = loadingHtml('球場を準備しています');
  container.parentElement!.append(el);
  return el;
}

/** 画面に描かれるのを待つ（裏に回っている間も止まらないよう、時間でも進める） */
const nextPaint = (): Promise<void> => new Promise((done) => {
  const t = window.setTimeout(done, 250);
  requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); done(); }, 0));
});

/** 読み込み画面を出してから3D画面を作り、最初の絵が描けたら読み込み画面を消す */
async function loadMatch3D(m: LiveMatchState, container: HTMLElement): Promise<void> {
  const shown = showMatchLoading(container);
  if (loadingMatch === m) return; // 待つ間に描き直された。作るのは1度だけ
  loadingMatch = m;
  stopAutoPlay();
  await startLoading(shown);
  await nextPaint();
  await nextPaint();
  if (loadingMatch !== m) return;
  try {
    // 待つ間に試合をやめた・別の画面へ移ったときは作らない。戻ってきたときに、あらためて作る
    if (activeMatch === m && document.getElementById('match-canvas-host')) {
      mountMatch3D(true);
      match3d?.warm();
    }
  } catch (e) {
    console.error(e);
  }
  loadingMatch = null;
  await nextPaint();
  await nextPaint();
  document.querySelectorAll('.match-loading').forEach((el) => {
    el.classList.add('done');
    setTimeout(() => el.remove(), 260);
  });
}

/** 3Dキャンバスの初期化マウント（既存の3Dシーンがあれば破棄せずDOM再接続で高速＆アニメ継続） */
export function mountMatch3D(loaded = false): void {
  if (activeMatch && !activeMatch.isGameOver) sfx.enterMatch();
  updateStand();
  playResultJingle();
  // 球場を見ている間は3D画面を貸し出している。閉じたときに描き直して戻す
  if (!activeMatch) bindOpponentScreen();
  if (!match3d && !loaded && activeMatch && (matchScreenState === 'LIVE_3D' || isOpening()) && !isStadiumViewerOpen()) {
    const host = document.getElementById('match-canvas-host');
    if (host) {
      bindVolumeSlider();
      void loadMatch3D(activeMatch, host);
      return;
    }
  }
  // 投球は自動。高速だけは、一時停止したまま待てる
  if (activeMatch && matchScreenState === 'LIVE_3D' && activeMatch.speed !== 'FAST' && !activeMatch.isGameOver && autoPlayTimer === null) startAutoPlay();
  bindVolumeSlider();
  if ((matchScreenState !== 'LIVE_3D' && !isOpening()) || isStadiumViewerOpen()) return;

  const container = document.getElementById('match-canvas-host');
  if (!container || !activeMatch) return;

  // グラフィック処理が落ちたまま戻らないときは、3D画面を作り直す
  if (match3d?.isLost() && !isAnimating) {
    match3d.dispose();
    match3d = null;
  }

  if (match3d) {
    if (match3d.renderer.domElement.parentNode !== container) {
      container.appendChild(match3d.renderer.domElement);
    }
    match3d.container = container;
    match3d.resize();
    if (isBatterDemoActive()) {
      match3d.setCameraMode('BATTER_FOCUS_VIEW');
      match3d.setBatterHandedness(batterDemoHandedness);
      match3d.setBatterForm(batterDemoForm);
      match3d.setBatterPhase(batterDemoPhase);
    } else if (!isAnimating) {
      syncMatch3DRunnerFromState();
    }
  } else {
    match3d = initMatch3D(
      container,
      activeMatch.stadium,
      activeMatch.teamA.capColor,
      activeMatch.teamB.capColor,
    );
    prepareFaces([activeMatch.teamA, activeMatch.teamB].flatMap((t) => [
      [t.pitcher.player, tvPitcherLook(t, t.name.slice(0, 1))] as const,
      ...t.lineup.map((p) => [p, tvBatterLook(t, t.name.slice(0, 1))] as const),
    ]));
    match3d.setAttendance(debugCrowd ?? (debugMatch ? undefined : fixture?.crowd));

    if (isBatterDemoActive()) {
      match3d.setCameraMode('BATTER_FOCUS_VIEW');
      match3d.setBatterHandedness(batterDemoHandedness);
      match3d.setBatterForm(batterDemoForm);
      match3d.setBatterPhase(batterDemoPhase);
    } else {
      match3d.setPitcherForm(demoForm);
      match3d.setCameraMode(demoCameraMode);
      match3d.setPitcherModifiers(demoModifiers);
      match3d.setPlaybackSpeed(speedRate(activeMatch.speed));
      match3d.setStrikeZoneVisible(strikeZoneOn);
      match3d.setPitcherColorMaskMode(demoColorMaskMode);
      match3d.setPitcherPhase(demoPhase);
      syncMatch3DRunnerFromState();
    }
  }
  if (isOpening()) {
    playOpeningScene(activeMatch);
    return;
  }
  match3d.setScoreboardView(isBoardOnly());
  if (isBoardOnly()) match3d.setScoreboard(stadiumScoreboardData(activeMatch));
  runBatterIntroIfNeeded();

  // リアルタイムスライダーイベントのバインド
  const phaseSlider = document.getElementById('pb-phase-slider') as HTMLInputElement | null;
  const phaseLabel = document.getElementById('pb-phase-label');
  if (phaseSlider) {
    phaseSlider.addEventListener('input', () => {
      const p = parseInt(phaseSlider.value, 10) / 100;
      demoPhase = p;
      isAnimating = false;
      match3d?.setPitcherPhase(p);
      if (phaseLabel) phaseLabel.textContent = formatStageLabel(p);
    });
  }

  // 打者スイングスライダーのバインド
  const bbForm = document.getElementById('bb-form-select') as HTMLSelectElement | null;
  bbForm?.addEventListener('change', () => {
    batterDemoForm = bbForm.value as BattingFormId;
    match3d?.setBatterForm(batterDemoForm);
  });

  const bbSlider = document.getElementById('bb-scrub-slider') as HTMLInputElement | null;
  const bbLabel = document.getElementById('bb-phase-label');
  const bbVal = document.getElementById('bb-slider-val');
  if (bbSlider) {
    bbSlider.addEventListener('input', () => {
      const p = parseFloat(bbSlider.value);
      batterDemoPhase = p;
      match3d?.setBatterPhase(p);
      batterStageLabel = formatBatterStageLabel(p);
      if (bbLabel) bbLabel.textContent = batterStageLabel;
      if (bbVal) bbVal.textContent = `${(p * 100).toFixed(0)}% (Frame ${Math.round(p * 95)})`;
    });
  }

  const bindModSlider = (
    id: string,
    valId: string,
    applyFn: (num: number) => string
  ) => {
    const el = document.getElementById(id) as HTMLInputElement | null;
    const valEl = document.getElementById(valId);
    if (!el) return;
    el.addEventListener('input', () => {
      const txt = applyFn(parseFloat(el.value));
      if (valEl) valEl.textContent = txt;
      match3d?.setPitcherModifiers(demoModifiers);
    });
  };

  bindModSlider('pb-mod-leg', 'pb-mod-leg-val', (v) => {
    demoModifiers.legLiftHeight = v / 100;
    return `${Math.round(v)}%`;
  });
  bindModSlider('pb-mod-sink', 'pb-mod-sink-val', (v) => {
    demoModifiers.pelvisSinkDepth = v / 100;
    return `${Math.round(v)}%`;
  });
  bindModSlider('pb-mod-arm', 'pb-mod-arm-val', (v) => {
    demoModifiers.armSlotOffsetDeg = v;
    return `${v >= 0 ? '+' : ''}${Math.round(v)}°`;
  });
  bindModSlider('pb-mod-tilt', 'pb-mod-tilt-val', (v) => {
    demoModifiers.torsoTiltOffsetDeg = v;
    return `${v >= 0 ? '+' : ''}${Math.round(v)}°`;
  });

  // 投手パラメータスライダーのバインド
  const pitcherSliders = document.querySelectorAll('input[data-act="pitcher-param-slider"]');
  pitcherSliders.forEach((sl) => {
    sl.addEventListener('input', (e) => {
      const inputEl = e.currentTarget as HTMLInputElement;
      const param = inputEl.getAttribute('data-param') as keyof PitcherDevParams;
      if (param && param in devPitcherParams) {
        (devPitcherParams as any)[param] = parseInt(inputEl.value, 10);
        syncDevPitcherToLiveMatch();
        requestRender();
      }
    });
  });

  // 全球場プルダウン切替
  const stadiumSelectEl = document.getElementById('lab-stadium-select') as HTMLSelectElement | null;
  if (stadiumSelectEl) {
    stadiumSelectEl.addEventListener('change', () => {
      applyLabStadiumByKey(stadiumSelectEl.value);
    });
  }

  // 打球＆走塁ラボ スライダーのバインド
  const bindLabSlider = (
    id: string,
    valId: string,
    onInput: (val: number) => string
  ) => {
    const el = document.getElementById(id) as HTMLInputElement | null;
    const valEl = document.getElementById(valId);
    if (!el) return;
    el.addEventListener('input', () => {
      const txt = onInput(parseFloat(el.value));
      if (valEl) valEl.textContent = txt;
    });
  };
  bindLabSlider('lab-exit-v', 'lab-exit-v-val', (v) => {
    devPhysicsTest.exitVelocityKmh = Math.round(v);
    return `${devPhysicsTest.exitVelocityKmh}km/h`;
  });
  bindLabSlider('lab-launch-ang', 'lab-launch-ang-val', (v) => {
    devPhysicsTest.launchAngleDeg = Math.round(v);
    return `${devPhysicsTest.launchAngleDeg}°`;
  });
  bindLabSlider('lab-spray-ang', 'lab-spray-ang-val', (v) => {
    devPhysicsTest.sprayAngleDeg = Math.round(v);
    return `${devPhysicsTest.sprayAngleDeg > 0 ? '+' : ''}${devPhysicsTest.sprayAngleDeg}°`;
  });
  bindLabSlider('lab-run-speed', 'lab-run-speed-val', (v) => {
    devPhysicsTest.runnerSpeed = Math.round(v);
    updateLabRunReadoutDOM();
    return `${devPhysicsTest.runnerSpeed}`;
  });
  bindLabSlider('lab-run-accel', 'lab-run-accel-val', (v) => {
    devPhysicsTest.runnerAccel = Math.round(v);
    updateLabRunReadoutDOM();
    return `${devPhysicsTest.runnerAccel}`;
  });
  bindLabSlider('lab-run-reaction', 'lab-run-reaction-val', (v) => {
    devPhysicsTest.runnerReaction = Math.round(v);
    updateLabRunReadoutDOM();
    return `${devPhysicsTest.runnerReaction}`;
  });
  bindLabSlider('lab-def-reaction', 'lab-def-reaction-val', (v) => {
    devPhysicsTest.fielderReaction = Math.round(v);
    devPhysicsTest.applyDefenseToAllFielders = true;
    syncMatch3DRunnerFromState();
    updateLabDefenseReadoutDOM();
    return `${devPhysicsTest.fielderReaction}`;
  });
  bindLabSlider('lab-def-fielding', 'lab-def-fielding-val', (v) => {
    devPhysicsTest.fielderFielding = Math.round(v);
    devPhysicsTest.applyDefenseToAllFielders = true;
    syncMatch3DRunnerFromState();
    updateLabDefenseReadoutDOM();
    return `${devPhysicsTest.fielderFielding}`;
  });
  bindLabSlider('lab-def-arm', 'lab-def-arm-val', (v) => {
    devPhysicsTest.fielderArm = Math.round(v);
    devPhysicsTest.applyDefenseToAllFielders = true;
    syncMatch3DRunnerFromState();
    updateLabDefenseReadoutDOM();
    return `${devPhysicsTest.fielderArm}`;
  });
  bindLabSlider('lab-def-control', 'lab-def-control-val', (v) => {
    devPhysicsTest.fielderControl = Math.round(v);
    devPhysicsTest.applyDefenseToAllFielders = true;
    syncMatch3DRunnerFromState();
    updateLabDefenseReadoutDOM();
    return `${devPhysicsTest.fielderControl}`;
  });
  bindLabSlider('lab-def-guts', 'lab-def-guts-val', (v) => {
    devPhysicsTest.fielderGuts = Math.round(v);
    devPhysicsTest.applyDefenseToAllFielders = true;
    syncMatch3DRunnerFromState();
    updateLabDefenseReadoutDOM();
    return `${devPhysicsTest.fielderGuts}`;
  });
}

// ---------------------------------------------------------------------------
// アクションハンドラ登録
// ---------------------------------------------------------------------------

registerActions({
  // 練習試合を最初から：相手選びを開く（公式戦の日は、公式戦が先）
  'start-demo-match': () => {
    if (heldByMatch()) return;
    if (!matchToday(game())) clearMatch();
    go('match');
  },

  'opp-decide': () => {
    const opponent = pickedOpponent();
    if (!opponent) return;
    // 同じ相手を選び直したときは、名簿も球場もそのまま使う
    if (currentFixture()?.opponent.id !== opponent.id) {
      fixture = practiceFixture(opponent);
    }
    matchScreenState = 'PRE_ORDER';
    requestRender();
  },

  'prematch-opponent': () => {
    matchScreenState = 'OPPONENT';
    requestRender();
    showPicked();
  },

  'prematch-order': () => {
    matchScreenState = 'PRE_ORDER';
    requestRender();
  },

  'prematch-confirm': () => {
    lineupPick.clear();
    const f = currentFixture();
    // 先攻・後攻が決まっていなければ、先にじゃんけんをする
    matchScreenState = f && !viewerUrl && currentToss(f)?.first === undefined ? 'TOSS' : 'CONFIRM';
    requestRender();
  },

  // 手も選んだ番も、その場で保存する（開き直しても、出し直せない）
  'toss-hand': (el) => {
    const f = currentFixture();
    if (!f) return;
    throwHand(clubGame(), luckOf(f.opponent.id), el.dataset.hand as Hand);
    touch();
    requestRender();
  },
  'toss-turn': (el) => {
    const f = currentFixture();
    if (!f) return;
    chooseTurn(clubGame(), luckOf(f.opponent.id), el.dataset.first === '1');
    touch();
    requestRender();
  },
  'toss-done': () => {
    matchScreenState = 'CONFIRM';
    requestRender();
  },

  'opening-next': () => {
    match3d?.skipOpeningShot();
  },

  'opening-skip': () => {
    match3d?.endOpening();
  },

  'start-playball': () => {
    if (heldByMatch()) return;
    if (game().club) return startExhibitionMatch();
    const f = currentFixture();
    rivalBefore(f, isOfficial(f), () => playHuddle(f, () => startExhibitionMatch()));
  },

  // タイトルの「つづきから」。試合の途中なら、そこから始めるかをたずねる
  'title-continue': () => {
    const held = suspendedInfo(game());
    tellLost();
    if (held) openModal(continueHtml(held));
    else go('main');
  },

  'resume-match': () => {
    closeModal();
    resumeMatch();
  },

  // 中断：保存してから試合を片付け、タイトルへ戻る。保存できないときは、試合を続ける
  'suspend-match': () => {
    if (!activeMatch || activeMatch.isGameOver || isAnimating) return;
    if (!saveMatch()) return toast('端末の空きが足りず、保存できませんでした。試合はこのまま続けられます');
    clearMatch();
    go('title');
    toast('試合を保存して中断しました');
  },

  'abandon-ask': () => {
    const held = suspendedInfo(game());
    if (held) openModal(abandonHtml(held));
  },
  'abandon-match': () => {
    closeModal();
    dropSuspended();
    clearMatch();
    go('main');
  },

  // 能力の一覧で押した選手を選んで、スタメンの画面に戻る
  'po-open-row': (el) => {
    lineupPick.clear();
    lineupPick.starter(Number(el.dataset.idx));
    setSubScreen(false);
    requestRender();
  },

  'toggle-tactics-drawer': () => {
    isTacticsDrawerOpen = !isTacticsDrawerOpen;
    if (!isTacticsDrawerOpen) {
      pauseNote = '';
      saveMatch();
    }
    requestRender();
  },

  'close-tactics-bg': (el, ev) => {
    if (ev.target === el) actions['toggle-tactics-drawer'](el, ev);
  },

  // プレーの途中なら、その1球が終わってからタイムになる（もう一度押すと取り消し）
  'call-time': () => {
    if (!activeMatch || activeMatch.isGameOver) return;
    isTacticsDrawerOpen = false;
    if (isAnimating || inningChangeBoard) timeCalled = !timeCalled;
    else openTime('MENU');
    requestRender();
  },

  'time-view': (el) => {
    openTime(el.dataset.view as TimeView);
    if (activeMatch) runBase = (['b3', 'b2', 'b1'] as const).find((b) => activeMatch!.bases[b]) ?? 'b1';
    requestRender();
  },

  'time-back': () => {
    if (timeView === 'MENU') closeTime();
    else openTime('MENU');
    requestRender();
  },

  'time-close': () => {
    closeTime();
    // 「タイム」で決めた交代と指示も残す
    saveMatch();
    requestRender();
  },

  'run-base': (el) => {
    runBase = el.dataset.base as keyof LiveBases;
    requestRender();
  },

  'close-inning-board': () => {
    if (!inningChangeBoard) return;
    if (inningChangeAutoTimer !== null) {
      clearTimeout(inningChangeAutoTimer);
      inningChangeAutoTimer = null;
    }
    inningChangeBoard = null;
    requestRender();
  },

  'step-pitch': (_btn: HTMLElement, ev?: Event) => {
    sfx.unlock();
    // 自動で進めているときの合図では飛ばさない。人が押したときだけ
    if (isAnimating && ev?.isTrusted && match3d?.skipHomeRun()) {
      sfx.stopJust();
      return;
    }
    // 塁審に確かめている間に押したら、判定まで飛ばす
    if (isAnimating && ev?.isTrusted && match3d?.skipAppeal()) return;
    if (isOpening()) {
      match3d?.skipOpeningShot();
      return;
    }
    if (changeScene) {
      match3d?.skipSubstitution();
      return;
    }
    if (gameSet) {
      actions['skip-game-set'](document.body, new Event('click'));
      return;
    }
    if (!activeMatch || isAnimating || activeMatch.isGameOver || inningChangeBoard || timeView || isTacticsDrawerOpen) return;
    if (activeMatch.speed === 'FAST') {
      actions['toggle-autoplay'](document.body, new Event('click'));
      return;
    }
    if (video ? showVideoScene() : askPitcher(activeMatch) || announceChanges(activeMatch) || showWaitingMessenger(activeMatch) || announceMessenger(activeMatch)) return;
    pauseNote = '';
    isAnimating = true;
    batterDemoPoseLocked = false; // 次の1球で、打者デモの姿勢を解除して通常の試合に戻す

    const curBattingTeam = activeMatch.isBottom ? activeMatch.teamB : activeMatch.teamA;
    const curBatter = curBattingTeam.lineup[curBattingTeam.currentBatterIndex % curBattingTeam.lineup.length];
    syncMatch3DRunnerFromState(curBatter);

    const before = { inning: activeMatch.inning, scoreA: activeMatch.scoreA, scoreB: activeMatch.scoreB, bases: { ...activeMatch.bases } };
    const prevOuts = activeMatch.outs;
    const prevInning = activeMatch.inning;
    const prevIsBottom = activeMatch.isBottom;
    const prevRisp = Boolean(activeMatch.bases.b2 || activeMatch.bases.b3);
    const prevCloseScore = Math.abs(activeMatch.scoreA - activeMatch.scoreB) <= 2;

    const lead = (activeMatch.scoreA - activeMatch.scoreB) * (prevIsBottom ? -1 : 1);
    heldView = holdView(activeMatch);
    demoScene = null;
    const lookSeed = lookSeedOf(activeMatch);
    film('BEFORE', activeMatch);
    if (!riggedRng && !video) manageCpuTactics(activeMatch, matchRng);
    const prevBases = { ...activeMatch.bases };
    const outcome = video ? takeFrame(video.player.next()).outcome! : stepPitch(activeMatch, riggedRng ?? matchRng);
    film('PITCH', activeMatch, { outcome });
    riggedRng = null;
    const playing = activeMatch;
    const sideOver = activeMatch.isGameOver || activeMatch.inning !== prevInning || activeMatch.isBottom !== prevIsBottom;
    // チェンジと試合終了では、投球の画面へ戻さず、そのまま次の画面へつなぐ。TV中継で打者が替わるときも、前の打者の投球画面をはさまずにアップへつなぐ
    const nextUp = !activeMatch.isGameOver && batterUp(activeMatch).id !== curBatter.id ? batterUp(activeMatch) : null;
    const holdEnd = sideOver || (nextUp !== null && currentInPlayCameraStyle === 'TV_BROADCAST');
    settleMatch(activeMatch);
    // 結果を画面に出す前に残す。途中でアプリを閉じても、この1球は投げ直せない
    saveMatch();
    const isImportantFinalOut =
      outcome.outsAdded > 0 &&
      (activeMatch.isGameOver ||
        (prevOuts + outcome.outsAdded >= 3 && ((prevInning >= 8 && prevCloseScore) || (prevRisp && prevCloseScore))));
    setScoringPlay(activeMatch, outcome, lead, prevIsBottom, curBatter.id);
    liveRunProgressState = null;

    // トラッキングデータの更新 (Statcast仕様)
    trackingData = trackingOf(outcome);

    // 表示は triggerContactFeedback（バットに当たった瞬間）まで待つ
    const onRunProgress = (state: LiveRunProgress) => {
      showRunProgress(state);
    };

    if (match3d) {
      startPitchSound();
      match3d.playPitchAnimation(
        outcome,
        async () => {
          liveRunProgressState = null;
          if (pendingCalloutPromise) {
            await pendingCalloutPromise;
            pendingCalloutPromise = null;
          }
          if (nextUp) await prepareBatter(nextUp);
          // チェンジのスコア表を出し終えるまで、次の投球は受け付けない
          setTimeout(() => activeMatch === playing && playShowcaseAfter(playing, outcome, { isBottom: prevIsBottom, inning: prevInning, batterId: curBatter.id, bases: prevBases }, () => {
            isAnimating = false;
            isTrackingVisible = false;
            updateTrackingCardDOM(false);
            if (holdEnd) match3d?.settlePlay();
            setInPlayView(false);
            if (activeMatch?.isGameOver) {
              const m = activeMatch;
              stopAutoPlay();
              inningChangeBoard = null;
              const winner = m.winnerTeamId === m.teamA.id ? m.teamA : m.teamB;
              if (video && isPractice()) return closeVideo();
              if (isPractice()) {
                matchScreenState = 'RESULT';
                requestRender();
                return;
              }
              // 点を取って決めても、リードを広げたコールドは本塁で喜んでいないので、マウンドに集まる
              const [final, walkOff] = [m.roundName === FINAL_ROUND, scoringPlay?.walkOff === true];
              playGameSetScene(m, winner, final, walkOff, () => playClosingScene(m, winner, final, walkOff, () => showResult(m)));
              return;
            } else if (
              activeMatch &&
              activeMatch.speed !== 'FAST' &&
              (activeMatch.inning !== prevInning || activeMatch.isBottom !== prevIsBottom)
            ) {
              // チェンジ（イニング交代）発生 → 球場の得点板を大写しにする
              currentRadarPitch = null; // 前の回の球速と球種を残さない
              inningChangeBoard = {
                endedInning: prevInning,
                endedIsBottom: prevIsBottom,
                nextInning: activeMatch.inning,
                nextIsBottom: activeMatch.isBottom,
              };
              if (inningChangeAutoTimer !== null) {
                clearTimeout(inningChangeAutoTimer);
                inningChangeAutoTimer = null;
              }
              if (autoPlayTimer !== null) {
                inningChangeAutoTimer = window.setTimeout(() => {
                  inningChangeAutoTimer = null;
                  if (inningChangeBoard) {
                    inningChangeBoard = null;
                    requestRender();
                  }
                }, INNING_BOARD_MS / Math.sqrt(speedRate(activeMatch.speed)));
              }
            }
            if (activeMatch && match3d) {
              match3d.setBaseRunners(activeMatch.bases, runnerNumbers(activeMatch));
            }
            requestRender();
          }), 200 / speedRate(activeMatch?.speed));
        },
        (out) => {
          triggerContactFeedback(out);
        },
        onRunProgress,
        {
          ...(isImportantFinalOut ? { isFinalOut: true } : {}),
          holdEnd,
          strikeout: griefOf(strikeoutScene(before, outcome, sideOver, ((look) => () => look.next())(new Rng(`${lookSeed}/strikeout`)), lastGrief), prevIsBottom),
          lookSeed,
          ...playCallbacks(),
        }
      );
    } else {
      triggerContactFeedback(outcome);
      pendingCalloutPromise = triggerResolvedCallout(outcome).then(() => (outcome.runsScored > 0 ? showScoreCallout() : undefined));
      pendingCalloutPromise.then(() => {
        pendingCalloutPromise = null;
        // チェンジのスコア表を出し終えるまで、次の投球は受け付けない
        setTimeout(() => {
          isAnimating = false;
          isTrackingVisible = false;
          updateTrackingCardDOM(false);
          if (activeMatch?.isGameOver) {
            stopAutoPlay();
            showResult(activeMatch);
          }
          requestRender();
        }, 200 / speedRate(activeMatch?.speed));
      });
    }
  },

  'trigger-demo': (btn: HTMLElement) => {
    if (isAnimating || !match3d) return;
    // 球審の確認では、パネルが球審を隠すので先に閉じる
    if (btn.dataset.umpire && isFormEditorOpen) actions['toggle-form-editor'](btn, new Event('click'));
    const targetEl = btn.closest('[data-pitch]') as HTMLElement | null;
    const pType = ((targetEl?.dataset.pitch || btn.dataset.pitch || 'FOUR_SEAM')) as 'FOUR_SEAM' | 'SLIDER' | 'CURVE' | 'FORK';
    const isHit = (targetEl?.dataset.hit || btn.dataset.hit) === 'true';

    isAnimating = true;
    heldView = null;
    scoringPlay = null;
    demoScene = null;
    if (isHit) {
      trackingData = {
        pitch: 'ストレート', speed: '148 km/h', exit: '154 km/h', angle: '14°', far: '',
      };
    }

    match3d.playDemoPitch(
      pType,
      isHit,
      async () => {
        liveRunProgressState = null;
        if (pendingCalloutPromise) {
          await pendingCalloutPromise;
          pendingCalloutPromise = null;
        }
        isAnimating = false;
        isTrackingVisible = false;
        updateTrackingCardDOM(false);
        requestRender();
      },
      (out) => {
        triggerContactFeedback(out);
      },
      false,
      (state) => {
        showRunProgress(state);
      },
      {
        umpireShow: btn.dataset.umpire as ShowyStrike | 'STRIKE' | undefined,
        ...playCallbacks(),
      }
    );
  },

  'trigger-demo-foul': () => {
    playSyntheticDemoOutcome({
      pitchType: 'ストレート',
      speedKmh: 146,
      ballResult: 'FOUL',
      runsScored: 0,
      outsAdded: 0,
      description: 'スタンドへ切れるファウル',
      tracking: {
        pitchType: 'ストレート',
        pitchSpeedKmh: 146,
        pitchZone: 'CENTER',
        exitVelocityKmh: 136,
        launchAngleDeg: 26,
        trajectoryType: 'FLY',
      },
    });
  },

  'trigger-demo-groundout': () => {
    playSyntheticDemoOutcome({
      pitchType: 'ストレート',
      speedKmh: 145,
      ballResult: 'IN_PLAY',
      runsScored: 0,
      outsAdded: 1,
      inPlayOutcome: 'GROUNDOUT',
      description: 'ショートゴロ！一塁へ送球アウト！',
      tracking: {
        pitchType: 'ストレート',
        pitchSpeedKmh: 145,
        pitchZone: 'LOW_OUT',
        exitVelocityKmh: 142,
        launchAngleDeg: -4,
        trajectoryType: 'GROUNDER',
      },
    });
  },

  'trigger-demo-double': () => {
    playSyntheticDemoOutcome({
      pitchType: 'スライダー',
      speedKmh: 134,
      ballResult: 'IN_PLAY',
      runsScored: 0,
      outsAdded: 0,
      inPlayOutcome: '2B',
      description: '左中間を破る痛烈な二塁打！SSカット＆2B二塁カバー！',
      tracking: {
        pitchType: 'スライダー',
        pitchSpeedKmh: 134,
        pitchZone: 'LOW_OUT',
        exitVelocityKmh: 158,
        launchAngleDeg: 19,
        trajectoryType: 'LINER',
        sprayAngleDeg: -22,
      } as any,
    });
  },

  'trigger-demo-double-right': () => {
    playSyntheticDemoOutcome({
      pitchType: 'シュート',
      speedKmh: 138,
      ballResult: 'IN_PLAY',
      runsScored: 0,
      outsAdded: 0,
      inPlayOutcome: '2B',
      description: '右中間を破る痛烈な長打！2B第1中継＆SS二塁カバー＆P本塁バックアップ！',
      tracking: {
        pitchType: 'シュート',
        pitchSpeedKmh: 138,
        pitchZone: 'LOW_IN',
        exitVelocityKmh: 156,
        launchAngleDeg: 18,
        trajectoryType: 'LINER',
        sprayAngleDeg: 24,
      } as any,
    });
  },

  'trigger-demo-dp': () => {
    playSyntheticDemoOutcome({
      pitchType: 'ツーシーム',
      speedKmh: 141,
      ballResult: 'IN_PLAY',
      runsScored: 0,
      outsAdded: 2,
      inPlayOutcome: 'DOUBLE_PLAY',
      description: '二遊間へのゴロ！セカンド経由一塁へ送球、併殺成立！',
      tracking: {
        pitchType: 'ツーシーム',
        pitchSpeedKmh: 141,
        pitchZone: 'LOW_IN',
        exitVelocityKmh: 144,
        launchAngleDeg: -5,
        trajectoryType: 'GROUNDER',
      },
    });
  },

  'trigger-demo-final-out': () => {
    playSyntheticDemoOutcome(
      {
        pitchType: 'ストレート',
        speedKmh: 147,
        ballResult: 'IN_PLAY',
        runsScored: 0,
        outsAdded: 1,
        inPlayOutcome: 'GROUNDOUT',
        description: '最終打者をショートゴロに仕留めた！一塁送球アウトで試合終了！',
        tracking: {
          pitchType: 'ストレート',
          pitchSpeedKmh: 147,
          pitchZone: 'LOW_OUT',
          exitVelocityKmh: 138,
          launchAngleDeg: -6,
          trajectoryType: 'GROUNDER',
        },
      },
      { isFinalOut: true }
    );
  },

  'test-sound': (el) => sfx.playSample((el.dataset.kind ?? 'EFFECT') as VolumeKind),

  'toggle-sound': () => {
    const isMuted = sfx.toggleMute();
    if (!isMuted) {
      sfx.playSample('EFFECT');
    }
    requestRender();
    toast(isMuted ? '🔇 音声をミュートしました' : '🔊 音声をオンにしました（甲陽園効果音）');
  },

  'open-stadium-viewer': () => {
    if (!match3d) return;
    if (isAnimating) {
      toast('プレーが終わってから開いてください');
      return;
    }
    if (isFormEditorOpen) actions['toggle-form-editor'](document.body, new Event('click'));
    openStadiumViewer(match3d, requestRender);
  },

  'toggle-form-editor': () => {
    isFormEditorOpen = !isFormEditorOpen;
    if (isFormEditorOpen) {
      batterDemoPoseLocked = false;
      syncDevPitcherToLiveMatch();
    } else if (devModalActiveTab === 'BATTER_EDITOR') {
      // 打者デモを閉じても、選んだ姿勢を残す（次の1球で解除）
      batterDemoPoseLocked = true;
    }
    requestRender();
  },

  'toggle-pitch-easing': () => {
    const nextState = !isRealisticPitchEasingActive;
    setRealisticPitchEasing(nextState);
    if (match3d) {
      match3d.setRealisticPitchEasing(nextState);
    }
    toast(
      nextState
        ? '🎬 投球モーションを「生体力学リアル緩急」に設定しました'
        : '🔄 投球モーションを「従来の等速直線（旧仕様）」に戻しました'
    );
    requestRender();
  },

  'set-camera-style': (el: HTMLElement) => {
    const style = CAMERA_MODES.find((x) => x.id === el.dataset.val)?.id;
    if (style) applyCameraSettings({ style });
  },

  'set-first-person': (el: HTMLElement) => {
    applyCameraSettings({ firstPersonRole: el.dataset.val as FirstPersonRole });
  },

  'set-spectator-seat': (el: HTMLElement) => {
    applyCameraSettings({ spectatorSeat: el.dataset.val as SpectatorSeat });
  },

  'trigger-demo-foul-back': () => {
    playSyntheticDemoOutcome({
      pitchType: 'ストレート',
      speedKmh: 146,
      ballResult: 'FOUL',
      runsScored: 0,
      outsAdded: 0,
      description: 'キャッチャー後方へのファールフライ！バックネット直撃！',
      tracking: {
        pitchType: 'ストレート',
        pitchSpeedKmh: 146,
        pitchZone: 'HIGH_IN',
        exitVelocityKmh: 108,
        launchAngleDeg: 42,
        trajectoryType: 'FLY',
        sprayAngleDeg: -142,
      } as any,
    });
  },

  'trigger-demo-check-swing': (btn: HTMLElement) => {
    const swung = btn.dataset.swung === '1';
    const out = btn.dataset.out === '1';
    const ask = btn.dataset.ask === '1';
    const left = btn.dataset.side === 'L';
    // 止まった所を決めて、判定は本番と同じ計算に任せる
    const checkSwing = judgeCheckSwing(swung ? (ask ? 0.855 : 0.866) : ask ? 0.834 : 0.8, 0.026, left ? 'L' : 'R');
    playSyntheticDemoOutcome({
      pitchType: 'スライダー', speedKmh: 128, ballResult: swung ? 'SWINGING_STRIKE' : 'BALL', runsScored: 0, outsAdded: out ? 1 : 0,
      description: out ? 'ハーフスイングを取られて、空振り三振！' : swung ? 'ハーフスイングを取られて、空振りストライク！' : 'ハーフスイングを止めて、ボール！',
      tracking: { pitchType: 'スライダー', pitchSpeedKmh: 128, pitchZone: 'BALL', plateX: left ? -0.42 : 0.42, plateZ: 0.42, batterSide: left ? 'L' : 'R', checkSwing },
    }, out ? { strikeout: { batter: 'SLUMP', pitcher: 'SMALL' } } : undefined, () => match3d?.setBatterHandedness(left ? 'L' : 'R'));
  },

  'set-dev-tab': (el: HTMLElement) => {
    const tab = el.getAttribute('data-tab') as DevModalTab;
    if (tab) {
      devModalActiveTab = tab;
      if (tab === 'BATTER_EDITOR') {
        match3d?.setCameraMode('BATTER_FOCUS_VIEW');
        match3d?.setBatterPhase(batterDemoPhase);
        match3d?.setBatterHandedness(batterDemoHandedness);
        match3d?.setBatterForm(batterDemoForm);
      } else if (tab === 'FORM_EDITOR') {
        match3d?.setCameraMode(demoCameraMode);
        match3d?.setPitcherPhase(demoPhase);
      } else if (tab === 'PHYSICS_LAB') {
        if (activeMatch && match3d) {
          devPhysicsTest.stadiumKey = resolveCurrentStadiumKey(match3d.getStadium());
        }
      }
      requestRender();
    }
  },

  'lab-set-stadium': (el: HTMLElement) => {
    const key = el.getAttribute('data-key') || 'practiceA';
    applyLabStadiumByKey(key);
  },

  'lab-set-cam': (el: HTMLElement) => {
    const mode = (el.getAttribute('data-mode') || 'IN_PLAY_WIDE') as CameraViewMode;
    match3d?.setCameraMode(mode);
  },

  'lab-batted-preset': (el: HTMLElement) => {
    const v = parseFloat(el.getAttribute('data-v') || '152');
    const a = parseFloat(el.getAttribute('data-a') || '18');
    const s = parseFloat(el.getAttribute('data-s') || '-12');
    devPhysicsTest.exitVelocityKmh = Math.round(v);
    devPhysicsTest.launchAngleDeg = Math.round(a);
    devPhysicsTest.sprayAngleDeg = Math.round(s);
    const syncInp = (id: string, valId: string, val: number, suffix: string, plus = false) => {
      const inp = document.getElementById(id) as HTMLInputElement | null;
      const lbl = document.getElementById(valId);
      if (inp) inp.value = String(val);
      if (lbl) lbl.textContent = `${plus && val > 0 ? '+' : ''}${val}${suffix}`;
    };
    syncInp('lab-exit-v', 'lab-exit-v-val', devPhysicsTest.exitVelocityKmh, 'km/h');
    syncInp('lab-launch-ang', 'lab-launch-ang-val', devPhysicsTest.launchAngleDeg, '°');
    syncInp('lab-spray-ang', 'lab-spray-ang-val', devPhysicsTest.sprayAngleDeg, '°', true);
  },

  'lab-set-bats': (el: HTMLElement) => {
    const b = (el.getAttribute('data-bats') || 'R') as 'R' | 'L';
    devPhysicsTest.bats = b;
    match3d?.setBatterHandedness(b);
    requestRender();
  },

  'lab-run-preset': (el: HTMLElement) => {
    devPhysicsTest.runnerSpeed = parseInt(el.getAttribute('data-sp') || '50', 10);
    devPhysicsTest.runnerAccel = parseInt(el.getAttribute('data-ac') || '50', 10);
    devPhysicsTest.runnerReaction = parseInt(el.getAttribute('data-re') || '50', 10);
    const syncRunInp = (id: string, valId: string, val: number) => {
      const inp = document.getElementById(id) as HTMLInputElement | null;
      const lbl = document.getElementById(valId);
      if (inp) inp.value = String(val);
      if (lbl) lbl.textContent = String(val);
    };
    syncRunInp('lab-run-speed', 'lab-run-speed-val', devPhysicsTest.runnerSpeed);
    syncRunInp('lab-run-accel', 'lab-run-accel-val', devPhysicsTest.runnerAccel);
    syncRunInp('lab-run-reaction', 'lab-run-reaction-val', devPhysicsTest.runnerReaction);
    updateLabRunReadoutDOM();
  },

  'lab-toggle-override': () => {
    devPhysicsTest.applyRunnerToMatch = !devPhysicsTest.applyRunnerToMatch;
    requestRender();
    toast(
      devPhysicsTest.applyRunnerToMatch
        ? '🏃 実戦の打者にもラボ走塁パラメータを適用します'
        : '🏃 実戦は各選手の個別走塁能力に戻しました'
    );
  },

  'lab-def-preset': (el: HTMLElement) => {
    devPhysicsTest.fielderReaction = parseInt(el.getAttribute('data-re') || '50', 10);
    devPhysicsTest.fielderFielding = parseInt(el.getAttribute('data-fd') || '50', 10);
    devPhysicsTest.fielderArm = parseInt(el.getAttribute('data-ar') || '50', 10);
    devPhysicsTest.fielderControl = parseInt(el.getAttribute('data-ct') || '50', 10);
    devPhysicsTest.fielderGuts = parseInt(el.getAttribute('data-gu') || '50', 10);
    devPhysicsTest.applyDefenseToAllFielders = true;
    const syncDefInp = (id: string, valId: string, val: number) => {
      const inp = document.getElementById(id) as HTMLInputElement | null;
      const lbl = document.getElementById(valId);
      if (inp) inp.value = String(val);
      if (lbl) lbl.textContent = String(val);
    };
    syncDefInp('lab-def-reaction', 'lab-def-reaction-val', devPhysicsTest.fielderReaction);
    syncDefInp('lab-def-fielding', 'lab-def-fielding-val', devPhysicsTest.fielderFielding);
    syncDefInp('lab-def-arm', 'lab-def-arm-val', devPhysicsTest.fielderArm);
    syncDefInp('lab-def-control', 'lab-def-control-val', devPhysicsTest.fielderControl);
    syncDefInp('lab-def-guts', 'lab-def-guts-val', devPhysicsTest.fielderGuts);
    syncMatch3DRunnerFromState();
    updateLabDefenseReadoutDOM();
  },

  'lab-toggle-def-override': () => {
    devPhysicsTest.applyDefenseToAllFielders = !devPhysicsTest.applyDefenseToAllFielders;
    syncMatch3DRunnerFromState();
    requestRender();
    toast(
      devPhysicsTest.applyDefenseToAllFielders
        ? '🧤 野手全員にデバッグ守備能力（反応・守備・肩・制球・冷静さ）を一括適用しました'
        : '🧤 実戦の守備能力を各選手の個別パラメータに戻しました'
    );
  },

  'lab-preview-run': (el: HTMLElement) => {
    if (!match3d || isAnimating) return;
    const angle = (el.getAttribute('data-angle') || 'SIDE') as 'SIDE' | 'FRONT_DIAG';
    isAnimating = true;
    const wasOpen = isFormEditorOpen;
    if (wasOpen) {
      isFormEditorOpen = false;
      requestRender();
    }
    match3d.setBatterRunParams({
      speed: devPhysicsTest.runnerSpeed,
      accel: devPhysicsTest.runnerAccel,
      reaction: devPhysicsTest.runnerReaction,
      bats: devPhysicsTest.bats,
    });
    match3d.playRunnerFormPreview(angle, () => {
      isAnimating = false;
      if (wasOpen) {
        isFormEditorOpen = true;
        requestRender();
      }
    });
  },

  'lab-play-batted-ball': () => {
    if (!match3d || isAnimating) return;
    isAnimating = true;
    const wasOpen = isFormEditorOpen;
    if (wasOpen) {
      isFormEditorOpen = false;
      requestRender();
    }
    isTrackingVisible = true;
    trackingData = {
      pitch: 'ストレート',
      speed: '145 km/h',
      exit: `${devPhysicsTest.exitVelocityKmh} km/h`,
      angle: `${devPhysicsTest.launchAngleDeg}° (${devPhysicsTest.sprayAngleDeg > 0 ? '+' : ''}${devPhysicsTest.sprayAngleDeg}°)`,
      far: '',
    };
    updateTrackingCardDOM(true, trackingData);

    const testQuality =
      devPhysicsTest.exitVelocityKmh >= 146
        ? 'JUST'
        : devPhysicsTest.exitVelocityKmh <= 116
          ? 'WEAK'
          : 'NORMAL';
    if (testQuality === 'JUST') sfx.playJustMeet(true);
    else sfx.playBatHit(testQuality);

    match3d.setFielderRunParams(buildUniformLabFielderMap());
    match3d.playCustomBattedBallTest({
      exitVelocityKmh: devPhysicsTest.exitVelocityKmh,
      launchAngleDeg: devPhysicsTest.launchAngleDeg,
      sprayAngleDeg: devPhysicsTest.sprayAngleDeg,
      runnerSpeed: devPhysicsTest.runnerSpeed,
      runnerAccel: devPhysicsTest.runnerAccel,
      runnerReaction: devPhysicsTest.runnerReaction,
      bats: devPhysicsTest.bats,
      onRunProgress: (state) => {
        showRunProgress(state);
      },
      onComplete: (summary) => {
        devPhysicsTest.lastSummary = summary;
        liveRunProgressState = null;
        isAnimating = false;
        isTrackingVisible = false;
        updateTrackingCardDOM(false);
        if (wasOpen) {
          isFormEditorOpen = true;
        }
        requestRender();
        const box = document.getElementById('lab-summary-box');
        if (box) box.innerHTML = formatLabSummaryHtml(summary);
      },
    });
  },

  'bb-set-cam': (el: HTMLElement) => {
    const cam = (el.getAttribute('data-cam') || 'BATTER_FOCUS_VIEW') as CameraViewMode;
    demoCameraMode = cam;
    match3d?.setCameraMode(cam);
    document.querySelectorAll('[data-act="bb-set-cam"]').forEach((btn) => {
      const b = btn as HTMLElement;
      const isAct = b.getAttribute('data-cam') === cam;
      b.style.borderColor = isAct ? '#38bdf8' : '#475569';
      b.style.background = isAct ? '#0369a1' : '#0f172a';
    });
  },

  'bb-set-hands': (el: HTMLElement) => {
    const h = (el.getAttribute('data-hands') || 'R') as 'R' | 'L';
    batterDemoHandedness = h;
    match3d?.setBatterHandedness(h);
    document.querySelectorAll('[data-act="bb-set-hands"]').forEach((btn) => {
      const b = btn as HTMLElement;
      const isAct = b.getAttribute('data-hands') === h;
      b.style.borderColor = isAct ? '#f59e0b' : '#475569';
      b.style.background = isAct ? '#78350f' : '#0f172a';
      b.style.color = isAct ? '#fef08a' : '#cbd5e1';
    });
  },

  'bb-step-phase': (el: HTMLElement) => {
    const p = parseFloat(el.getAttribute('data-phase') || '0');
    batterDemoPhase = p;
    match3d?.setBatterPhase(p);
    batterStageLabel = formatBatterStageLabel(p);
    const slider = document.getElementById('bb-scrub-slider') as HTMLInputElement | null;
    const label = document.getElementById('bb-phase-label');
    const val = document.getElementById('bb-slider-val');
    if (slider) slider.value = String(p);
    if (label) label.textContent = batterStageLabel;
    if (val) val.textContent = `${(p * 100).toFixed(0)}% (Frame ${Math.round(p * 95)})`;
  },

  'bb-play-motion': (el: HTMLElement) => {
    if (!match3d) return;
    const sp = parseFloat(el.getAttribute('data-speed') || '1.0');
    const slider = document.getElementById('bb-scrub-slider') as HTMLInputElement | null;
    const label = document.getElementById('bb-phase-label');
    const val = document.getElementById('bb-slider-val');

    match3d.playBatterSwingPreview(
      sp,
      (p) => {
        batterDemoPhase = p;
        if (slider) slider.value = String(p);
        const lbl = formatBatterStageLabel(p);
        if (label) label.textContent = lbl;
        if (val) val.textContent = `${(p * 100).toFixed(0)}% (Frame ${Math.round(p * 95)})`;
      },
      () => {
        // 再生完了
      }
    );
  },

  'apply-pitcher-preset': (el: HTMLElement) => {
    const preset = el.getAttribute('data-preset');
    if (preset === 'BALANCED') {
      devPitcherParams = { arm: 50, form: 50, control: 50, breaking: 50, stamina: 50, guts: 50, condition: 0, throws: 'R' };
    } else if (preset === 'ACE') {
      devPitcherParams = { arm: 85, form: 80, control: 75, breaking: 75, stamina: 80, guts: 75, condition: 2, throws: 'R' };
    } else if (preset === 'WILD') {
      devPitcherParams = { arm: 95, form: 85, control: 20, breaking: 30, stamina: 65, guts: 80, condition: 0, throws: 'R' };
    } else if (preset === 'CRAFTY') {
      devPitcherParams = { arm: 40, form: 45, control: 85, breaking: 80, stamina: 70, guts: 65, condition: 1, throws: 'L' };
    }
    syncDevPitcherToLiveMatch();
    requestRender();
  },

  'toggle-dev-pitcher-throws': () => {
    devPitcherParams.throws = devPitcherParams.throws === 'R' ? 'L' : 'R';
    syncDevPitcherToLiveMatch();
    requestRender();
  },

  'run-9inn-simulation': () => {
    devSimResult = simulateNineInnings(devPitcherParams);
    requestRender();
  },

  'run-5inn-simulation': () => {
    devSimResult = simulateNineInnings(devPitcherParams);
    requestRender();
  },

  'run-10match-simulation': () => {
    devSimResult = simulateMultipleMatches(devPitcherParams, 10, 9);
    requestRender();
  },

  'test-callout': (btn: HTMLElement) => {
    const kind = (btn.getAttribute('data-kind') || 'STRIKEOUT') as CalloutKind;
    // ホームランは、runs（打点）と lead（打つ前の点差）で文字が変わる
    const mainText = kind === 'HOMERUN' ? homerunText(Number(btn.dataset.runs ?? 1), Number(btn.dataset.lead ?? 0), btn.dataset.walkoff === '1') : undefined;
    calloutOverlay.showCallout(kind, { mainText });
  },

  // 開発用：試合の状況に関係なく、緊迫の場面の寄りだけを見る
  'test-tension': (btn: HTMLElement) => {
    if (!activeMatch || !match3d || isAnimating) return;
    if (isFormEditorOpen) actions['toggle-form-editor'](btn, new Event('click'));
    const { b1, b2, b3 } = activeMatch.bases;
    match3d.playTension(btn.dataset.cuts ? (btn.dataset.cuts.split(',') as TensionCut[]) : btn.dataset.kind === 'pray' ? ['PRAY_ATTACK', 'PRAY_DEFENSE'] : ['PITCHER', 'BATTER', ...(b1 || b2 || b3 ? ['RUNNER' as const] : []), 'PITCHER_BACK'], activeMatch.isBottom, showTeamsOf(activeMatch));
    if (!match3d.isTensionActive()) toast('学校のグラウンドでは、祈る生徒は出ません');
  },
  // 開発用：走者と作戦を決め、ねらった結果になる1球を探して再生する
  'test-tactic': (btn: HTMLElement) => {
    const m = activeMatch;
    if (!m || !match3d || isAnimating) return;
    const { tactic = 'NORMAL', third = 'NORMAL', bases = '', want = '' } = btn.dataset;
    const on = (n: string, p: Player) => (bases.includes(n) ? p : null);
    m.isBottom = m.teamB.isPlayerTeam;
    if (m.isBottom && !m.lineScoreB.length) m.lineScoreB.push(0);
    const { lineup } = m.isBottom ? m.teamB : m.teamA;
    Object.assign(m, { balls: Number(btn.dataset.balls ?? 0), strikes: Number(btn.dataset.strikes ?? 0), outs: Number(btn.dataset.outs ?? (bases.includes('3') ? 1 : 0)), offenseTactic: tactic, thirdRunner: third, cpuAlert: Boolean(btn.dataset.alert), bases: { b1: on('1', lineup[6]), b2: on('2', lineup[7]), b3: on('3', lineup[8]) } });
    m.teamA.currentBatterIndex = m.teamB.currentBatterIndex = 0;
    if (want === 'appeal') {
      const at = lineup.findIndex((p) => p.bats === (btn.dataset.side ?? 'R'));
      if (at >= 0) (m.isBottom ? m.teamB : m.teamA).currentBatterIndex = at;
    }
    // エンタイトル二塁打は、非力な打者ではまず出ない
    if (want === 'ground') lineup[0] = { ...lineup[0], abilities: { ...lineup[0].abilities, power: 75, contact: 80 } };
    // inning=9 なら、同点の9回裏（アウトになればタイブレーク）。pinch=1 なら、投手の打順に代打を出したところ
    const inning = Number(btn.dataset.inning);
    if (inning) {
      const zeros = Array.from({ length: inning }, (_, i) => (i ? 0 : 2));
      Object.assign(m, { inning, scoreA: 2, scoreB: 2, lineScoreA: [...zeros], lineScoreB: [...zeros] });
    }
    // lead=-1 なら、攻撃側が1点負けている8回
    if (btn.dataset.lead) {
      const [mine, foe] = [Math.max(0, Number(btn.dataset.lead)), Math.max(0, -Number(btn.dataset.lead))];
      const line = (v: number, n: number) => Array.from({ length: n }, (_, i) => (i ? 0 : v));
      const [scoreA, scoreB] = m.isBottom ? [foe, mine] : [mine, foe];
      Object.assign(m, { inning: 8, scoreA, scoreB, lineScoreA: line(scoreA, 8), lineScoreB: line(scoreB, m.isBottom ? 8 : 7) });
    }
    // walkoff=1 なら9回裏にして、決着のつく本塁打を見る
    if (btn.dataset.walkoff && m.isBottom) Object.assign(m, { inning: 9, lineScoreA: [m.scoreA, ...Array(8).fill(0)], lineScoreB: [m.scoreB, ...Array(8).fill(0)] });
    if (btn.dataset.pinch) {
      const mine = m.isBottom ? m.teamB : m.teamA;
      const slot = Math.max(0, mine.lineupPositions.indexOf('DH'));
      mine.lineup[slot] = mine.pitcher.player;
      mine.lineupPositions[slot] = 'P';
      const out = mine.pitcher.player;
      const sub = mine.bench.find((p) => p.position !== 'P')!;
      if (pinchHit(m, mine.id, slot, sub.id)) movesOf(m).push({ kind: 'PINCH_HIT', team: mine, out, in: sub });
      takeMoves(m);
    }
    if (inning || btn.dataset.pinch) {
      debugHold = false;
      startAutoPlay();
    }
    const hit = (o: PitchOutcome): boolean => {
      const { runnerMoves: moves = [], steal, doubledOff } = o.tracking;
      const res = o.inPlayOutcome;
      switch (want) {
        case 'sac': return res === 'SAC_BUNT';
        case 'lead': return moves.some((x) => x.out && x.from === 1 && x.to === 2) && res === 'GROUNDOUT';
        case 'foul': return o.ballResult === 'FOUL';
        case 'miss': return o.ballResult === 'SWINGING_STRIKE';
        case 'run': return o.runsScored > 0 && (res === 'SAC_BUNT' || res === 'GROUNDOUT');
        case 'out': return res === 'GROUNDOUT' && moves.every((x) => x.from === 0 || !x.out);
        case 'skip': return steal?.from === 3;
        case 'home': return moves.some((x) => x.out && x.to === 4);
        case 'double': return Boolean(doubledOff);
        case 'hold': return res === 'GROUNDOUT' && !o.runsScored && moves.every((x) => x.from === 0 || !x.out);
        case 'hit': return res === '1B';
        case 'homer': return res === 'HR';
        // 判定の文字を、その場面で見る
        case 'strike': return o.ballResult === 'CALLED_STRIKE' && !o.outsAdded && !steal;
        case 'ball': return o.ballResult === 'BALL' && playCall(o)?.main === undefined && !steal;
        case 'kLook': return o.ballResult === 'CALLED_STRIKE' && playCall(o)?.kind === 'STRIKEOUT' && !steal;
        case 'kSwing': return o.ballResult === 'SWINGING_STRIKE' && playCall(o)?.kind === 'STRIKEOUT' && !steal && !o.tracking.loose?.length;
        case 'walk': return playCall(o)?.kind === 'WALK';
        case 'hbp': return o.ballResult === 'DEADBALL';
        case 'fly': return res === 'FLYOUT' && /F$/.test(o.tracking.primaryFielderRole ?? '');
        case 'liner': return res === 'LINEOUT';
        // 打球の音を、その場面で聞く
        case 'justOut': return batQualityOf(o) === 'JUST' && (res === 'LINEOUT' || res === 'FLYOUT');
        case 'justHit': return batQualityOf(o) === 'JUST' && /^[123]B$/.test(res ?? '');
        case 'normalHit': return batQualityOf(o) === 'NORMAL' && res === '1B';
        case 'infieldHit': return res === '1B' && playCall(o)?.kind === 'SAFE';
        case 'stolen': return steal?.success === true;
        case 'ground': return Boolean(o.tracking.groundRule);
        case 'caught': return steal?.success === false;
        case 'force2': return moves.some((x) => x.out && x.from === 1 && x.to === 2) && res === 'FIELDERS_CHOICE';
        case 'out3': return moves.some((x) => x.out && x.from === 2 && x.to === 3) && res === 'GROUNDOUT' && !o.tracking.isBunt;
        case 'to3': return moves.some((x) => !x.out && x.from === 2 && x.to === 3) && res === 'GROUNDOUT' && !o.tracking.isBunt;
        case 'out2': return moves.some((x) => x.out && x.from === 0 && x.to === 2);
        case 'pitchOut': return Boolean(o.tracking.pitchOut && steal);
        // ハーフスイングを塁審に確かめる。swung=1 なら振った、side=L なら左打席
        case 'appeal': return o.tracking.checkSwing?.appeal === true && o.tracking.checkSwing.swung === (btn.dataset.swung === '1') && o.tracking.batterSide === (btn.dataset.side ?? 'R');
        default: return true;
      }
    };
    // エンタイトル二塁打と死球はめったに出ないので、長く探す
    for (let i = 0; i < (want === 'ground' || want === 'hbp' || want === 'out2' || want === 'appeal' ? 60000 : 4000); i++) {
      if (!hit(stepPitch(structuredClone(m), new Rng(`rig-${i}`)))) continue;
      riggedRng = new Rng(`rig-${i}`);
      requestRender();
      actions['step-pitch'](btn, new Event('click'));
      return;
    }
    toast('この結果になる1球が見つかりませんでした');
  },
  'test-cheer': (btn: HTMLElement) => {
    if (isFormEditorOpen) actions['toggle-form-editor'](btn, new Event('click'));
    // nth=番号 で、プレーのあとの見せ方を選ぶ。local=1 で地方大会
    const { nth, local } = btn.dataset;
    playCheerScene(btn.dataset.scene ?? '', { grand: !local, nth: nth === undefined ? undefined : Number(nth) });
  },

  // 開発用：三振のあとの、打者（batter）と投手（pitcher）のしぐさ
  'test-strikeout': (btn: HTMLElement) => {
    if (isFormEditorOpen) actions['toggle-form-editor'](btn, new Event('click'));
    const batter = (btn.dataset.batter ?? 'SLUMP') as BatterGrief;
    const called = btn.dataset.called === '1';
    const low = batter === 'BUCKLE';
    playSyntheticDemoOutcome({
      pitchType: low ? 'フォーク' : 'ストレート', speedKmh: low ? 131 : 145, ballResult: called ? 'CALLED_STRIKE' : 'SWINGING_STRIKE', runsScored: 0, outsAdded: 1, description: '三振',
      tracking: { pitchType: low ? 'フォーク' : 'ストレート', pitchSpeedKmh: low ? 131 : 145, pitchZone: 'CENTER', plateX: Number(btn.dataset.x ?? 0.1), plateZ: Number(btn.dataset.z ?? (low ? 0.32 : 0.75)) },
    }, { strikeout: { batter, pitcher: (btn.dataset.pitcher || null) as PitcherJoy | null, bench: btn.dataset.side === 'A' ? -1 : 1 } });
  },

  'test-messenger': (btn: HTMLElement) => {
    const m = activeMatch;
    if (!m || !match3d || isAnimating) return;
    m.isBottom = (btn.dataset.kind === 'OFFENSE') === m.teamB.isPlayerTeam;
    if (m.isBottom && !m.lineScoreB.length) m.lineScoreB.push(0);
    requestRender();
    const attacking = btn.dataset.kind === 'OFFENSE';
    if (btn.dataset.foe === undefined) {
      showMessenger(m, m.teamB.isPlayerTeam ? m.teamB : m.teamA, attacking, null, btn.dataset.style as MessengerStyle | undefined);
      return;
    }
    // 相手校の伝令。8回・同点・二塁に走者のいる場面にする
    m.isBottom = attacking === !m.teamB.isPlayerTeam;
    const bats = m.isBottom ? m.teamB : m.teamA;
    Object.assign(m, { inning: 8, scoreA: 2, scoreB: 2, outs: 1, balls: 0, strikes: 0, bases: { b1: null, b2: bats.lineup[(bats.currentBatterIndex + 8) % 9], b3: null } });
    const team = m.teamB.isPlayerTeam ? m.teamA : m.teamB;
    syncMatch3DRunnerFromState();
    showMessenger(m, team, attacking, { team, attacking, reason: 'GO_AHEAD', scene: `同点の8回${m.isBottom ? '裏' : '表'}、一死二塁の${attacking ? 'チャンス' : 'ピンチ'}` });
    requestRender();
  },
  'test-big-score': () => {
    const m = activeMatch;
    void calloutOverlay.showScore({ teamAName: m?.teamA.name ?? '先攻', teamBName: m?.teamB.name ?? '後攻', scoreA: m?.scoreA || 1, scoreB: m?.scoreB ?? 0, inning: m?.inning ?? 1, isBottom: m?.isBottom ?? false, durationMs: 4000 });
  },

  'pb-set-form': (el: HTMLElement) => {
    const form = (el.getAttribute('data-form') || 'OVERHAND_HIGH') as PitchingFormType;
    demoForm = form;
    match3d?.setPitcherForm(form);
    document.querySelectorAll('.pb-form-btn').forEach((btn) => {
      const b = btn as HTMLElement;
      const isAct = b.getAttribute('data-form') === form;
      b.style.borderColor = isAct ? '#f59e0b' : '#475569';
      b.style.background = isAct ? '#1e40af' : '#1e293b';
    });
  },

  'pb-set-cam': (el: HTMLElement) => {
    const cam = (el.getAttribute('data-cam') || 'PITCH_VIEW') as CameraViewMode;
    demoCameraMode = cam;
    match3d?.setCameraMode(cam);
    document.querySelectorAll('.pb-cam-btn').forEach((btn) => {
      const b = btn as HTMLElement;
      const isAct = b.getAttribute('data-cam') === cam;
      b.style.borderColor = isAct ? '#38bdf8' : '#475569';
      b.style.background = isAct ? '#0369a1' : '#1e293b';
    });
  },

  'pb-toggle-throws': () => {
    demoThrows = demoThrows === 'R' ? 'L' : 'R';
    match3d?.setPitcherThrows(demoThrows);
    const btn = document.getElementById('pb-throws-btn');
    if (btn) {
      btn.textContent = demoThrows === 'R' ? '右投 (右足軸)' : '左投 (左足軸)';
    }
  },

  'pb-step-phase': (el: HTMLElement) => {
    const p = parseFloat(el.getAttribute('data-phase') || '0');
    demoPhase = p;
    isAnimating = false;
    match3d?.setPitcherPhase(p);
    const slider = document.getElementById('pb-phase-slider') as HTMLInputElement | null;
    const label = document.getElementById('pb-phase-label');
    if (slider) slider.value = String(Math.round(p * 100));
    if (label) label.textContent = formatStageLabel(p);
  },

  'pb-play-motion': (el: HTMLElement) => {
    if (!match3d) return;
    const sp = parseFloat(el.getAttribute('data-speed') || '1.0');
    match3d.setPlaybackSpeed(sp);
    const slider = document.getElementById('pb-phase-slider') as HTMLInputElement | null;
    const label = document.getElementById('pb-phase-label');

    if (sp < 0.8) {
      // スロー連続モーション確認再生
      isAnimating = true;
      match3d.playContinuousFormPreview(
        (p, stg) => {
          demoPhase = p;
          if (slider) slider.value = String(Math.round(p * 100));
          if (label) label.textContent = `${stg} (${Math.round(p * 100)}%)`;
        },
        () => {
          isAnimating = false;
        }
      );
    } else {
      // 通常速度：白球リリース＋物理弾道まで再生
      isAnimating = true;
      match3d.playDemoPitch('FOUR_SEAM', false, () => {
        isAnimating = false;
      });
    }
  },

  'pb-reset-mods': () => {
    demoModifiers = {
      legLiftHeight: 1.0,
      pelvisSinkDepth: 1.0,
      armSlotOffsetDeg: 0,
      torsoTiltOffsetDeg: 0,
      strideLengthScale: 1.0,
    };
    match3d?.setPitcherModifiers(demoModifiers);
    const setSlider = (id: string, valId: string, val: number, txt: string) => {
      const s = document.getElementById(id) as HTMLInputElement | null;
      const l = document.getElementById(valId);
      if (s) s.value = String(val);
      if (l) l.textContent = txt;
    };
    setSlider('pb-mod-leg', 'pb-mod-leg-val', 100, '100%');
    setSlider('pb-mod-sink', 'pb-mod-sink-val', 100, '100%');
    setSlider('pb-mod-arm', 'pb-mod-arm-val', 0, '+0°');
    setSlider('pb-mod-tilt', 'pb-mod-tilt-val', 0, '+0°');
  },

  'pb-set-jersey': (el: HTMLElement) => {
    const num = parseInt(el.getAttribute('data-num') || '1', 10);
    demoJerseyNumber = num;
    applyDemoUniformPreset();
    document.querySelectorAll('.pb-num-btn').forEach((btn) => {
      const b = btn as HTMLElement;
      const isAct = parseInt(b.getAttribute('data-num') || '0', 10) === num;
      b.style.borderColor = isAct ? '#f59e0b' : '#475569';
      b.style.background = isAct ? '#1e40af' : '#0f172a';
    });
  },

  'pb-set-pattern': (el: HTMLElement) => {
    const pat = (el.getAttribute('data-pat') || 'ACCENT_LINE') as 'NORMAL' | 'PINSTRIPE' | 'ACCENT_LINE';
    demoUniformPattern = pat;
    applyDemoUniformPreset();
    document.querySelectorAll('.pb-pat-btn').forEach((btn) => {
      const b = btn as HTMLElement;
      const isAct = b.getAttribute('data-pat') === pat;
      b.style.borderColor = isAct ? '#f59e0b' : '#475569';
      b.style.background = isAct ? '#1e40af' : '#0f172a';
    });
  },

  'pb-set-color': (el: HTMLElement) => {
    const col = el.getAttribute('data-col') || 'SEIUN';
    demoColorPreset = col;
    applyDemoUniformPreset();
    document.querySelectorAll('.pb-col-btn').forEach((btn) => {
      const b = btn as HTMLElement;
      const isAct = b.getAttribute('data-col') === col;
      b.style.borderColor = isAct ? '#f59e0b' : '#475569';
    });
  },

  'pb-toggle-mask': () => {
    demoColorMaskMode = !demoColorMaskMode;
    match3d?.setPitcherColorMaskMode(demoColorMaskMode);
    const btn = document.getElementById('pb-mask-btn');
    if (btn) {
      btn.style.borderColor = demoColorMaskMode ? '#ec4899' : '#64748b';
      btn.style.background = demoColorMaskMode ? '#831843' : '#0f172a';
      btn.textContent = `🎨 部位別カラーIDマスク表示 (R:帽 C:袖 G:上 B:下 M:靴下): ${demoColorMaskMode ? 'ON' : 'OFF'}`;
    }
  },

  // 高速モードの一時停止・再開
  'toggle-autoplay': () => {
    if (autoPlayTimer !== null) stopAutoPlay();
    else startAutoPlay();
    requestRender();
  },

  'disp-switch': (el) => {
    const key = el.dataset.key as DisplaySwitch;
    setMatchDisplay({ [key]: !matchDisplay()[key] });
    requestRender();
  },
  'disp-pick': (el) => {
    setMatchDisplay({ [el.dataset.key!]: el.dataset.val } as Partial<MatchDisplay>);
    requestRender();
    // 選んだ大きさと場所を、すぐに見せる
    void calloutOverlay.showCallout('STRIKE');
  },

  'toggle-auto-pause': (el) => {
    toggleAutoPause(el.dataset.kind === 'chance' ? 'chance' : 'pinch');
    requestRender();
  },

  'set-tactic': (el) => {
    if (!activeMatch) return;
    if ((el as HTMLButtonElement).disabled) return;
    const val = el.getAttribute('data-val') as OffenseTactic;
    activeMatch.offenseTactic = val;
    isTacticsDrawerOpen = false;
    requestRender();
    toast(
      val === 'NORMAL'
        ? '⚾ サインを解除し「通常打撃」に戻しました'
        : `⚔️ 作戦サイン「${OFFENSE_TACTIC_LABELS[val]}」を発令！（次の投球で発動）`,
    );
  },

  'set-third': (el) => {
    if (!activeMatch || (el as HTMLButtonElement).disabled) return;
    activeMatch.thirdRunner = el.dataset.val as ThirdRunnerOrder;
    isTacticsDrawerOpen = false;
    requestRender();
    toast(`🏃 三塁走者へ「${THIRD_ORDERS.find(([v]) => v === activeMatch!.thirdRunner)![1]}」の指示を出しました`);
  },

  'song-pick': (el) => {
    songChoice = el.dataset.val as SongChoice;
    updateStand();
    requestRender();
  },

  'set-shift': (el) => {
    if (!activeMatch) return;
    const val = el.getAttribute('data-val') as DefenseShift;
    activeMatch.defenseShift = val;
    isTacticsDrawerOpen = false;
    requestRender();
    toast(`🛡️ 守備シフトを「${DEFENSE_SHIFT_LABELS[val] || val}」に変更しました`);
  },

  'toggle-caution': () => {
    if (!activeMatch) return;
    activeMatch.defenseAlert = !activeMatch.defenseAlert;
    requestRender();
    toast(
      activeMatch.defenseAlert
        ? '🚨 盗塁警戒をONにしました（盗塁を刺しやすい代わりに、直球が増えて打たれやすくなります）'
        : '盗塁警戒を解除しました',
    );
  },

  'intentional-walk': () => {
    if (!activeMatch) return;
    const outcome = issueIntentionalWalk(activeMatch);
    film('NOTE', activeMatch, { note: outcome.description });
    settleMatch(activeMatch);
    isTacticsDrawerOpen = false;
    requestRender();
    toast(outcome.description);
  },

  'send-msg': () => {
    if (!activeMatch) return;
    const mine = activeMatch.teamA.isPlayerTeam ? activeMatch.teamA : activeMatch.teamB;
    const attacking = isMyAttack(activeMatch);
    if (!(attacking ? sendBatterMessenger(activeMatch) : sendMessenger(activeMatch, mine.id))) return;
    const name = messengerTarget(activeMatch, mine)?.name.family ?? '';
    isTacticsDrawerOpen = false;
    if (isAnimating || inningChangeBoard) waitingMessenger = { match: activeMatch, attacking };
    else showMessenger(activeMatch, mine, attacking);
    requestRender();
    toast(attacking
      ? `📣 伝令！ ${name}のミート・長打力・選球眼が、この打席だけ上がります（攻撃 残${mine.offenseMessagesLeft}回）`
      : `📣 伝令！ ${name}の制球・変化球が、この打者の間だけ上がります（守備 残${mine.messagesLeft}回）`);
  },

  'set-start-speed': (el) => {
    rememberSpeed(MATCH_SPEEDS.find((v) => String(v) === el.getAttribute('data-val')) ?? startSpeed);
    requestRender();
  },

  'skip-change': () => match3d?.skipSubstitution(),
  // 確認用：いまの出場選手と控えで、選手交代の場面だけを見る（試合は変えない）
  'test-change': (btn: HTMLElement) => {
    const m = activeMatch;
    if (!m || !match3d || isAnimating) return;
    const kind = (btn.dataset.kind ?? 'PITCHER') as TeamMove['kind'];
    const attack = kind === 'PINCH_HIT' || kind === 'PINCH_RUN';
    const foe = btn.dataset.team === 'foe';
    const team = m.teamA.isPlayerTeam === foe ? m.teamB : m.teamA;
    m.isBottom = attack === (team === m.teamB);
    if (m.isBottom && !m.lineScoreB.length) m.lineScoreB.push(0);
    const pos = (btn.dataset.pos ?? 'CF') as Position;
    const at = (p: string) => team.lineup[team.lineupPositions.indexOf(p)];
    const base = (btn.dataset.base ?? 'b1') as keyof LiveBases;
    const fresh = team.bench.find((p) => (p.position === 'P') === (kind === 'PITCHER')) ?? team.bench[0];
    const slot = team.currentBatterIndex % team.lineup.length;
    const out = kind === 'PITCHER' ? team.pitcher.player : kind === 'PINCH_HIT' ? team.lineup[slot] : kind === 'PINCH_RUN' ? team.lineup[(slot + 8) % 9] : at(pos);
    const v: TeamMove = kind === 'SWAP'
      ? { kind, team, in: at(pos), out: at('LF'), pos, otherPos: 'LF' }
      : { kind, team, in: fresh, out, base: kind === 'PINCH_RUN' ? base : undefined, pos: kind === 'FIELD' ? pos : undefined };
    if (kind === 'PINCH_RUN') m.bases[base] = fresh;
    movesOf(m).push(v);
    announceChanges(m);
  },
  'skip-game-set': () => {
    if (!gameSet) return;
    if (gameSet.board) gameSet.onEnd();
    else if (showcasing) match3d?.skipOpeningShot();
    else match3d?.skipGameSet();
  },
  // 開発用：本当の試合は進めず、試合終了の場面だけを見る
  'test-game-set': (btn: HTMLElement) => {
    if (!activeMatch || !match3d || isAnimating) return;
    if (isFormEditorOpen) actions['toggle-form-editor'](btn, new Event('click'));
    const m = activeMatch;
    const mine = m.teamA.isPlayerTeam ? m.teamA : m.teamB;
    const kind = btn.dataset.kind;
    const shown = { ...m, lineScoreA: Array.from({ length: 9 }, () => 0), scoreA: mine === m.teamA ? 4 : 3, scoreB: mine === m.teamB ? 4 : 3 };
    // flow=1 なら、続けて整列まで見る
    playGameSetScene(shown, mine, kind === 'final', kind === 'walkoff', () => (btn.dataset.flow ? playClosingScene(shown, mine, kind === 'final', kind === 'walkoff', () => undefined) : undefined), ...debugTitle(btn.dataset));
  },
  'skip-showcase': () => match3d?.skipOpeningShot(),
  // 開発用：プレーのあとのカットを見る。cuts=記号,記号 か、event=SCORE・HOMERUN・TAG_OUT・VICTORY と nth=番号（local=1 で地方大会）
  'test-show': (btn: HTMLElement) => {
    const m = activeMatch;
    if (!m || !match3d || isAnimating) return;
    if (isFormEditorOpen) actions['toggle-form-editor'](btn, new Event('click'));
    const { event = 'SCORE', cuts, nth, local, side } = btn.dataset;
    const list = cuts ? (cuts.split(',') as ShowCut[]) : local ? LOCAL_SHOW[event as ShowEvent] : GRAND_SHOWS[event as ShowEvent][Number(nth ?? 0) % GRAND_SHOWS[event as ShowEvent].length];
    // 打席に立っているチームが、点を取った側になる
    const attack = side === 'B' ? m.teamB : m.teamA;
    if (!list.length) toast('地方大会では、もとからある場面だけです');
    // 得点板は、この回に runs 点（省くと2点）が入ったことにして見せる
    const [runs, inning, line] = [Number(btn.dataset.runs ?? 2), Number(btn.dataset.inning ?? 5), side === 'B' ? 'lineScoreB' : 'lineScoreA'] as const;
    const scored = { ...m, inning, isBottom: side === 'B', outs: 1, lineScoreA: Array.from({ length: Math.max(9, inning) }, (_, i) => (i === 1 ? 1 : 0)), lineScoreB: Array.from({ length: Math.max(9, inning) }, (_, i) => (i === 2 ? 1 : 0)) };
    scored[line][inning - 1] += runs;
    if (list.length) playCuts(m, attack, list, { base: 1, run: boardRunOf(scored, side === 'B', inning, runs), thrower: btn.dataset.thrower ?? 'CF', out: { face: attack.lineup[7], jerseyNumber: jerseyOf(attack, attack.lineup[7]) } }, () => {
      isAnimating = false;
      requestRender();
    });
  },
  'skip-closing': () => match3d?.skipOpeningShot(),
  // 開発用：試合終了の整列だけを見る。lose=1 なら自校が負けた試合
  'test-closing': (btn: HTMLElement) => {
    if (!activeMatch || !match3d || isAnimating) return;
    if (isFormEditorOpen) actions['toggle-form-editor'](btn, new Event('click'));
    const m = activeMatch;
    const won = m.teamA.isPlayerTeam === (btn.dataset.lose === undefined) ? m.teamA : m.teamB;
    const runs = [Number(btn.dataset.win ?? 4), Number(btn.dataset.lost ?? 3)];
    const shown = { ...m, lineScoreA: Array.from({ length: Number(btn.dataset.innings ?? 9) }, () => 0), scoreA: won === m.teamA ? runs[0] : runs[1], scoreB: won === m.teamB ? runs[0] : runs[1] };
    playClosingScene(shown, won, btn.dataset.kind === 'final', btn.dataset.kind === 'walkoff', () => undefined);
  },
  'toggle-strike-zone': () => {
    strikeZoneOn = !strikeZoneOn;
    try {
      localStorage.setItem(STRIKE_ZONE_KEY, strikeZoneOn ? 'on' : 'off');
    } catch {
      // 保存できない環境では、この場だけ使う
    }
    match3d?.setStrikeZoneVisible(strikeZoneOn);
    toast(strikeZoneOn ? '🟨 ストライクゾーンの枠を出します' : '🟨 ストライクゾーンの枠を消しました');
    requestRender();
  },
  'set-pitch-interval': (el) => {
    const sec = PITCH_INTERVAL_CHOICES.find((v) => String(v) === el.dataset.val);
    if (!sec) return;
    pitchIntervalSec = sec;
    try {
      localStorage.setItem(PITCH_INTERVAL_KEY, String(sec));
    } catch {
      // 保存できない環境では、この場だけ使う
    }
    toast(`⏱️ 投球の間隔を${sec}秒にしました`);
    requestRender();
  },
  'set-speed': (el) => {
    if (!activeMatch) return;
    const next = MATCH_SPEEDS.find((v) => String(v) === el.getAttribute('data-val'));
    if (!next) return;
    activeMatch.speed = next;
    // 高速では、場面の音を出さない
    if (next === 'FAST') sfx.stopLong();
    if (!video) rememberSpeed(next);
    match3d?.setPlaybackSpeed(speedRate(next));
    calloutOverlay.setSpeed(speedRate(next));
    if (next === 'FAST') {
      // 高速は見ているだけのモードなので、選んだらそのまま進める
      isTacticsDrawerOpen = false;
      startAutoPlay();
      if (timeView) toast('⏩ 試合に戻ると、高速で進みます');
      else if (isAnimating) toast('⏩ この1球が終わると、高速で進みます');
    } else {
      startAutoPlay();
      toast(`⏱️ 試合の速さを${speedLabel(next)}にしました`);
    }
    requestRender();
  },

  'select-sub-candidate': (el) => {
    selectedSubCandidateId = el.dataset.id ?? null;
    requestRender();
  },
  'select-cover': (el) => {
    selectedCoverId = el.dataset.id ?? null;
    requestRender();
  },

  'open-highlights': () => {
    openHighlightsModal();
  },

  // 代打・代走・投手交代。決まったら、タイムのメニューに戻る
  'apply-sub': (el) => {
    const m = activeMatch;
    const pid = el.dataset.id;
    if (!m || !pid) return;
    const mine = m.teamA.isPlayerTeam ? m.teamA : m.teamB;
    const slot = mine.currentBatterIndex % mine.lineup.length;
    const sub = [...mine.bench, ...mine.bullpen, ...mine.lineup, mine.pitcher.player].find((p) => p.id === pid);
    if (!sub) return;
    const kind = ({ HIT: 'PINCH_HIT', RUN: 'PINCH_RUN', PITCHER: 'PITCHER' } as const)[timeView as 'HIT' | 'RUN' | 'PITCHER'];
    const out = kind === 'PITCHER' ? mine.pitcher.player : kind === 'PINCH_RUN' ? m.bases[runBase] : mine.lineup[slot];
    const name = sub.name.family;
    const at = mine.lineup.indexOf(sub);
    if (kind === 'PITCHER' && inField(mine).includes(sub)) {
      const pos = mine.lineupPositions[at] as Position;
      const covers = coversFor(m, mine, pos);
      const cover = covers.find((p) => p.id === selectedCoverId) ?? covers[0];
      if (!out || !cover || !fielderToMound(m, mine.id, at, cover.id)) return;
      // 投手と野手が入れ替わるだけなら1つの場面、ほかの選手が守備に入るなら2つの場面で見せる
      if (cover.id === out.id) movesOf(m).push({ kind: 'SWAP', team: mine, in: sub, out, pos: 'P', otherPos: pos });
      else movesOf(m).push({ kind: 'PITCHER', team: mine, out, in: sub, from: pos }, { kind: 'FIELD', team: mine, out: sub, in: cover, pos, toMound: true });
      pauseNote = '';
      openTime('MENU');
      requestRender();
      toast(`⚾ ${name} が投げ、${POS_LONG[pos]}に ${cover.name.family} が入ります。試合に戻ると交代します`);
      return;
    }
    const [done, text] =
      kind === 'PINCH_HIT' ? [pinchHit(m, mine.id, slot, pid), `⚔️ ${slot + 1}番に、代打 ${name} を送ります`]
        : kind === 'PINCH_RUN' ? [pinchRun(m, mine.id, runBase, pid), `🏃 ${BASE_JA[runBase]}に、代走 ${name} を送ります`]
          : [changePitcher(m, mine.id, pid), `⚾ 投手を ${name} に代えます`];
    if (!done || !out) return;
    movesOf(m).push({ kind, team: mine, out, in: sub, base: kind === 'PINCH_RUN' ? runBase : undefined });
    pauseNote = '';
    openTime('MENU');
    requestRender();
    toast(`${text}。試合に戻ると交代します`);
  },

  'field-starter': (el) => {
    fieldPick.starter(Number(el.dataset.idx));
    requestRender();
  },
  'field-bench': (el) => {
    fieldPick.benchPlayer(el.dataset.id!);
    requestRender();
  },
  'field-clear': () => {
    fieldPick.clear();
    requestRender();
  },
  'field-swap': () => {
    const m = activeMatch;
    if (!m || fieldPick.a === null || fieldPick.b === null) return;
    const mine = m.teamA.isPlayerTeam ? m.teamA : m.teamB;
    const [a, b] = [fieldPick.a, fieldPick.b];
    // 指名打者は、野手と代わって守りに就ける。その野手の打順には、投手が入る
    const at = [a, b].find((i) => mine.lineupPositions[i] === 'DH');
    if (at !== undefined || a > 8 || b > 8) {
      const to = at === a ? b : a;
      const [dh, out] = [mine.lineup[at ?? 0], mine.lineup[to]];
      const pos = mine.lineupPositions[to] as Position;
      const wait = at !== undefined && isDhLocked(m, mine);
      const moved = at !== undefined && dhToField(m, mine.id, to);
      if (moved) movesOf(m).push({ kind: 'FIELD', team: mine, out, in: dh, pos });
      fieldPick.clear();
      requestRender();
      toast(moved ? `🛡️ 指名打者の${dh.name.family}が守りに就き、投手が打順に入りました。このあと指名打者は使えません`
        : wait ? '指名打者は、相手の先発投手に1打席立つまで代えられません' : at !== undefined && to < 9 ? 'この選手は、もう守りに就けません' : '投手は「投手交代」で代えてください');
      return;
    }
    const ok = swapFielders(m, mine.id, a, b);
    if (ok) movesOf(m).push({ kind: 'SWAP', team: mine, in: mine.lineup[a], out: mine.lineup[b], pos: mine.lineupPositions[a] as Position, otherPos: mine.lineupPositions[b] as Position });
    fieldPick.clear();
    requestRender();
    toast(ok ? '🛡️ 守備位置を入れ替えました' : '投手は「投手交代」で代えてください');
  },
  'field-sub': () => {
    const m = activeMatch;
    if (!m || fieldPick.a === null || fieldPick.bench === null) return;
    const mine = m.teamA.isPlayerTeam ? m.teamA : m.teamB;
    const slot = fieldPick.a;
    const out = mine.lineup[slot];
    const ok = replaceFielder(m, mine.id, slot, fieldPick.bench);
    if (ok) movesOf(m).push({ kind: 'FIELD', team: mine, out, in: mine.lineup[slot], pos: mine.lineupPositions[slot] as Position });
    fieldPick.clear();
    requestRender();
    toast(ok ? '🔄 守備の選手を交代しました' : mine.lineupPositions[slot] === 'DH' ? '指名打者は、打席のときに「代打」で代えてください' : '投手は「投手交代」で代えてください');
  },

  'back-to-viewer': () => {
    if (viewerUrl) location.assign(viewerUrl);
  },

  'finish-match': () => {
    closeModal();
    if (viewerUrl) {
      location.assign(viewerUrl);
      return;
    }
    const s = game();
    const official = isOfficial(currentFixture());
    const japan = !!s.club;
    for (const p of s.roster) {
      p.abilities.guts = Math.min(100, p.abilities.guts + 2);
    }
    touch();
    clearMatch();
    go(japan ? 'national' : official ? 'cup' : 'main');
    if (official) playWaiting(japan ? announceNational : announceCupResult);
  },
});

// アプリを閉じる・ほかのアプリに切り替えるときに、最後の指示や交代まで残す
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void saveMatch());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) saveMatch();
  });
}

// スペースキーで投球（試合中の操作性向上）
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (ev) => {
    if (ev.defaultPrevented) return; // 画面共通のキー操作で処理済み
    if (ev.code === 'Space' && matchScreenState === 'LIVE_3D' && !timeView && !isTacticsDrawerOpen && activeMatch && !isAnimating && !activeMatch.isGameOver) {
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
      ev.preventDefault();
      actions['step-pitch'](document.body, ev);
    }
  });
}
