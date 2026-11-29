import { simulateRun, type SubwayCourse, type SubwayInput, type SubwayResult } from '../shared/subway-engine';

/** A brake plan for tests: B5 at the last tick that still stops short of the
 * mark, then one notch eased near the end to roll the remaining distance.
 * Returns the plan that stops closest to the mark. */
export function planStop(course: SubwayCourse): { inputs: SubwayInput[]; result: SubwayResult } {
  let low = 0, high = course.limitTicks;
  while (low < high) {
    const middle = (low + high + 1) >> 1, result = simulateRun(course, [[middle, 5]]);
    if (result.kind !== 'pass' && result.errorCm <= 0) low = middle; else high = middle - 1;
  }
  let best: { inputs: SubwayInput[]; result: SubwayResult } = { inputs: [[low, 5]], result: simulateRun(course, [[low, 5]]) };
  for (let ease = low + 1; ease < best.result.ticks && best.result.errorCm !== 0; ease++) {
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
