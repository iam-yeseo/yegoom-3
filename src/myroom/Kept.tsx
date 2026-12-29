/** Whether what is on show has reached the account: on its way, kept, kept only on this device,
 * kept nowhere but on the screen, or not accepted, with what the server said about it. */
type Trouble = { state: 'here' | 'nowhere' } | { state: 'refused'; message: string };
export type Kept = { state: 'saving' | 'kept' } | Trouble;
export const isTrouble = (kept: Kept | null): kept is Trouble => !!kept && kept.state !== 'saving' && kept.state !== 'kept';

export function KeptNote({ kept, words, retry, undo }: {
  kept: Kept;
  words: { saving: string; kept: string; here: string; nowhere: string };
  retry: () => void;
  /** Goes back to what was kept last, where that can be done. */
  undo?: () => void;
}) {
  const trouble = isTrouble(kept), again = <button type="button" onClick={retry}>다시 저장</button>;
  return <div className="mr-kept" role={trouble ? 'alert' : 'status'} data-state={trouble ? 'failed' : kept.state} data-undo={trouble && !!undo || undefined}>
    <p>{kept.state === 'refused' ? kept.message : words[kept.state]}</p>
    {trouble && (undo ? <div><button type="button" className="quiet" onClick={undo}>되돌리기</button>{again}</div> : again)}
  </div>;
}
