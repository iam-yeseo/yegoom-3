/** Whether what is on show has reached the account: on its way, kept, kept only on this device,
 * kept nowhere but on the screen, or not accepted, with what the server said about it. */
type Trouble = { state: 'here' | 'nowhere' } | { state: 'refused'; message: string };
export type Kept = { state: 'saving' | 'kept' } | Trouble;
export const isTrouble = (kept: Kept | null): kept is Trouble => !!kept && kept.state !== 'saving' && kept.state !== 'kept';

export function KeptNote({ kept, words, retry }: {
  kept: Kept;
  words: { saving: string; kept: string; here: string; nowhere: string };
  retry: () => void;
}) {
  const trouble = isTrouble(kept);
  return <div className="mr-kept" role={trouble ? 'alert' : 'status'} data-state={trouble ? 'failed' : kept.state}>
    <p>{kept.state === 'refused' ? kept.message : words[kept.state]}</p>
    {trouble && <button type="button" onClick={retry}>다시 저장</button>}
  </div>;
}
