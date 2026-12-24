/**
 * プレー確定時のテロップ文言。
 * 画面で実際に起きたプレー（打球方向・処理した野手・送球の有無）だけから文言を決める。
 */
import type { PitchOutcome } from '../match/types';
import type { CalloutKind } from './CalloutOverlay';

export interface PlayCallout {
  kind: CalloutKind;
  sub: string;
  /** 種別の既定文字（「アウト！」など）を差し替えるとき */
  main?: string;
}

const ROLE_JA: Record<string, string> = {
  P: 'ピッチャー', C: 'キャッチャー', '1B': 'ファースト', '2B': 'セカンド', '3B': 'サード',
  SS: 'ショート', LF: 'レフト', CF: 'センター', RF: 'ライト',
};
const ROLE_NUM: Record<string, number> = {
  P: 1, C: 2, '1B': 3, '2B': 4, '3B': 5, SS: 6, LF: 7, CF: 8, RF: 9,
};

/** 打球が飛んだ方向（負=左翼側） */
function hitDirection(sprayDeg: number | undefined): string {
  if (sprayDeg === undefined) return '外野';
  if (sprayDeg < -33) return 'レフト線';
  if (sprayDeg < -24) return 'レフト';
  if (sprayDeg < -9) return '左中間';
  if (sprayDeg <= 9) return 'センター';
  if (sprayDeg <= 24) return '右中間';
  if (sprayDeg <= 33) return 'ライト';
  return 'ライト線';
}

/** 盗塁とインプレーの文言。それ以外の投球結果は null */
export function describePlayCallout(outcome: PitchOutcome): PlayCallout | null {
  const t = outcome.tracking;
  if (t?.steal) {
    const base = t.steal.from === 1 ? '二盗' : '三盗';
    return t.steal.success
      ? { kind: 'HIT', main: 'セーフ！', sub: `${base}成功！` }
      : { kind: 'OUT', sub: `${base}失敗 タッチアウト！` };
  }
  if (outcome.ballResult !== 'IN_PLAY') return null;

  const role = t?.primaryFielderRole ?? '';
  const who = ROLE_JA[role] ?? '';
  const dir = hitDirection(t?.sprayAngleDeg);
  switch (outcome.inPlayOutcome) {
    case 'HR':
      return { kind: 'HOMERUN', sub: `${dir}スタンドへ 本塁打!!` };
    case '3B':
      return { kind: 'TRIPLE', sub: `${dir}へ三塁打!` };
    case '2B':
      return { kind: 'DOUBLE', sub: `${dir}へ二塁打!` };
    case '1B':
      return { kind: 'HIT', sub: t?.isBunt ? 'バントヒット!' : ROLE_NUM[role] <= 6 ? '内野安打!' : who ? `${who}前ヒット!` : 'ヒット!' };
    case 'DOUBLE_PLAY': {
      const pivot = role === 'SS' || role === '3B' ? '2B' : 'SS';
      return { kind: 'DOUBLE_PLAY', sub: who ? `${ROLE_NUM[role]}-${ROLE_NUM[pivot]}-3 の併殺!!` : '併殺!!' };
    }
    case 'SAC_BUNT':
      return { kind: 'SAC_BUNT', sub: '送りバント成功' };
    case 'ERROR':
      return { kind: 'HIT', main: 'エラー！', sub: who ? `${who}の失策で出塁` : '失策で出塁' };
    case 'FLYOUT':
      return { kind: 'OUT', sub: `${who}フライ` };
    case 'LINEOUT':
      return { kind: 'OUT', sub: `${who}ライナー` };
    case 'SAC_FLY':
      return { kind: 'OUT', sub: `${who}への犠牲フライ` };
    default:
      return { kind: 'OUT', sub: `${who}ゴロ` };
  }
}
