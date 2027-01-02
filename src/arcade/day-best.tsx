import { DAY_BEST_RULES, rewardText, type DayBestGame } from "../../shared/balance";

/** One line in the guide, only while the best run of the day is paid. */
export function DayBest({ game }: { game: DayBestGame }) {
  const { score, gold, minPlayers } = DAY_BEST_RULES[game];
  if (!score && !gold) return null;
  return <p className="rule-text"><strong>오늘의 1등</strong>은 하루 중 가장 좋은 기록을 낸 사람이에요. 다음 날 새벽 4시에 {rewardText(score, gold)}를 받아요. 기록이 같으면 모두 받고{minPlayers > 1 ? `, 그날 ${minPlayers}명 이상 참여해야 해요` : "요"}.</p>;
}
