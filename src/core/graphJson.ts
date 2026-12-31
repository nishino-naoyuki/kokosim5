/**
 * 参照のつながりを保ったまま、データを文字にする。
 *
 * ふつうの JSON では、同じ選手を指す2か所（打順とベンチなど）が別々の写しになり、Map と undefined も消える。
 * ここでは、オブジェクトを1つずつ表に並べて番号で指すので、読み込んだあとも同じものは同じものになる。
 */
type Cell = null | boolean | number | string | [number] | ['u'] | ['n', string];
type Row = { o: Record<string, Cell> } | { a: Cell[] } | { m: [Cell, Cell][] } | { s: Cell[] };

export function toGraphJson(root: unknown): string {
  const rows: Row[] = [];
  const seen = new Map<object, number>();
  const cell = (v: unknown): Cell => {
    if (v === undefined) return ['u'];
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
    if (typeof v === 'number') return Number.isFinite(v) && !Object.is(v, -0) ? v : ['n', Object.is(v, -0) ? '-0' : String(v)];
    if (typeof v !== 'object') throw new Error(`保存できない値です: ${typeof v}`);
    const known = seen.get(v);
    if (known !== undefined) return [known];
    const at = rows.length;
    seen.set(v, at);
    rows.push({ a: [] });
    if (Array.isArray(v)) rows[at] = { a: v.map(cell) };
    else if (v instanceof Map) rows[at] = { m: [...v].map(([k, x]) => [cell(k), cell(x)]) };
    else if (v instanceof Set) rows[at] = { s: [...v].map(cell) };
    else {
      const proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null) throw new Error(`保存できない値です: ${proto.constructor?.name}`);
      rows[at] = { o: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cell(x)])) };
    }
    return [at];
  };
  const top = cell(root);
  return JSON.stringify([top, rows]);
}

export function fromGraphJson(text: string): unknown {
  const [top, rows] = JSON.parse(text) as [Cell, Row[]];
  const made: unknown[] = rows.map((r) => ('a' in r ? [] : 'm' in r ? new Map() : 's' in r ? new Set() : {}));
  const value = (c: Cell): unknown => {
    if (!Array.isArray(c)) return c;
    if (c[0] === 'u') return undefined;
    if (c[0] === 'n') return Number(c[1]);
    if (!(c[0] in made)) throw new Error('つながりが切れています');
    return made[c[0]];
  };
  rows.forEach((r, i) => {
    const at = made[i];
    if ('a' in r) for (const c of r.a) (at as unknown[]).push(value(c));
    else if ('m' in r) for (const [k, v] of r.m) (at as Map<unknown, unknown>).set(value(k), value(v));
    else if ('s' in r) for (const c of r.s) (at as Set<unknown>).add(value(c));
    else for (const [k, c] of Object.entries(r.o)) (at as Record<string, unknown>)[k] = value(c);
  });
  return value(top);
}
