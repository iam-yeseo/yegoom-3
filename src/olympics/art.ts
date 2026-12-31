import type { OlympicSport } from "../../shared/olympics/rules";

export const SPRINT_ART = { start: "/olympics/runner-start.webp", runner: "/olympics/runner.webp", stand: "/penalty/stand.webp" };

/** A sport's picture and the soft colour behind it (docs/olympics-image-prompts.md). */
export const SPORT_ART: Record<OlympicSport, { src: string; tint: string }> = {
  freethrow: { src: "/freethrow/tile.webp", tint: "#ffe6df" },
  curling: { src: "/curling/tile.webp", tint: "#dcedfb" },
  penalty: { src: "/penalty/tile.webp", tint: "#e3f6ee" },
  bowling: { src: "/olympics/bowling.webp", tint: "#e3f1fc" },
  archery: { src: "/olympics/archery.webp", tint: "#fff4cc" },
  shooting: { src: "/olympics/shooting.webp", tint: "#eee8fc" },
  golf: { src: "/olympics/golf.webp", tint: "#e3f6ee" },
  sprint: { src: "/olympics/sprint.webp", tint: "#ffe6df" },
};
/** The colour at the top of a sport's own page. */
export const SPORT_TONE: Record<OlympicSport, "peach" | "sky" | "mint" | "yellow" | "lavender"> = {
  freethrow: "peach", curling: "sky", penalty: "mint", bowling: "sky", archery: "yellow", shooting: "lavender", golf: "mint", sprint: "peach",
};
export const MEDAL_ART = ["/olympics/gold.webp", "/olympics/silver.webp", "/olympics/bronze.webp"] as const;
export const TORCH = "/olympics/torch.webp";
export const CUP = "/olympics/cup.webp";
