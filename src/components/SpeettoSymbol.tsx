import type { SpeettoSymbol as SymbolKey } from "../../shared/types";

const symbols = {
  axolotl: { label: "우파", tint: "#FCE4DF" },
  drop: { label: "방울", tint: "#D7EDF2" },
  cat: { label: "치즈냥이", tint: "#FFEDC3" },
  bunny: { label: "토끼", tint: "#FCE4EC" },
  bread: { label: "빵빵", tint: "#FBE9CE" },
  manta: { label: "만타", tint: "#DCEBF4" },
  moon: { label: "달빛", tint: "#EDE3F3" },
  monkey: { label: "별숭이", tint: "#F6E3CC" },
} satisfies Record<SymbolKey, { label: string; tint: string }>;

export function SpeettoSymbol({ symbol }: { symbol: SymbolKey }) {
  const { label, tint } = symbols[symbol];
  return <span className="speetto-symbol" style={{ backgroundColor: tint }}>
    <img src={`/art/flat-shop/speetto/${symbol}.svg`} alt={label} draggable={false} />
  </span>;
}

export function SpeettoTicketArt() {
  return <img className="speetto-ticket-art" src="/art/flat-shop/speetto/ticket.svg" alt="" width="112" height="78" draggable={false} />;
}
