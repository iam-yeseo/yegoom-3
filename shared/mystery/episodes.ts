// 예굼탐정단 — every episode the game can judge, in season order. The Worker
// imports this; in the browser only the preview's client does (it carries the answers).
import { EP01_RULES, EP01_SECRETS } from "./ep01";
import { EP02_RULES, EP02_SECRETS } from "./ep02";
import { EP03_RULES, EP03_SECRETS } from "./ep03";
import { EP04_RULES, EP04_SECRETS } from "./ep04";
import { EP05_RULES, EP05_SECRETS } from "./ep05";
import { EP06_RULES, EP06_SECRETS } from "./ep06";
import type { EpisodeRules, EpisodeSecrets } from "./types";

export interface EpisodeData { rules: EpisodeRules; secrets: EpisodeSecrets }
export const EPISODES: Readonly<Record<string, EpisodeData>> = {
  ep01: { rules: EP01_RULES, secrets: EP01_SECRETS },
  ep02: { rules: EP02_RULES, secrets: EP02_SECRETS },
  ep03: { rules: EP03_RULES, secrets: EP03_SECRETS },
  ep04: { rules: EP04_RULES, secrets: EP04_SECRETS },
  ep05: { rules: EP05_RULES, secrets: EP05_SECRETS },
  ep06: { rules: EP06_RULES, secrets: EP06_SECRETS },
};
export const episodeOf = (id: unknown): EpisodeData | undefined => (typeof id === "string" && Object.hasOwn(EPISODES, id) ? EPISODES[id] : undefined);
