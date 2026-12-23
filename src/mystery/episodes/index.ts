// All seasons in order. Display data only: no answers live in these files.
import { EP01 } from "./ep01.public";
import { EP02 } from "./ep02.public";
import { EP03 } from "./ep03.public";
import { EP04 } from "./ep04.public";
import { EP05 } from "./ep05.public";
import { EP06 } from "./ep06.public";
import { EP07 } from "./ep07.public";
import { EP08 } from "./ep08.public";
import { EP09 } from "./ep09.public";
import { EP10 } from "./ep10.public";
import { EP11 } from "./ep11.public";
import { EP12 } from "./ep12.public";
import { EP13 } from "./ep13.public";
import { EP14 } from "./ep14.public";
import { EP15 } from "./ep15.public";
import { EP16 } from "./ep16.public";
import { EP17 } from "./ep17.public";
import { EP18 } from "./ep18.public";
import type { EpisodePublic } from "./types";

export interface Season {
  id: string;
  title: string;
  subtitle: string;
  /** One line under the title: how its cases open. */
  about: string;
  episodes: readonly EpisodePublic[];
  /** Season 1 only: the photo that opens once every hidden ending of the season is found. */
  gallery: boolean;
}
export const SEASONS: readonly Season[] = [
  { id: "s1", title: "시즌 1", subtitle: "빈칸에 남겨진 초대장", gallery: true, episodes: [EP01, EP02, EP03, EP04, EP05, EP06],
    about: "앞 편을 풀면 다음 편이 열려요" },
  { id: "s2", title: "시즌 2", subtitle: "오늘 저녁, 골목극장", gallery: false, episodes: [EP07, EP08, EP09, EP10, EP11, EP12],
    about: "사진 한 장으로 시작하는 시장 골목의 여섯 편" },
  { id: "s3", title: "시즌 3", subtitle: "여섯 시의 빈칸", gallery: false, episodes: [EP13, EP14, EP15, EP16, EP17, EP18],
    about: "탐정단에 도착한 새 의뢰, 차례로 열리는 여섯 편" },
];
export const EPISODES_PUBLIC: readonly EpisodePublic[] = SEASONS.flatMap(season => season.episodes);
export const episodePublic = (id: string) => EPISODES_PUBLIC.find(episode => episode.episodeId === id);
export const seasonOf = (id: string) => SEASONS.find(season => season.episodes.some(episode => episode.episodeId === id))!;
