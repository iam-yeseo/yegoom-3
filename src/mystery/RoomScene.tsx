import { useState } from "react";
import type { Hotspot, SceneId } from "../../shared/mystery/types";
import { ClockFace, MYSTERY_ART } from "./art";

/** Where the wall clock's blank face sits in its scene's picture: centre and
 * radius as fractions of the frame's width (cy of its height). */
export interface ClockSpot { sceneId: SceneId; hour: number; minute: number; cx: number; cy: number; r: number }

/** One wall of the room and the things to investigate on it. The picture and
 * the hotspots share one 4:3 frame, so they scale and move together; hotspot
 * positions are fractions of that frame. The clock's hands are drawn here, on
 * top of the picture's blank clock face. Without a picture (none yet, or it
 * failed to load) every hotspot is shown as a labelled box instead. */
export function RoomScene({ sceneId, name, hotspots, badges, reveal, clock, usingItem, onPick }: {
  sceneId: SceneId; name: string; hotspots: readonly Hotspot[];
  /** A short state word beside a hotspot (열림 …). */
  badges: Record<string, string | undefined>;
  /** Outline every hotspot. */
  reveal: boolean;
  clock: ClockSpot;
  usingItem: string | null;
  onPick: (hotspotId: string) => void;
}) {
  const src = MYSTERY_ART.rooms[sceneId];
  const [failed, setFailed] = useState<string | null>(null);
  const picture = !!src && failed !== src;
  return <div className={`mystery-scene${picture ? "" : " is-plain"}${reveal ? " is-revealed" : ""}${usingItem ? " is-using" : ""}`} role="group" aria-label={`${name} 장면`}>
    {picture && <img className="mystery-scene-image" src={src} alt="" draggable={false} onError={() => setFailed(src)} />}
    {clock.sceneId === sceneId && <svg className="mystery-scene-clock" viewBox="0 0 100 100" aria-hidden="true"
      style={{ left: `${(clock.cx - clock.r) * 100}%`, top: `${(clock.cy - clock.r * 4 / 3) * 100}%`, width: `${clock.r * 200}%` }}>
      <ClockFace hour={clock.hour} minute={clock.minute} r={picture ? 48 : 44} bare={picture} />
    </svg>}
    {hotspots.map(hotspot => <button key={hotspot.id} type="button" className="mystery-hotspot"
      aria-label={`${hotspot.label}${badges[hotspot.id] ? ` (${badges[hotspot.id]})` : ""}${usingItem ? `에 ${usingItem} 사용` : " 조사"}`}
      style={{ left: `${hotspot.rect.x * 100}%`, top: `${hotspot.rect.y * 100}%`, width: `${hotspot.rect.width * 100}%`, height: `${hotspot.rect.height * 100}%` }}
      onClick={() => onPick(hotspot.id)}>
      <span className="mystery-hotspot-label" aria-hidden="true">{hotspot.label}</span>
      {badges[hotspot.id] && <span className="mystery-hotspot-badge" aria-hidden="true">{badges[hotspot.id]}</span>}
    </button>)}
  </div>;
}
