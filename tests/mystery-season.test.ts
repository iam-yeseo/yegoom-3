import { describe, expect, it } from 'vitest';
import { createRun, endingOf, parseAction, parseRun, stepsDone, transition, useKey } from '../shared/mystery/engine';
import { EPISODES } from '../shared/mystery/episodes';
import { EPISODE_IDS, PUZZLE_IDS, type MysteryAction, type MysteryRun, type Outcome, type PuzzleAnswer, type PuzzleId } from '../shared/mystery/types';
import { viewOf } from '../shared/mystery/view';
import { EPISODES_PUBLIC, SEASONS } from '../src/mystery/episodes';
import { MYSTERY_ROUTES, answerOf, upTo, type Route } from './mystery-routes';

const fresh = (episodeId: string) => createRun(EPISODES[episodeId]!.rules, { runId: `run-${episodeId}`, ownerKey: 'tester', now: 1 });
function play(episodeId: string, run: MysteryRun, actions: readonly MysteryAction[]): MysteryRun {
  for (const action of actions) {
    const next = transition(run, action, EPISODES[episodeId]!.rules);
    expect(next.outcome.ok, `${episodeId} ${JSON.stringify(action)} → ${JSON.stringify(next.outcome)}`).toBe(true);
    run = next.state;
  }
  return run;
}
const refused = (episodeId: string, run: MysteryRun, action: MysteryAction): Outcome & { ok: false } => {
  const next = transition(run, action, EPISODES[episodeId]!.rules);
  if (next.outcome.ok) throw new Error(`accepted: ${JSON.stringify(action)}`);
  return next.outcome;
};
const submit = (puzzleId: PuzzleId, answer: PuzzleAnswer): MysteryAction => ({ type: 'submitPuzzle', puzzleId, answer });
const FINISH: MysteryAction = { type: 'finish' };
const full = (route: Route, order: readonly ('p1' | 'p2' | 'p3' | 'p4' | 'p5')[]) => order.flatMap(id => route[id]);

describe('예굼탐정단 season: every episode can be finished both ways', () => {
  it('has three six-episode seasons with twelve places, three statements and five puzzles per episode', () => {
    expect(SEASONS.map(season => season.episodes.length)).toEqual([6, 6, 6]);
    expect(Object.keys(EPISODES)).toEqual([...EPISODE_IDS]);
    for (const id of EPISODE_IDS) {
      const { rules, secrets } = EPISODES[id]!;
      expect(rules.episodeId).toBe(id);
      expect(Object.keys(rules.hotspots), id).toHaveLength(12);
      for (const scene of ['north', 'east', 'south', 'west']) expect(Object.values(rules.hotspots).filter(hotspot => hotspot.sceneId === scene), `${id} ${scene}`).toHaveLength(3);
      expect(rules.suspectIds, id).toHaveLength(3);
      expect(Object.keys(rules.puzzles)).toEqual([...PUZZLE_IDS]);
      expect(rules.ending.requires).toEqual(['p1', 'p2', 'p4', 'p5']);
      // Every record and item the rules can hand out has its text, and nothing else does.
      expect(Object.keys(secrets.clues).sort(), id).toEqual([...rules.clueIds].sort());
      expect(Object.keys(secrets.items).sort(), id).toEqual([...rules.itemIds].sort());
      for (const puzzle of PUZZLE_IDS) expect(rules.hints[puzzle], `${id} ${puzzle}`).toHaveLength(3);
      // Ids of later episodes never collide with another episode's.
      if (id !== 'ep01') for (const name of [...Object.keys(rules.hotspots), ...rules.itemIds, ...rules.clueIds]) expect(name.startsWith(`${id}_`), name).toBe(true);
    }
  });
  it.each(EPISODE_IDS)('%s: the documented route gives the normal ending without the optional puzzle', id => {
    const route = MYSTERY_ROUTES[id]!;
    const run = play(id, fresh(id), [...full(route, ['p1', 'p2', 'p4', 'p5']), FINISH]);
    expect(run).toMatchObject({ status: 'completed', ending: 'normal', solvedPuzzleIds: ['p1', 'p2', 'p4', 'p5'] });
    const view = viewOf(run, EPISODES[id]!.rules, EPISODES[id]!.secrets);
    expect(view.ending).toMatchObject({ id: 'normal' });
    // Season finales lead to the next season, except for the very last episode.
    expect(view.bridge === null).toBe(id === EPISODE_IDS.at(-1));
  });
  it.each(EPISODE_IDS)('%s: the optional puzzle, with its record read, gives the true ending', id => {
    const route = MYSTERY_ROUTES[id]!, { rules } = EPISODES[id]!;
    const before = play(id, fresh(id), full(route, ['p1', 'p2', 'p4', 'p3', 'p5']));
    expect(endingOf(before, rules)).toBe('true');
    expect(play(id, before, [FINISH])).toMatchObject({ status: 'completed', ending: 'true' });
    expect(before.evidenceIds).toContain(rules.ending.trueEvidenceId);
  });
  it.each(EPISODE_IDS.filter(id => id !== 'ep01'))('%s: a record that was found but never read is not the true ending, and the player is told', id => {
    const route = MYSTERY_ROUTES[id]!, { rules, secrets } = EPISODES[id]!;
    const unread = route.p3.filter(action => !(action.type === 'readClue' && action.clueId === rules.ending.trueEvidenceId));
    const run = play(id, fresh(id), [...full(route, ['p1', 'p2', 'p4']), ...unread, ...route.p5]);
    expect(run.evidenceIds).toContain(rules.ending.trueEvidenceId);
    expect(endingOf(run, rules)).toBe('normal');
    expect(viewOf(run, rules, secrets).leaveNotice).toBe('unread');
    const read = play(id, run, [{ type: 'readClue', clueId: rules.ending.trueEvidenceId }]);
    expect(viewOf(read, rules, secrets).leaveNotice).toBeNull();
    expect(play(id, read, [FINISH]).ending).toBe('true');
    // Without the optional puzzle the notice says something is still unexplored.
    expect(viewOf(play(id, fresh(id), full(route, ['p1', 'p2', 'p4', 'p5'])), rules, secrets).leaveNotice).toBe('trace');
  });
  it.each(EPISODE_IDS)('%s: both main puzzles can be solved in either order', id => {
    const route = MYSTERY_ROUTES[id]!;
    // In EP.03 and EP.05 the second puzzle opens with what the first one gives, by design.
    if (id === 'ep03' || id === 'ep05') return expect(refused(id, play(id, fresh(id), upTo(route.p2)), answerOf(route.p2)).reason).toBe('unmet');
    expect(play(id, fresh(id), [...full(route, ['p2', 'p1', 'p4', 'p5']), FINISH]).ending).toBe('normal');
    expect(play(id, fresh(id), [...full(route, ['p2', 'p1', 'p3', 'p4', 'p5']), FINISH]).ending).toBe('true');
  });
  it.each(EPISODE_IDS)('%s: an answer known in advance is not judged before its clues, and counts nothing', id => {
    const route = MYSTERY_ROUTES[id]!, { rules } = EPISODES[id]!;
    for (const puzzle of ['p1', 'p2', 'p4', 'p5'] as const) {
      const answer = route[puzzle].filter(action => action.type === 'submitPuzzle').at(-1)!;
      const next = transition(fresh(id), answer, rules);
      expect(next.outcome.ok, `${id} ${puzzle}`).toBe(false);
      expect(['unmet', 'not_owned']).toContain((next.outcome as { reason: string }).reason);
      expect(next.state.wrongAttempts).toEqual({});
      expect(next.state.solvedPuzzleIds).toEqual([]);
    }
    expect(refused(id, fresh(id), FINISH).reason).toBe('unmet');
  });
  it.each(EPISODE_IDS)('%s: a saved run is read back exactly after every step of the route', id => {
    const route = MYSTERY_ROUTES[id]!, { rules } = EPISODES[id]!;
    let run = fresh(id);
    for (const action of [...full(route, ['p1', 'p2', 'p3', 'p4', 'p5']), FINISH]) {
      run = play(id, run, [action]);
      expect(parseRun(JSON.stringify(run), rules, 'tester'), JSON.stringify(action)).toEqual({ ok: true, run });
    }
    expect(parseRun(JSON.stringify(run), EPISODES[id === 'ep01' ? 'ep02' : 'ep01']!.rules, 'tester').ok).toBe(false);
  });
  it.each(EPISODE_IDS)('%s: wrong answers are counted, keep everything and can be tried again', id => {
    const route = MYSTERY_ROUTES[id]!, { rules } = EPISODES[id]!;
    let run = play(id, fresh(id), full(route, ['p1', 'p2']));
    const correct = answerOf(route.p4);
    run = play(id, run, upTo(route.p4));
    // The right person (or conclusion) with only one record, a wrong one with the right records.
    let tries: PuzzleAnswer[];
    if ('claimId' in correct.answer) {
      const answer = correct.answer;
      tries = [{ ...answer, clueIds: [answer.clueIds[0]!] }, ...rules.claimIds!.filter(claim => claim !== answer.claimId).map(claimId => ({ ...answer, claimId }))];
    } else {
      const answer = correct.answer as { suspectId: string; clueIds: string[]; reasonId?: string };
      tries = [{ ...answer, clueIds: [answer.clueIds[0]!] }, ...rules.suspectIds.filter(suspect => suspect !== answer.suspectId).map(suspectId => ({ ...answer, suspectId }))];
    }
    for (const attempt of tries) {
      const next = transition(run, submit('p4', attempt), rules);
      expect(next.outcome, JSON.stringify(attempt)).toMatchObject({ ok: false, reason: 'wrong' });
      expect({ ...next.state, wrongAttempts: {} }).toEqual({ ...run, wrongAttempts: {} });
      run = next.state;
    }
    expect(run.wrongAttempts.p4).toBe(tries.length);
    expect(play(id, run, [correct]).solvedPuzzleIds).toContain('p4');
  });
});

describe('예굼탐정단 season: what each case turns on', () => {
  const at = (id: string, ...parts: ('p1' | 'p2' | 'p3' | 'p4' | 'p5')[]) => play(id, fresh(id), full(MYSTERY_ROUTES[id]!, parts));
  const last = (id: string, puzzle: 'p1' | 'p2' | 'p4' | 'p5') => answerOf(MYSTERY_ROUTES[id]![puzzle]);
  const reasoned = (id: string, change: Partial<{ suspectId: string; reasonId: string | undefined }>) => {
    const answer = { ...(last(id, 'p4').answer as { suspectId: string; clueIds: string[]; reasonId?: string }), ...change };
    if (answer.reasonId === undefined) delete answer.reasonId;
    return submit('p4', answer);
  };

  it('EP.02: the cabin time is explained instead of just refused, at the terminal and at the door', () => {
    const ready = play('ep02', fresh('ep02'), upTo(MYSTERY_ROUTES.ep02!.p1));
    expect(refused('ep02', ready, submit('p1', { code: '2336' }))).toEqual({ ok: false, reason: 'wrong', note: '여기는 역 기준 시각을 쓰는 칸이야.' });
    expect(refused('ep02', ready, submit('p1', { code: '0000' }))).toEqual({ ok: false, reason: 'wrong' });
    const door = play('ep02', at('ep02', 'p1', 'p2', 'p4'), upTo(MYSTERY_ROUTES.ep02!.p5));
    expect(refused('ep02', door, submit('p5', { code: '2336' })).note).toContain('역 기준');
    // The other parcel is a different item.
    const deduce = play('ep02', at('ep02', 'p1', 'p2'), upTo(MYSTERY_ROUTES.ep02!.p4));
    expect(refused('ep02', deduce, reasoned('ep02', { suspectId: 'suspect_bori' })).note).toContain('B-02');
    // Letter and number are judged together.
    const locker = play('ep02', fresh('ep02'), upTo(MYSTERY_ROUTES.ep02!.p2));
    for (const choices of [{ zone: 'B', slot: '2' }, { zone: 'A', slot: '4' }]) expect(refused('ep02', locker, submit('p2', { choices })).reason).toBe('wrong');
    expect(refused('ep02', locker, submit('p2', { choices: { zone: 'B' } })).reason).toBe('invalid');
  });
  it('EP.02 and EP.04: joining the two pieces works in either order and uses them up', () => {
    for (const id of ['ep02', 'ep04']) {
      const route = MYSTERY_ROUTES[id]!, combine = route.p3.find(action => action.type === 'combine')! as Extract<MysteryAction, { type: 'combine' }>;
      const before = play(id, at(id, 'p1', 'p2'), route.p3.slice(0, route.p3.indexOf(combine)));
      const swapped = play(id, before, [{ type: 'combine', itemIds: [combine.itemIds[1], combine.itemIds[0]] }]);
      expect(swapped.solvedPuzzleIds).toContain('p3');
      expect(swapped.inventoryIds).not.toEqual(expect.arrayContaining(combine.itemIds));
      expect(swapped.evidenceIds).toContain(EPISODES[id]!.rules.ending.trueEvidenceId);
      expect(refused(id, swapped, combine).reason).toBe('not_owned');
    }
  });
  it('EP.03: the label is only readable from both halves, and the terminal waits for the storage to be opened', () => {
    const { rules } = EPISODES.ep03!, route = MYSTERY_ROUTES.ep03!;
    const half = play('ep03', fresh('ep03'), [{ type: 'inspect', hotspotId: 'ep03_north_parcel' }]);
    expect(refused('ep03', half, last('ep03', 'p2'))).toMatchObject({ reason: 'unmet', missing: ['items'] });
    const both = at('ep03', 'p1', 'p2');
    expect(both.inventoryIds).toEqual(expect.arrayContaining(['ep03_item_label_a', 'ep03_item_label_b']));
    const coupon = play('ep03', at('ep03', 'p1'), [{ type: 'inspect', hotspotId: 'ep03_south_coupon' }]);
    const use: MysteryAction = { type: 'useItem', itemId: 'ep03_item_coupon', target: { kind: 'hotspot', id: 'ep03_west_terminal' } };
    expect(refused('ep03', coupon, use)).toMatchObject({ reason: 'unmet', missing: ['solved'] });
    const used = play('ep03', play('ep03', both, [{ type: 'inspect', hotspotId: 'ep03_south_coupon' }]), [use, use]);
    expect(used.inventoryIds).toContain('ep03_item_coupon');
    expect(used.evidenceIds.filter(id => id === 'ep03_t')).toHaveLength(1);
    // The person, the two records and the reason all have to fit.
    const deduce = play('ep03', both, upTo(route.p4));
    expect(refused('ep03', deduce, reasoned('ep03', { suspectId: 'suspect_dudu' })).note).toContain('D-11');
    for (const reasonId of ['gift', 'expired']) expect(refused('ep03', deduce, reasoned('ep03', { reasonId }))).toEqual({ ok: false, reason: 'wrong' });
    expect(refused('ep03', deduce, reasoned('ep03', { reasonId: undefined })).reason).toBe('invalid');
    expect(rules.puzzles.p4).toMatchObject({ reasonId: 'hold' });
  });
  it('EP.04: all three boxes have to match, the key opens the log, and moving boxes is not printing labels', () => {
    const board = play('ep04', fresh('ep04'), upTo(MYSTERY_ROUTES.ep04!.p1));
    for (const choices of [{ star: 'room', moon: 'store', heart: 'station' }, { star: 'station', moon: 'room', heart: 'store' }])
      expect(refused('ep04', board, submit('p1', { choices }))).toEqual({ ok: false, reason: 'wrong' });
    const keyed = at('ep04', 'p2');
    expect(keyed.inventoryIds).toContain('ep04_item_key');
    expect(keyed.evidenceIds).toEqual(expect.arrayContaining(['ep04_c2', 'ep04_move']));
    const deduce = play('ep04', at('ep04', 'p1', 'p2'), upTo(MYSTERY_ROUTES.ep04!.p4));
    expect(refused('ep04', deduce, reasoned('ep04', { suspectId: 'suspect_bori' })).note).toContain('다른 작업');
    expect(refused('ep04', deduce, reasoned('ep04', { reasonId: 'swap' })).reason).toBe('wrong');
    // The exit code keeps its leading zero and needs the plan copy read.
    const noPlan = play('ep04', at('ep04', 'p1', 'p2', 'p4'), [{ type: 'readClue', clueId: 'ep04_card' }]);
    expect(refused('ep04', noPlan, submit('p5', { code: '0613' }))).toMatchObject({ reason: 'unmet', missing: ['readClues'] });
    expect(refused('ep04', at('ep04', 'p1', 'p2', 'p4'), submit('p5', { code: '613' })).reason).toBe('invalid');
  });
  it('EP.05: the optional letter needs nothing else, the order is not a code, and the sealed envelope opens the door', () => {
    const route = MYSTERY_ROUTES.ep05!;
    // The very first thing done can be the letter.
    const letter = play('ep05', fresh('ep05'), route.p3);
    expect(letter.solvedPuzzleIds).toEqual(['p3']);
    expect(play('ep05', letter, [...full(route, ['p1', 'p2', 'p4', 'p5']), FINISH]).ending).toBe('true');
    const cards = play('ep05', fresh('ep05'), upTo(route.p1));
    expect(refused('ep05', cards, submit('p1', { order: ['mask', 'request', 'transfer'] })).reason).toBe('wrong');
    expect(refused('ep05', cards, submit('p1', { order: ['request', 'mask'] })).reason).toBe('invalid');
    // The right box alone is not the answer; a wrong box destroys nothing.
    const boxes = play('ep05', at('ep05', 'p1'), upTo(route.p2));
    for (const choices of [{ box: 'b', bundle: '101' }, { box: 'c', bundle: '404' }, { box: 'a', bundle: '404' }]) {
      const next = transition(boxes, submit('p2', { choices }), EPISODES.ep05!.rules);
      expect(next.outcome).toMatchObject({ ok: false, reason: 'wrong' });
      expect(next.state.inventoryIds).toEqual(boxes.inventoryIds);
    }
    const deduce = play('ep05', at('ep05', 'p1', 'p2'), upTo(route.p4));
    expect(refused('ep05', deduce, reasoned('ep05', { suspectId: 'yeoul' })).note).toBe('연락처를 가린 기록과 자료 전체를 제외한 기록은 다른 작업이야.');
    // The envelope and the tape become one sealed envelope; the records stay in the notebook.
    const solved = at('ep05', 'p1', 'p2', 'p4');
    expect(refused('ep05', play('ep05', solved, route.p5.filter(action => action.type === 'readClue')), submit('p5', { code: '4406' }))).toMatchObject({ reason: 'unmet', missing: ['usedKeys'] });
    const out = play('ep05', solved, route.p5);
    expect(out.inventoryIds).toContain('ep05_item_sealed');
    expect(out.inventoryIds).not.toEqual(expect.arrayContaining(['ep05_item_envelope', 'ep05_item_tape']));
    expect(out.evidenceIds).toEqual(expect.arrayContaining(['ep05_c1', 'ep05_c2', 'ep05_c3']));
    expect(out.usedItemTargetKeys).toContain(useKey('ep05_item_sealed', { kind: 'hotspot', id: 'ep05_north_door' }));
  });
  it('EP.06: the record grows once the count is done, and a confession alone settles nothing', () => {
    const { rules, secrets } = EPISODES.ep06!, route = MYSTERY_ROUTES.ep06!;
    const seen = play('ep06', fresh('ep06'), [{ type: 'inspect', hotspotId: 'ep06_north_display' }]);
    expect(viewOf(seen, rules, secrets).clues.ep06_c1!.lines).toHaveLength(1);
    const counted = at('ep06', 'p1');
    expect(viewOf(counted, rules, secrets).clues.ep06_c1!.lines.join(' ')).toContain('합계 6');
    for (const choices of [{ total: '0', source: '404' }, { total: '6', source: '101' }, { total: '3', source: '303' }])
      expect(refused('ep06', play('ep06', fresh('ep06'), upTo(route.p1)), submit('p1', { choices })).reason).toBe('wrong');
    // Everything the last case needs from the earlier ones is in this room from the start.
    expect(play('ep06', fresh('ep06'), [{ type: 'inspect', hotspotId: 'ep06_south_archive' }]).evidenceIds).toEqual(['ep06_summary', 'ep06_origin']);
    const deduce = play('ep06', at('ep06', 'p1', 'p2'), upTo(route.p4));
    expect(refused('ep06', deduce, submit('p4', { suspectId: 'gaon', clueIds: [], reasonId: 'unchecked' })).reason).toBe('wrong');
    expect(refused('ep06', deduce, reasoned('ep06', { reasonId: 'tori' })).reason).toBe('wrong');
    expect(refused('ep06', deduce, reasoned('ep06', { suspectId: 'tori' })).note).toContain('여섯 묶음');
    // A wrong recording is a wrong answer; the right one is still waiting.
    const files = play('ep06', fresh('ep06'), route.p3.slice(0, -2));
    const wrong = transition(files, submit('p3', { choices: { file: 'outtake' } }), rules);
    expect(wrong.outcome).toMatchObject({ ok: false, reason: 'wrong' });
    expect(play('ep06', wrong.state, route.p3.slice(-2)).wrongAttempts).toEqual({ p3: 1 });
  });
  it('EP.06: the correction is three steps in order, each one kept across a reload', () => {
    const { rules } = EPISODES.ep06!, puzzle = rules.puzzles.p5;
    const step = (name: string) => submit('p5', { step: name });
    expect(refused('ep06', at('ep06', 'p1', 'p2'), step('include'))).toMatchObject({ reason: 'unmet', missing: ['solved'] });
    let run = at('ep06', 'p1', 'p2', 'p4');
    // Not out of turn, and not a step the puzzle does not have.
    for (const name of ['recount', 'publish', 'delete']) expect(refused('ep06', run, step(name)).reason).toBe('invalid');
    for (const [index, name] of ['include', 'recount', 'publish'].entries()) {
      expect(stepsDone(run, 'p5', puzzle)).toBe(index);
      run = play('ep06', run, [step(name)]);
      // As if the page had been reloaded between steps.
      const reloaded = parseRun(JSON.stringify(run), rules, 'tester');
      expect(reloaded).toEqual({ ok: true, run });
      // Pressing a finished step again changes nothing.
      expect(transition(run, step(name), rules).state).toBe(run);
      expect(run.solvedPuzzleIds.includes('p5')).toBe(name === 'publish');
      if (name !== 'publish') expect(refused('ep06', run, FINISH).reason).toBe('unmet');
    }
    expect(run.marks).toEqual(['p5:include', 'p5:recount', 'p5:publish']);
    // Before the last step the player can still go back for the optional recording.
    const back = play('ep06', play('ep06', at('ep06', 'p1', 'p2', 'p4'), [step('include'), step('recount')]), MYSTERY_ROUTES.ep06!.p3);
    expect(play('ep06', back, [step('publish'), FINISH]).ending).toBe('true');
    // A save that skips a step could not have been produced by the game.
    expect(parseRun(JSON.stringify({ ...run, status: 'playing', marks: ['p5:recount'], solvedPuzzleIds: ['p1', 'p2', 'p4'] }), rules, 'tester')).toEqual({ ok: false, reason: 'corrupt' });
  });
  it('a later episode never needs anything carried over from an earlier one', () => {
    for (const id of EPISODE_IDS) {
      const { rules } = EPISODES[id]!, other = EPISODE_IDS.filter(name => name !== id);
      const named = JSON.stringify([rules.puzzles, rules.uses, rules.combines, rules.statementRequires, rules.ending]);
      for (const name of other) if (name !== 'ep01') expect(named.includes(`${name}_`), `${id} mentions ${name}`).toBe(false);
      // A fresh run of any episode starts empty-handed and can still reach its true ending (shown above).
      expect(fresh(id)).toMatchObject({ inventoryIds: [], evidenceIds: [], solvedPuzzleIds: [] });
    }
  });
});

describe('예굼탐정단 season 2: proving what happened, and wrong answers that say why', () => {
  const at = (id: string, ...parts: ('p1' | 'p2' | 'p3' | 'p4' | 'p5')[]) => play(id, fresh(id), full(MYSTERY_ROUTES[id]!, parts));
  const ready = (id: string, puzzle: 'p1' | 'p2' | 'p3' | 'p4' | 'p5', ...before: ('p1' | 'p2' | 'p3' | 'p4' | 'p5')[]) => play(id, at(id, ...before), upTo(MYSTERY_ROUTES[id]![puzzle]));
  const prove = (claimId: string, clueIds: string[]) => submit('p4', { claimId, clueIds });

  it('a conclusion is judged with exactly its two records, and the record that is not enough is named', () => {
    const deduce = ready('ep09', 'p4', 'p1', 'p2');
    expect(refused('ep09', deduce, prove('one', ['ep09_c1', 'ep09_c3']))).toEqual({ ok: false, reason: 'wrong', note: '봉투만으로는 사용 방식을 알 수 없어.' });
    expect(refused('ep09', deduce, prove('one', ['ep09_c1', 'ep09_c2', 'ep09_c3'])).reason).toBe('wrong');
    expect(refused('ep09', deduce, prove('nobody', ['ep09_c1', 'ep09_c2'])).reason).toBe('unknown');
    // A person is not a conclusion: the case asks for a claim.
    expect(refused('ep09', deduce, submit('p4', { suspectId: 'stationer', clueIds: ['ep09_c1', 'ep09_c2'] })).reason).toBe('invalid');
    expect(play('ep09', deduce, [prove('one', ['ep09_c2', 'ep09_c1'])]).solvedPuzzleIds).toContain('p4');
    // And a person case does not take a conclusion.
    expect(refused('ep02', ready('ep02', 'p4', 'p1', 'p2'), prove('one', ['ep02_c1', 'ep02_c2'])).reason).toBe('invalid');
  });
  it('EP.07: a test shot says what the camera caught, and the poster envelope is not the photo one', () => {
    const camera = ready('ep07', 'p5', 'p1', 'p2', 'p4');
    expect(refused('ep07', camera, submit('p5', { choices: { latch: 'wall', signal: 'rabbit' } })).note).toContain('천장');
    expect(refused('ep07', camera, submit('p5', { choices: { latch: 'folded', signal: 'rabbit' } })).note).toContain('나무판');
    expect(refused('ep07', camera, submit('p5', { choices: { latch: 'middle', signal: 'fox' } })).note).toContain('매듭이 하나');
    expect(refused('ep07', camera, submit('p5', { choices: { latch: 'middle', signal: 'empty' } })).note).toContain('비어');
    const gift = play('ep07', fresh('ep07'), [{ type: 'inspect', hotspotId: 'ep07_north_counter' }]);
    expect(refused('ep07', gift, submit('p3', { choices: { envelope: 'poster' } })).note).toContain('포스터 봉투');
    // Without the spare paper there is nothing to put in an envelope.
    expect(refused('ep07', fresh('ep07'), submit('p3', { choices: { envelope: 'photo' } }))).toMatchObject({ reason: 'unmet', missing: ['items'] });
    // Two people in the chairs rule out Dudu but cannot prove the path.
    expect(refused('ep07', ready('ep07', 'p4', 'p1', 'p2'), prove('mirror', ['ep07_c2', 'ep07_c3'])).note).toContain('경로');
  });
  it('EP.08 and EP.09: boards and pieces go in one order only, named by their places', () => {
    const boards = ready('ep08', 'p1');
    expect(refused('ep08', boards, submit('p1', { order: ['vine', 'fern', 'tree'] })).reason).toBe('wrong');
    expect(refused('ep08', boards, submit('p1', { order: ['fern', 'fern', 'tree'] })).reason).toBe('invalid');
    const press = ready('ep09', 'p5', 'p1', 'p2', 'p4');
    expect(refused('ep09', press, submit('p5', { order: ['lamp', 'ripple', 'rabbit'] })).note).toContain('집을 나서');
    expect(refused('ep09', press, submit('p5', { order: ['rabbit', 'lamp', 'ripple'] }))).toEqual({ ok: false, reason: 'wrong' });
    // Printed ink is not a punch hole.
    expect(refused('ep09', ready('ep09', 'p2'), submit('p2', { choices: { a: '1', b: '2', c: '3' } })).reason).toBe('wrong');
  });
  it('EP.10: right labels keep their place and only the line is pointed out; each wrong cut of the rehearsal is named', () => {
    const sorter = ready('ep10', 'p1');
    expect(refused('ep10', sorter, submit('p1', { choices: { star: 'sky', reed: 'stream', brick: 'wall', line: 'ceiling' } })).note).toContain('집게 자국');
    expect(refused('ep10', sorter, submit('p1', { choices: { star: 'stream', reed: 'sky', brick: 'wall', line: 'low' } }))).toEqual({ ok: false, reason: 'wrong' });
    const stage = ready('ep10', 'p5', 'p1', 'p2', 'p4');
    const right = { view: 'inside', cloth: 'reed', touch: 'pull', across: 'release' };
    expect(refused('ep10', stage, submit('p5', { choices: { ...right, view: 'seats' } })).note).toContain('어머니가 서 있던');
    expect(refused('ep10', stage, submit('p5', { choices: { ...right, touch: 'release' } })).note).toContain('물가');
    expect(refused('ep10', stage, submit('p5', { choices: { ...right, across: 'hold' } })).note).toContain('건넜는데도');
  });
  it('EP.11: two features are picked in any order, and the film has to start at the opening', () => {
    const wheel = ready('ep11', 'p1');
    expect(refused('ep11', wheel, submit('p1', { picks: ['groove', 'poster'] })).note).toContain('무대 아래');
    expect(refused('ep11', wheel, submit('p1', { picks: ['awning', 'knot'] })).note).toContain('차양');
    expect(refused('ep11', wheel, submit('p1', { picks: ['groove'] })).reason).toBe('invalid');
    expect(refused('ep11', wheel, submit('p1', { picks: ['groove', 'groove'] })).reason).toBe('invalid');
    expect(refused('ep11', wheel, submit('p1', { picks: ['groove', 'moon'] })).reason).toBe('unknown');
    expect(play('ep11', wheel, [submit('p1', { picks: ['groove', 'knot'] })]).evidenceIds).toContain('ep11_c1');
    const film = ready('ep11', 'p2');
    expect(refused('ep11', film, submit('p2', { order: ['c', 'y', 'b', 'x', 'a'] })).note).toContain('개막');
    expect(refused('ep11', film, submit('p2', { order: ['a', 'b', 'x', 'y', 'c'] }))).toEqual({ ok: false, reason: 'wrong' });
    expect(refused('ep11', ready('ep11', 'p3'), submit('p3', { choices: { turn: 'half', place: 'below' } })).note).toContain('빗금');
    const sign = ready('ep11', 'p5', 'p1', 'p2', 'p4');
    expect(refused('ep11', sign, submit('p5', { choices: { studio: 'stream', laundry: 'bag', bakery: 'window' } })).note).toContain('메고');
  });
  it('EP.12: the height, the place and the window are each told apart, and the rehearsal order matters', () => {
    expect(refused('ep12', ready('ep12', 'p1'), submit('p1', { choices: { height: 'adult', place: 'yard' } })).note).toContain('첫 줄');
    const last = ready('ep12', 'p5', 'p1', 'p2', 'p4');
    expect(refused('ep12', last, submit('p5', { choices: { place: 'corner', direction: 'bakery', check: 'child' } })).note).toContain('정차지');
    expect(refused('ep12', last, submit('p5', { choices: { place: 'yard', direction: 'studio', check: 'child' } })).note).toContain('창 방향');
    expect(refused('ep12', last, submit('p5', { choices: { place: 'yard', direction: 'bakery', check: 'adult' } })).note).toContain('첫 줄');
    expect(refused('ep12', ready('ep12', 'p3'), submit('p3', { choices: { first: 'dim', second: 'lay' } })).note).toContain('불이 먼저');
    expect(refused('ep12', ready('ep12', 'p4', 'p1', 'p2'), prove('yard_bakery', ['ep12_c1', 'ep12_c3'])).note).toContain('옛 지도');
  });
  it('season 2 answers arrive over the network in the same shapes', () => {
    expect(parseAction({ type: 'submitPuzzle', puzzleId: 'p4', answer: { claimId: 'one', clueIds: ['ep09_c1', 'ep09_c2'] } }))
      .toEqual({ type: 'submitPuzzle', puzzleId: 'p4', answer: { claimId: 'one', clueIds: ['ep09_c1', 'ep09_c2'] } });
    expect(parseAction({ type: 'submitPuzzle', puzzleId: 'p1', answer: { picks: ['groove', 'knot'] } })).toEqual({ type: 'submitPuzzle', puzzleId: 'p1', answer: { picks: ['groove', 'knot'] } });
    expect(parseAction({ type: 'submitPuzzle', puzzleId: 'p4', answer: { claimId: 'one' } })).toBeNull();
    expect(parseAction({ type: 'submitPuzzle', puzzleId: 'p1', answer: { picks: 'groove' } })).toBeNull();
  });
});

describe('예굼탐정단 season 3: optional discoveries before confirming an ending', () => {
  it.each(EPISODE_IDS.slice(12))('%s: reopening a solved exit still lets the player find the last record', id => {
    const { rules, secrets } = EPISODES[id]!, route = MYSTERY_ROUTES[id]!;
    const exit = Object.values(EPISODES_PUBLIC.find(ep => ep.episodeId === id)!.views).find(view => view.exit)?.exit;
    expect(exit?.confirm).toBeTruthy();
    const pending = play(id, fresh(id), full(route, ['p2', 'p1', 'p4', 'p5']));
    expect(viewOf(pending, rules, secrets)).toMatchObject({ leaveNotice: 'trace', ending: null, bridge: null });
    const save = parseRun(JSON.stringify(pending), rules, 'tester');
    if (!save.ok) throw new Error(save.reason);
    const final = play(id, save.run, [...route.p3, ...route.p5, FINISH]);
    expect(final.ending).toBe('true');
    expect(final.evidenceIds.filter(key => key === rules.ending.trueEvidenceId)).toHaveLength(1);
  });
  it.each(EPISODE_IDS.slice(12))('%s: previously unseen hints and endings stay hidden until requested or earned', id => {
    const { rules, secrets } = EPISODES[id]!;
    let run = fresh(id);
    for (const puzzleId of PUZZLE_IDS) {
      expect(refused(id, run, { type: 'requestHint', puzzleId, level: 3 }).reason).toBe('hint_order');
      for (const level of [1, 2, 3] as const) {
        run = play(id, run, [{ type: 'requestHint', puzzleId, level }]);
        const view = viewOf(run, rules, secrets);
        expect(view.hints[puzzleId]).toEqual(rules.hints[puzzleId].slice(0, level));
        expect(view).toMatchObject({ bridge: null, ending: null, solvedNotes: {}, clues: {} });
        expect(Object.keys(view.clues)).toHaveLength(0);
      }
    }
    expect(play(id, run, [...full(MYSTERY_ROUTES[id]!, ['p1', 'p2', 'p4', 'p5']), FINISH]).ending).toBe('normal');
  });
  it('explains a plausible but wrong answer before letting the player retry', () => {
    const cases: [string, PuzzleId, PuzzleAnswer, string][] = [
      ['ep14', 'p5', { choices: { top: 'b', bottom: '12' } }, '아랫장'],
      ['ep16', 'p5', { code: '0102' }, '몸통'],
      ['ep17', 'p2', { choices: { output: 'c', location: 'eaves', sneeze: 'a' } }, '에취'],
      ['ep18', 'p1', { choices: { market: '45', lamp: '45' } }, '2초'],
      ['ep18', 'p2', { picks: ['a', 'd'] }, '참새'],
      ['ep18', 'p5', { choices: { source: 'pair', cue: '45', action: 'on' } }, '눈금'],
    ];
    for (const [id, puzzle, wrong, message] of cases) {
      const route = MYSTERY_ROUTES[id]!, before = puzzle === 'p5' ? full(route, ['p1', 'p2', 'p4']) : [];
      const run = play(id, fresh(id), [...before, ...upTo(route[puzzle])]);
      const attempt = transition(run, submit(puzzle, wrong), EPISODES[id]!.rules);
      expect(attempt.outcome).toMatchObject({ ok: false, reason: 'wrong', note: expect.stringContaining(message) });
      expect(attempt.state).toEqual({ ...run, wrongAttempts: { [puzzle]: 1 } });
      expect(play(id, attempt.state, [answerOf(route[puzzle])]).solvedPuzzleIds).toContain(puzzle);
    }
  });
});

describe('예굼탐정단 season: the screens and the rules describe the same episodes', () => {
  it.each(EPISODES_PUBLIC.map(episode => [episode.episodeId, episode] as const))('%s: places, people and every puzzle view match what is judged', (id, episode) => {
    const { rules } = EPISODES[id]!;
    expect(EPISODES_PUBLIC.map(entry => entry.episodeId)).toEqual([...EPISODE_IDS]);
    expect(episode.hotspots.map(hotspot => hotspot.id).sort()).toEqual(Object.keys(rules.hotspots).sort());
    expect(Object.keys(episode.views).sort()).toEqual(Object.keys(rules.hotspots).sort());
    for (const hotspot of episode.hotspots) expect(rules.hotspots[hotspot.id]!.sceneId).toBe(hotspot.sceneId);
    expect(episode.suspects.map(suspect => suspect.id)).toEqual(rules.suspectIds);
    expect(Object.values(episode.views).filter(view => view.widget?.kind === 'statements')).toHaveLength(1);
    // Every answer that is submitted has exactly one place to submit it, and that place offers the right kind of input.
    const widgets = Object.values(episode.views).flatMap(view => (view.widget && 'puzzleId' in view.widget ? [{ widget: view.widget, exit: !!view.exit }] : []));
    for (const puzzleId of PUZZLE_IDS) {
      const rule = rules.puzzles[puzzleId], found = widgets.filter(entry => entry.widget.puzzleId === puzzleId);
      if (rule.kind === 'use' || rule.kind === 'deduction' || rule.kind === 'claim') { expect(found, `${id} ${puzzleId}`).toHaveLength(0); continue; }
      expect(found, `${id} ${puzzleId}`).toHaveLength(1);
      const { widget, exit } = found[0]!;
      expect(widget.kind).toBe(rule.kind);
      expect(exit).toBe(puzzleId === 'p5');
      if (widget.kind === 'code' && rule.kind === 'code') expect(widget.length).toBe(rule.answer.length);
      if (widget.kind === 'choice' && rule.kind === 'choice') {
        expect(widget.fields.map(field => field.id).sort()).toEqual(Object.keys(rule.answers).sort());
        for (const field of widget.fields) {
          expect(field.options.map(option => option.id)).toContain(rule.answers[field.id]);
          expect(field.options.length).toBeGreaterThanOrEqual(3);
        }
        for (const piece of widget.pieces ?? []) expect(rules.itemIds).toContain(piece);
      }
      if (widget.kind === 'order' && rule.kind === 'order') {
        expect(widget.cards.map(card => card.id).sort()).toEqual([...rule.sequence].sort());
        // The cards are not laid out in the answer's order.
        expect(widget.cards.map(card => card.id)).not.toEqual(rule.sequence);
      }
      if (widget.kind === 'steps' && rule.kind === 'steps') expect(widget.steps.map(step => step.id)).toEqual(rule.steps);
      if (widget.kind === 'order' && widget.slots) expect(widget.slots).toHaveLength(widget.cards.length);
      if (widget.kind === 'pick' && rule.kind === 'pick') {
        expect(widget.options.map(option => option.id)).toEqual(rule.options);
        expect(widget.count).toBe(rule.answer.length);
      }
      // A preview has a frame for every combination of the fields it follows.
      if (widget.kind === 'choice' && widget.preview) {
        const combos = widget.preview.fields.reduce<string[]>((keys, fieldId) => keys.flatMap(key => widget.fields.find(field => field.id === fieldId)!.options.map(option => (key ? `${key}|${option.id}` : option.id))), ['']);
        expect(Object.keys(widget.preview.frames).sort()).toEqual(combos.sort());
      }
    }
    const deduction = rules.puzzles.p4;
    // A case that proves what happened offers conclusions instead of people, and the screens list the same ones.
    expect(episode.deduction.claims?.map(claim => claim.id)).toEqual(deduction.kind === 'claim' ? rules.claimIds : undefined);
    if (deduction.kind === 'deduction') {
      expect(!!episode.deduction.reasons).toBe(deduction.reasonId !== undefined);
      if (deduction.reasonId) expect(episode.deduction.reasons!.map(reason => reason.id)).toContain(deduction.reasonId);
    }
    // An exit that takes an item first has a use rule for it.
    const exit = Object.entries(episode.views).find(([, view]) => view.exit)!;
    expect(!!exit[1].exit!.needsUse).toBe(rules.uses.some(use => use.targets.some(target => target.kind === 'hotspot' && target.id === exit[0])));
    // Every place stays inside the picture and none overlaps another on its wall.
    for (const sceneId of ['north', 'east', 'south', 'west']) {
      const rects = episode.hotspots.filter(hotspot => hotspot.sceneId === sceneId).map(hotspot => hotspot.rect);
      expect(rects).toHaveLength(3);
      for (const [index, a] of rects.entries()) {
        expect(a.x >= 0 && a.y >= 0 && a.x + a.width <= 1 && a.y + a.height <= 1).toBe(true);
        for (const b of rects.slice(index + 1)) expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${id} ${sceneId}`).toBe(true);
      }
    }
    // Nothing the screens ship says what an answer is: the display data never names a rule's code.
    const shown = JSON.stringify({ ...episode, views: Object.fromEntries(Object.entries(episode.views).map(([key, view]) => [key, { ...view, widget: undefined, table: undefined, quotes: undefined }])) });
    for (const puzzleId of PUZZLE_IDS) { const rule = rules.puzzles[puzzleId]; if (rule.kind === 'code') expect(shown.includes(`"${rule.answer}"`), `${id} ${puzzleId}`).toBe(false); }
  });
});
