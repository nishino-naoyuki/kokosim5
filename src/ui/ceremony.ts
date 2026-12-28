import { sfx } from '../audio/sfx';
import { CeremonyPlayer, type ArtName, type CeremonyWorld, type Cut } from '../render/ceremony/stage';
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

let player: CeremonyPlayer | null = null;

const SOUND: Record<NonNullable<Cut['sound']>, () => void> = {
  CHEER: () => sfx.playCheer(0.8),
  APPLAUSE: () => sfx.playCheer(0.35),
  CARD: () => sfx.playCallChime('HIT'),
  WHISTLE: () => sfx.playCallChime('STRIKE'),
};

/** 式の映像を、画面いっぱいに流す。押すと次の場面へ、右上のボタンで終わりまで飛ばす */
export function playCeremony(name: string, build: () => Promise<CeremonyWorld>, done: () => void, onReady?: (p: CeremonyPlayer) => void): void {
  if (player) return;
  const root = document.createElement('div');
  root.className = 'ceremony';
  root.innerHTML = `<div class="film-host"></div><div class="film-art" hidden></div><div class="film-bars"></div>
    <div class="film-title" hidden><b></b><span></span></div>
    <div class="film-plate" hidden><b></b><span></span></div>
    <div class="film-say" hidden><i></i><p></p></div>
    <div class="film-load">${name}の準備をしています…</div>
    <button type="button" class="film-skip">最後まで飛ばす ▶▶</button><div class="film-hint">タップで次の場面へ</div>`;
  (document.getElementById('viewport-stage') ?? document.body).append(root);
  const el = (c: string) => root.querySelector<HTMLElement>(c)!;
  let art = new Map<ArtName, HTMLImageElement>();
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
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
    el('.film-say i').textContent = c.who ?? '';
    el('.film-say i').hidden = !c.who;
    el('.film-say p').innerHTML = c.text ?? '';
    put(el('.film-say'), !!c.text);
    if (c.sound) SOUND[c.sound]();
  };
  root.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if ((ev.target as HTMLElement).closest('.film-skip')) close();
    else player?.next();
  });
  // 先に「準備をしています」を出してから、重い組み立てを始める
  setTimeout(async () => {
    try {
      const world = await build();
      art = await loadArt(world);
      if (closed) return world.dispose();
      el('.film-load').remove();
      player = new CeremonyPlayer(el('.film-host'), world, { cut: show, end: close });
      onReady?.(player);
    } catch (e) {
      console.error(e);
      close();
    }
  }, 60);
}
