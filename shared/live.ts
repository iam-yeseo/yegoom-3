/**
 * Rules an operator can change while the service runs.
 *
 * `live('catchmind', {...})` in shared/balance.ts (and the other rule files) keeps the usual
 * constant object, but every read goes through the rows the operator saved (`console_settings`).
 * The Worker loads the rows once per version (worker/console.ts), a browser gets the current
 * public values with its bootstrap, and with no rows at all each rule is its written default.
 *
 * A row is one value from one moment on, so the rules of any moment can be read back with
 * `rulesAt(RULES, at)`. That is how a board, a ticket or a round that is already running keeps the
 * rules it started with: ask for the rules at its own start.
 *
 * Do not take a changeable value out of a live object at module level: it would stay at its default.
 */
export type Live<T> = T extends number ? number : T extends boolean ? boolean : T extends string | null | undefined ? T
  : { [K in keyof T]: Live<T[K]> };
/** `key` is `<group>.<path>`, `at` the first millisecond it counts from. Rows must be in the order they apply. */
export interface LiveRow { key: string; at: number; value: unknown }

const groups = new Map<string, { base: object; rows: LiveRow[]; made: object[] }>();
const names = new WeakMap<object, string>();
/** Kept whole: a screen's own rules may be loaded long after the saved values came. */
let saved: readonly LiveRow[] = [];
const rowsOf = (group: string) => saved.filter(row => row.key.startsWith(`${group}.`));

export function live<const T extends object>(group: string, base: T): Live<T> {
  const entry = { base, rows: rowsOf(group), made: [base] as object[] };
  groups.set(group, entry);
  const proxy = new Proxy(base, { get: (_, key) => Reflect.get(rulesOf(group, Date.now()), key) });
  names.set(proxy, group);
  return proxy as unknown as Live<T>;
}

/** Replace every saved value. Sorted here, so callers may pass them in any order. */
export function setLiveRows(rows: readonly LiveRow[]): void {
  saved = [...rows].sort((a, b) => a.at - b.at);
  for (const [group, entry] of groups) {
    entry.rows = rowsOf(group);
    entry.made = [entry.base];
  }
}

const write = (target: unknown, path: string[], value: unknown): unknown => {
  const [head, ...rest] = path;
  if (head === undefined) return value;
  const copy = (Array.isArray(target) ? [...target] : { ...target as object }) as Record<string, unknown>;
  copy[head] = write(copy[head], rest, value);
  return copy;
};
function rulesOf(group: string, at: number): object {
  const entry = groups.get(group)!;
  let count = entry.rows.length;
  while (count && entry.rows[count - 1]!.at > at) count--;
  for (let index = entry.made.length; index <= count; index++) {
    const row = entry.rows[index - 1]!;
    entry.made.push(write(entry.made[index - 1], row.key.slice(group.length + 1).split('.'), row.value) as object);
  }
  return entry.made[count]!;
}

/** The plain rules in force at `at`. Hold on to the result to keep one set of rules through a whole request. */
export function rulesAt<T extends object>(rules: T, at: number): T {
  return rulesOf(names.get(rules)!, at) as T;
}
/** What `key` is at `at`, or what it is when nobody changed it (`at` left out). */
export function liveValue(key: string, at?: number): unknown {
  const [group, ...path] = key.split('.');
  const entry = groups.get(group!);
  if (!entry) return undefined;
  return path.reduce<unknown>((value, part) => (value as Record<string, unknown> | undefined)?.[part],
    at === undefined ? entry.base : rulesOf(group!, at));
}
/** Every moment a group's rules changed, oldest first, starting with the written defaults at 0. */
export function changesOf<T extends object>(rules: T): { at: number; rules: T }[] {
  const group = names.get(rules)!, { base, rows } = groups.get(group)!;
  return [{ at: 0, rules: base as T }, ...[...new Set(rows.map(row => row.at))].map(at => ({ at, rules: rulesOf(group, at) as T }))];
}
/** Every saved value of every group, in the order they apply. */
export const liveRows = (): readonly LiveRow[] => saved;
