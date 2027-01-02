/** 수다방, the one group room. Both sides read the limits from here. */
/** For somebody the operator lets only read. */
export const CHAT_OFF_MESSAGE = '지금은 읽기만 할 수 있어요. 궁금한 것은 운영자에게 물어봐 주세요.';
export const CHAT_RULES = {
  /** Characters in one message (the database checks the same number). */
  textMax: 500,
  /** The picture picked on the phone. It is made smaller before it is sent. */
  pickMaxBytes: 5 * 1024 * 1024,
  photo: { maxSide: 1280, maxBytes: 440 * 1024 },
  photoDays: 7,
  /** One person's photos kept at once: with photoDays, the most room a single account can fill (about 18 MB). */
  photosKept: 40,
  /** One person's messages in a short while. Counted among the newest `among` messages of the room. */
  burst: { messages: 20, withinMs: 30_000, among: 40 },
  /** Messages on the first screen, and on each page further back. */
  page: 40,
  /** Past this many changes at once, a screen starts over from the newest page. */
  changes: 100,
  pollMs: 3_000,
  /** A room nobody has written in for a while is asked less often. */
  quietAfterMs: 3 * 60_000,
  quietPollMs: 10_000,
  /** With the room open but nobody touching the screen for five minutes, and for thirty. */
  idlePollMs: 30_000,
  awayPollMs: 60_000,
} as const;

/** The pictures are `public/chat/<kind>.webp`; the database checks the same names. */
export const CHAT_REACTIONS = [
  { kind: 'heart', label: '하트' }, { kind: 'thumb', label: '엄지 척' }, { kind: 'laugh', label: '웃음' },
  { kind: 'wow', label: '놀람' }, { kind: 'sad', label: '눈물' }, { kind: 'check', label: '확인' },
] as const;
export type ChatReaction = typeof CHAT_REACTIONS[number]['kind'];
export const isChatReaction = (value: unknown): value is ChatReaction => CHAT_REACTIONS.some(({ kind }) => kind === value);

export interface ChatPhoto { width: number; height: number; /** Gone from this moment (epoch ms). */ until: number }
export interface ChatMessage {
  id: number;
  userId: string;
  /** Only on the reader's own messages: which one of those just sent this is. */
  requestId?: string;
  text: string | null;
  photo: ChatPhoto | null;
  /** An operator has hidden it: neither its words nor its photo are sent. */
  hidden?: true;
  replyTo: { id: number; userId: string; /** null for a photo. */ text: string | null; hidden?: true } | null;
  /** In the order they came. */
  reactions: { userId: string; kind: ChatReaction }[];
  createdAt: number;
}
export interface ChatPerson { id: string; username: string; displayName: string }
export interface ChatPage {
  messages: ChatMessage[];
  people: ChatPerson[];
  /** Ask for what comes after it with `since`. */
  version: number;
  /** There are messages before these. Left out when only changes are sent. */
  older?: boolean;
  /** Too much has changed: drop what is on screen and start from this page. */
  reset?: true;
  serverNow: number;
}
export type ChatUpdate = ChatPage | { unchanged: true; version: number; serverNow: number };
export interface ChatSendInput { requestId: string; text?: string; image?: string; replyTo?: number }
/** What is left of a message after sending it or reacting to it. */
export interface ChatReceipt { message: ChatMessage; serverNow: number }

/** What to send of what was typed: no spaces or empty lines around it. */
export const chatText = (value: string) => value.normalize('NFC').replace(/\r\n?/g, '\n').trim();
export const chatLength = (value: string) => [...value].length;
