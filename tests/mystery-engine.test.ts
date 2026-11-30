import { describe, expect, it } from 'vitest';
import { createRun, endingOf, parseAction, totalsOf, transition, useKey } from '../shared/mystery/engine';
import type { MysteryAction, MysteryRun, Outcome } from '../shared/mystery/types';
import { EP01_RULES as rules } from '../shared/mystery/ep01';
import { EP01 } from '../src/mystery/episodes/ep01.public';

const fresh = () => createRun(rules, { runId: 'run-1', ownerKey: 'tester', now: 1 });
/** Applies actions in order, expecting each one to be accepted. */
function play(run: MysteryRun, ...actions: MysteryAction[]): MysteryRun {
  for (const action of actions) {
    const next = transition(run, action, rules);
    expect(next.outcome.ok, JSON.stringify(action)).toBe(true);
    run = next.state;
  }
  return run;
}
const refused = (run: MysteryRun, action: MysteryAction): Outcome & { ok: false } => {
  const next = transition(run, action, rules);
  if (next.outcome.ok) throw new Error(`accepted: ${JSON.stringify(action)}`);
  return next.outcome;
};
const inspect = (hotspotId: string): MysteryAction => ({ type: 'inspect', hotspotId });
const code = (puzzleId: 'p1' | 'p2' | 'p5', value: string): MysteryAction => ({ type: 'submitPuzzle', puzzleId, answer: { code: value } });
const statements: MysteryAction[] = rules.suspectIds.map(suspectId => ({ type: 'readStatement', suspectId }));
const deduce = (suspectId: string, clueIds: string[]): MysteryAction => ({ type: 'submitPuzzle', puzzleId: 'p4', answer: { suspectId, clueIds } });
const door = { kind: 'hotspot', id: 'north_door' } as const;

const P1: MysteryAction[] = [inspect('north_clock'), inspect('east_note'), code('p1', '0915'), { type: 'readClue', clueId: 'clue_exit_order' }];
const P2: MysteryAction[] = [inspect('west_books'), inspect('west_note'), code('p2', '427')];
const P4: MysteryAction[] = [inspect('north_case'), inspect('south_suspects'), ...statements, deduce('suspect_bori', ['clue_inventory', 'clue_transfer'])];
const P3: MysteryAction[] = [inspect('east_underdesk'), inspect('south_sofa'), { type: 'combine', itemIds: ['item_uv_body', 'item_battery'] },
  { type: 'useItem', itemId: 'item_uv_ready', target: { kind: 'hotspot', id: 'south_sofa' } }];
const P5: MysteryAction[] = [{ type: 'useItem', itemId: 'item_exit_key', target: door }, code('p5', '3142')];
const FINISH: MysteryAction = { type: 'finish' };

describe('예굼탐정단 engine: routes', () => {
  it('reaches the normal ending by the documented route without the optional puzzle', () => {
    const run = play(fresh(), inspect('north_case'), inspect('south_suspects'), ...statements, ...P1, ...P2,
      deduce('suspect_bori', ['clue_inventory', 'clue_transfer']), ...P5, FINISH);
    expect(run).toMatchObject({ status: 'completed', ending: 'normal' });
    expect(run.inspectedIds).not.toContain('east_underdesk');
    expect(run.solvedPuzzleIds).toEqual(['p1', 'p2', 'p4', 'p5']);
  });
  it('reaches the true ending when the hidden clue is found before leaving', () => {
    const run = play(fresh(), ...P1, ...P2, ...P4, ...P3, ...P5, FINISH);
    expect(run).toMatchObject({ status: 'completed', ending: 'true' });
    expect(run.evidenceIds).toContain('clue_surprise');
  });
  it('reaches both endings with the safe opened before the drawer', () => {
    expect(play(fresh(), ...P2, ...P1, ...P4, ...P5, FINISH).ending).toBe('normal');
    expect(play(fresh(), ...P2, ...P4, ...P1, ...P3, ...P5, FINISH).ending).toBe('true');
  });
  it('lets the lit torch read the note from the notebook as well as on the sofa', () => {
    const run = play(fresh(), ...P1, ...P3.slice(0, 3), { type: 'useItem', itemId: 'item_uv_ready', target: { kind: 'clue', id: 'clue_wrapping_note' } });
    expect(run.evidenceIds).toContain('clue_surprise');
    expect(run.solvedPuzzleIds).toContain('p3');
    expect(run.inventoryIds).toContain('item_uv_ready');
  });
  it('keeps the door unlocked when the player goes back to investigate, then decides the ending on leaving', () => {
    const unlocked = play(fresh(), ...P1, ...P2, ...P4, inspect('east_underdesk'), inspect('south_sofa'), ...P5);
    expect(unlocked.status).toBe('playing');
    expect(endingOf(unlocked, rules)).toBe('normal');
    const later = play(unlocked, P3[2]!, P3[3]!);
    expect(endingOf(later, rules)).toBe('true');
    expect(play(later, FINISH).ending).toBe('true');
  });
  it('has a rule for every hotspot, item and suspect the screens show', () => {
    expect(EP01.hotspots.map(hotspot => hotspot.id).sort()).toEqual(Object.keys(rules.hotspots).sort());
    expect(EP01.hotspots).toHaveLength(12);
    for (const hotspot of EP01.hotspots) expect(rules.hotspots[hotspot.id]!.sceneId).toBe(hotspot.sceneId);
    expect(Object.keys(EP01.items).sort()).toEqual([...rules.itemIds].sort());
    expect(EP01.suspects.map(suspect => suspect.id)).toEqual(rules.suspectIds);
    for (const [id, length] of Object.entries(EP01.codeLength)) {
      const puzzle = rules.puzzles[id as 'p1'];
      expect(puzzle.kind === 'code' && puzzle.answer.length).toBe(length);
    }
  });
});

describe('예굼탐정단 engine: prerequisites', () => {
  it('does not judge a known code before its clues are found, and counts nothing', () => {
    let run = fresh();
    for (const action of [code('p1', '0915'), code('p1', '0000'), code('p2', '427')]) {
      const next = transition(run, action, rules);
      expect(next.outcome).toMatchObject({ ok: false, reason: 'unmet', missing: ['inspected'] });
      expect(next.state).toBe(run);
    }
    run = play(run, inspect('north_clock'));
    expect(refused(run, code('p1', '0915')).reason).toBe('unmet');
    expect(play(run, inspect('east_note'), code('p1', '0915')).solvedPuzzleIds).toEqual(['p1']);
  });
  it('opens the final deduction only with both records and all three statements', () => {
    let run = play(fresh(), ...P2, inspect('south_suspects'), statements[0]!, statements[1]!);
    // Only the transfer slip is held: the stock card cannot even be chosen.
    expect(refused(run, deduce('suspect_bori', ['clue_inventory', 'clue_transfer'])).reason).toBe('not_owned');
    run = play(run, inspect('north_case'));
    expect(refused(run, deduce('suspect_bori', ['clue_inventory', 'clue_transfer']))).toMatchObject({ reason: 'unmet', missing: ['readStatements'] });
    expect(run.wrongAttempts.p4).toBeUndefined();
    expect(play(run, statements[2]!, deduce('suspect_bori', ['clue_transfer', 'clue_inventory'])).solvedPuzzleIds).toContain('p4');
  });
  it('refuses statements before the cards are found', () => {
    expect(refused(fresh(), statements[0]!)).toMatchObject({ reason: 'unmet', missing: ['inspected'] });
  });
  it('needs the key, the card read and the case closed before the door code is judged', () => {
    const ready = play(fresh(), ...P1, ...P2, ...P4);
    expect(refused(ready, code('p5', '3142'))).toMatchObject({ reason: 'unmet', missing: ['usedKeys'] });
    const noCase = play(fresh(), ...P1, ...P2, P5[0]!);
    expect(refused(noCase, code('p5', '3142'))).toMatchObject({ reason: 'unmet', missing: ['solved'] });
    const unread = play(fresh(), ...P1.slice(0, 3), ...P2, ...P4, P5[0]!);
    expect(refused(unread, code('p5', '3142'))).toMatchObject({ reason: 'unmet', missing: ['readClues'] });
    expect(unread.wrongAttempts.p5).toBeUndefined();
  });
  it('cannot use what it does not hold, and cannot finish before the door is open', () => {
    const run = fresh();
    expect(refused(run, { type: 'useItem', itemId: 'item_exit_key', target: door }).reason).toBe('not_owned');
    expect(refused(run, { type: 'readClue', clueId: 'clue_transfer' }).reason).toBe('not_owned');
    expect(refused(run, FINISH).reason).toBe('unmet');
    expect(refused(play(run, ...P1, ...P2, ...P4), FINISH).reason).toBe('unmet');
    // The torch finds nothing on the sofa until the note has been picked up.
    const lit = play(run, ...P1, inspect('east_underdesk'), P3[2]!);
    expect(refused(lit, P3[3]!)).toMatchObject({ reason: 'unmet', missing: ['evidence'] });
  });
  it('rejects ids and answer shapes the episode does not define, leaving the run as it was', () => {
    const run = play(fresh(), inspect('north_clock'), inspect('east_note'));
    const bad: MysteryAction[] = [inspect('north_window'), { type: 'readClue', clueId: 'clue_x' }, { type: 'readStatement', suspectId: 'suspect_x' },
      { type: 'combine', itemIds: ['item_x', 'item_battery'] }, { type: 'useItem', itemId: 'item_x', target: door },
      code('p1', '915'), code('p1', '09150'), code('p1', '09a5'), { type: 'submitPuzzle', puzzleId: 'p1', answer: { suspectId: 'suspect_bori', clueIds: [] } },
      { type: 'submitPuzzle', puzzleId: 'p3', answer: { code: '1' } }, deduce('suspect_x', []), { type: 'requestHint', puzzleId: 'p1', level: 4 as 3 }];
    for (const action of bad) {
      const next = transition(run, action, rules);
      expect(next.outcome.ok, JSON.stringify(action)).toBe(false);
      expect(next.state).toBe(run);
    }
  });
});

describe('예굼탐정단 engine: wrong answers and repeats', () => {
  it('counts a wrong answer once per submission and keeps everything else', () => {
    const before = play(fresh(), inspect('north_clock'), inspect('east_note'), inspect('east_underdesk'));
    const wrong = transition(before, code('p1', '1509'), rules);
    expect(wrong.outcome).toMatchObject({ ok: false, reason: 'wrong' });
    expect(wrong.state).toEqual({ ...before, wrongAttempts: { p1: 1 } });
    expect(play(wrong.state, code('p1', '0915')).wrongAttempts).toEqual({ p1: 1 });
  });
  it('rejects a deduction that names the right person with the wrong records, or the wrong number of them', () => {
    let run = play(fresh(), ...P1, ...P2, ...P4.slice(0, 5), inspect('south_sofa'));
    const tries = [deduce('suspect_bori', ['clue_inventory']), deduce('suspect_bori', ['clue_inventory', 'clue_wrapping_note']),
      deduce('suspect_bori', ['clue_inventory', 'clue_transfer', 'clue_wrapping_note']), deduce('suspect_bori', ['clue_inventory', 'clue_inventory']),
      deduce('suspect_momo', ['clue_inventory', 'clue_transfer']), deduce('suspect_dudu', ['clue_inventory', 'clue_transfer'])];
    for (const attempt of tries) {
      const next = transition(run, attempt, rules);
      expect(next.outcome, JSON.stringify(attempt)).toMatchObject({ ok: false, reason: 'wrong' });
      run = next.state;
    }
    expect(run.wrongAttempts.p4).toBe(tries.length);
    expect(run.evidenceIds).toEqual(expect.arrayContaining(['clue_inventory', 'clue_transfer', 'clue_wrapping_note']));
    expect(play(run, deduce('suspect_bori', ['clue_inventory', 'clue_transfer'])).solvedPuzzleIds).toContain('p4');
  });
  it('never hands out the same item or record twice', () => {
    let run = fresh();
    for (let round = 0; round < 3; round++) run = play(run, inspect('north_case'), inspect('east_underdesk'), inspect('south_sofa'), ...P1, ...P2);
    expect(run.inventoryIds).toEqual(['item_uv_body', 'item_battery', 'item_golden_kuji', 'item_exit_key']);
    expect(run.evidenceIds).toEqual(['clue_inventory', 'clue_wrapping_note', 'clue_exit_order', 'clue_transfer']);
    expect(run.inspectedIds).toHaveLength(new Set(run.inspectedIds).size);
    const again = transition(run, inspect('north_case'), rules);
    expect(again.state).toBe(run);
    expect(again.outcome).toMatchObject({ ok: true, changed: false, gainedEvidence: [] });
    // A solved puzzle ignores further answers, right or wrong.
    expect(transition(run, code('p1', '0000'), rules).state).toBe(run);
    expect(transition(run, code('p1', '0915'), rules).outcome).toMatchObject({ ok: true, changed: false, solved: [] });
  });
  it('keeps both items when a combination does nothing, in either order', () => {
    const run = play(fresh(), ...P1, ...P2, inspect('east_underdesk'));
    for (const itemIds of [['item_battery', 'item_exit_key'], ['item_exit_key', 'item_battery'], ['item_battery', 'item_battery']] as [string, string][]) {
      const next = transition(run, { type: 'combine', itemIds }, rules);
      expect(next.outcome).toMatchObject({ ok: false, reason: 'no_effect' });
      expect(next.state).toBe(run);
    }
    const reversed = play(run, { type: 'combine', itemIds: ['item_battery', 'item_uv_body'] });
    expect(reversed.inventoryIds).toEqual(['item_golden_kuji', 'item_exit_key', 'item_uv_ready']);
    // The parts are gone, so combining again is refused rather than duplicating the torch.
    expect(refused(reversed, { type: 'combine', itemIds: ['item_battery', 'item_uv_body'] }).reason).toBe('not_owned');
  });
  it('keeps an item that is used where it does nothing, and the key and torch after they work', () => {
    const run = play(fresh(), ...P1, ...P2, ...P3.slice(0, 3));
    const miss = transition(run, { type: 'useItem', itemId: 'item_exit_key', target: { kind: 'hotspot', id: 'west_safe' } }, rules);
    expect(miss.outcome).toMatchObject({ ok: false, reason: 'no_effect' });
    expect(miss.state).toBe(run);
    const used = play(run, P5[0]!, P5[0]!, P3[3]!, P3[3]!);
    expect(used.inventoryIds).toEqual(expect.arrayContaining(['item_exit_key', 'item_uv_ready']));
    expect(used.usedItemTargetKeys.filter(key => key === useKey('item_exit_key', door))).toHaveLength(1);
    expect(used.evidenceIds.filter(id => id === 'clue_surprise')).toHaveLength(1);
  });
  it('accepts nothing once the run is completed', () => {
    const done = play(fresh(), ...P1, ...P2, ...P4, inspect('east_underdesk'), inspect('south_sofa'), ...P5, FINISH);
    const after: MysteryAction[] = [inspect('south_photo'), P3[2]!, P3[3]!, code('p5', '0000'), { type: 'requestHint', puzzleId: 'p3', level: 1 }, FINISH];
    for (const action of after) {
      const next = transition(done, action, rules);
      expect(next.outcome).toEqual({ ok: false, reason: 'completed' });
      expect(next.state).toBe(done);
    }
    expect(done.ending).toBe('normal');
  });
});

describe('예굼탐정단 engine: hints and totals', () => {
  it('opens hints one level at a time and never charges for rereading', () => {
    let run = fresh();
    expect(refused(run, { type: 'requestHint', puzzleId: 'p2', level: 2 }).reason).toBe('hint_order');
    const first = transition(run, { type: 'requestHint', puzzleId: 'p2', level: 1 }, rules);
    expect(first.outcome).toMatchObject({ ok: true, changed: true, hint: { puzzleId: 'p2', level: 1, text: rules.hints.p2[0] } });
    run = first.state;
    const reread = transition(run, { type: 'requestHint', puzzleId: 'p2', level: 1 }, rules);
    expect(reread.state).toBe(run);
    expect(reread.outcome).toMatchObject({ ok: true, changed: false, hint: { text: rules.hints.p2[0] } });
    expect(refused(run, { type: 'requestHint', puzzleId: 'p2', level: 3 }).reason).toBe('hint_order');
    run = play(run, { type: 'requestHint', puzzleId: 'p2', level: 2 }, { type: 'requestHint', puzzleId: 'p2', level: 1 },
      { type: 'requestHint', puzzleId: 'p2', level: 3 }, { type: 'requestHint', puzzleId: 'p3', level: 1 });
    expect(run.hintLevels).toEqual({ p2: 3, p3: 1 });
    expect(totalsOf(run).hintSteps).toBe(4);
  });
  it('offers the optional puzzle a hint from the very start', () => {
    expect(transition(fresh(), { type: 'requestHint', puzzleId: 'p3', level: 1 }, rules).outcome.ok).toBe(true);
  });
  it('adds up hints, wrong answers and records for the result screen', () => {
    let run = play(fresh(), inspect('north_clock'), inspect('east_note'), { type: 'requestHint', puzzleId: 'p1', level: 1 });
    run = transition(run, code('p1', '1111'), rules).state;
    run = transition(run, code('p1', '2222'), rules).state;
    run = play(run, code('p1', '0915'));
    expect(totalsOf({ ...run, elapsedActiveMs: 61_000 })).toEqual({ hintSteps: 1, wrongAttempts: 2, evidence: 1, elapsedActiveMs: 61_000 });
  });
  it('never mutates the run it is given', () => {
    const run = play(fresh(), inspect('north_clock'), inspect('east_note'));
    const frozen = JSON.stringify(run);
    for (const action of [code('p1', '0915'), code('p1', '0000'), inspect('north_case'), { type: 'requestHint', puzzleId: 'p1', level: 1 } as MysteryAction])
      transition(run, action, rules);
    expect(JSON.stringify(run)).toBe(frozen);
  });
});

describe('예굼탐정단 engine: actions from the network', () => {
  it('keeps exactly the eight actions and drops any field it does not know', () => {
    const valid: MysteryAction[] = [inspect('north_door'), { type: 'readClue', clueId: 'clue_transfer' }, statements[0]!, P3[2]!, P3[3]!, code('p1', '0915'),
      deduce('suspect_bori', ['clue_inventory', 'clue_transfer']), { type: 'requestHint', puzzleId: 'p4', level: 2 }, FINISH];
    for (const action of valid) expect(parseAction(JSON.parse(JSON.stringify({ ...action, extra: 'x', state: { status: 'completed' } })))).toEqual(action);
  });
  it('refuses anything of another shape instead of handing it to the engine', () => {
    const bad: unknown[] = [null, 'finish', [], {}, { type: 'win' }, { type: 'inspect' }, { type: 'inspect', hotspotId: 7 }, { type: 'inspect', hotspotId: 'x'.repeat(65) },
      { type: 'combine', itemIds: 'item_battery' }, { type: 'combine', itemIds: ['a'] }, { type: 'combine', itemIds: ['a', 'b', 'c'] },
      { type: 'useItem', itemId: 'a', target: { kind: 'room', id: 'x' } }, { type: 'useItem', itemId: 'a', target: null },
      { type: 'submitPuzzle', puzzleId: 'p9', answer: { code: '1' } }, { type: 'submitPuzzle', puzzleId: 'p1' }, { type: 'submitPuzzle', puzzleId: 'p1', answer: { code: 915 } },
      { type: 'submitPuzzle', puzzleId: 'p4', answer: { suspectId: 'a', clueIds: 'b' } }, { type: 'submitPuzzle', puzzleId: 'p4', answer: { suspectId: 'a', clueIds: [1] } },
      { type: 'requestHint', puzzleId: 'p1', level: 0 }, { type: 'requestHint', puzzleId: 'p1', level: '1' }];
    for (const value of bad) expect(parseAction(value), JSON.stringify(value)).toBeNull();
  });
});
