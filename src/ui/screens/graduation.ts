import type { Player } from '../../core/types';
import { COMPANIES, PRO_CLUBS, SPORTS_SHOP, UNIVERSITIES } from '../../data/proClubs';
import { careerOf } from '../../game/alumni';
import { draftedPick, roundText } from '../../game/proDraft';
import { game } from '../../game/state';
import { go, registerActions, requestRender, schoolFull } from '../core';
import { POS_LONG, esc, hash32 } from '../format';
import { fullName, kanaHtml } from '../lineupBoard';
import { ceremonyTile } from './entrance';
import { faceImg } from '../faceImg';

interface CareerPath {
  badge: string;
  team: string;
  benefit: string;
  color: string;
}

function decideCareer(p: Player): CareerPath {
  const career = careerOf(game(), p);
  const h = hash32(p.id);
  if (career === 'PRO') {
    const pick = draftedPick(game(), p.id);
    return {
      badge: '【プロ野球】',
      team: pick ? `${PRO_CLUBS[pick.club].name}（ドラフト${roundText(pick)}）` : `${PRO_CLUBS[h % PRO_CLUBS.length].name}（ドラフト指名）`,
      benefit: 'OB効果: 高額部費寄付 ＆ 最高級マシン寄贈',
      color: 'gold',
    };
  }
  if (career === 'COMPANY') {
    return {
      badge: '【社会人野球】',
      team: `${COMPANIES[h % COMPANIES.length]}（名門企業チーム）`,
      benefit: 'OB効果: 臨時コーチ参加 (指定練習の成長率2倍)',
      color: 'navy',
    };
  }
  if (career === 'COLLEGE') {
    return {
      badge: '【大学野球】',
      team: `${UNIVERSITIES[h % UNIVERSITIES.length]}学（大学野球連盟）`,
      benefit: 'OB効果: 合同練習・実戦アドバイス (度胸UP)',
      color: 'navy',
    };
  }
  if (career === 'SHOP') {
    return {
      badge: '【スポーツ用品店】',
      team: SPORTS_SHOP,
      benefit: 'OB効果: 練習器具・バット割引クーポン提供',
      color: 'green',
    };
  }
  return {
    badge: '【地元公務員】',
    team: '県庁・市役所',
    benefit: 'OB効果: ドリンク・プロテイン定期差し入れ',
    color: 'pink',
  };
}

let selected: string | null = null;

const CAREER_ICON: Record<string, string> = { プロ野球: '🏟️', 社会人野球: '🏢', 大学野球: '🎓', スポーツ用品店: '🧤', 地元公務員: '🏛️' };

export function renderGraduation(): string {
  const s = game();
  const grads = s.lastGraduates.length ? s.lastGraduates : s.roster.filter((p) => p.grade === 3);
  const cur = grads.find((p) => p.id === selected) ?? grads[0];
  const plain = (c: CareerPath) => c.badge.replace(/[【】]/g, '');
  const tiles = grads.map((p) => ceremonyTile(p, 'grad-pick', p === cur, s.school.uniform, plain(decideCareer(p)), `<span class="cer-ic">${CAREER_ICON[plain(decideCareer(p))]}</span>`)).join('');
  let paper = '';
  if (cur) {
    const c = decideCareer(cur);
    const [kind, benefit] = c.benefit.split(': ');
    paper = `<div class="cer-paper"><div class="cp-title">卒 業 証 書</div>
      <div class="cp-who">${faceImg(cur, { size: 104, uniform: s.school.uniform })}<div><b>${fullName(cur)}${kanaHtml(cur)}</b><span>3年・${POS_LONG[cur.position]}</span></div></div>
      <div class="cp-next"><span>進路　${plain(c)}</span><b>${CAREER_ICON[plain(c)]} ${esc(c.team)}</b></div>
      <div class="cp-ob"><span>${esc(kind)}</span>${esc(benefit)}</div></div>`;
  }
  return `<header class="cer-head"><b>🌸 ${s.date.year}年3月1日 卒業証書授与式</b><span>${esc(schoolFull(s.school.name))}（${esc(s.school.prefecture)}）</span></header>
  <div class="cer-body">
    <div class="cer-say"><i>🌺</i><div><b>卒業生 ${grads.length}名</b><span>「監督、3年間熱いご指導を本当にありがとうございました！」</span></div></div>
    <div class="board cer-board"><div class="bd-panel"><div class="cer-list pane-scroll">${tiles}</div></div><div class="bd-panel">${paper}</div></div>
  </div>
  <footer class="cer-foot"><span>卒業生は「名誉OB」としてグラウンドを訪れます</span>
    <button class="btn" data-act="grad-records">📸 記録室を見る</button>
    <button class="btn gold" data-act="grad-main">🌸 見送って春へ進む ▶</button></footer>`;
}

registerActions({
  'grad-pick': (el) => {
    selected = el.dataset.id!;
    requestRender();
  },
  'grad-records': () => go('records'),
  'grad-main': () => go('main'),
});
