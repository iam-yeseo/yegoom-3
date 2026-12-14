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
const prove = (claimId: string, clueIds: string[]) => answer('p4', { claimId, clueIds });
const order = (puzzleId: PuzzleId, ids: string[]) => answer(puzzleId, { order: ids });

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
  ep07: {
    p1: [...look('ep07_north_strip', 'ep07_south_badge', 'ep07_south_shutter'), pick('p1', { from: '3', to: '4', change: 'mirror' }), ...read('ep07_c1')],
    p2: [...look('ep07_east_window', 'ep07_east_sampler', 'ep07_north_strip'), pick('p2', { doll: 'rabbit', stitch: 'moon2' }), ...read('ep07_c2')],
    p3: [...look('ep07_north_counter'), pick('p3', { envelope: 'photo' }), ...read('ep07_t')],
    p4: [...look('ep07_south_bench', 'ep07_west_statements'), ...read('ep07_c3'), ...hear('guest', 'suspect_dudu', 'photo_owner'), prove('mirror', ['ep07_c1', 'ep07_c2'])],
    p5: [pick('p5', { latch: 'middle', signal: 'rabbit' })],
  },
  ep08: {
    p1: [...look('ep08_north_poster', 'ep08_north_tags'), order('p1', ['fern', 'vine', 'tree']), ...read('ep08_c1')],
    p2: [...look('ep08_north_poster', 'ep08_east_window', 'ep08_east_sign'), pick('p2', { marks: 'both', origin: 'bakery' }), ...read('ep08_c2')],
    p3: [...look('ep08_west_seat'), pick('p3', { half: 'head' }), ...read('ep08_t')],
    p4: [...look('ep08_west_box', 'ep08_south_notes'), ...read('ep08_c3'), ...hear('danchu', 'bakery_owner', 'old_viewer'), prove('sign', ['ep08_c1', 'ep08_c2'])],
    p5: [...look('ep08_south_view'), pick('p5', { eye: 'low', direction: 'right' })],
  },
  ep09: {
    p1: [...look('ep09_north_tray', 'ep09_east_sample'), order('p1', ['c', 'a', 'b']), ...read('ep09_c1')],
    p2: [...look('ep09_north_tray', 'ep09_east_legend'), pick('p2', { a: '2', b: '3', c: '1' }), ...read('ep09_c2')],
    p3: [...look('ep09_south_pocket', 'ep09_west_postcards'), pick('p3', { postcard: 'umbrella' }), ...read('ep09_t')],
    p4: [...look('ep09_north_envelope', 'ep09_south_witness'), ...read('ep09_c3'), ...hear('stationer', 'suspect_bori', 'danchu'), prove('one', ['ep09_c1', 'ep09_c2'])],
    p5: [...look('ep09_west_counter'), order('p5', ['rabbit', 'ripple', 'lamp'])],
  },
  ep10: {
    p1: [...look('ep10_east_rail', 'ep10_east_tags', 'ep10_north_window'), pick('p1', { star: 'sky', reed: 'stream', brick: 'wall', line: 'low' }), ...read('ep10_c1')],
    p2: [...look('ep10_west_cuffs'), pick('p2', { spot: 'handle', sleeve: 'flower' }), ...read('ep10_c2')],
    p3: [...look('ep10_south_fish'), pick('p3', { fish: 'middle' }), ...read('ep10_t')],
    p4: [...look('ep10_south_seats', 'ep10_south_statements'), ...read('ep10_c3'), ...hear('laundry_owner', 'laundry_daughter', 'danchu'), prove('mother', ['ep10_c1', 'ep10_c2'])],
    p5: [...look('ep10_north_cue'), pick('p5', { view: 'inside', cloth: 'reed', touch: 'pull', across: 'release' })],
  },
  ep11: {
    p1: [...look('ep11_east_photos'), answer('p1', { picks: ['knot', 'groove'] }), ...read('ep11_c1')],
    p2: [...look('ep11_east_marks', 'ep11_south_prints'), order('p2', ['a', 'x', 'b', 'y', 'c']), ...read('ep11_c2')],
    p3: [...look('ep11_west_step'), pick('p3', { turn: 'keep', place: 'below' }), ...read('ep11_t')],
    p4: [...look('ep11_north_back', 'ep11_south_voices'), ...read('ep11_c3'), ...hear('photo_owner', 'laundry_owner', 'bakery_owner'), prove('cart', ['ep11_c1', 'ep11_c2'])],
    p5: [...look('ep11_north_poster', 'ep11_east_photos'), pick('p5', { studio: 'bag', laundry: 'stream', bakery: 'window' })],
  },
  ep12: {
    p1: [...look('ep12_north_map', 'ep12_east_viewfinder', 'ep12_east_rope'), pick('p1', { height: 'child', place: 'yard' }), ...read('ep12_c1')],
    p2: [...look('ep12_north_map', 'ep12_south_poster8'), pick('p2', { direction: 'bakery' }), ...read('ep12_c2')],
    p3: [...look('ep12_west_card'), pick('p3', { first: 'lay', second: 'dim' }), ...read('ep12_t')],
    p4: [...look('ep12_north_poster', 'ep12_south_notes'), ...read('ep12_c3'), ...hear('danchu', 'guest', 'bakery_owner'), prove('yard_bakery', ['ep12_c1', 'ep12_c2'])],
    p5: [pick('p5', { place: 'yard', direction: 'bakery', check: 'child' })],
  },
  ep13: {
    p1: [...look('ep13_north_case', 'ep13_east_board'), order('p1', ['square', 'star', 'triangle', 'circle']), ...read('ep13_c1')],
    p2: [...look('ep13_west_log', 'ep13_east_fan'), answer('p2', { picks: ['high', 'low'] }), ...read('ep13_c2')],
    p3: [...look('ep13_south_photo'), use('ep13_item_photo', 'hotspot', 'ep13_west_lamp'), ...read('ep13_t')],
    p4: [...look('ep13_south_box', 'ep13_south_letters'), ...read('ep13_c3'), ...hear('guest', 'suspect_dudu', 'yeoul'), prove('recorded', ['ep13_c1', 'ep13_c2'])],
    p5: [pick('p5', { from: '11', to: '16' })],
  },
  ep14: {
    p1: [...look('ep14_north_clock', 'ep14_north_dome'), code('p1', '1220'), ...read('ep14_c1')],
    p2: [...look('ep14_east_window', 'ep14_east_tape'), pick('p2', { place: 'alley', bell: 'spring' }), ...read('ep14_c2')],
    p3: [...look('ep14_west_alarm', 'ep14_west_glass'), order('p3', ['boot', 'cloud', 'sun', 'moon']), ...read('ep14_t')],
    p4: [...look('ep14_south_slips', 'ep14_south_letters'), ...read('ep14_c3'), ...hear('old_viewer', 'suspect_bori', 'guest'), prove('reply', ['ep14_c2', 'ep14_c3'])],
    p5: [pick('p5', { top: 'b', bottom: '27' })],
  },
  ep15: {
    p1: [...look('ep15_north_basket', 'ep15_north_samples'), pick('p1', { load: 'recorder', face: 'street' }), ...read('ep15_c2')],
    p2: [...look('ep15_east_map', 'ep15_east_calendar', 'ep15_west_bell'), order('p2', ['stationery', 'clock', 'bakery', 'laundry']), ...read('ep15_c3')],
    p3: [...look('ep15_south_bag'), use('ep15_item_charm', 'hotspot', 'ep15_west_helmet'), ...read('ep15_t')],
    p4: [...look('ep15_south_book', 'ep15_south_notes'), ...read('ep15_c1'), ...hear('naru', 'bakery_owner', 'laundry_daughter'), prove('collect', ['ep15_c2', 'ep15_c3'])],
    p5: [pick('p5', { stop: '34', track: 'right' })],
  },
  ep16: {
    p1: [...look('ep16_east_recorder', 'ep16_north_tub'), pick('p1', { water: 'empty', short: 'rim', long: 'body' }), ...read('ep16_c1')],
    p2: [...look('ep16_north_tomato', 'ep16_west_log', 'ep16_east_recorder'), answer('p2', { picks: ['f40', 'f46'] }), ...read('ep16_c3')],
    p3: [...look('ep16_south_gloves', 'ep16_south_apron'), order('p3', ['moon', 'sun', 'star']), ...read('ep16_t')],
    p4: [...look('ep16_east_chime', 'ep16_west_notes'), ...read('ep16_c2'), ...hear('laundry_daughter', 'laundry_owner', 'naru'), prove('play', ['ep16_c1', 'ep16_c3'])],
    p5: [code('p5', '0201')],
  },
  ep17: {
    p1: [...look('ep17_north_phone', 'ep17_south_case'), order('p1', ['first', 'loop', 'wind', 'back', 'end']), ...read('ep17_c1')],
    p2: [...look('ep17_east_phones', 'ep17_east_mic'), pick('p2', { output: 'c', location: 'eaves', sneeze: 'b' }), ...read('ep17_c2')],
    p3: [...look('ep17_west_drawers', 'ep17_west_ribbon'), combine('ep17_case', 'ep17_ribbon'), ...read('ep17_t')],
    p4: [...look('ep17_south_photo', 'ep17_south_notes'), ...read('ep17_c3'), ...hear('yeoul', 'guest', 'danchu'), prove('air', ['ep17_c1', 'ep17_c2'])],
    p5: [pick('p5', { reel: 'green', line: 'c' })],
  },
  ep18: {
    p1: [...look('ep18_south_book', 'ep18_west_phones'), pick('p1', { market: '45', lamp: '47' }), ...read('ep18_c1')],
    p2: [...look('ep18_north_mic', 'ep18_east_window', 'ep18_south_tape'), answer('p2', { picks: ['d', 'c'] }), ...read('ep18_c3')],
    p3: [...look('ep18_west_mail'), pick('p3', { who: 'player', what: 'full' }), ...read('ep18_t')],
    p4: [...look('ep18_south_bell', 'ep18_east_notes'), ...read('ep18_c2'), ...hear('guest', 'suspect_dudu', 'yeoul'), prove('live', ['ep18_c1', 'ep18_c3'])],
    p5: [pick('p5', { source: 'pair', cue: '47', action: 'on' })],
  },
};
