/** 記録室の「録画」。残した試合を左で選び、右の得点と名場面から見る */
import { filmState, filmedMatch } from '../game/filming';
import { TAPE_VERSION, type TapeHead, type TapeSide } from '../game/tape';
import { dropVideo, VIDEO_MAX, videoBody, videoHeads } from '../game/videos';
import { stadiumName } from '../render/stadiumName';
import { closeModal, openModal, registerActions, requestRender, schoolName, toast } from './core';
import { esc } from './format';

/** 一覧は一度読んだら覚えておく。null はまだ読んでいない */
let heads: TapeHead[] | null = null;
let reading = false;
let broken = false;
let picked = '';

/** 録画を残した・消したとき、次に開いたら読み直す */
export function videosChanged(): void {
  heads = null;
  broken = false;
}

async function readHeads(): Promise<void> {
  if (reading) return;
  reading = true;
  try {
    heads = await videoHeads();
  } catch {
    heads = [];
    broken = true;
  }
  reading = false;
  requestRender();
}

const ours = (h: TapeHead): TapeSide => h.teams.find((t) => t.mine) ?? h.teams[0];
const theirs = (h: TapeHead): TapeSide => h.teams.find((t) => t !== ours(h))!;
const scoreOf = (h: TapeHead): string => `${ours(h).runs}-${theirs(h).runs}`;
const cardText = (h: TapeHead): string => `<span class="rg-res">${h.won ? '○' : '●'}</span><span class="rg-mid"><b>${scoreOf(h)}　${esc(schoolName(theirs(h).name))}</b><span>${esc(h.title)}</span></span><span class="rg-date">${h.date.replaceAll('-', '/')}</span>`;
const lose = (h: TapeHead): string => (h.won ? 'win' : 'lose');

/** 録画がいっぱいのとき、どれと入れかえるかを選ぶ */
export async function videoFullHtml(): Promise<string> {
  const list = await videoHeads();
  return `<div class="modal-back"><div class="modal vd-full" role="dialog" aria-label="入れかえる録画を選ぶ"><div class="modal-head"><h2>入れかえる録画を選ぶ</h2><button class="x" data-act="close-modal">✕ やめる</button></div>
    <div class="modal-pane"><p>録画は${VIDEO_MAX}本までです。選んだ録画を消して、この試合を残します。</p>
    <div class="rec-games">${list.map((h) => `<button class="rec-game ${lose(h)}" data-act="video-save" data-instead="${esc(h.id)}">${cardText(h)}</button>`).join('')}</div></div></div></div>`;
}

export function videoRoomHtml(lineTable: (rows: [string, (number | string)[], number, number, number, boolean][]) => string): string {
  if (!heads) {
    void readHeads();
    return '<p class="rec-say">録画を読み込んでいます…</p>';
  }
  const h = heads.find((x) => x.id === picked) ?? heads[0];
  const waiting = filmState() === 'READY' ? filmedMatch() : null;
  const empty = broken ? 'この端末では、録画の置き場所を開けませんでした。' : '試合が終わったあとの成績の画面で「🎥 録画を残す」を押すと、ここに残ります。';
  return `<div class="board rec-hist rec-video">
    <div class="bd-panel"><div class="bd-head">録画 ${heads.length} / ${VIDEO_MAX}本</div>
      <div class="rec-games pane-scroll">${waiting ? `<button class="btn gold" data-act="video-save">🎥 さっきの試合（${waiting.scoreA}-${waiting.scoreB}）を残す</button>` : ''}${heads.map((x) => `<button class="rec-game ${lose(x)} ${x === h ? 'on' : ''}" data-act="video-pick" data-id="${esc(x.id)}">${cardText(x)}</button>`).join('')}${heads.length ? '' : `<p class="rec-say">${empty}</p>`}</div></div>
    ${h ? detail(h, lineTable) : ''}
  </div>`;
}

function detail(h: TapeHead, lineTable: Parameters<typeof videoRoomHtml>[0]): string {
  const old = h.v !== TAPE_VERSION;
  return `<div class="bd-panel"><div class="rec-detail pane-scroll">
      <div class="rec-card ${h.won ? '' : 'lose'}"><span>${h.date.replaceAll('-', '/')}　${esc(h.title)}　🏟️ ${esc(stadiumName(h.stadium))}</span></div>
      ${lineTable(h.teams.map((t) => [schoolName(t.name), t.line.map((v) => (v < 0 ? 'X' : v)), t.runs, t.hits, t.errors, t.mine]))}
      ${h.from ? `<p class="rec-say">途中の${h.from}からの録画です。</p>` : ''}${old ? '<p class="rec-say">前の版の録画なので、見られません。</p>' : ''}
      ${h.scenes.length && !old ? `<b>名場面から見る</b><div class="vd-scenes">${h.scenes.map(([at, when, what]) => `<button class="btn" data-act="video-play" data-id="${esc(h.id)}" data-at="${at}"><i>${esc(when)}</i>${esc(what)}</button>`).join('')}</div>` : ''}</div>
    <div class="vd-foot"><button class="btn" data-act="video-drop-ask" data-id="${esc(h.id)}">🗑 消す</button><button class="btn-playball" data-act="video-play" data-id="${esc(h.id)}" data-at="0" ${old ? 'disabled' : ''}>▶ 最初から見る</button></div></div>`;
}

registerActions({
  'video-pick': (el) => {
    picked = el.dataset.id!;
    requestRender();
  },
  'video-play': async (el) => {
    const head = heads?.find((h) => h.id === el.dataset.id);
    if (!head) return;
    (el as HTMLButtonElement).disabled = true;
    picked = head.id;
    const [entries, { playVideo }] = await Promise.all([videoBody(head.id), import('./screens/match')]);
    // 読む間に、ほかの画面へ移っていたら始めない
    if (location.hash !== '#/records') return;
    if (!entries?.length) toast('この録画は、読めませんでした');
    else playVideo({ head, entries }, Number(el.dataset.at));
    (el as HTMLButtonElement).disabled = false;
  },
  'video-drop-ask': (el) => {
    const h = heads?.find((x) => x.id === el.dataset.id);
    if (!h) return;
    openModal(`<div class="modal-back"><div class="modal held-ask" role="dialog" aria-label="録画を消す"><div class="modal-head"><h2>この録画を消しますか？</h2></div>
      <p>${esc(h.title)}　${esc(schoolName(theirs(h).name))}戦　<b>${scoreOf(h)}</b><br><small>消した録画は、元に戻せません。</small></p>
      <div class="held-btns"><button class="btn" data-act="close-modal">残しておく</button><button class="btn danger" data-act="video-drop" data-id="${esc(h.id)}">録画を消す</button></div></div></div>`);
  },
  'video-drop': async (el) => {
    closeModal();
    try {
      await dropVideo(el.dataset.id!);
    } catch {
      toast('録画を消せませんでした');
    }
    videosChanged();
    requestRender();
  },
});
