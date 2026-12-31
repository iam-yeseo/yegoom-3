import type { OlympicSport } from "../../shared/olympics/rules";
import type { ClipSet, SoundClip } from "../audio/clips";

/** One switch covers the whole event (docs/sound-sources.md). */
export const OLYMPIC_SOUND = "yegoom3:olympics:muted";
// Each track is a seamless loop padded by 0.25 s of wrapped audio on each side;
// kept quiet so it stays under the effects.
const track = (name: string, seconds: number, gain: number): SoundClip =>
  ({ src: `/olympics/audio/${name}.mp3`, gain, music: true, loop: { start: .25, end: .25 + seconds } });
export const MAIN_MUSIC = track("main", 30.017, .16);
const FOCUS = track("focus", 29.987, .19), GO = track("go", 30.47, .16);
/** Calm music while something is aimed, quick music while something moves. */
export const SPORT_MUSIC: Record<OlympicSport, SoundClip> = {
  freethrow: GO, curling: FOCUS, penalty: GO, bowling: GO, archery: FOCUS, shooting: FOCUS, golf: FOCUS, sprint: GO,
};

const sfx = (name: string, gain: number): SoundClip => ({ src: `/olympics/audio/${name}.mp3`, gain });
export const START_CALLS = { ready: sfx("start-ready", 1), set: sfx("start-set", 1), go: sfx("start-go", 1) };
const CROWD: ClipSet = { cheer: sfx("cheer", .7), sad: sfx("sad", .5) };
/** Named as the controllers of 자유투, 컬링 and 승부차기 ask for them; the new sports use the files' own names. */
export const SPORT_CLIPS: Record<OlympicSport, ClipSet> = {
  freethrow: { ...CROWD, grab: sfx("bounce", .4), throw: sfx("throw", .55), rim: sfx("rim", .85), board: sfx("board", .9), net: sfx("swish", .95), floor: sfx("bounce", .65) },
  curling: { ...CROWD, touch: sfx("tick", .6), slide: sfx("slide", .7), sweep: sfx("sweep", .75), hit: sfx("stone", 1), out: sfx("stone", .7) },
  penalty: { ...CROWD, touch: sfx("bounce", .4), kick: sfx("kick", 1), whistle: sfx("whistle", .62), net: sfx("goalnet", 1), save: sfx("save", .95), post: sfx("post", .95) },
  bowling: { ...CROWD, touch: sfx("tick", .5), roll: sfx("roll", .85), pins: sfx("pins", 1), strike: sfx("strike", 1), gutter: sfx("gutter", .8) },
  archery: { ...CROWD, draw: sfx("draw", .6), release: sfx("release", .9), arrow: sfx("arrow", 1), miss: sfx("sand", .5) },
  shooting: { ...CROWD, whistle: sfx("whistle", .5), cork: sfx("cork", .95), paper: sfx("arrow", .4), curtain: sfx("curtain", .5), tick: sfx("tick", .35) },
  golf: { ...CROWD, touch: sfx("tick", .45), swing: sfx("swing", .75), putt: sfx("putt", 1), land: sfx("bounce", .3), splash: sfx("splash", 1), sand: sfx("sand", .8), cup: sfx("cup", .95) },
  sprint: { ...START_CALLS, ...CROWD, gun: sfx("gun", .3), step: sfx("step", .6), megaphone: sfx("megaphone", .7) },
};
/** The evening's medals. */
export const CEREMONY_CLIPS: ClipSet = { fanfare: sfx("fanfare", .75), medal: sfx("medal", .8), cheer: sfx("cheer", .55), curtain: sfx("curtain", .5) };
