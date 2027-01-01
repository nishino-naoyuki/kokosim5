import { describe, expect, it } from 'vitest';
import { samplePress } from '../src/dev/filmSamples';
import { PRESS_AIM, PRESS_ASK, PRESS_CALL, PRESS_CLOSE, PRESS_GREET, pressTalk } from '../src/game/pressWords';
import { createVoice } from '../src/game/wordPool';
import { pressShowOf } from '../src/game/filmShows';
import { addSaid } from '../src/game/films';
import { schoolsOf } from '../src/core/schools';
import { createNewGame } from '../src/game/state';

const nameOf = (n: string) => n;
const make = () => { const s = createNewGame(schoolsOf('鳥取県')[0], null, 'press-test'); samplePress(s); return s; };

describe('日本代表の監督の記者会見', () => {
  it('代表を決める前は流れない', () => {
    const s = make();
    s.national!.status = 'ACCEPTED';
    expect(pressShowOf(s, nameOf)).toBeNull();
  });
  it('20人を、背番号の順に読み上げる', () => {
    const show = pressShowOf(make(), nameOf)!;
    expect(show.members.map((m) => m.number)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    for (const m of show.members) expect(m.school).toMatch(/高校$|高等学校$/);
    expect(show.members.filter((m) => m.own)).toHaveLength(1);
  });
  it('言葉は20年分ある', () => {
    for (const list of [PRESS_GREET, PRESS_AIM, PRESS_CALL, PRESS_ASK, PRESS_CLOSE]) expect(new Set(list.map(String)).size).toBeGreaterThanOrEqual(20);
  });
  it('名前が言葉の中に入り、20年、同じあいさつが出ない', () => {
    const s = make();
    const greets = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const show = pressShowOf(s, nameOf)!;
      expect(Object.values(show.talk).flat(2).join('')).not.toMatch(/[%{}]/);
      expect(show.talk.asks[0][0]).not.toBe(show.talk.asks[1][0]);
      greets.add(show.talk.greet);
      addSaid(s, show.said);
    }
    expect(greets.size).toBe(20);
  });
});

describe('監督の名前を決める前のセーブ', () => {
  it('あいさつは、学校の名前だけで名のる', () => {
    for (let i = 0; i < 24; i++) {
      const { greet } = pressTalk(createVoice({ 'PRESS/GREET': i }, 'n'), { name: '', school: '青葉台', cup: '大会' });
      expect(greet).toMatch(/^青葉台高校で監督をしております。/);
      expect(greet).not.toMatch(/%|、です/);
    }
  });
});
