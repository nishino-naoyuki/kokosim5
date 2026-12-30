/**
 * プレーが決まったときに出す判定の1語。
 * 画面で起きたこと（打球を処理した野手・走者の動き）だけから決める。
 * ヒットや長打は、見ればわかるので出さない。きわどい一塁や、盗塁・野選だけ「セーフ」を出す。
 */
import type { PitchOutcome } from '../match/types';
import { swingText } from '../match/highlights';
import type { CalloutKind } from './CalloutOverlay';

export interface PlayCall {
  kind: CalloutKind;
  /** 種別の既定文字を差し替えるとき */
  main?: string;
}

/**
 * ホームランの文字。改行は \n。lead は打つ前の攻撃側の点差（負けていれば負の数）で、省くと「逆転」「同点」を付けない。
 * 試合を決めた1本（walkOff）は、逆転でも「サヨナラ」を付ける。
 * フォントには、判定に使う文字しか入れていない。文字を増やすときは public/fonts/README.md を見る。
 */
export function homerunText(runs: number, lead = 0, walkOff = false): string {
  const turn = swingText(lead, runs, 0, walkOff);
  const shot = ['ソロホームラン', 'ツーラン\nホームラン', 'スリーラン\nホームラン', '満塁ホームラン！'][Math.min(4, Math.max(1, runs)) - 1];
  // 1行に収まらない長さになるので、ソロと満塁は「サヨナラ」で改行する
  if (turn === 'サヨナラ') return `サヨナラ${shot.includes('\n') ? '' : '\n'}${shot}`;
  const head = turn === '逆転' || turn === '同点' ? turn : '';
  return head + shot;
}

const INFIELD = new Set(['P', 'C', '1B', '2B', '3B', 'SS']);

export function playCall(o: PitchOutcome, lead?: number, walkOff?: boolean): PlayCall | null {
  const t = o.tracking;
  const strike = o.ballResult === 'CALLED_STRIKE' || o.ballResult === 'SWINGING_STRIKE';
  const strikeout = strike && (o.description.includes('三振') || (o.outsAdded > 0 && !t.steal));
  if (t.steal) {
    if (strikeout) return { kind: 'STRIKEOUT', main: t.steal.success ? undefined : '三振ゲッツー' };
    return { kind: t.steal.success ? 'SAFE' : 'OUT' };
  }
  const slip = o.ballResult !== 'IN_PLAY' ? t.loose?.[0] : undefined;
  if (slip) {
    if (t.droppedThird) return { kind: 'SAFE', main: '振り逃げ' };
    return strikeout ? { kind: 'STRIKEOUT' } : { kind: strike ? 'STRIKE' : 'BALL', main: slip.kind === 'WILD_PITCH' ? '暴投' : '捕逸' };
  }
  if (o.ballResult === 'IN_PLAY') {
    if (o.inPlayOutcome === 'HR') return { kind: 'HOMERUN', main: homerunText(o.runsScored, lead, walkOff) };
    const nailed = t.runnerMoves?.some((m) => m.out && (m.from !== 0 || m.to > 1));
    if (t.groundRule) return { kind: 'SAFE', main: 'エンタイトル二塁打' };
    const close = INFIELD.has(t.primaryFielderRole ?? '');
    switch (o.inPlayOutcome) {
      case '1B':
      case 'ERROR':
        return nailed ? { kind: 'OUT' } : close ? { kind: 'SAFE' } : null;
      case '2B':
      case '3B':
        return nailed ? { kind: 'OUT' } : null;
      case 'FIELDERS_CHOICE':
        return { kind: nailed ? 'OUT' : 'SAFE' };
      default:
        return { kind: 'OUT' };
    }
  }
  if (strikeout) return { kind: 'STRIKEOUT' };
  if (o.ballResult === 'DEADBALL') return { kind: 'DEADBALL' };
  if (o.ballResult === 'INTENTIONAL_WALK' || o.description.includes('四球')) return { kind: 'WALK' };
  if (o.ballResult === 'SWINGING_STRIKE') return { kind: 'SWINGING_STRIKE' };
  if (o.ballResult === 'CALLED_STRIKE') return { kind: 'STRIKE' };
  return { kind: o.ballResult === 'FOUL' ? 'FOUL' : 'BALL' };
}
