import { useState, type ReactNode } from "react";
import { SettingRow, SettingSheet } from "./SettingSheet";
import { Avatar } from "./UI";

/** The number a screen is about, over its first card. */
export function PageHero({ caption, art, children }: { caption: ReactNode; art?: ReactNode; children: ReactNode }) {
  return <div className="page-hero">
    <div className="page-hero-text"><span>{caption}</span>{children}</div>
    {art && <div className="page-hero-art">{art}</div>}
  </div>;
}

/** Facts side by side on a cream plate, each a short label and its value. */
export function FactRow({ facts, label }: { facts: readonly (readonly [string, ReactNode])[]; label?: string }) {
  return <dl className="fact-row" aria-label={label}>{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}

/** One person in a list: their place, face, name, what they did, and the result. */
export function PersonRow({ username, userId, name, detail, place, size = 40, me = false, side, as: Tag = "li", className = "" }: {
  username?: string; userId?: string; name: ReactNode; detail?: ReactNode; place?: number; size?: number; me?: boolean; side?: ReactNode;
  as?: "li" | "div" | "span"; className?: string;
}) {
  return <Tag className={`person-row${me ? " is-me" : ""} ${className}`}>
    {place !== undefined && <span className={`person-place${place === 1 ? " first" : ""}`} aria-label={`${place}위`}>{place}</span>}
    <Avatar username={username} userId={userId} size={size} nameFormat="plain" />
    <span className="person-text"><strong>{name}</strong>{detail && <small>{detail}</small>}</span>
    {side !== undefined && <span className="person-side">{side}</span>}
  </Tag>;
}

/** A settings line that opens its text in a window: 게임 방법과 보상, 당첨금 보기. */
export function InfoRow({ label, title = label, value, children }: { label: string; title?: string; value?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <>
    <SettingRow label={label} value={value} onClick={() => setOpen(true)} />
    {open && <SettingSheet title={title} onClose={() => setOpen(false)}>{children}</SettingSheet>}
  </>;
}
