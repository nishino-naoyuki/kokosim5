/** 選手交代の札。退く選手と入る選手を並べ、場内アナウンスの文を添える */
import type { Player, Position } from '../core/types';
import type { TeamMove } from '../match/cpuManager';
import type { CpuMessenger } from '../match/cpuMessenger';
import { faceImg } from './faceImg';
import { backNo, esc, HAND, POS_LONG } from './format';

const TITLE: Record<TeamMove['kind'], string> = { PITCHER: '投手交代', PINCH_HIT: '代打', PINCH_RUN: '代走', FIELD: '守備交代', SWAP: '守備位置の変更' };
const BASE = { b1: '一塁', b2: '二塁', b3: '三塁' } as const;
const CALL_POS: Partial<Record<Position, string>> = { P: 'ピッチャー', C: 'キャッチャー', '1B': 'ファースト', '2B': 'セカンド', '3B': 'サード', SS: 'ショート', LF: 'レフト', CF: 'センター', RF: 'ライト' };
const full = (p: Player): string => `${p.name.family}${p.name.given}`;
const posName = (pos: Position | undefined, map: Partial<Record<Position, string>>): string => (pos && map[pos]) || '';

export type JerseyOf = (p: Player) => number | undefined;

/** 場内アナウンスの文 */
export function changeCall(v: TeamMove, jersey: JerseyOf): string {
  const no = jersey(v.in);
  const tail = no ? `背番号${no}。` : '';
  const [out, sub] = [`${v.out.name.family}くん`, `${full(v.in)}くん`];
  const order = v.team.lineup.findIndex((p) => p.id === v.in.id) + 1;
  switch (v.kind) {
    case 'PITCHER': return `ピッチャー、${out}に代わりまして、${v.from ? `${posName(v.from, CALL_POS)}の` : ''}${sub}。${tail}`;
    case 'PINCH_HIT': return `${order > 0 ? `${order}番、` : ''}${out}に代わりまして、代打、${sub}。${tail}`;
    case 'PINCH_RUN': return `${v.base ? `${BASE[v.base]}ランナー、` : ''}${out}に代わりまして、代走、${sub}。${tail}`;
    case 'FIELD': return v.toMound ? `${v.in.name.family}くんが、${posName(v.pos, CALL_POS)}に入ります。${tail}` : `${posName(v.pos, CALL_POS)}、${out}に代わりまして、${sub}。${tail}`;
    default: return `${v.in.name.family}くんが${posName(v.pos, CALL_POS)}、${out}が${posName(v.otherPos, CALL_POS)}に入ります。`;
  }
}

const n = (x: number): number => Math.round(x);
/** 出番に合う能力を2つ */
function skills(v: TeamMove, p: Player): string {
  const a = p.abilities;
  if (v.kind === 'PITCHER' || v.pos === 'P') return `制球${n(a.control)}　変化球${n(a.breaking)}`;
  if (v.kind === 'PINCH_HIT') return `ミート${n(a.contact)}　長打力${n(a.power)}`;
  if (v.kind === 'PINCH_RUN') return `走力${n(a.speed)}　判断力${n(a.judgment)}`;
  return `捕球${n(a.fielding)}　肩${n(a.arm)}`;
}

/** 相手校が伝令を送ったときの札 */
export function messengerCardHtml({ team, attacking, scene }: CpuMessenger): string {
  const target = attacking ? team.lineup[team.currentBatterIndex % team.lineup.length] : team.pitcher.player;
  return `
  <div class="chg-card">
    <div class="chg-head" style="--team:${team.capColor}"><b>📣 ${attacking ? '攻撃' : '守備'}の伝令</b><span>${esc(team.name)}</span></div>
    <p>${scene}。${esc(target.name.family)}の${attacking ? '打力' : '投球'}が、この打席だけ上がる（残り${attacking ? team.offenseMessagesLeft : team.messagesLeft}回）</p>
  </div>`;
}

export function changeCardHtml(v: TeamMove, jersey: JerseyOf): string {
  const headwear = v.kind === 'PINCH_HIT' || v.kind === 'PINCH_RUN' ? 'HELMET' : 'CAP';
  const face = (p: Player, size: number) => faceImg(p, { size, uniform: v.team.uniform, headwear });
  const num = (p: Player) => backNo(jersey(p));
  const swap = v.kind === 'SWAP';
  const where = v.kind === 'FIELD' ? `（${posName(v.pos, POS_LONG)}）` : '';
  return `
  <div class="chg-card ${v.team.isPlayerTeam ? 'mine' : ''}">
    <div class="chg-head" style="--team:${v.team.capColor}"><b>${TITLE[v.kind]}${where}</b><span>${esc(v.team.name)}</span></div>
    <div class="chg-body">
      <div class="chg-who out">${face(v.out, 56)}${num(v.out)}<div><small>${swap ? posName(v.otherPos, POS_LONG) : v.toMound ? '投手へ' : v.from && v.team.lineup.some((p) => p.id === v.out.id) ? '守備へ' : '退く選手'}</small><b>${esc(full(v.out))}</b></div></div>
      <span class="chg-arrow">${swap ? '⇄' : '▶'}</span>
      <div class="chg-who in">${face(v.in, 84)}${num(v.in)}<div><small>${swap ? posName(v.pos, POS_LONG) : `${v.in.grade}年・${HAND(v.in)}`}</small><b>${esc(full(v.in))}</b><em>${skills(v, v.in)}</em></div></div>
    </div>
    <p>📢 ${esc(changeCall(v, jersey))}</p>
  </div>`;
}
