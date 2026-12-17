// 예굼탐정단 — every episode the game can judge, in season order. The Worker
// imports this; in the browser only the preview's client does (it carries the answers).
import { EP01_RULES, EP01_SECRETS } from "./ep01";
import { EP02_RULES, EP02_SECRETS } from "./ep02";
import { EP03_RULES, EP03_SECRETS } from "./ep03";
import { EP04_RULES, EP04_SECRETS } from "./ep04";
import { EP05_RULES, EP05_SECRETS } from "./ep05";
import { EP06_RULES, EP06_SECRETS } from "./ep06";
import { EP07_RULES, EP07_SECRETS } from "./ep07";
import { EP08_RULES, EP08_SECRETS } from "./ep08";
import { EP09_RULES, EP09_SECRETS } from "./ep09";
import { EP10_RULES, EP10_SECRETS } from "./ep10";
import { EP11_RULES, EP11_SECRETS } from "./ep11";
import { EP12_RULES, EP12_SECRETS } from "./ep12";
import { EP13_RULES, EP13_SECRETS } from "./ep13";
import { EP14_RULES, EP14_SECRETS } from "./ep14";
import { EP15_RULES, EP15_SECRETS } from "./ep15";
import { EP16_RULES, EP16_SECRETS } from "./ep16";
import { EP17_RULES, EP17_SECRETS } from "./ep17";
import { EP18_RULES, EP18_SECRETS } from "./ep18";
import type { EpisodeRules, EpisodeSecrets } from "./types";

export interface EpisodeData { rules: EpisodeRules; secrets: EpisodeSecrets }
export const EPISODES: Readonly<Record<string, EpisodeData>> = {
  ep01: { rules: EP01_RULES, secrets: EP01_SECRETS },
  ep02: { rules: EP02_RULES, secrets: EP02_SECRETS },
  ep03: { rules: EP03_RULES, secrets: EP03_SECRETS },
  ep04: { rules: EP04_RULES, secrets: EP04_SECRETS },
  ep05: { rules: EP05_RULES, secrets: EP05_SECRETS },
  ep06: { rules: EP06_RULES, secrets: EP06_SECRETS },
  ep07: { rules: EP07_RULES, secrets: EP07_SECRETS },
  ep08: { rules: EP08_RULES, secrets: EP08_SECRETS },
  ep09: { rules: EP09_RULES, secrets: EP09_SECRETS },
  ep10: { rules: EP10_RULES, secrets: EP10_SECRETS },
  ep11: { rules: EP11_RULES, secrets: EP11_SECRETS },
  ep12: { rules: EP12_RULES, secrets: EP12_SECRETS },
  ep13: { rules: EP13_RULES, secrets: EP13_SECRETS },
  ep14: { rules: EP14_RULES, secrets: EP14_SECRETS },
  ep15: { rules: EP15_RULES, secrets: EP15_SECRETS },
  ep16: { rules: EP16_RULES, secrets: EP16_SECRETS },
  ep17: { rules: EP17_RULES, secrets: EP17_SECRETS },
  ep18: { rules: EP18_RULES, secrets: EP18_SECRETS },
};
export const episodeOf = (id: unknown): EpisodeData | undefined => (typeof id === "string" && Object.hasOwn(EPISODES, id) ? EPISODES[id] : undefined);
