import { DRAWN_PRO, drawnAt } from './foulDrawings';
import type { StadiumSpec } from './stadium';

/**
 * 甲子園・プロ野球の本拠地・メジャーの球場の、ファウルグラウンドの壁。
 *
 * 国内は国土地理院の航空写真、アメリカは USGS の航空写真（NAIP。著作権なし）に、本塁とファウルラインを重ねて読んだ値。
 * 平面図で読めた球場（ドーム球場を含む）は foulDrawings.ts の値を使い、ここには、写真の方が確かな球場だけを書く。
 */
export interface ProFoul {
  /** 本塁から真後ろの壁まで m */
  back: number;
  /** 捕手の後ろの平らな壁の、半分の幅 m。0 は丸い壁 */
  flat: number;
  /** 三塁側・一塁側それぞれの、ファウルラインから壁まで m。ラインに沿って本塁から 8.5・26.5・45m、ポールの手前 30・15・5m、ポールの横 */
  walls: [number[], number[]];
  /** 弓なりの壁の、角の所が前へ出ている長さ m */
  bow?: number;
  /** 図面から折れ目ごとに読んだ側壁 [ライン沿い m, ラインから m]（s=26.5 から） */
  drawn?: [[number, number][], [number, number][]];
}

const same = (back: number, flat: number, wall: number[]): ProFoul => ({ back, flat, walls: [wall, wall] });

const POLE_KNOTS = [26.5, 45, -30, -15, -5];
const drawn = Object.fromEntries(Object.entries(DRAWN_PRO).map(([name, d]): [string, ProFoul] => {
  const seven = (line: [number, number][]) => [d.wide, ...POLE_KNOTS.map((s) => drawnAt(line, s)), line[line.length - 1][1]];
  return [name, { back: d.back, flat: d.flat, bow: d.bow, walls: [seven(d.sides[0]), seven(d.sides[1])], drawn: d.sides }];
}));

export const PRO_FOULS: Record<string, ProFoul> = {
  ...drawn,
  明治神宮野球場: same(18.5, 13.2, [19.8, 17.9, 14, 10.1, 7.6, 4.4, 2.9]),
  横浜スタジアム: same(16.6, 17.5, [21.3, 15.5, 9.9, 2.4, 2.2, 1.9, 1.6]),
  'MAZDA Zoom-Zoom スタジアム': same(18.3, 0, [18.9, 18.8, 13, 4.5, 3.2, 2.9, 2.3]),
  ZOZOマリンスタジアム: same(18.9, 17, [23.5, 22.3, 13.3, 7.2, 6.5, 5.6, 3.5]),
  楽天モバイルパーク宮城: same(18.3, 0, [17.5, 17.3, 6.1, 2.8, 2.7, 2.6, 2.2]),
  'サターヘルス・パーク': same(17.6, 0, [19.4, 13, 5.3, 3.9, 3.6, 3, 2.3]),
  'トゥルーイスト・パーク': same(13.4, 0, [16, 14.8, 11.7, 6.8, 2.1, 1.7, 1.5]),
};

/** 屋根が閉まっていて測れないメジャーの球場に使う、測れた球場のまん中の値 */
const MLB_TYPICAL = [16.7, 14.8, 12.5, 5.9, 2.7, 2, 1.4];
const MLB_TYPICAL_BACK = 14.8;

export function proFoulOf(spec: StadiumSpec): ProFoul | undefined {
  const known = PRO_FOULS[spec.name];
  if (known || spec.kind !== 'MLB') return known;
  return same(Math.min(MLB_TYPICAL_BACK, spec.backstopDistanceMeters ?? MLB_TYPICAL_BACK), 0, MLB_TYPICAL);
}
