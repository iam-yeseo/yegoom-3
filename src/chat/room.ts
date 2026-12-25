/** What the 수다방 screen shows, worked out from what the server sent. */
import type { ChatMessage, ChatPage, ChatPerson } from "../../shared/chat";

export interface Room { messages: ChatMessage[]; people: ChatPerson[]; version: number; older: boolean }
/** On its way to the server, or stopped on the way. */
export interface Outgoing {
  requestId: string; text: string | null; image: string | null; width: number; height: number;
  replyTo: ChatMessage["replyTo"]; at: number; failed: boolean; /** 0 to 1, of a photo. */ progress: number;
}
/** One bubble. The key stays when an own message turns from outgoing into sent. */
export type Entry = ChatMessage & { key: string; outgoing?: Outgoing };
/** What one person said within one minute: one name, one tail and one time. */
export interface Group { key: string; userId: string; mine: boolean; entries: Entry[] }
export interface Day { key: number; label: string; groups: Group[] }

const KST = 9 * 3_600_000;
const dayOf = (at: number) => Math.floor((at + KST) / 86_400_000);
const minuteOf = (at: number) => Math.floor(at / 60_000);
const labels = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", ...options });
const date = labels({ year: "numeric", month: "long", day: "numeric", weekday: "long" });
const shortDate = labels({ month: "long", day: "numeric" });
/** "오전 9:12", as a messenger tells the time. */
export function clockOf(at: number): string {
  const minutes = minuteOf(at + KST) % 1440, hour = Math.floor(minutes / 60);
  return `${hour < 12 ? "오전" : "오후"} ${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")}`;
}
export const dateOf = (at: number) => shortDate.format(at);
export const whenOf = (at: number, now: number) => `${dayOf(at) === dayOf(now) ? "오늘" : dateOf(at)} ${clockOf(at)}`;

/** Puts messages where they belong, in place of what was known of them. */
export function withMessages(room: Room, messages: ChatMessage[]): Room {
  const byId = new Map([...room.messages, ...messages].map(message => [message.id, message]));
  return { ...room, messages: [...byId.values()].sort((a, b) => a.id - b.id) };
}
/** Changes since the last look, or a page further back (which says nothing about what is new). */
export function merge(room: Room | null, page: ChatPage, back = false): Room {
  if (!room || page.reset) return { messages: page.messages, people: page.people, version: page.version, older: !!page.older };
  return { ...withMessages(room, page.messages), people: page.people, version: back ? room.version : page.version, older: back ? !!page.older : room.older };
}

export function daysOf(room: Room, outbox: readonly Outgoing[], me: string): Day[] {
  const sent = new Set(room.messages.map(message => message.requestId));
  const latest = room.messages.at(-1)?.createdAt ?? 0;
  const entries: Entry[] = [
    ...room.messages.map(message => ({ ...message, key: message.requestId ?? String(message.id) })),
    // Its answer may have been lost while the message itself arrived.
    ...outbox.filter(item => !sent.has(item.requestId)).map(item => ({
      id: 0, key: item.requestId, userId: me, text: item.text, replyTo: item.replyTo, reactions: [], outgoing: item,
      photo: item.image ? { width: item.width, height: item.height, until: Infinity } : null,
      // This device's clock may be behind the server's.
      createdAt: Math.max(item.at, latest),
    })),
  ];
  const days: Day[] = [];
  for (const entry of entries) {
    const key = dayOf(entry.createdAt);
    let day = days.at(-1);
    if (day?.key !== key) days.push(day = { key, label: date.format(entry.createdAt), groups: [] });
    const last = day.groups.at(-1), before = last?.entries[0];
    if (last && before?.userId === entry.userId && minuteOf(before.createdAt) === minuteOf(entry.createdAt)) last.entries.push(entry);
    else day.groups.push({ key: entry.key, userId: entry.userId, mine: entry.userId === me, entries: [entry] });
  }
  return days;
}
/** Each kind once, with who left it, in the order they came. */
export function reactionsOf({ reactions }: ChatMessage) {
  const kinds = new Map<ChatMessage["reactions"][number]["kind"], string[]>();
  for (const { kind, userId } of reactions) kinds.set(kind, [...kinds.get(kind) ?? [], userId]);
  return [...kinds];
}
/** The size on screen: at most 220 wide and 280 high, in its own shape. */
export function photoSize({ width, height }: { width: number; height: number }) {
  const scale = Math.min(220 / width, 280 / height, 1);
  return { width: Math.max(80, Math.round(width * scale)), height: Math.max(44, Math.round(height * scale)) };
}
/** Words and web addresses, so an address can be opened. */
export function partsOf(text: string): { text: string; link: boolean }[] {
  return text.split(/(https?:\/\/[^\s<>"']+)/).map((part, index) => ({ text: part, link: index % 2 === 1 })).filter(part => part.text);
}
