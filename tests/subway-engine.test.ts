import { describe, expect, it } from 'vitest';
import { SUBWAY_RULES, subwayDeadline, subwayGold, subwaySlot, subwaySlotStart } from '../shared/balance';
import {
  EB_NOTCH, SUBWAY_ROUTES, SUBWAY_STATIONS, SUBWAY_TICK_MS, SUBWAY_WORLD, cleanSubwayInputs, simulateRun, subwayCourse, subwayErrorLabel, subwayReason,
  subwayResult, subwayStart, subwayStep, subwayTimetable, type SubwayInput,
} from '../shared/subway-engine';
import { subwayHour } from '../src/subway/summary';
import { planStop } from './subway-plan';

const SLOT = subwaySlot(Date.parse('2026-11-29T15:20:00+09:00'));
const COURSES = Array.from({ length: 48 }, (_, i) => subwayCourse(SLOT + i));

describe('subway slots and gold', () => {
  it('opens a slot on every KST hour', () => {
    expect(subwaySlotStart(SLOT)).toBe(Date.parse('2026-11-29T15:00:00+09:00'));
    expect(subwaySlot(Date.parse('2026-11-29T15:59:59+09:00'))).toBe(SLOT);
    expect(subwaySlot(Date.parse('2026-11-29T16:00:00+09:00'))).toBe(SLOT + 1);
    expect(subwayDeadline(SLOT)).toBe(Date.parse('2026-11-29T16:10:00+09:00'));
  });
  it('pays by the distance from the stop mark, either side of it', () => {
    expect([0, 1, 10, 11, 30, 31, 100, 101, 300, 301, 4000].map(cm => subwayGold('stop', cm))).toEqual([3000, 1500, 1500, 1000, 1000, 500, 500, 100, 100, 50, 50]);
    expect([-1, -10, -11, -300, -301].map(cm => subwayGold('late', cm))).toEqual([1500, 1500, 1000, 100, 50]);
    expect(subwayGold('pass', 0)).toBe(SUBWAY_RULES.otherGold);
  });
  it('words a stop for the ledger', () => {
    expect([subwayErrorLabel(0), subwayErrorLabel(12), subwayErrorLabel(-1234)]).toEqual(['0cm', '+12cm', '−1,234cm']);
    expect(subwayReason('stop', -3)).toBe('초속 0cm · 정지위치 −3cm');
    expect(subwayReason('pass', 5012)).toBe('초속 0cm · 무정차 통과');
  });
});

describe('subway timetable', () => {
  const midnight = Date.parse('2026-12-01T00:00:00+09:00');
  const hour = SUBWAY_RULES.slotMs;
  it('keeps every original hourly line, including the shift at midnight', () => {
    for (let i = 0; i < 72; i++) {
      const now = midnight + i * hour;
      const { departures } = subwayTimetable(now);
      expect(departures.map(d => d.line)).toEqual(departures.map(d => subwayCourse(d.slot).line));
      expect(departures[0]!.slot).toBe(subwaySlot(now));
      expect(departures[1]!.slot).toBe(subwaySlot(now) + 1);
      expect(new Set(departures.map(d => d.line)).size).toBe(6);
    }
  });
  it('shows six distinct visits at one train per day with dates, while keeping hourly physics', () => {
    const now = midnight + 9 * hour;
    const { departures } = subwayTimetable(now, [{ effectiveFrom: '2026-12-01', settings: { startHour: 9, intervalHours: 24 } }]);
    expect(new Set(departures.map(d => d.line)).size).toBe(6);
    for (const [index, { slot, line }] of departures.entries()) {
      expect(slot).toBe(subwaySlot(now) + index * 24);
      const original = subwayCourse(slot), adjusted = subwayCourse(slot, line);
      expect(adjusted.route.underground).toBe(index % 2 === 1);
      expect(adjusted).toEqual({ ...original, route: adjusted.route, line, station: adjusted.station });
    }
    expect(departures.map(({ slot }) => subwayHour(subwaySlotStart(slot), now))).toEqual([
      '09시', '내일 09시', '12/3 09시', '12/4 09시', '12/5 09시', '12/6 09시',
    ]);
  });
  it('never skips a scheduled opening or repeats a line in the preview across changes', () => {
    const changes = [
      { effectiveFrom: '2026-12-01', settings: { startHour: 9, intervalHours: 5 } },
      { effectiveFrom: '2026-12-02', settings: { startHour: 12, intervalHours: 6 } },
      { effectiveFrom: '2026-12-03', settings: { startHour: 7, intervalHours: 24 } },
    ];
    const openings = [-1, 9, 14, 19, 36, 42, 55, 79];
    for (const [index, offset] of openings.slice(0, -1).entries()) {
      const now = midnight + offset * hour;
      const { departures } = subwayTimetable(now, changes);
      expect(departures[0]!.slot).toBe(subwaySlot(now));
      expect(departures[1]!.slot).toBe(subwaySlot(midnight) + openings[index + 1]!);
      expect(departures[0]!.line % 2).toBe((index + 1) % 2);
      expect(new Set(departures.map(d => d.line)).size).toBe(6);
    }
  });
});

describe('subway courses', () => {
  it('gives every player of an hour the same course and changes it by the hour', () => {
    expect(subwayCourse(SLOT)).toEqual(subwayCourse(SLOT));
    const day = SLOT - SLOT % 24;
    expect(new Set(Array.from({ length: 24 }, (_, i) => subwayCourse(day + i).station)).size).toBe(SUBWAY_STATIONS.length);
    expect(subwayCourse(day).station).not.toBe(subwayCourse(day + 24).station);
    for (const course of COURSES) {
      expect(course.speedKmh).toBeGreaterThanOrEqual(60);
      expect(course.speedKmh).toBeLessThanOrEqual(80);
      expect(Math.abs(course.grade)).toBeLessThanOrEqual(6);
      expect(Number.isInteger(course.distance)).toBe(true);
      // The whole platform lies ahead of the start.
      expect(course.distance).toBeGreaterThan(SUBWAY_WORLD.platformBefore + 100);
    }
  });
  it('alternates three surface and three tunnel routes even at KST midnight', () => {
    const midnight = subwaySlot(Date.parse('2026-11-29T00:00:00+09:00'));
    expect(SUBWAY_ROUTES.filter(route => route.underground)).toHaveLength(3);
    expect(new Set(SUBWAY_ROUTES.map(route => route.id)).size).toBe(6);
    const visits = Array.from({ length: 72 }, (_, i) => subwayCourse(midnight + i));
    for (const [i, course] of visits.entries()) {
      expect(course.route.underground).toBe(i % 2 === 1);
      expect(course.route.station).toBe(course.station);
      expect(SUBWAY_ROUTES[course.line]).toBe(course.route);
    }
    for (let i = 0; i < visits.length; i += 6) {
      expect(new Set(visits.slice(i, i + 6).map(course => course.station)).size).toBe(6);
    }
    expect(new Set([visits[0], visits[24], visits[48]].map(course => course.station)).size).toBe(3);
  });
  it('keeps the original braking course for a set started before the remaster', () => {
    expect(subwayCourse(498870)).toMatchObject({ speedKmh: 62, grade: 0, distance: 445, limitTicks: 4320, maxTicks: 10320 });
  });
  it('can be stopped within a few centimetres on every course, inside the time limit', () => {
    for (const course of COURSES) {
      const { result } = planStop(course);
      expect(result.kind).toBe('stop');
      expect(Math.abs(result.errorCm)).toBeLessThanOrEqual(3);
      expect(result.ticks).toBeLessThan(course.limitTicks);
    }
  });
});

describe('subway physics', () => {
  const course = COURSES[0]!;
  it('runs through the station when the brake is never touched', () => {
    const result = simulateRun(course, []);
    expect(result.kind).toBe('pass');
    expect(result.errorCm).toBeGreaterThanOrEqual(SUBWAY_WORLD.passBeyond * 100);
    expect(result.ticks).toBeLessThan(course.limitTicks);
  });
  it('stops shorter with a stronger notch and builds the brake gradually', () => {
    const stops = [1, 3, 5, 7, EB_NOTCH].map(notch => simulateRun(course, [[0, notch]]).x);
    expect([...stops].sort((a, b) => b - a)).toEqual(stops);
    const state = subwayStart(course);
    state.notch = 7;
    subwayStep(state, course);
    expect(state.brake).toBeCloseTo(SUBWAY_WORLD.jerk * SUBWAY_TICK_MS / 1000, 10);
    for (let i = 0; i < 200; i++) subwayStep(state, course);
    expect(state.brake).toBeCloseTo(SUBWAY_WORLD.decel[7]!, 10);
    // Releasing takes time too.
    state.notch = 0;
    subwayStep(state, course);
    expect(state.brake).toBeGreaterThan(SUBWAY_WORLD.decel[6]!);
  });
  it('a climb helps the brake and a descent works against it', () => {
    const stop = (grade: number) => simulateRun({ ...course, grade }, [[0, 4]]).x;
    expect(stop(6)).toBeLessThan(stop(0));
    expect(stop(-6)).toBeGreaterThan(stop(0));
  });
  it('applies the emergency brake after the time limit, whatever the handle says', () => {
    const crawl: SubwayInput[] = [[0, 7], [course.limitTicks - 3000, 0]];
    const flat = { ...course, grade: 0 };
    const result = simulateRun(flat, crawl);
    expect(result.kind).toBe('late');
    expect(result.ticks).toBeGreaterThan(flat.limitTicks);
    expect(result.ticks).toBeLessThan(flat.maxTicks);
  });
  it('steps to the same result as a whole simulation, and ignores moves after the stop', () => {
    const { inputs, result } = planStop(course);
    const state = subwayStart(course);
    let next = 0;
    while (!state.done) {
      while (next < inputs.length && inputs[next]![0] <= state.tick) state.notch = inputs[next++]![1];
      subwayStep(state, course);
    }
    expect(subwayResult(state, course)).toEqual(result);
    expect(simulateRun(course, [...inputs, [result.ticks + 5, 0]])).toEqual(result);
    const stopped = { ...state };
    subwayStep(state, course);
    expect(state).toEqual(stopped);
  });
});

describe('subway input records', () => {
  const course = COURSES[0]!;
  it('accepts whole ticks in rising order with real notches only', () => {
    expect(cleanSubwayInputs([[0, 3], [10, 0], [course.maxTicks, EB_NOTCH]], course)).toEqual([[0, 3], [10, 0], [course.maxTicks, EB_NOTCH]]);
    expect(cleanSubwayInputs([], course)).toEqual([]);
    for (const bad of [null, 'x', [[0]], [[0, 9]], [[0, -1]], [[-1, 1]], [[1.5, 1]], [[5, 1], [5, 2]], [[6, 1], [5, 2]], [[course.maxTicks + 1, 1]], [[0, 1, 2]], [{ tick: 0, notch: 1 }],
      Array.from({ length: SUBWAY_WORLD.maxInputs + 1 }, (_, i) => [i, 1])]) {
      expect(cleanSubwayInputs(bad, course)).toBeNull();
    }
  });
});
