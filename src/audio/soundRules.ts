import type { PitchOutcome } from '../match/types';

/** 球速ごとの捕球音 */
export type MittKey = 'mitt_lt100' | 'mitt_100_139' | 'mitt_140_149' | 'mitt_150_179';
export type BatContactQuality = 'JUST' | 'NORMAL' | 'WEAK';

/** 球速（km/h）に合う捕球音。端数は丸めない。180km/h以上は、いちばん速い音を使う */
export function mittKeyOf(speedKmh: number): MittKey | null {
  if (!Number.isFinite(speedKmh) || speedKmh < 0) return null;
  if (speedKmh < 100) return 'mitt_lt100';
  if (speedKmh < 140) return 'mitt_100_139';
  if (speedKmh < 150) return 'mitt_140_149';
  return 'mitt_150_179';
}

export const isBatted = (o: Pick<PitchOutcome, 'ballResult'>): boolean => o.ballResult === 'IN_PLAY' || o.ballResult === 'FOUL';

/** 打球音。バント・当たり損ね → いい当たり → その他 の順に決める。アウトかどうかは関係ない */
export function batQualityOf(o: Pick<PitchOutcome, 'ballResult' | 'inPlayOutcome'> & { tracking?: Partial<PitchOutcome['tracking']> }): BatContactQuality | null {
  if (!isBatted(o)) return null;
  const { isBunt, trajectoryType, exitVelocityKmh } = o.tracking ?? {};
  const ev = exitVelocityKmh ?? (o.ballResult === 'FOUL' ? 124 : 138);
  if (isBunt || o.inPlayOutcome === 'SAC_BUNT' || trajectoryType === 'POPOUT') return 'WEAK';
  if (o.inPlayOutcome === 'HR' || ev >= 146) return 'JUST';
  return ev <= 116 ? 'WEAK' : 'NORMAL';
}

/** バットの風切り音を鳴らすか。ハーフスイングは、振った・止めたのどちらでも同じ音にして、塁審の判定の前に結果を知らせない */
export const swingHeard = (o: Pick<PitchOutcome, 'ballResult'> & { tracking?: Partial<PitchOutcome['tracking']> }): boolean =>
  o.ballResult === 'SWINGING_STRIKE' || Boolean(o.tracking?.checkSwing);

/** 捕手が投球を捕ったか。打った球・死球・申告敬遠・暴投と捕逸では、捕球音を鳴らさない */
export const catcherCaught = (o: Pick<PitchOutcome, 'ballResult'> & { tracking?: Partial<PitchOutcome['tracking']> }): boolean =>
  // ハーフスイングの四球（INTENTIONAL_WALK）だけ捕球音がないと、塁審の判定の前に結果が分かってしまう
  Boolean(o.tracking?.checkSwing) || !isBatted(o) && o.ballResult !== 'DEADBALL' && o.ballResult !== 'INTENTIONAL_WALK' && !o.tracking?.loose?.length;

// ---------------------------------------------------------------------------
// 審判の声・スタンドの反応・画面の音
// ---------------------------------------------------------------------------
export type CallVoiceKey = 'ump_strike' | 'ump_strikeout' | 'ump_ball' | 'ump_foul' | 'ump_out' | 'ump_safe';

/** 判定の文字と一緒に出す審判の声。声の出ない判定（死球・本塁打・申告敬遠・エンタイトル二塁打）は null */
export function callVoiceOf(kind: string, text = ''): CallVoiceKey | null {
  if (/敬遠|エンタイトル/.test(text)) return null;
  switch (kind) {
    case 'STRIKE': case 'SWINGING_STRIKE': return 'ump_strike';
    case 'STRIKEOUT': return 'ump_strikeout';
    case 'BALL': case 'WALK': return 'ump_ball';
    case 'FOUL': return 'ump_foul';
    case 'OUT': return 'ump_out';
    case 'SAFE': return 'ump_safe';
    default: return null;
  }
}

/** 判定のあとの、スタンドの反応。mine は自校の攻撃、chance は得点圏に走者がいたか。点の入ったプレーは歓声にまかせる */
export function standReactionOf(o: Pick<PitchOutcome, 'ballResult' | 'inPlayOutcome' | 'outsAdded' | 'runsScored'> & { tracking?: Partial<PitchOutcome['tracking']> }, at: { mine: boolean; chance: boolean }): { key: 'applause' | 'crowd_sigh' | 'crowd_gasp'; gain: number } | null {
  if (o.runsScored > 0) return null;
  if (o.inPlayOutcome === 'ERROR') return { key: 'crowd_gasp', gain: 0.8 };
  if (o.outsAdded <= 0) return null;
  if (o.inPlayOutcome === 'SAC_BUNT') return { key: 'applause', gain: 0.7 };
  if (at.mine) return { key: 'crowd_sigh', gain: at.chance ? 1 : 0.45 };
  const strikeout = (o.ballResult === 'CALLED_STRIKE' || o.ballResult === 'SWINGING_STRIKE') && !o.tracking?.steal;
  return strikeout || o.outsAdded > 1 || o.tracking?.dived ? { key: 'applause', gain: 1 } : null;
}

/** 攻撃中の応援。得点圏に走者がいれば、強い応援に替える */
export const cheerLoopOf = (bases: { b2?: unknown; b3?: unknown }): 'cheer_drum' | 'cheer_chance' => (bases.b2 || bases.b3 ? 'cheer_chance' : 'cheer_drum');

export type UiSoundKey = 'ui_ok' | 'ui_back' | 'ui_error' | 'ui_page';
/** 押したときに、自分で音を鳴らす操作 */
const OWN_SOUND = new Set(['advance', 'fac-buy', 'fac-scout', 'hp-choose', 'toggle-sound', 'test-sound', 'an-play', 'an-hear']);
/** 画面のどこを押しても進む場面。ボタンを押した音は出さない */
const SILENT = /^(step-pitch|skip-|opening-|event-next)|-bg$/;
const BACK = /^(close|back|time-back|time-close|hp-close|hp-news|suspend|abandon)|-(back|close|cancel)$/;
const PAGE = /^(go|go-cup|nav-go|nav-open|ui-tab|sub-screen|time-view|prematch-.*|start-demo-match|open-.*|guide-open)$|-tab$/;

/** ボタンを押したときの音。act は data-act。無いボタンは、ふつうの決定の音 */
export function uiSoundOf(act: string | undefined, disabled = false): UiSoundKey | null {
  if (disabled) return 'ui_error';
  if (!act) return 'ui_ok';
  if (OWN_SOUND.has(act) || SILENT.test(act)) return null;
  return BACK.test(act) ? 'ui_back' : PAGE.test(act) ? 'ui_page' : 'ui_ok';
}
