import { useEffect, useMemo, useRef } from "react";
import type { GameSwitches } from "../../shared/game-switches";
import { serverClient } from "./client";
import Console, { type Screen } from "./Console";
import { createPreviewClient } from "./preview";

// The preview's operator keeps what they changed while the page is open, whichever screen they come back from.
let previewClient: { client: ReturnType<typeof createPreviewClient>; tell: { current: (switches: GameSwitches) => void } } | null = null;
/** The operator's screens with the client they talk to. */
export default function Ops({ owner, preview, write, onSwitches, ...props }: {
  owner: string; preview: boolean; online: boolean; onUpdate?: () => void; screen: Screen; go: (screen: Screen) => void; open: (path: string) => void; onChanged: () => void;
  write: <T>(action: () => Promise<T>) => Promise<T>; onSwitches: (switches: GameSwitches) => void;
}) {
  const latest = useRef(write);
  latest.current = write;
  const client = useMemo(() => {
    if (!preview) return serverClient(owner, action => latest.current(action));
    if (!previewClient) { const tell = { current: onSwitches }; previewClient = { client: createPreviewClient(switches => tell.current(switches)), tell }; }
    return previewClient.client;
  }, [owner, preview]);
  useEffect(() => { if (previewClient) previewClient.tell.current = onSwitches; }, [onSwitches]);
  return <Console owner={owner} preview={preview} client={client} {...props} />;
}
