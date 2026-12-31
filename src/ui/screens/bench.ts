import '../bench.css';
import { BENCH_SIZE } from '../../core/bench';
import type { Player, Position } from '../../core/types';
import { benchDue, benchOf, canEditBench, decideBench, suggestBench } from '../../game/bench';
import { ownTired, staminaLeft } from '../../game/mound';
import { ownStatRows } from '../../game/playerStats';
import { currentCup } from '../../game/qualifier';
import { game, touch } from '../../game/state';
import { playNumbers } from '../ceremonyFlow';
import { condIcon } from '../condIcon';
import { closeModal, go, openModal, registerActions, requestRender, shell, toast } from '../core';
import { faceImg } from '../faceImg';
import { esc, POS_JA } from '../format';
import { tone } from '../lineupBoard';
import { playerPanel } from '../playerPanel';

// ベンチ入りの20人と背番号を決める画面。左が1〜20番、中央がベンチ外、右が選んだ選手

/** 決めている途中の背番号（選手→番号）。画面を開くたびに作り直す */
let draft: Record<string, number> | null = null;
let picked: string | null = null;

const POS_OF_NUMBER: Position[] = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];

export function openBench(): void {
  const s = game();
  if (!currentCup(s)?.next) return toast('公式戦がある大会に出ているときに決められます');
  const now = benchOf(s);
  draft = now ? Object.fromEntries(now.map((id) => [id, s.jersey[id]])) : suggestBench(s);
  picked = null;
  go('bench');
}

function card(p: Player): string {
  return `${faceImg(p, { size: 30, uniform: game().school.uniform })}<span class="bn-name"><b>${esc(p.name.family)}</b><small>${POS_JA[p.position]}<span class="${p.grade === 3 ? 'g3' : ''}">${p.grade}年</span>${p.injury ? `<i class="bn-hurt">${p.injury.kind === 'COLD' ? '風邪' : p.injury.kind === 'STUDY' ? '補習' : 'けが'}</i>` : condIcon(p.condition)}</small></span>`;
}

export function renderBench(): string {
  const s = game();
  const cup = currentCup(s);
  if (!cup?.next) return shell('order', null, '<div class="bn-none">今は、公式戦がある大会に出ていません。</div>');
  draft ??= benchOf(s) ? Object.fromEntries(benchOf(s)!.map((id) => [id, s.jersey[id]])) : suggestBench(s);
  const numbers = draft;
  const byNumber = new Map(s.roster.flatMap((p) => (numbers[p.id] ? [[numbers[p.id], p] as const] : [])));
  const outs = s.roster.filter((p) => !numbers[p.id]).sort((a, b) => b.grade - a.grade);
  const man = s.roster.find((p) => p.id === picked);
  const editable = canEditBench(s);
  const slots = Array.from({ length: BENCH_SIZE }, (_, i) => {
    const p = byNumber.get(i + 1);
    return `<button class="bn-slot ${p ? tone(p) : ''} ${p && p.id === picked ? 'on' : ''}" data-act="bench-slot" data-n="${i + 1}"><strong>${i + 1}<small>${i < 9 ? POS_JA[POS_OF_NUMBER[i]] : ''}</small></strong>${p ? card(p) : '<span class="bn-name">（空き）</span>'}</button>`;
  }).join('');
  const first = benchDue(s);
  const d = cup.next.date;
  return shell('order', null, `<div class="board bn-board">
    <div class="bd-panel"><div class="bd-head">${esc(cup.title)} ベンチ入り${BENCH_SIZE}人　${first ? '初戦' : '次戦'} ${d.month}/${d.day}</div><div class="bn-grid"><div class="bn-cells">${slots}</div></div></div>
    <div class="bd-panel"><div class="bd-head">ベンチ外 ${outs.length}人</div><div class="bn-outs pane-scroll">${outs.map((p) => `<button class="bn-slot ${tone(p)} ${p.id === picked ? 'on' : ''}" data-act="bench-out" data-id="${p.id}">${card(p)}</button>`).join('') || '<p>全員がベンチに入れます。</p>'}</div></div>
    <div class="bd-panel"><div class="bd-head">選手の能力</div>
      <div class="bd-info pane-scroll">${man
    ? playerPanel({ player: man, tag: numbers[man.id] ? `#${numbers[man.id]}` : 'ベンチ外', pos: man.position, uniform: s.school.uniform, stats: ownStatRows(s, man.id), stamina: man.position === 'P' ? staminaLeft(ownTired(s), man) : undefined })
    : `<p class="bn-help">${editable ? '選手を押してから、入れ替える相手を押してください。<br>番号どうしは背番号の交換、ベンチ外の選手とは入れ替えになります。' : '大会が始まったあとは、ベンチ入りの選手がけがをしたときだけ入れ替えられます。'}</p>`}</div>
      <div class="bn-foot">${editable ? `<button class="btn" data-act="bench-auto">おまかせ</button><button class="btn gold" data-act="bench-ask">${first ? '決定 ▶' : '変更を決定'}</button>` : '<button class="btn" data-act="go" data-to="order">← オーダーに戻る</button>'}</div>
    </div></div>`);
}

function press(id: string | null, number: number | null): void {
  const s = game();
  if (!draft) return;
  if (!picked || !canEditBench(s)) {
    picked = id === picked ? null : id;
    return requestRender();
  }
  const mine = draft[picked];
  if (id === picked) picked = null;
  else if (!mine && !number) picked = id; // ベンチ外どうし：見る相手を替える
  else {
    // 番号を取り替える。片方がベンチ外なら、その選手と入れ替わる
    const next = number ?? (id ? draft[id] : 0);
    delete draft[picked];
    if (id) delete draft[id];
    if (next) draft[picked] = next;
    if (mine && id) draft[id] = mine;
    picked = null;
  }
  requestRender();
}

registerActions({
  'bench-open': () => openBench(),
  'bench-slot': (el) => {
    const n = Number(el.dataset.n);
    press(Object.keys(draft ?? {}).find((id) => draft![id] === n) ?? null, n);
  },
  'bench-out': (el) => press(el.dataset.id!, null),
  'bench-auto': () => {
    draft = suggestBench(game());
    picked = null;
    requestRender();
    toast(`おすすめの${Math.min(BENCH_SIZE, game().roster.length)}人と背番号にしました`);
  },
  'bench-ask': () => {
    const s = game();
    const count = Object.keys(draft!).length;
    const need = Math.min(BENCH_SIZE, s.roster.length);
    if (count !== need) return toast(`あと${need - count}人を選んでください`);
    const summer = benchDue(s)?.kind === 'SUMMER';
    const left = s.roster.filter((p) => p.grade === 3 && !draft![p.id]);
    const hurt = s.roster.filter((p) => p.injury && draft![p.id]);
    openModal(`<div class="modal-back" data-act="close-modal-bg"><div class="bn-ask">
      <h2>この${need}人で決めますか？</h2>
      ${left.length ? `<p>ベンチに入れない3年生：<b>${left.map((p) => `${esc(p.name.family)} ${esc(p.name.given)}`).join('、')}</b></p>` : s.roster.some((p) => p.grade === 3) ? '<p>3年生は、全員がベンチに入ります。</p>' : ''}
      ${hurt.length ? `<p class="warn">けがや風邪で休んでいる選手：${hurt.map((p) => esc(p.name.family)).join('、')}</p>` : ''}
      <p>公式戦に出られるのは、この${need}人だけです。${summer ? '夏の背番号を受け取った選手は、調子が最高になり、度胸も上がります。' : ''}</p>
      <div><button class="btn" data-act="close-modal">選び直す</button><button class="btn gold" data-act="bench-decide">${summer ? '背番号を渡す ▶' : '決定 ▶'}</button></div>
    </div></div>`);
  },
  'bench-decide': () => {
    const s = game();
    const summer = benchDue(s)?.kind === 'SUMMER';
    if (!decideBench(s, draft!)) return toast('決められませんでした。人数と背番号を確かめてください');
    touch();
    closeModal();
    draft = null;
    picked = null;
    const done = () => {
      go('order');
      toast('ベンチ入りが決まりました。オーダーを組みましょう');
    };
    if (summer) playNumbers(done);
    else done();
  },
});
