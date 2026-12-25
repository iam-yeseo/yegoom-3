import { describe, expect, it } from 'vitest';
import type { ChatMessage, ChatPage } from '../shared/chat';
import { clockOf, daysOf, merge, partsOf, photoSize, reactionsOf, whenOf, type Outgoing } from '../src/chat/room';

const at = (kst: string) => Date.parse(`${kst}+09:00`);
const say = (id: number, userId: string, when: string, more: Partial<ChatMessage> = {}): ChatMessage =>
  ({ id, userId, text: `말 ${id}`, photo: null, replyTo: null, reactions: [], createdAt: at(when), ...more });
const page = (messages: ChatMessage[], version: number, more: Partial<ChatPage> = {}): ChatPage => ({ messages, people: [], version, serverNow: 0, ...more });
const outgoing = (requestId: string, when: string, more: Partial<Outgoing> = {}): Outgoing =>
  ({ requestId, text: '보내는 말', image: null, width: 0, height: 0, replyTo: null, at: at(when), failed: false, progress: 0, ...more });

describe('what the chat screen shows', () => {
  it('puts a change in the place of the message and new ones at the end', () => {
    const room = merge(null, page([say(5, 'min', '2026-12-24T09:12:00'), say(6, 'siwon', '2026-12-24T09:13:00')], 6, { older: true }));
    const changed = merge(room, page([say(7, 'min', '2026-12-24T09:14:00'), { ...room.messages[0]!, reactions: [{ userId: 'siwon', kind: 'heart' }] }], 8));
    expect(changed.messages.map(({ id }) => id)).toEqual([5, 6, 7]);
    expect(changed.messages[0]!.reactions).toHaveLength(1);
    expect(changed).toMatchObject({ version: 8, older: true });
    // An older page says nothing about what is new.
    const back = merge(changed, page([say(4, 'min', '2026-12-24T09:11:00')], 9, { older: false }), true);
    expect(back.messages.map(({ id }) => id)).toEqual([4, 5, 6, 7]);
    expect(back).toMatchObject({ version: 8, older: false });
    expect(merge(back, page([say(90, 'min', '2026-12-25T09:11:00')], 200, { reset: true, older: true })).messages).toHaveLength(1);
  });

  it('groups what one person said within a minute, by the day in Korea', () => {
    const room = merge(null, page([
      say(1, 'min', '2026-12-24T23:59:10'), say(2, 'min', '2026-12-24T23:59:50'), say(3, 'me', '2026-12-24T23:59:55'),
      say(4, 'min', '2026-12-25T00:00:01'), say(5, 'min', '2026-12-25T00:01:01'),
    ], 5));
    const days = daysOf(room, [], 'me');
    expect(days.map(day => [day.label, day.groups.map(group => [group.userId, group.mine, group.entries.length])])).toEqual([
      ['2026년 12월 24일 목요일', [['min', false, 2], ['me', true, 1]]],
      ['2026년 12월 25일 금요일', [['min', false, 1], ['min', false, 1]]],
    ]);
  });

  it('shows a message on its way once, also when its answer was lost', () => {
    const room = merge(null, page([say(1, 'min', '2026-12-24T12:00:30')], 1));
    // A device clock that is behind does not put it before what was already said.
    const waiting = daysOf(room, [outgoing('a', '2026-12-24T11:00:00', { image: 'data:x', text: null, width: 4, height: 3 })], 'me');
    expect(waiting[0]!.groups[1]!.entries[0]).toMatchObject({ key: 'a', photo: { width: 4, height: 3 }, outgoing: { progress: 0 } });
    const arrived = merge(room, page([say(2, 'me', '2026-12-24T12:00:40', { requestId: 'a' })], 2));
    const entries = daysOf(arrived, [outgoing('a', '2026-12-24T12:00:39')], 'me').flatMap(day => day.groups.flatMap(group => group.entries));
    expect(entries.map(({ key, outgoing: item }) => [key, !!item])).toEqual([['1', false], ['a', false]]);
  });

  it('tells times and sizes the way a messenger does', () => {
    expect(['00:05', '09:12', '12:41', '23:59'].map(time => clockOf(at(`2026-12-24T${time}:00`)))).toEqual(['오전 12:05', '오전 9:12', '오후 12:41', '오후 11:59']);
    expect(whenOf(at('2026-12-24T12:41:00'), at('2026-12-24T23:00:00'))).toBe('오늘 오후 12:41');
    expect(whenOf(at('2026-12-24T12:41:00'), at('2026-12-25T00:01:00'))).toBe('12월 24일 오후 12:41');
    expect(photoSize({ width: 1000, height: 667 })).toEqual({ width: 220, height: 147 });
    expect(photoSize({ width: 900, height: 1280 })).toEqual({ width: 197, height: 280 });
    expect(photoSize({ width: 40, height: 1280 })).toEqual({ width: 80, height: 280 });
  });

  it('counts each reaction with who left it, and finds addresses in the text', () => {
    expect(reactionsOf(say(1, 'min', '2026-12-24T12:00:00', { reactions: [{ userId: 'a', kind: 'wow' }, { userId: 'b', kind: 'heart' }, { userId: 'c', kind: 'wow' }] })))
      .toEqual([['wow', ['a', 'c']], ['heart', ['b']]]);
    expect(partsOf('이거 https://example.com/a?b=1 봐')).toEqual([{ text: '이거 ', link: false }, { text: 'https://example.com/a?b=1', link: true }, { text: ' 봐', link: false }]);
    expect(partsOf('javascript:alert(1) <b>굵게</b>')).toEqual([{ text: 'javascript:alert(1) <b>굵게</b>', link: false }]);
  });
});
