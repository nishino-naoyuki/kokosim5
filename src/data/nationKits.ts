/**
 * 国の代表のユニフォーム（ホームとビジター）。
 * 出典は doc/national_team_specification.md。basis が '2026' の国は2026年、'2023' の国は2023年のWBCの写真に合わせ、
 * 'GUESS' の国は写真が見つからないので、国旗の色などからの推定。パンツ・アンダーシャツ・ソックスは、どの国も推定
 */
import { kitStyle, type UniformKit } from '../core/uniformLines';
import type { UniformDesign } from '../core/types';

export type WearSide = 'HOME' | 'AWAY';
export const otherSide = (s: WearSide): WearSide => (s === 'HOME' ? 'AWAY' : 'HOME');

const [W, PANTS] = ['#ffffff', '#f7f7f2'];
const [NAVY, RED, GRAY] = ['#14182f', '#c01c30', '#a9adb5'];

/** 帽子の [本体, つば, マーク, マークの色, マークのふち] */
type Cap = readonly [crown: string, brim: string, mark: string, ink: string, rim: string];
/** 胸の [文字の色, ふち, 番号の色, 番号のふち] */
type Inks = readonly [ink: string, rim: string, num: string, numRim: string];
interface NationKit {
  basis: '2026' | '2023' | 'GUESS';
  cap: Cap;
  chest: string;
  /** B＝太い文字を弓なりに、S＝斜めの筆記体、L＝左胸に小さく */
  font: UniformKit['font'];
  under: string;
  /** 白い上着の、襟・前立て・袖口の線の色と、胸の色 */
  home: readonly [line: string, inks: Inks];
  /** 色つきの上着と、襟と袖口の線、脇の色と、その内側の色（'' は脇の色なし） */
  away: readonly [shirt: string, edge: string, panel: string, panelTrim: string, inks: Inks];
}

const kit = (basis: NationKit['basis'], chest: string, font: UniformKit['font'], cap: Cap, under: string, home: NationKit['home'], away: NationKit['away']): NationKit => ({ basis, chest, font, cap, under, home, away });
const same = (ink: string, rim: string): Inks => [ink, rim, ink, rim];

export const NATION_KITS: Readonly<Record<string, NationKit>> = {
  JPN: kit('2026', 'JAPAN', 'B', [NAVY, NAVY, 'J', '#e02d34', '#e3b83c'], NAVY, ['#b3122a', same(NAVY, '#e3b83c')], [NAVY, '#dcb878', '', '', same('#dc2436', '#e3b83c')]),
  USA: kit('2026', 'USA', 'B', [NAVY, NAVY, 'STAR', W, NAVY], NAVY, [NAVY, [NAVY, RED, RED, NAVY]], [NAVY, RED, RED, W, [W, RED, RED, W]]),
  MEX: kit('2026', 'MEXICO', 'B', ['#2f6b3c', RED, 'M', W, RED], '#2f6b3c', [RED, [W, RED, RED, W]], ['#2f6b3c', RED, RED, W, [W, RED, RED, W]]),
  ITA: kit('2026', 'Italia', 'S', ['#1f4f91', '#1f4f91', 'I', W, '#1f4f91'], NAVY, ['#2c63ad', same('#2b409c', W)], ['#1f4f91', NAVY, NAVY, W, ['#2b409c', W, W, NAVY]]),
  BRA: kit('2026', 'BRASIL', 'B', [NAVY, NAVY, 'B', '#ffe01a', NAVY], NAVY, ['#2a3590', same('#2a3590', W)], ['#262f8a', '#ffe01a', '#ffe01a', W, same('#ffe01a', '#262f8a')]),
  PUR: kit('2026', 'PUERTO RICO', 'B', ['#2b318f', RED, 'PR', W, RED], '#2b318f', [RED, [RED, '#2b318f', '#2b318f', RED]], ['#2b318f', RED, RED, W, same(W, RED)]),
  CUB: kit('2026', 'Cuba', 'S', ['#2b3b98', RED, 'C', W, RED], '#2b3b98', [RED, same(RED, '#2b3b98')], ['#b5182a', GRAY, GRAY, W, same(W, '#2b3b98')]),
  CAN: kit('2026', 'CANADA', 'B', [RED, RED, 'LEAF', W, RED], RED, [RED, same(W, RED)], ['#b5182a', GRAY, GRAY, W, same('#b5182a', W)]),
  PAN: kit('2026', 'PANAMÁ', 'B', [NAVY, NAVY, 'P', RED, W], NAVY, [NAVY, [W, RED, RED, NAVY]], [RED, NAVY, NAVY, W, same(W, NAVY)]),
  COL: kit('2026', 'COLOMBIA', 'B', ['#f2b90c', '#2b3b98', 'C', RED, W], '#2b3b98', ['#f2b90c', same('#2b3b98', W)], ['#2b3b98', '#f2b90c', '#f2b90c', W, same('#f2b90c', '#2b3b98')]),
  AUS: kit('2026', 'AUSTRALIA', 'B', ['#1f4a35', '#1f4a35', 'A', '#f5d327', '#1f4a35'], '#1f4a35', ['#1f4a35', same('#1f4a35', '#e0c224')], ['#1f4a35', '#f5d327', '#f5d327', W, same(W, '#d9b91f')]),
  KOR: kit('2026', 'Korea', 'S', [NAVY, NAVY, 'K', W, NAVY], NAVY, [NAVY, same(NAVY, RED)], [NAVY, RED, RED, W, same(W, NAVY)]),
  CZE: kit('2026', 'ČESKO', 'B', [NAVY, NAVY, 'CZ', RED, W], NAVY, [NAVY, [NAVY, W, NAVY, W]], [NAVY, RED, RED, W, same(W, NAVY)]),
  TPE: kit('2026', 'CT', 'L', ['#26348f', '#26348f', 'CT', W, RED], '#26348f', ['#26348f', same(RED, '#26348f')], ['#26348f', RED, RED, W, same(RED, W)]),
  VEN: kit('2026', 'Venezuela', 'S', ['#27368f', '#27368f', 'V', W, '#e8702a'], '#27368f', ['#27368f', same(W, '#e8702a')], ['#27368f', GRAY, GRAY, W, same(W, '#e8702a')]),
  DOM: kit('2026', 'DOMINICANA', 'B', [RED, '#2b3b98', 'D', '#2b3b98', W], '#2b3b98', [RED, same('#2b3b98', RED)], [NAVY, RED, RED, W, same(W, RED)]),
  NED: kit('2026', 'NETHERLANDS', 'B', ['#17130f', '#17130f', 'CROWN', '#f36c21', '#17130f'], NAVY, [NAVY, same(NAVY, W)], [NAVY, RED, RED, W, same(RED, W)]),
  NCA: kit('2026', 'Nicaragua', 'S', ['#27359a', '#27359a', 'N', W, '#27359a'], '#27359a', ['#27359a', same('#27359a', W)], ['#27359a', W, W, W, same(W, '#27359a')]),
  CHN: kit('2023', 'China', 'S', ['#c8102e', '#c8102e', 'C', '#ffd200', '#c8102e'], '#c8102e', ['#c8102e', same('#c8102e', '#ffc72c')], ['#c8102e', '#ffd200', '', '', same('#ffd200', W)]),
  PHI: kit('GUESS', 'PILIPINAS', 'B', ['#0038a8', '#0038a8', 'P', '#fcd116', '#0038a8'], '#0038a8', ['#0038a8', same('#0038a8', RED)], ['#0038a8', '#fcd116', RED, W, same(W, RED)]),
  HKG: kit('GUESS', 'HONG KONG', 'B', ['#b3122a', '#b3122a', 'HK', W, '#b3122a'], '#1a1a1a', ['#b3122a', same('#b3122a', W)], ['#b3122a', W, '#1a1a1a', W, same(W, '#1a1a1a')]),
  SRI: kit('GUESS', 'SRI LANKA', 'B', ['#12256b', '#12256b', 'SL', '#f4b400', '#12256b'], '#12256b', ['#12256b', same('#12256b', '#f4b400')], ['#1f3fae', '#f4b400', '#f4b400', W, same('#f4b400', '#12256b')]),
  THA: kit('GUESS', 'THAILAND', 'B', ['#1c2a5e', '#1c2a5e', 'T', W, '#a51931'], '#1c2a5e', ['#1c2a5e', same('#1c2a5e', '#a51931')], ['#1c2a5e', '#a51931', '#a51931', W, same(W, '#a51931')]),
  SGP: kit('GUESS', 'SINGAPORE', 'B', ['#d5162b', '#d5162b', 'S', W, '#d5162b'], '#1a1a1a', ['#d5162b', same('#d5162b', W)], ['#d5162b', W, W, W, same(W, '#d5162b')]),
  RSA: kit('GUESS', 'SOUTH AFRICA', 'B', ['#0b5d3b', '#0b5d3b', 'SA', '#f2b700', '#0b5d3b'], '#0b5d3b', ['#0b5d3b', same('#0b5d3b', '#f2b700')], ['#0b5d3b', '#f2b700', '#f2b700', W, same('#f2b700', '#0b5d3b')]),
  ESP: kit('GUESS', 'ESPAÑA', 'B', ['#aa151b', '#aa151b', 'E', '#f1bf00', '#aa151b'], '#aa151b', ['#aa151b', same('#aa151b', '#f1bf00')], ['#aa151b', '#f1bf00', '#f1bf00', W, same('#f1bf00', '#aa151b')]),
  GER: kit('GUESS', 'GERMANY', 'B', ['#1a1a1a', '#1a1a1a', 'G', '#ffce00', '#1a1a1a'], '#1a1a1a', ['#1a1a1a', same('#1a1a1a', '#c8102e')], ['#1a1a1a', '#ffce00', '#c8102e', '#ffce00', same(W, '#c8102e')]),
};

function build(code: string, side: WearSide): UniformDesign {
  const k = NATION_KITS[code];
  const [crown, brim, cap, capColor, capRim] = k.cap;
  const japan = code === 'JPN';
  const [ink, rim, num, numRim] = side === 'HOME' ? k.home[1] : k.away[4];
  const [awayShirt, awayEdge, panel, panelTrim] = k.away;
  const line = side === 'HOME' ? k.home[0] : panel || awayEdge;
  const letters: UniformKit = {
    chest: k.chest, font: k.font, ink, rim, num, numRim, cap, capColor, capRim,
    edge: side === 'AWAY' || japan ? awayEdge : line,
    twin: japan && side === 'HOME' ? '#26305c' : '', sash: japan && side === 'AWAY' ? '#d3202f' : '',
  };
  // ホームは、襟・前立て・袖口の線（日本だけは2本1組の縦じま）。ビジターは、襟・袖口の線と、脇の色
  const lines = side === 'HOME' ? (japan ? 'D1000100' : 'N1100100') : panel ? 'N10001T0' : 'N1000100';
  return {
    style: kitStyle(lines, side === 'AWAY' ? panelTrim : '', letters),
    capColor: crown, capBrimColor: brim, helmetColor: crown, shirtColor: side === 'HOME' ? PANTS : awayShirt, pantsColor: PANTS, underShirtColor: k.under,
    accentLineColor: line, socksType: 'PLAIN', socksBaseColor: k.under, socksLineColor: line, numberColor: num,
  };
}

const made = new Map<string, UniformDesign>();
/** 国の代表のユニフォーム。同じ国と種類なら、いつも同じ物を返す */
export function nationUniform(code: string, side: WearSide = 'HOME'): UniformDesign {
  const key = `${code}/${side}`;
  let u = made.get(key);
  if (!u) made.set(key, (u = build(code, side)));
  return u;
}
