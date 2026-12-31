import { GROUND_PROFILES } from './groundProfile';
import { seeded } from './meshKit';
import type { BackstopLook } from './stadiumLookKit';

/**
 * 捕手の後ろの壁を、球場ごとに決める。
 *
 * テレビ中継で見えた二十数球場には、白い壁が1つもなかった。濃い緑・紺・茶の壁に、暗く沈んだ窓や格子が横に並び、
 * 足もとに緩衝材の帯がつく、という作りがほとんど。映像の見つからない球場は、この中から割り当てる（推定）。
 */
const PINE = 0x2d4a3c, FOREST = 0x24463a, MOSS = 0x4d6b57, NAVY = 0x24375f, BLUE = 0x2f5fa3;

const seen = (o: BackstopLook): BackstopLook => ({ ...o, seen: true });

const SEEN: Record<string, BackstopLook> = {
  こまちスタジアム: seen({ h: 3, windows: 'ROOMS', color: 0x4a7eb2, low: { h: 0.8, color: 0x3f74a9 }, frame: 0x39444c, pad: false }),
  ヤマリョースタジアム山形: seen({ h: 2.9, windows: 'SASH', color: 0x58795f, low: { h: 0.75, color: 0x2f5a40 }, frame: 0x4a4038, pad: false }),
  エイジェックスタジアム: seen({ h: 2.9, windows: 'WIDE', color: 0x3c4a47, low: { h: 0.6, color: 0x3d5c4c }, frame: 0x2c3734, pad: false }),
  '富山市民球場アルペンスタジアム': seen({ h: 2.7, windows: 'LOUVER', color: 0x45302c, low: { h: 0.55, color: 0x3a3f39 }, frame: 0x33231f, pad: false }),
  石川県立野球場: seen({ h: 2.9, windows: 'SASH', color: 0x3b3c3c, low: { h: 0.75, color: 0x4a4a47 }, frame: 0xa9aeb0, pad: false }),
  静岡草薙球場: seen({ h: 2.7, windows: 'WIDE', color: 0x3c5f8c, low: { h: 0.6, color: 0x2b5596 }, frame: 0x2c3f5c, pad: true }),
  ぎふしん長良川球場: seen({ h: 2.9, windows: 'LOUVER', color: 0x39594a, low: { h: 0.7, color: 0x34604b }, frame: 0x2f5140, pad: false }),
  マイネットスタジアム皇子山: seen({ h: 2.9, windows: 'WIDE', color: 0x46605a, low: { h: 0.65, color: 0x3d5e53 }, frame: 0x3f5a52, pad: false }),
  わかさスタジアム京都: seen({ h: 2.9, windows: 'SASH', color: 0x6a6b62, low: { h: 1.25, color: 0x2f5643 }, frame: 0x56574f, pad: false }),
  さとやくスタジアム: seen({ h: 3, windows: 'LOUVER', color: 0x3b4d49, low: { h: 0.5, color: 0x47564c }, frame: 0x35594b, pad: false }),
  島根県立浜山公園野球場: seen({ h: 3, windows: 'WIDE', color: 0x4e6b6c, low: { h: 0.7, color: 0x4b6f66 }, frame: 0x4a686c, pad: false }),
  倉敷マスカットスタジアム: seen({ h: 2.6, windows: 'BAND', color: 0x33413c, low: { h: 0.7, color: 0x31574a }, frame: 0x2a3431, pad: true }),
  レクザムスタジアム: seen({ h: 2.7, windows: 'WIDE', color: 0x6b645c, low: { h: 0.9, color: 0x557a6f }, frame: 0x5a5149, pad: true }),
  坊っちゃんスタジアム: seen({ h: 2.5, windows: 'WIDE', color: 0x2c4a80, low: { h: 0.75, color: 0x2a4a86 }, frame: 0x26334f, pad: true }),
  リブワーク藤崎台球場: seen({ h: 2.9, windows: 'WIDE', color: 0x5d7a6c, low: { h: 0.75, color: 0x426c59 }, frame: 0x54705f, pad: false }),
  ひなたサンマリンスタジアム宮崎: seen({ h: 2.8, windows: 'NONE', color: 0x2d4f45, pad: true }),
  平和リース球場: seen({ h: 2.9, windows: 'SASH', color: 0x453a40, low: { h: 0.6, color: 0x40363a }, frame: 0x9b9596, pad: false }),
  沖縄セルラースタジアム那覇: seen({ h: 2.5, windows: 'WIDE', color: 0x2b322f, low: { h: 0.6, color: 0x2f4a3d }, frame: 0x262b29, pad: true }),
  山日YBS球場: seen({ h: 2.9, windows: 'SASH', color: 0x64645e, low: { h: 1, color: 0x7d7c74 }, frame: 0x7c7f7f, pad: false }),
  'HARD OFF ECOスタジアム新潟': seen({ h: 2.6, windows: 'WIDE', color: 0x2f4270, low: { h: 0.7, color: 0x32477a }, frame: 0x344a80, pad: true }),
  紀三井寺公園野球場: seen({ h: 2.9, windows: 'SASH', color: 0x2f4238, low: { h: 1.15, color: 0x2c4639 }, frame: 0x2b332f, pad: false }),
  北九州市民球場: seen({ h: 2.9, windows: 'SASH', color: 0x35483d, low: { h: 0.65, color: 0x35503f }, frame: 0xa8aca6, pad: false }),
  長野オリンピックスタジアム: seen({ h: 2.7, windows: 'BAND', color: 0x2c4a3d, low: { h: 0.7, color: 0x2f5243 }, frame: 0x26352f, pad: true }),
  ひたちなか市民球場: seen({ h: 2.9, windows: 'SASH', color: 0x57504a, low: { h: 1.05, color: 0x4d4844 }, frame: 0x8f8c84, pad: false }),
  きたぎんボールパーク: seen({ h: 2.5, windows: 'WIDE', color: 0x3c2426, low: { h: 0.65, color: 0x3a3536 }, frame: 0x2c2022, pad: true }),
  唐津市野球場: seen({ h: 2.7, windows: 'BAND', color: 0x2c50a8, low: { h: 0.7, color: 0x2a4c9e }, frame: 0x24407e, pad: true }),
  ノーブルホームスタジアム水戸: { h: 2.9, windows: 'WIDE', color: 0x46647c, low: { h: 0.7, color: 0x2f6f93 }, frame: 0x3a4c5a, pad: false },
  // 次の3つは、会場の名前が映像に出ておらず、土の色と大会の慣例から当てはめた
  むつみスタジアム: { h: 2.9, windows: 'SASH', color: 0x5f6a5e, low: { h: 1.2, color: 0x56635a }, frame: 0xa7aaa2, pad: false },
  ヨーク開成山スタジアム: { h: 2.9, windows: 'WIDE', color: 0x34423e, low: { h: 0.9, color: 0x5d403d }, frame: 0x2f3a37, pad: false },
  どらドラパーク米子市民球場: { h: 2.9, windows: 'SASH', color: 0x767a70, low: { h: 0.95, color: 0x7e9a6c }, frame: 0xa3a8a4, pad: false },
};

type Style = Pick<BackstopLook, 'windows' | 'color' | 'low' | 'frame'>;

/** 映像でよく見た組み合わせ */
const STYLES: Style[] = [
  { windows: 'WIDE', color: 0x44594f, low: { h: 0.7, color: 0x365a49 }, frame: 0x344740 },
  { windows: 'SASH', color: 0x6d6d64, low: { h: 1.05, color: 0x3a5f4c }, frame: 0x9a9f9e },
  { windows: 'LOUVER', color: 0x3c5448, low: { h: 0.6, color: 0x3a5d4b }, frame: 0x34493f },
  { windows: 'ROOMS', color: MOSS, low: { h: 0.8, color: 0x355945 }, frame: 0x59605c },
  { windows: 'SASH', color: 0x67594d, low: { h: 0.95, color: 0x54463d }, frame: 0x9b9890 },
  { windows: 'ROOMS', color: 0x7f7b70, low: { h: 1.1, color: 0x33543f }, frame: 0x6b6f6e },
  { windows: 'BAND', color: 0x4f5a58, low: { h: 0.8, color: 0x3e5a55 }, frame: 0x7d8484 },
];
const BLUE_STYLES: Style[] = [
  { windows: 'WIDE', color: 0x3b5479, low: { h: 0.7, color: 0x2d4f85 }, frame: 0x32445f },
  { windows: 'ROOMS', color: 0x587a9d, low: { h: 0.8, color: 0x34598c }, frame: 0x4b555d },
  { windows: 'SASH', color: 0x65696d, low: { h: 1.05, color: 0x33527f }, frame: 0x9a9fa4 },
];
const LOW_PADS = [PINE, FOREST, 0x70685e, 0x3f5d4e, 0x7a7a70];

export function backstopFor(name: string, base: BackstopLook, fenceColor: number): BackstopLook {
  if (GROUND_PROFILES[name] || base.seen) return base;
  if (SEEN[name]) return SEEN[name];
  if (base.color !== undefined) return base;
  const pick = <T>(list: T[]): T => list[Math.floor(seeded(name)() * list.length)];
  const blue = (fenceColor & 0xff) > ((fenceColor >> 8) & 0xff) * 1.1;
  // 腰高の壁だけの球場
  if (base.windows === 'NONE') return { ...base, color: blue ? NAVY : pick(LOW_PADS) };
  const style = pick(blue ? BLUE_STYLES : STYLES);
  // 緩衝材の壁の球場は、窓の形はそのままで、フェンスと同じ系統の色にする
  if (base.pad) return { ...base, color: blue ? NAVY : PINE, low: { h: 0.7, color: blue ? BLUE : 0x33594a }, frame: style.frame };
  return { ...base, ...style };
}
