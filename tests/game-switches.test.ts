import { describe, expect, it } from 'vitest';
import { sinceResume } from '../worker/game-switches';
import { SWITCHES, SWITCH_GAMES, SWITCH_PREDICTIONS, SWITCH_SHOP, blockedWhileOff, isSwitchGame, isSwitchId, switchGameForPath, switchGameName, switchShopForPath } from '../shared/game-switches';

describe('game on/off switches', () => {
  it('lists every game once, with the name the home screen shows', () => {
    expect(new Set(SWITCH_GAMES.map(game => game.id)).size).toBe(SWITCH_GAMES.length);
    expect(SWITCH_GAMES.map(game => game.id)).toEqual(
      ['olympics', 'catchmind', 'vault', 'quiz', 'snack', 'bingo', 'yacht', 'toilet', 'bungeo', 'santa', 'subway', 'escape', 'mystery', 'claw', 'freethrow', 'curling', 'penalty', 'yacht-single']);
    expect(switchGameName('olympics')).toBe('제1회 예굼 올림픽');
    expect(switchGameName('yacht-single')).toBe('야추다이스 싱글');
    expect(switchGameName('snack')).toBe('예기요');
    expect(switchGameName('quiz')).toBe('벼락퀴즈대회');
    expect(switchGameName('escape')).toBe('예굼방탈출');
    expect(switchGameName('mystery')).toBe('예굼탐정단');
    expect(switchGameName('subway')).toBe('초속 0cm');
    expect(switchGameName('bungeo')).toBe('[실험실] 붕어빵 타이쿤');
    // The prediction games keep their own dated switch; the shop and the market are not games here.
    for (const other of ['wake', 'offwork', 'luck', 'stock', 'shop', 'lotto', '', null, 3]) expect(isSwitchGame(other)).toBe(false);
  });

  it('finds the game of an API path and of a screen path', () => {
    for (const [path, game] of [
      ['/api/claw/play', 'claw'], ['/api/catchmind', 'catchmind'], ['/api/catchmind/rounds/abc/image', 'catchmind'],
      ['/api/arcade/curling/sets', 'curling'], ['/api/arcade/penalty', 'penalty'],
      ['/api/vault/enter', 'vault'], ['/api/mystery/runs', 'mystery'], ['/play/toilet', 'toilet'], ['/play/vault/2026-12-21:1', 'vault'],
      ['/api/snack/order', 'snack'], ['/play/snack', 'snack'],
      ['/api/quiz/start', 'quiz'], ['/play/quiz/solve', 'quiz'],
      ['/api/yacht/roll', 'yacht'], ['/play/yacht', 'yacht'],
      ['/api/yacht-single/roll', 'yacht-single'], ['/play/yacht-single', 'yacht-single'],
      ['/api/bungeo', 'bungeo'], ['/play/bungeo', 'bungeo'],
      ['/api/olympics/start', 'olympics'],
    ] as const) expect(switchGameForPath(path), path).toBe(game);
    for (const path of ['/api/shop/lotto', '/api/shop', '/api/games/wake/predict', '/api/stock/trade', '/api/admin/game-switches/claw',
      '/api/me/attendance', '/api/clawx', '/play/kuji2', '/shop/slot', '/api/shop/kuji', '/play/kuji', '/']) expect(switchGameForPath(path), path).toBeNull();
  });

  it('refuses new plays only: reads and the close of a set already under way pass', () => {
    expect(blockedWhileOff('/api/freethrow/sets', 'POST')).toBe('freethrow');
    expect(blockedWhileOff('/api/bingo/create', 'POST')).toBe('bingo');
    expect(blockedWhileOff('/api/bingo/item', 'POST')).toBe('bingo');
    expect(blockedWhileOff('/api/yacht/takeover', 'POST')).toBe('yacht');
    expect(blockedWhileOff('/api/yacht-single/start', 'POST')).toBe('yacht-single');
    expect(blockedWhileOff('/api/yacht-single/roll', 'POST')).toBe('yacht-single');
    expect(blockedWhileOff('/api/mystery/runs', 'POST')).toBe('mystery');
    expect(blockedWhileOff('/api/snack/order', 'POST')).toBe('snack');
    expect(blockedWhileOff('/api/quiz/start', 'POST')).toBe('quiz');
    expect(blockedWhileOff('/api/bungeo', 'POST')).toBe('bungeo');
    for (const [path, method] of [
      ['/api/bungeo', 'GET'], ['/api/yacht-single', 'GET'],
      ['/api/freethrow', 'GET'], ['/api/vault', 'GET'], ['/api/bingo', 'HEAD'],
      // A question already opened can still be answered: its 30 seconds do not wait.
      ['/api/snack', 'GET'], ['/api/quiz', 'GET'], ['/api/quiz/answer', 'POST'],
      ['/api/freethrow/finish', 'POST'], ['/api/santa/finish', 'POST'], ['/api/subway/finish', 'POST'], ['/api/arcade/curling/finish', 'POST'],
      ['/api/mystery/actions', 'POST'], ['/api/mystery/keep', 'POST'], ['/play/claw', 'POST'],
    ] as const) expect(blockedWhileOff(path, method), path).toBeNull();
  });

  it('switches what the shop sells apart from the games: no new purchase, but a bought ticket can still be scratched', () => {
    expect(SWITCH_SHOP.map(item => item.id)).toEqual(['lotto', 'speetto', 'slot', 'tag', 'kuji']);
    expect(new Set(SWITCHES.map(item => item.id)).size).toBe(SWITCH_PREDICTIONS.length + SWITCH_GAMES.length + SWITCH_SHOP.length);
    expect(switchGameName('tag')).toBe('별명 태그 뽑기');
    for (const { id } of SWITCH_SHOP) { expect(isSwitchId(id), id).toBe(true); expect(isSwitchGame(id), id).toBe(false); }
    for (const other of ['shop', 'stock', 'prediction', '', null]) expect(isSwitchId(other)).toBe(false);
    for (const [path, product] of [['/api/shop/kuji', 'kuji'], ['/shop/kuji', 'kuji'], ['/api/shop/lotto', 'lotto'], ['/api/shop/speetto', 'speetto'], ['/api/shop/speetto/reveal', 'speetto'],
      ['/api/shop/slot', 'slot'], ['/api/shop/tag', 'tag'], ['/shop/tag/inventory', 'tag']] as const) expect(switchShopForPath(path), path).toBe(product);
    // Wearing or evolving a tag is not a purchase.
    for (const path of ['/api/shop', '/api/me/nickname-tag/evolve', '/api/lotto', '/api/shop/lottox']) expect(switchShopForPath(path), path).toBeNull();
    for (const path of ['/api/shop/kuji', '/api/shop/lotto', '/api/shop/speetto', '/api/shop/slot', '/api/shop/tag']) {
      expect(blockedWhileOff(path, 'POST'), path).toBe(path.slice(10));
      expect(blockedWhileOff(path, 'GET'), path).toBeNull();
    }
    for (const path of ['/api/shop/speetto/reveal', '/api/me/nickname-tag', '/api/me/nickname-tag/discard', '/api/me/nickname-tag/evolve']) expect(blockedWhileOff(path, 'POST'), path).toBeNull();
  });

  it('counts a turn wait from the moment the game was switched back on, when that is later', () => {
    const start = Date.parse('2026-12-15T03:00:00Z');
    expect(sinceResume('bingo', start, null)).toBe(start);
    expect(sinceResume('bingo', start, undefined)).toBe(start);
    expect(sinceResume('bingo', start, '2026-12-15T02:00:00.000Z')).toBe(start);
    expect(sinceResume('bingo', start, '2026-12-15T04:30:00.000Z')).toBe(Date.parse('2026-12-15T04:30:00Z'));
  });
});
