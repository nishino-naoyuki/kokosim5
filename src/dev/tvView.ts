/**
 * TV中継の打球画面だけを見るページ（開発用、/tv-view.html）。欲しい結果の1球を、その場で作って再生する。
 *
 * play は場面（homeOut・homeSafe・hit・double・hr など。ui/cheerScenes.ts）、seed で打球が変わる。
 * name は球場名の一部、style は TV_BROADCAST・DYNAMIC・SPECTATOR・FIRST_PERSON、cols は一覧の列の数。
 * tense=PITCHER,BATTER,RUNNER,PITCHER_BACK,PRAY_ATTACK,PRAY_DEFENSE で、緊迫の場面の寄りだけを見る。
 * end=touch（マウンドでグラブを合わせる）・end=gather（優勝して集まる）で、試合終了の場面だけを見る。win=A なら先攻が勝つ。
 * near=4 を足すと、球を捕る場所のすぐ近くから、捕る前後だけを撮る（side で角度）。
 * sheet=0.4 で、打った瞬間から 0.4 秒おきの画を一覧にする（from・to で秒の範囲）。
 */
import * as THREE from 'three';
import { extractDefenseAttributesFromTeam } from '../core/fieldingPhysics';
import { createOpponentRoster } from '../core/opponents';
import { Rng } from '../core/rng';
import { allSchools } from '../core/schools';
import { createLiveMatch } from '../match/engine';
import type { TensionCut } from '../match/tension';
import { initMatch3D, setCameraSettings } from '../render/match3d';
import { getAllStadiumCatalog } from '../render/stadium';
import { findStadiums } from '../render/stadiumTour';
import type { Vec3Like } from '../render/broadcastCamera';
import { TV_SPOTS, tvRigs, tvSight } from '../render/tvDirector';
import { CHEER_SCENES, makeCheerScene } from '../ui/cheerScenes';
import { playerStyle } from '../render/uniformStyle';

const query = new URLSearchParams(location.search);
const play = query.get('play') ?? 'homeOut';
const seed = query.get('seed') ?? '1';
const sheet = Number(query.get('sheet')) || 0;
const catalog = getAllStadiumCatalog();
const { spec } = catalog[findStadiums(catalog, '', query.get('name') ?? '阪神甲子園球場')[0] ?? 0];

// 一覧を作るときは、時計を自分で進める（画面が隠れていても、同じ画になる）
let clock = performance.now();
let frames: FrameRequestCallback[] = [];
if (sheet) {
  performance.now = () => clock;
  window.requestAnimationFrame = (f) => frames.push(f);
}
const tick = (ms: number) => {
  clock += ms;
  const now = frames;
  frames = [];
  for (const f of now) f(clock);
};

const field = document.getElementById('field')!;
if (sheet) Object.assign(field.style, { width: '960px', height: '540px', right: 'auto', bottom: 'auto' });
const match3d = initMatch3D(field, spec);
setCameraSettings({ style: (['DYNAMIC', 'SPECTATOR', 'FIRST_PERSON'] as const).find((v) => v === query.get('style')) ?? 'TV_BROADCAST' });

const top = allSchools().slice().sort((a, b) => b.total - a.total);
const team = (id: string, i: number, color: string) => ({
  id, name: top[i].name, prefecture: '', isPlayerTeam: false, roster: createOpponentRoster('tv', top[i], 2026, 'SUMMER', id),
  uniform: { capColor: color, shirtColor: '#f8fafc', pantsColor: '#f8fafc', underShirtColor: color },
});
const match = createLiveMatch({ matchId: 'tv', tournamentTitle: '', roundName: '', stadium: spec, teamA: team('A', new Rng(seed).int(0, 30), '#7f1d1d'), teamB: team('B', 40, '#1e3a8a') });
match.teamA.currentBatterIndex = new Rng(`b${seed}`).int(0, 8);

const made = makeCheerScene(match, play, seed);
if (!made) throw new Error('場面を作れませんでした');
const { base, outcome, batter } = made;
const [bat, def] = base.isBottom ? [base.teamB, base.teamA] : [base.teamA, base.teamB];

const tense = (query.get('tense') || undefined)?.split(',') as TensionCut[] | undefined;

/** 試合終了の場面（ゲーム本体の playGameSetScene と同じ渡し方） */
const ENDINGS: Record<string, { kind: 'TOUCH' | 'GATHER'; name: string; main: string }> = {
  touch: { kind: 'TOUCH', name: '試合終了：ハイタッチ', main: 'ゲームセット' },
  gather: { kind: 'GATHER', name: '試合終了：マウンドに集まる', main: '優勝！' },
};
const ending = ENDINGS[query.get('end') ?? ''];

function startEnding(done: () => void): void {
  const winner = query.get('win') === 'A' ? match.teamA : match.teamB;
  match3d.setPitcherThrows(winner.pitcher.player.throws === 'L' ? 'L' : 'R');
  match3d.setPitcherUniform({ ...playerStyle(winner.uniform), jerseyNumber: 1 });
  match3d.setDefenseFaces({
    P: winner.pitcher.player,
    ...Object.fromEntries((['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'] as const).map((pos) => [pos, winner.lineup.find((p) => p.position === pos)])),
  });
  const mates = [...new Set([...winner.bench, ...winner.bullpen])].map((p, i) => ({ face: p, jerseyNumber: i + 10 }));
  const title = document.createElement('div');
  title.id = 'title';
  title.className = ending.kind === 'GATHER' ? 'champion' : '';
  title.innerHTML = `<b>${ending.main}</b>`;
  title.onclick = () => match3d.skipGameSet();
  if (!sheet) document.body.append(title);
  match3d.playGameSet(ending.kind, mates, winner === match.teamB, () => {
    title.remove();
    done();
  });
}

function start(done: () => void, impact: () => void = () => {}): void {
  if (ending) {
    startEnding(done);
    impact();
    return;
  }
  match3d.setPitcherThrows(def.pitcher.player.throws === 'L' ? 'L' : 'R');
  match3d.setPitcherUniform({ ...playerStyle(def.uniform), jerseyNumber: 1 });
  match3d.setBatterUniform({ ...playerStyle(bat.uniform), jerseyNumber: 4, face: batter });
  match3d.setBatterRunParams({ ...batter.abilities, bats: batter.bats === 'L' ? 'L' : 'R' });
  match3d.setFielderRunParams(extractDefenseAttributesFromTeam(def));
  match3d.setBaseRunners(base.bases);
  match3d.setDefenseFaces({ P: def.pitcher.player });
  if (tense) {
    match3d.playTension(tense, base.isBottom);
    impact();
    const wait = () => (match3d.isTensionActive() ? requestAnimationFrame(wait) : done());
    wait();
    return;
  }
  const mates = bat.lineup.slice(0, 6).map((p, i) => ({ face: p, jerseyNumber: i + 2 }));
  match3d.playPitchAnimation(outcome, done, impact, undefined, {
    cheer: outcome.runsScored > 0 ? { style: play === 'hr' ? 'HR' : /walkoff/i.test(play) ? 'WALKOFF' : play === 'first' ? 'FIRST' : play === 'add' || play === 'homeSafe' ? 'PLAIN' : 'LEAD', level: 2, mates, next: mates[1], bench: base.isBottom ? 1 : -1 } : undefined,
  });
}

const link = (over: Record<string, string>) => `?${new URLSearchParams({ ...Object.fromEntries(query), ...over })}`;
const bar = document.getElementById('bar')!;
/** 中継カメラから主な場所が見えるかを、球場ごとに調べる（開発者ツールから tv.blocked(0, 40) のように呼ぶ） */
const blocked = (from: number, to: number): string[] => catalog.slice(from, to).flatMap(({ spec: s }) => {
  match3d.setStadium(s);
  const see = tvSight(match3d.scene);
  const rigs = tvRigs(s, see);
  const bad = [['主', rigs.main, TV_SPOTS.main], ['本塁', rigs.home, TV_SPOTS.home], ...rigs.low.map((l) => [l.id, l.pos, TV_SPOTS.low])] as [string, Vec3Like, readonly Vec3Like[]][];
  const text = bad.map(([id, pos, spots]) => [id, spots.length - see(pos, spots)]).filter(([, n]) => n);
  return text.length > 0 || rigs.low.length < 3 ? [`${s.name}: ${JSON.stringify(text)} 低いカメラ${rigs.low.length}`] : [];
});
Object.assign(window, { tv: { match3d, outcome, blocked, count: catalog.length } });

if (sheet) {
  bar.remove();
  const wall = Object.assign(document.createElement('div'), { id: 'sheet' });
  wall.style.gridTemplateColumns = `repeat(${query.get('cols') ?? 5}, 1fr)`;
  document.body.append(wall);
  // eye・look を渡すと、中継カメラの代わりにその位置から撮る（近くで形を確かめる用）
  const [eye, aim] = ['eye', 'look'].map((k) => query.get(k)?.split(',').map(Number));
  const close = eye && aim ? new THREE.PerspectiveCamera(Number(query.get('fov')) || 30, 16 / 9, 0.1, 400) : null;
  close?.position.set(eye![0], eye![1], eye![2]);
  close?.lookAt(aim![0], aim![1], aim![2]);
  // near=4 で、球を捕る場所から 4m（本塁側の斜め前。side で左右の角度）に寄り、捕る前後だけを撮る
  const near = Number(query.get('near')) || 0;
  const spot = outcome.tracking.interceptPos;
  const catchAt = outcome.tracking.interceptTimeSec;
  const zoom = near && spot && catchAt !== undefined ? new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 400) : null;
  if (zoom && spot) {
    const a = Math.atan2(-spot.x, -spot.z) + (Number(query.get('side') ?? 35) * Math.PI) / 180;
    zoom.position.set(spot.x + Math.sin(a) * near, 1.5, spot.z + Math.cos(a) * near);
    zoom.lookAt(spot.x, 1.0, spot.z);
  }
  const [from, to] = [Number(query.get('from') ?? (zoom ? catchAt! - 0.6 : 0)), Number(query.get('to') ?? (zoom ? catchAt! + 0.7 : 30))];
  let done = false;
  let hitAt = Infinity;
  tick(16);
  start(() => { done = true; }, () => { hitAt = clock; });
  let next = from;
  for (let i = 0; i < 2400 && !done; i++) {
    tick(1000 / 60);
    const t = (clock - hitAt) / 1000;
    if (t > to) break;
    if (t < next) continue;
    next += sheet;
    if (close ?? zoom) match3d.renderer.render(match3d.scene, (close ?? zoom)!);
    const shot = Object.assign(document.createElement('canvas'), { width: 640, height: 360 });
    shot.getContext('2d')!.drawImage(match3d.renderer.domElement, 0, 0, 640, 360);
    const cell = document.createElement('div');
    const label = document.createElement('span');
    label.textContent = `${t.toFixed(1)}秒`;
    cell.append(shot, label);
    wall.append(cell);
  }
  field.style.visibility = 'hidden';
  wall.append(`${ending?.name ?? CHEER_SCENES[play].name}（できあがり）`);
} else {
  // ポータル（/debug.html）の中では、場面は左の一覧で選ぶ
  const inPortal = window.parent !== window;
  bar.innerHTML = `<button id="again">▶ もう一度</button><a href="${link({ seed: `${Number(seed) + 1}` })}">${tense || ending ? '別の選手' : '別の打球'}</a>`
    + (inPortal ? '' : `<a class="${tense ? 'on' : ''}" href="${link({ end: '', play: 'homeSafe', tense: 'PITCHER,BATTER,RUNNER,PRAY_DEFENSE,PITCHER_BACK,PRAY_ATTACK' })}">緊迫の場面</a>`
    + Object.entries(ENDINGS).map(([id, e]) => `<a class="${e === ending ? 'on' : ''}" href="${link({ end: id, tense: '' })}">${e.name}</a>`).join('')
    + Object.entries(CHEER_SCENES).map(([id, c]) => `<a class="${id === play && !ending && !tense ? 'on' : ''}" href="${link({ play: id, tense: '', end: '' })}">${c.name}</a>`).join(''));
  const go = () => {
    bar.style.opacity = '0.25';
    start(() => { bar.style.opacity = '1'; });
  };
  document.getElementById('again')!.onclick = go;
  setTimeout(go, 800);
  window.addEventListener('resize', () => match3d.resize());
}
