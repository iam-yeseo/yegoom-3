import { Toolbar } from "./UI";

/** What a player sees in place of a game the operator has switched off. */
export function GameOff({ title, gold, onBack }: { title: string; gold: number; onBack: () => void }) {
  return <div className="prediction-page">
    <Toolbar title={title} onBack={onBack} gold={gold} />
    <div className="screen-body"><section className="card empty-state prediction-off prediction-dayoff" aria-label="쉬는 중">
      <span className="dayoff-chip">쉬는 중</span>
      <h2>잠시 쉬어 가는 중이에요</h2>
      <p>다시 열리면 홈에서 바로 알 수 있어요.</p>
    </section></div>
  </div>;
}
