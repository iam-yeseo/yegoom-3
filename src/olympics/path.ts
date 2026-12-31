import { isOlympicDate, isOlympicSport, type OlympicSport } from "../../shared/olympics/rules";

/** Every Olympic screen lies under this address. */
export const OLYMPICS_PATH = "/olympics";
export const sportPath = (sport: OlympicSport) => `${OLYMPICS_PATH}/${sport}`;
export const dayPath = (date: string, sport?: OlympicSport) => `${OLYMPICS_PATH}/day/${date}${sport ? `/${sport}` : ""}`;
export const MEDALS_PATH = `${OLYMPICS_PATH}/medals`, FINAL_PATH = `${OLYMPICS_PATH}/final`, RULES_PATH = `${OLYMPICS_PATH}/rules`;
/** Allow only addresses the screens can actually open, including deep links. */
export function isOlympicsPath(path: string) {
  if (!path.startsWith(OLYMPICS_PATH)) return false;
  if ([OLYMPICS_PATH, RULES_PATH, FINAL_PATH, MEDALS_PATH, `${MEDALS_PATH}/days`].includes(path)) return true;
  const page = olympicsPage(path);
  return (page.page === "sport" && path === sportPath(page.sport)) ||
    (page.page === "day" && path === dayPath(page.date, page.sport));
}

export type OlympicsPage =
  | { page: "main" | "rules" | "final" }
  | { page: "medals"; /** Opened at the results of each day. */ days: boolean }
  | { page: "sport"; sport: OlympicSport }
  | { page: "day"; date: string; sport?: OlympicSport };
/** How far in a screen lies (App.tsx): the main one, what it opens, and one sport of a past day. */
export const olympicsDepth = (path: string): number => { const page = olympicsPage(path); return page.page === "main" ? 1 : page.page === "day" ? page.sport ? 4 : 3 : 2; };
/** Which screen an address opens; anything unknown is the main one. */
export function olympicsPage(path: string): OlympicsPage {
  const [first, second, third] = path.replace(/^\/olympics\/?/, "").split("/");
  if (first === "rules" || first === "final") return { page: first };
  if (first === "medals") return { page: "medals", days: second === "days" };
  if (isOlympicSport(first)) return { page: "sport", sport: first };
  if (first === "day" && isOlympicDate(second)) return { page: "day", date: second, ...(isOlympicSport(third) ? { sport: third } : {}) };
  return { page: "main" };
}
