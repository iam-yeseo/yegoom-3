import type { Page } from '@playwright/test';

/** The test browser lets a page play sound at once, and counts every question a test asks it as a
 * touch. On a phone, audio contexts stay suspended until the page is really touched: so do these. */
export const muteUntilTouched = (page: Page) => page.addInitScript(() => {
  let touched = false;
  for (const type of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(type, e => { touched ||= e.isTrusted; }, true);
  const { resume } = AudioContext.prototype;
  AudioContext.prototype.resume = function () { return touched ? resume.call(this) : Promise.reject(new DOMException('', 'NotAllowedError')); };
  window.AudioContext = class extends AudioContext {
    constructor(options?: AudioContextOptions) { super(options); if (!touched) void this.suspend(); }
  };
});
