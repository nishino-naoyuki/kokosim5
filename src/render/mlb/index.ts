import type { MlbPark } from './kit';
import { AL_EAST } from './alEast';
import { AL_CENTRAL } from './alCentral';
import { AL_WEST } from './alWest';
import { NL_EAST } from './nlEast';
import { NL_CENTRAL } from './nlCentral';
import { NL_WEST } from './nlWest';
import { FUKUOKA } from './fukuoka';
import type { StadiumSpec } from '../stadium';

export type { MlbPark } from './kit';

/** 2026年の大リーグ30球団の本拠地。ア・リーグ、ナ・リーグの順（それぞれ東・中・西地区） */
export const MLB_PARKS: readonly MlbPark[] = [...AL_EAST, ...AL_CENTRAL, ...AL_WEST, ...NL_EAST, ...NL_CENTRAL, ...NL_WEST];

const byName = new Map(MLB_PARKS.map((p) => [p.spec.name, p]));

export const mlbPark = (name: string): MlbPark | undefined => byName.get(name);

/** 将来用に作ってある国内のプロ球場。大リーグと同じく、球場ビューだけで使い、試合の会場には選ばない */
export const FUTURE_PARKS: readonly MlbPark[] = [FUKUOKA];

const future = new Map(FUTURE_PARKS.map((p) => [p.spec.name, p]));

/** 大リーグと同じ作り方をする球場か */
export const isParkKind = (spec: StadiumSpec): boolean => spec.kind === 'MLB' || spec.kind === 'FUTURE';

/** 大リーグと同じ作り方をする球場の、形と色の一式。ほかの球場は undefined */
export const parkOf = (spec: StadiumSpec): MlbPark | undefined => (spec.kind === 'MLB' ? byName : spec.kind === 'FUTURE' ? future : undefined)?.get(spec.name);
