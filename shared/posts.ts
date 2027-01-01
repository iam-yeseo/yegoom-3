import { EVENTS, eventCap, eventEffect, eventPeriod } from './events';
import type { Notice } from './notices';

/** 공지 an operator writes in the console. The posts of a patch are in shared/notices.ts; readers see one list. */
export interface Post {
  id: string; title: string; summary: string; lines: string[];
  /** Epoch milliseconds: the moment it appears. */
  at: number; pinned: boolean;
}
/** As the operators see it: posts that have not appeared yet too, and whether everybody's devices are told. */
export interface OpsPost extends Post { push: boolean; by: string }
export interface PostInput { id?: string; title: string; summary: string; lines: string[]; /** null: now */ at: string | null; pinned: boolean; push: boolean }
export const POST_RULES = {
  titleMax: 40, summaryMax: 100, lineMax: 200, lines: 10,
  /** How many of the newest a reader gets. A pinned one stays however old it is. */
  shown: 10, listed: 40,
  /** A scheduled one's notification is not sent when the service was down for longer than this. */
  pushLateMs: 6 * 3_600_000,
  /** How long an event's own post stays after it has ended. */
  eventKeepMs: 7 * 86_400_000,
} as const;
const ID = /^(post|event)-[\w-]{6,80}$/;
/** Whether an id can be one of these posts. Which ones exist is known to the database only. */
export const isPostId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);

/** The posts that the events of the console put up by themselves, from the moment each starts. */
export const eventPosts = (now: number): Post[] => EVENTS.list.filter(event => event.notice && event.from <= now && now < event.until + POST_RULES.eventKeepMs)
  .map(event => ({ id: `event-${event.id}`, title: event.name, summary: eventEffect(event), at: event.from, pinned: false,
    lines: [`${eventPeriod(event)} 열려요.`, eventEffect(event), eventCap(event)].filter((line): line is string => !!line) }));

const dateOf = (at: number) => new Date(at + 9 * 3_600_000).toISOString().slice(0, 10);
export const postNotice = ({ id, title, summary, lines, at, pinned }: Post): Notice =>
  ({ id, title, summary, date: dateOf(at), items: lines.map(body => ({ title: '', body })), ...(pinned && { pinned: true as const }) });
/** One list: pinned first, then the newest day first. On one day the operator's own come before a patch's. */
export function allNotices(notices: readonly Notice[], posts: readonly Post[]): Notice[] {
  const mine = [...posts].sort((a, b) => b.at - a.at).map(postNotice);
  return [...mine, ...notices].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

const clean = (value: unknown) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
/** The post as it will be stored, or what is wrong with it. */
export function readPost(input: Record<string, unknown>, now: number): { post: Omit<OpsPost, 'id' | 'by'> } | { problem: string } {
  const title = clean(input.title), summary = clean(input.summary), lines = Array.isArray(input.lines) ? input.lines.map(clean).filter(Boolean) : [];
  const at = input.at === null || input.at === undefined ? now : typeof input.at === 'string' ? Date.parse(input.at) : NaN;
  if (!title || title.length > POST_RULES.titleMax) return { problem: `제목은 1~${POST_RULES.titleMax}자로 적어 주세요.` };
  if (!summary || summary.length > POST_RULES.summaryMax) return { problem: `한 줄 요약은 1~${POST_RULES.summaryMax}자로 적어 주세요.` };
  if (lines.length > POST_RULES.lines || lines.some(line => line.length > POST_RULES.lineMax)) return { problem: `내용은 ${POST_RULES.lines}줄까지, 한 줄에 ${POST_RULES.lineMax}자까지 적을 수 있어요.` };
  if (!Number.isFinite(at) || at > now + 366 * 86_400_000) return { problem: '올리는 때를 다시 골라 주세요.' };
  if (typeof input.pinned !== 'boolean' || typeof input.push !== 'boolean') return { problem: '공지를 다시 확인해 주세요.' };
  return { post: { title, summary, lines, at, pinned: input.pinned, push: input.push } };
}
