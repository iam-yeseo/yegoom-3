import { simulateRun, type SubwayCourse, type SubwayInput, type SubwayResult } from '../shared/subway-engine';

/** A brake plan for tests: B5 at the last tick that still stops short of the
 * mark, then one notch eased near the end to roll the remaining distance.
 * Returns the first plan found that stops within a centimetre of the mark, or
 * else the closest one. */
export function planStop(course: SubwayCourse): { inputs: SubwayInput[]; result: SubwayResult } {
  let low = 0, high = course.limitTicks;
  while (low < high) {
    const middle = (low + high + 1) >> 1, result = simulateRun(course, [[middle, 5]]);
    if (result.kind !== 'pass' && result.errorCm <= 0) low = middle; else high = middle - 1;
  }
  let best: { inputs: SubwayInput[]; result: SubwayResult } = { inputs: [[low, 5]], result: simulateRun(course, [[low, 5]]) };
  // The train is at most one tick's travel short (about 20cm), so easing in
  // its last seconds is enough: searched backwards from the stop.
  for (let ease = best.result.ticks - 1; ease > low && ease > best.result.ticks - 400 && Math.abs(best.result.errorCm) > 1; ease--) {
    for (const notch of [4, 3, 2]) {
      const inputs: SubwayInput[] = [[low, 5], [ease, notch]], result = simulateRun(course, inputs);
      if (result.kind === 'stop' && Math.abs(result.errorCm) < Math.abs(best.result.errorCm)) best = { inputs, result };
    }
  }
  return best;
}
/** The first single-notch brake tick (with `notch`) whose stop is `kind` and satisfies `accept`. */
export function findStop(course: SubwayCourse, notch: number, accept: (result: SubwayResult) => boolean): SubwayInput[] {
  for (let tick = 0; tick < course.limitTicks; tick++) {
    const inputs: SubwayInput[] = [[tick, notch]];
    if (accept(simulateRun(course, inputs))) return inputs;
  }
  throw new Error('no such stop');
}
