/**
 * 選手のフォームを見る画面と、そこから開く変更の画面。
 * 選手一覧 →「フォーム」→ 表示画面 →「変更」→ 編集 →「保存」→ 表示画面 → 選手一覧
 */
import type { BattingFormId } from '../core/battingForm';
import { BATTING_FORM_NAMES, isSpecialBattingForm } from '../core/battingForm';
import { changesThrow, FORM_CHANGE_COST, formEffectLines, naturalPitchingForm, payFormChange } from '../core/pitchingForm';
import type { FormChoice, Player, PlayerForms } from '../core/types';
import { battingFormSpec } from '../dev/battingFormEditor';
import { createFormStage, startFormEditor, type FormEditorHandle, type FormEditorSpec, type Hands } from '../dev/formEditor';
import { addZoomButtons } from '../dev/formOrbit';
import { pitchFormSpec } from '../dev/pitchFormEditor';
import { game, touch } from '../game/state';
import type { PitchingFormType } from '../render/matchPlayers';
import {
  battingChoice, battingChoices, battingEditsOf, currentBattingForm, PITCHING_FORM_NAMES, pitchingChoice, pitchingEditsOf, pitchingFormOf, setPlayerForm,
} from '../render/playerForms';
import { playerStyle } from '../render/uniformStyle';
import { requestRender, toast } from './core';
import { faceImg } from './faceImg';
import { POS_LONG } from './format';
import './formScreen.css';
import { fullName } from './lineupBoard';

type Kind = keyof PlayerForms;

const PITCHING_NOTES: Record<PitchingFormType, string> = {
  OVERHAND_HIGH: 'ひざを胸の近くまで上げ、背中を丸めてためる。腕は上から振る。',
  OVERHAND_LOW: 'すり足に近い、小さな足上げ。腕は上から振る。',
  THREE_QUARTERS: 'ひざを腰の高さまで上げる。腕は斜め上から振る。',
  SIDEARM: '上体を立てたまま、腕を肩の高さで横から振る。',
  SUBMARINE: '腰から深く折れ、地面の近くから投げる。',
};
const BATTING_NOTES: Partial<Record<BattingFormId, string>> = {
  STANDARD: '前足を軽く上げて踏み出す。', HIGH_LEG: 'ひざを腰の高さまで上げ、軸足にためる。', TOE_TAP: '広く構え、つま先だけを着き直す。',
  SLIDE_STEP: 'バットを寝かせ、前足を低く滑らせる。', OPEN: '前足を開いて構え、踏み込みながら閉じる。',
};
/** 投げ方を変える前の確認 */
const COST_NOTE = `投げ方が変わるので、能力の「投球フォーム」が${FORM_CHANGE_COST}下がります（練習で取り戻せます）。`;
/** 型ごとの、能力の補正 */
const effectList = (form: PitchingFormType): string => {
  const lines = formEffectLines(form);
  return `<ul class="fs-effect">${(lines.length ? lines : ['補正なし（ほかの投げ方の基準）']).map((t) => `<li>${t}</li>`).join('')}</ul>`;
};
const KIND_NAME: Record<Kind, string> = { pitching: '投球', batting: '打撃' };
/** 1回の動きが終わってから、次を始めるまで */
const REST_MS = 700;

let close: (() => void) | null = null;

/** 投手は投球と打撃、野手は打撃 */
const kindsOf = (p: Player): Kind[] => (p.position === 'P' ? ['pitching', 'batting'] : ['batting']);
const handsOf = (p: Player, kind: Kind): Hands => ((kind === 'pitching' ? p.throws : p.bats) === 'L' ? 'L' : 'R');

export function openFormScreen(playerId: string): void {
  const s = game();
  const p = s.roster.find((x) => x.id === playerId);
  if (!p || close) return;
  const root = document.createElement('div');
  root.className = 'form-screen';
  document.getElementById('viewport-stage')!.append(root);

  const style = () => ({ ...playerStyle(s.school.uniform), jerseyNumber: s.jersey[p.id] ?? 99, face: p });
  const hash = location.hash;
  let kind = kindsOf(p)[0];
  let hands = handsOf(p, kind);
  let editor: FormEditorHandle | null = null;
  let stopView: (() => void) | null = null;

  const pitchSpec = () => pitchFormSpec({ style: style(), edits: pitchingEditsOf(p) });
  const batSpec = () => battingFormSpec({ style: style(), edits: battingEditsOf(p), forms: battingChoices() });

  /** 画面の中に出す確認。ボタンは [文字, 押したときの処理] */
  function ask(text: string, buttons: [string, () => void][], more = ''): void {
    root.querySelector('.fs-ask')?.remove();
    const box = document.createElement('div');
    box.className = 'fs-ask';
    box.setAttribute('role', 'alertdialog');
    box.innerHTML = `<div><p></p>${more}<div class="bar"></div></div>`;
    box.querySelector('p')!.textContent = text;
    buttons.forEach(([label, fn], i) => {
      const b = document.createElement('button');
      b.className = i ? '' : 'main';
      b.textContent = label;
      b.onclick = () => { box.remove(); fn(); };
      box.querySelector('.bar')!.append(b);
    });
    root.append(box);
    box.querySelector('button')!.focus();
  }

  // ---- 表示画面 ----
  function showView(): void {
    const custom = Boolean(p!.forms?.[kind]);
    const batForm = currentBattingForm(p!);
    const pitForm = pitchingFormOf(p!);
    const name = kind === 'pitching' ? PITCHING_FORM_NAMES[pitForm] : BATTING_FORM_NAMES[batForm];
    const note = kind === 'pitching' ? PITCHING_NOTES[pitForm] : BATTING_NOTES[batForm] ?? '構えと足上げが独特な、特殊フォーム。生まれつきの選手は、めったにいない。';
    const special = kind === 'batting' && isSpecialBattingForm(batForm);
    const both = kind === 'batting' && p!.bats === 'S';
    root.innerHTML = `
      <header>
        <button data-fs="close">◀ 戻る</button>
        <h1>${fullName(p!)}のフォーム</h1>
      </header>
      <main class="fs-main">
        <div id="view"></div>
        <section class="fs-info">
          <div class="fs-who">${faceImg(p!, { size: 44, uniform: s.school.uniform })}<div><b>${fullName(p!)}</b><span>${p!.grade}年 #${s.jersey[p!.id] ?? 99}・${POS_LONG[p!.position]}</span></div></div>
          ${kindsOf(p!).length > 1 ? `<div class="tabset" role="tablist">${kindsOf(p!).map((k) => `<button role="tab" class="${k === kind ? 'on' : ''}" aria-selected="${k === kind}" data-kind="${k}">${KIND_NAME[k]}</button>`).join('')}</div>` : ''}
          <div class="fs-form"><small>${KIND_NAME[kind]}フォーム</small><b class="${special ? 'special' : ''}">${name}</b><span class="fs-mark ${custom ? 'on' : ''}">${custom ? '変更済み' : '変更なし'}</span>${kind === 'pitching' ? effectList(pitForm) : ''}<p>${note}</p></div>
          <div class="fs-row"><label>向き <select data-fs="view"></select></label>
            <label>速さ <select data-fs="speed"><option value="1">実際</option><option value="0.5" selected>2分の1</option><option value="0.25">4分の1</option></select></label></div>
          ${both ? `<label class="fs-both">両打ち <select data-fs="hands"><option value="R">右打席</option><option value="L">左打席</option></select></label>` : ''}
          <div class="fs-btns">${custom ? '<button data-fs="reset">元に戻す</button>' : ''}<button class="main" data-fs="edit">変更</button></div>
        </section>
      </main>`;
    stopView = kind === 'pitching' ? play(pitchSpec(), pitForm) : play(batSpec(), batForm);
    root.querySelectorAll<HTMLElement>('[data-kind]').forEach((b) => {
      b.onclick = () => {
        kind = b.dataset.kind as Kind;
        hands = handsOf(p!, kind);
        reopen();
      };
    });
    const on = (key: string, fn: () => void) => { const b = root.querySelector<HTMLElement>(`[data-fs=${key}]`); if (b) b.onclick = fn; };
    on('close', end);
    on('edit', showEditor);
    const costly = kind === 'pitching' && changesThrow(pitForm, naturalPitchingForm(p!.faceSeed));
    on('reset', () => ask(`${KIND_NAME[kind]}フォームを、変更する前の形に戻しますか？${costly ? COST_NOTE : ''}`, [
      ['元に戻す', () => { if (costly) payFormChange(p!); setPlayerForm(p!, kind, undefined); touch(); reopen(); toast('フォームを元に戻しました'); }],
      ['やめる', () => undefined],
    ]));
  }
  function reopen(): void {
    stopView?.();
    stopView = null;
    editor?.dispose();
    editor = null;
    showView();
  }

  /** 3D の選手を、くり返し動かす */
  function play<F extends string, J extends string>(spec: FormEditorSpec<F, J>, form: F): () => void {
    const stage = createFormStage(spec, root.querySelector<HTMLElement>('#view')!);
    addZoomButtons(root.querySelector<HTMLElement>('#view')!, stage.orbit);
    const views = root.querySelector<HTMLSelectElement>('[data-fs=view]')!;
    const speed = root.querySelector<HTMLSelectElement>('[data-fs=speed]')!;
    const side = root.querySelector<HTMLSelectElement>('[data-fs=hands]');
    spec.views.forEach(([label], i) => views.add(new Option(label, String(i))));
    const look = () => stage.setView(Number(views.value), hands);
    spec.setForm(form);
    spec.setHands(hands);
    look();
    views.onchange = look;
    if (side) {
      side.value = hands;
      side.onchange = () => { hands = side.value as Hands; spec.setHands(hands); look(); };
    }
    let ms = 0;
    let last = performance.now();
    let id = 0;
    const loop = (now: number) => {
      ms += Math.min(100, now - last) * Number(speed.value);
      last = now;
      if (ms > spec.totalMs + REST_MS * Number(speed.value)) ms = 0;
      spec.setPhase(spec.fromMs(Math.min(ms, spec.totalMs)));
      stage.orbit.follow(spec.thumbCenter(form, hands, spec.fromMs(Math.min(ms, spec.totalMs))));
      stage.placeCamera();
      stage.render();
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(id); stage.dispose(); };
  }

  // ---- 変更の画面 ----
  function showEditor(): void {
    stopView?.();
    stopView = null;
    const common = {
      host: root, who: `${p!.name.family} ${p!.name.given} ${KIND_NAME[kind]}`, hands, bothHands: kind === 'batting' && p!.bats === 'S', onBack: leaveEditor, notify: toast,
    };
    const saved = () => {
      touch();
      reopen();
      toast('フォームを保存しました。練習と試合に反映されます');
    };
    /** 投げ方が変わるときは、確認してから保存する */
    const savePitching = (form: PitchingFormType, next: FormChoice | undefined): boolean => {
      const costly = changesThrow(pitchingFormOf(p!), form);
      const keep = () => { if (costly) payFormChange(p!); setPlayerForm(p!, 'pitching', next); saved(); };
      if (!costly) keep();
      else ask(`${PITCHING_FORM_NAMES[form]}に変えますか？${COST_NOTE}`, [['変える', keep], ['編集を続ける', () => undefined]], effectList(form));
      return !costly;
    };
    editor = kind === 'pitching'
      ? startFormEditor(pitchSpec(), { ...common, form: pitchingFormOf(p!), onSave: (f, e) => savePitching(f, pitchingChoice(p!, f, e)) })
      : startFormEditor(batSpec(), { ...common, form: currentBattingForm(p!), onSave: (f, e) => { setPlayerForm(p!, 'batting', battingChoice(p!, f, e)); saved(); return true; } });
  }
  function leaveEditor(): void {
    if (!editor?.isDirty()) reopen();
    else ask('変更を保存していません。', [['保存して戻る', () => editor?.save()], ['保存しないで戻る', reopen], ['編集を続ける', () => undefined]]);
  }

  function onHash(): void {
    if (location.hash === hash) return;
    // 端末の「戻る」で、直しかけのフォームを黙って捨てない
    if (editor?.isDirty()) {
      location.hash = hash;
      leaveEditor();
    } else end();
  }
  function end(): void {
    window.removeEventListener('hashchange', onHash);
    stopView?.();
    editor?.dispose();
    root.remove();
    close = null;
    // 投げ方を変えると能力と球速も変わるので、後ろの画面を描き直す。画面を移るときは、移った先で描かれる
    if (location.hash === hash) requestRender();
  }
  close = end;
  window.addEventListener('hashchange', onHash);
  showView();
}
