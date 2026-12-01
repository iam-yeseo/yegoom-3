// The documented route of every 예굼탐정단 episode, puzzle by puzzle, as engine
// actions (docs/plan-mystery-season1.md). Each part holds what that puzzle
// needs: looking, the answer, and reading what it gave. Spoilers.
import type { MysteryAction, PuzzleAnswer, PuzzleId } from '../shared/mystery/types';

export interface Route { p1: MysteryAction[]; p2: MysteryAction[]; p3: MysteryAction[]; p4: MysteryAction[]; p5: MysteryAction[] }
const look = (...ids: string[]): MysteryAction[] => ids.map(hotspotId => ({ type: 'inspect', hotspotId }));
const read = (...ids: string[]): MysteryAction[] => ids.map(clueId => ({ type: 'readClue', clueId }));
const hear = (...ids: string[]): MysteryAction[] => ids.map(suspectId => ({ type: 'readStatement', suspectId }));
const answer = (puzzleId: PuzzleId, value: PuzzleAnswer): MysteryAction => ({ type: 'submitPuzzle', puzzleId, answer: value });
const code = (puzzleId: PuzzleId, value: string) => answer(puzzleId, { code: value });
const pick = (puzzleId: PuzzleId, choices: Record<string, string>) => answer(puzzleId, { choices });
const combine = (a: string, b: string): MysteryAction => ({ type: 'combine', itemIds: [a, b] });
const use = (itemId: string, kind: 'hotspot' | 'clue', id: string): MysteryAction => ({ type: 'useItem', itemId, target: { kind, id } });
const deduce = (suspectId: string, clueIds: string[], reasonId?: string) => answer('p4', reasonId ? { suspectId, clueIds, reasonId } : { suspectId, clueIds });

/** Everything a part does before its (first) answer. */
export const upTo = (part: readonly MysteryAction[]) => part.slice(0, part.findIndex(action => action.type === 'submitPuzzle'));
/** The (last) answer a part submits. */
export const answerOf = (part: readonly MysteryAction[]) => part.filter(action => action.type === 'submitPuzzle').at(-1)! as Extract<MysteryAction, { type: 'submitPuzzle' }>;

export const MYSTERY_ROUTES: Record<string, Route> = {
  ep01: {
    p1: [...look('north_clock', 'east_note'), code('p1', '0915'), ...read('clue_exit_order')],
    p2: [...look('west_books', 'west_note'), code('p2', '427')],
    p3: [...look('east_underdesk', 'south_sofa'), combine('item_uv_body', 'item_battery'), use('item_uv_ready', 'hotspot', 'south_sofa')],
    p4: [...look('north_case', 'south_suspects'), ...hear('suspect_momo', 'suspect_bori', 'suspect_dudu'), deduce('suspect_bori', ['clue_inventory', 'clue_transfer'])],
    p5: [use('item_exit_key', 'hotspot', 'north_door'), code('p5', '3142')],
  },
  ep02: {
    p1: [...look('ep02_east_clock', 'ep02_east_service'), code('p1', '2340'), ...read('ep02_c1')],
    p2: [...look('ep02_north_route', 'ep02_west_tag', 'ep02_west_notice'), pick('p2', { zone: 'B', slot: '4' }), ...read('ep02_c2', 'ep02_card')],
    p3: [...look('ep02_south_envelope'), combine('ep02_item_envelope_a', 'ep02_item_envelope_b'), ...read('ep02_t')],
    p4: [...look('ep02_south_statements'), ...hear('naru', 'suspect_bori', 'suspect_momo'), deduce('naru', ['ep02_c1', 'ep02_c2'])],
    p5: [code('p5', '2340')],
  },
  ep03: {
    p1: [...look('ep03_east_receipt', 'ep03_east_shelf'), code('p1', '5281')],
    p2: [...look('ep03_north_parcel'), pick('p2', { recipient: 'first', category: 'welcome' }), ...read('ep03_c1', 'ep03_c2', 'ep03_card')],
    p3: [...look('ep03_south_coupon'), use('ep03_item_coupon', 'hotspot', 'ep03_west_terminal'), ...read('ep03_t')],
    p4: [...look('ep03_south_statements'), ...hear('sora', 'suspect_dudu', 'naru'), deduce('sora', ['ep03_c1', 'ep03_c2'], 'hold')],
    p5: [code('p5', '2604')],
  },
  ep04: {
    p1: [...look('ep04_north_board'), pick('p1', { star: 'room', moon: 'station', heart: 'store' }), ...read('ep04_card')],
    p2: [...look('ep04_west_symbols', 'ep04_east_tools'), code('p2', '613'), use('ep04_item_key', 'hotspot', 'ep04_east_printer'), ...read('ep04_c2')],
    p3: [...look('ep04_south_pattern'), combine('ep04_item_frame', 'ep04_item_back'), ...read('ep04_t')],
    p4: [...look('ep04_south_statements', 'ep04_east_order'), ...hear('santa', 'tori', 'suspect_bori'), ...read('ep04_c1'), deduce('tori', ['ep04_c1', 'ep04_c2'], 'hub')],
    p5: [...look('ep04_west_archive'), ...read('ep04_c3'), code('p5', '0613')],
  },
  ep05: {
    p1: [...look('ep05_east_request', 'ep05_south_photo', 'ep05_west_transfer'), answer('p1', { order: ['request', 'mask', 'transfer'] }), ...read('ep05_guide')],
    p2: [pick('p2', { box: 'b', bundle: '404' }), ...read('ep05_c2', 'ep05_c3')],
    p3: [...look('ep05_south_chair', 'ep05_west_player'), use('ep05_item_opener', 'clue', 'ep05_letter'), ...read('ep05_t')],
    p4: [...look('ep05_east_register', 'ep05_south_statements'), ...read('ep05_c1'), ...hear('yeoul', 'gaon', 'suspect_momo'), deduce('gaon', ['ep05_c1', 'ep05_c2'])],
    p5: [combine('ep05_item_envelope', 'ep05_item_tape'), use('ep05_item_sealed', 'hotspot', 'ep05_north_door'), code('p5', '4406')],
  },
  ep06: {
    p1: [...look('ep06_north_display', 'ep06_east_ledger'), pick('p1', { total: '6', source: '404' }), ...read('ep06_c1')],
    p2: [...look('ep06_west_jobs'), answer('p2', { order: ['import', 'aggregate', 'approve'] }), ...read('ep06_c2')],
    p3: [...look('ep06_west_message'), pick('p3', { file: 'welcome' }), ...read('ep06_t')],
    p4: [...look('ep06_south_archive', 'ep06_south_statements'), ...read('ep06_summary'), ...hear('gaon', 'yeoul', 'tori'), deduce('gaon', ['ep06_c1', 'ep06_c2'], 'unchecked')],
    p5: [answer('p5', { step: 'include' }), answer('p5', { step: 'recount' }), answer('p5', { step: 'publish' })],
  },
};
