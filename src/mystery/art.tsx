// 예굼탐정단 — pictures. Every slot of MYSTERY_ART is null until the drawings
// arrive (public/mystery/ep01/); the screens then draw the stand-ins below, as
// they also do when a picture fails to load. Anything a puzzle depends on (the
// clock's hands, the symbols, numbers, written words) is always drawn by code,
// never read from a picture.
import { useState, type ReactNode } from "react";
import type { Ending, SceneId } from "../../shared/mystery/types";
import type { ItemGlyph, SymbolGlyph } from "./episodes/ep01.public";

export const MYSTERY_ART: {
  cover: string | null;
  /** 4:3 backgrounds, one per direction (1600×1200). */
  rooms: Record<SceneId, string | null>;
  items: Record<ItemGlyph, string | null>;
  suspects: Record<string, string | null>;
  endings: Record<Ending, string | null>;
} = {
  cover: null,
  rooms: { north: null, east: null, south: null, west: null },
  items: { battery: null, "uv-off": null, "uv-on": null, key: null, kuji: null },
  suspects: { suspect_momo: null, suspect_bori: null, suspect_dudu: null },
  endings: { normal: null, true: null },
};

/** A picture when there is one and it loads; the drawn stand-in otherwise. */
export function Art({ src, className, children }: { src: string | null; className?: string; children: ReactNode }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return <>{children}</>;
  return <img className={className} src={src} alt="" draggable={false} onError={() => setFailed(src)} />;
}

const WALL = "#f6e7cb", TRIM = "#e6cfa3", FLOOR = "#b98a5e", WOOD = "#7a5238", DARK = "#4d3324", INK = "#3a3340", PAPER = "#fffaf0", GOLD = "#f2c14e";
const label = { fontSize: 11, fontWeight: 800, fill: INK, textAnchor: "middle" as const };

/** What the stand-in scenes change as the run goes on. */
export interface SceneState { drawerOpen: boolean; safeOpen: boolean; panelOpen: boolean; doorOpen: boolean; cardTaken: boolean; torchTaken: boolean; noteTaken: boolean }

function Room({ children }: { children: ReactNode }) {
  return <>
    <rect width="400" height="300" fill={WALL} />
    <rect y="196" width="400" height="14" fill={TRIM} />
    <rect y="210" width="400" height="90" fill={FLOOR} />
    <path d="M0 240h400M0 270h400" stroke="#a87c52" strokeWidth="1" />
    {children}
  </>;
}
/** A clock with its hands exactly on the given time. */
export function ClockFace({ hour, minute, cx = 50, cy = 50, r = 40 }: { hour: number; minute: number; cx?: number; cy?: number; r?: number }) {
  const hourAngle = ((hour % 12) + minute / 60) * 30, minuteAngle = minute * 6;
  const hand = (angle: number, length: number, width: number) => {
    const rad = (angle - 90) * Math.PI / 180;
    return <line x1={cx} y1={cy} x2={cx + Math.cos(rad) * length} y2={cy + Math.sin(rad) * length} stroke={INK} strokeWidth={width} strokeLinecap="round" />;
  };
  return <g>
    <circle cx={cx} cy={cy} r={r} fill={PAPER} stroke={DARK} strokeWidth={r * 0.1} />
    {Array.from({ length: 12 }, (_, i) => {
      const rad = (i * 30 - 90) * Math.PI / 180, inner = r * (i % 3 === 0 ? 0.72 : 0.8), outer = r * 0.88;
      return <line key={i} x1={cx + Math.cos(rad) * inner} y1={cy + Math.sin(rad) * inner} x2={cx + Math.cos(rad) * outer} y2={cy + Math.sin(rad) * outer}
        stroke={INK} strokeWidth={i % 3 === 0 ? r * 0.06 : r * 0.03} strokeLinecap="round" />;
    })}
    {r >= 30 && [12, 3, 6, 9].map((n, i) => {
      const rad = (i * 90 - 90) * Math.PI / 180;
      return <text key={n} x={cx + Math.cos(rad) * r * 0.55} y={cy + Math.sin(rad) * r * 0.55 + r * 0.09} fontSize={r * 0.24} fontWeight={800} fill={INK} textAnchor="middle">{n}</text>;
    })}
    {hand(hourAngle, r * 0.5, r * 0.09)}
    {hand(minuteAngle, r * 0.74, r * 0.06)}
    <circle cx={cx} cy={cy} r={r * 0.07} fill={INK} />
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

export function SceneArt({ sceneId, clock, state }: { sceneId: SceneId; clock: { hour: number; minute: number }; state: SceneState }) {
  return <Art src={MYSTERY_ART.rooms[sceneId]} className="mystery-scene-image">
    <svg className="mystery-scene-image" viewBox="0 0 400 300" aria-hidden="true">
      <Room>
        {sceneId === "north" && <>
          <rect x="156" y="62" width="88" height="148" rx="4" fill={DARK} />
          <rect x="162" y="68" width="76" height="142" rx="2" fill={state.doorOpen ? "#ffe9a8" : WOOD} />
          {!state.doorOpen && <><rect x="170" y="78" width="60" height="50" rx="3" fill="#8c6144" /><rect x="170" y="138" width="60" height="62" rx="3" fill="#8c6144" /><circle cx="228" cy="146" r="4" fill={GOLD} /></>}
          <rect x="246" y="128" width="22" height="30" rx="3" fill={state.panelOpen ? "#2f3b46" : "#9aa3ad"} stroke={DARK} strokeWidth="1.5" />
          {state.panelOpen ? <g fill="#9fe3c4">{[0, 1, 2].flatMap(row => [0, 1, 2].map(col => <rect key={`${row}${col}`} x={250 + col * 5} y={133 + row * 7} width="3.5" height="4.5" rx="1" />))}</g>
            : <circle cx="257" cy="143" r="2.5" fill={DARK} />}
          <text x="200" y="54" {...label}>출입문</text>
          <ClockFace hour={clock.hour} minute={clock.minute} cx={80} cy={70} r={27} />
          <text x="80" y="112" {...label}>시계</text>
          <rect x="278" y="182" width="76" height="42" fill={WOOD} />
          <rect x="272" y="174" width="88" height="10" rx="2" fill={DARK} />
          <rect x="286" y="126" width="60" height="48" rx="3" fill="#dff1f7" opacity="0.75" stroke="#9cc4d1" strokeWidth="2" />
          <rect x="302" y="164" width="28" height="8" rx="2" fill={GOLD} opacity="0.5" />
          {!state.cardTaken && <rect x="336" y="150" width="14" height="20" rx="1.5" fill={PAPER} stroke={DARK} strokeWidth="1" transform="rotate(8 343 160)" />}
          <text x="316" y="240" {...label}>전시함</text>
        </>}
        {sceneId === "east" && <>
          <rect x="250" y="36" width="96" height="80" rx="4" fill="#cfe6f2" stroke={DARK} strokeWidth="4" />
          <path d="M298 36v80M250 76h96" stroke={DARK} strokeWidth="3" />
          <rect x="52" y="150" width="296" height="14" rx="3" fill={DARK} />
          <rect x="64" y="164" width="12" height="96" fill={WOOD} /><rect x="324" y="164" width="12" height="96" fill={WOOD} />
          <rect x="204" y="164" width="112" height="66" fill={WOOD} />
          <rect x={state.drawerOpen ? 214 : 210} y={state.drawerOpen ? 176 : 170} width="100" height="40" rx="3" fill={state.drawerOpen ? "#5f402c" : "#8c6144"} stroke={DARK} strokeWidth="2" />
          {state.drawerOpen ? <rect x="222" y="182" width="84" height="12" rx="2" fill="#3a2518" />
            : <><rect x="244" y="182" width="32" height="14" rx="2" fill="#d9dde2" stroke={DARK} strokeWidth="1" /><text x="260" y="193" fontSize="9" fontWeight="800" fill={INK} textAnchor="middle">0000</text></>}
          <text x="260" y="246" {...label}>서랍</text>
          <rect x="126" y="112" width="52" height="40" rx="2" fill={PAPER} stroke={DARK} strokeWidth="1.5" transform="rotate(-5 152 132)" />
          <path d="M134 124h36M134 132h36M134 140h24" stroke="#b9a58c" strokeWidth="2" transform="rotate(-5 152 132)" />
          <text x="152" y="104" {...label}>메모</text>
          <path d="M92 150v-34l-14-22h36l-14 22" fill={GOLD} stroke={DARK} strokeWidth="2" />
          <ellipse cx="124" cy="262" rx="52" ry="8" fill="#a37850" />
          {!state.torchTaken && <g transform="rotate(-14 124 248)"><rect x="100" y="242" width="38" height="12" rx="3" fill="#6b5aa8" /><rect x="136" y="238" width="14" height="20" rx="3" fill="#8b7bc6" /></g>}
          <text x="124" y="284" {...label}>책상 아래</text>
        </>}
        {sceneId === "south" && <>
          <rect x="52" y="34" width="112" height="46" rx="3" fill={PAPER} stroke={DARK} strokeWidth="4" />
          {[84, 108, 132].map((x, i) => <g key={x}><circle cx={x} cy="52" r="8" fill={["#ffb9a8", "#b9a3f0", "#8fd9c0"][i]} /><rect x={x - 9} y="60" width="18" height="14" rx="6" fill={["#ffb9a8", "#b9a3f0", "#8fd9c0"][i]} /></g>)}
          <rect x="84" y="86" width="48" height="26" rx="2" fill={PAPER} stroke={DARK} strokeWidth="1.5" />
          <path d="M90 94h36M90 100h36M90 106h20" stroke="#b9a58c" strokeWidth="2" />
          <text x="108" y="26" {...label}>사진·배송표</text>
          <rect x="234" y="38" width="124" height="92" rx="4" fill="#c79a6b" stroke={DARK} strokeWidth="4" />
          {[0, 1, 2].map(i => <g key={i}><rect x={244 + i * 38} y="50" width="30" height="42" rx="3" fill={PAPER} stroke={DARK} strokeWidth="1.2" />
            <circle cx={259 + i * 38} cy="64" r="7" fill={["#ffb9a8", "#b9a3f0", "#8fd9c0"][i]} /><path d={`M${249 + i * 38} 82h20`} stroke="#b9a58c" strokeWidth="2" /></g>)}
          <text x="296" y="118" {...label}>인물 카드</text>
          <rect x="34" y="176" width="180" height="62" rx="14" fill="#e58a72" />
          <rect x="28" y="160" width="192" height="40" rx="16" fill="#f0a08a" />
          <rect x="22" y="182" width="24" height="62" rx="10" fill="#d87a63" /><rect x="202" y="182" width="24" height="62" rx="10" fill="#d87a63" />
          <path d="M124 200v36" stroke="#d87a63" strokeWidth="3" />
          {!state.noteTaken && <rect x="112" y="190" width="24" height="16" rx="1.5" fill={PAPER} stroke={DARK} strokeWidth="1" transform="rotate(12 124 198)" />}
          <rect x="40" y="244" width="10" height="12" fill={DARK} /><rect x="198" y="244" width="10" height="12" fill={DARK} />
          <text x="124" y="274" {...label}>소파</text>
          <rect x="280" y="186" width="56" height="44" rx="4" fill={WOOD} /><path d="M296 186c-10-30 4-44 12-50 8 6 22 20 12 50" fill="#7cc29a" />
        </>}
        {sceneId === "west" && <>
          <rect x="34" y="40" width="132" height="170" rx="4" fill={DARK} />
          {[0, 1, 2].map(row => <rect key={row} x="42" y={48 + row * 54} width="116" height="46" fill="#8c6144" />)}
          {[0, 1, 2].map(i => <rect key={i} x={54 + i * 34} y="52" width="24" height="42" rx="2" fill={["#f2c14e", "#b9a3f0", "#ff8e7a"][i]} stroke={DARK} strokeWidth="1.5" />)}
          {[0, 1, 2, 3].map(i => <rect key={i} x={48 + i * 22} y={108 + (i % 2) * 4} width="16" height={38 - (i % 2) * 4} rx="2" fill={["#8cc8f2", "#8fd9c0", "#e6cfa3", "#c9a2e8"][i]} />)}
          {[0, 1, 2].map(i => <rect key={i} x={60 + i * 30} y="164" width="20" height="36" rx="2" fill={["#e6cfa3", "#ffb9a8", "#8cc8f2"][i]} />)}
          <text x="100" y="32" {...label}>책장</text>
          <rect x="198" y="54" width="60" height="44" rx="2" fill={PAPER} stroke={DARK} strokeWidth="1.5" transform="rotate(4 228 76)" />
          <path d="M206 68h44M206 78h44M206 88h28" stroke="#b9a58c" strokeWidth="2" transform="rotate(4 228 76)" />
          <circle cx="228" cy="54" r="4" fill="#ef6b5b" />
          <text x="228" y="118" {...label}>메모</text>
          <rect x="252" y="148" width="104" height="100" rx="6" fill="#5b6570" stroke={INK} strokeWidth="3" />
          {state.safeOpen ? <><rect x="262" y="158" width="84" height="80" rx="3" fill="#232a31" /><path d="M356 148l22 12v84l-22 4z" fill="#77828e" stroke={INK} strokeWidth="2" /></>
            : <><rect x="262" y="158" width="84" height="80" rx="3" fill="#77828e" /><circle cx="304" cy="198" r="16" fill="#d9dde2" stroke={INK} strokeWidth="2" /><path d="M304 186v12l8 6" stroke={INK} strokeWidth="2.5" fill="none" strokeLinecap="round" />
              <rect x="336" y="188" width="6" height="22" rx="2" fill={INK} /></>}
          <text x="304" y="268" {...label}>금고</text>
        </>}
      </Room>
    </svg>
  </Art>;
}

/** Bag icons. Drawn in line with the app's icons until the 512px pictures arrive. */
export function ItemIcon({ glyph, size = 44 }: { glyph: ItemGlyph; size?: number }) {
  return <Art src={MYSTERY_ART.items[glyph]} className="mystery-item-image">
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      {glyph === "battery" && <><rect x="10" y="16" width="26" height="16" rx="4" fill="#8fd9c0" stroke={INK} strokeWidth="2.5" /><rect x="36" y="20" width="4" height="8" rx="1.5" fill={INK} /><path d="M18 24h8M22 20v8" stroke={INK} strokeWidth="2.5" strokeLinecap="round" /></>}
      {(glyph === "uv-off" || glyph === "uv-on") && <>
        {glyph === "uv-on" && <path d="M34 14l10-8v36l-10-8z" fill="#b9a3f0" opacity="0.7" />}
        <rect x="6" y="19" width="22" height="10" rx="3" fill="#6b5aa8" stroke={INK} strokeWidth="2.5" />
        <path d="M28 15h6v18h-6z" fill={glyph === "uv-on" ? "#d9ccff" : "#c9c0c8"} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
        <circle cx="15" cy="24" r="2" fill={glyph === "uv-on" ? "#8fd9c0" : "#c9c0c8"} />
      </>}
      {glyph === "key" && <><circle cx="15" cy="24" r="8" fill={GOLD} stroke={INK} strokeWidth="2.5" /><circle cx="15" cy="24" r="2.5" fill={PAPER} stroke={INK} strokeWidth="1.5" />
        <path d="M23 24h19M35 24v6M40 24v5" stroke={INK} strokeWidth="2.5" strokeLinecap="round" /></>}
      {glyph === "kuji" && <><rect x="8" y="12" width="32" height="24" rx="4" fill={GOLD} stroke={INK} strokeWidth="2.5" /><path d="M24 17l2.2 4.5 5 .7-3.6 3.5.9 4.9L24 28.3l-4.5 2.3.9-4.9-3.6-3.5 5-.7z" fill={PAPER} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" /></>}
    </svg>
  </Art>;
}

const FACE = ["#ffb9a8", "#b9a3f0", "#8fd9c0"];
export function SuspectFace({ id, index, size = 48 }: { id: string; index: number; size?: number }) {
  const tint = FACE[index % FACE.length];
  return <Art src={MYSTERY_ART.suspects[id] ?? null} className="mystery-suspect-image">
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill={tint} />
      <circle cx="17" cy="22" r="2.4" fill={INK} /><circle cx="31" cy="22" r="2.4" fill={INK} />
      <path d={["M18 30q6 5 12 0", "M19 31h10", "M18 29q6 7 12 0"][index % 3]} stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </svg>
  </Art>;
}

export function CoverArt() {
  return <Art src={MYSTERY_ART.cover} className="mystery-cover-image">
    <svg className="mystery-cover-image" viewBox="0 0 320 180" aria-hidden="true">
      <rect width="320" height="180" rx="20" fill="#4a3527" />
      <circle cx="160" cy="84" r="74" fill="#ffd866" opacity="0.16" /><circle cx="160" cy="84" r="46" fill="#ffd866" opacity="0.2" />
      <rect x="118" y="56" width="84" height="56" rx="8" fill={GOLD} stroke={PAPER} strokeWidth="3" transform="rotate(-8 160 84)" />
      <path d="M160 66l5.6 11.4 12.6 1.8-9.1 8.9 2.1 12.5-11.2-5.9-11.2 5.9 2.1-12.5-9.1-8.9 12.6-1.8z" fill={PAPER} transform="rotate(-8 160 84)" />
      <circle cx="226" cy="118" r="22" fill="none" stroke={PAPER} strokeWidth="6" /><path d="M242 134l20 20" stroke={PAPER} strokeWidth="8" strokeLinecap="round" />
      <path d="M40 150h46M234 34h46" stroke="#ef6b5b" strokeWidth="5" strokeLinecap="round" strokeDasharray="2 9" />
    </svg>
  </Art>;
}

export function EndingArt({ ending }: { ending: Ending }) {
  return <Art src={MYSTERY_ART.endings[ending]} className="mystery-ending-image">
    <svg className="mystery-ending-image" viewBox="0 0 320 150" aria-hidden="true">
      <rect width="320" height="150" rx="20" fill={ending === "true" ? "#fff4cc" : "#ffe6df"} />
      <rect x="128" y="34" width="64" height="74" rx="4" fill={WOOD} /><rect x="134" y="40" width="52" height="68" rx="2" fill="#ffe9a8" />
      <rect x="146" y="76" width="28" height="20" rx="3" fill={GOLD} stroke={INK} strokeWidth="2" />
      {ending === "true" && <><path d="M146 86h28M160 76v20" stroke="#ef6b5b" strokeWidth="3" /><path d="M160 76c-10-12-18 0-6 2M160 76c10-12 18 0 6 2" stroke="#ef6b5b" strokeWidth="3" fill="none" strokeLinecap="round" />
        {[[64, 40], [250, 52], [84, 104], [236, 108]].map(([x, y]) => <path key={`${x}${y}`} d={`M${x} ${y! - 8}v16M${x! - 8} ${y}h16`} stroke="#f2a93b" strokeWidth="3" strokeLinecap="round" />)}</>}
      <rect x="96" y="108" width="128" height="8" rx="4" fill={FLOOR} />
    </svg>
  </Art>;
}
