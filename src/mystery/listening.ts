import type { SoundCue } from "./episodes/types";

// Sound excerpts mirror the public descriptions. Only the silent stretches
// between scenes are cut. Never consult an answer or mark a selection here.
export const LEVELS = {
  click: .34, page: .48, solve: .54, unlock: .53, tick: .5,
  clock: .78, bike: .64, bell: .6, tin: .72, body: .84, beep: .44,
  rain: 1.1, wind: .48, sneeze: .58, sniff: .67, breath: .65,
  grind: .59, tray: .47, water: .55, waltz: .6,
};
export type ClipId = keyof typeof LEVELS;
export interface Beat {
  clip: ClipId; at: number; seconds?: number; rate?: number; gain?: number; pan?: number;
}
export interface Excerpt { label: string; caption: string; beats: Beat[] }
const beat = (clip: ClipId, at = 0, seconds?: number, rate = 1): Beat => ({ clip, at, seconds, rate });
const rain = (seconds: number) => beat("rain", 0, seconds);
function bicycle(at: number): Beat[] {
  return [beat("bike", at, .65), beat("tick", at + .65, .32)];
}

// The original recording has three attacks over six seconds. The same
// articulation is used when the player experiments with the empty can.
function taps(at: number, water = "empty", first = "rim", last = "body"): Beat[] {
  function hit(part: string, time: number): Beat[] {
    if (part === "handle") return [beat("tick", time, .15), beat("tick", time + .16, .15, 1.15)];
    if (part === "rim") {
      const tap = beat("tin", time, .32, 1.26);
      return water === "full" ? [tap, beat("water", time + .23)] : [tap];
    }
    if (water === "full") return [beat("click", time, .24, .5)];
    return [water === "half" ? beat("body", time, .33, .86) : beat("body", time, 2)];
  }
  return [...hit(first, at), ...hit(first, at + 2), ...hit(last, at + 4)];
}

const captions: Record<SoundCue, string> = {
  tick: "삑", paper: "부스럭", clock: "댕―", bike: "따릉, 딱", tin: "톡, 톡, 또옥―", bell: "딩",
};

export function recording(cues: readonly SoundCue[], repeat = false): Excerpt {
  const beats: Beat[] = [];
  let at = 0;
  const comparison = cues.includes("paper");
  for (const cue of cues) {
    switch (cue) {
      case "tick": beats.push(beat("beep")); at += 4; break;
      case "paper": beats.push(beat("page", repeat ? 9 : 6)); break;
      case "clock": beats.push(beat("clock", at, 2)); at += 3; break;
      case "bike": beats.push(...bicycle(at)); at += 1.5; break;
      case "tin": beats.push(...taps(at)); at += 9; break;
      case "bell": beats.push(beat("bell", at)); break;
    }
  }
  const names = cues.map(id => captions[id]);
  if (comparison) {
    // 08, 12, 14 and 15 on the first pass. Skip quiet time before 26 on the second.
    beats.push(rain(repeat ? 10 : 8.2));
    if (repeat) names.push(...names.splice(2, 1));
  } else if (cues.includes("clock") && cues.includes("bike") && !cues.includes("bell")) {
    beats.push(rain(cues.includes("tin") ? 10.5 : 4.3));
  }
  return {
    label: comparison ? (repeat ? "두 번째 재생 · 발췌" : "첫 번째 재생 · 발췌") : cues.length > 1 ? "주요 소리 모아 듣기" : "소리 들어 보기",
    caption: names.join("  ·  "), beats,
  };
}

function channel(stop: string, side: string): Beat[] {
  const left = stop === "03" ? [beat("grind")] : stop === "23" ? [beat("tray")] : [rain(6), beat("water"), beat("water", 2.2)];
  const right = stop === "03" ? [rain(2.5)] : stop === "23" ? [beat("page", .35)] : taps(0);
  if (side === "left") return left;
  if (side === "right") return right;
  return [...left.map(b => ({ ...b, pan: -.68 })), ...right.map(b => ({ ...b, pan: .68 }))];
}

// Radio previews are highlights. Spoken dialogue remains part of the transcript only.
function reel(color: string, line: string): Beat[] {
  if (line === "a") return [beat("waltz", 0, 2), beat("waltz", 2, 2)];
  if (line === "b") return color === "white" ? [beat("sniff")]
    : [beat("page"), beat("breath", 1.3), beat("sneeze", 2.5), beat("sniff", 4.2)];
  if (color === "white") return [rain(6.3), beat("wind"), ...taps(.3)];
  return [rain(10.5), beat("clock", 0, 2), ...bicycle(3), beat("wind", 4.25), ...taps(4.5)];
}


// The closing recording is heard only after the ending has been earned.
export function encore(extra: boolean): Excerpt {
  const finale = recording(["clock", "bike", "tin", "bell"]);
  if (extra) {
    const bell = finale.beats.find(b => b.clip === "bell")!;
    finale.beats.push(
      { ...beat("breath", bell.at - .64, .6, .84), pan: -.65, gain: .65 },
      { ...beat("breath", bell.at - .51), pan: .65, gain: .6 },
    );
  }
  return { ...finale, label: "오늘의 방송 · 다시 듣기", caption: extra ? "세 번의 두드림 뒤, 다 같이 숨을 들이쉬고… 딩." : finale.caption };
}

export function audition(id: string, choices: Record<string, string>): Excerpt | null {
  const { from, to, bell, stop, track, water, short, long, line, reel: color, source, cue } = choices;
  if (id === "ep13_north_deck" && from && to) {
    const length = Number(to) - Number(from);
    const beats = [rain(length), beat("clock", 12 - Number(from), 2)];
    if (Number(to) > 15) beats.push(...bicycle(15 - Number(from)));
    return { label: "반복할 구간 한 번 듣기", caption: from + "초부터 " + to + "초까지 · " + length + "초", beats };
  }
  if (id === "ep14_east_bells" && bell) {
    const ring = beat("bike", bell === "weight" ? .38 : 0, .65);
    return { label: "견본 들어 보기", caption: bell === "felt" ? "따릉" : bell === "weight" ? "딱, 따릉" : "따릉, 딱",
      beats: bell === "felt" ? [ring] : bell === "weight" ? [beat("tick", 0, .3), ring] : bicycle(0) };
  }
  if (id === "ep15_west_player" && stop && track)
    return { label: "선택한 구간", caption: stop + "초 · " + (track === "both" ? "양쪽" : track === "left" ? "왼쪽" : "오른쪽"), beats: channel(stop, track) };
  if (id === "ep16_north_can" && water && short && long)
    return { label: "두드려 보기", caption: "지금 고른 조합으로 세 번", beats: taps(0, water, short, long) };
  if (id === "ep17_north_deck" && color && line)
    return { label: "주요 소리 발췌", caption: "말소리는 위의 글로 확인해요.", beats: reel(color, line) };
  if (id === "ep18_north_mixer" && source && cue) {
    const signal = Number(cue) - 2;
    const beats = [beat("clock", 0, 2), ...bicycle(3), ...taps(4.5)];
    if (source === "tape") beats.push(rain(10.5));
    if (source !== "window") beats.push(beat("bell", 4.5 + signal - 36));
    return { label: "신호등이 켜질 때 눌러 보기", caption: "시장 시각 " + signal + "초 · 주요 소리 발췌", beats };
  }
  return null;
}
