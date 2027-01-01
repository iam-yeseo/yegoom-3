import { live } from '../shared/live';

/** How the claw grips. Kept in the Worker, defaults included: nothing a browser loads may say when the strong grip comes. */
export const CLAW_GRIP = live('grip', { payoutEvery: 10, weakPickup: 0.45, weakCarry: 0.3 });
