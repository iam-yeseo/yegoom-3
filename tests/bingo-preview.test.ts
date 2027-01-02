import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bingoWordsProblem, randomBingoBoard } from '../shared/bingo';
import { BINGO_CHOICES } from '../shared/bingo-plus';
import type { CatchmindPlayer } from '../shared/types';
import { setLiveRows } from '../shared/live';
import { createBingoPreview } from '../src/bingo-preview';

const configure = (words: number, items: number) => setLiveRows([{ key: 'bingo.words', at: 0, value: words }, { key: 'bingo.items', at: 0, value: items }]);

const viewer: CatchmindPlayer = { id: 'yeseo', username: 'yeseo', displayName: '예서', photoVersion: null, character: 'bunny' };
const create = { requestId: 'make-preview-game', topic: '분식집', lines: 3 };

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-15T03:00:00Z')); });
afterEach(() => { vi.useRealTimers(); setLiveRows([]); });

describe('bingo preview settings', () => {
  it('updates the next pool without changing a filling board, even across a change of leader', async () => {
    const engine = createBingoPreview(viewer);
    configure(100, 8);
    const { bingo, version } = await engine.mutate('create', create);
    expect(bingoWordsProblem(bingo.game!.words, 100)).toBeNull();
    configure(25, 0);
    expect(engine.read(version)).toMatchObject({ unchanged: true });
    await engine.mutate('cancel', { gameId: bingo.game!.id });
    vi.advanceTimersByTime(3000);
    const next = engine.read();
    if ('unchanged' in next) throw new Error('Expected the next preview board');
    expect(next.bingo.game!.words).toHaveLength(25);
    expect(next.bingo.game!.itemCount).toBe(0);
    const gameId = next.bingo.game!.id, shuffleId = crypto.randomUUID();
    const started = await engine.mutate('board', { gameId, shuffleId });
    expect(started.bingo.game!.plus).toBeUndefined();
    expect(started.bingo.game!.status).toBe('playing');
    expect(started.bingo.game!.seats.find(seat => seat.player.id === viewer.id)?.cells)
      .toEqual(await randomBingoBoard(next.bingo.game!.words, gameId, viewer.id, shuffleId));
  });

  it('checks the original item count on submission and keeps the full hand when the setting changes', async () => {
    const engine = createBingoPreview(viewer);
    configure(25, 8);
    const { bingo } = await engine.mutate('create', create);
    const input = { gameId: bingo.game!.id, shuffleId: crypto.randomUUID() };
    configure(50, 1);
    await expect(engine.mutate('board', { ...input, items: ['box'] })).rejects.toMatchObject({ status: 400 });
    const started = await engine.mutate('board', { ...input, items: BINGO_CHOICES });
    expect(started.bingo.game!.plus?.mine?.hand).toEqual(BINGO_CHOICES);
    expect(started.bingo.game!.itemCount).toBe(8);
    expect(started.bingo.itemCount).toBe(1);
  });

  it('accepts only the submitted shuffle, rejects manual boards and locks the board after starting', async () => {
    const engine = createBingoPreview(viewer);
    configure(100, 2);
    const { bingo } = await engine.mutate('create', create);
    const gameId = bingo.game!.id, words = bingo.game!.words, shuffleId = crypto.randomUUID();
    const input = { gameId, items: BINGO_CHOICES.slice(0, 2) };
    const forged = { ...input, shuffleId, cells: words.slice(0, 25) };
    await expect(engine.mutate('board', forged)).rejects.toMatchObject({ code: 'INVALID_BOARD' });
    await expect(engine.mutate('board', input)).rejects.toMatchObject({ code: 'INVALID_BOARD' });
    await expect(engine.mutate('board', { ...input, shuffleId: 'bad' })).rejects.toMatchObject({ code: 'INVALID_BOARD' });
    await expect(engine.mutate('board', { gameId, shuffleId })).rejects.toMatchObject({ code: 'ITEMS_REQUIRED' });
    const started = await engine.mutate('board', { ...input, shuffleId });
    expect(started.bingo.game!.seats.find(seat => seat.player.id === viewer.id)?.cells)
      .toEqual(await randomBingoBoard(words, gameId, viewer.id, shuffleId));
    expect(started.bingo.game!.plus?.mine?.hand).toEqual(input.items);
    await expect(engine.mutate('board', { ...input, shuffleId: crypto.randomUUID() })).rejects.toMatchObject({ code: 'ALREADY_STARTED' });
  });

  it('cannot save a pending shuffle after its game was cancelled', async () => {
    const engine = createBingoPreview(viewer);
    const { bingo } = await engine.mutate('create', create);
    const gameId = bingo.game!.id;
    const pending = engine.mutate('board', { gameId, shuffleId: crypto.randomUUID(), items: ['stamp', 'shield'] });
    const cancelled = await engine.mutate('cancel', { gameId });
    await expect(pending).rejects.toMatchObject({ status: 409 });
    expect(engine.read(cancelled.version)).toMatchObject({ unchanged: true });
  });
});
