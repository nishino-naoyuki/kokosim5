import { abilityRank, overallRank } from '../core/abilities';
import { hash32 } from '../core/hash';
import { GROWTH_TYPE_TABLE, PERSONALITY_TABLE } from '../core/constants';
import { MENU_LABELS } from '../core/constants';
import { ABILITY_LABELS, reputationRank, type AbilityKey, type Player, type Position, type ReputationRank, type TrainingMenu } from '../core/types';
import { overall } from '../game/state';

export const esc = (s: string | number): string =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const yen = (n: number): string => `¥${Math.round(n).toLocaleString('ja-JP')}`;

export const POS_JA: Record<Position, string> = {
  P: '投', C: '捕', '1B': '一', '2B': '二', '3B': '三', SS: '遊', LF: '左', CF: '中', RF: '右', DH: '指',
};
export const POS_LONG: Record<Position, string> = {
  P: '投手', C: '捕手', '1B': '一塁手', '2B': '二塁手', '3B': '三塁手', SS: '遊撃手', LF: '左翼手', CF: '中堅手', RF: '右翼手', DH: '指名打者',
};

export const posGroup = (p: Position): 'P' | 'C' | 'IF' | 'OF' =>
  p === 'P' ? 'P' : p === 'C' ? 'C' : p === 'LF' || p === 'CF' || p === 'RF' ? 'OF' : 'IF';

export const HAND = (p: Player): string => `${p.throws === 'R' ? '右' : '左'}投${p.bats === 'R' ? '右' : p.bats === 'L' ? '左' : '両'}打`;

export const personalityLabel = (p: Player): string => PERSONALITY_TABLE[p.personality].label;
export const growthLabel = (p: Player): string => GROWTH_TYPE_TABLE[p.growthType].label;

/** 将来性。能力が全部、限界まで伸びたときの総合力 */
export const promise = (p: Player): string => (p.potential ? rankOverall(overall({ ...p, abilities: p.potential })) : '');

const rankHtml = (r: string, val: number): string => `<span class="rk rk-${r}">${r}</span><span class="rv">${Math.round(val)}</span>`;
/** 能力1つごとの評価 */
export const rank = (val: number): string => rankHtml(abilityRank(val), val);
/** 総合力の評価。能力とは区切りが違う */
export const rankOverall = (val: number): string => rankHtml(overallRank(val), val);

export { hash32 };

/** 出身チーム（シニア・ボーイズ等）。IDから決定論的に決まる演出用データ */
export function juniorTeam(p: Player, prefecture: string): string {
  const short = prefecture.replace(/[都道府県]$/, '');
  const areas = ['中央', '北', '南', '東', '西', '城東', '港', '桜'];
  const kinds = ['シニア', 'ボーイズ', 'リトルシニア', 'ヤング'];
  const h = hash32(p.id);
  return `${short}${areas[h % areas.length]}${kinds[(h >>> 4) % kinds.length]}`;
}

/** 期待度（★）：総合力から 1〜5（0.5刻み） */
export function stars(p: Player): { value: number; text: string; special: boolean } {
  const o = overall(p);
  const v = Math.max(1, Math.min(5, Math.round((1 + (o - 25) / 11) * 2) / 2));
  const full = Math.floor(v);
  const text = '★'.repeat(full) + (v - full >= 0.5 ? '☆' : '') ;
  return { value: v, text, special: v >= 4.5 || !!p.monster };
}

export const rankLabel = (rep: number): string => reputationRank(rep);

export function repLabel(rep: number): string {
  const labels: Record<ReputationRank, string> = { SS: '名門', S: '名門', A: '強豪', B: '中堅', C: 'そこそこ', D: '弱小', E: '弱小', F: '弱小', G: '弱小' };
  return labels[reputationRank(rep)];
}

export const MENU_ORDER: TrainingMenu[] = ['BATTING', 'BUNT', 'INFIELD', 'OUTFIELD', 'PITCHING', 'PHYSICAL', 'REST'];

/** 練習指示画面仕様書 3.1 の表示用メタデータ */
export const MENU_META: Record<TrainingMenu, { title: string; sub: string; load: string; growth: string; danger?: boolean; rest?: boolean }> = {
  BATTING: { title: '打撃強化', sub: 'マシン＆フリー打撃', load: '中', growth: '長打力(中)↑、ミート(中)↑、選球眼(小)↑、バント(小)↑' },
  BUNT: { title: 'バント', sub: '転がす・勢いを殺す', load: '小', growth: 'バント(特大)↑↑↑、度胸↑、判断力↑' },
  INFIELD: { title: '内野守備', sub: 'シートノック＆連係', load: '中', growth: '捕球力(大)↑↑、反応力(大)↑↑、判断力(中)↑' },
  OUTFIELD: { title: '外野・機動', sub: '外野フライ・送球＆走塁', load: '中', growth: '走力(中)↑、肩力(中)↑' },
  PITCHING: { title: '投手陣', sub: 'ブルペン投げ込み＆フォーム', load: '大', growth: '制球(大)↑↑、フォーム(中)↑、変化球↑' },
  PHYSICAL: { title: 'フィジカル・特守', sub: '筋力ウエイト＆猛ノック', load: '極大', growth: '長打力(特大)↑↑↑、捕球力(特大)↑↑↑、度胸↑', danger: true },
  REST: { title: '休養・ケア', sub: 'ストレッチ＆疲労回復', load: 'なし', growth: '疲労が1日で約40%抜ける（けがはしない）', rest: true },
};


/** 一覧にならべる名前。2文字なら真ん中を空けて、3文字の幅にそろえる */
export const wide3 = (label: string): string => (label.length === 2 ? `${label[0]}　${label[1]}` : label);
export const abilityName = (k: AbilityKey): string => wide3(ABILITY_LABELS[k]);

export const menuLabel = (m: TrainingMenu): string => MENU_LABELS[m];

/** 備品の画像（背景は透明） */
export const facilityImg = (id: string, cls = '', alt = ''): string =>
  `<img class="${cls}" src="${import.meta.env?.BASE_URL ?? '/'}facility/${id}.webp" alt="${esc(alt)}" draggable="false">`;

/** 一覧の名前の前に出す、白い布の背番号 */
export const jerseyTag = (n: number | undefined): string => (n ? `<span class="bd-jno" title="背番号">${n}</span>` : '');

/** 顔の横に出す、大きめの背番号 */
export const backNo = (n: number | undefined): string => (n ? `<span class="back-no" title="背番号">${n}</span>` : '');
