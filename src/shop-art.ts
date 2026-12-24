import type { ShopKind } from "../shared/types";

/** The shop's pictures with the colour behind them, also used on 홈 and in 알림. */
export const SHOP_ART: Record<Exclude<ShopKind, "kuji">, { src: string; tint: string }> = {
  lotto: { src: "/shop/lotto.webp", tint: "#E3F1FC" },
  speetto: { src: "/shop/speetto.webp", tint: "#FFE6DF" },
  slot: { src: "/shop/slot.webp", tint: "#FFF4CC" },
  tag: { src: "/shop/tag.webp", tint: "#EEE8FC" },
};
