import { isClosable } from "../../shared/guides";
import { restsNow, switchGameName, type SwitchGame } from "../../shared/game-switches";
import { ClosedText } from "./Guide";
import { Toolbar } from "./UI";
import "../prediction.css";

/** What a player sees in place of a game that rests today, or that the operator has switched off. */
export function GameOff({ game, gold, onBack }: { game: SwitchGame; gold: number; onBack: () => void }) {
  return <div className="page">
    <Toolbar title={switchGameName(game)} onBack={onBack} gold={gold} />
    <div className="page-body"><section className="card tab-card rest-card" aria-label="쉬는 중">
      {isClosable(game) ? <ClosedText id={game} why={restsNow(game) ? "rest" : "off"} />
        : <><h2>잠시 쉬어 가는 중이에요</h2><p>다시 열리면 홈에서 바로 알 수 있어요.</p></>}
    </section></div>
  </div>;
}
