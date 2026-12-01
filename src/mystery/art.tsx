// 예굼탐정단 — pictures (public/mystery, made by scripts/prepare-mystery-art.py
// from the drawings in docs/mystery-image-prompts.md and
// docs/mystery-season-image-prompts.md; docs/asset-provenance.md).
// A slot may be null, and a picture may fail to load: the screens then draw the
// plain stand-ins below and the game plays on. Anything a puzzle depends on (the
// clock's hands, the symbols, numbers, written words) is always drawn by code,
// never read from a picture: the drawings leave those surfaces blank.
import { useState, type ReactNode } from "react";
import type { Ending, SceneId } from "../../shared/mystery/types";
import type { SymbolGlyph } from "./episodes/types";

const EP = "/mystery/ep01";
export interface EpisodeArt {
  cover: string | null;
  /** 4:3 backgrounds, one per wall. Hotspots are fractions of these pictures. */
  rooms: Record<SceneId, string | null>;
  endings: Record<Ending, string | null>;
}
/** The usual file names in an episode's folder. */
const episodeArt = (folder: string): EpisodeArt => ({
  cover: `${folder}/cover.webp`,
  rooms: { north: `${folder}/room-north.webp`, east: `${folder}/room-east.webp`, south: `${folder}/room-south.webp`, west: `${folder}/room-west.webp` },
  endings: { normal: `${folder}/ending-normal.webp`, true: `${folder}/ending-true.webp` },
});
/** An episode whose pictures have not arrived: every wall is drawn as labelled boxes. */
const NO_ART: EpisodeArt = { cover: null, rooms: { north: null, east: null, south: null, west: null }, endings: { normal: null, true: null } };
export const MYSTERY_ART: {
  episodes: Record<string, EpisodeArt>;
  /** Bag icons by glyph; a glyph without a picture is drawn. */
  items: Record<string, string | null>;
  suspects: Record<string, string | null>;
} = {
  episodes: {
    ep01: {
      cover: `${EP}/cover.webp`,
      rooms: { north: `${EP}/room-north.webp`, east: `${EP}/room-east.webp`, south: `${EP}/room-south.webp`, west: `${EP}/room-west.webp` },
      endings: { normal: `${EP}/ending-normal.webp`, true: `${EP}/ending-true.webp` },
    },
    ...Object.fromEntries(["ep02", "ep03", "ep04", "ep05", "ep06", "ep07", "ep08", "ep09", "ep10", "ep11", "ep12"].map(id => [id, episodeArt(`/mystery/${id}`)])),
  },
  items: { battery: `${EP}/item-battery.webp`, "uv-off": `${EP}/item-uv-off.webp`, "uv-on": `${EP}/item-uv-on.webp`, key: `${EP}/item-key.webp`, kuji: `${EP}/item-kuji.webp` },
  suspects: {
    suspect_momo: `${EP}/suspect-momo.webp`, suspect_bori: `${EP}/suspect-bori.webp`, suspect_dudu: `${EP}/suspect-dudu.webp`,
    ...Object.fromEntries(["naru", "sora", "santa", "tori", "yeoul", "gaon", "guest", "danchu", "photo_owner", "bakery_owner", "old_viewer", "stationer", "laundry_owner", "laundry_daughter"]
      .map(id => [id, `/mystery/people/${id}.webp`])),
  },
};
/** The five 조사 방법 pictures, one per line of HOW_TO (docs/mystery-images-all.md, B). */
export const HOW_TO_ART: readonly (string | null)[] = [1, 2, 3, 4, 5].map(step => `/mystery/howto/step-${step}.webp`);
/** One how-to line, with its small picture when there is one. */
export function HowToLine({ index, text }: { index: number; text: string }) {
  const src = HOW_TO_ART[index] ?? null;
  if (!src) return <>{text}</>;
  // The text comes first so the list number lines up with it; CSS shows the picture on the left.
  return <span className="mystery-howto-row"><span>{text}</span><Art src={src} className="mystery-howto-art">{null}</Art></span>;
}
export const artOf = (episodeId: string): EpisodeArt => MYSTERY_ART.episodes[episodeId] ?? NO_ART;

/** A picture when there is one and it loads; the drawn stand-in otherwise. */
export function Art({ src, className, size, children }: { src: string | null; className?: string; size?: number; children: ReactNode }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return <>{children}</>;
  return <img className={className} src={src} alt="" width={size} height={size} draggable={false} onError={() => setFailed(src)} />;
}

const DARK = "#4d3324", INK = "#3a3340", PAPER = "#fffaf0", GOLD = "#f2c14e", FLOOR = "#b98a5e", WOOD = "#7a5238";

/** A clock with its hands exactly on the given time. `bare` leaves out the rim
 * and the face, for laying over a picture of a clock whose face is blank. */
export function ClockFace({ hour, minute, cx = 50, cy = 50, r = 40, bare = false }: { hour: number; minute: number; cx?: number; cy?: number; r?: number; bare?: boolean }) {
  const hourAngle = ((hour % 12) + minute / 60) * 30, minuteAngle = minute * 6;
  const hand = (angle: number, length: number, width: number) => {
    const rad = (angle - 90) * Math.PI / 180;
    return <line x1={cx} y1={cy} x2={cx + Math.cos(rad) * length} y2={cy + Math.sin(rad) * length} stroke={DARK} strokeWidth={width} strokeLinecap="round" />;
  };
  return <g>
    {!bare && <circle cx={cx} cy={cy} r={r} fill={PAPER} stroke={DARK} strokeWidth={r * 0.1} />}
    {Array.from({ length: 12 }, (_, i) => {
      const rad = (i * 30 - 90) * Math.PI / 180, inner = r * (i % 3 === 0 ? 0.72 : 0.8), outer = r * 0.88;
      return <line key={i} x1={cx + Math.cos(rad) * inner} y1={cy + Math.sin(rad) * inner} x2={cx + Math.cos(rad) * outer} y2={cy + Math.sin(rad) * outer}
        stroke={DARK} strokeWidth={i % 3 === 0 ? r * 0.06 : r * 0.03} strokeLinecap="round" />;
    })}
    {r >= 30 && [12, 3, 6, 9].map((n, i) => {
      const rad = (i * 90 - 90) * Math.PI / 180;
      return <text key={n} x={cx + Math.cos(rad) * r * 0.55} y={cy + Math.sin(rad) * r * 0.55 + r * 0.09} fontSize={r * 0.24} fontWeight={800} fill={DARK} textAnchor="middle">{n}</text>;
    })}
    {hand(hourAngle, r * 0.5, r * 0.09)}
    {hand(minuteAngle, r * 0.74, r * 0.06)}
    <circle cx={cx} cy={cy} r={r * 0.07} fill={DARK} />
  </g>;
}

const SYMBOL_PATH: Record<SymbolGlyph, string> = {
  star: "M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z",
  moon: "M19.5 14.5A8.5 8.5 0 0 1 9.5 4.5a8.5 8.5 0 1 0 10 10z",
  heart: "M12 20.5S3.5 15 3.5 9.2A4.7 4.7 0 0 1 12 6.6a4.7 4.7 0 0 1 8.5 2.6C20.5 15 12 20.5 12 20.5z",
};
/** Told apart by shape alone: one ink colour for all three. */
export function SymbolIcon({ glyph, size = 28 }: { glyph: SymbolGlyph; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={SYMBOL_PATH[glyph]} fill={INK} /></svg>;
}

/** Bag icons. A glyph with a picture shows it; the rest are drawn simply. */
export function ItemIcon({ glyph, size = 44 }: { glyph: string; size?: number }) {
  const paper = <><path d="M12 8h18l6 6v26H12z" fill={PAPER} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" /><path d="M17 20h14M17 26h14M17 32h9" stroke="#b9a58c" strokeWidth="2.5" strokeLinecap="round" /></>;
  return <Art src={MYSTERY_ART.items[glyph] ?? null} className="mystery-item-image" size={size}>
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      {glyph === "battery" ? <><rect x="10" y="16" width="26" height="16" rx="4" fill="#8fd9c0" stroke={INK} strokeWidth="2.5" /><rect x="36" y="20" width="4" height="8" rx="1.5" fill={INK} /></>
        : glyph === "uv-off" || glyph === "uv-on" ? <>
          {glyph === "uv-on" && <path d="M34 14l10-8v36l-10-8z" fill="#b9a3f0" opacity="0.7" />}
          <rect x="6" y="19" width="22" height="10" rx="3" fill="#6b5aa8" stroke={INK} strokeWidth="2.5" />
          <path d="M28 15h6v18h-6z" fill={glyph === "uv-on" ? "#d9ccff" : "#c9c0c8"} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" /></>
        : glyph === "key" ? <><circle cx="15" cy="24" r="8" fill={GOLD} stroke={INK} strokeWidth="2.5" /><circle cx="15" cy="24" r="2.5" fill={PAPER} stroke={INK} strokeWidth="1.5" />
          <path d="M23 24h19M35 24v6M40 24v5" stroke={INK} strokeWidth="2.5" strokeLinecap="round" /></>
        : glyph === "kuji" || glyph === "ticket" ? <><rect x="8" y="12" width="32" height="24" rx="4" fill={glyph === "kuji" ? GOLD : "#ffd9cf"} stroke={INK} strokeWidth="2.5" />
          <path d="M30 13v22" stroke={INK} strokeWidth="2" strokeDasharray="2 3" />{glyph === "kuji" && <circle cx="19" cy="24" r="5" fill={PAPER} stroke={INK} strokeWidth="1.5" />}</>
        : glyph === "tag" ? <><rect x="9" y="12" width="30" height="24" rx="5" fill="#e3f1fc" stroke={INK} strokeWidth="2.5" /><rect x="15" y="19" width="18" height="10" rx="2" fill={PAPER} stroke={INK} strokeWidth="1.5" /></>
        : glyph === "tool" ? <><path d="M10 38l18-18" stroke={WOOD} strokeWidth="6" strokeLinecap="round" /><path d="M26 22l12-12 2 6-10 10z" fill="#c9c0c8" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" /></>
        : glyph === "tape" ? <><circle cx="24" cy="24" r="14" fill="#ffd866" stroke={INK} strokeWidth="2.5" /><circle cx="24" cy="24" r="6" fill={PAPER} stroke={INK} strokeWidth="2.5" /></>
        : glyph === "envelope" || glyph === "envelope-sealed" ? <><rect x="7" y="13" width="34" height="23" rx="3" fill={PAPER} stroke={INK} strokeWidth="2.5" /><path d="M8 15l16 12 16-12" fill="none" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
          {glyph === "envelope-sealed" && <rect x="19" y="24" width="10" height="8" rx="2" fill="#ef6b5b" stroke={INK} strokeWidth="1.5" />}</>
        : paper}
    </svg>
  </Art>;
}

const FACE = ["#ffb9a8", "#b9a3f0", "#8fd9c0"];
export function SuspectFace({ id, index, size = 48 }: { id: string; index: number; size?: number }) {
  return <Art src={MYSTERY_ART.suspects[id] ?? null} className="mystery-suspect-image" size={size}>
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill={FACE[index % FACE.length]} />
      <circle cx="17" cy="22" r="2.4" fill={INK} /><circle cx="31" cy="22" r="2.4" fill={INK} />
      <path d="M18 30q6 5 12 0" stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </svg>
  </Art>;
}

export function CoverArt({ episodeId }: { episodeId: string }) {
  return <Art src={artOf(episodeId).cover} className="mystery-cover-image">
    <svg className="mystery-cover-image" viewBox="0 0 320 180" aria-hidden="true">
      <rect width="320" height="180" fill="#4a3527" />
      <circle cx="160" cy="90" r="60" fill="#ffd866" opacity="0.18" />
      <circle cx="150" cy="84" r="30" fill="none" stroke={PAPER} strokeWidth="8" /><path d="M172 106l26 26" stroke={PAPER} strokeWidth="10" strokeLinecap="round" />
    </svg>
  </Art>;
}

export function EndingArt({ episodeId, ending }: { episodeId: string; ending: Ending }) {
  return <Art src={artOf(episodeId).endings[ending]} className="mystery-ending-image">
    <svg className="mystery-ending-image" viewBox="0 0 320 180" aria-hidden="true">
      <rect width="320" height="180" fill={ending === "true" ? "#fff4cc" : "#ffe6df"} />
      <rect x="128" y="44" width="64" height="88" rx="4" fill={WOOD} /><rect x="134" y="50" width="52" height="82" rx="2" fill="#ffe9a8" />
      <rect x="96" y="132" width="128" height="8" rx="4" fill={FLOOR} />
    </svg>
  </Art>;
}
