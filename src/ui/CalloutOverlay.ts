/**
 * 試合画面に重ねて出す文字。
 * - 判定（ストライク・アウトなど）は1語だけ。大きさと場所は「システム」の「表示」で選ぶ
 * - ホームランは、スタンドに入った瞬間に、画面の中央へ飛び出す
 * - 得点は、画面の下の帯に両校の点と回を出す
 * 出している間は、試合の自動進行を待たせる。
 */
import { sfx } from '../audio/sfx';
import { callVoiceOf } from '../audio/soundRules';
import { APPEAL_TITLE, appealText } from '../match/checkSwing';
import { esc } from './format';
import { matchDisplay } from './matchDisplay';

export type CalloutKind =
  | 'STRIKE' | 'SWINGING_STRIKE' | 'STRIKEOUT' | 'BALL' | 'WALK' | 'DEADBALL' | 'FOUL'
  | 'OUT' | 'SAFE' | 'HOMERUN' | 'NOTICE';

export interface CalloutOptions {
  /** 大きな文字を種別の既定から差し替える */
  mainText?: string;
  /** 選手交代などの知らせに添える文字 */
  subText?: string;
  durationMs?: number;
  /** 審判の声を出さない（投球のない申告敬遠など） */
  quiet?: boolean;
}

export interface ScoreBanner {
  /** 先攻・後攻 */
  teamAName: string;
  teamBName: string;
  scoreA: number;
  scoreB: number;
  inning: number;
  isBottom: boolean;
  durationMs?: number;
}

const TEXT: Record<CalloutKind, [main: string, ms: number]> = {
  STRIKE: ['ストライク', 900], SWINGING_STRIKE: ['空振り', 900], STRIKEOUT: ['三振', 1300], BALL: ['ボール', 900],
  WALK: ['フォアボール', 1200], DEADBALL: ['デッドボール', 1300], FOUL: ['ファウル', 900],
  OUT: ['アウト', 1100], SAFE: ['セーフ', 1100], HOMERUN: ['ソロホームラン', 3000], NOTICE: ['', 2200],
};
const CHIME: Partial<Record<CalloutKind, 'STRIKE' | 'BALL' | 'OUT' | 'HIT'>> = {
  STRIKE: 'STRIKE', SWINGING_STRIKE: 'STRIKE', STRIKEOUT: 'OUT', BALL: 'BALL', WALK: 'BALL', OUT: 'OUT', SAFE: 'HIT', HOMERUN: 'HIT',
};

const isShown = (kind: CalloutKind): boolean => {
  const d = matchDisplay();
  if (kind === 'NOTICE') return true;
  if (kind === 'HOMERUN') return d.homerun;
  return kind === 'OUT' || kind === 'SAFE' ? d.playCalls : d.pitchCalls;
};

/** 飛び出すホームランの文字。1行ずつ、奥の厚み（::before）と表の文字（b）を重ねる */
function homerunHtml(text: string): string {
  const lines = text.split('\n');
  const n = Math.max(...lines.map((l) => [...l].length));
  return `<div class="co-homerun" role="text" aria-label="${esc(lines.join(''))}" style="--n:${n}"><i class="hr-rays"></i><i class="hr-ring"></i><div class="hr-text" aria-hidden="true">${
    lines.map((l, i) => `<p style="--i:${i}" data-text="${esc(l)}"><b>${esc(l)}</b></p>`).join('')}</div></div>`;
}

class CalloutOverlayManager {
  private container: HTMLElement | null = null;
  private timer: number | null = null;
  private done: (() => void) | null = null;
  private speed = 1;

  /** 試合の速さに合わせて、出している時間を縮める */
  public setSpeed(speed: number): void {
    this.speed = Math.max(1, speed);
  }

  private host(): HTMLElement {
    if (!this.container || !document.body.contains(this.container)) {
      let el = document.getElementById('kokosim-callout-overlay');
      if (!el) {
        el = document.createElement('div');
        el.id = 'kokosim-callout-overlay';
        el.setAttribute('aria-live', 'polite');
        (document.getElementById('viewport-stage') ?? document.getElementById('app') ?? document.body).appendChild(el);
      }
      this.container = el;
      el.className = 'kokosim-callout-overlay';
    }
    return this.container;
  }

  /** 出している文字をすぐに消す */
  public clear(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (this.container) {
      this.container.innerHTML = '';
      this.container.className = 'kokosim-callout-overlay';
    }
    const { done } = this;
    this.done = null;
    done?.();
  }

  /** 文字を出し、消えるまで待つ。html が空なら、同じ長さの間だけを置く */
  private show(html: string, cls: string, durationMs: number, speed = this.speed): Promise<void> {
    this.clear();
    const el = this.host();
    const ms = durationMs / speed;
    const fade = 220 / speed;
    return new Promise((resolve) => {
      this.done = resolve;
      if (html) {
        el.innerHTML = html;
        el.style.setProperty('--co-speed', String(speed));
        el.className = `kokosim-callout-overlay active ${cls}`;
      }
      this.timer = window.setTimeout(() => {
        el.classList.add('leaving');
        this.timer = window.setTimeout(() => this.clear(), fade);
      }, Math.max(120 / speed, ms - fade));
    });
  }

  /** 判定・ホームラン・選手交代の文字。設定で消してあっても、音と間は同じにする。ホームランは見せ場なので、速さを上げてもあまり縮めない */
  public showCallout(kind: CalloutKind, options: CalloutOptions = {}): Promise<void> {
    const [main, ms] = TEXT[kind];
    const chime = CHIME[kind];
    const voice = options.quiet ? null : callVoiceOf(kind, options.mainText);
    if (voice) sfx.playCall(voice, chime ?? 'BALL');
    else if (chime) sfx.playCallChime(chime);
    const text = options.mainText ?? main;
    const { size, place } = matchDisplay();
    const html = !isShown(kind) ? ''
      : kind === 'HOMERUN' ? homerunHtml(text)
        : `<div class="co-call k-${kind}"><b>${esc(text)}</b>${options.subText ? `<small>${esc(options.subText)}</small>` : ''}</div>`;
    return this.show(html, kind === 'HOMERUN' ? 'at-center' : kind === 'NOTICE' ? 'size-M at-TOP' : `size-${size} at-${place}`, options.durationMs ?? ms, kind === 'HOMERUN' ? Math.sqrt(this.speed) : this.speed);
  }

  /** ハーフスイングを塁審に確かめている知らせ。判定が出るまで出しておく。結果につながる文字や音は出さない */
  public showAppeal(base: 1 | 3): void {
    const { size, place } = matchDisplay();
    const html = isShown('BALL') ? `<div class="co-call k-NOTICE"><b>${APPEAL_TITLE}</b><small>${appealText(base)}</small></div>` : '';
    void this.show(html, `size-${size} at-${place}`, 4000);
  }

  /** 選手交代の札を順に出す（高速のとき）。ms は1枚の長さで、試合の速さでは縮めない */
  public async showCard(cards: string[], ms: number): Promise<void> {
    for (const html of cards) await this.show(html, 'at-foot', ms * this.speed);
  }

  /** 判定の文字がないプレー（ヒットなど）で、次へ進むまでの間 */
  public pause(ms: number): Promise<void> {
    return this.show('', '', ms);
  }

  /** 点が入ったときの、画面の下の帯 */
  public showScore(o: ScoreBanner): Promise<void> {
    sfx.playCallChime('HIT');
    const batting = o.isBottom ? 'b' : 'a';
    const name = (side: 'a' | 'b', text: string) => `<span class="sc-name ${side === batting ? 'now' : ''}" style="--n:${Math.max(4, [...text].length)}">${esc(text)}</span>`;
    const html = matchDisplay().score ? `<div class="co-score">
      ${name('a', o.teamAName)}<b class="sc-num ${batting === 'a' ? 'pop' : ''}">${o.scoreA}</b>
      <span class="sc-inn"><b>${o.inning}</b><i>${o.isBottom ? '裏' : '表'}</i></span>
      <b class="sc-num ${batting === 'b' ? 'pop' : ''}">${o.scoreB}</b>${name('b', o.teamBName)}</div>` : '';
    return this.show(html, 'at-foot', o.durationMs ?? 2000);
  }
}

export const calloutOverlay = new CalloutOverlayManager();
