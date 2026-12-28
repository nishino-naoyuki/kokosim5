/**
 * ゲーム本体を、確認用に途中から開く（開発サーバーだけ、/?debug=…）。セーブデータは読み書きしない。
 *
 * debug=screen … #/main などの画面を、作りたてのチームで開く
 *   date=2026-11-20 … その日の大会が終わった所から開く。tour=AUTUMN_AREA などと area=九州 で、記録室の大会を選ぶ
 * debug=match・opening … 練習試合を、投球画面・開始の場面から始める（自動で投げる）
 * debug=friendly … 球場ビューの「試合をする」。両校のオーダーから、試合を通しで行う（seed を省くと、選手は毎回ちがう）
 * debug=panel&tab=… … 試合画面の「開発用」のパネルを開く
 * debug=操作の名前（test-callout など）と data-* の値 … その場面だけを再生する
 * practice=1 … 試合の画面を、練習試合の見せ方にする（緊迫の寄り・試合後の場面・背番号なし）。付けなければ公式戦の見せ方
 * 共通: name=球場名の一部、crowd=客の入り（0〜1）、speed=1・2・4…、school=学校の番号
 */
import { startShots } from './shots';
import { allSchools } from '../core/schools';
import { dateKey } from '../core/calendar';
import { drawDate, drawQualifier } from '../game/qualifier';
import { ensureBench } from '../game/bench';
import { startSeason } from '../game/season';
import { createNewGame, startTrialGame } from '../game/state';
import type { MatchSpeed } from '../match/types';
import { getAllStadiumCatalog } from '../render/stadium';
import { findStadiums } from '../render/stadiumTour';
import { actions } from '../ui/core';
import { pickTour } from '../ui/screens/records';
import { isDebugReady, openDebugMatch, openFixture } from '../ui/screens/match';
import { createStadiumMatch, stadiumByName, stadiumViewUrl } from './stadiumMatch';

const query = new URLSearchParams(location.search);

/** 画面のボタンを押したのと同じことを、ボタンなしで行う */
function press(act: string, data: Record<string, string> = {}): void {
  const btn = document.createElement('button');
  Object.assign(btn.dataset, data);
  actions[act]?.(btn, new Event('click'));
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export async function startDebug(render: () => void): Promise<void> {
  const kind = query.get('debug')!;
  if (kind === 'friendly') {
    const stadium = stadiumByName(getAllStadiumCatalog(), query.get('name') ?? '阪神甲子園球場');
    const level = query.get('crowd') ? Number(query.get('crowd')) : NaN;
    const crowd = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : undefined;
    const { game, fixture } = createStadiumMatch(stadium, crowd, query.get('seed') ?? undefined);
    startTrialGame(game);
    openFixture(fixture, stadiumViewUrl(stadium.name, query.get('view') ?? 'AIR', crowd));
    render();
    return;
  }
  // 連続写真にして確かめる（shots=枚数、from・to=秒）
  const shots = query.has('shots') ? startShots(query) : null;
  const schools = allSchools().slice().sort((a, b) => b.total - a.total);
  const start = createNewGame(schools[Number(query.get('school') ?? 20)] ?? schools[0], '監督', query.get('seed') ?? 'debug');
  if (query.has('date')) {
    const [year, month, day] = query.get('date')!.split('-').map(Number);
    start.season = startSeason(start.date);
    start.date = { year, month, day };
    // 夏の大会は、抽選の日に組み合わせを決めておく
    const drawn = drawDate(year, start.school.prefecture);
    if (month < 9 && dateKey(start.date) >= dateKey(drawn)) start.qualifier = drawQualifier({ ...start, date: drawn });
  }
  // bench=1 … ベンチ入りの20人と背番号を決めたところから
  if (query.has('bench')) ensureBench(start);
  startTrialGame(start);
  if (query.has('tour')) pickTour(query.get('tour')!, query.get('area') ?? '');
  if (kind === 'screen') {
    render();
    return;
  }

  const catalog = getAllStadiumCatalog();
  const found = findStadiums(catalog, '', query.get('name') ?? '阪神甲子園球場')[0];
  const real = kind === 'match' || kind === 'opening';
  openDebugMatch({
    stadium: catalog[found ?? 0].spec,
    opening: kind === 'opening',
    hold: !real,
    crowd: query.has('crowd') ? Number(query.get('crowd')) : undefined,
    speed: (Number(query.get('speed')) || 2) as MatchSpeed,
    practice: query.has('practice'),
  });
  render();
  if (real) return;

  await wait(700);
  if (kind === 'panel') {
    press('toggle-form-editor');
    press('set-dev-tab', { tab: query.get('tab') ?? 'PHYSICS_LAB' });
    return;
  }
  if (!(kind in actions)) throw new Error(`「${kind}」という場面はありません`);
  const data = Object.fromEntries([...query].filter(([k]) => !['debug', 'name', 'speed', 'crowd', 'practice', 'school', 'seed', 'shots', 'from', 'to', 'cols'].includes(k)));
  const again = document.createElement('button');
  again.textContent = '▶ もう一度';
  again.style.cssText = 'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:999;padding:8px 18px;border:1px solid #64748b;border-radius:6px;background:#0b1220e6;color:#fff;font:700 15px sans-serif;cursor:pointer';
  again.onclick = () => press(kind, data);
  document.body.append(again);
  setInterval(() => { again.style.visibility = isDebugReady() ? 'visible' : 'hidden'; }, 200);
  shots?.begin();
  press(kind, data);
}
