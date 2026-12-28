/**
 * 抽選会・開会式・背番号渡しの映像だけを開くページ（開発用、/ceremony-view.html）。
 *
 * scene は draw（抽選会）・opening（開会式）・number（背番号渡し）。
 * cut と t を付けると、その場面のその秒で止めて見られる（例：?scene=draw&cut=3&t=2）。
 * sheet=0.6 で、全場面の（長さの6割の時点の）一覧を出す。
 * left=1 で、背番号渡しに、選ばれなかった3年生がいる形にする。
 * own=1 で、選手宣誓を自校の主将にする。セーブデータには触らない。
 */
import '../ui/app.css';
import { drawBracket } from '../core/tournamentSim';
import { PREFECTURES, schoolsOf } from '../core/schools';
import { decideBench, suggestBench } from '../game/bench';
import { drawShowOf, numberShowOf, openingShowOf } from '../game/ceremony';
import { drawQualifier, pack, summerAreas } from '../game/qualifier';
import { createNewGame } from '../game/state';
import { playCeremony } from '../ui/ceremony';
import { schoolName } from '../ui/core';

const query = new URLSearchParams(location.search);
const kind = query.get('scene') ?? 'draw';
const home = query.get('pref') ?? '鳥取県';
const s = createNewGame(schoolsOf(home)[Number(query.get('school') ?? 0)], '西野', query.get('seed') ?? 'ceremony');

if (kind === 'number') {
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
playCeremony('映像', async () => {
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
