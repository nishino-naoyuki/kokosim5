import { expect, it } from 'vitest';
import { ABILITY_KEYS, ABILITY_LABELS } from '../src/core/types';
import { abilityName, wide3 } from '../src/ui/format';

it('能力の呼び名は、一覧ではどれも3文字ぶんの幅にそろう（加速は画面に出さない）', () => {
  for (const k of ABILITY_KEYS.filter((x) => x !== 'accel')) expect([...abilityName(k)], ABILITY_LABELS[k]).toHaveLength(3);
  expect(abilityName('speed')).toBe('走　力');
  expect(wide3('球速')).toBe('球　速');
});
