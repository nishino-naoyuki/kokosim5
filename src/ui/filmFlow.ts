import { closingShowOf } from '../game/closingShow';
import { addSaid, entranceDue, entranceKey, endFilm, huddleKey, filmSeen, nextFilm, type Film } from '../game/films';
import { anthemShowOf, freshmenShowOf, huddleShowOf, interviewShowOf, retireShowOf, sandShowOf } from '../game/filmShows';
import { draftPressShowOf, draftShowOf } from '../game/draftShows';
import type { Fixture } from '../game/fixture';
import { game, isTrial, touch } from '../game/state';
import { wavOf, wavSamples } from '../koka/store';
import type { CeremonyWorld } from '../render/ceremony/stage';
import type { ScreenId } from './core';
import { afterEvent, modalHost, requestRender, schoolName } from './core';
import { playCeremony } from './ceremony';
import { HAND, juniorTeam } from './format';
import { releaseMain } from './screens/main';

// 控えてある映像（円陣・校歌・インタビュー・閉会式・土・引退式・ドラフト会議・入学式）を流して、見終えたしるしを残す

/** 校歌の音声の置き場所の名前。確認用のゲームは、本当のセーブと分ける */
export const wavSlot = (): string => (isTrial() ? 'trial' : 'own');

const playing = (): boolean => document.querySelector('.ceremony') !== null;

/** 見終えても、飛ばしても、読み込めなくても、しるしを付けて先へ進む */
function play(key: string, name: string, build: (() => Promise<CeremonyWorld>) | null, next: () => void, more?: () => void): void {
  const done = () => {
    more?.();
    endFilm(game(), key);
    touch();
    requestRender();
    next();
  };
  if (!build) return done();
  releaseMain();
  playCeremony(name, build, done);
}

/** 見終えたら、使った言葉を控える */
const said = (show: { said: Record<string, number> } | null) => () => { if (show) addSaid(game(), show.said); };
function buildOf(f: Film): { name: string; build: (() => Promise<CeremonyWorld>) | null; more?: () => void } {
  const s = game();
  if (f.kind === 'INTERVIEW') {
    const show = interviewShowOf(s, f.note, schoolName);
    return { name: 'インタビュー', more: said(show), build: show && (async () => (await import('../render/ceremony/interviewWorld')).buildInterviewWorld(show)) };
  }
  if (f.kind === 'ANTHEM') {
    const show = anthemShowOf(s, f.note, schoolName);
    const { anthem } = s;
    return {
      name: '校歌',
      build: show && anthem ? async () => {
        const [{ buildAnthemWorld }, wav] = await Promise.all([import('../render/ceremony/anthemWorld'), wavOf(wavSlot(), anthem)]);
        return buildAnthemWorld(show, wavSamples(wav));
      } : null,
    };
  }
  if (f.kind === 'SAND') {
    const show = sandShowOf(s, f.note, schoolName);
    return { name: '試合のあとの場面', more: said(show), build: show && (async () => (await import('../render/ceremony/sandWorld')).buildSandWorld(show)) };
  }
  if (f.kind === 'DRAFT') {
    const show = draftShowOf(s, schoolName);
    return { name: 'ドラフト会議', more: said(show), build: show && (async () => (await import('../render/ceremony/draftWorld')).buildDraftWorld(show)) };
  }
  if (f.kind === 'DRAFT_PRESS') {
    const show = draftPressShowOf(s, schoolName);
    return { name: 'ドラフト指名会見', more: said(show), build: show && (async () => (await import('../render/ceremony/draftPressWorld')).buildDraftPressWorld(show)) };
  }
  if (f.kind === 'CLOSING') {
    const show = closingShowOf(s, f.note, schoolName);
    return { name: '閉会式', build: show && (async () => (await import('../render/ceremony/closingCeremonyWorld')).buildClosingCeremonyWorld(show)) };
  }
  const show = retireShowOf(s, schoolName);
  return { name: '引退式', more: said(show), build: show && (async () => (await import('../render/ceremony/retireWorld')).buildRetireWorld(show)) };
}

/** 控えてある映像を順に流してから、next へ進む。無ければすぐに進む */
export function playWaiting(next: () => void): void {
  const f = nextFilm(game());
  if (!f) return next();
  if (playing()) return;
  const { name, build, more } = buildOf(f);
  play(f.key, name, build, () => playWaiting(next), more);
}

/** 今日の試合の前の円陣。組まない試合と、もう見た試合では、すぐに next へ進む */
export function playHuddle(f: Fixture | null, next: () => void): void {
  const s = game();
  const key = huddleKey(s.date);
  const show = f && !filmSeen(s, key) ? huddleShowOf(s, schoolName, f) : null;
  if (!show) return next();
  if (playing()) return;
  play(key, '円陣', async () => (await import('../render/ceremony/huddleWorld')).buildHuddleWorld(show), next, () => { s.films!.huddle = show.pattern; addSaid(s, show.said); });
}

function playEntrance(): void {
  const s = game();
  const show = freshmenShowOf(s, schoolName, (p) => `${HAND(p)}　${juniorTeam(p, s.school.prefecture)} 出身`);
  play(entranceKey(s), '新入部員の紹介', show && (async () => (await import('../render/ceremony/freshmenWorld')).buildFreshmenWorld(show)), () => undefined, said(show));
}

afterEvent.farewell = (next) => playWaiting(next);

/** 画面を描いたあとに呼ぶ。話が終わっていて、控えてある映像があれば流す（途中でアプリを終えたときも、ここから流れ直す） */
export function filmsOnScreen(scr: ScreenId): void {
  if (scr !== 'main' && scr !== 'cup' && scr !== 'entrance') return;
  setTimeout(() => {
    if (location.hash !== `#/${scr}` || playing() || modalHost().innerHTML.trim()) return;
    if (scr === 'entrance' && entranceDue(game())) playEntrance();
    else if (nextFilm(game())) playWaiting(() => undefined);
  }, 0);
}
