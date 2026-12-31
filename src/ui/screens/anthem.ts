/** 校歌作成。歌詞と曲調から自校の校歌を作り、決定すると公式戦に勝ったあとに流れる */
import { sfx, type MusicHandle } from '../../audio/sfx';
import { matchLines, PRESET_NAMES, presetLyrics, toSinging, type Anthem } from '../../game/anthem';
import { game, touch } from '../../game/state';
import { formatChordName, getChordTones } from '../../koka/chords';
import { closeKoka, koka, openKoka } from '../../koka/client';
import type { BackingResult } from '../../koka/engine';
import { countLyricsStats, MAX_LINES, MAX_SYLLABLES } from '../../koka/lyrics';
import { dropWav, keepWav } from '../../koka/store';
import { getStyle, KOKA_STYLES } from '../../koka/styles';
import { FX_OPTIONS, MIDI_SCALE, NOTE_NAMES, SAMPLE_RATE, type KokaNote, type KokaScore } from '../../koka/types';
import { encodeWavBlob } from '../../koka/wav';
import { closeModal, go, openModal, registerActions, requestRender, schoolFull, toast, type ScreenId } from '../core';
import { wavSlot } from '../filmFlow';
import { esc } from '../format';
import { openSchoolPopup } from '../schoolPopup';
import { closeWriter, openWriter, usesWriter, type WriterField } from '../anthemWriter';
import '../anthem.css';

const VOICES = [1, 4, 6, 12, 18] as const;
const BARS = [4, 6, 8, 12, 16, 20, 24] as const;
const TAGS = ['Aメロ', 'Bメロ', 'サビ', 'ためる', '伸ばす'] as const;
const TAKES_KEPT = 5;

/** 作った曲。samples は、歌わせ直しが要るときに空にする */
interface Take { no: number; score: KokaScore; lyrics: string; manual: boolean; voices: number; fx: number; samples: Float32Array | null }
interface Desk {
  world: string;
  sing: string; show: string; kana: string; title: string;
  /** 左の欄で開いている歌詞 */
  sheet: 'SING' | 'SHOW';
  manual: boolean;
  style: number; bars: number; voices: number; fx: number;
  /** 伴奏から作るときの伴奏と、決めたしるし */
  backing: BackingResult | null; locked: boolean;
  takes: Take[]; at: number; serial: number;
  /** 音の高さと長さを直す画面を開いているか */
  roll: boolean; note: number;
  /** 登録してある校歌を開いた曲か（変えていなければ、決定し直さなくてよい） */
  saved: number | null;
}

let desk: Desk | null = null;
let from: ScreenId = 'main';
/** 高校の詳細から来たとき、戻って開き直す学校 */
let backTo: string | null = null;
let busy = '';
let loaded = false;
let trouble = '';
let playing: { handle: MusicHandle; sec: number; what: 'TAKE' | 'BACKING' } | null = null;
let timer = 0;
/** 画面を離れた回数。離れたあとに終わった合成は、使わない */
let visits = 0;

const take = (): Take | null => desk?.takes[desk.at] ?? null;

function openDesk(): Desk {
  const s = game();
  if (desk?.world === s.worldSeed) return desk;
  const base = { world: s.worldSeed, sheet: 'SING' as const, manual: false, bars: 12, backing: null, locked: false, takes: [], at: 0, serial: 0, roll: false, note: 0, saved: null, kana: '' };
  const a = s.anthem;
  if (a) return (desk = { ...base, sing: a.song.lyrics, show: a.lines.map((l) => l.text).join('\n'), title: a.title, manual: !!a.omitGuide, style: a.song.styleIndex, voices: a.song.voiceCount, fx: a.song.fxMask });
  const { sing, show } = presetLyrics(0, '', '');
  return (desk = { ...base, sing, show, title: '', style: 0, voices: 6, fx: 0 });
}

// ---------------------------------------------------------------------------
// 流す・止める
// ---------------------------------------------------------------------------
function stop(): void {
  clearInterval(timer);
  playing?.handle.stop(0.15);
  playing = null;
}
function start(samples: Float32Array, what: 'TAKE' | 'BACKING'): void {
  stop();
  playing = { handle: sfx.playMusic(samples, SAMPLE_RATE), sec: samples.length / SAMPLE_RATE, what };
  timer = window.setInterval(() => {
    if (!playing) return;
    if (playing.handle.ended()) {
      // 文字を入れている途中なら、描き直しを待つ
      if (document.activeElement?.matches('#an-text, #an-kana, #an-title')) return;
      stop();
      requestRender();
      return;
    }
    const t = playing.handle.time();
    const bar = document.querySelector<HTMLElement>('.an-bar i');
    if (bar) bar.style.width = `${Math.min(100, (t / playing.sec) * 100)}%`;
    const now = take();
    const line = document.querySelector('.an-now');
    if (!line || !now || playing.what !== 'TAKE') return;
    const i = now.score.timings.filter((x) => x <= t + 0.2).length - 1;
    line.textContent = i < 0 ? '♪ 前奏' : now.score.lineLabels[i].replace('　', '｜');
  }, 100);
}

/** 重い処理の間は、ボタンを押せなくする。画面を離れていたら、結果を捨てる */
async function work(label: string, job: (live: () => boolean) => Promise<void>): Promise<void> {
  if (busy) return;
  const mine = visits;
  busy = label;
  trouble = '';
  requestRender();
  try {
    await job(() => mine === visits);
  } catch (e) {
    if (mine === visits) trouble = e instanceof Error ? e.message : String(e);
  }
  if (mine !== visits) return;
  busy = '';
  requestRender();
}

const renderJob = (t: Take) => ({ score: t.score, voiceCount: t.voices, fxMask: t.fx, omitGuideMelody: t.manual });
async function sampled(t: Take): Promise<Float32Array> {
  return (t.samples ??= await koka('render', renderJob(t)));
}
const sing = (t: Take): Promise<void> => work('歌声を作っています…', async (live) => {
  const samples = await sampled(t);
  if (live()) start(samples, 'TAKE');
});

/** Workerから戻った楽譜は、sequence と marks が別の写しになっているので、つなぎ直す */
const linked = (score: KokaScore): KokaScore => ({ ...score, marks: score.sequence.filter((n) => n.p != null) });

function addTake(d: Desk, score: KokaScore, lyrics: string): Take {
  const made: Take = { no: ++d.serial, score: linked(score), lyrics, manual: d.manual, voices: d.voices, fx: d.fx, samples: null };
  d.takes = [made, ...d.takes].slice(0, TAKES_KEPT);
  d.at = 0;
  d.note = 0;
  return made;
}

function compose(): void {
  const d = openDesk();
  const locked = d.manual ? d.backing : null;
  if (d.manual && !(locked && d.locked)) return toast('先に、伴奏を作って決めてください');
  stop();
  void work('作曲して、歌声を作っています…', async (live) => {
    const lyrics = toSinging(d.sing);
    const score = await koka('compose', { lyrics, styleIndex: locked?.styleIndex ?? d.style, fixedChords: locked?.barChords ?? null });
    const made = addTake(d, score, lyrics);
    const samples = await sampled(made);
    if (!live()) return;
    if (d.manual) d.roll = true;
    start(samples, 'TAKE');
  });
}

function makeBacking(): void {
  const d = openDesk();
  stop();
  void work('伴奏を作っています…', async (live) => {
    const backing = await koka('backing', { styleIndex: d.style, bars: d.bars });
    if (!live()) return;
    d.backing = backing;
    d.locked = false;
    start(backing.buffer, 'BACKING');
  });
}

/** この曲を、自校の校歌にする。音声（WAV）もここで作って、しまっておく */
function decide(): void {
  const d = openDesk();
  const t = take();
  if (!t) return;
  stop();
  void work('校歌を保存しています…', async (live) => {
    const lines = matchLines(t.score.timings, t.score.lineLabels, d.show);
    const { song, wav, sec } = await koka('finish', { ...renderJob(t), lyrics: t.lyrics });
    if (!live()) return;
    const anthem: Anthem = { song, title: d.title.trim(), lines, sec, ...(t.manual ? { omitGuide: true } : {}) };
    game().anthem = anthem;
    touch();
    d.saved = t.no;
    await keepWav(wavSlot(), anthem, wav);
    toast('🎵 校歌に決定しました。公式戦に勝つと流れます');
  });
}

function saveWav(): void {
  const t = take();
  if (!t) return;
  void work('WAVを作っています…', async (live) => {
    const samples = await sampled(t);
    if (!live()) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(encodeWavBlob(samples));
    a.download = `${schoolFull(game().school.name)}_校歌.wav`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  });
}

// ---------------------------------------------------------------------------
// 画面
// ---------------------------------------------------------------------------
const chip = (act: string, v: string | number, label: string, on: boolean, title = ''): string =>
  `<button class="an-chip ${on ? 'on' : ''}" data-act="${act}" data-v="${v}" aria-pressed="${on}" ${title ? `title="${esc(title)}"` : ''} ${busy ? 'disabled' : ''}>${label}</button>`;

function countHtml(d: Desk): string {
  const { syllables, lines } = countLyricsStats(toSinging(d.sing));
  const shown = d.show.split('\n').filter((l) => l.trim()).length;
  const over = syllables > MAX_SYLLABLES || lines > MAX_LINES;
  const off = shown > 0 && shown !== lines;
  return `<span class="${over ? 'bad' : ''}">${syllables}/${MAX_SYLLABLES}音・${lines}/${MAX_LINES}行</span>${off ? `<span class="bad">画面の歌詞は${shown}行（そろえてください）</span>` : ''}`;
}

function lyricsPanel(d: Desk): string {
  const own = d.sheet === 'SING';
  const phone = usesWriter();
  return `<div class="bd-panel an-words">
    <div class="tabset an-tabs"><button class="${own ? 'on' : ''}" data-act="an-sheet" data-v="SING">歌う歌詞<small>ひらがな</small></button><button class="${own ? '' : 'on'}" data-act="an-sheet" data-v="SHOW">画面の歌詞<small>漢字もOK</small></button></div>
    <textarea id="an-text" spellcheck="false" ${phone ? 'readonly' : ''} aria-label="${own ? '歌う歌詞' : '画面に出す歌詞'}" placeholder="${own ? 'ひらがなで入れてください' : '空にすると、ひらがなの歌詞を出します'}">${esc(own ? d.sing : d.show)}</textarea>
    <div class="an-count" id="an-count">${countHtml(d)}</div>
    ${phone ? '<button class="btn gold an-write" data-act="an-write" data-v="text">✏️ 歌詞を書く（縦画面）</button>' : own ? `<div class="an-tags">${TAGS.map((t) => `<button data-act="an-tag" data-v="${t}">[${t}]</button>`).join('')}</div>` : '<p class="an-note">歌う歌詞と、行の数をそろえてください。試合のあとに、縦書きで2行ずつ出ます。</p>'}
    <div class="an-preset"><input id="an-kana" type="text" maxlength="12" placeholder="校名の読み" title="入れてから右の歌詞を選ぶと、校名が入ります（例：あおば）" aria-label="校名の読み" value="${esc(d.kana)}">${PRESET_NAMES.map((n, i) => `<button data-act="an-preset" data-v="${i}">${n}</button>`).join('')}</div>
  </div>`;
}

function soundPanel(d: Desk): string {
  const made = d.backing;
  return `<div class="bd-panel an-sound">
    <div class="tabset an-tabs"><button class="${d.manual ? '' : 'on'}" data-act="an-mode" data-v="AUTO">🎼 おまかせ作曲</button><button class="${d.manual ? 'on' : ''}" data-act="an-mode" data-v="MANUAL">🎹 伴奏から作曲</button></div>
    <div class="pane-scroll an-scroll">
      <h4>曲調<small>${esc(getStyle(d.style).description)}・テンポ${getStyle(d.style).bpm}</small></h4>
      <div class="an-grid">${KOKA_STYLES.map((s) => chip('an-style', s.index, s.name, s.index === d.style, s.description)).join('')}</div>
      ${d.manual ? `<h4>伴奏<small>${made ? (d.locked ? '決まりました。「作曲する」で歌を乗せます' : '気に入ったら、決めてください') : '小節の数を選んで、伴奏を作ります'}</small></h4>
        <div class="an-row">${BARS.map((b) => chip('an-bars', b, `${b}小節`, b === d.bars)).join('')}</div>
        <div class="an-row"><button class="btn" data-act="an-backing" ${busy || !loaded ? 'disabled' : ''}>🎹 伴奏を作る</button>
          <button class="btn" data-act="an-hear" ${busy || !made ? 'disabled' : ''}>${playing?.what === 'BACKING' ? '■ 止める' : '▶ 伴奏を聴く'}</button>
          <button class="btn ${d.locked ? 'green' : 'gold'}" data-act="an-lock" ${busy || !made ? 'disabled' : ''}>${d.locked ? '🔒 この伴奏で作曲中' : '📌 この伴奏に決める'}</button></div>` : ''}
      <h4>歌う人数</h4>
      <div class="an-row">${VOICES.map((v) => chip('an-voices', v, v === 1 ? '独唱' : `${v}人`, v === d.voices)).join('')}</div>
      <h4>合いの手<small>あとから変えても、メロディーは変わりません</small></h4>
      <div class="an-grid an-fx">${FX_OPTIONS.map((f) => chip('an-fx', f.bit, `${f.icon} ${f.name}`, !!(d.fx & (1 << f.bit)))).join('')}</div>
      <h4>曲名<small>空でもかまいません</small></h4>
      <input id="an-title" type="text" maxlength="14" placeholder="例：栄光の丘" aria-label="曲名" value="${esc(d.title)}">
      ${game().anthem ? '<button class="btn an-drop" data-act="an-drop">校歌の登録をやめる</button>' : ''}
    </div></div>`;
}

const lengthRoom = (t: Take, note: KokaNote): boolean => {
  const next = t.score.sequence[t.score.sequence.indexOf(note) + 1];
  return !!next && next.b === note.b && next.l >= (next.c === '_' ? 0.5 : 1);
};

function rollPanel(d: Desk, t: Take): string {
  const style = getStyle(t.score.styleIndex);
  const { marks, sequence, barInfo } = t.score;
  const note = marks[d.note];
  const cols = sequence.slice(1, -1).map((n) => {
    const id = marks.indexOf(n);
    const chord = barInfo[n.b]?.chord ?? 'C';
    const fits = getChordTones(chord, style.useSevenths);
    const cells = Array.from({ length: 10 }, (_, i) => 9 - i).map((p) => (id < 0 ? '<i></i>'
      : `<button data-act="an-pitch" data-n="${id}" data-v="${p}" class="${n.p === p ? 'at' : fits.includes(p) ? 'fit' : ''}" aria-label="${esc(n.c)} ${NOTE_NAMES[p]}"></button>`)).join('');
    return `<div class="an-col ${id === d.note && id >= 0 ? 'sel' : ''}" style="width:${Math.max(34, n.l * 44)}px"><b ${id < 0 ? '' : `data-act="an-pick" data-n="${id}"`}>${n.c === '_' ? '休' : esc(n.c)}</b>${cells}<small>${formatChordName(chord, style.useSevenths)}</small></div>`;
  }).join('');
  return `<div class="bd-panel an-roll"><div class="an-rollbar"><b>${note ? `「${esc(note.c)}」${NOTE_NAMES[note.p!]}・${note.l}拍` : ''}</b>
      <button class="btn" data-act="an-step" data-v="1" ${busy || !note || note.p! >= 9 ? 'disabled' : ''}>▲ 高く</button><button class="btn" data-act="an-step" data-v="-1" ${busy || !note || note.p! <= 0 ? 'disabled' : ''}>▼ 低く</button>
      <button class="btn" data-act="an-len" data-v="-0.5" ${busy || !note || note.l <= 0.5 ? 'disabled' : ''}>短く</button><button class="btn" data-act="an-len" data-v="0.5" ${busy || !note || !lengthRoom(t, note) ? 'disabled' : ''}>長く</button>
      <span>マスを押しても、音の高さが変わります。<em></em>は伴奏に合う音</span></div>
    <div class="an-rows"><div class="an-axis"><b></b>${[...NOTE_NAMES].reverse().map((x) => `<span>${x}</span>`).join('')}<small></small></div><div class="an-cols" id="an-cols">${cols}</div></div></div>`;
}

/** 描き直す前に、文字を入れていた欄 */
let typing: { id: string; from: number; to: number; top: number } | null = null;

export function renderAnthem(): string {
  const d = openDesk();
  const box = document.activeElement as HTMLTextAreaElement | null;
  typing = box?.matches('#an-text, #an-kana, #an-title') ? { id: box.id, from: box.selectionStart, to: box.selectionEnd, top: box.scrollTop } : null;
  const t = take();
  const s = game();
  const off = busy || !loaded ? 'disabled' : '';
  const status = busy || trouble || (!loaded ? '音源を読み込んでいます…（初めてのときは、約11MB）' : playing ? '♪' : t ? (d.saved === t.no ? '✔ 今の校歌です' : '気に入ったら「この校歌に決定」を押してください') : '「作曲する」を押すと、校歌ができます');
  const song = playing?.what === 'TAKE';
  return `<header class="cer-head su-head"><b>🎵 校歌作成</b><span>${esc(schoolFull(s.school.name))}</span>
      <span class="su-steps">${d.takes.length > 1 ? `<label class="an-takes">作った曲<select id="an-take" ${busy ? 'disabled' : ''}>${d.takes.map((x, i) => `<option value="${i}" ${i === d.at ? 'selected' : ''}>${x.no}番 ${getStyle(x.score.styleIndex).name}${d.saved === x.no ? '（今の校歌）' : ''}</option>`).join('')}</select></label>` : ''}</span></header>
    <div class="cer-body su-body an-body">${d.roll && t ? rollPanel(d, t) : `<div class="board an-board">${lyricsPanel(d)}${soundPanel(d)}</div>`}
      <div class="an-status ${trouble ? 'bad' : ''}" role="status"><span class="an-now">${esc(status)}</span>${playing ? '<div class="an-bar"><i></i></div>' : ''}</div></div>
    <footer class="cer-foot an-foot"><button class="btn" data-act="${d.roll ? 'an-roll' : 'an-close'}">◀ 戻る</button><span></span>
      ${t ? `<button class="btn" data-act="an-play" ${off}>${song ? '■ 止める' : '▶ 聴く'}</button>${d.roll ? '' : `<button class="btn" data-act="an-roll" ${off}>🎹 音を直す</button>`}<button class="btn" data-act="an-wav" ${off}>💾 WAV</button>` : ''}
      ${d.roll ? '' : `<button class="btn ${t ? '' : 'gold'}" data-act="an-make" ${off || (d.manual && !d.locked ? 'disabled' : '')}>🎼 ${t ? 'もう一度作曲' : '作曲する'}</button>`}
      ${t ? `<button class="btn gold" data-act="an-decide" ${off || (d.saved === t.no ? 'disabled' : '')}>✔ この校歌に決定</button>` : ''}</footer>`;
}

/** 横に長い音符の表の、見ていた位置 */
let rollLeft = 0;
export function bindAnthem(root: HTMLElement): void {
  const d = openDesk();
  const text = root.querySelector<HTMLTextAreaElement>('#an-text');
  text?.addEventListener('input', () => {
    if (d.sheet === 'SING') d.sing = text.value;
    else {
      d.show = text.value;
      d.saved = null;
    }
    root.querySelector('#an-count')!.innerHTML = countHtml(d);
  });
  // スマホでは、どの入力欄も、歌詞を書く画面で書く
  if (usesWriter()) {
    for (const [id, field] of [['an-text', 'text'], ['an-kana', 'kana'], ['an-title', 'title']] as const) {
      const el = root.querySelector<HTMLInputElement>(`#${id}`);
      if (!el) continue;
      el.readOnly = true;
      el.addEventListener('click', () => write(field));
    }
  }
  const box = typing && root.querySelector<HTMLTextAreaElement>(`#${typing.id}`);
  if (typing && box) {
    box.focus({ preventScroll: true });
    box.setSelectionRange(typing.from, typing.to);
    box.scrollTop = typing.top;
  }
  const kana = root.querySelector<HTMLInputElement>('#an-kana');
  kana?.addEventListener('input', () => { d.kana = kana.value; });
  const title = root.querySelector<HTMLInputElement>('#an-title');
  title?.addEventListener('input', () => { d.title = title.value; });
  title?.addEventListener('change', () => {
    d.saved = null;
    requestRender();
  });
  root.querySelector<HTMLSelectElement>('#an-take')?.addEventListener('change', (e) => {
    stop();
    d.at = Number((e.target as HTMLSelectElement).value);
    d.note = 0;
    const t = take()!;
    [d.voices, d.fx] = [t.voices, t.fx];
    requestRender();
  });
  const cols = root.querySelector<HTMLElement>('#an-cols');
  if (cols) {
    cols.scrollLeft = rollLeft;
    cols.addEventListener('scroll', () => { rollLeft = cols.scrollLeft; });
  }
  if (loaded || busy || trouble) return;
  // 初めて開いたとき。音源を読み、登録してある校歌を開き直す
  const mine = visits;
  void openKoka().then(async () => {
    const a = game().anthem;
    if (a && !d.takes.length) {
      const score = await koka('restore', { song: a.song });
      if (mine !== visits) return;
      const t = addTake(d, score, a.song.lyrics);
      Object.assign(t, { manual: !!a.omitGuide, voices: a.song.voiceCount, fx: a.song.fxMask });
      d.saved = t.no;
    }
    if (mine !== visits) return;
    loaded = true;
    requestRender();
  }).catch((e: Error) => {
    if (mine !== visits) return;
    trouble = `${e.message}　いったん戻って、開き直してください。`;
    requestRender();
  });
}

/** スマホで、歌詞・校名の読み・曲名を書く */
function write(field: WriterField): void {
  const d = openDesk();
  const key = (f: WriterField) => (f === 'text' ? (d.sheet === 'SING' ? 'sing' : 'show') : f);
  openWriter({
    sheet: () => d.sheet,
    setSheet: (v) => { d.sheet = v; },
    get: (f) => d[key(f)],
    set: (f, v) => {
      const k = key(f);
      d[k] = v;
      if (k === 'show' || k === 'title') d.saved = null;
    },
    count: () => countHtml(d),
    tags: TAGS, presets: PRESET_NAMES,
    usePreset: (i) => usePreset(d, i),
    done: requestRender,
  }, field);
}

function usePreset(d: Desk, i: number): void {
  Object.assign(d, presetLyrics(i, d.kana, schoolFull(game().school.name)));
  d.saved = null;
}

/** 画面を離れたとき。曲を止め、音源と作った音声のメモリーを空ける */
export function leaveAnthem(): void {
  visits++;
  closeWriter();
  stop();
  closeKoka();
  loaded = false;
  busy = trouble = '';
  for (const t of desk?.takes ?? []) t.samples = null;
}

/** 音の高さを確かめる、短い音 */
function hint(p: number): void {
  const n = Math.round(SAMPLE_RATE * 0.4);
  const step = (2 * Math.PI * 440 * 2 ** ((MIDI_SCALE[p] - 69) / 12)) / SAMPLE_RATE;
  start(Float32Array.from({ length: n }, (_, i) => 0.3 * Math.exp(-i / 2600) * Math.min(1, i / 90) * (Math.sin(step * i) + 0.25 * Math.sin(2 * step * i))), 'BACKING');
}

/** 音符を選ぶ。p を渡すと、その高さにする */
function pitch(id: number, p?: number): void {
  const t = take();
  const mark = t?.score.marks[id];
  if (!t || !mark || busy) return;
  openDesk().note = id;
  if (p !== undefined && mark.p !== p) {
    mark.p = p;
    changed(t);
  }
  hint(mark.p!);
  requestRender();
}

/** 今の曲を変えた。歌わせ直しが要る */
function changed(t: Take): void {
  t.samples = null;
  if (desk!.saved === t.no) desk!.saved = null;
}

/** 人数か合いの手を変えた。流している間なら、変えた形で流し直す */
function tune(set: (d: Desk) => void): void {
  const d = openDesk();
  set(d);
  const t = take();
  if (!t) return requestRender();
  const again = playing?.what === 'TAKE';
  [t.voices, t.fx] = [d.voices, d.fx];
  changed(t);
  stop();
  if (again) void sing(t);
  else requestRender();
}

registerActions({
  'open-anthem': (el) => {
    from = (location.hash.slice(2) as ScreenId) || 'main';
    if (from === 'anthem') from = 'main';
    backTo = el.dataset.id ?? null;
    closeModal();
    go('anthem');
  },
  'an-close': () => {
    go(from);
    const id = backTo;
    backTo = null;
    // 元の画面を描いたあとで開く
    if (id) setTimeout(() => openSchoolPopup(id), 60);
  },
  'an-sheet': (el) => { openDesk().sheet = el.dataset.v as Desk['sheet']; requestRender(); },
  'an-write': (el) => write(el.dataset.v as WriterField),
  'an-tag': (el) => {
    const d = openDesk();
    const box = document.querySelector<HTMLTextAreaElement>('#an-text');
    if (!box) return;
    box.setRangeText(`[${el.dataset.v}]`, box.selectionStart, box.selectionEnd, 'end');
    d.sing = box.value;
    box.focus();
    document.querySelector('#an-count')!.innerHTML = countHtml(d);
  },
  'an-preset': (el) => {
    usePreset(openDesk(), Number(el.dataset.v));
    requestRender();
  },
  'an-mode': (el) => { openDesk().manual = el.dataset.v === 'MANUAL'; requestRender(); },
  'an-style': (el) => {
    const d = openDesk();
    const next = Number(el.dataset.v);
    if (next !== d.style) [d.backing, d.locked] = [null, false];
    d.style = next;
    requestRender();
  },
  'an-bars': (el) => {
    const d = openDesk();
    const next = Number(el.dataset.v);
    if (next !== d.bars) [d.backing, d.locked] = [null, false];
    d.bars = next;
    requestRender();
  },
  'an-backing': makeBacking,
  'an-hear': () => {
    const { backing } = openDesk();
    if (playing?.what === 'BACKING') stop();
    else if (backing) start(backing.buffer, 'BACKING');
    requestRender();
  },
  'an-lock': () => { const d = openDesk(); d.locked = !d.locked; requestRender(); },
  'an-voices': (el) => tune((d) => { d.voices = Number(el.dataset.v); }),
  'an-fx': (el) => tune((d) => { d.fx ^= 1 << Number(el.dataset.v); }),
  'an-make': compose,
  'an-play': () => {
    const t = take();
    if (playing?.what === 'TAKE') {
      stop();
      requestRender();
    } else if (t) void sing(t);
  },
  'an-roll': () => { const d = openDesk(); d.roll = !d.roll; rollLeft = 0; requestRender(); },
  'an-pitch': (el) => pitch(Number(el.dataset.n), Number(el.dataset.v)),
  'an-pick': (el) => pitch(Number(el.dataset.n)),
  'an-step': (el) => {
    const { note } = openDesk();
    const now = take()?.score.marks[note].p;
    if (now != null) pitch(note, Math.max(0, Math.min(9, now + Number(el.dataset.v))));
  },
  'an-len': (el) => {
    const t = take();
    const note = t?.score.marks[openDesk().note];
    if (!t || !note || busy) return;
    const more = Number(el.dataset.v);
    if (more > 0 ? !lengthRoom(t, note) : note.l <= 0.5) return;
    const { sequence } = t.score;
    const j = sequence.indexOf(note) + 1;
    // 小節の長さを変えないよう、次の音か休みで帳尻を合わせる
    if (!sequence[j] || sequence[j].b !== note.b) sequence.splice(j, 0, { b: note.b, c: '_', l: 0 });
    sequence[j].l -= more;
    note.l += more;
    if (sequence[j].l <= 0.001) sequence.splice(j, 1);
    changed(t);
    requestRender();
  },
  'an-wav': saveWav,
  'an-decide': decide,
  'an-drop': () => openModal(`<div class="modal-back"><div class="modal held-ask" role="dialog" aria-label="校歌の登録をやめますか？"><h3>校歌の登録をやめますか？</h3>
    <p>公式戦に勝っても、校歌は流れなくなります。<br>登録した校歌は消えて、元に戻せません。</p><div class="held-btns"><button class="btn" data-act="close-modal">やめない</button><button class="btn danger" data-act="an-drop-ok">登録をやめる</button></div></div></div>`),
  'an-drop-ok': () => {
    closeModal();
    delete game().anthem;
    if (desk) desk.saved = null;
    touch();
    void dropWav(wavSlot());
    toast('校歌の登録をやめました');
    requestRender();
  },
});
