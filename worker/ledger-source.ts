/** The reference of the reward a ledger row is about. An event's bonus ('bonus:<event>:<reference>') belongs to the
 * reward it came with: the same game, and the same game day. `l` is the ledger. */
export const PAID_FOR = "CASE WHEN l.reference GLOB 'bonus:*' THEN substr(l.reference, 7 + instr(substr(l.reference, 7), ':')) ELSE l.reference END";
/** The 캐치마인드 round of a score, whose day is the day it was published. */
export const CATCHMIND_ROUND = `CASE WHEN l.reference LIKE '%catchmind:score:%' THEN replace(substr(${PAID_FOR}, length('catchmind:score:') + 1), '#painter', '') END`;
