import './rival.css';
import { sfx } from '../audio/sfx';
import { findSchool } from '../core/schools';
import { coachAt, ownCoach } from '../game/coach';
import type { Fixture } from '../game/fixture';
import { artFiles } from '../game/happenings/art';
import { talkBefore, type RivalTalk } from '../game/rivals';
import { clubGame, touch } from '../game/state';
import { modalHost, registerActions, requestRender, schoolFull } from './core';
import { coachImg } from './faceImg';
import { esc } from './format';

/** ライバル監督との話。試合の前と後に、2人の監督が向き合って話す（game/rivals.ts） */
const BASE = import.meta.env?.BASE_URL ?? '/';
let now: { talk: RivalTalk; at: number; done: () => void } | null = null;

function draw(): void {
  if (!now) return;
  const s = clubGame();
  const { talk, at } = now;
  const foe = coachAt(s, talk.id, s.date);
  const school = findSchool(talk.id);
  if (!foe || !school) return finish();
  const line = talk.lines[at];
  const me = ownCoach(s);
  const man = (who: 'ME' | 'FOE', img: string, name: string, from: string) => `<figure class="${who.toLowerCase()} ${line.who === who ? 'on' : ''}">${img}<figcaption><b>${esc(name)}</b><small>${esc(from)}</small></figcaption></figure>`;
  modalHost().innerHTML = `<div class="rv-wrap ${talk.art}" data-act="rival-next" role="dialog" aria-label="ライバル監督との話"><img class="rv-pic" alt="" hidden>
    <div class="rv-tag">${talk.art === 'rival-before' ? '試合の前' : '試合のあと'}</div><button class="rv-skip" data-act="rival-skip">飛ばす ▶▶</button>
    <div class="rv-men">${man('ME', coachImg(me.face, { size: 170, uniform: s.school.uniform }), me.name, schoolFull(s.school.name))}${man('FOE', coachImg(foe.face, { size: 170, uniform: school.uniform }), foe.name, schoolFull(school.name))}</div>
    <div class="rv-msg ${line.who.toLowerCase()}"><span>${esc(line.who === 'ME' ? me.name : `${foe.name}監督`)}</span><p>${esc(line.text)}</p><i>${at < talk.lines.length - 1 ? '▽' : '▶'}</i></div></div>`;
  const pic = modalHost().querySelector<HTMLImageElement>('.rv-pic')!;
  const files = artFiles(talk.art).flatMap((f) => [`${f}.jpg`, `${f}.png`]);
  const next = () => { const f = files.shift(); if (f) pic.src = `${BASE}events/${f}`; };
  pic.onload = () => { pic.hidden = false; };
  pic.onerror = next;
  next();
}
function finish(): void {
  const done = now?.done;
  now = null;
  modalHost().innerHTML = '';
  done?.();
}
function show(talk: RivalTalk, done: () => void): void {
  now = { talk, at: 0, done };
  sfx.play('event', { waitMs: 1000 });
  draw();
}

/** 試合の前。話すことがなければ、そのまま次へ */
export function rivalBefore(f: Fixture | null, official: boolean, done: () => void): void {
  const talk = f && talkBefore(clubGame(), f.opponent.id, official);
  if (!talk) return done();
  touch();
  show(talk, done);
}
/** 試合のあと。見せるものがあれば出して true。見終えるまで控えておく */
export function showRivalAfter(): boolean {
  const s = clubGame();
  const talk = s.rivals?.talk;
  if (!talk || s.club) return false;
  show(talk, () => {
    delete s.rivals!.talk;
    touch();
    requestRender();
  });
  return true;
}
registerActions({
  'rival-next': () => {
    if (!now) return;
    now.at++;
    if (now.at < now.talk.lines.length) draw();
    else finish();
  },
  'rival-skip': (_, ev) => {
    ev.stopPropagation();
    finish();
  },
});
