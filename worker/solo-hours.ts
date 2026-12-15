import { subwaySlot, subwaySlotStart } from '../shared/balance';
import { SWITCHES, type SwitchId } from '../shared/game-switches';
import { SOLO_TARGETS, defaultOperation, validateOperation, type SoloHours, type SoloTarget } from '../shared/operation-settings';
import { soloHourList } from '../shared/solo-hours';
import { kstDate, kstTimestamp } from './rules';

export interface SoloWindow { slot: number; slotStart: number; nextSlotAt: number; hours: SoloHours }
export type SoloWindows = Record<SoloTarget, SoloWindow>;
type Row = { target: string; effective_from: string | null; settings_json: string | null };
const HOUR = 3_600_000, DAY = 24 * HOUR;

// Preserve the three-hour IDs and seeds of existing sets. Other opening
// hours use a separate range and depend only on the instant, never on how
// often the game opens or what time the next set is due.
const EXTRA = 0x1000000;
const OFFSETS = Object.fromEntries(SOLO_TARGETS.map(game => [game, defaultOperation(game).startHour])) as Record<SoloTarget, number>;
function slotId(game: SoloTarget, start: number) {
  if (game === 'subway') return subwaySlot(start);
  const hour = start / HOUR, legacy = (hour - OFFSETS[game]) / 3;
  return Number.isInteger(legacy) ? legacy : EXTRA + hour;
}
export function soloSlotStart(game: SoloTarget, slot: number) {
  if (game === 'subway') return subwaySlotStart(slot);
  return (slot >= EXTRA ? slot - EXTRA : slot * 3 + OFFSETS[game]) * HOUR;
}

/** There can be at most one revision on each KST date. The three most
 * recent through tomorrow therefore also cover today and yesterday. */
const HOURS_SQL = `SELECT target, effective_from, settings_json FROM operation_settings
  WHERE target = ? AND effective_from <= ? ORDER BY effective_from DESC LIMIT 3`;

function windowFor(rows: Row[], game: SoloTarget, now: number): SoloWindow {
  const today = kstDate(new Date(now)), midnight = kstTimestamp(today, '00:00:00');
  const rulesOn = (date: string) => {
    const row = rows.filter(row => row.target === game && row.effective_from && row.effective_from <= date)
      .sort((a, b) => b.effective_from!.localeCompare(a.effective_from!))[0];
    if (!row?.settings_json) return defaultOperation(game);
    const result = validateOperation(game, JSON.parse(row.settings_json));
    if ('error' in result) throw new Error(result.error);
    return result.settings;
  };
  const hours = rulesOn(today);
  const openings = soloHourList(hours).map(hour => midnight + hour * HOUR);
  const previous = openings.filter(at => at <= now).at(-1);
  const slotStart = previous ?? midnight - DAY + soloHourList(rulesOn(kstDate(new Date(now - DAY)))).at(-1)! * HOUR;
  const nextSlotAt = openings.find(at => at > now) ?? midnight + DAY + rulesOn(kstDate(new Date(now + DAY))).startHour * HOUR;
  return { slot: slotId(game, slotStart), slotStart, nextSlotAt, hours };
}

export async function readSoloWindow(db: D1Database, game: SoloTarget, now: number): Promise<SoloWindow> {
  const rows = await db.prepare(HOURS_SQL).bind(game, kstDate(new Date(now + DAY))).all<Row>();
  return windowFor(rows.results, game, now);
}

/** One indexed lookup per game, up to three revisions each. Feed the
 * list as JSON to stay within D1's five-term compound SELECT limit. */
export async function readHomeSchedule(db: D1Database, now: number): Promise<{ windows: SoloWindows; gamesOff: SwitchId[] }> {
  const tomorrow = kstDate(new Date(now + DAY));
  const rows = (await db.prepare(`SELECT s.target, s.effective_from, s.settings_json
    FROM json_each(?) AS game CROSS JOIN operation_settings AS s
    WHERE s.target = game.value AND s.effective_from IN (
      SELECT effective_from FROM operation_settings
      WHERE target = game.value AND effective_from <= ? ORDER BY effective_from DESC LIMIT 3
    ) UNION ALL SELECT game_id, NULL, NULL FROM game_switches WHERE enabled = 0`)
    .bind(JSON.stringify(SOLO_TARGETS), tomorrow).all<Row>()).results;
  const windows = Object.fromEntries(SOLO_TARGETS.map(game => [game, windowFor(rows, game, now)])) as SoloWindows;
  const off = new Set(rows.filter(row => row.effective_from === null).map(row => row.target));
  return { windows, gamesOff: SWITCHES.map(item => item.id).filter(id => off.has(id)) };
}
