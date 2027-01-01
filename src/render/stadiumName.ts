import { STADIUM_ALIAS_TEXT } from '../data/stadiumAliases';

const ALIASES: ReadonlyMap<string, string> = new Map(STADIUM_ALIAS_TEXT.trim().split('\n').map((line) => {
  const at = line.indexOf('=');
  return [line.slice(0, at), line.slice(at + 1)] as const;
}));

/** 画面に出す球場の名前。実在しない球場は、そのままの名前を使う */
export const stadiumName = (spec: string | { name: string }): string => {
  const name = typeof spec === 'string' ? spec : spec.name;
  return ALIASES.get(name) ?? name;
};
