import { expect, type Page } from '@playwright/test';
import { ROOM_FORMAT, type RoomRecord, type SavedRoom } from '../../shared/myroom';

const nothing: RoomRecord = { layout: null, dolls: null, frame: null };
const headers = (baseURL: string, username: string) => ({ Origin: new URL(baseURL).origin, 'X-Expected-User-Id': 'e2e-' + username });

export async function savedRoom(page: Page, baseURL: string, username = 'min'): Promise<SavedRoom | null> {
  const answer = await page.request.get('/api/myroom', { headers: headers(baseURL, username) });
  expect(answer.status()).toBe(200);
  return (await answer.json()).saved;
}
/** The account now has this room, as if another device had kept it. */
export async function keepRoom(page: Page, baseURL: string, room: Partial<RoomRecord>, username = 'min') {
  const saved = await savedRoom(page, baseURL, username);
  const answer = await page.request.post('/api/myroom/save', { headers: headers(baseURL, username),
    data: { lab: true, revision: saved?.revision ?? 0, format: ROOM_FORMAT, room: { ...nothing, ...saved?.room, ...room } } });
  expect(answer.status()).toBe(200);
}
/** Rooms stay with an account from one test to the next, so everyone who signs in begins with an empty one. */
export async function signIn(page: Page, baseURL: string, address: string, { username = 'min', room = nothing as RoomRecord | null, told = true } = {}) {
  // What everyone is told once about visitors lies over the room. Only its own test wants to see it.
  if (told) await page.addInitScript(key => localStorage.setItem(key, '1'), `yegoom:myroom:user:e2e-${username}:opened`);
  const answer = await page.request.post('/api/auth/login', {
    headers: { Origin: new URL(baseURL).origin, 'CF-Connecting-IP': address },
    data: { username, password: 'e2e-only-password-2026' },
  });
  expect(answer.status()).toBe(200);
  if (room) await keepRoom(page, baseURL, room, username);
}
