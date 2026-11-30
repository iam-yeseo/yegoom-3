// Season 1, in order. Display data only: no answers live in these files.
import { EP01 } from "./ep01.public";
import { EP02 } from "./ep02.public";
import { EP03 } from "./ep03.public";
import { EP04 } from "./ep04.public";
import { EP05 } from "./ep05.public";
import { EP06 } from "./ep06.public";
import type { EpisodePublic } from "./types";

export const SEASON = { title: "시즌 1", subtitle: "빈칸에 남겨진 초대장" };
export const EPISODES_PUBLIC: readonly EpisodePublic[] = [EP01, EP02, EP03, EP04, EP05, EP06];
export const episodePublic = (id: string) => EPISODES_PUBLIC.find(episode => episode.episodeId === id);
