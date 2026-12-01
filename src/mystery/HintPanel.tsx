import { PUZZLE_IDS, type PuzzleId } from "../../shared/mystery/types";
import { HINT_LEVELS } from "./episodes/types";
import { useGuard, type PlayApi } from "./play-model";

/** Three free hints per puzzle, opened one level at a time. Reading one again costs nothing. */
export function HintPanel({ api }: { api: PlayApi }) {
  const { view } = api, { run } = view;
  const guard = useGuard();
  const used = Object.values(run.hintLevels).reduce<number>((sum, level) => sum + (level ?? 0), 0);
  const open = (puzzleId: PuzzleId, level: 1 | 2 | 3) => guard(async () => { await api.act({ type: "requestHint", puzzleId, level }); });
  return <div className="mystery-hints">
    <p>힌트는 무료예요. 지금까지 <strong>{used}단계</strong> 열었고, 이 숫자는 결과 기록에 남아요.</p>
    <ul>
      {PUZZLE_IDS.map(id => {
        const texts = view.hints[id] ?? [], solved = run.solvedPuzzleIds.includes(id), next = (texts.length + 1) as 1 | 2 | 3;
        return <li key={id}>
          <h3>{api.episode.hintTopics[id]}{solved && <em>해결</em>}</h3>
          {texts.map((text, index) => <p key={index} className="mystery-hint-text"><small>{index + 1}단계 · {HINT_LEVELS[index]}</small>{text}</p>)}
          {!solved && texts.length < 3 && <button type="button" className="mystery-chip-button" onClick={() => void open(id, next)}>
            {next}단계 열기 · {HINT_LEVELS[next - 1]}</button>}
        </li>;
      })}
    </ul>
    <button type="button" className="secondary-button cancel-button" onClick={api.close}>닫기</button>
  </div>;
}
