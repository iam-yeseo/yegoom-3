import { RANKING_REWARDS, rankingReward, type RewardPeriod } from "../../shared/ranking-rewards";
import { consoleSubject } from "../../shared/console-fields";
import { Cards } from "./Games";
import { won } from "./dates";
import { useDraft } from "./draft";

const EXAMPLE = { week: 60, month: 240 };
/** What the first places would get with the values on the card. */
function Example({ period }: { period: RewardPeriod }) {
  const draft = useDraft(), read = (key: string) => Number(draft.read(`rank.${period}.${key}`)), score = EXAMPLE[period];
  const rules = { ...RANKING_REWARDS[period], multipliers: [0, 1, 2, 3].map(at => read(`multipliers.${at}`)), minimums: [0, 1, 2, 3].map(at => read(`minimums.${at}`)) };
  return <p className="ops-note">{score}점을 모은 사람이 1등이면 {won(rankingReward(period, 1, score, rules))}, 2등이면 {won(rankingReward(period, 2, score, rules))}를 받아요.</p>;
}
/** Rewards of the rankings and the attendance stamps. */
export function Ranking() {
  return <div className="ops-detail"><Cards cards={["rank", "attendance"].flatMap(id => [...consoleSubject(id)!.cards])}
    extra={card => card.when === "week" || card.when === "month" ? <Example period={card.when} /> : null} /></div>;
}
