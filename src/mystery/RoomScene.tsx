import type { Hotspot, SceneId } from "../../shared/mystery/types";
import { SceneArt, type SceneState } from "./art";

/** One wall of the room and the things to investigate on it. The picture and
 * the hotspots share one 4:3 frame, so they scale and move together; hotspot
 * positions are fractions of that frame. */
export function RoomScene({ sceneId, name, hotspots, badges, reveal, clock, state, usingItem, onPick }: {
  sceneId: SceneId; name: string; hotspots: readonly Hotspot[];
  /** A short state word beside a hotspot (열림 …). */
  badges: Record<string, string | undefined>;
  /** Outline every hotspot. */
  reveal: boolean;
  clock: { hour: number; minute: number }; state: SceneState;
  usingItem: string | null;
  onPick: (hotspotId: string) => void;
}) {
  return <div className={`mystery-scene${reveal ? " is-revealed" : ""}${usingItem ? " is-using" : ""}`} role="group" aria-label={`${name} 장면`}>
    <SceneArt sceneId={sceneId} clock={clock} state={state} />
    {hotspots.map(hotspot => <button key={hotspot.id} type="button" className="mystery-hotspot"
      aria-label={`${hotspot.label}${badges[hotspot.id] ? ` (${badges[hotspot.id]})` : ""}${usingItem ? `에 ${usingItem} 사용` : " 조사"}`}
      style={{ left: `${hotspot.rect.x * 100}%`, top: `${hotspot.rect.y * 100}%`, width: `${hotspot.rect.width * 100}%`, height: `${hotspot.rect.height * 100}%` }}
      onClick={() => onPick(hotspot.id)}>
      <span className="mystery-hotspot-label" aria-hidden="true">{hotspot.label}</span>
      {badges[hotspot.id] && <span className="mystery-hotspot-badge" aria-hidden="true">{badges[hotspot.id]}</span>}
    </button>)}
  </div>;
}
