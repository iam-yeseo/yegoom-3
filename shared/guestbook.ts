import type { VisitCard } from './myroom';

export const GUESTBOOK_LIMIT = 40;
export const guestText = (value: string) => value.normalize('NFC').replace(/\s+/gu, ' ').trim();
export const guestLength = (value: string) => [...guestText(value)].length;
export const validGuestText = (value: string) =>
  /[^\s\p{C}\p{M}]/u.test(value) && !/[\p{Cc}\p{Cs}]/u.test(guestText(value)) && guestLength(value) <= GUESTBOOK_LIMIT;

export interface GuestEntry {
  id: number;
  author: Pick<VisitCard, 'roomId' | 'name' | 'look'>;
  mine: boolean;
  text: string;
  createdAt: string;
}

export interface GuestPage { entries: GuestEntry[]; more: boolean }
