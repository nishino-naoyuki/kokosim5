import { pitchVelocity } from '../../core/abilities';
import { paceOf } from '../../core/potential';
import { SCOUT_TABLE } from '../../core/newcomers';
import { pitchTypesOf } from '../../match/engine';
import { game, overall, touch } from '../../game/state';
import { go, registerActions, requestRender, schoolFull } from '../core';
import { HAND, POS_LONG, esc, growthLabel, juniorTeam, personalityLabel, promise, rankOverall, stars } from '../format';
import { faceImg } from '../faceImg';
import type { AbilityKey, Player, UniformDesign } from '../../core/types';
import { fullName, kanaHtml, tone } from '../lineupBoard';
import { abilityBar } from './players';

function scoutComment(fresh: Player[]): string {
  const monster = fresh.find((p) => p.monster);
  if (monster) {
    return `「監督、とんでもない子が来ました…！${esc(monster.name.family)}${esc(monster.name.given)}は10年に1人の逸材、いや、それ以上かもしれません」`;
  }
  const pitchers = fresh.filter((p) => p.position === 'P').sort((a, b) => pitchVelocity(b.abilities.arm, b.abilities.form, b.traits) - pitchVelocity(a.abilities.arm, a.abilities.form, a.traits));
  const hitters = fresh.filter((p) => p.position !== 'P').sort((a, b) => b.abilities.power + b.abilities.contact - (a.abilities.power + a.abilities.contact));
  const p = pitchers[0];
  const h = hitters[0];
  const best = fresh.slice().sort((a, b) => overall(b) - overall(a))[0];
  const kmh = p ? pitchVelocity(p.abilities.arm, p.abilities.form, p.traits) : 0;
  return `「今年の注目は、最速${Math.round(kmh)}km/hの${p ? esc(p.name.family) : ''}と、長打の光る${h ? esc(h.name.family) : ''}。総合では${esc(best.name.family)}${esc(best.name.given)}が頭ひとつ抜けています」`;
}

let selected: string | null = null;

/** 式典の画面（入部式・卒業式）で、名前を並べる札 */
export function ceremonyTile(p: Player, act: string, on: boolean, uniform: UniformDesign, sub: string, mark = ''): string {
  return `<button class="bd-row cer-tile ${tone(p)} ${on ? 'sel-a' : ''}" data-act="${act}" data-id="${p.id}">${faceImg(p, { size: 44, uniform })}
    <span class="tr-who"><b>${fullName(p)}</b><span>${sub}</span></span>${mark}</button>`;
}

function detail(p: Player): string {
  const s = game();
  const a = p.abilities;
  const st = stars(p);
  const bars: [string, AbilityKey][] = p.position === 'P'
    ? [['コントロール', 'control'], ['変化球', 'breaking'], ['スタミナ', 'stamina']]
    : [['長打力', 'power'], ['ミート力', 'contact'], ['走力', 'speed'], ['捕球力', 'fielding']];
  return `<div class="pd-top ${tone(p)}">${faceImg(p, { size: 62, uniform: s.school.uniform })}
      <div class="pd-id"><b>${fullName(p)}${kanaHtml(p)}</b><span>#${s.jersey[p.id]}・${POS_LONG[p.position]}・${HAND(p)}</span><br><span>${esc(juniorTeam(p, s.school.prefecture))} 出身</span></div>
      <div class="pd-state"><span class="stars">${st.text}</span>${st.special ? '<span class="badge gold">特級ルーキー</span>' : ''}</div></div>
    <div class="cer-info pane-scroll">
      ${p.position === 'P' ? `<div class="pd-speed">最高球速 <b>${Math.round(pitchVelocity(a.arm, a.form, p.traits))}</b> km/h</div><div class="pd-line"><b>持ち球</b> ${pitchTypesOf(p).map((t) => `<span class="badge navy">${t}</span>`).join(' ')}</div>` : ''}
      ${bars.map(([l, k]) => abilityBar(l, a[k], '', p.potential?.[k])).join('')}
      <div class="pd-line"><span class="badge navy">${esc(personalityLabel(p))}</span> <span class="badge pink">${esc(growthLabel(p))}</span> <span class="badge pink">成長 ${paceOf(p).label}</span> <span class="cer-pr">将来性 ${promise(p)}</span> ${p.traits.map((t) => `<span class="badge gold">★${esc(t)}</span>`).join(' ')}</div>
      <p class="pd-note">棒の薄い部分は、限界までの伸びしろです。</p>
    </div>`;
}

export function renderEntrance(): string {
  const s = game();
  const fresh = s.roster.filter((p) => p.grade === 1);
  const cur = fresh.find((p) => p.id === selected) ?? fresh[0];
  return `<header class="cer-head"><b>🌸 ${s.date.year}年度 新入部員入部式</b><span>${esc(schoolFull(s.school.name))}（${esc(s.school.prefecture)}）</span><span class="cer-date">${s.date.month}月${s.date.day}日</span></header>
  <div class="cer-body">
    <div class="cer-say"><i>🕴️</i><div><b>${esc(SCOUT_TABLE[s.scout].label)}</b><span>${scoutComment(fresh)}</span></div></div>
    <div class="board cer-board">
      <div class="bd-panel"><div class="cer-list pane-scroll">${fresh.map((p) => ceremonyTile(p, 'entrance-pick', p === cur, s.school.uniform, POS_LONG[p.position], `<span class="cer-rk">${rankOverall(overall(p))}</span>`)).join('')}</div></div>
      <div class="bd-panel pl-detail">${cur ? detail(cur) : ''}</div>
    </div>
  </div>
  <footer class="cer-foot"><span>${fresh.length}名が入部（全部員 ${s.roster.length}名）</span>
    <button class="btn" data-act="entrance-training">⚾ 練習を決める</button>
    <button class="btn primary" data-act="entrance-roster">📋 選手一覧へ登録する ▶</button></footer>`;
}

registerActions({
  'entrance-pick': (el) => {
    selected = el.dataset.id!;
    requestRender();
  },
  'entrance-roster': () => {
    game().entranceShown = true;
    touch();
    go('players');
  },
  'entrance-training': () => {
    game().entranceShown = true;
    touch();
    go('training');
  },
});
