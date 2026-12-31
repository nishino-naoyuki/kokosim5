import { CAMP_NEWS } from './campNews';
import { DAILY } from './daily';
import { TRAIT_NEWS } from './traitNews';
import type { Happening } from './types';
import { VISITORS } from './visitors';
import { WINTER } from './winter';

export const HAPPENINGS: readonly Happening[] = [...VISITORS, ...CAMP_NEWS, ...WINTER, ...DAILY, ...TRAIT_NEWS];
export const HAPPENING_BY_ID: ReadonlyMap<string, Happening> = new Map(HAPPENINGS.map((h) => [h.id, h]));
