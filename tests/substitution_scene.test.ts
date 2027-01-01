import { describe, expect, it } from 'vitest';
import { mergeMoves, type TeamMove } from '../src/match/cpuManager';
import type { LiveTeam } from '../src/match/types';
import type { Player } from '../src/core/types';
import { TextureSlot } from '../src/render/lightTexture';
import { planSubstitution, subRate, travel, travelSec, type SubKind } from '../src/render/substitution';
import { changeCall } from '../src/ui/changeCard';

const man = (id: string) => ({ id, name: { family: `姓${id}`, given: `名${id}` } }) as unknown as Player;
const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(man);
const team = { id: 't', lineup: [a, c], lineupPositions: ['CF', 'SS'] } as unknown as LiveTeam;
const move = (kind: TeamMove['kind'], out: Player, sub: Player, more: Partial<TeamMove> = {}): TeamMove => ({ kind, team, out, in: sub, ...more });

describe('選手交代の場面', () => {
  const at = { inside: { x: 20, z: 6 }, door: { x: 18, z: 5 }, spot: { x: 0.12, z: -18.44 }, other: { x: -30, z: -50 } };
  const kinds: SubKind[] = ['PITCHER', 'PINCH_HIT', 'PINCH_RUN', 'FIELD', 'SWAP'];

  it('入る選手は、場面が切り替わる前に着く', () => {
    for (const kind of kinds) {
      for (const shot of planSubstitution(kind, at)) {
        if (shot.id !== 'MEET') continue;
        if (shot.in) expect(shot.in.go + travelSec(shot.in.path, shot.in.mps), kind).toBeLessThan(shot.sec);
      }
    }
  });
  it('長くても8秒以内。続けて代わるときは、ベンチから出るところを省いて短くする', () => {
    for (const kind of kinds) {
      const sec = (brief: boolean) => planSubstitution(kind, at, brief).reduce((s, x) => s + x.sec, 0);
      expect(sec(false), kind).toBeLessThan(8);
      expect(sec(true), kind).toBeLessThanOrEqual(sec(false));
      expect(planSubstitution(kind, at, true).some((x) => x.id === 'DUGOUT')).toBe(false);
    }
  });
  it('入れ替わる2人は、体が重ならない', () => {
    for (const kind of ['PITCHER', 'PINCH_RUN', 'FIELD'] as const) {
      const shot = planSubstitution(kind, at).find((x) => x.id === 'MEET')!;
      for (let t = 0; t <= shot.sec; t += 0.05) {
        const [p, q] = [shot.in!, shot.out!].map((m) => travel(m.path, m.mps, t - m.go));
        expect(Math.hypot(p.x - q.x, p.z - q.z), `${kind} ${t.toFixed(2)}`).toBeGreaterThan(0.6);
      }
    }
  });
  it('2倍までは早回しにしない', () => {
    expect([1, 2, 4, 10].map(subRate)).toEqual([1, 1, 2, 3]);
  });
});

describe('見せる交代のまとめ', () => {
  it('同じ所を続けて代えたら1回にし、元に戻したものは出さない', () => {
    const [m] = mergeMoves([move('PITCHER', a, b), move('PITCHER', b, c)]);
    expect([m.out.id, m.in.id]).toEqual(['a', 'c']);
    expect(mergeMoves([move('PITCHER', a, b), move('PITCHER', b, a)])).toEqual([]);
    expect(mergeMoves([move('PITCHER', a, b), move('FIELD', c, d)])).toHaveLength(2);
    // 守備から上がった投手は、続けて代えてもまとめない
    expect(mergeMoves([move('PITCHER', a, b, { from: 'SS' }), move('PITCHER', b, c)])).toHaveLength(2);
  });
  it('場内アナウンスに、退く選手・入る選手・背番号が入る', () => {
    expect(changeCall(move('PINCH_HIT', b, c), () => 14)).toBe('2番、姓bくんに代わりまして、代打、姓c名cくん。背番号14。');
    expect(changeCall(move('FIELD', b, a, { pos: 'CF' }), () => undefined)).toBe('センター、姓bくんに代わりまして、姓a名aくん。');
    expect(changeCall(move('PITCHER', a, b, { from: 'SS' }), () => undefined)).toBe('ピッチャー、姓aくんに代わりまして、ショートの姓b名bくん。');
    expect(changeCall(move('FIELD', b, a, { pos: 'SS', toMound: true }), () => undefined)).toBe('姓aくんが、ショートに入ります。');
  });
});

describe('服の絵の置き場', () => {
  it('同じ見た目なら描き直さず、変わったら前の絵を捨てる（溜めると、長い試合で画面が真っ黒になる）', () => {
    let made = 0;
    let gone = 0;
    const make = (_color: string) => { made++; return { dispose: () => { gone++; } } as never; };
    const slot = new TextureSlot();
    const first = slot.use(make, '#fff');
    for (let i = 0; i < 100; i++) expect(slot.use(make, '#fff')).toBe(first);
    expect([made, gone]).toEqual([1, 0]);
    slot.use(make, '#000');
    expect([made, gone]).toEqual([2, 1]);
  });
});
