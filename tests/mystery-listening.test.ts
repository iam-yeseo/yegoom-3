import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SEASONS } from '../src/mystery/episodes';
import { audition, encore, LEVELS, recording } from '../src/mystery/listening';

const episodes = SEASONS.find(s => s.id === 's3')!.episodes;
const places = Object.assign({}, ...episodes.map(ep => ep.views)) as typeof episodes[number]['views'];

describe('예굼탐정단 listening excerpts', () => {
  it('ships the three soundtracks and all separately loaded clips', () => {
    const files = readdirSync('public/mystery/audio');
    for (const id of [...SEASONS.map(s => s.id), ...Object.keys(LEVELS)]) {
      expect(files).toContain(id + '.mp3');
    }
    for (const episode of episodes) {
      expect(Object.values(episode.views).some(v => v.sound?.length)).toBe(true);
    }
  });

  it('matches the two passes and keeps the two strikes three seconds apart', () => {
    const cues = places.ep13_north_phones.sound!;
    const first = recording(cues), second = recording(cues, true);
    for (const { beats } of [first, second]) {
      const at = (clip: string) => beats.find(b => b.clip === clip)!.at;
      expect(at('clock') - at('beep')).toBe(4);
      expect(at('bike') - at('clock')).toBe(3);
      expect(at('tick')).toBeGreaterThan(at('bike'));
    }
    expect(first.caption.indexOf('부스럭')).toBeLessThan(first.caption.indexOf('따릉'));
    expect(second.caption.indexOf('부스럭')).toBeGreaterThan(second.caption.indexOf('따릉'));
    expect(first.beats.find(b => b.clip === 'page')!.at).toBe(6);
    expect(second.beats.find(b => b.clip === 'page')!.at).toBeGreaterThan(7);
  });

  it('has a playable trial for every selection, including unsuccessful ones', () => {
    for (const [id, count] of Object.entries({
      ep13_north_deck: 9, ep14_east_bells: 9, ep15_west_player: 9, ep16_north_can: 27, ep17_north_deck: 9, ep18_north_mixer: 36,
    })) {
      const widget = places[id].widget!;
      if (widget.kind !== 'choice') throw new Error(id);
      expect(audition(id, {})).toBeNull();
      let choices: Record<string, string>[] = [{}];
      for (const field of widget.fields) {
        choices = choices.flatMap(prev => field.options.map(o => ({ ...prev, [field.id]: o.id })));
      }
      expect(choices).toHaveLength(count);
      for (const selected of choices) {
        const trial = audition(id, selected)!;
        expect(trial.beats.length).toBeGreaterThan(0);
        expect(trial.caption).toBeTruthy();
        for (const b of trial.beats) {
          expect(b.at).toBeGreaterThanOrEqual(0);
          expect(LEVELS[b.clip]).toBeGreaterThan(0);
        }
      }
    }
  });

  it('uses the same timing for the reference recording and the matching experiment', () => {
    const reference = recording(places.ep16_east_recorder.sound!).beats;
    expect(audition('ep16_north_can', { water: 'empty', short: 'rim', long: 'body' })!.beats).toEqual(reference);
    expect(reference.map(b => b.at)).toEqual([0, 2, 4]);
    const final = recording(places.ep18_north_mixer.exit!.sound!).beats;
    const lastTap = final.find(b => b.clip === 'body')!;
    expect(final.at(-1)!.at - (lastTap.at + lastTap.seconds!)).toBe(3);
    expect(final.some(b => b.clip === 'rain')).toBe(false);
    expect(encore(false).beats).toEqual(final);
    expect(encore(true).beats.filter(b => b.clip === 'breath')).toHaveLength(2);
  });

  it('keeps each preview inside its selected recording window', () => {
    const clips = (reel: string, line: string) => audition('ep17_north_deck', { reel, line })!.beats.map(b => b.clip);
    for (const reel of ['green', 'red', 'white']) {
      expect(clips(reel, 'a')).toEqual(['waltz', 'waltz']);
      expect(clips(reel, 'b')).toContain('sniff');
      expect(clips(reel, 'c')).toEqual(expect.arrayContaining(['rain', 'tin', 'wind']));
      expect(clips(reel, 'b').includes('sneeze')).toBe(reel !== 'white');
      expect(clips(reel, 'c').includes('clock')).toBe(reel !== 'white');
    }
  });
});
