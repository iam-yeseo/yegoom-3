import type { ChatMessage, ChatPerson, ChatReaction, ChatReceipt, ChatSendInput, ChatUpdate } from "../../shared/chat";
import { CHAT_RULES } from "../../shared/chat";
import type { ReportReason } from "../../shared/reports";
import { api } from "../api";
import { previewScores } from "../sample";

export interface ChatClient {
  read(query: { since?: number; before?: number }): Promise<ChatUpdate>;
  send(input: ChatSendInput, onProgress: (part: number) => void): Promise<ChatReceipt>;
  react(id: number, kind: ChatReaction | null): Promise<ChatReceipt>;
  report(id: number, reason: ReportReason): Promise<unknown>;
  photo(id: number): string;
}
export const serverChat = (userId: string): ChatClient => ({
  read: ({ since, before }) => api.chat(userId, since !== undefined ? `?since=${since}` : before !== undefined ? `?before=${before}` : ""),
  send: (input, onProgress) => api.sendChat(userId, input, onProgress),
  react: (id, kind) => api.reactToChat(userId, id, kind),
  report: (id, reason) => api.reportChat(userId, id, reason),
  photo: id => `/api/chat/${id}/photo`,
});

/** The serverless preview: a conversation of this visit only. */
let kept: { messages: ChatMessage[]; photos: Map<number, string>; version: number } | null = null;
function sampleRoom(me: string) {
  const today = Math.floor((Date.now() + 9 * 3_600_000) / 86_400_000) * 86_400_000 - 9 * 3_600_000;
  const at = (hour: number, minute: number) => today - 86_400_000 + (hour * 60 + minute) * 60_000;
  const say = (id: number, userId: string, createdAt: number, text: string | null, more: Partial<ChatMessage> = {}): ChatMessage =>
    ({ id, userId, text, photo: null, replyTo: null, reactions: [], createdAt, ...more });
  return {
    version: 7, photos: new Map([[4, "/bungeo/shop.webp"]]),
    messages: [
      say(1, "siwon", at(9, 12), "오늘 금고 털기 19시 마감이래"),
      say(2, "siwon", at(9, 12), "다들 잊지 마", { reactions: [{ userId: "min", kind: "check" }, { userId: me, kind: "check" }] }),
      say(3, me, at(9, 20), "헐 지금 간다", { requestId: "sample-3" }),
      say(4, "min", at(12, 41), null, { photo: { width: 1000, height: 667, until: at(12, 41) + CHAT_RULES.photoDays * 86_400_000 } }),
      say(5, "min", at(12, 41), "점심에 진짜 붕어빵 먹음", { reactions: [{ userId: "siwon", kind: "heart" }, { userId: me, kind: "heart" }, { userId: "soeun", kind: "wow" }] }),
      say(6, me, at(12, 44), "내 가게보다 장사 잘될 듯", { requestId: "sample-6", replyTo: { id: 4, userId: "min", text: null } }),
      say(7, "siwon", at(15, 5), "야추 이긴 사람이 팥 붕어빵 먹기"),
    ],
  };
}
export function previewChat(me: { id: string; username: string }): ChatClient {
  const room = kept ??= sampleRoom(me.id);
  const people: ChatPerson[] = Object.keys(previewScores).map(username => ({ id: username === me.username ? me.id : username, username, displayName: username }));
  const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
  return {
    async read({ since }) {
      if (since === room.version) return { unchanged: true, version: room.version, serverNow: Date.now() };
      return { messages: [...room.messages], people, version: room.version, older: false, serverNow: Date.now() };
    },
    async send({ requestId, text, image, replyTo }, onProgress) {
      if (image) for (const part of [.3, .6, .9]) { onProgress(part); await wait(220); }
      const quoted = room.messages.find(message => message.id === replyTo);
      const size = image ? await sizeOf(image) : null;
      const message: ChatMessage = { id: room.messages.at(-1)!.id + 1, requestId, userId: me.id, text: text ?? null, reactions: [], createdAt: Date.now(),
        photo: size && { ...size, until: Date.now() + CHAT_RULES.photoDays * 86_400_000 },
        replyTo: quoted ? { id: quoted.id, userId: quoted.userId, text: quoted.text } : null };
      if (image) room.photos.set(message.id, image);
      room.messages.push(message);
      room.version++;
      return { message, serverNow: Date.now() };
    },
    async react(id, kind) {
      const index = room.messages.findIndex(message => message.id === id), found = room.messages[index]!;
      room.messages[index] = { ...found, reactions: [...found.reactions.filter(({ userId }) => userId !== me.id), ...(kind ? [{ userId: me.id, kind }] : [])] };
      room.version++;
      return { message: room.messages[index]!, serverNow: Date.now() };
    },
    report: () => wait(300),
    photo: id => room.photos.get(id) ?? "",
  };
}
function sizeOf(url: string) {
  return new Promise<{ width: number; height: number }>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = reject;
    image.src = url;
  });
}
