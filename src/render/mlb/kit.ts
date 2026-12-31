import type { GroundProfile, Mow } from '../groundProfile';
import type { StadiumSpec } from '../stadium';
import type { FenceLook } from '../stadiumFence';
import { BASE, closeSlits, PRO_PAD, type PlanStand, type StadiumLook } from '../stadiumLookKit';
import type { ParkBuilder } from './parts';
import { SURVEY } from './survey';
import { surveyed } from './surveyed';

/**
 * アメリカ大リーグ30球団の本拠地。球場ビューだけで使い、試合の会場には選ばない。
 *
 * 塀の距離と高さは公表値（フィート）から換算し、塀の折れ・客席の区画・まわりの建物は、
 * 公有の航空写真に実寸の目盛りを重ねて読み取った。広告・ロゴ・実在の選手名は入れない。
 */
export interface MlbPark {
  id: string;
  /** NPB＝将来用の国内のプロ球場 */
  league: 'AL' | 'NL' | 'NPB';
  spec: StadiumSpec;
  look: StadiumLook;
  ground: GroundProfile;
  /** 塀の距離表示 [方角（度）, 文字] */
  marks: [number, string][];
  /** 得点板の盤面。LED＝大きな映像装置、WRIGLEY・MONSTER＝手動の緑の板 */
  face: 'LED' | 'WRIGLEY';
  /** 内野の壁の上の網 */
  net: FenceLook;
  /** その球場だけの物（目印・屋根・街並み）を置く */
  build?: (b: ParkBuilder) => void;
  /** 本塁側の外まわりの歩道と通り。false は描かない */
  apron?: Parameters<ParkBuilder['apron']>[0] | false;
}

export const FT = 0.3048;
export const m = (feet: number): number => Math.round(feet * FT * 100) / 100;

/** 席と外壁でよく使う色 */
export const K = {
  green: 0x1f4f3b, forest: 0x24523f, navy: 0x26375c, blue: 0x2b4f8e, royal: 0x2a5cad, red: 0xa62b30, gray: 0x8c9296, char: 0x3c4146,
  brick: 0x9a5240, darkBrick: 0x7c4436, limestone: 0xd2c6ab, sand: 0xd9c7a0, white: 0xe9ebea, concrete: 0xb9b5aa, steel: 0x9fa8ae, darkGreen: 0x17392c,
  black: 0x16191c, ivy: 0x3b6b35, yellow: 0xf2c21c, orange: 0xe06a28, warning: 0xa9623f, clay: 0xb06a48, turf: 0x5a8c3c, water: 0x3f6f86,
} as const;

/** 芝の刈り模様 */
export const mow = (k: Mow, w = 6, amp = 0.07) => ({ k, w, amp: amp * 2.2 });

interface ParkInput {
  /** 「上空」の初めの向き（StadiumSpec.airView） */
  airView?: [number, number];
  id: string;
  league: 'AL' | 'NL' | 'NPB';
  /** 距離と高さをメートルで書く */
  metric?: boolean;
  /** 上が網の塀の、下のラバーの高さ m */
  solid?: number;
  name: string;
  note: string;
  capacity: number;
  /** 塀 [方角, フィート]。-45・45 を含める */
  fence: [number, number][];
  /** 塀の高さ [方角, フィート] */
  tops: [number, number][];
  /** 本塁から後ろの壁まで フィート */
  backstop: number;
  wallColor: number;
  surface?: 'NATURAL_GRASS' | 'ARTIFICIAL_TURF';
  marks: [number, string][];
  look: Partial<StadiumLook>;
  ground: Partial<GroundProfile>;
  face?: MlbPark['face'];
  net?: Partial<FenceLook['side']>;
  /** 上段の後ろの外壁を、席の裏のどこまで上げるか（0＝席の床の高さ、1＝最上段） */
  wallUp?: number;
  build?: MlbPark['build'];
  apron?: MlbPark['apron'];
}

/** 公表値から球場データを組み立てる */
export function park(o: ParkInput): MlbPark {
  const len = (v: number) => (o.metric ? v : m(v));
  const fence = o.fence.map(([deg, v]): [number, number] => [deg, len(v)]);
  const tops = o.tops.map(([deg, v]): [number, number] => [deg, len(v)]);
  const at0 = (() => {
    // 真ん中（0度）が折れ線の点でなければ、前後の点から
    const i = fence.findIndex(([deg]) => deg >= 0);
    if (fence[i][0] === 0) return fence[i][1];
    const [[a, ra], [b, rb]] = [fence[i - 1], fence[i]];
    const rad = Math.PI / 180;
    return (ra * rb * Math.sin((b - a) * rad)) / (ra * Math.sin(-a * rad) + rb * Math.sin(b * rad));
  })();
  const [left, right] = [fence[0][1], fence[fence.length - 1][1]];
  const back = len(o.backstop);
  const grass = (o.surface ?? 'NATURAL_GRASS') === 'NATURAL_GRASS';
  const spec: StadiumSpec = {
    name: o.name, capacity: o.capacity, kind: o.league === 'NPB' ? 'FUTURE' : 'MLB', ...(o.solid ? { fenceSolid: o.solid } : {}), note: o.note, airView: o.airView,
    foulLine: Math.min(left, right), leftFoulLine: left, rightFoulLine: right, center: Math.round(at0 * 100) / 100,
    fenceHeight: Math.max(...tops.map(([, h]) => h)), fenceLine: fence, fenceTops: tops,
    dirtColor: o.ground.dirt ?? K.clay, fenceColor: o.wallColor,
    infieldSurface: grass ? 'NATURAL_GRASS' : 'ARTIFICIAL_TURF', infieldSurfaceLabel: grass ? '天然芝（内野の走路は赤茶の土）' : o.league === 'NPB' ? '人工芝（土は塁のまわりだけ）' : '人工芝（内野の走路は赤茶の土）',
    foulTerritorySize: 'NARROW', backstopDepthSize: back > 17.5 ? 'NORMAL' : 'NARROW', backstopDistanceMeters: back,
  };
  const ground: GroundProfile = {
    infield: { k: 'SKIN', radius: 28.96, apron: 1.5, path: 1.35, home: 3.96 },
    dirt: K.clay, turf: K.turf, mow: mow('CHECKER'),
    track: { out: 4.6, side: 4.2, back: 4.2, color: K.warning },
    foul: { wide: 14, pole: 2.6, bend: 27 }, rail: o.wallColor, pole: K.yellow, poleH: 22, dugout: 0x24302b,
    ...o.ground,
  };
  const look: StadiumLook = {
    ...BASE, source: 'AERIAL', backstop: { ...PRO_PAD, h: 1.25, color: o.wallColor, seen: true }, backdrop: [], crowd: 0.55, lights: undefined, outfield: 'NONE', ...o.look,
  };
  if (look.plan && SURVEY[o.id]) look.plan = surveyed(look.plan, SURVEY[o.id]);
  const pillar = look.plan?.roofs?.[0]?.frame ?? 0x8a9094;
  if (look.plan) look.plan = { ...look.plan, stands: look.plan.stands.map((s) => {
    if (!s.open || !s.skirt) return s;
    const one = (v: PlanStand['d1']): number => (Array.isArray(v) ? v[0] : typeof v === 'number' ? v : 'r' in v ? v.r : v.rows[0][v.col]);
    if (s.survey) { const r = s.survey[s.survey.length >> 1]; return { ...s, pillar, skirt: r[3] + (r[r.length - 1] - r[3]) * (o.wallUp ?? 0.5) }; }
    const rise = (Array.isArray(s.slope) ? s.slope[1] : s.slope) * (one(s.d1) - one(s.d0 ?? 0));
    return { ...s, pillar, skirt: (s.y0 ?? s.skirt) + rise * (o.wallUp ?? 0.5) };
  }) };
  if (look.plan) closeSlits(look.plan.stands);
  const net: FenceLook = { steel: 0x23282b, mesh: 'RECT', step: 6, side: { top: 6.4, reach: 52, steel: 0x23282b, ...o.net }, src: 'EST' };
  return { id: o.id, league: o.league, spec, look, ground, marks: o.marks, face: o.face ?? 'LED', net, build: o.build, apron: o.apron };
}

/** 1つの段を、角度の区切りごとに分けて並べる。cuts＝[方角, 奥の端 m] の並び */
export function deck(cuts: [number, number][], o: Omit<PlanStand, 'from' | 'to' | 'd1'>): PlanStand[] {
  return cuts.slice(1).map(([to, d], i) => ({ ...o, from: cuts[i][0], to, d1: [cuts[i][1], d] as [number, number] }));
}

/** 測量の断面をそのまま使う段。rows＝[方角, 手前 m, 奥 m, 手前の高さ m, 奥の高さ m] */
export function measured(rows: number[][], o: Omit<PlanStand, 'from' | 'to' | 'd0' | 'd1' | 'slope'>): PlanStand {
  return { slope: 0.4, ...o, from: rows[0][0], to: rows[rows.length - 1][0], d0: { rows, col: 1 }, d1: { rows, col: 2 }, y0: rows[rows.length >> 1][3], survey: rows };
}

/** 手前の端も方角で変わる段。cuts＝[方角, 手前 m, 奥 m] */
export function tier(cuts: [number, number, number][], o: Omit<PlanStand, 'from' | 'to' | 'd0' | 'd1'>): PlanStand[] {
  return cuts.slice(1).map(([to, a, b], i) => ({ ...o, from: cuts[i][0], to, d0: [cuts[i][1], a] as [number, number], d1: [cuts[i][2], b] as [number, number] }));
}
