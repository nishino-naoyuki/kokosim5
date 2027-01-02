/**
 * 捕手の配球。どの球種を、どこへ要求するかを決める。
 *
 * リードのいい捕手は、その投手のいい球（キレ・制球・その日の出来）を多く使い、前の球との緩急をつけ、打者の苦手な所へ構える。
 * リードの悪い捕手は、同じ球を続けたり、真ん中寄りに構えたりする。
 * 変わるのは要求する球とコースだけで、投げた球が打たれるかどうかは、いつもどおり投手・打者・球の動きから決まる。
 */
import { pitchingFormOf } from './pitchingForm';
import { pitchSkill, pitchTypesOf } from './pitchTypes';
import { clamp, Rng } from './rng';
import { hasTrait } from './traits';
import type { Player } from './types';

/** ふつうの捕手のリード。ここを境に、要求の良し悪しが分かれる */
export const USUAL_LEAD = 55;
/** 捕手でない選手が受けるときの、リードが分からない場合の値 */
const NO_LEAD = 25;
export const leadOf = (catcher: Pick<Player, 'abilities'> | null | undefined): number => catcher?.abilities.lead ?? NO_LEAD;

/** 直球との球速の差の目安（km/h）。緩急の計算に使う */
const SLOWER: Record<string, number> = { ストレート: 0, スライダー: 11, カーブ: 25, フォーク: 11, チェンジアップ: 18, シンカー: 8 };

/** その日の球種ごとの出来。キレに足す値で、平均は0 */
const FORM_SD = 3.5;
const forms = new Map<string, number>();
export function formToday(matchId: string, pitcherId: string, type: string): number {
  const key = `${matchId}/${pitcherId}/${type}`;
  let v = forms.get(key);
  if (v === undefined) {
    if (forms.size > 2000) forms.clear();
    forms.set(key, (v = clamp(new Rng(`form-today/${key}`).normal(0, FORM_SD), -2 * FORM_SD, 2 * FORM_SD)));
  }
  return v;
}

export interface CallScene {
  balls: number;
  strikes: number;
  /** 1つ前の球の球種（打者が替わったら無い） */
  prevType?: string | null;
  /** その日の出来（球種ごと） */
  form?: (type: string) => number;
  batter?: Pick<Player, 'abilities' | 'traits'>;
}

/** リードが、投手のいい球を選ぶ強さ */
const KNOWS = 0.0022;
/** 1つの球種を要求する割合（合計が1になる） */
export function callWeights(pitcher: Player, lead: number, at: CallScene): [type: string, weight: number][] {
  const types = pitchTypesOf(pitcher);
  if (types.length < 2) return [[types[0], 1]];
  const two = at.strikes === 2;
  const skills = types.map((t) => {
    const s = pitchSkill(pitcher, t);
    return { control: s.control, sharp: s.sharp + (at.form?.(t) ?? 0) };
  });
  const mean = (k: 'control' | 'sharp') => skills.reduce((n, s) => n + s[k], 0) / skills.length;
  const [midC, midS] = [mean('control'), mean('sharp')];
  const know = Math.max(0, lead - 10) * KNOWS;
  // 打者を見る力。ふつうの先発の捕手で0
  const read = (lead - USUAL_LEAD) / 45;
  const behind = at.balls >= 2 && at.balls > at.strikes;
  const list = types.map((t, i): [string, number] => {
    // 追い込んだら決め球が増える
    const usual = two ? (i === types.length - 1 ? 0.65 : i === 0 ? 0.35 : 0.12) : 1;
    // ボールが先行したら、制球のいい球を選ぶ
    const good = at.balls === 3 || behind ? (skills[i].control - midC) * 0.8 + (skills[i].sharp - midS) * 0.3 : (skills[i].sharp - midS) * 0.8 + (skills[i].control - midC) * 0.35;
    let x = know * good;
    if (at.prevType) {
      const apart = clamp(Math.abs(SLOWER[t] - SLOWER[at.prevType] || 0) / 18, 0, 1);
      // 緩急をつける。リードの悪い捕手は、同じ球を続けてしまう
      x += read * (apart - 0.4) * 0.9 - (t === at.prevType ? read * 0.7 : 0);
    }
    if (at.batter && i > 0) x += read * clamp((52 - at.batter.abilities.eye * 0.6 - at.batter.abilities.contact * 0.4) / 40, -0.5, 0.5) * (two ? 1 : 0.5);
    return [t, usual * Math.exp(x)];
  });
  const sum = list.reduce((n, [, w]) => n + w, 0);
  return list.map(([t, w]) => [t, w / sum]);
}

export const callPitch = (pitcher: Player, lead: number, at: CallScene, rng: Rng): string => rng.weighted(callWeights(pitcher, lead, at));

/** 構える所の見方。x は外角を正とした左右（m）、z は高さ（m） */
export interface Mitt { x: number; z: number }
export interface AimScene {
  type: string;
  balls: number;
  strikes: number;
  batter: Pick<Player, 'abilities' | 'traits'>;
  /** 一塁に走者がいて、2死ではない（ゴロを打たせたい） */
  wantsGrounder: boolean;
}
const MID_Z = 0.75;
/** ミットを構える所を、捕手の読みで直す。rand は一様乱数 */
export function placeMitt(mitt: Mitt, lead: number, at: AimScene, rand: () => number): Mitt {
  const read = (lead - USUAL_LEAD) / 45;
  let { x, z } = mitt;
  const [luck, notice] = [rand(), rand()];
  if (read < 0) {
    // 甘い所へ構えてしまう
    if (luck < -read * 0.32) return { x: x * 0.35, z: MID_Z + (z - MID_Z) * 0.35 };
    return { x, z };
  }
  // ストライクを取りにいく場面のほかは、真ん中を避けて構える
  if (at.strikes === 2 || at.balls <= 1) x += Math.sign(x || 1) * read * 0.012;
  const { eye } = at.batter.abilities;
  if (at.strikes === 2 && at.type !== 'ストレート') z -= read * clamp((58 - eye) * 0.0022, -0.03, 0.07);
  if (at.wantsGrounder && at.balls < 3) z -= read * 0.035;
  // 打者の得意な所を見抜けば、そこから外す
  if (notice < 0.25 + read * 0.6) {
    if (hasTrait(at.batter, 'HIGH_BALL') && z > MID_Z) z = 2 * MID_Z - z - 0.02;
    else if (hasTrait(at.batter, 'LOW_BALL') && z < 0.64 && at.strikes < 2) z += 0.16;
    if (hasTrait(at.batter, 'OPPO') && x > 0) x = -x;
    else if (hasTrait(at.batter, 'PULL') && x < 0) x = -x;
  }
  return { x, z };
}

type Mix = { control: number; breaking: number };
/** 部員は同じ選手のまま伸びたりフォームを変えたりするので、もとの値が変わったら計算し直す */
const mixes = new WeakMap<Player, { from: readonly unknown[]; by: Map<number, Mix> }>();
/**
 * 簡易計算（matchSim.ts）で使う、1試合をならした制球とキレ。要求する割合で、球種ごとの力を平均する。
 * 能力の「コントロール」「変化球」の代わりに使う
 */
export function mixOf(pitcher: Player, lead: number): Mix {
  const step = Math.round(lead / 5) * 5;
  const from = [pitcher.abilities.control, pitcher.abilities.breaking, pitcher.polish, pitcher.learned, pitchingFormOf(pitcher)];
  let known = mixes.get(pitcher);
  if (!known || known.from.some((x, i) => x !== from[i])) mixes.set(pitcher, (known = { from, by: new Map() }));
  let v = known.by.get(step);
  if (!v) {
    v = { control: 0, breaking: 0 };
    for (const [strikes, share] of [[0, 0.7], [2, 0.3]] as const) {
      for (const [t, w] of callWeights(pitcher, step, { balls: 1, strikes })) {
        const s = pitchSkill(pitcher, t);
        v.control += s.control * w * share;
        v.breaking += s.sharp * w * share;
      }
    }
    known.by.set(step, v);
  }
  return v;
}
