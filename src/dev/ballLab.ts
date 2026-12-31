/**
 * 打球・投球のテスト（開発用、/ball-lab.html）。数値を入れて、試合と同じ計算と3D画面で1球を試す。
 *
 * mode=bat … 打球の初速・方向・仰角（exit・spray・launch）と、打者の左右・走力（bats・speed）
 * mode=pitch … 投げ方・左右・球種（form・throws・type）と、投手の能力（arm・formSkill・control・breaking）、打者の左右（bats）
 * name は球場名。入れた値はアドレス欄に残るので、そのまま開き直せる。
 */
import { extractDefenseAttributesFromTeam } from '../core/fieldingPhysics';
import { createOpponentRoster } from '../core/opponents';
import { PITCH_BALL_RADIUS, STRIKE_ZONE_BOTTOM, STRIKE_ZONE_HALF_W, STRIKE_ZONE_TOP } from '../core/pitch';
import { allSchools } from '../core/schools';
import { createLiveMatch } from '../match/engine';
import type { PitchOutcome } from '../match/types';
import { initMatch3D, setCameraSettings, type CameraViewMode } from '../render/match3d';
import { PITCHING_FORM_NAMES } from '../render/playerForms';
import { getAllStadiumCatalog } from '../render/stadium';
import { playerStyle } from '../render/uniformStyle';
import { breakCm, flightOf, PITCH_LABELS, pitchReady, throwPitch, type BatTest, type PitchTest } from './ballLabLogic';
import { stadiumByName } from './stadiumMatch';

const query = new URLSearchParams(location.search);
const mode = query.get('mode') === 'pitch' ? 'pitch' : 'bat';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

interface NumField { key: string; label: string; unit: string; min: number; max: number; first: number; note?: string }
interface PickField { key: string; label: string; options: [value: string, label: string][]; first: string }
type Field = NumField | PickField;

const SIDES: [string, string][] = [['R', '右'], ['L', '左']];
const skill = (key: string, label: string, note?: string): NumField => ({ key, label, unit: '', min: 0, max: 100, first: 50, note });
const FIELDS: Field[] = mode === 'bat'
  ? [
      { key: 'exit', label: '初速', unit: 'km/h', min: 40, max: 190, first: 150 },
      { key: 'spray', label: '方向', unit: '度', min: -90, max: 90, first: -10, note: '−が左翼側、＋が右翼側。45度をこえるとファウル' },
      { key: 'launch', label: '仰角', unit: '度', min: -30, max: 85, first: 15 },
      { key: 'bats', label: '打者', options: SIDES, first: 'R' },
      skill('speed', '走力'),
    ]
  : [
      { key: 'form', label: '投げ方', options: Object.entries(PITCHING_FORM_NAMES), first: 'OVERHAND_HIGH' },
      { key: 'throws', label: '投手', options: SIDES, first: 'R' },
      { key: 'type', label: '球種', options: PITCH_LABELS.map((t) => [t, t]), first: 'ストレート' },
      { key: 'bats', label: '打者', options: SIDES, first: 'R' },
      skill('arm', '肩', '球速が上がる'), skill('formSkill', 'フォーム', '能力の「フォーム」。球速が上がる'),
      skill('control', '制球', '狙った所の近くに集まる'), skill('breaking', '変化球', '曲がりが大きく鋭くなる'),
    ];

const values: Record<string, string> = {};
for (const f of FIELDS) {
  const raw = query.get(f.key);
  if ('options' in f) values[f.key] = f.options.some(([v]) => v === raw) ? raw! : f.first;
  else values[f.key] = String(raw !== null && Number.isFinite(Number(raw)) ? Math.max(f.min, Math.min(f.max, Number(raw))) : f.first);
}
const num = (key: string) => Number(values[key]);
const side = (key: string) => (values[key] === 'L' ? 'L' : 'R');
const batTest = (): BatTest => ({ exit: num('exit'), spray: num('spray'), launch: num('launch'), bats: side('bats'), speed: num('speed') });
const pitchTest = (): PitchTest => ({
  form: values.form as PitchTest['form'], throws: side('throws'), type: values.type as PitchTest['type'], bats: side('bats'),
  arm: num('arm'), formSkill: num('formSkill'), control: num('control'), breaking: num('breaking'),
});

// ---- 画面 ----
const PRESETS: [string, Partial<Record<string, number>>][] = [
  ['ゴロ', { exit: 120, launch: -4, spray: -14 }], ['ライナー', { exit: 150, launch: 11, spray: -20 }], ['左中間', { exit: 154, launch: 18, spray: -14 }],
  ['外野フライ', { exit: 135, launch: 34, spray: 5 }], ['本塁打', { exit: 168, launch: 28, spray: -20 }], ['内野フライ', { exit: 110, launch: 68, spray: 10 }],
];
const CAMERAS: [CameraViewMode, string][] = [['PITCH_VIEW', '投手の後ろ'], ['SIDE_3B_VIEW', '三塁側の横'], ['FRONT_SUB_VIEW', '斜め前']];
let cameraMode: CameraViewMode = 'PITCH_VIEW';

const link = (m: string) => `?${new URLSearchParams({ mode: m, ...(query.get('name') ? { name: query.get('name')! } : {}) })}`;
$('panel').innerHTML = `<div class="tabs"><a class="${mode === 'bat' ? 'on' : ''}" href="${link('bat')}">打球</a><a class="${mode === 'pitch' ? 'on' : ''}" href="${link('pitch')}">投球</a></div>
  ${mode === 'bat' ? `<div class="chips">${PRESETS.map(([n], i) => `<button data-preset="${i}">${n}</button>`).join('')}</div>` : ''}
  ${FIELDS.map((f) => ('options' in f
    ? `<label class="row"><span>${f.label}</span><select data-key="${f.key}">${f.options.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>`
    : `<div class="row"><span>${f.label}</span><input type="range" data-key="${f.key}" min="${f.min}" max="${f.max}" aria-label="${f.label}（つまみ）"><input type="number" data-key="${f.key}" min="${f.min}" max="${f.max}" aria-label="${f.label}"><i>${f.unit}</i>${f.note ? `<small>${f.note}</small>` : ''}</div>`)).join('')}
  <button id="go" disabled>▶ ${mode === 'bat' ? 'この打球を試す' : '1球投げる'}</button>
  ${mode === 'pitch' ? `<div class="chips"><button id="again" disabled>同じ球をもう一度</button>${CAMERAS.map(([c, l]) => `<button data-camera="${c}">${l}</button>`).join('')}</div>` : ''}
  <div id="now"></div><div id="result"></div>`;

const catalog = getAllStadiumCatalog();
const stadium = stadiumByName(catalog, query.get('name') ?? '阪神甲子園球場');
const match3d = initMatch3D($('field'), stadium);
setCameraSettings({ style: mode === 'bat' ? 'TV_BROADCAST' : 'DYNAMIC' });

const top = allSchools().slice().sort((a, b) => b.total - a.total);
const team = (id: string, i: number, color: string) => ({
  id, name: top[i].name, prefecture: '', isPlayerTeam: false, roster: createOpponentRoster('lab', top[i], 2026, 'SUMMER', id),
  uniform: { capColor: color, shirtColor: '#f8fafc', pantsColor: '#f8fafc', underShirtColor: color },
});
const match = createLiveMatch({ matchId: 'lab', tournamentTitle: '', roundName: '', stadium, teamA: team('A', 10, '#7f1d1d'), teamB: team('B', 40, '#1e3a8a') });
const batter = match.teamA.lineup[match.teamA.currentBatterIndex % 9];

let busy = false;
let last: PitchOutcome | null = null;
let count = 0;

/** 入力に合わせて、3Dの選手をそろえる */
function dress(): void {
  const pitcher = mode === 'pitch' ? pitchReady(match, pitchTest()).teamB.pitcher.player : match.teamB.pitcher.player;
  match3d.setPitcherThrows(pitcher.throws === 'L' ? 'L' : 'R');
  match3d.setPitcherUniform({ ...playerStyle(match.teamB.uniform), jerseyNumber: 1 });
  match3d.setDefenseFaces({
    P: pitcher,
    ...Object.fromEntries(match.teamB.lineup.map((p, i) => [match.teamB.lineupPositions[i], p]).filter(([pos]) => pos !== 'P' && pos !== 'DH')),
  });
  match3d.setFielderRunParams(extractDefenseAttributesFromTeam(match.teamB));
  match3d.setBaseRunners({ b1: null, b2: null, b3: null });
  match3d.setBatterUniform({ ...playerStyle(match.teamA.uniform), jerseyNumber: 4, face: batter });
  match3d.setBatterRunParams({ ...batter.abilities, bats: side('bats'), ...(mode === 'bat' ? { speed: num('speed'), accel: num('speed') } : {}) });
  match3d.setStrikeZoneVisible(mode === 'pitch');
  if (mode === 'pitch') match3d.setCameraMode(cameraMode);
}

const line = (label: string, value: string) => `<div><span>${label}</span><b>${value}</b></div>`;
const ROLES: Record<string, string> = { P: '投手', C: '捕手', '1B': '一塁手', '2B': '二塁手', '3B': '三塁手', SS: '遊撃手', LF: '左翼手', CF: '中堅手', RF: '右翼手' };
const PLAYS: Record<string, string> = { '1B': '単打', '2B': '二塁打', '3B': '三塁打', HR: '本塁打', GROUNDOUT: 'ゴロでアウト', FLYOUT: 'フライでアウト', LINEOUT: 'ライナーでアウト', ERROR: '失策' };
const CALLS: Record<string, string> = { BALL: 'ボール', CALLED_STRIKE: 'ストライク', DEADBALL: 'デッドボール' };

/** 60球の散らばり。捕手側から見た図で、枠がストライクゾーン */
function scatterHtml(shots: PitchOutcome[], mark: PitchOutcome | null): string {
  const X = (v: number) => (v * 100).toFixed(1);
  const Z = (v: number) => (160 - v * 100).toFixed(1);
  const dot = (o: PitchOutcome, on: boolean) => `<circle cx="${X(o.tracking.plateX!)}" cy="${Z(o.tracking.plateZ!)}" r="${on ? 5.5 : PITCH_BALL_RADIUS * 80}" fill="${on ? '#f97316' : o.ballResult === 'CALLED_STRIKE' ? '#facc15' : '#64748b'}" ${on ? 'stroke="#fff" stroke-width="1.5"' : 'opacity=".75"'}/>`;
  return `<svg viewBox="-85 0 170 162" role="img" aria-label="60球の届いた所"><rect x="${X(-STRIKE_ZONE_HALF_W)}" y="${Z(STRIKE_ZONE_TOP)}" width="${STRIKE_ZONE_HALF_W * 200}" height="${(STRIKE_ZONE_TOP - STRIKE_ZONE_BOTTOM) * 100}" fill="none" stroke="#fff" stroke-width="1.5"/>
    <path d="M-85 160H85" stroke="#475569"/>${shots.map((o) => dot(o, false)).join('')}${mark ? dot(mark, true) : ''}</svg>`;
}

let shots: PitchOutcome[] = [];
/** 投げる前・打つ前に分かること。入力を変えるたびに出し直す */
function showNow(fresh: boolean): void {
  if (mode === 'bat') {
    const f = flightOf(batTest(), stadium);
    $('now').innerHTML = `<h2>飛び方（守る選手がいないとき）</h2>${line('飛距離（落ちた所）', `${f.carryM.toFixed(1)} m`)}${line('いちばん高い所', `${f.apexM.toFixed(1)} m`)}${line('落ちるまで', `${f.hangSec.toFixed(2)} 秒`)}${line('行き先', f.result)}`;
    return;
  }
  const t = pitchTest();
  if (fresh) {
    const ready = pitchReady(match, t);
    shots = Array.from({ length: 60 }, (_, i) => throwPitch(ready, t, `many${i}`));
  }
  const speeds = shots.map((o) => o.speedKmh);
  const b = breakCm(t);
  $('now').innerHTML = `<h2>この投手の${t.type}（60球、打者は見送り）</h2>${line('球速', `${Math.min(...speeds)}〜${Math.max(...speeds)} km/h`)}${line('ストライク', `${Math.round((shots.filter((o) => o.ballResult === 'CALLED_STRIKE').length / shots.length) * 100)} %`)}${line('曲がり', `${b.x === 0 ? '横 0' : `${b.x > 0 ? '一塁側' : '三塁側'}へ ${Math.abs(b.x)}`} cm・${b.z >= 0 ? '上' : '下'}へ ${Math.abs(b.z)} cm`)}${scatterHtml(shots, last)}`;
}

function setBusy(on: boolean): void {
  busy = on;
  $<HTMLButtonElement>('go').disabled = on;
  const again = $<HTMLButtonElement>('again');
  if (again) again.disabled = on || !last;
}

function playBat(): void {
  const t = batTest();
  setBusy(true);
  $('result').innerHTML = '';
  dress();
  match3d.playCustomBattedBallTest({
    exitVelocityKmh: t.exit, launchAngleDeg: t.launch, sprayAngleDeg: t.spray,
    runnerSpeed: t.speed, runnerAccel: t.speed, runnerReaction: 50, bats: t.bats,
    onComplete: (s) => {
      $('result').innerHTML = `<h2>守備をつけた結果</h2>${line('判定', s.inPlayOutcome ? PLAYS[s.inPlayOutcome] ?? s.inPlayOutcome : 'ファウル')}${s.primaryFielderRole && s.inPlayOutcome !== 'HR' ? line('処理した野手', ROLES[s.primaryFielderRole] ?? s.primaryFielderRole) : ''}${line('打者が一塁に着く', `${s.firstBaseArrivalSec.toFixed(2)} 秒`)}${s.throwEndSec !== undefined ? line('送球が一塁に着く', `${s.throwEndSec.toFixed(2)} 秒`) : ''}<p>守備の動きや送球には、試合と同じばらつきがあります。</p>`;
      setBusy(false);
    },
  });
}

function playPitch(o: PitchOutcome): void {
  last = o;
  setBusy(true);
  $('result').innerHTML = '';
  dress();
  showNow(false);
  match3d.playPitchAnimation(o, () => setBusy(false), () => {
    $('result').innerHTML = `<h2>いま投げた球</h2>${line('球速', `${o.speedKmh} km/h`)}${line('判定', CALLS[o.ballResult] ?? o.ballResult)}${line('届いた所', `${o.tracking.plateX! >= 0 ? '一塁側' : '三塁側'}へ ${Math.abs(Math.round(o.tracking.plateX! * 100))} cm・高さ ${Math.round(o.tracking.plateZ! * 100)} cm`)}`;
  });
}

function sync(): void {
  for (const el of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]')) if (el !== document.activeElement || el.type !== 'number') el.value = values[el.dataset.key!];
  history.replaceState(null, '', `?${new URLSearchParams({ mode, ...values, ...(query.get('name') ? { name: query.get('name')! } : {}) })}`);
}
let timer = 0;
function changed(): void {
  sync();
  last = null;
  $('result').innerHTML = '';
  setBusy(busy);
  clearTimeout(timer);
  // つまみを動かしている間は、60球の計算を待つ
  timer = window.setTimeout(() => {
    showNow(true);
    if (!busy) dress();
  }, mode === 'pitch' ? 200 : 0);
}

for (const el of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]')) {
  el.addEventListener('input', () => {
    const f = FIELDS.find((x) => x.key === el.dataset.key)!;
    if (!('options' in f)) {
      // 打ちかけ（空や「-」）は、まだ使わない
      const v = Number(el.value);
      if (el.value === '' || !Number.isFinite(v)) return;
      values[f.key] = String(Math.max(f.min, Math.min(f.max, v)));
    } else values[f.key] = el.value;
    changed();
  });
  // 範囲の外や打ちかけの数は、使っている値に戻して見せる
  el.addEventListener('change', () => { el.value = values[el.dataset.key!]; });
}
$('go').onclick = () => {
  if (mode === 'bat') playBat();
  else playPitch(throwPitch(pitchReady(match, pitchTest()), pitchTest(), `one${Date.now()}-${count++}`));
};
if (mode === 'pitch') $('again').onclick = () => { if (last) playPitch(last); };
$('panel').addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-preset], [data-camera]');
  if (!b) return;
  if (b.dataset.preset) {
    for (const [k, v] of Object.entries(PRESETS[Number(b.dataset.preset)][1])) values[k] = String(v);
    changed();
  } else {
    cameraMode = b.dataset.camera as CameraViewMode;
    markCamera();
    match3d.setCameraMode(cameraMode);
  }
});
const markCamera = () => document.querySelectorAll<HTMLElement>('[data-camera]').forEach((b) => b.classList.toggle('on', b.dataset.camera === cameraMode));

markCamera();
sync();
dress();
showNow(true);
setTimeout(() => setBusy(false), 600);
window.addEventListener('resize', () => match3d.resize());
