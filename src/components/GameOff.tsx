import { Toolbar } from "./UI";
import "../prediction.css";

/** What a player sees in place of a game the operator has switched off. */
export function GameOff({ title, gold, onBack }: { title: string; gold: number; onBack: () => void }) {
  return <div className="page">
    <Toolbar title={title} onBack={onBack} gold={gold} />
    <div className="page-body"><section className="card tab-card rest-card" aria-label="쉬는 중">
      <h2>잠시 쉬어 가는 중이에요</h2>
      <p>다시 열리면 홈에서 바로 알 수 있어요.</p>
    </section></div>
  </div>;
}
