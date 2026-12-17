import { LOTTO_RULES } from './balance';

/** The first receipt keeps the original request ID. A colon cannot occur in a
 * client request ID, so later receipts cannot collide with another purchase. */
export function ticketRequestId(requestId: string, index: number): string {
  return index === 0 ? requestId : `${requestId}:${String(index).padStart(2, '0')}`;
}

function combinations(n: number, k: number): number {
  let count = 1;
  for (let i = 1; i <= k; i++) count = count * (n + 1 - i) / i;
  return count;
}

/** Decode a zero-based index in the sorted list of all possible lines. */
function lineAt(index: number): number[] {
  const line: number[] = [];
  for (let value = 1; value <= LOTTO_RULES.maxNumber; value++) {
    const withValue = combinations(LOTTO_RULES.maxNumber - value, LOTTO_RULES.pickCount - line.length - 1);
    if (index < withValue) line.push(value);
    else index -= withValue;
    if (line.length === LOTTO_RULES.pickCount) return line;
  }
  throw new RangeError('Invalid lotto combination index');
}

/** Keep the player's sorted line, then sample distinct automatic lines. A
 * partial Fisher–Yates shuffle only stores the positions touched in this batch,
 * so even a constant random source picks a different combination each time. */
export function lottoLines(first: number[], quantity: number, randomInt: (max: number) => number): number[][] {
  const lines = [first];
  let remaining = combinations(LOTTO_RULES.maxNumber, LOTTO_RULES.pickCount);
  if (quantity > remaining) throw new RangeError('Not enough distinct lotto lines');
  const swaps = new Map<number, number>();
  while (lines.length < quantity) {
    const position = randomInt(remaining);
    const line = lineAt(swaps.get(position) ?? position);
    remaining--;
    swaps.set(position, swaps.get(remaining) ?? remaining);
    if (!line.every((value, i) => value === first[i])) lines.push(line);
  }
  return lines;
}
