/**
 * ユニフォームを決める画面の部品。就任のときと「学校の編集」で共通。
 * 左でラインと色を選び、右の3Dの選手（試合と同じもの）で、前・横・後ろから確かめる。
 */
import { colorName, UNIFORM_COLORS } from '../core/schools';
import { SOCK_DESIGNS, sockUsesLine, sockUsesTrim } from '../core/socks';
import type { UniformDesign } from '../core/types';
import { LINE_PRESETS, hasLines, linesOf, patternOf, usesTrim, type LinePlace, type StripeKind, type UniformLines } from '../core/uniformLines';
import { registerActions, requestRender } from './core';
import './uniformEditor.css';
import { contrastText, sockFlat, uniformFlat } from './uniformSvg';
import { UniformStage, type StageMan, type StageSide } from './uniformStage';

type Tab = 'TYPE' | 'PLACE' | 'COLOR' | 'SOCKS';
type ColorKey = 'shirtColor' | 'accentLineColor' | 'trim' | 'capColor' | 'helmetColor' | 'underShirtColor' | 'socksBaseColor' | 'socksLineColor' | 'socksTrimColor';

const TABS: [Tab, string][] = [['TYPE', 'ラインの型'], ['PLACE', '場所ごとの線'], ['COLOR', '色'], ['SOCKS', 'ソックス']];
const COLORS: [ColorKey, string][] = [
  ['shirtColor', '上下の地'], ['accentLineColor', 'ライン'], ['trim', '2色目の線'], ['capColor', '帽子'],
  ['helmetColor', 'ヘルメット'], ['underShirtColor', 'アンダー'],
];
const SOCK_COLORS: [ColorKey, string][] = [['socksBaseColor', '地の色'], ['socksLineColor', '線の色'], ['socksTrimColor', '2色目の線']];
const STRIPE_NAMES: [StripeKind, string][] = [['NONE', '無地'], ['PIN', '細じま'], ['WIDE', '太じま'], ['PAIR', '2本組'], ['SHADOW', '織り柄']];
const LINE_NAMES: [string, string][] = [['0', 'なし'], ['1', '1本'], ['2', '2本'], ['3', '3本'], ['T', '太線']];
const PLACES: [LinePlace, string, [string, string][]][] = [
  ['collar', '襟', LINE_NAMES],
  ['front', '前立て', [...LINE_NAMES, ['H', '胸まで']]],
  ['shoulder', '肩', LINE_NAMES],
  ['arm', '袖の付け根', [['0', 'なし'], ['F', '前だけ'], ['B', '前と後ろ']]],
  ['sleeve', '袖口', LINE_NAMES],
  ['side', '脇', LINE_NAMES],
  ['pants', 'パンツの横', LINE_NAMES],
];
/** 「なし」にできる色 */
const TRIMS: ColorKey[] = ['trim', 'socksTrimColor'];
const MEN: [StageMan, string][] = [['CAP', '🧢<br>守備'], ['HELMET', '⛑<br>打者']];
const SIDES: [StageSide, string][] = [['FRONT', '前'], ['RIGHT', '右横'], ['BACK', '後ろ'], ['LEFT', '左横']];

let tab: Tab = 'TYPE';
let colorKey: ColorKey = 'shirtColor';
let sockKey: ColorKey = 'socksBaseColor';
/** いま色を選んでいる所 */
const nowKey = (): ColorKey => (tab === 'SOCKS' ? sockKey : colorKey);
let man: StageMan = 'CAP';
let u: UniformDesign | null = null;
let changed: (u: UniformDesign) => void = () => undefined;
let stage: UniformStage | null = null;

/** 上着の色の上で読める、胸文字・背番号の色 */
export function autoNumberColor(d: UniformDesign): string {
  if (contrastText(d.shirtColor) === '#ffffff') return '#ffffff';
  return contrastText(d.underShirtColor) === '#ffffff' ? d.underShirtColor : '#14213d';
}

const pressed = (on: boolean): string => `class="${on ? 'on' : ''}" aria-pressed="${on}"`;

function typeTab(d: UniformDesign): string {
  const { trim } = linesOf(d.style);
  return `<div class="ue-types">${LINE_PRESETS.map((p, i) => {
    const style = usesTrim(linesOf(p.style)) && trim ? patternOf({ ...linesOf(p.style), trim }) : p.style;
    return `<button ${pressed(style === d.style)} data-act="ue-type" data-i="${i}">${uniformFlat({ ...d, style })}<span>${p.name}</span></button>`;
  }).join('')}</div>`;
}

function placeTab(l: UniformLines): string {
  const row = (label: string, key: string, items: readonly (readonly [string, string])[], cur: string) =>
    `<div class="ue-row" role="group" aria-label="${label}"><b>${label}</b><div>${items.map(([v, n]) => `<button ${pressed(cur === v)} data-act="ue-place" data-key="${key}" data-v="${v}">${n}</button>`).join('')}</div></div>`;
  return row('地の柄', 'stripe', STRIPE_NAMES, l.stripe) + PLACES.map(([k, label, items]) => row(label, k, items, l[k])).join('');
}

/** その色が、今の柄で使われているか */
function inUse(key: ColorKey, d: UniformDesign, l: UniformLines): boolean {
  if (key === 'accentLineColor') return hasLines(l) || !['NONE', 'SHADOW'].includes(l.stripe);
  if (key === 'trim') return usesTrim(l);
  if (key === 'socksLineColor') return sockUsesLine(d.socksType);
  return key !== 'socksTrimColor' || sockUsesTrim(d.socksType);
}

function sockTab(d: UniformDesign, l: UniformLines): string {
  return `<div class="ue-types">${SOCK_DESIGNS.map((s) => `<button ${pressed(s.type === d.socksType)} data-act="ue-sock" data-v="${s.type}">${sockFlat({ ...d, socksType: s.type })}<span>${s.name}</span></button>`).join('')}</div>
  <div class="ue-pal">${palette(d, l, SOCK_COLORS)}</div>`;
}

/** 色を決める所のボタンと、色の一覧 */
function palette(d: UniformDesign, l: UniformLines, parts: [ColorKey, string][]): string {
  const colorKey = nowKey();
  const colorOf = (k: ColorKey): string | undefined => (k === 'trim' ? l.trim : k === 'accentLineColor' ? d.accentLineColor ?? d.capColor : k === 'socksLineColor' ? d.socksLineColor ?? '#ffffff' : k === 'helmetColor' ? d.helmetColor ?? d.capColor : d[k]);
  const [, label] = parts.find(([k]) => k === colorKey)!;
  const cur = colorOf(colorKey);
  const used = inUse(colorKey, d, l);
  const why = colorKey === 'socksLineColor' ? '無地のほかのデザインを選ぶと使えます' : colorKey === 'socksTrimColor' ? '2本線・3本線・太線・横じまなどで使えます' : colorKey === 'trim' ? '2本・3本・太線を入れると使えます' : '線や縦じまを入れると使えます';
  return `<div class="ue-parts n${parts.length}">${parts.map(([k, n]) => {
    const c = colorOf(k);
    const on = inUse(k, d, l);
    return `<button ${pressed(k === colorKey)} data-act="ue-part" data-key="${k}"><i style="background:${on ? c ?? '#fff' : 'transparent'}"></i><span>${n}<small>${!on ? '使っていない' : c ? colorName(c) : 'なし'}</small></span></button>`;
  }).join('')}</div>
  <div class="ue-pal"><div class="ue-lb">${label}：${cur ? colorName(cur) : 'なし'}${TRIMS.includes(colorKey) && used ? `<div class="ue-in"><button ${pressed(!cur)} data-act="ue-color" data-v="">1色にする</button></div>` : ''}</div>
    ${used ? `<div class="ue-colors">${UNIFORM_COLORS.map((c) => `<button class="${cur === c.hex ? 'on' : ''}" aria-pressed="${cur === c.hex}" title="${c.name}" aria-label="${c.name}" style="background:${c.hex};color:${contrastText(c.hex)}" data-act="ue-color" data-v="${c.hex}">${cur === c.hex ? '✓' : ''}</button>`).join('')}<label class="ue-free">好きな色<input type="color" id="ue-free" value="${cur ?? '#ffffff'}"></label></div>` : `<p class="ue-no">${why}</p>`}</div>`;
}

/** 決めている途中のユニフォームと、変えたときに呼ぶ処理を渡す。3Dは、描いたあとの mountUniformStage で取り付ける */
export function uniformEditor(d: UniformDesign, onChange: (u: UniformDesign) => void): string {
  u = d;
  changed = onChange;
  const l = linesOf(d.style);
  const body = tab === 'TYPE' ? typeTab(d) : tab === 'PLACE' ? placeTab(l) : tab === 'SOCKS' ? sockTab(d, l) : palette(d, l, COLORS);
  return `<div class="board ue"><div class="bd-panel">
      <div class="tabset ue-tabs" role="tablist">${TABS.map(([k, n], i) => `<button role="tab" class="${k === tab ? 'on' : ''}" aria-selected="${k === tab}" data-act="ue-tab" data-v="${k}">${'①②③④'[i]} ${n}</button>`).join('')}</div>
      <div class="ue-body pane-scroll">${body}</div></div>
    <div class="ue-stage"><div class="ue-men">${MEN.map(([k, n]) => `<button ${pressed(k === man)} data-act="ue-man" data-v="${k}">${n}</button>`).join('')}</div>
      <div class="ue-view" id="ue-view"></div>
      <div class="ue-sides">${SIDES.map(([k, n]) => `<button data-act="ue-side" data-v="${k}">${n}</button>`).join('')}</div></div></div>`;
}

/** 画面を描いたあとに毎回呼ぶ。3Dの見本を付け直し、ユニフォームの画面でなくなったら片づける */
export function mountUniformStage(): void {
  const host = document.getElementById('ue-view');
  if (!host || !u) {
    stage?.dispose();
    stage = null;
    u = null;
    return;
  }
  try {
    stage ??= new UniformStage();
    stage.mount(host);
    stage.show(u, man);
    stage.look(tab === 'SOCKS' ? 'LEGS' : 'BODY');
    document.getElementById('ue-free')?.addEventListener('change', (e) => setColor((e.target as HTMLInputElement).value));
  } catch (e) {
    console.error(e);
    host.innerHTML = '<p class="ue-no">3Dの見本を出せませんでした</p>';
  }
}

function update(change: Partial<UniformDesign>): void {
  if (!u) return;
  const next = { ...u, ...change };
  changed({ ...next, numberColor: autoNumberColor(next) });
  requestRender();
}

function setColor(v: string): void {
  if (!u) return;
  const key = nowKey();
  if (key === 'trim') update({ style: patternOf({ ...linesOf(u.style), trim: v || undefined }) });
  // 上着とパンツは同じ色（高校野球の規則）。帽子は、つばも同じ色にする
  else if (key === 'shirtColor') update({ shirtColor: v, pantsColor: v });
  else if (key === 'capColor') update({ capColor: v, capBrimColor: v });
  else update({ [key]: v || undefined });
}

registerActions({
  'ue-tab': (el) => { tab = el.dataset.v as Tab; requestRender(); },
  'ue-part': (el) => {
    if (tab === 'SOCKS') sockKey = el.dataset.key as ColorKey;
    else colorKey = el.dataset.key as ColorKey;
    requestRender();
  },
  'ue-man': (el) => { man = el.dataset.v as StageMan; requestRender(); },
  'ue-side': (el) => stage?.turn(el.dataset.v as StageSide),
  'ue-type': (el) => {
    if (!u) return;
    const l = linesOf(LINE_PRESETS[Number(el.dataset.i)].style);
    const { trim } = linesOf(u.style);
    update({ style: patternOf(usesTrim(l) && trim ? { ...l, trim } : l) });
  },
  'ue-place': (el) => {
    if (!u) return;
    const l = { ...linesOf(u.style), [el.dataset.key!]: el.dataset.v } as UniformLines;
    if (!usesTrim(l)) delete l.trim;
    update({ style: patternOf(l) });
  },
  'ue-sock': (el) => update({ socksType: el.dataset.v as UniformDesign['socksType'] }),
  'ue-color': (el) => setColor(el.dataset.v!),
});
