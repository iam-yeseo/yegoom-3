import type { Page } from '@playwright/test';

type Heard = { effects: string[]; asked: string[]; tracks: number; running: number };
/** Keeps a list of what is played: every source that starts is known by the address its file came from. */
export const listen = (page: Page) => page.addInitScript(() => {
  const from = new WeakMap<ArrayBuffer, string>(), names = new WeakMap<AudioBuffer, string>();
  const effects: string[] = [], asked: string[] = [], loops = new Set<AudioBufferSourceNode>();
  let tracks = 0;
  const { arrayBuffer } = Response.prototype, { slice } = ArrayBuffer.prototype, { fetch } = window;
  window.fetch = (...args: Parameters<typeof fetch>) => {
    const file = String(args[0]).match(/\/(myroom|snack)\/audio\/\w+/);
    if (file) asked.push(file[0]);
    return fetch(...args);
  };
  Response.prototype.arrayBuffer = async function () {
    const data = await arrayBuffer.call(this);
    from.set(data, this.url);
    return data;
  };
  ArrayBuffer.prototype.slice = function (...args) {
    const copy = slice.apply(this, args), url = from.get(this);
    if (url) from.set(copy, url);
    return copy;
  };
  const { decodeAudioData } = BaseAudioContext.prototype;
  BaseAudioContext.prototype.decodeAudioData = function (data, done, failed) {
    const name = from.get(data)?.match(/(\w+)\.mp3$/)?.[1];
    return decodeAudioData.call(this, data, buffer => { if (name) names.set(buffer, name); done?.(buffer); }, failed);
  };
  const { start, stop } = AudioBufferSourceNode.prototype, due = new WeakMap<AudioBufferSourceNode, { name: string; at: number }>();
  AudioBufferSourceNode.prototype.start = function (...args) {
    start.apply(this, args);
    const name = this.buffer && names.get(this.buffer);
    if (!name) return;
    if (!this.loop) { effects.push(name); due.set(this, { name, at: args[0] ?? 0 }); return; }
    tracks++; loops.add(this);
    this.addEventListener('ended', () => loops.delete(this));
  };
  // What is stopped before it was to begin is never heard.
  AudioBufferSourceNode.prototype.stop = function (at) {
    stop.call(this, at);
    const cue = due.get(this);
    if (cue && (at ?? this.context.currentTime) <= cue.at) effects.splice(effects.lastIndexOf(cue.name), 1);
  };
  Object.assign(window, { heard: (): Heard => ({ effects, asked, tracks, running: [...loops].filter(node => node.context.state === 'running').length }) });
});
export const heard = (page: Page) => page.evaluate(() => (window as Window & { heard?: () => Heard }).heard!());
export const effects = async (page: Page) => (await heard(page)).effects;
