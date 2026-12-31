/** 特性・球種・リードのテスト（/trait-lab.html）の計算。試合のエンジンで打席をくり返して、結果を数える */
import { createAbilities } from '../core/abilities';
import { Rng } from '../core/rng';
import type { TraitId } from '../core/traits';
import type { Abilities, Player } from '../core/types';
import { createLiveMatch, stepPitch } from '../match/engine';
import type { LiveMatchState } from '../match/types';
import { STADIUMS } from '../render/stadium';

const POS = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'] as const;
export const LAB_SCENES = { EMPTY: '走者なし', SCORING: '二塁に走者', LOADED: '満塁', BEHIND: '打つ側が3点負け', AHEAD: '打つ側が3点勝ち', FRESH: '立ち上がり（1〜30球）', PINCH: '代打' } as const;
export type LabScene = keyof typeof LAB_SCENES;

export interface LabSetup {
  /** 打者・投手・捕手の特性 */
  bat?: readonly TraitId[];
  pit?: readonly TraitId[];
  cat?: readonly TraitId[];
  batter?: Partial<Abilities>;
  pitcher?: Partial<Abilities>;
  /** 捕手のリード */
  lead?: number;
  leftArm?: boolean;
  scene?: LabScene;
}

export interface LabCount {
  pa: number; ab: number; h: number; hr: number; k: number; bb: number;
  swings: number; misses: number;
  /** 前へ飛んだ打球の数と、速さの合計。pull は引っ張り、oppo は逆方向、fly は飛球、arch はそのうち25〜30度 */
  balls: number; kmh: number; pull: number; oppo: number; fly: number; arch: number;
  /** 投げた球種の数 */
  types: Record<string, number>;
}
export const labCount = (): LabCount => ({ pa: 0, ab: 0, h: 0, hr: 0, k: 0, bb: 0, swings: 0, misses: 0, balls: 0, kmh: 0, pull: 0, oppo: 0, fly: 0, arch: 0, types: {} });

/** ほかの能力は全員55 */
const team = (id: string, set: (p: Player) => void) => {
  const roster = POS.map((position, i): Player => {
    const p: Player = {
      id: `${id}${i}`, name: { family: id, given: String(i) }, faceSeed: '0', grade: 2, position, throws: 'R', bats: 'R', personality: 'COOL', growthType: 'NORMAL',
      condition: 0, fatigue: 0, injury: null, traits: [], abilities: { ...createAbilities(55) },
    };
    set(p);
    return p;
  });
  const uniform = { capColor: '#000', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#000' } as Parameters<typeof createLiveMatch>[0]['teamA']['uniform'];
  return { id, name: id, prefecture: '福岡県', isPlayerTeam: false, uniform, roster, starters: roster.map((p, i) => ({ order: i + 1, pos: POS[i], playerId: p.id })) };
};

function setScene(m: LiveMatchState, scene: LabScene): void {
  Object.assign(m, { isBottom: false, inning: 3, outs: 0, balls: 0, strikes: 0, scoreA: 0, scoreB: 0, isGameOver: false, prevPitch: null });
  const at = m.teamA.currentBatterIndex % 9;
  const before = (n: number) => m.teamA.lineup[(at + 9 - n) % 9];
  m.bases = { b1: scene === 'LOADED' ? before(1) : null, b2: scene === 'LOADED' ? before(2) : scene === 'SCORING' ? before(1) : null, b3: scene === 'LOADED' ? before(3) : null };
  if (scene === 'BEHIND') m.scoreB = 3;
  if (scene === 'AHEAD') m.scoreA = 3;
  if (scene === 'PINCH') m.teamA.lineupPositions[at] = 'PH';
  const p = m.teamB.pitcher;
  p.stamina = p.maxStamina;
  p.pitches = scene === 'FRESH' ? 5 : 50;
}

/** 1人の投手に20打席。number を変えると、球種の得意・不得意とその日の出来も変わる */
export function labGame(o: LabSetup, number: number, sum: LabCount): void {
  const teamA = team('A', (p) => {
    p.traits = [...(o.bat ?? [])];
    Object.assign(p.abilities, o.batter);
  });
  const pitcherId = `P${number}`;
  const teamB = team('B', (p) => {
    if (p.position === 'P') {
      p.id = pitcherId;
      p.traits = [...(o.pit ?? [])];
      if (o.leftArm) p.throws = 'L';
      Object.assign(p.abilities, o.pitcher);
    } else if (p.position === 'C') {
      p.traits = [...(o.cat ?? [])];
      if (o.lead !== undefined) p.abilities.lead = o.lead;
    }
  });
  const m = createLiveMatch({ matchId: `lab${number}`, tournamentTitle: '', roundName: '', stadium: STADIUMS.koshien, teamA, teamB });
  const rng = new Rng(`trait-lab/${number}`);
  for (let k = 0; k < 20; k++) {
    setScene(m, o.scene ?? 'EMPTY');
    const at = m.teamA.currentBatterIndex;
    const { id } = m.teamA.lineup[at % 9];
    const was = { ...m.boxScoreA[id] };
    for (let i = 0; i < 40 && m.teamA.currentBatterIndex === at && !m.isBottom; i++) {
      const out = stepPitch(m, rng);
      sum.types[out.pitchType] = (sum.types[out.pitchType] ?? 0) + 1;
      const r = out.ballResult;
      if (r === 'SWINGING_STRIKE' || r === 'FOUL' || r === 'IN_PLAY') sum.swings++;
      if (r === 'SWINGING_STRIKE') sum.misses++;
      const t = out.tracking;
      const [side, up] = [t.sprayAngleDeg ?? 0, t.launchAngleDeg ?? 0];
      if (r !== 'IN_PLAY' || t.isBunt || Math.abs(side) > 45) continue;
      sum.balls++;
      sum.kmh += t.exitVelocityKmh ?? 0;
      if (side < -15) sum.pull++;
      if (side > 15) sum.oppo++;
      if (up > 21.5 && up < 41) {
        sum.fly++;
        if (up >= 25 && up <= 30) sum.arch++;
      }
    }
    const now = m.boxScoreA[id];
    sum.pa++;
    sum.ab += now.atBats - was.atBats;
    sum.h += now.hits - was.hits;
    sum.hr += (now.homeRuns ?? 0) - (was.homeRuns ?? 0);
    sum.k += (now.strikeouts ?? 0) - (was.strikeouts ?? 0);
    sum.bb += (now.walks ?? 0) - (was.walks ?? 0);
  }
}

const per = (a: number, b: number): number => (b ? a / b : 0);
/** 画面に並べる数字。digits は % の小数 */
export const LAB_ROWS: readonly { label: string; of: (c: LabCount) => number; text: (v: number) => string }[] = [
  { label: '打率', of: (c) => per(c.h, c.ab), text: (v) => v.toFixed(3).replace(/^0/, '') },
  { label: '本塁打（打数あたり）', of: (c) => per(c.hr, c.ab) * 100, text: (v) => `${v.toFixed(2)}%` },
  { label: '三振（打席あたり）', of: (c) => per(c.k, c.pa) * 100, text: (v) => `${v.toFixed(1)}%` },
  { label: '四球（打席あたり）', of: (c) => per(c.bb, c.pa) * 100, text: (v) => `${v.toFixed(1)}%` },
  { label: '空振り（スイングあたり）', of: (c) => per(c.misses, c.swings) * 100, text: (v) => `${v.toFixed(1)}%` },
  { label: '打球の速さ', of: (c) => per(c.kmh, c.balls), text: (v) => `${v.toFixed(1)}km/h` },
  { label: '引っ張りの打球', of: (c) => per(c.pull, c.balls) * 100, text: (v) => `${v.toFixed(0)}%` },
  { label: '逆方向の打球', of: (c) => per(c.oppo, c.balls) * 100, text: (v) => `${v.toFixed(0)}%` },
  { label: '飛球のうち25〜30度', of: (c) => per(c.arch, c.fly) * 100, text: (v) => `${v.toFixed(0)}%` },
];
