import { abilityRank } from '../../core/abilities';
import type { Position } from '../../core/types';
import { autoLineup, currentLineup, type LineupMode } from '../../game/lineup';
import { battersOf, dhModeOf, putIntoSlot, swapSlots, withDhMode, type DhMode } from '../../core/lineup';
import { benchDue, benchOf, squadFor } from '../../game/bench';
import { game, touch, type LineupSlot } from '../../game/state';
import { isSubScreen, registerActions, requestRender, setSubScreen, shell, tabbed, toast } from '../core';
import { POS_JA, esc } from '../format';
import { LineupPick, lineupBoard, posFit } from '../lineupBoard';

let lineup: LineupSlot[] = [];
export const lineupPick = new LineupPick();
const pick = lineupPick;

const PIN_COORDS: Record<Position, { x: number; y: number }> = {
  CF: { x: 280, y: 30 },
  LF: { x: 96, y: 76 },
  RF: { x: 464, y: 76 },
  SS: { x: 182, y: 134 },
  '2B': { x: 378, y: 134 },
  '3B': { x: 96, y: 192 },
  '1B': { x: 464, y: 192 },
  P: { x: 280, y: 196 },
  C: { x: 280, y: 262 },
  DH: { x: 464, y: 262 },
};

function fieldSvg(): string {
  const s = game();
  const pins = lineup
    .map((slot, idx) => {
      const p = s.roster.find((x) => x.id === slot.playerId)!;
      const pt = PIN_COORDS[slot.pos];
      const fit = posFit(p, slot.pos);
      const isA = pick.a === idx;
      const isB = pick.b === idx;
      const stroke = isA ? '#2563eb' : isB ? '#ea580c' : '#1e3a8a';
      const bg = isA ? '#dbeafe' : isB ? '#ffedd5' : '#ffffff';
      return `<g class="field-pin" transform="translate(${pt.x} ${pt.y})" data-pin-idx="${idx}" data-act="ord-pick" data-idx="${idx}" style="cursor:grab;touch-action:none">
        <rect x="-90" y="-28" width="180" height="56" rx="9" fill="${bg}" stroke="${stroke}" stroke-width="${isA || isB ? 3 : 1.8}"/>
        <text x="0" y="-5" text-anchor="middle" font-size="22" font-weight="900" fill="#0f172a">${POS_JA[slot.pos]} ${cupJersey(p.id) ? `#${cupJersey(p.id)} ` : ''}${esc(p.name.family)}</text>
        <text x="0" y="19" text-anchor="middle" font-size="21" font-weight="800" fill="${fit.color}">${slot.order > 9 ? '打たない' : `${slot.order}番`}${slot.pos === 'DH' ? '' : ` 適性${fit.sym}`}</text>
      </g>`;
    })
    .join('');

  return `<svg class="ord-field" viewBox="0 0 560 295" style="background:linear-gradient(180deg,#15803d 0%,#166534 100%);border-radius:10px;border:1px solid #cbd5e1;user-select:none">
    <!-- 外野アーク・内野黒土 -->
    <path d="M 60 285 Q 280 -20 500 285 Z" fill="#22c55e" opacity="0.25"/>
    <g transform="translate(30 0)">
    <polygon points="250,122 365,200 250,272 135,200" fill="#b07d4f" stroke="#ffffff" stroke-width="2"/>
    <polygon points="250,145 330,200 250,250 170,200" fill="#16a34a" opacity="0.65"/>
    <circle cx="250" cy="198" r="14" fill="#b07d4f" stroke="#fff" stroke-width="1.2"/>
    <line x1="250" y1="272" x2="60" y2="140" stroke="#fff" stroke-width="2"/>
    <line x1="250" y1="272" x2="440" y2="140" stroke="#fff" stroke-width="2"/>
    </g>
    ${pins}
  </svg>`;
}

const DH_MODES: readonly (readonly [DhMode, string, string])[] = [
  ['DH', '使う', '投手の代わりに、打つだけの選手が打順に入ります'],
  ['TWO_WAY', '投手が兼ねる', '先発投手が指名打者も兼ねます。マウンドを降りても、打者で残れます'],
  ['NONE', '使わない', '投手も打順に入ります'],
];
/** 指名打者の使い方。試合が始まってからは、使い始められない */
function dhHtml(): string {
  const now = dhModeOf(lineup);
  return `<div class="ord-dh"><b>指名打者（DH）</b><div class="tabset">${DH_MODES.map(([v, label]) => `<button class="${v === now ? 'on' : ''}" data-act="ord-dh" data-v="${v}" aria-pressed="${v === now}">${label}</button>`).join('')}</div><small>${DH_MODES.find(([v]) => v === now)![2]}</small></div>`;
}

/** 選んだ2枠を入れ替える。ピンのドラッグと、入れ替えのボタンで使う */
function swapPicked(a: number, b: number, what: 'BAT' | 'POS' | 'BOTH', done: string): void {
  const withPitcher = lineup.length > 9 && (a > 8 || b > 8);
  const why = swapSlots(lineup, a, b, what);
  pick.clear();
  toast(why ?? (withPitcher ? '投手を入れ替えました' : done));
  requestRender();
}

/** 画面に出す背番号。いまの大会の背番号を決めたあとだけ */
export const cupJersey = (id: string): number | undefined => (benchOf(game()) ? game().jersey[id] : undefined);

/** 3列のスタメン画面。オーダー画面と試合前の画面で、右下のボタンだけが違う。練習試合（practice）では背番号を出さない */
export function lineupScreen(footer: string, above?: string, practice = false): string {
  const s = game();
  lineup = currentLineup();
  return lineupBoard({
    id: 'order',
    starters: lineup.map((l) => ({ player: s.roster.find((x) => x.id === l.playerId)!, pos: l.pos })),
    bench: squadFor(s).filter((p) => !lineup.some((l) => l.playerId === p.id)),
    pick,
    acts: { starter: 'ord-pick', bench: 'ord-bench-pick', clear: 'ord-clear-sel' },
    swapButtons: `<button class="btn primary" data-act="ord-swap-bat">打順交換</button>
      <button class="btn primary" data-act="ord-swap-pos">守備交換</button>
      <button class="btn primary" data-act="ord-swap-both">両方</button>`,
    subAct: 'ord-sub-in',
    footer,
    above,
    idle: dhHtml(),
    jersey: practice ? undefined : cupJersey,
  });
}

export function renderOrder(): string {
  lineup = currentLineup();
  const s = game();

  // チーム守備レーティング算出
  const playersInLineup = lineup.map((l) => ({ slot: l, p: s.roster.find((x) => x.id === l.playerId)! }));
  const infAvg =
    playersInLineup.filter((x) => ['1B', '2B', '3B', 'SS'].includes(x.slot.pos)).reduce((acc, x) => acc + x.p.abilities.fielding, 0) / 4;
  const ofAvg =
    playersInLineup.filter((x) => ['LF', 'CF', 'RF'].includes(x.slot.pos)).reduce((acc, x) => acc + x.p.abilities.fielding + x.p.abilities.speed * 0.2, 0) / 3.6;
  const catcher = playersInLineup.find((x) => x.slot.pos === 'C')?.p;
  const leftBatters = playersInLineup.filter((x) => battersOf(lineup).includes(x.slot) && x.p.bats === 'L').length;
  const rightBatters = 9 - leftBatters;

  const canSwap = pick.a !== null && pick.b !== null;

  if (!isSubScreen()) {
    return shell(
      'order',
      null,
      lineupScreen(`<button class="btn" data-act="sub-screen" data-open="1">🏟️ 守備・自動</button>
        ${s.club ? '<button class="btn" data-act="go" data-to="national">🌏 大会へ</button>' : benchOf(s) || benchDue(s) ? '<button class="btn" data-act="bench-open">🔢 背番号</button>' : ''}
        <button class="btn gold" data-act="ord-save">💾 保存</button>`),
    );
  }

  const body = `<div class="fit">${tabbed(
    'order',
    [
      {
        key: 'field',
        label: '🏟️ 守備位置',
        html: `<div class="ord-field-pane">
          ${fieldSvg()}
          <div class="ord-field-side">
            <div class="card">
              <h3>🛡️ チーム守備レーティング</h3>
              <div class="ord-rating">
                <span>内野守備力</span><b>${abilityRank(infAvg)} (${Math.round(infAvg)})</b>
                <span>外野守備力</span><b>${abilityRank(ofAvg)} (${Math.round(ofAvg)})</b>
                <span>捕手肩力</span><b>${catcher ? `${abilityRank(catcher.abilities.arm)} (${Math.round(catcher.abilities.arm)})` : '-'}</b>
                <span>左右打席比</span><b>左${leftBatters} / 右${rightBatters}</b>
              </div>
            </div>
            <div class="ord-hint">2人をタップかドラッグで入れ替え</div>
            <button class="btn primary" data-act="ord-swap-pos" ${canSwap ? '' : 'disabled'}>🛡️ 守備位置を入れ替える</button>
            <button class="btn" data-act="ord-clear-sel">✕ 選択解除</button>
          </div>
        </div>`,
      },
      {
        key: 'auto',
        label: '🎲 おまかせ',
        html: `<div class="ord-auto">
          <button class="btn" data-act="ord-auto" data-mode="BALANCE">おまかせ：バランス重視</button>
          <button class="btn" data-act="ord-auto" data-mode="BATTING">打力優先</button>
          <button class="btn" data-act="ord-auto" data-mode="DEFENSE">守備優先</button>
          <button class="btn" data-act="ord-auto" data-mode="GRADE">上級生優先</button>
        </div>`,
      },
    ],
    '<button class="btn" data-act="sub-screen" data-open="0">← オーダーに戻る</button>',
  )}</div>`;

  return shell('order', null, body);
}

export function bindOrder(root: HTMLElement): void {
  // 指でもマウスでも同じ操作になるよう、離した場所にあるピンを相手とする
  const field = root.querySelector<SVGSVGElement>('.ord-field');
  if (!field) return;
  let dragPinIdx: number | null = null;
  const pinAt = (el: Element | null): number | null => {
    const pin = el?.closest<SVGGElement>('.field-pin');
    return pin ? Number(pin.dataset.pinIdx) : null;
  };
  field.addEventListener('pointerdown', (ev) => {
    dragPinIdx = pinAt(ev.target as Element);
  });
  field.addEventListener('pointercancel', () => {
    dragPinIdx = null;
  });
  field.addEventListener('pointerup', (ev) => {
    const from = dragPinIdx;
    dragPinIdx = null;
    const to = pinAt(document.elementFromPoint(ev.clientX, ev.clientY));
    if (from === null || to === null || from === to) return;
    swapPicked(from, to, 'POS', '守備位置を入れ替えました（打順は維持）');
  });
}

registerActions({
  'ord-bench-pick': (el) => {
    pick.benchPlayer(el.dataset.id!);
    requestRender();
  },
  'ord-pick': (el) => {
    // 球場のピンからは控えの選択が見えないので、選びかけの控えは使わない
    if (el.closest('.ord-field')) pick.bench = null;
    pick.starter(Number(el.dataset.idx));
    requestRender();
  },
  'ord-swap-bat': () => {
    if (pick.a === null || pick.b === null) return;
    swapPicked(pick.a, pick.b, 'BAT', '打順を入れ替えました（守備位置は維持）');
  },
  'ord-swap-pos': () => {
    if (pick.a === null || pick.b === null) return;
    swapPicked(pick.a, pick.b, 'POS', '守備位置を入れ替えました（打順は維持）');
  },
  'ord-swap-both': () => {
    if (pick.a === null || pick.b === null) return;
    swapPicked(pick.a, pick.b, 'BOTH', '打順と守備位置を入れ替えました');
  },
  'ord-dh': (el) => {
    const s = game();
    const mode = el.dataset.v as DhMode;
    s.lineup = withDhMode(squadFor(s), currentLineup(), mode);
    s.dh = mode !== 'NONE';
    pick.clear();
    requestRender();
  },
  'ord-clear-sel': () => {
    pick.clear();
    requestRender();
  },
  'ord-auto': (el) => {
    const s = game();
    s.lineup = autoLineup(el.dataset.mode as LineupMode);
    pick.clear();
    setSubScreen(false);
    toast('おまかせ自動編成を適用しました');
    requestRender();
  },
  'ord-sub-in': () => {
    if (pick.a === null || pick.bench === null) return;
    // 守備位置はそのまま引き継ぐ
    putIntoSlot(lineup, pick.a, pick.bench);
    toast(pick.a > 8 ? '投手を交代しました' : `${lineup[pick.a].order}番の選手を交代しました`);
    pick.clear();
    requestRender();
  },
  'ord-save': () => {
    touch();
    toast('💾 オーダー設定を保存しました');
  },
});
