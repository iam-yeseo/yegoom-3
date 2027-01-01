import { priceBefore, shopPrice } from "../../shared/shop-rules";
import type { ShopKind } from "../../shared/types";

const won = (value: number) => `${value.toLocaleString("ko-KR")}G`;
/** A product's price now, after the usual one while it is discounted. */
export function Price({ kind, price = shopPrice(kind), before = priceBefore(kind) }: { kind: ShopKind; price?: number; before?: number | null }) {
  return <>{before !== null && before > price && <><span className="sr-only">원래 </span><s className="price-before">{won(before)}</s> </>}{won(price)}</>;
}
