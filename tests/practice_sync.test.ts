import { beforeEach, describe, expect, it } from 'vitest';
import { AUTO_IDS } from '../src/core/drills';
import { autoWeek, PITCHER_PRESETS, spreadTeamDays, teamWeek, WEEK_PRESETS, type TeamTheme } from '../src/core/weekPlan';
import { schoolsOf } from '../src/core/schools';
import { createNewGame, ensureTraining, game, menuFor, setGame, setPitcherDay, setPitcherWeek, setPlanMode, setPlayerDays, setTeamDay, setTeamWeek } from '../src/game/state';
import { FIELDER_GROUPS, MENU_LOOK, PITCHER_GROUPS, pitcherMenusIn, THEME_LOOK, themesIn } from '../src/ui/practiceMenu';
import type { MenuId } from '../src/core/drills';
import { actions, setRenderHook } from '../src/ui/core';

// 画面のファイルは、読み込むときに document を使う
(globalThis as { document?: unknown }).document ??= { addEventListener: () => undefined };
await import('../src/ui/screens/training');

beforeEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  setRenderHook(() => undefined);
  setGame(createNewGame(schoolsOf('福岡県')[0], null, 'practice-sync'));
});

/** 画面のボタンを押す */
const press = (act: string, dataset: Record<string, string>) => actions[act]({ dataset } as unknown as HTMLElement, undefined as unknown as Event);
const men = (who: 'P' | 'F') => game().roster.filter((p) => (p.position === 'P') === (who === 'P'));
const each = () => ensureTraining(game()).each;
const DAYS = [0, 1, 2, 3, 4, 5, 6];
const themes = [...new Set(FIELDER_GROUPS.flatMap(themesIn))];
const menus = [...new Set(PITCHER_GROUPS.flatMap(pitcherMenusIn))];

describe('「かんたん」と「細かく」の練習', () => {
  it('「細かく」を開いたあとで「かんたん」を変えても、全部の練習・全部の曜日で一致し、その練習をする', () => {
    press('tw-tab', { v: 'DETAIL' }); // 先に開いて、部員ごとの予定を作っておく
    for (const [who, list] of [['F', themes], ['P', menus]] as const) for (const [n, v] of list.entries()) {
      const day = n % 7;
      press('tw-tab', { v: 'SIMPLE' });
      press('tw-day', { who, day: String(day) });
      press('tw-theme', { theme: v });
      const doing = men(who).map((p) => menuFor(game(), p));
      const today = { ...game().date };
      press('tw-tab', { v: 'DETAIL' });
      expect(men(who).map((p) => menuFor(game(), p, today))).toEqual(doing);
      for (const p of men(who)) {
        const got = each()[p.id][day];
        expect(got).toBe(teamWeek(ensureTraining(game()), p, game().assignments[p.id])[day]);
        // 守備と「分かれて」だけは、部員の守る位置に合わせた名前になる
        if (v === 'DEFENSE') expect(['内野', '外野']).toContain(MENU_LOOK[got].title);
        else if (v === 'AUTO') expect(got).toBe(game().assignments[p.id]);
        else expect(MENU_LOOK[got].title).toBe(who === 'P' ? MENU_LOOK[v as MenuId].title : THEME_LOOK[v as TeamTheme].title);
      }
    }
  });

  it('「まとめて」選ぶ1週間も、野手・投手とも一致する', () => {
    press('tw-tab', { v: 'DETAIL' });
    for (const who of ['F', 'P'] as const) for (const id of [...(who === 'P' ? PITCHER_PRESETS : WEEK_PRESETS).map((p) => p.id), ...AUTO_IDS]) {
      press('tw-tab', { v: 'SIMPLE' });
      press('tw-day', { who, day: '0' });
      press('tw-preset', { id });
      press('tw-tab', { v: 'DETAIL' });
      for (const p of game().roster) expect(each()[p.id]).toEqual(teamWeek(ensureTraining(game()), p, game().assignments[p.id]));
    }
  });

  it('部員ごとに変えた予定は、「かんたん」で変えていない曜日と、もう片方（野手・投手）では残る', () => {
    const [a, b] = [men('P')[0], men('F')[0]];
    setPlanMode('DETAIL');
    setPlayerDays([a.id, b.id], [1, 2], 'GUTS');
    press('tw-tab', { v: 'SIMPLE' });
    press('tw-day', { who: 'P', day: '1' });
    press('tw-theme', { theme: 'CONTROL' });
    expect(each()[a.id].slice(1, 3)).toEqual(['CONTROL', 'GUTS']);
    expect(each()[b.id].slice(1, 3)).toEqual(['GUTS', 'GUTS']);
  });

  it('まだ「細かく」を開いていないときは、部員ごとの予定を作らない', () => {
    setTeamDay(0, 'POWER', 'F');
    setPitcherDay(0, 'CONTROL');
    setTeamWeek(autoWeek('AUTO_EVEN'), 'F');
    setPitcherWeek(autoWeek('AUTO_EVEN'));
    for (const who of ['P', 'F'] as const) spreadTeamDays(ensureTraining(game()), game().roster, game().assignments, who, DAYS);
    expect(each()).toEqual({});
  });
});
