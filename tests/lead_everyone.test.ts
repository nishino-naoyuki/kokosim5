import { expect, it } from 'vitest';
import { effectText, FACILITY_ITEMS, growthPreview } from '../src/core/facilities';
import { applyDailyGrowth, type GrowthContext } from '../src/core/growth';
import { createOpponentRoster } from '../src/core/opponents';
import { givePotential, OTHER_LEAD_MAX } from '../src/core/potential';
import { schoolsOf } from '../src/core/schools';
import { createNewGame } from '../src/game/state';
import { upgradePlayers } from '../src/game/upgradePlayers';
import { playerPanel } from '../src/ui/playerPanel';

const s = createNewGame(schoolsOf('福岡県')[3], null, 'lead');

it('捕手のほかは、リードが30まで。練習を続けても、前の版のセーブでも超えない', () => {
  for (const school of schoolsOf('福岡県').slice(0, 20)) for (const p of createOpponentRoster('lead', school, 2026)) if (p.position !== 'C') expect(p.abilities.lead).toBeLessThanOrEqual(OTHER_LEAD_MAX);
  const old = structuredClone(s);
  for (const p of old.roster) {
    p.abilities.lead = 40;
    p.potential!.lead = 70;
  }
  upgradePlayers(old);
  for (const p of old.roster) {
    givePotential(p, old.worldSeed);
    for (let i = 0; i < 400; i++) applyDailyGrowth(p, { menu: 'LEAD', isSunday: false } as unknown as GrowthContext);
    if (p.position === 'C') expect(p.abilities.lead).toBeGreaterThan(40);
    else expect(p.abilities.lead).toBe(OTHER_LEAD_MAX);
  }
});

it('リードは全員に出す。隠しの加速は、道具の説明にも出さない', () => {
  for (const p of s.roster) expect(playerPanel({ player: p, tag: '控え', pos: p.position, uniform: s.school.uniform, stats: [] as never })).toContain('リード');
  for (const it of FACILITY_ITEMS) {
    expect(effectText(it)).not.toContain('加速');
    expect(growthPreview(it, [], 5).map((x) => x.label)).not.toContain('加速');
  }
});
