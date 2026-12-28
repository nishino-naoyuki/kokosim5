import type { MlbPark } from './kit';
import { AL_EAST } from './alEast';
import { AL_CENTRAL } from './alCentral';
import { AL_WEST } from './alWest';
import { NL_EAST } from './nlEast';
import { NL_CENTRAL } from './nlCentral';
import { NL_WEST } from './nlWest';

export type { MlbPark } from './kit';

/** 2026年の大リーグ30球団の本拠地。ア・リーグ、ナ・リーグの順（それぞれ東・中・西地区） */
export const MLB_PARKS: readonly MlbPark[] = [...AL_EAST, ...AL_CENTRAL, ...AL_WEST, ...NL_EAST, ...NL_CENTRAL, ...NL_WEST];

const byName = new Map(MLB_PARKS.map((p) => [p.spec.name, p]));

export const mlbPark = (name: string): MlbPark | undefined => byName.get(name);
