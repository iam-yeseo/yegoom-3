import { describe, expect, it } from 'vitest';
import { keepServerOffset, offsetFromAnswer } from '../src/clock';

const at = (iso: string) => Date.parse(iso);

describe('server clock offset', () => {
  it('keeps counting after the stamp it was measured from grows old', () => {
    // The server says 09:00:00 while the device reads 08:59:58: offset +2s.
    const stamp = '2026-11-24T00:00:00.000Z';
    let kept = keepServerOffset(null, stamp, at('2026-11-23T23:59:58.000Z'));
    expect(kept.offset).toBe(2000);
    // The same stamp re-renders 5 and 90 seconds later (a ticking countdown).
    for (const device of ['2026-11-23T23:59:59.000Z', '2026-11-24T00:00:03.000Z', '2026-11-24T00:01:28.000Z']) {
      kept = keepServerOffset(kept, stamp, at(device));
      expect(kept.offset).toBe(2000);
      expect(at(device) + kept.offset).toBe(at(device) + 2000);
    }
  });

  it('ignores sub-second jitter from fresh stamps but follows a real clock change', () => {
    let kept = keepServerOffset(null, '2026-11-24T00:00:00.000Z', at('2026-11-24T00:00:00.000Z'));
    kept = keepServerOffset(kept, '2026-11-24T00:00:10.400Z', at('2026-11-24T00:00:10.000Z'));
    expect(kept.offset).toBe(0);
    kept = keepServerOffset(kept, '2026-11-24T00:00:20.000Z', at('2026-11-24T00:00:15.000Z'));
    expect(kept.offset).toBe(5000);
  });

  it('uses the device clock without a stamp or with an unreadable one', () => {
    expect(keepServerOffset(null, undefined, 1234).offset).toBe(0);
    expect(keepServerOffset(null, 'not a date', 1234).offset).toBe(0);
  });
});

describe('server clock offset from a timed answer', () => {
  const sent = at('2026-10-30T14:55:00.000Z');

  it('takes the middle of the first answer\'s time on the way', () => {
    // Sent at 23:55:00.000, back at 23:55:00.200; the server, 2s ahead, wrote 23:55:02.100.
    expect(offsetFromAnswer(null, '2026-10-30T14:55:02.100Z', sent, sent + 200)).toBe(2000);
  });

  it('keeps a known offset that fits the answer, and follows one that does not', () => {
    // The answer allows 1,900..2,100: 2,050 fits and stays.
    expect(offsetFromAnswer(2050, '2026-10-30T14:55:02.100Z', sent, sent + 200)).toBe(2050);
    // The device clock was set forward a minute: nothing near the old offset fits any more.
    expect(offsetFromAnswer(2000, '2026-10-30T14:55:02.100Z', sent + 60_000, sent + 60_200)).toBe(-57_900);
    expect(offsetFromAnswer(2000, '2026-10-30T14:55:02.100Z', sent - 60_000, sent - 59_800)).toBe(61_900);
  });

  it('does not set the clock back for an answer that arrives long after it was written', () => {
    // Asked at 23:55:00, answered at once, but read at 00:00:05 (the tab slept in between).
    const received = at('2026-10-30T15:00:05.000Z');
    expect(offsetFromAnswer(0, '2026-10-30T14:55:00.020Z', sent, received)).toBe(0);
    expect(received + offsetFromAnswer(0, '2026-10-30T14:55:00.020Z', sent, received)).toBeGreaterThanOrEqual(at('2026-10-30T15:00:00.000Z'));
    // Taken alone it can only be placed somewhere in those five minutes.
    expect(offsetFromAnswer(null, '2026-10-30T14:55:00.020Z', sent, received)).toBe(-152_480);
  });

  it('goes by the arrival when the device clock ran backwards meanwhile, and keeps what it has for an unreadable time', () => {
    expect(offsetFromAnswer(null, '2026-10-30T14:55:00.000Z', sent, sent - 500)).toBe(500);
    expect(offsetFromAnswer(1234, 'not a date', sent, sent + 100)).toBe(1234);
    expect(offsetFromAnswer(null, 'not a date', sent, sent + 100)).toBe(0);
  });
});
