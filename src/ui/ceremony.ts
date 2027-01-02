import { loadingHtml, startLoading } from './loading';
import { brushSvg, loadBrush, type BrushGlyphs } from './brush';
import { sfx, type MusicHandle } from '../audio/sfx';
import { CeremonyPlayer, type ArtName, type CeremonyMusic, type CeremonyWorld, type Cut, type CutSound, type Telop } from '../render/ceremony/stage';
import { esc } from './format';
import './ceremony.css';

const artUrl = (name: ArtName): string => `${import.meta.env.BASE_URL}ceremony/${name}.jpg`;

/** 一枚絵を先に読んでおく。読めなかった絵の場面は、飛ばす */
async function loadArt(world: CeremonyWorld): Promise<Map<ArtName, HTMLImageElement>> {
  const ready = new Map<ArtName, HTMLImageElement>();
  await Promise.all(world.cuts.flatMap((c) => (c.art ? [c.art.name] : [])).map(async (name) => {
    const img = new Image();
    img.src = artUrl(name);
    img.alt = '';
    img.draggable = false;
    try {
      await img.decode();
      ready.set(name, img);
    } catch (e) {
      console.warn(`式典の画像を読めませんでした: ${name}`, e);
    }
  }));
  world.cuts = world.cuts.filter((c) => !c.art || ready.has(c.art.name));
  return ready;
}

/** 中継のテロップ。学校・学年・名前と、その試合の打席か投球の成績 */
const telopHtml = (t: Telop): string => `${t.bat?.length ? `<ol>${t.bat.map((b) => `<li class="${b.hit ? 'hit' : ''}"><i>${b.no}</i><b>${esc(b.label)}</b>${b.rbi ? `<em>${b.rbi}</em>` : ''}</li>`).join('')}</ol>` : ''}
  ${t.pit ? `<dl>${t.pit.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
  <div class="tv-school">${esc(t.school)}</div>
  <div class="tv-name"><i>${t.grade}<small>年</small></i><b>${esc(t.family)}　${esc(t.given)}</b>${t.kana ? `<span>（${esc(t.kana)}）</span>` : ''}${t.captain ? '<em>主将</em>' : ''}</div>`;

/** 縦書きの歌詞を、中継のように2行ずつ出す。歌い出しの前は、校名と曲名。返した関数に、曲の頭からの秒を渡す */
function songText(box: HTMLElement, { heading, lines, samples, rate }: CeremonyMusic, glyphs: BrushGlyphs): (sec: number) => void {
  const end = samples.length / rate;
  let shown = '';
  return (sec) => {
    const now = lines.reduce((n, l, i) => (sec >= l.at - 0.35 ? i : n), -1);
    const pair = now < 0 ? -1 : now - (now % 2);
    const key = sec > end - 0.8 ? 'end' : `${pair}`;
    if (key !== shown) {
      shown = key;
      const rows = pair < 0 ? heading : lines.slice(pair, pair + 2).map((l) => l.text);
      const long = Math.max(...rows.map((r) => r.length));
      box.className = `film-song${pair < 0 ? ' heading' : ''}`;
      box.style.fontSize = `${Math.max(17, Math.min(pair < 0 ? 40 : 36, Math.floor(330 / (long + 1.5))))}px`;
      box.innerHTML = rows.map((r) => `<p>${brushSvg(r, glyphs, true)}</p>`).join('');
      box.hidden = true;
      void box.offsetWidth;
      box.hidden = key === 'end' || !rows.length;
    }
    if (pair >= 0) [...box.children].forEach((p, i) => p.classList.toggle('on', pair + i <= now));
  };
}

let player: CeremonyPlayer | null = null;

/** 今の画面が、実際に描かれるのを待つ（裏に回っている間も止まらないよう、時間でも進める） */
const nextPaint = (): Promise<void> => new Promise((done) => {
  const t = setTimeout(done, 400);
  requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); done(); }));
});

const SOUND: Record<CutSound, () => void> = {
  CHEER: () => sfx.playCheer(0.8),
  APPLAUSE: () => sfx.play('applause', { waitMs: 1500 }),
  CARD: () => sfx.play('card', { waitMs: 800 }),
  WHISTLE: () => sfx.play('whistle', { waitMs: 800 }),
  HAI: () => sfx.play('voice_hai', { waitMs: 800 }),
  ROAR: () => sfx.play('voice_roar', { waitMs: 800 }),
  ONEGAI: () => sfx.play('voice_onegai', { waitMs: 800 }),
  SHUTTER: () => sfx.play('camera_shutter', { waitMs: 800 }),
};
const LOOPS = ['march', 'cicada'] as const;

/**
 * 式の映像を、画面いっぱいに流す。押すと次の場面へ、右上のボタンで終わりまで飛ばす。
 * mustBuild なら、build が終わるまで飛ばすボタンを出さない（飛ばしても省けない計算を、build の中でするとき）
 */
export function playCeremony(name: string, build: () => Promise<CeremonyWorld>, done: () => void, onReady?: (p: CeremonyPlayer) => void, mustBuild = false): void {
  if (player) return;
  const root = document.createElement('div');
  root.className = 'ceremony';
  root.innerHTML = `<div class="film-host"></div><div class="film-art" hidden></div><div class="film-bars"></div>
    <div class="film-title" hidden><b></b><span></span></div>
    <div class="film-plate" hidden><b></b><span></span></div>
    <div class="film-photo" hidden><p><b></b><span></span><i></i></p></div>
    <div class="film-tv" hidden></div>
    <div class="film-say" hidden><i></i><p></p></div>
    <div class="film-song" hidden></div>
    <div class="film-load" aria-label="${name}">${loadingHtml()}</div>
    <button type="button" class="film-skip">最後まで飛ばす ▶▶</button><div class="film-hint">タップで次の場面へ</div>`;
  (document.getElementById('viewport-stage') ?? document.body).append(root);
  const el = (c: string) => root.querySelector<HTMLElement>(c)!;
  el('.film-skip').hidden = mustBuild;
  let art = new Map<ArtName, HTMLImageElement>();
  let closed = false;
  let music: MusicHandle | null = null;
  let telop = '';
  const close = () => {
    if (closed) return;
    closed = true;
    music?.stop(0.6);
    sfx.leaveScene();
    player?.dispose();
    player = null;
    root.remove();
    done();
  };
  const show = (c: Cut) => {
    const frame = el('.film-art');
    frame.hidden = !c.art;
    const img = c.art && art.get(c.art.name);
    if (c.art && img) {
      const { y, zoom } = c.art;
      img.style.cssText = `--y0:${y[0]}%;--y1:${y[1]}%;--z0:${zoom[0]};--z1:${zoom[1]};animation-duration:${c.sec + 0.3}s`;
      frame.replaceChildren(img);
    }
    const put = (box: HTMLElement, on: boolean) => {
      box.hidden = true;
      if (!on) return;
      void box.offsetWidth; // 出すたびに、入りの動きを最初から見せる
      box.hidden = false;
    };
    el('.film-title b').textContent = c.title ?? '';
    el('.film-title span').textContent = c.sub ?? '';
    put(el('.film-title'), !!c.title);
    el('.film-plate b').textContent = c.plate?.main ?? '';
    el('.film-plate span').textContent = c.plate?.sub ?? '';
    put(el('.film-plate'), !!c.plate);
    el('.film-photo b').textContent = c.photo?.main ?? '';
    el('.film-photo span').textContent = c.photo?.sub ?? '';
    el('.film-photo i').textContent = c.photo?.date ?? '';
    put(el('.film-photo'), !!c.photo);
    root.classList.toggle('with-photo', !!c.photo);
    // テロップは、同じ人の間は出したままにする
    const tv = c.tv ? telopHtml(c.tv) : '';
    if (tv !== telop) {
      telop = tv;
      el('.film-tv').innerHTML = tv;
      put(el('.film-tv'), !!tv);
    }
    root.classList.toggle('with-tv', !!tv);
    el('.film-say i').textContent = c.who ?? '';
    el('.film-say i').hidden = !c.who;
    el('.film-say p').innerHTML = c.text ?? '';
    put(el('.film-say'), !!c.text);
    for (const s of [c.sound ?? []].flat()) SOUND[s]();
    for (const k of LOOPS) sfx.setLoop(k, c.loop === k ? 1 : 0, 1);
  };
  root.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if ((ev.target as HTMLElement).closest('.film-skip')) close();
    // 校歌の間は、曲と画がずれないように、場面を送らない
    else if (!root.classList.contains('with-song')) player?.next();
  });
  // 先に読み込み画面を動かしてから、重い組み立てを始める
  setTimeout(async () => {
    try {
      await startLoading(root);
      await nextPaint();
      await nextPaint();
      const world = await build();
      el('.film-skip').hidden = false;
      art = await loadArt(world);
      const glyphs = world.music ? await loadBrush() : {};
      if (closed) return world.dispose();
      const song = world.music;
      const words = song && songText(el('.film-song'), song, glyphs);
      player = new CeremonyPlayer(el('.film-host'), world, { cut: show, end: close, ...(song && words ? { time: (sec: number) => words(sec - song.lead) } : {}) });
      if (song) root.classList.add('with-song');
      // 最初の絵が画面に出てから、読み込み画面を外して始める
      player.warm();
      await nextPaint();
      if (closed) return;
      const load = el('.film-load');
      load.classList.add('done');
      setTimeout(() => load.remove(), 450);
      if (song) {
        // 整列した姿を見せてから、曲を始める
        const from = performance.now();
        player.clock = () => {
          const sec = (performance.now() - from) / 1000;
          if (!music && sec < song.lead) return sec;
          music ??= sfx.playMusic(song.samples, song.rate);
          return song.lead + music.time();
        };
      }
      player.start();
      onReady?.(player);
    } catch (e) {
      console.error(e);
      close();
    }
  }, 60);
}
