/**
 * 抽選会・開会式・背番号渡しの映像だけを開くページ（開発用、/ceremony-view.html）。
 *
 * scene は draw（抽選会）・opening（開会式）・number（背番号渡し）。
 * cut と t を付けると、その場面のその秒で止めて見られる（例：?scene=draw&cut=3&t=2）。
 * sheet=0.6 で、全場面の（長さの6割の時点の）一覧を出す。
 * huddle（円陣）・interview（ヒーローインタビュー）・sand（甲子園の土）・retire（3年生の引退式）・freshmen（入学式）も、同じように開ける。
 *   huddle：pattern=SHOULDER・CLAP・CAPS・GROUND、reason=KOSHIEN・SENBATSU・FIRST・FINAL、name=球場名
 *   anthem（試合に勝ったあとの校歌）：final=1 で、泣く部員のいる決勝、name=球場名、alps=1（一塁側）・alps=3（三塁側）で、歌ったあとアルプスへ走る
 *   interview・freshmen：n=1・2… で、別の言葉になる
 *   interview：hero=pit で投手、final=1 で優勝した決勝、joke=1 でお調子者。sand：cup=SENBATSU で春、final=1 で準優勝
 * draft（ドラフト会議）・draftpress（指名のあとの会見）：pick=LOT（1位でくじ引き）・TOP（1位の単独指名）・MID（2位から）・FARM（育成）・THREE（3人）・MISS（指名なし）・NONE（志望届なし）
 * closing（優勝した甲子園の閉会式）：cup=SENBATSU で春（紫紺の旗）、foe=県名 で相手校
 * press（日本代表の監督の記者会見）：n=1・2… で別の言葉、face=好きな文字 で監督の顔
 * loading（ロード画面）：walk=run・tumble・rest・jump で犬の動き（省くと、現れるたびに替わる）、t=秒 で止める
 * manager=1 で、引退式に、3年生のマネージャーもいっしょに引退する形にする。
 * left=1 で、背番号渡しに、選ばれなかった3年生がいる形にする。
 * own=1 で、選手宣誓を自校の主将にする。セーブデータには触らない。
 */
import '../ui/app.css';
import { coachPartsFromSeed } from '../core/coach';
import { drawBracket } from '../core/tournamentSim';
import { PREFECTURES, schoolsOf } from '../core/schools';
import { decideBench, suggestBench } from '../game/bench';
import { wavSamples } from '../koka/store';
import { anthemShowOf, freshmenShowOf, huddleOf, interviewShowOf, pressShowOf, retireShowOf, sandShowOf } from '../game/filmShows';
import { HUDDLE_PATTERNS, type HuddlePattern, type HuddleReason } from '../game/filmWords';
import { closingShowOf } from '../game/closingShow';
import { draftPressShowOf, draftShowOf } from '../game/draftShows';
import { joking, sampleAnthem, sampleDraft, sampleHero, samplePress } from './filmSamples';
import { getAllStadiumCatalog, STADIUMS } from '../render/stadium';
import { stadiumByName } from './stadiumMatch';
import { HAND, juniorTeam } from '../ui/format';
import { drawShowOf, numberShowOf, openingShowOf } from '../game/ceremony';
import { drawQualifier, pack, summerAreas } from '../game/qualifier';
import { createNewGame } from '../game/state';
import { playCeremony } from '../ui/ceremony';
import { loadingHtml, readyLoading, startLoading } from '../ui/loading';
import type { WalkName } from '../ui/loadingWalk';
import { schoolName } from '../ui/core';

const query = new URLSearchParams(location.search);
const kind = query.get('scene') ?? 'draw';
const home = query.get('pref') ?? '鳥取県';
const s = createNewGame(schoolsOf(home)[Number(query.get('school') ?? 0)], null, query.get('seed') ?? 'ceremony');

const films = ['huddle', 'anthem', 'interview', 'sand', 'retire', 'freshmen', 'press', 'draft', 'draftpress', 'closing'];
if (films.includes(kind)) {
  if (kind !== 'freshmen') s.date = { year: s.date.year, month: 8, day: 10 };
} else if (kind === 'number') {
  s.date = { year: s.date.year, month: 7, day: 1 };
  s.qualifier = drawQualifier(s);
} else {
  // 各地方でいちばん強い学校を代表にして、本番と同じ形の組み合わせを作る（本番は全試合を計算して決める）
  s.date = { year: s.date.year, month: 8, day: 3 };
  const mine = summerAreas(home).findIndex((a) => a.schools.some((x) => x.id === s.school.id));
  const schools = PREFECTURES.flatMap((p) => summerAreas(p.name).map((a, i) => (p.name === home && i === mine ? s.school : a.schools.reduce((x, y) => (y.total > x.total ? y : x)))));
  const byId = new Map(schools.map((x) => [x.id, x]));
  s.koshien = { year: s.date.year, areaId: 'koshien', slots: drawBracket(schools, s.worldSeed, 0).slots.map((t) => pack(t, t ? byId.get(t.id) : undefined)), games: {} };
}
const numbers = suggestBench(s);
if (query.get('left') === '1') {
  // 3年生が1人外れた形を確かめる
  const [out, sub] = [s.roster.filter((p) => p.grade === 3 && numbers[p.id]).at(-1)!, s.roster.find((p) => !numbers[p.id])!];
  numbers[sub.id] = numbers[out.id];
  delete numbers[out.id];
}
decideBench(s, numbers);

const cut = query.get('cut');
if (kind === 'loading') {
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;inset:0';
  await readyLoading();
  root.innerHTML = loadingHtml(undefined, (query.get('walk') ?? undefined) as WalkName | undefined);
  document.body.append(root);
  void startLoading(root).then(() => {
    if (query.has('t')) for (const a of root.getAnimations({ subtree: true })) { a.pause(); a.currentTime = Number(query.get('t')) * 1000; }
  });
} else playCeremony('映像', async () => {
  if (kind === 'huddle') {
    const pattern = (query.get('pattern') ?? HUDDLE_PATTERNS[0]) as HuddlePattern;
    const reason = (query.get('reason') ?? 'FINAL') as HuddleReason;
    const name = query.get('name');
    const title = { KOSHIEN: `夏の${home}大会 決勝`, SENBATSU: '秋季地区大会 準決勝', FIRST: '夏の甲陽園 1回戦', FINAL: '夏の甲陽園 決勝' }[reason];
    return (await import('../render/ceremony/huddleWorld')).buildHuddleWorld(huddleOf(s, schoolName, { reason, title, foe: '青葉台', pattern, stadium: name ? stadiumByName(getAllStadiumCatalog(), name) : STADIUMS.koshien }));
  }
  const final = query.get('final') === '1';
  s.worldSeed += query.get('n') ?? '';
  if (kind === 'anthem') {
    const { anthem, wav } = await sampleAnthem(schoolName(s.school.name));
    s.anthem = anthem;
    const stadium = query.has('name') ? stadiumByName(getAllStadiumCatalog(), query.get('name')!) : STADIUMS.koshien;
    const show = anthemShowOf(s, { title: `夏の${home}大会`, round: final ? '決勝' : '2回戦', final, foe: '青葉台', score: [5, 3], stadium: stadium.name, ...(query.has('alps') ? { alps: query.get('alps') === '3' ? -1 : 1 } : {}) }, schoolName)!;
    return (await import('../render/ceremony/anthemWorld')).buildAnthemWorld(show, wavSamples(wav));
  }
  if (kind === 'interview') return (await import('../render/ceremony/interviewWorld')).buildInterviewWorld(interviewShowOf(s, joking(s, { ...sampleHero(s, query.get('hero') === 'pit', final), ...(query.has('feat') ? { feat: query.get('feat')! } : {}) }, query.get('joke') === '1'), schoolName)!);
  if (kind === 'sand') {
    const spring = query.get('cup') === 'SENBATSU';
    return (await import('../render/ceremony/sandWorld')).buildSandWorld(sandShowOf(s, { cup: spring ? 'SENBATSU' : 'KOSHIEN', title: spring ? '春のセンバツ' : '夏の甲陽園', round: final ? '決勝' : '2回戦', final, foe: '青葉台', score: [3, 4] }, schoolName)!);
  }
  if (kind === 'retire' && query.get('manager') === '1') s.startYear -= 2;
  if (kind === 'retire') return (await import('../render/ceremony/retireWorld')).buildRetireWorld(retireShowOf(s, schoolName)!);
  if (kind === 'press') {
    samplePress(s);
    if (query.has('face')) s.coach = { family: '大河原', given: '鉄之介', face: coachPartsFromSeed(query.get('face')!) };
    return (await import('../render/ceremony/pressWorld')).buildPressWorld(pressShowOf(s, schoolName)!);
  }
  if (kind === 'draft' || kind === 'draftpress') {
    sampleDraft(s, query.get('pick') ?? 'LOT');
    if (kind === 'draft') return (await import('../render/ceremony/draftWorld')).buildDraftWorld(draftShowOf(s, schoolName)!);
    return (await import('../render/ceremony/draftPressWorld')).buildDraftPressWorld(draftPressShowOf(s, schoolName)!);
  }
  if (kind === 'closing') {
    const foe = schoolsOf(query.get('foe') ?? '大阪府').reduce((a, b) => (b.total > a.total ? b : a));
    return (await import('../render/ceremony/closingCeremonyWorld')).buildClosingCeremonyWorld(closingShowOf(s, { cup: query.get('cup') === 'SENBATSU' ? 'SENBATSU' : 'KOSHIEN', year: s.date.year, foeId: foe.id, score: [5, 3] }, schoolName)!);
  }
  if (kind === 'freshmen') return (await import('../render/ceremony/freshmenWorld')).buildFreshmenWorld(freshmenShowOf(s, schoolName, (p) => `${HAND(p)}　${juniorTeam(p, s.school.prefecture)} 出身`)!);
  if (kind === 'number') return (await import('../render/ceremony/numberWorld')).buildNumberWorld(numberShowOf(s, schoolName)!);
  if (kind === 'opening') {
    const show = openingShowOf(s, schoolName)!;
    if (query.get('own') === '1') show.oath = { team: show.teams[show.ownIndex], leader: show.members[0], number: show.jersey[show.members[0].id], own: true };
    return (await import('../render/ceremony/openingWorld')).buildOpeningWorld(show);
  }
  return (await import('../render/ceremony/drawWorld')).buildDrawWorld(drawShowOf(s, schoolName)!);
}, () => document.body.insertAdjacentHTML('beforeend', '<p style="color:#fff;padding:40px;font-size:20px;position:relative">おわりました。<a style="color:#fde047" href="">もう一度</a></p>'), (p) => {
  Object.assign(window, { ceremony: p });
  const at = query.get('sheet');
  if (at !== null) {
    p.paused = true;
    const wall = document.createElement('div');
    wall.style.cssText = 'position:fixed;inset:0;z-index:9999;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(380px,1fr));gap:4px;background:#222;color:#fff;font-size:12px';
    const from = Number(query.get('from') ?? 0);
    p.cuts.slice(from, from + Number(query.get('n') ?? 99)).forEach((c, k) => {
      p.seek(from + k, c.sec * Number(at));
      const still = c.art && document.querySelector<HTMLImageElement>('.film-art img');
      const src = still ? Object.assign(document.createElement('canvas'), { width: 760, height: 507 }) : document.querySelector<HTMLCanvasElement>('.film-canvas')!;
      if (still) src.getContext('2d')!.drawImage(still, 0, 0, 760, 507);
      const shot = document.createElement('canvas');
      [shot.width, shot.height] = [760, Math.round((760 * src.height) / src.width)];
      shot.style.width = '100%';
      shot.getContext('2d')!.drawImage(src, 0, 0, shot.width, shot.height);
      const cell = document.createElement('div');
      cell.append(shot, `${from + k}　${c.title ?? c.plate?.main ?? ''} ${(c.text ?? '').replace(/<[^>]+>/g, '')}`);
      wall.append(cell);
    });
    document.body.append(wall);
    return;
  }
  if (cut === null) return;
  p.paused = true;
  p.seek(Math.min(Number(cut), p.cuts.length - 1), Number(query.get('t') ?? 1.5));
});
