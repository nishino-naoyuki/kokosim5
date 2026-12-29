import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { battingFormOf, NORMAL_BATTING_FORMS, SPECIAL_BATTING_FORMS } from '../src/core/battingForm';
import { naturalPitchingForm, PITCHING_FORM_SHARE } from '../src/core/pitchingForm';
import { findSchool, allSchools } from '../src/core/schools';
import { createNewGame, loadSave, setGame, type GameState } from '../src/game/state';
import { sampleBattingEdit, setBattingEdits } from '../src/render/battingFormEdit';
import { battingFrames } from '../src/render/battingMotion';
import { setFormEdits, type FormEdits } from '../src/render/pitchFormEdit';
import { samplePitchEdit, samplePitcherPose } from '../src/render/pitcherMotion';
import {
  battingChoice, battingChoices, battingEditsOf, currentBattingForm, ownBatting, ownPitching, pitchingChoice, pitchingEditsOf,
  pitchingFormOf, setPlayerForm,
} from '../src/render/playerForms';

const SAVE_KEY = 'kokosim5.save.v1';
const store = new Map<string, string>();
// 基準のフォームが保存されていても、直しの無い状態から確かめる
beforeEach(() => {
  setFormEdits({});
  setBattingEdits({});
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => {
  setGame(null);
  vi.unstubAllGlobals();
});

const newGame = (): GameState => createNewGame(findSchool(allSchools()[0].id)!, '監督', 'forms-test');
const seedOf = (want: (f: string) => boolean): string => {
  for (let i = 0; ; i++) if (want(battingFormOf(`s${i}`))) return `s${i}`;
};
const PITCH: FormEdits = { SIDEARM: [{ t: 0.24, joints: { ballElbow: [30] } }] };

describe('選手ごとのフォームの保存', () => {
  it('保存して読み込んでも、変えた選手だけに残る', () => {
    const s = newGame();
    const pitcher = s.roster.find((p) => p.position === 'P')!;
    const fielder = s.roster.find((p) => p.position !== 'P')!;
    setPlayerForm(pitcher, 'pitching', pitchingChoice(pitcher, 'SIDEARM', PITCH));
    const form = battingChoices().find((f) => f !== battingFormOf(fielder.faceSeed))!;
    setPlayerForm(fielder, 'batting', battingChoice(fielder, form, { [form]: [{ t: 28, joints: { waist: [0, -5, 0, 0] } }] }));
    setGame(s);

    const back = loadSave()!;
    const p = back.roster.find((x) => x.id === pitcher.id)!;
    const f = back.roster.find((x) => x.id === fielder.id)!;
    expect(ownPitching(p)).toEqual({ form: 'SIDEARM', frames: PITCH.SIDEARM });
    expect(pitchingEditsOf(p).SIDEARM).toEqual(PITCH.SIDEARM);
    expect(currentBattingForm(f)).toBe(form);
    expect(battingEditsOf(f)[form]).toEqual([{ t: 28, joints: { waist: [0, -5, 0, 0] } }]);
    expect(back.roster.filter((x) => x.forms).map((x) => x.id).sort()).toEqual([pitcher.id, fielder.id].sort());
  });

  it('フォームを持たない前のセーブも開け、生まれつきのフォームになる', () => {
    setGame(newGame());
    expect(store.get(SAVE_KEY)).not.toContain('"forms"');
    const p = loadSave()!.roster[0];
    expect(p.forms).toBeUndefined();
    expect(ownPitching(p)).toBeUndefined();
    expect(ownBatting(p)).toBeUndefined();
    expect(pitchingFormOf(p)).toBe(naturalPitchingForm(p.faceSeed));
    expect(currentBattingForm(p)).toBe(battingFormOf(p.faceSeed));
  });

  it('壊れた値が入っていても、使える所だけ使う', () => {
    const p = { faceSeed: 's1', forms: { pitching: { form: 'NOPE', edits: { OVERHAND_HIGH: [{ t: 9, joints: {} }] } }, batting: { form: 'NOPE', edits: null as never } } };
    expect(ownPitching(p)).toEqual({ form: naturalPitchingForm('s1'), frames: undefined });
    expect(currentBattingForm(p)).toBe(battingFormOf('s1'));
  });

  it('元の形へ戻すと、保存する物も無くなる', () => {
    const p: Parameters<typeof setPlayerForm>[0] = { faceSeed: 's1' };
    setPlayerForm(p, 'pitching', pitchingChoice(p, 'SUBMARINE', {}));
    expect(pitchingFormOf(p)).toBe('SUBMARINE');
    setPlayerForm(p, 'pitching', pitchingChoice(p, naturalPitchingForm('s1'), {}));
    expect(p).toEqual({ faceSeed: 's1' });
  });
});

describe('生まれつきの投球フォーム', () => {
  it('決めた割合で、いろいろな型に分かれる', () => {
    const n = 20000;
    const count = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const f = naturalPitchingForm(`${i.toString(16)}-seed`);
      count.set(f, (count.get(f) ?? 0) + 1);
    }
    for (const [form, percent] of PITCHING_FORM_SHARE) expect(Math.abs(((count.get(form) ?? 0) / n) * 100 - percent)).toBeLessThan(1);
  });
});

describe('選手ごとのフォームの反映', () => {
  it('変えた選手だけが変わり、同じ型のほかの選手は変わらない', () => {
    const p = { faceSeed: 's1', forms: { pitching: pitchingChoice({ faceSeed: 's1' }, 'SIDEARM', PITCH) } };
    const own = ownPitching(p)!;
    const pose = samplePitcherPose('SIDEARM', 0.24, {}, samplePitchEdit('SIDEARM', 0.24, own.frames));
    const plain = samplePitcherPose('SIDEARM', 0.24);
    expect(((plain.ballElbow - pose.ballElbow) * 180) / Math.PI).toBeCloseTo(30, 5);

    const before = battingFrames('STANDARD')[28].joints.pelvis[1];
    const frames = [{ t: 28, joints: { waist: [0, -5, 0, 0] } }];
    expect(battingFrames('STANDARD', frames)[28].joints.pelvis[1] - before).toBeCloseTo(-0.05, 3);
    expect(battingFrames('STANDARD')[28].joints.pelvis[1]).toBe(before);
  });

  it('型ごとの直しは、変えていない選手には効き、元の形にした選手には効かない', () => {
    const form = NORMAL_BATTING_FORMS[0];
    setBattingEdits({ [form]: [{ t: 28, joints: { waist: [0, -5, 0, 0] } }] });
    const p = { faceSeed: seedOf((f) => f === form) };
    expect(battingChoice(p, form, battingEditsOf(p))).toBeUndefined();
    const reset = { ...p, forms: { batting: battingChoice(p, form, {}) } };
    const own = ownBatting(reset)!;
    expect(sampleBattingEdit(form, 28)).not.toBeNull();
    expect(own.frames).toBeDefined();
    expect(sampleBattingEdit(form, 28, own.frames)).toBeNull();
  });

  it('特殊な打撃の型も、どの選手でも選べて、選んだとおりに残る', () => {
    expect(battingChoices()).toEqual([...NORMAL_BATTING_FORMS, ...SPECIAL_BATTING_FORMS]);
    const p = { faceSeed: seedOf((f) => f === 'STANDARD') };
    expect(ownBatting({ ...p, forms: { batting: battingChoice(p, 'FLAMINGO', {}) } })?.form).toBe('FLAMINGO');
  });
});
